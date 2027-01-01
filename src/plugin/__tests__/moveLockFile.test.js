// SRS-36 FR-1.1, FR-1.3, FR-2.2: the lock in the file and the design read for it (AC-2).
import { describe, it, expect, afterEach } from 'vitest'
import { clearLock, mark, placesOf, readDesign, readLock, writeLock } from '../moveLockFile.js'
import { moveFile } from './moveFixtures.js'
import { verdictsOf } from '../../utils/moveLock.js'

afterEach(() => { delete globalThis.penpot })

const stored = (s, key) => s.f.penpot.currentFile.getSharedPluginData('penpot-ai-wizard', key)

function scene() {
  const s = moveFile()
  const screenId = s.screen('grid')
  s.shape(screenId).name = 'Secret screen'
  const unit = s.main(screenId, 'Secret family / Secret button')
  Object.assign(s.shape(unit).layoutCell, { row: 1, column: 2 })
  return { ...s, screenId, unit, lock: s.lockFor([unit]) }
}

describe('SRS-36 the lock of the file', () => {
  it('AC-2: holds ids, places and states, and no name of a person, a file or a component', () => {
    const s = scene()
    expect(s.lock.units[0]).toMatchObject({
      id: s.unit, c: s.componentOf(s.unit).id, h: s.home, s: s.screenId, p: s.screenId, i: 0,
      cell: { row: 1, column: 2 }, copy: null, st: 'todo', bare: false,
    })
    expect(s.lock).toMatchObject({ run: 'move-1', by: 's-me', ver: { label: 'before' } })
    const text = stored(s, 'ds.move') + stored(s, 'ds.move.rest')
    for (const name of ['Secret', s.f.user.name, s.f.penpot.currentFile.name, 'COMPONENTS']) expect(text).not.toContain(name)
  })

  it('keeps the places of the layers in a second key, written once, with the rows and columns of a grid', () => {
    const s = scene()
    expect(JSON.parse(stored(s, 'ds.move'))).not.toHaveProperty('rest')
    expect(readLock(s.f.penpot).rest[s.screenId]).toEqual({
      g: [2, 2], f: [0, 0, 600, 600, 0, 0, 0], l: expect.any(String), kids: [[s.unit, 300, 0, 120, 40, 0]],
    })
    s.f.calls.length = 0
    mark(s.f.penpot, s.unit, 'moving', { copy: 'k' })
    expect(s.f.calls).toEqual(['file.setSharedPluginData'])
    expect(readLock(s.f.penpot).units[0]).toMatchObject({ st: 'moving', copy: 'k' })
  })

  it('leaves out the places of another run and a text that is no lock, and clears both keys', () => {
    const s = scene()
    writeLock(s.f.penpot, { ...s.lock, rest: undefined })
    s.f.penpot.currentFile.setSharedPluginData('penpot-ai-wizard', 'ds.move.rest', '{"run":"move-9"}')
    expect(readLock(s.f.penpot).rest).toBeUndefined()
    clearLock(s.f.penpot)
    expect([stored(s, 'ds.move'), stored(s, 'ds.move.rest'), readLock(s.f.penpot)]).toEqual(['', '', null])
  })

  it('FR-2.2: reads the design of each unit, also on a page that is not open', () => {
    const s = scene()
    const copy = s.componentOf(s.unit).instance()
    s.shape(s.screenId).appendChild(copy)
    s.f.setActivePage(s.p2.id)
    expect(readDesign(s.f.penpot, s.lock)[s.unit]).toMatchObject({
      main: { parent: s.screenId }, copies: [{ id: copy.id }], homeName: 'COMPONENTS', gone: false,
      name: 'Secret family / Secret button', screen: 'Secret screen', stray: false,
    })
  })
})

