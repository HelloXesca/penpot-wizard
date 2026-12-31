// SRS-34 FR-3.2, FR-3.3, FR-3.5: the page summary of the plugin, on a made-up page.
// @covers SRS-34 FR-3.2 FR-3.3 FR-3.5
import { describe, it, expect } from 'vitest'
import { freePlace, readPageSummary } from '../pageSummary.js'

const shape = (type, x, y, width = 100, height = 50, extra = {}) => ({ id: `${type}-${x}-${y}`, name: `${type} ${x}`, type, x, y, width, height, rotation: 0, ...extra })
const board = (x, y, w, h, extra) => {
  const b = shape('board', x, y, w, h, extra)
  Object.defineProperty(b, 'children', { get: () => { throw new Error('only the top level is read') } })
  return b
}
const penpot = (children, sets) => ({
  currentPage: { id: 'p1', name: 'Home', root: { children } },
  library: { local: { tokens: { sets: sets ?? [] } } },
})
const row = (n) => Array.from({ length: n }, (_, i) => board(i * 500, 0, 390, 844))

describe('SRS-34 AC-4: freePlace (FR-3.3)', () => {
  it('is 0, 0 on an empty page', () => {
    expect(freePlace([])).toEqual({ x: 0, y: 0 })
  })

  it('is 200 px right of the widest thing, also when that is not a board, at the height of the highest board', () => {
    expect(freePlace([shape('board', 0, 100), shape('board', 300, 40), shape('rectangle', 900, -500, 80)])).toEqual({ x: 1180, y: 40 })
  })

  it('with no board takes the height of the highest shape, also with negative positions', () => {
    expect(freePlace([shape('text', -900, -30), shape('ellipse', -500, 10, 40)])).toEqual({ x: -260, y: -30 })
  })

  it('on 200 seeded pages, is right of every shape by at least 200 px', () => {
    let a = 34
    const r = (n) => { a = (a * 16807) % 2147483647; return a % n }
    for (let i = 0; i < 200; i += 1) {
      const shapes = Array.from({ length: 1 + r(30) }, () => shape(r(2) ? 'board' : 'rectangle', r(20000) - 10000, r(20000) - 10000, 1 + r(2000), 1 + r(2000)))
      const free = freePlace(shapes)
      for (const s of shapes) expect(free.x).toBeGreaterThanOrEqual(s.x + s.width + 200)
    }
  })
})

describe('SRS-34 AC-4: readPageSummary (FR-3.2, FR-3.5)', () => {
  it.each([[0, 0, 0], [1, 1, 0], [20, 20, 0], [21, 20, 1], [25, 20, 5]])('%s boards: %s listed, %s more', (n, listed, more) => {
    const out = readPageSummary(penpot(row(n)))
    expect(out.boards).toHaveLength(listed)
    expect(out.moreBoards).toBe(more)
    expect(out.boards.map((b) => b.x)).toEqual(row(listed).map((b) => b.x)) // page order
    expect(out.free).toEqual(n ? { x: (n - 1) * 500 + 590, y: 0 } : { x: 0, y: 0 })
  })

  it('gives the page, and for a board its name (cut to 200), id, position and size; other shapes are not listed', () => {
    const out = readPageSummary(penpot([shape('rectangle', 0, 0), board(10, 20, 390, 844, { name: 'n'.repeat(500) })]))
    expect(out).toMatchObject({ pageId: 'p1', pageName: 'Home' })
    expect(out.boards).toEqual([{ id: 'board-10-20', name: 'n'.repeat(200), x: 10, y: 20, width: 390, height: 844 }])
  })

  it('counts a turned shape by its bounds', () => {
    const turned = shape('rectangle', 0, 0, 100, 400, { rotation: 90, bounds: { x: -150, y: 150, width: 400, height: 100 } })
    expect(readPageSummary(penpot([turned])).free).toEqual({ x: 450, y: 150 })
  })

  it.each([[0, 0, 0], [10, 10, 0], [12, 10, 2]])('%s active token sets: %s names, %s more', (n, listed, more) => {
    const sets = [{ name: 'Off', active: false }, ...Array.from({ length: n }, (_, i) => ({ name: `Set ${i}`, active: true }))]
    const out = readPageSummary(penpot([], sets))
    expect(out.tokenSets).toEqual(Array.from({ length: listed }, (_, i) => `Set ${i}`))
    expect(out.moreTokenSets).toBe(more)
  })

  it('gives no token sets when they cannot be read', () => {
    const pp = penpot([])
    pp.library = undefined
    expect(readPageSummary(pp)).toMatchObject({ tokenSets: [], moreTokenSets: 0 })
  })
})
