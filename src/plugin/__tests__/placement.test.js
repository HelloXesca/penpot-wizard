// Where a shape lands in its parent. The fake counts as Penpot does without naturalChildOrdering (the
// default): parentIndex 0 is the back, appendChild adds at the back and insertChild counts from the top.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createFakePenpot10 } from '../api10/testing/fakePenpot10'
import { handleDrawShape, handleModifyShape, handleCloneShape } from '../drawHandlers/shapeHandlers'
import { handleConvertShapesToBoard } from '../drawHandlers/convertHandlers'
import { handleCreateShapeFromSvg } from '../mainHandlers'
import { handleCreateGroup, handleCreateBoolean } from '../drawHandlers/compoundHandlers'
import { handleImportSvg } from '../api10/shapes'
import { componentHandlers } from '../api10/components'
import { API10_QUERY_TYPES as Q } from '../api10/queryTypes'

let fake
beforeEach(() => {
  fake = createFakePenpot10({ reverseChildrenWhenNotNatural: true, strictIndexes: true })
  globalThis.penpot = fake.penpot
})
afterEach(() => { delete globalThis.penpot })

const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>'
const make = (name, parentId, more = {}, shapeType = 'rectangle') => {
  const r = handleDrawShape({ shapeType, params: { name, ...(parentId && { parentId }), ...more } })
  expect(r.success, r.message).toBe(true)
  return r.payload.shape.id
}
const board = (name = 'Card', parentId) => make(name, parentId, {}, 'board')
/** Names of a parent's children, back to front (parentIndex order). */
const stack = (id) => fake.record(id).childIds.map((c) => fake.record(c).name)
const rootStack = () => stack(fake.penpot.currentPage.root.id)

describe('SRS-10 FR-1.9: in a board without layout or a group, a new child is on top', () => {
  it('SRS-10 FR-1.9: a label drawn after its button is in front of it', () => {
    const b = board()
    make('button', b)
    make('label', b)
    expect(stack(b)).toEqual(['button', 'label'])
  })
  it('SRS-10 FR-1.9: parentIndex is the place from the back, as the tools say', () => {
    const b = board()
    make('a', b, { parentIndex: 0 })
    make('b', b, { parentIndex: 1 })
    make('c', b, { parentIndex: 2 })
    make('back', b, { parentIndex: 0 })
    make('second', b, { parentIndex: 1 })
    expect(stack(b)).toEqual(['back', 'second', 'a', 'b', 'c'])
  })
  it('SRS-10 FR-1.9: indexes past the end keep their order', () => {
    const b = board()
    make('five', b, { parentIndex: 5 })
    make('six', b, { parentIndex: 6 })
    make('seven', b, { parentIndex: 7 })
    expect(stack(b)).toEqual(['five', 'six', 'seven'])
  })
  it('SRS-10 FR-1.9: modify-shape into another board puts the shape on top', () => {
    const b = board()
    make('button', b)
    const label = make('label')
    handleModifyShape({ shapeId: label, propertiesToModify: { parentId: b } })
    expect(stack(b)).toEqual(['button', 'label'])
  })
  it('SRS-10 FR-1.9: modify-shape naming the same parent without an index keeps the place', () => {
    const b = board()
    const button = make('button', b)
    make('label', b)
    handleModifyShape({ shapeId: button, propertiesToModify: { parentId: b } })
    expect(stack(b)).toEqual(['button', 'label'])
  })
  it('SRS-10 FR-1.9: create-shape-from-svg is on top, in a board and on the page', () => {
    const b = board()
    make('button', b)
    handleCreateShapeFromSvg({ svgString: svg, params: { parentId: b, name: 'icon' } })
    handleCreateShapeFromSvg({ svgString: svg, params: { name: 'loose' } })
    handleCreateShapeFromSvg({ svgString: svg, params: { parentId: b, name: 'under', zIndex: 0 } })
    expect(stack(b)).toEqual(['under', 'button', 'icon'])
    expect(rootStack()).toEqual(['Card', 'loose'])
  })
  it('SRS-10 FR-1.9: import-svg into a board is on top', () => {
    const b = board()
    make('button', b)
    expect(handleImportSvg({ svg, name: 'icon', parentId: b }).success).toBe(true)
    expect(stack(b)).toEqual(['button', 'icon'])
  })
  it('SRS-10 FR-1.9: place-component into a board is on top', async () => {
    const source = board('Chip')
    const h = componentHandlers[Q.CREATE_COMPONENT]
    const c = await h.run({ shapeIds: [source], name: 'Chip' })
    const b = board()
    make('button', b)
    const r = await componentHandlers[Q.PLACE_COMPONENT].run({ componentId: c.payload.componentId, parentId: b, name: 'placed' }, {})
    expect(r.success, r.message).toBe(true)
    expect(stack(b)).toEqual(['button', 'placed'])
  })
  it('SRS-10 FR-1.9: convert-to-board takes the place of the shape it wraps', () => {
    const b = board()
    make('under', b)
    const mid = make('mid', b)
    make('over', b)
    expect(handleConvertShapesToBoard({ shapeIds: [mid], name: 'wrap' }).success).toBe(true)
    expect(stack(b)).toEqual(['under', 'wrap', 'over'])
  })
})

