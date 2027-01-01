// SRS-36 section 5 (T-9): the kicks of a test build.
import { describe, it, expect } from 'vitest'
import { KICKS } from '../moveTry.js'

/** A grid as a kick sees it, with every write kept. */
function fakeGrid() {
  const writes = []
  const watch = (name, target) => new Proxy(target, {
    set(t, key, value) { writes.push(`${name}.${String(key)}=${value}`); t[key] = value; return true },
  })
  const children = [['a', 1, 1], ['b', 1, 2], ['c', 2, 1]].map(([id, row, column], i) => ({
    id,
    parentIndex: i,
    layoutCell: watch(id, { row, column, rowSpan: 1, columnSpan: 1 }),
    setParentIndex(n) { writes.push(`${id}.index=${n}`); this.parentIndex = n },
  }))
  const tracks = () => [{ type: 'flex', value: 1 }, { type: 'flex', value: 1 }]
  const grid = watch('grid', {
    rows: tracks(),
    columns: tracks(),
    rowGap: 8,
    setRow: (i, type, value) => writes.push(`setRow ${i} ${type} ${value}`),
    setColumn: (i, type, value) => writes.push(`setColumn ${i} ${type} ${value}`),
    appendChild: (child, row, column) => {
      writes.push(`append ${child.id} ${row},${column}`)
      child.parentIndex = 9
    },
  })
  return { parent: { grid, children }, writes }
}

describe('SRS-36 T-9 F: the kicks', () => {
  it('cells writes every value as it reads', () => {
    const { parent, writes } = fakeGrid()
    KICKS.cells(parent)
    expect(writes).toHaveLength(12)
    expect(writes.slice(0, 4)).toEqual(['a.row=1', 'a.column=1', 'a.rowSpan=1', 'a.columnSpan=1'])
  })

  it('track writes every track with its own type and value', () => {
    const { parent, writes } = fakeGrid()
    KICKS.track(parent)
    expect(writes).toEqual(['setRow 0 flex 1', 'setRow 1 flex 1', 'setColumn 0 flex 1', 'setColumn 1 flex 1'])
  })

  it('seat seats every other child in its cell again and restores the order', () => {
    const { parent, writes } = fakeGrid()
    KICKS.seat(parent, 'b')
    expect(writes.filter((w) => w.startsWith('append'))).toEqual(['append a 1,1', 'append c 2,1'])
    expect(parent.children.map((c) => c.parentIndex)).toEqual([0, 1, 2])
  })

  it('gap writes another gap and then the old one', () => {
    const { parent, writes } = fakeGrid()
    KICKS.gap(parent)
    expect(writes).toEqual(['grid.rowGap=9', 'grid.rowGap=8'])
  })
})
