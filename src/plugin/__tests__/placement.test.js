// Where a shape lands in its parent. The fake counts as Penpot does without naturalChildOrdering (the
// default): parentIndex 0 is the back, appendChild adds at the back and insertChild counts from the top.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createFakePenpot10 } from '../api10/testing/fakePenpot10'
import { handleDrawShape, handleModifyShape } from '../drawHandlers/shapeHandlers'
import { handleConvertShapesToBoard } from '../drawHandlers/convertHandlers'
import { handleCreateShapeFromSvg } from '../mainHandlers'
import { handleImportSvg } from '../api10/shapes'
import { componentHandlers } from '../api10/components'
import { placeInParent } from '../utils'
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
  it('SRS-10 FR-1.9: in a grid board insertChild chooses the cell, and layoutCell sets it', () => {
    const b = layout('grid')
    const calls = []
    const shape = { id: 'x', setParentIndex: (i) => calls.push(['order', i]) }
    const grid = { id: b, grid: {}, children: [1, 2, 3], insertChild: (i, s) => calls.push(['insert', i, s.id]) }
    placeInParent(grid, shape)
    placeInParent(grid, shape, 1)
    placeInParent(grid, { ...shape, parent: { id: b } }) // stays
    placeInParent(grid, { ...shape, parent: { id: b } }, 2)
    expect(calls).toEqual([['insert', 3, 'x'], ['insert', 1, 'x'], ['order', 2]])
    const c = make('c', b, { layoutCell: { row: 2, column: 3 } })
    expect(fake.record(c).layoutCell).toMatchObject({ row: 2, column: 3 })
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