describe('SRS-10 FR-1.9: in a flex board, a new child is last in the flow', () => {
  const flexBoard = () => {
    const b = board('Row')
    fake.record(b).flex = {}
    return b
  }
  // a flex board's flow runs from the front (high parentIndex) to the back
  const flow = (id) => stack(id).reverse()
  it('SRS-10 FR-1.9: the first drawn is the first in the row, for every tool', () => {
    const b = flexBoard()
    make('one', b)
    make('two', b)
    handleImportSvg({ svg, name: 'three', parentId: b })
    handleCreateShapeFromSvg({ svgString: svg, params: { parentId: b, name: 'four' } })
    expect(flow(b)).toEqual(['one', 'two', 'three', 'four'])
  })
  it('SRS-10 FR-1.9: parentIndex 0, 1, 2 given in order stays first to last', () => {
    const b = flexBoard()
    make('one', b, { parentIndex: 0 })
    make('two', b, { parentIndex: 1 })
    make('three', b, { parentIndex: 2 })
    expect(flow(b)).toEqual(['one', 'two', 'three'])
  })
})

describe('SRS-10 FR-1.9: places in a layout, and past the end', () => {
  const layout = (kind) => {
    const b = board('Box')
    fake.record(b)[kind] = {}
    return b
  }
  const flow = (id) => stack(id).reverse()
  const modify = (shapeId, propertiesToModify) => {
    const r = handleModifyShape({ shapeId, propertiesToModify })
    expect(r.success, r.message).toBe(true)
  }
  const three = (b, more = {}) => ['a', 'b', 'c'].map((name) => make(name, b, more))

  it('SRS-10 FR-1.9: a flex board keeps the drawing order, also with layoutChild', () => {
    const b = layout('flex')
    const ids = three(b, { layoutChild: { horizontalSizing: 'fill' } })
    expect(flow(b)).toEqual(['a', 'b', 'c'])
    for (const id of ids) expect(fake.record(id).layoutChild.horizontalSizing).toBe('fill')
  })
  it('SRS-10 FR-1.9: indexes 0, 1, 2 give the flow, in any drawing order', () => {
    const b = layout('flex')
    make('c', b, { parentIndex: 2 })
    make('a', b, { parentIndex: 0 })
    make('b', b, { parentIndex: 1 })
    expect(flow(b)).toEqual(['a', 'b', 'c'])
  })
  it('SRS-10 FR-1.9: past the end is last in the flow, on top in a plain board, and nothing is stored', () => {
    const row = layout('flex')
    make('one', row)
    const far = make('far', row, { parentIndex: 9 })
    make('next', row)
    expect(flow(row)).toEqual(['one', 'far', 'next'])
    modify(far, { parentIndex: 40 })
    expect(flow(row)).toEqual(['one', 'next', 'far'])
    const plain = board('Plain')
    const button = make('button', plain, { parentIndex: 2 })
    make('label', plain)
    expect(stack(plain)).toEqual(['button', 'label'])
    modify(button, { parentIndex: 40 })
    expect(stack(plain)).toEqual(['label', 'button'])
    modify(button, { parentIndex: -3 })
    expect(stack(plain)).toEqual(['button', 'label'])
    expect(fake.record(far).pluginData).toEqual({})
    expect(fake.record(button).pluginData).toEqual({})
  })
  it('SRS-10 FR-1.9: an index an older version stored on a shape moves nothing', () => {
    const b = board()
    const old = make('old', b)
    fake.record(old).pluginData.zIndex = '7'
    make('new', b)
    expect(stack(b)).toEqual(['old', 'new'])
  })
  it('SRS-10 FR-1.9: layoutChild.zIndex is the parentIndex, and past the end is the highest', () => {
    const b = layout('flex')
    make('a', b)
    make('b', b)
    make('c', b, { layoutChild: { zIndex: 12 } })
    expect(flow(b)).toEqual(['c', 'a', 'b'])
  })
  it.each([
    ['naming the parent', (b) => ({ parentId: b })],
    ['without the parent', () => ({})],
  ])('SRS-10 FR-1.9: a shape moves to a later and an earlier place in the flow, %s', (_, parent) => {
    const b = layout('flex')
    const [a, , c] = three(b)
    modify(a, { ...parent(b), parentIndex: 1 })
    expect(flow(b)).toEqual(['b', 'a', 'c'])
    modify(a, { ...parent(b), parentIndex: 2 })
    expect(flow(b)).toEqual(['b', 'c', 'a'])
    modify(c, { ...parent(b), parentIndex: 0 })
    expect(flow(b)).toEqual(['c', 'b', 'a'])
  })
  it('SRS-10 FR-1.9: naming the same flex board without an index keeps the place', () => {
    const b = layout('flex')
    const [a] = three(b)
    modify(a, { parentId: b })
    expect(flow(b)).toEqual(['a', 'b', 'c'])
  })
})

