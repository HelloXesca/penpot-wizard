// The layout rule of the fake with `realGrid`, as the spike of SRS-36 saw Penpot: the move tests rest on it.
import { describe, it, expect } from 'vitest'
import { createFakePenpot10 } from '../api10/testing/fakePenpot10.js'

/** A 2x2 grid with `a`, `b`, `c` in its first three cells; `a` and `c` can leave and come back. */
function grid({ full = false } = {}) {
  const f = createFakePenpot10({ realGrid: true })
  const page = f.penpot.currentPage.id
  const id = f.shapeOn(page, 'board', { width: 400, height: 400, grid: { rows: [{}, {}], columns: [{}, {}] } })
  const cell = (row, column) => ({ layoutCell: { row, column, rowSpan: 1, columnSpan: 1 } })
  const [a, b, c] = [[1, 1], [1, 2], [2, 1]].map(([row, column]) => f.childOf(id, 'rect', cell(row, column)))
  const d = full ? f.childOf(id, 'rect', cell(2, 2)) : null
  f.layout()
  const shape = (x) => f.penpot.currentPage.getShapeById(x)
  const board = shape(id)
  const at = (x) => [shape(x).x, shape(x).y]
  const cellOf = (x) => [shape(x).layoutCell.row, shape(x).layoutCell.column]
  const leave = (x) => f.penpot.currentPage.root.appendChild(shape(x))
  const back = (x, row, column) => board.grid.appendChild(shape(x), row, column)
  return { f, board, a, b, c, d, at, cellOf, leave, back }
}

describe('SRS-36 FR-4.6: the fake grid', () => {
  it('SRS-36 FR-4.6: without a layout between leaving and coming back, the neighbours are pushed and stay drawn there', () => {
    const g = grid()
    g.leave(g.a)
    g.back(g.a, 1, 1)
    // the cells written back read right, the layers are drawn where they were pushed to
    for (const [x, row, column] of [[g.b, 1, 2], [g.c, 2, 1]]) Object.assign(g.f.record(x).layoutCell, { row, column })
    g.f.layout()
    expect([g.a, g.b, g.c].map(g.cellOf)).toEqual([[1, 1], [1, 2], [2, 1]])
    expect([g.a, g.b, g.c].map(g.at)).toEqual([[0, 0], [0, 200], [200, 200]])
    expect(g.board.grid.columns).toHaveLength(2)
  })

  it('SRS-36 FR-4.6: in a full grid an append to a cell that is still counted as taken adds a column', () => {
    const g = grid({ full: true })
    g.leave(g.a)
    g.back(g.a, 1, 1)
    expect(g.board.grid.columns).toHaveLength(3)
  })

  it('SRS-36 FR-4.6: with a layout between leaving and coming back nothing is pushed', async () => {
    const g = grid({ full: true })
    const was = [g.b, g.c, g.d].map(g.cellOf)
    g.leave(g.a)
    await g.f.penpot.waitForLayoutUpdate()
    g.back(g.a, 1, 1)
    expect([g.b, g.c, g.d].map(g.cellOf)).toEqual(was)
    expect(g.board.grid.columns).toHaveLength(2)
  })
})
