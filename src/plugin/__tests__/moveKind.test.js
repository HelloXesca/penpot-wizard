// SRS-25 FR-5.3 to FR-5.8, FR-5.16: one unit moved through runCheckedWrites.
import { describe, it, expect, afterEach, vi } from 'vitest'
import { runCheckedWrites } from '../checkedWrite.js'
import { moveUnit } from '../moveKind.js'
import { moveFile } from './moveFixtures.js'
import { copiesOf, handleReadDs } from '../dsReads.js'

afterEach(() => { delete globalThis.penpot; vi.restoreAllMocks() })

const run = (s, id, { expects = s.expectsOf(id), errors = new Set(), guard, wait = async () => {} } = {}) => {
  const calls = s.f.calls.length
  const lock = s.lockFor([id]).units[0]
  // the lock is written by MOVE_BEGIN, not by the kind
  s.f.calls.length = calls
  return runCheckedWrites(s.f.penpot, moveUnit, { targets: [{ id, type: 'layer' }], expects: [expects], args: { errors, lock } }, { wait, guard })
}

const copiesIn = (s, parentId, componentId) => s.kids(parentId)
  .filter((k) => !s.shape(k).isComponentMainInstance() && s.shape(k).component()?.id === componentId)

/** A screen of this kind with a main between two other layers. */
function scene(kind = 'plain', options) {
  const s = moveFile(options)
  const screen = s.screen(kind)
  const before = s.inside(screen, 'rect', { name: 'before' })
  // in a grid the cell gives the position, which the fake draws as the place of the board
  const at = kind === 'grid' ? { x: 0, y: 0 } : { x: 40, y: 50 }
  const unit = s.main(screen, 'Button / Primary', { ...at, constraintsHorizontal: 'right', constraintsVertical: 'bottom' })
  const after = s.inside(screen, 'rect', { name: 'after' })
  if (kind === 'grid') {
    for (const [id, row, column] of [[before, 1, 1], [unit, 1, 2], [after, 2, 1]]) s.f.record(id).layoutCell = { row, column, rowSpan: 1, columnSpan: 1 }
  }
  return { ...s, screenId: screen, unit, before, after, component: s.componentOf(unit) }
}
const snapshot = (s) => JSON.stringify([s.screenId, s.home].map((p) => s.kids(p).map((k) => {
  const x = s.shape(k)
  return [x.id, x.name, x.x, x.y, x.layoutCell ?? null]
})))

