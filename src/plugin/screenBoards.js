/** SRS-34 FR-8.2, FR-8.8: the boards of a build-screens call, and the removal of those left empty. */
import { box, freePlace, readPageSummary } from './pageSummary'
import { removeCreated } from './utils'

export const SCREEN_GAP = 60

/** FR-8.2: the x of each board, from `x0`, in the order given. */
export const rowOf = (x0, widths, gap = SCREEN_GAP) => widths.map((_, i) => widths.slice(0, i).reduce((x, w) => x + w + gap, x0))

// No await between reading the free place and creating: two calls cannot take the same place
function createRow(screens) {
  const free = freePlace(Array.from(penpot.currentPage.root.children ?? []).map(box))
  const xs = rowOf(free.x, screens.map((s) => s.width))
  const made = []
  try {
    const boards = screens.map(({ name, width, height }, i) => {
      const board = penpot.createBoard()
      made.push(board)
      board.name = name
      board.resize(width, height)
      board.x = xs[i]
      board.y = free.y
      return { id: board.id, name, x: xs[i], y: free.y, width, height }
    })
    return { success: true, payload: { boards, page: readPageSummary(penpot) } }
  } catch (error) {
    const stayed = made.map((b) => removeCreated(b).note ?? '').join('')
    return { success: false, message: `${error.message}${stayed}` }
  }
}

// Penpot can ignore a remove(), so it is read back: such a board is named in `empty`. A board with a child is never
// removed. `missing` names those of `removed` that were gone before.
function removeEmptyBoards(ids) {
  const removed = []
  const kept = []
  const empty = []
  const missing = []
  for (const id of ids) {
    const board = penpot.currentPage.getShapeById(id)
    if (!board) { missing.push(id); removed.push(id) }
    else if (board.children?.length) kept.push(id)
    else (removeCreated(board).shapeId ? empty : removed).push(id)
  }
  return { success: true, payload: { removed, kept, empty, missing } }
}

export function handleScreenBoards(payload) {
  return payload?.removeEmpty ? removeEmptyBoards(payload.shapeIds) : createRow(payload?.screens ?? [])
}
