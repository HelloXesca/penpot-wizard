// Where a shape lands in its parent. The fake counts as Penpot does without naturalChildOrdering (the
// default): parentIndex 0 is the back, appendChild adds at the back and insertChild counts from the top.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createFakePenpot10 } from '../api10/testing/fakePenpot10'
import { handleDrawShape, handleModifyShape } from '../drawHandlers/shapeHandlers'
import { handleConvertShapesToBoard } from '../drawHandlers/convertHandlers'
import { handleCreateShapeFromSvg } from '../mainHandlers'
import { handleImportSvg } from '../api10/shapes'
import { componentHandlers } from '../api10/components'
import { API10_QUERY_TYPES as Q } from '../api10/queryTypes'
import { convertToBoard } from '../utils'

let fake
beforeEach(() => {
  fake = createFakePenpot10({ reverseChildrenWhenNotNatural: true })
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
  it('SRS-10 FR-1.9: indexes past the end keep their order, however they arrive', () => {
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
  it('SRS-10 FR-1.9: convertToBoard keeps the place among siblings', () => {
    const b = board()
    make('under', b)
    const mid = make('mid', b)
    make('over', b)
    convertToBoard(fake.penpot.currentPage.getShapeById(mid))
    expect(stack(b)).toEqual(['under', 'mid', 'over'])
  })
})

describe('SRS-10 FR-1.9: in a flex or grid board, a new child is last in the flow', () => {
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
