/**
 * SRS-34 FR-3: what the panel needs to tell an agent about the open page, read from the top level only
 * (FR-3.5). Raw names and numbers: the panel cleans them and writes the block. No timers (hardenRealm).
 */

const GAP = 200
const MAX_BOARDS = 20
const MAX_SETS = 10

/**
 * FR-3.3: where a new board can go: 200 px to the right of everything, at the height of the highest
 * top-level board (of the highest shape when there is no board); 0, 0 on an empty page.
 * @param {{ type: string, x: number, y: number, width: number, height: number }[]} shapes top-level
 * @returns {{ x: number, y: number }}
 */
export function freePlace(shapes) {
  if (!shapes.length) return { x: 0, y: 0 }
  const boards = shapes.filter((s) => s.type === 'board')
  return {
    x: Math.max(...shapes.map((s) => s.x + s.width)) + GAP,
    y: Math.min(...(boards.length ? boards : shapes).map((s) => s.y)),
  }
}

// a turned shape covers what its bounds say, not its own x, y, width and height
export const box = (s) => {
  const { x, y, width, height } = s.rotation % 180 ? s.bounds : s
  return { type: s.type, x, y, width, height }
}

const tokenSetNames = (pp) => {
  try {
    return Array.from(pp.library.local.tokens.sets).filter((s) => s.active).map((s) => String(s.name))
  } catch {
    return []
  }
}

export function readPageSummary(pp) {
  const page = pp.currentPage
  const shapes = Array.from(page.root.children ?? [])
  const boards = shapes.filter((s) => s.type === 'board')
  const sets = tokenSetNames(pp)
  return {
    pageId: page.id,
    pageName: String(page.name),
    boards: boards.slice(0, MAX_BOARDS).map((s) => ({
      id: s.id, name: String(s.name).slice(0, 200), x: s.x, y: s.y, width: s.width, height: s.height,
    })),
    moreBoards: Math.max(0, boards.length - MAX_BOARDS),
    free: freePlace(shapes.map(box)),
    tokenSets: sets.slice(0, MAX_SETS),
    moreTokenSets: Math.max(0, sets.length - MAX_SETS),
  }
}