describe('SRS-10 FR-1.9: a new child of a grid board gets a cell', () => {
  const track = () => ({ type: 'flex', value: 1 })
  const grid = (rows, columns, dir = 'row') => {
    const b = board('Grid')
    fake.record(b).grid = { dir, rows: Array.from({ length: rows }, track), columns: Array.from({ length: columns }, track) }
    return b
  }
  const cell = (id) => `${fake.record(id).layoutCell?.row},${fake.record(id).layoutCell?.column}`
  const cells = (b) => Object.fromEntries(fake.record(b).childIds.map((c) => [fake.record(c).name, cell(c)]))
  const size = (b) => `${fake.record(b).grid.rows.length}x${fake.record(b).grid.columns.length}`
  const many = (b, names) => names.split('').map((name) => make(name, b))

  it('SRS-10 FR-1.9: with parentId only, in reading order', () => {
    const b = grid(2, 3)
    many(b, 'abcd')
    expect(cells(b)).toEqual({ a: '1,1', b: '1,2', c: '1,3', d: '2,1' })
    expect(fake.calls).not.toContain('grid.addRow')
  })
  it('SRS-10 FR-1.9: layoutCell in any order lands as asked, also with parentIndex', () => {
    const b = grid(2, 3)
    for (const [name, row, column] of [['d', 2, 2], ['a', 1, 1], ['c', 2, 1], ['b', 1, 3]]) {
      make(name, b, { layoutCell: { row, column }, parentIndex: 1 })
    }
    expect(cells(b)).toEqual({ d: '2,2', a: '1,1', c: '2,1', b: '1,3' })
    expect(fake.calls).not.toContain('shape.insertChild')
    expect(fake.calls.filter((c) => c === 'grid.appendChild')).toHaveLength(4) // one per shape
  })
  it('SRS-10 FR-1.9: spans are taken, absolute children are not, and half a cell is not a place', () => {
    const b = grid(3, 2)
    make('wide', b, { layoutCell: { row: 1, column: 1, columnSpan: 2 } })
    const [float] = many(b, 'f')
    fake.record(float).layoutChild = { absolute: true }
    make('x', b, { layoutCell: { row: 3 } })
    make('tall', b, { layoutCell: { row: 2, column: 2, rowSpan: 2 } })
    many(b, 'yz') // z: 3,2 is under the tall one, so a row is added
    expect(cells(b)).toEqual({ wide: '1,1', f: '2,1', x: '2,1', tall: '2,2', y: '3,1', z: '4,1' })
    expect(size(b)).toBe('4x2')
  })
  it.each([
    ['row', { a: '1,1', b: '1,2', c: '2,1', d: '2,2', e: '3,1' }, '3x2'],
    ['column', { a: '1,1', b: '2,1', c: '1,2', d: '2,2', e: '1,3' }, '2x3'],
  ])('SRS-10 FR-1.9: a full grid with dir %s gets one more track', (dir, expected, after) => {
    const b = grid(2, 2, dir)
    many(b, 'abcde')
    expect(cells(b)).toEqual(expected)
    expect(size(b)).toBe(after)
  })
  it('SRS-10 FR-1.9: a grid without rows or columns gets them', () => {
    const b = grid(0, 0)
    many(b, 'ab')
    expect(cells(b)).toEqual({ a: '1,1', b: '2,1' })
    expect(size(b)).toBe('2x1')
    const down = grid(0, 0, 'column')
    many(down, 'cd')
    expect(cells(down)).toEqual({ c: '1,1', d: '1,2' })
    expect(size(down)).toBe('1x2')
  })
  it('SRS-10 FR-1.9: SVG, import, place-component, modify and clone get cells too', async () => {
    const source = board('Chip')
    const c = await componentHandlers[Q.CREATE_COMPONENT].run({ shapeIds: [source], name: 'Chip' })
    const b = grid(2, 3)
    handleCreateShapeFromSvg({ svgString: svg, params: { parentId: b, name: 'svg', zIndex: 0 } })
    handleImportSvg({ svg, name: 'import', parentId: b })
    await componentHandlers[Q.PLACE_COMPONENT].run({ componentId: c.payload.componentId, parentId: b, name: 'placed' }, {})
    const loose = make('loose')
    handleModifyShape({ shapeId: loose, propertiesToModify: { parentId: b } })
    expect(handleCloneShape({ shapeId: make('other'), parentId: b, name: 'clone' }).success).toBe(true)
    expect(cells(b)).toEqual({ svg: '1,1', import: '1,2', placed: '1,3', loose: '2,1', clone: '2,2' })
  })
  it('SRS-10 FR-1.9: convert-to-board keeps the cell and the spans', () => {
    const b = grid(2, 3)
    many(b, 'a')
    const mid = make('mid', b, { layoutCell: { row: 2, column: 2, columnSpan: 2 } })
    expect(handleConvertShapesToBoard({ shapeIds: [mid], name: 'wrap' }).success).toBe(true)
    expect(cells(b)).toEqual({ a: '1,1', wrap: '2,2' })
    const wrap = fake.record(b).childIds.map((id) => fake.record(id)).find((r) => r.name === 'wrap')
    expect(wrap.layoutCell.columnSpan).toBe(2)
  })
  it('SRS-10 FR-1.9: layoutCell moves a child that is already there, and no layoutCell leaves it', () => {
    const b = grid(2, 3)
    const [a] = many(b, 'ab')
    handleModifyShape({ shapeId: a, propertiesToModify: { parentId: b } })
    expect(cell(a)).toBe('1,1')
    handleModifyShape({ shapeId: a, propertiesToModify: { layoutCell: { row: 2, column: 3 } } })
    expect(cell(a)).toBe('2,3')
    handleModifyShape({ shapeId: a, propertiesToModify: { parentId: b, layoutCell: { row: 2, column: 1 } } })
    expect(cell(a)).toBe('2,1')
    expect(stack(b)).toEqual(['b', 'a'])
    handleModifyShape({ shapeId: a, propertiesToModify: { parentIndex: 0 } })
    expect(stack(b)).toEqual(['a', 'b'])
    expect(cells(b)).toEqual({ a: '2,1', b: '1,2' })
  })
  it('SRS-10 FR-1.9: a cell past the tracks gets the rows and columns it needs', () => {
    const b = grid(2, 3)
    many(b, 'ab')
    make('x', b, { layoutCell: { row: 4, column: 2 } })
    expect(cells(b)).toEqual({ a: '1,1', b: '1,2', x: '4,2' })
    expect(size(b)).toBe('4x3')
    const [y] = many(b, 'y')
    handleModifyShape({ shapeId: y, propertiesToModify: { layoutCell: { row: 2, column: 5 } } })
    expect(cell(y)).toBe('2,5')
    expect(size(b)).toBe('4x5')
  })
  it.each([
    ['a row of 0', { row: 0, column: 1 }, /counted from 1/],
    ['a negative column', { row: 1, column: -1 }, /counted from 1/],
    ['half a row', { row: 1.5, column: 1 }, /whole numbers/],
    ['more than 50 tracks away', { row: 40, column: 20 }, /more than 50/],
  ])('SRS-10 FR-1.9: %s is refused', (_, layoutCell, message) => {
    const b = grid(2, 3)
    const r = handleDrawShape({ shapeType: 'rectangle', params: { name: 'x', parentId: b, layoutCell } })
    expect(r.success).toBe(false)
    expect(r.message).toMatch(message)
    expect(size(b)).toBe('2x3')
    expect(stack(b)).toEqual([])
  })
  it('SRS-10 FR-1.9: 50 new tracks are still added', () => {
    const b = grid(2, 3)
    make('x', b, { layoutCell: { row: 52, column: 1 } })
    expect(size(b)).toBe('52x3')
  })
  it('SRS-10 FR-1.9: a taken cell pushes the others on', () => {
    const b = grid(2, 3)
    many(b, 'ab')
    make('x', b, { layoutCell: { row: 1, column: 1 } })
    expect(cells(b)).toEqual({ x: '1,1', a: '1,2', b: '1,3' })
  })
  it('SRS-10 FR-1.9: convert-to-board takes the old cell without pushing the neighbours', () => {
    const b = grid(2, 3)
    const [, second] = many(b, 'abcd')
    expect(handleConvertShapesToBoard({ shapeIds: [second], name: 'wrap' }).success).toBe(true)
    expect(cells(b)).toEqual({ a: '1,1', wrap: '1,2', c: '1,3', d: '2,1' })
  })
  it('SRS-10 FR-1.9: convert-to-board keeps a row span', () => {
    const b = grid(2, 3)
    const tall = make('tall', b, { layoutCell: { row: 1, column: 2, rowSpan: 2 } })
    handleConvertShapesToBoard({ shapeIds: [tall], name: 'wrap' })
    const wrap = fake.record(b).childIds.map((id) => fake.record(id)).find((r) => r.name === 'wrap')
    expect(wrap.layoutCell).toMatchObject({ row: 1, column: 2, rowSpan: 2 })
  })
  it('SRS-10 FR-1.9: convert-to-board of an absolute child stays absolute, in no cell', () => {
    const b = grid(2, 3)
    many(b, 'a')
    const float = make('float')
    handleModifyShape({ shapeId: float, propertiesToModify: { parentId: b } })
    Object.assign(fake.record(float), { layoutCell: undefined, layoutChild: { absolute: true }, x: 70, y: 80 })
    handleConvertShapesToBoard({ shapeIds: [float], name: 'wrap' })
    const wrap = fake.record(b).childIds.map((id) => fake.record(id)).find((r) => r.name === 'wrap')
    expect(wrap.layoutChild.absolute).toBe(true)
    expect(wrap.layoutCell?.row).toBeUndefined()
    expect([wrap.x, wrap.y]).toEqual([70, 80])
    expect(fake.calls.filter((c) => c === 'grid.appendChild')).toHaveLength(2) // a and float, not the board
  })
  const snapshot = (id) => JSON.stringify([fake.record(id).name, fake.record(id).fills, fake.record(id).layoutCell])
  it.each([
    ['row 0 alone', { row: 0 }, /counted from 1/],
    ['a column span of 0', { columnSpan: 0 }, /counted from 1/],
    ['half a row span', { rowSpan: 1.5 }, /whole numbers/],
    ['row 80 alone', { row: 80 }, /more than 50/],
    ['a row span of 200', { rowSpan: 200 }, /more than 50/],
    ['cell and span together past the limit', { row: 30, column: 1, rowSpan: 30 }, /more than 50/],
  ])('SRS-10 FR-1.9: %s is refused before anything is written', (_, layoutCell, message) => {
    const b = grid(2, 3)
    const [a] = many(b, 'a')
    fake.record(a).fills = [{ fillColor: '#000000' }]
    const before = snapshot(a)
    const group = vi.spyOn(fake.penpot, 'group')
    const change = { name: 'renamed', fills: [{ fillColor: '#ff0000' }], layoutCell }
    for (const r of [
      handleModifyShape({ shapeId: a, propertiesToModify: change, propertiesToRemove: ['fills'] }),
      handleModifyShape({ shapeId: make('loose'), propertiesToModify: { ...change, parentId: b } }),
      handleDrawShape({ shapeType: 'rectangle', params: { ...change, parentId: b } }),
      handleCloneShape({ shapeId: a, ...change }),
      handleCreateGroup({ shapeIds: [a], ...change }),
      handleCreateBoolean({ boolType: 'union', shapeIds: [a, a], ...change }),
    ]) {
      expect(r.success, r.message).toBe(false)
      expect(r.message).toMatch(message)
    }
    expect(snapshot(a)).toBe(before)
    expect(stack(b)).toEqual(['a'])
    expect(rootStack().filter((name) => name === 'renamed')).toEqual([])
    expect(size(b)).toBe('2x3')
    expect(fake.calls).not.toContain('shape.clone')
    expect(group).not.toHaveBeenCalled()
  })
  it('SRS-10 FR-1.9: a row or a span alone that fits is set on a child that is there', () => {
    const b = grid(2, 3)
    const [a] = many(b, 'a')
    const r = handleModifyShape({ shapeId: a, propertiesToModify: { layoutCell: { row: 3 } } })
    expect(r.success, r.message).toBe(true)
    expect(cell(a)).toBe('3,1')
    expect(handleModifyShape({ shapeId: a, propertiesToModify: { layoutCell: { rowSpan: 49 } } }).success).toBe(true)
    // the span counts from the row the child is in
    expect(handleModifyShape({ shapeId: a, propertiesToModify: { layoutCell: { rowSpan: 51 } } }).success).toBe(false)
  })
  it('SRS-10 FR-1.9: convert-to-board of an absolute grid child moves nobody', () => {
    const b = grid(2, 3)
    many(b, 'a')
    const float = make('float', b)
    Object.assign(fake.record(float), { layoutCell: undefined, layoutChild: { absolute: true } })
    many(b, 'bcd')
    const before = cells(b)
    delete before.float
    expect(handleConvertShapesToBoard({ shapeIds: [float], name: 'wrap' }).success).toBe(true)
    expect(cells(b)).toMatchObject(before)
    expect(stack(b)).toEqual(['a', 'wrap', 'b', 'c', 'd'])
  })
  it('SRS-10 FR-1.9: convert-to-board of an absolute flex child stays absolute, in its place', () => {
    const b = board('Row')
    fake.record(b).flex = {}
    make('a', b)
    const float = make('float', b)
    make('c', b)
    fake.record(float).layoutChild = { absolute: true }
    const before = stack(b)
    handleConvertShapesToBoard({ shapeIds: [float], name: 'wrap' })
    expect(stack(b)).toEqual(before.map((n) => (n === 'float' ? 'wrap' : n)))
    const wrap = fake.record(b).childIds.map((id) => fake.record(id)).find((r) => r.name === 'wrap')
    expect(wrap.layoutChild.absolute).toBe(true)
  })
  it('SRS-10 FR-1.9: converting a grid child without a cell puts the board into the grid', () => {
    const b = grid(2, 3)
    const [, lost] = many(b, 'ab')
    delete fake.record(lost).layoutCell
    expect(handleConvertShapesToBoard({ shapeIds: [lost], name: 'wrap' }).success).toBe(true)
    expect(cells(b)).toEqual({ a: '1,1', wrap: '1,2' })
  })
})
