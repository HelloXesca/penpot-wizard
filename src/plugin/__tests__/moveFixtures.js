// A small file for the tests of SRS-25 part 3: a home board and screens with mains in them, on one page.
import { createFakePenpot10 } from '../api10/testing/fakePenpot10.js'
import { unitState, forgetCopies } from '../dsReads.js'
import { buildLock, readLock, writeLock } from '../moveLockFile.js'

export function moveFile(options = {}) {
  const f = createFakePenpot10(options)
  globalThis.penpot = f.penpot
  forgetCopies()
  const page = f.penpot.currentPage
  const [p1, p2] = f.pages()
  const shape = (id) => f.penpot.currentFile.pages.map((p) => p.getShapeById(id)).find(Boolean)
  const lib = () => f.penpot.library.local
  const board = (name, extra = {}, pageId = p1.id) => f.shapeOn(pageId, 'board', { name, width: 600, height: 600, ...extra })
  const inside = (parentId, type, extra = {}) => f.childOf(parentId, type, extra)
  const main = (parentId, name, extra = {}) => {
    const id = inside(parentId, 'board', { name, width: 120, height: 40, ...extra })
    inside(id, 'rect', { name: 'bg' })
    lib().createComponent([shape(id)])
    return id
  }
  const home = board('COMPONENTS', { x: 1000, flex: { dir: 'row' } })
  const screen = (kind = 'plain') => {
    const layout = kind === 'flex' ? { flex: { dir: 'column' } } : kind === 'grid' ? { grid: { rows: [{}, {}], columns: [{}, {}] } } : {}
    return board('Checkout', layout)
  }
  const stateOf = (id) => unitState(shape(id), f.activePageId())
  const expectsOf = (id, extra = {}) => ({ ...stateOf(id), homeId: home, mates: [], ...extra })
  // the unit the lock says is being moved, or null
  const record = () => {
    const unit = readLock(f.penpot)?.units.find((u) => u.st === 'moving')
    return unit ? JSON.stringify(unit) : null
  }
  /** The lock of a run of these units, as MOVE_BEGIN writes it. */
  const lockFor = (ids, run = 'move-1') => {
    const lock = buildLock(f.penpot, { run, ver: { createdAt: 'then', label: 'before' }, units: ids.map((id) => ({ id, homeId: home })) })
    writeLock(f.penpot, lock)
    return lock
  }
  // as Penpot's layout does: a child of a flex board stands inside it after the wait
  f.penpot.waitForLayoutUpdate = async () => {
    for (const board of f.penpot.currentFile.pages.flatMap((p) => p.root.children).map((s) => f.record(s.id))) {
      if (!board.flex) continue
      for (const c of board.childIds.map((id) => f.record(id))) {
        const out = c.x < board.x || c.y < board.y || c.x >= board.x + board.width || c.y >= board.y + board.height
        if (out) Object.assign(c, { x: board.x, y: board.y })
      }
    }
  }
  const kids = (id) => Array.from(shape(id).children ?? [], (c) => c.id)
  const componentOf = (id) => shape(id).component()
  return { f, page, p1, p2, shape, board, inside, main, home, screen, stateOf, expectsOf, record, lockFor, kids, componentOf }
}