describe('SRS-36 FR-4.7 what the lock and the design keep of a screen', () => {
  const placed = () => {
    const s = moveFile()
    const screenId = s.screen('plain')
    Object.assign(s.f.record(screenId), { x: 70, y: 30 })
    const unit = s.main(screenId, 'Button', { x: 90, y: 40 })
    const out = s.inside(screenId, 'rect', { x: 20, y: 30, width: 10, height: 10 })
    return { ...s, screenId, unit, out, lock: s.lockFor([unit]) }
  }

  it('keeps the screen where it stands, and distances and rotation of what is in it', () => {
    const s = placed()
    expect(s.lock).toMatchObject({ v: 4, units: [{ box: [20, 10, 120, 40, 0] }] })
    expect(s.lock.rest[s.screenId]).toEqual({ g: null, f: [70, 30, 600, 600, 0, 0, 0], l: '', kids: [[s.unit, 20, 10, 120, 40, 0], [s.out, -50, 0, 10, 10, 0]] })
    Object.assign(s.f.record(s.screenId), { rotation: 15, flipY: true })
    s.f.record(s.out).rotation = 15
    const now = placesOf(s.shape(s.screenId))
    expect([now.f, now.kids[1][5]]).toEqual([[70, 30, 600, 600, 15, 0, 1], 15])
  })

  it('of a component in a board inside a screen, the screen is kept too: resized, it counts as changed', () => {
    const s = moveFile()
    const screenId = s.screen('plain')
    const inner = s.inside(screenId, 'board', { name: 'card', width: 300, height: 200 })
    const unit = s.main(inner, 'Button')
    const lock = s.lockFor([unit])
    expect(lock.rest[inner].o).toEqual([0, 0, 600, 600, 0, 0, 0])
    const verdict = () => verdictsOf(lock, readDesign(s.f.penpot, lock), true)[unit]
    expect(verdict()).toMatchObject({ state: 'untouched' })
    const u = { ...lock.units[0], st: 'moving' }
    s.shape(unit).remove()
    const gone = () => verdictsOf({ ...lock, units: [u] }, { [unit]: { ...readDesign(s.f.penpot, lock)[unit], main: { parent: s.home, box: [...u.box] } } }, true)[unit]
    expect(gone()).toMatchObject({ state: 'untouched', left: ['missing'] })
    s.f.record(screenId).width = 800
    expect(gone()).toMatchObject({ state: 'changed', back: false })
  })

  it('says of a unit in a group that it is in one, and whether a layout stands around it', () => {
    const s = moveFile()
    const of = (kind) => {
      const group = s.inside(s.screen(kind), 'group', { width: 300, height: 200 })
      return s.lockFor([s.main(group, 'Button')]).units[0].gr
    }
    expect([of('plain'), of('flex'), s.lockFor([s.main(s.screen('plain'), 'Button')]).units[0].gr]).toEqual([1, 2, undefined])
  })

  it('measures the page root from the corner of the page, and gives it no shape', () => {
    const s = moveFile()
    const unit = s.main(s.f.penpot.currentPage.root.id, 'Loose', { x: 30, y: 50 })
    const root = placesOf(s.f.penpot.currentPage.root)
    expect([root.f, root.l, root.kids.find(([id]) => id === unit)]).toEqual([null, '', [unit, 30, 50, 120, 40, 0]])
  })

  it('a changed value of a layout or of a track changes what is kept of it', () => {
    const s = placed()
    const l = () => placesOf(s.shape(s.screenId)).l
    const record = s.f.record(s.screenId)
    const seen = [l()]
    for (const key of ['dir', 'wrap', 'alignItems', 'justifyContent', 'rowGap', 'columnGap', 'topPadding', 'leftPadding', 'horizontalSizing']) {
      record.flex = { ...record.flex, [key]: 'x' }
      seen.push(l())
    }
    delete record.flex
    record.grid = { rows: [{ type: 'flex', value: 1 }], columns: [] }
    seen.push(l())
    record.grid.rows[0] = { type: 'fixed', value: 1 }
    seen.push(l())
    record.grid.rows[0] = { type: 'fixed', value: 2 }
    seen.push(l())
    expect(new Set(seen).size).toBe(seen.length)
  })

  it('reads distances, the layout, the shape and what is gone', () => {
    const s = placed()
    const copy = s.componentOf(s.unit).instance()
    s.shape(s.screenId).appendChild(copy)
    Object.assign(s.f.record(copy.id), { x: 1000, y: 30 })
    const read = () => readDesign(s.f.penpot, s.lock)[s.unit]
    expect(read()).toMatchObject({ gone: false, lay: false, f: [70, 30, 600, 600, 0, 0, 0], copies: [{ id: copy.id, box: [930, 0, 120, 40, 0], abs: false }] })
    expect(read().kids).toContainEqual([s.unit, 20, 10, 120, 40, 0])
    s.f.record(s.screenId).flex = { dir: 'row' }
    s.f.record(copy.id).layoutChild = { absolute: true }
    expect(read()).toMatchObject({ lay: true, copies: [{ abs: true }] })
    s.shape(copy.id).remove()
    expect(readDesign(s.f.penpot, { units: [{ ...s.lock.units[0], copy: s.out }] })[s.unit].stray).toBe(true)
    s.shape(s.screenId).remove()
    expect(read()).toMatchObject({ gone: true, lay: false, f: null, l: '', copies: [], kids: [] })
  })
})
