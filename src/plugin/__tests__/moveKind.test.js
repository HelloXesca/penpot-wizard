// SRS-25 FR-5.3 to FR-5.8, FR-5.16: one unit moved through runCheckedWrites.
import { describe, it, expect, afterEach, vi } from 'vitest'
import { runCheckedWrites } from '../checkedWrite.js'
import { moveUnit } from '../moveKind.js'
import { moveFile } from './moveFixtures.js'
import { copiesOf, handleReadDs } from '../dsReads.js'

afterEach(() => { delete globalThis.penpot; vi.restoreAllMocks() })

const run = (s, id, { expects = s.expectsOf(id), errors = new Set(), guard, wait = async () => {} } = {}) => runCheckedWrites(
  s.f.penpot, moveUnit, { targets: [{ id, type: 'layer' }], expects: [expects], args: { errors } }, { wait, guard })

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
      expect(s.f.calls).not.toContain('file.setSharedPluginData')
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
    expect(JSON.parse(seen)).toMatchObject({ v: 1, c: s.component.id, s: s.screenId, copy })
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
})
