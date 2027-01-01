// SRS-36 FR-1.1, FR-1.3, FR-2.2: the lock in the file and the design read for it (AC-2).
import { describe, it, expect, afterEach } from 'vitest'
import { clearLock, mark, readDesign, readLock, writeLock } from '../moveLockFile.js'
import { moveFile } from './moveFixtures.js'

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
    expect(readLock(s.f.penpot).rest[s.screenId]).toEqual({ g: [2, 2], kids: [[s.unit, 300, 0, 120, 40]] })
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
      main: { parent: s.screenId }, copies: [{ id: copy.id }], count: 2, g: [2, 2],
      name: 'Secret family / Secret button', screen: 'Secret screen',
    })
  })
})