describe('SRS-25 moving one unit', () => {
  it('AC-13 (FR-5.3): after a move the component, its main, its name and its variants are the same and the main is in the home', async () => {
    const s = scene()
    const was = s.stateOf(s.unit)
    const out = await run(s, s.unit)
    expect(out.fixed).toEqual([s.unit])
    const now = s.stateOf(s.unit)
    expect(now.all).toBe(was.all)
    expect(now.parentId).toBe(s.home)
    expect(s.componentOf(s.unit).mainInstance().id).toBe(s.unit)
  })

  it.each([['plain'], ['flex']])('AC-12 (FR-5.5): a copy stands where the main was, at its index, with its layout settings (%s)', async (kind) => {
    const s = scene(kind)
    if (kind === 'flex') {
      Object.assign(s.shape(s.unit).layoutChild, { horizontalSizing: 'fill', leftMargin: 8, minWidth: 90 })
    }
    const out = await run(s, s.unit)
    expect(out.fixed).toEqual([s.unit])
    const [before, copy, after] = s.kids(s.screenId)
    expect([before, after]).toEqual([s.before, s.after])
    const c = s.shape(copy)
    expect(c.component().id).toBe(s.component.id)
    expect([c.x, c.y, c.width, c.height, c.name]).toEqual([40, 50, 120, 40, 'Button / Primary'])
    expect([c.constraintsHorizontal, c.constraintsVertical]).toEqual(['right', 'bottom'])
    if (kind === 'flex') expect(c.layoutChild).toMatchObject({ horizontalSizing: 'fill', leftMargin: 8, minWidth: 90 })
  })

  it('AC-12 (FR-5.5, T-1): in a grid the main leaves first, the copy has its cell and the other cells are as before', async () => {
    const s = scene('grid')
    const cells = () => [s.before, s.after].map((id) => ({ ...s.shape(id).layoutCell }))
    const was = cells()
    s.f.calls.length = 0
    const out = await run(s, s.unit)
    expect(out.fixed).toEqual([s.unit])
    expect(s.f.calls.indexOf('shape.appendChild')).toBeLessThan(s.f.calls.indexOf('component.instance'))
    const [copy] = copiesIn(s, s.screenId, s.component.id)
    expect(s.shape(copy).layoutCell).toMatchObject({ row: 1, column: 2 })
    expect(cells()).toEqual(was)
    expect(s.shape(s.screenId).grid.columns).toHaveLength(2)
  })

  it('AC-12: a loose main and a variant set leave no copy and no record', async () => {
    const s = moveFile()
    const loose = s.board('Loose', { width: 80, height: 40 })
    s.f.penpot.library.local.createComponent([s.shape(loose)])
    const screen = s.screen()
    const a = s.main(screen, 'Chip / A')
    const b = s.main(screen, 'Chip / B')
    const set = s.f.penpot.createVariantFromComponents([s.shape(a), s.shape(b)]).id
    s.shape(screen).appendChild(s.shape(set))
    for (const id of [loose, set]) {
      s.f.calls.length = 0
      expect((await run(s, id)).fixed).toEqual([id])
      expect(s.shape(id).parent.id).toBe(s.home)
      expect(s.f.calls).not.toContain('component.instance')
      expect(s.record()).toBeNull()
    }
    expect(s.kids(screen)).toEqual([])
  })

  it('AC-12 (FR-5.17): in a board without layout the unit lands below the lowest child and the board grows', async () => {
    const s = scene()
    delete s.f.record(s.home).flex
    s.inside(s.home, 'rect', { x: 1040, y: 40, width: 100, height: 700 })
    expect((await run(s, s.unit)).fixed).toEqual([s.unit])
    expect([s.shape(s.unit).x, s.shape(s.unit).y]).toEqual([1040, 780])
    expect(s.shape(s.home).height).toBe(860)
  })

  it('AC-13 (FR-5.6): a unit renamed, moved or locked since the plan is skipped and nothing is written', async () => {
    for (const change of [
      (s) => { s.shape(s.unit).component().name = 'Other' },
      (s) => { s.shape(s.home).parent.appendChild(s.shape(s.unit)) },
      (s) => { s.f.record(s.unit).blocked = true },
      (s) => { s.f.record(s.unit).width = 200 },
    ]) {
      const s = scene()
      const expects = s.expectsOf(s.unit)
      change(s)
      s.f.calls.length = 0
      const out = await run(s, s.unit, { expects })
      expect(out).toMatchObject({ fixed: [], skipped: [s.unit] })
      expect(s.f.calls.filter((c) => c !== 'selection')).toEqual([])
    }
  })

  it('AC-13 (FR-5.7): a move Penpot ignores is put back and its copy removed', async () => {
    for (const kind of ['plain', 'flex', 'grid']) {
      const s = scene(kind)
      const was = snapshot(s)
      s.f.control.ignore = (name, id) => name === 'appendChild' && id === s.unit && s.shape(s.unit).parent.id === s.screenId
      const out = await run(s, s.unit)
      expect(out.failed, kind).toEqual([s.unit])
      expect(out.why[s.unit]).toBe('home')
      expect(snapshot(s), kind).toBe(was)
      expect(s.record(), kind).toBeNull()
    }
  })

  it.each([['plain'], ['flex'], ['grid']])('AC-13 (FR-5.7): a new error of validate after the move puts it back; an error that was there before does not (%s)', async (kind) => {
    const options = { validationErrors: [{ code: 'old', shapeId: 'x', pageId: 'y' }] }
    const s = scene(kind, options)
    const was = snapshot(s)
    const errors = new Set(['old|x|y'])
    const out = await run(s, s.unit, { errors, wait: async () => { options.validationErrors = [{ code: 'old', shapeId: 'x', pageId: 'y' }, { code: 'new', shapeId: 'z', pageId: 'y' }] } })
    expect(out.failed).toEqual([s.unit])
    expect(snapshot(s)).toBe(was)
    expect(s.record()).toBeNull()
    const again = scene(kind, { validationErrors: [{ code: 'old', shapeId: 'x', pageId: 'y' }] })
    expect((await run(again, again.unit, { errors })).fixed).toEqual([again.unit])
  })

  it('AC-13 (FR-5.7): a copy that no longer points at the component puts it back', async () => {
    const s = scene()
    const other = s.screen()
    const instance = s.component.instance()
    s.shape(other).appendChild(instance)
    handleReadDs({ part: 'copies', start: true, workMs: 1000 })
    expect(copiesOf(s.component.id)).toHaveLength(1)
    const was = snapshot(s)
    const out = await run(s, s.unit, { wait: async () => { s.f.record(instance.id).componentId = null } })
    expect(out.why[s.unit]).toBe('copies')
    expect(snapshot(s)).toBe(was)
  })

  it('AC-13: a copy laid out at another place or size than the main had puts it back', async () => {
    const s = scene()
    const was = snapshot(s)
    const out = await run(s, s.unit, { wait: async () => { const [c] = copiesIn(s, s.screenId, s.component.id); if (c) s.f.record(c).x += 1 } })
    expect(out.why[s.unit]).toBe('box')
    expect(snapshot(s)).toBe(was)
  })

  it('AC-13 (FR-5.16): the record is there with the copy and gone when the unit is done or put back', async () => {
    const s = scene()
    let seen
    expect((await run(s, s.unit, { wait: async () => { seen ??= s.record() } })).fixed).toEqual([s.unit])
    const [copy] = copiesIn(s, s.screenId, s.component.id)
    expect(JSON.parse(seen)).toMatchObject({ c: s.component.id, s: s.screenId, copy, st: 'moving' })
    expect(JSON.parse(seen)).not.toHaveProperty('name')
    expect(s.record()).toBeNull()
  })

  it('AC-13: a unit that cannot be put back keeps its record', async () => {
    const s = scene()
    s.f.control.ignore = (name, id) => name === 'appendChild' && id === s.unit && s.shape(s.unit).parent.id === s.home
    const out = await run(s, s.unit, { guard: () => 'turn' })
    expect(out.unknown).toEqual([s.unit])
    expect(s.shape(s.unit).parent.id).toBe(s.home)
    expect(JSON.parse(s.record()).c).toBe(s.component.id)
    // the screen keeps its copy, so it looks the same
    expect(copiesIn(s, s.screenId, s.component.id)).toHaveLength(1)
  })

  it('AC-13 (FR-5.8): with a copy already there no second one is placed', async () => {
    const s = scene()
    const copy = s.component.instance()
    s.shape(s.screenId).appendChild(copy)
    s.f.calls.length = 0
    const out = await run(s, s.unit, { expects: s.expectsOf(s.unit, { copyId: copy.id }) })
    expect(out.fixed).toEqual([s.unit])
    expect(s.f.calls).not.toContain('component.instance')
    expect(copiesIn(s, s.screenId, s.component.id)).toEqual([copy.id])
  })

  it('AC-13: a guard after the wait puts the unit back', async () => {
    const s = scene('flex')
    const was = snapshot(s)
    const out = await run(s, s.unit, { guard: () => 'turn' })
    expect(out).toMatchObject({ skipped: [s.unit], reason: 'turn' })
    expect(snapshot(s)).toBe(was)
    expect(s.record()).toBeNull()
  })

  it('AC-13 (T-6): copy, record and move happen with no await between them', async () => {
    const s = scene()
    let atFirstWait
    await run(s, s.unit, { wait: async () => { atFirstWait ??= [s.shape(s.unit).parent.id, copiesIn(s, s.screenId, s.component.id).length, !!s.record()] } })
    expect(atFirstWait).toEqual([s.home, 1, true])
    // and write itself returns nothing to wait for
    expect(moveUnit.write.constructor.name).toBe('Function')
    expect(moveUnit.wrote.constructor.name).toBe('Function')
  })

  it('FR-5.7: the id of the copy is read before it is removed', async () => {
    const s = scene()
    const made = {}
    moveUnit.write({ id: s.unit }, s.f.penpot, {}, s.expectsOf(s.unit), made)
    const id = made.copyId
    expect(id).toBeTruthy()
    expect(moveUnit.restore({ id: s.unit }, s.f.penpot, null, made)).toBe(true)
    expect(made.copyId).toBe(id)
    expect(s.shape(id)).toBeUndefined()
  })

  const inHomeLayout = async (kind, set) => {
    const s = scene(kind)
    set(s.shape(s.unit).layoutChild)
    let arrived
    const out = await run(s, s.unit, { wait: async () => { arrived ??= { ...s.shape(s.unit).layoutChild } } })
    return { s, out, arrived }
  }

  it.each([['flex'], ['grid']])('AC-13 (FR-5.3): a main that filled its screen or was absolute arrives fixed and in the flow (%s screen)', async (kind) => {
    const { s, out, arrived } = await inHomeLayout(kind, (c) => Object.assign(c, { horizontalSizing: 'fill', verticalSizing: 'fill', absolute: true, alignSelf: 'stretch' }))
    expect(arrived).toMatchObject({ horizontalSizing: 'fix', verticalSizing: 'fix', absolute: false, alignSelf: 'auto' })
    expect(out.fixed).toEqual([s.unit])
    // the copy has what the main had
    const [copy] = copiesIn(s, s.screenId, s.component.id)
    expect(s.shape(copy).layoutChild).toMatchObject({ horizontalSizing: 'fill', absolute: true, alignSelf: 'stretch' })
  })

  it('AC-13: a main that hugs its content keeps doing so', async () => {
    const { arrived } = await inHomeLayout('flex', (c) => Object.assign(c, { horizontalSizing: 'auto' }))
    expect(arrived.horizontalSizing).toBe('auto')
  })

  it.each([['plain'], ['set'], ['loose']])('AC-13: a unit that the home resizes is put back (%s)', async (kind) => {
    const s = scene('flex')
    let id = s.unit
    if (kind === 'loose') {
      id = s.board('Loose', { width: 80, height: 40 })
      s.f.penpot.library.local.createComponent([s.shape(id)])
    }
    if (kind === 'set') {
      const a = s.main(s.screenId, 'Chip / A')
      const b = s.main(s.screenId, 'Chip / B')
      id = s.f.penpot.createVariantFromComponents([s.shape(a), s.shape(b)]).id
      s.shape(s.screenId).appendChild(s.shape(id))
    }
    const parent = s.shape(id).parent.id
    const width = s.shape(id).width
    const out = await run(s, id, { wait: async () => { if (s.shape(id).parent.id === s.home) s.f.record(id).width = width + 440 } })
    expect(out.why[id]).toBe('size')
    // the fake keeps the width written above; a real layout gives the old one back in the old parent
    expect(s.shape(id).parent.id).toBe(parent)
  })

  it('AC-12 (FR-5.17): a board that grows and moves a main already in it is put back, boxes and all', async () => {
    const s = scene()
    delete s.f.record(s.home).flex
    const held = s.inside(s.home, 'rect', { x: 1040, y: 40, width: 100, height: 700, constraintsVertical: 'scale' })
    const right = s.inside(s.home, 'rect', { x: 1400, y: 40, width: 100, height: 40, constraintsHorizontal: 'right', constraintsVertical: 'bottom' })
    const boxes = () => [held, right].map((id) => { const x = s.shape(id); return [x.x, x.y, x.width, x.height] })
    const was = boxes()
    const out = await run(s, s.unit)
    expect(out.why[s.unit]).toBe('board')
    expect(out.failed).toEqual([s.unit])
    expect(boxes()).toEqual(was)
    expect(s.shape(s.home).height).toBe(600)
    expect(s.shape(s.unit).parent.id).toBe(s.screenId)
  })

  it('AC-12 (FR-5.5): in a grid the settings are on the copy, and a unit put back has them again', async () => {
    const settings = { horizontalSizing: 'fill', leftMargin: 8, alignSelf: 'end' }
    const done = scene('grid')
    Object.assign(done.shape(done.unit).layoutChild, settings)
    expect((await run(done, done.unit)).fixed).toEqual([done.unit])
    expect(done.shape(copiesIn(done, done.screenId, done.component.id)[0]).layoutChild).toMatchObject(settings)
    const s = scene('grid')
    Object.assign(s.shape(s.unit).layoutChild, settings)
    let lost
    const out = await run(s, s.unit, { guard: () => 'turn', wait: async () => { lost ??= s.f.record(s.unit).layoutChild = {} } })
    expect(out.skipped).toEqual([s.unit])
    expect(s.shape(s.unit).layoutChild).toMatchObject(settings)
    expect(s.record()).toBeNull()
  })

  it('AC-13 (FR-5.8): in a grid a copy that is already there is moved to the cell of the main', async () => {
    const s = scene('grid')
    const copy = s.component.instance()
    s.shape(s.screenId).grid.appendChild(copy, 2, 2)
    const out = await run(s, s.unit, { expects: s.expectsOf(s.unit, { copyId: copy.id }) })
    expect(out.fixed).toEqual([s.unit])
    expect(s.shape(copy.id).layoutCell).toMatchObject({ row: 1, column: 2 })
  })

  it('AC-13: a neighbour deleted during the wait is no failure', async () => {
    const s = scene('grid')
    const out = await run(s, s.unit, { wait: async () => { s.shape(s.after)?.remove() } })
    expect(out.fixed).toEqual([s.unit])
  })

  it('AC-13 (FR-5.16): a grid unit that cannot come back gets a new copy in its cell, and the record names it', async () => {
    const s = scene('grid')
    s.f.control.ignore = (name, id) => name === 'appendChild' && id === s.unit && s.shape(s.unit).parent.id === s.home
    const out = await run(s, s.unit, { guard: () => 'turn' })
    expect(out.unknown).toEqual([s.unit])
    const [copy] = copiesIn(s, s.screenId, s.component.id)
    expect(s.shape(copy).layoutCell).toMatchObject({ row: 1, column: 2 })
    expect(JSON.parse(s.record()).copy).toBe(copy)
  })

  it('AC-13: a unit that does not read back as it was keeps its record', async () => {
    const s = scene('flex')
    const real = s.f.record(s.unit)
    const out = await run(s, s.unit, {
      guard: () => 'turn',
      wait: async () => Object.defineProperty(real, 'height', { get: () => 99, set: () => {} }),
    })
    expect(out.unknown).toEqual([s.unit])
    expect(s.record()).not.toBeNull()
  })

  it('AC-13: the record is written before anything after the copy can throw', async () => {
    const s = scene('grid')
    let recordAt
    s.f.control.failOn = (name) => {
      if (name !== 'grid.appendChild') return false
      recordAt = s.record()
      return true
    }
    const out = await run(s, s.unit)
    expect(out.fixed).toEqual([])
    expect(recordAt).not.toBeNull()
  })

  it('AC-13 (FR-5.10): a page change during the wait counts the unit that is home', async () => {
    const s = scene('flex')
    const out = await run(s, s.unit, { guard: () => 'page', wait: async () => s.f.setActivePage(s.p2.id) })
    expect(out).toMatchObject({ fixed: [s.unit], reason: 'page' })
    expect(s.record()).toBeNull()
    const bad = scene('flex')
    const other = await run(bad, bad.unit, {
      guard: () => 'page',
      wait: async () => { bad.f.setActivePage(bad.p2.id); bad.f.record(bad.unit).width = 999 },
    })
    expect(other.unknown).toEqual([bad.unit])
    expect(bad.record()).not.toBeNull()
  })

  it('AC-13 (FR-5.6): a flow that starts in the unit, added after the plan, skips it', async () => {
    const s = scene()
    const expects = s.expectsOf(s.unit)
    s.f.penpot.currentPage.createFlow('Start', s.shape(s.unit))
    expect((await run(s, s.unit, { expects })).skipped).toEqual([s.unit])
  })

  it('AC-12 (FR-5.17): a main bound to the right of its screen does not stop the next one that grows the board', async () => {
    const s = scene()
    delete s.f.record(s.home).flex
    const next = s.main(s.screenId, 'Other / B', { x: 40, y: 300, width: 1200, height: 900 })
    expect((await run(s, s.unit)).fixed).toEqual([s.unit])
    expect([s.shape(s.unit).constraintsHorizontal, s.shape(s.unit).constraintsVertical]).toEqual(['left', 'top'])
    const x = s.shape(s.unit).x
    expect((await run(s, next)).fixed).toEqual([next])
    expect(s.shape(s.unit).x).toBe(x)
  })

  it('AC-13 (FR-5.7): a unit that was resized is put back at its size', async () => {
    const s = scene('flex')
    let n = 0
    const out = await run(s, s.unit, { wait: async () => { if (!n++) s.f.record(s.unit).width = 560 } })
    expect(out).toMatchObject({ failed: [s.unit], why: { [s.unit]: 'size' } })
    expect([s.shape(s.unit).parent.id, s.shape(s.unit).width, s.record()]).toEqual([s.screenId, 120, null])
  })

  it('AC-13 (FR-5.16): a home child that the resize back does not restore keeps the record', async () => {
    const s = scene()
    delete s.f.record(s.home).flex
    const held = s.inside(s.home, 'rect', { x: 1040, y: 40, width: 100, height: 700 })
    const out = await run(s, s.unit, { wait: async () => { s.f.record(held).x = 1100 } })
    expect(out).toMatchObject({ unknown: [s.unit], why: { [s.unit]: 'board' } })
    expect(s.record()).not.toBeNull()
  })
})
