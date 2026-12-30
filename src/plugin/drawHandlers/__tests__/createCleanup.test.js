import { describe, it, expect, vi, afterEach } from 'vitest'
import { handleDrawShape, handleCloneShape } from '../shapeHandlers.js'
import { handleCreateGroup, handleCreateBoolean } from '../compoundHandlers.js'
import { handleCreateShapeFromSvg } from '../../mainHandlers.js'
import { handleImportSvg } from '../../api10/shapes.js'

afterEach(() => { delete globalThis.penpot })

// A shape that refuses one property, as Penpot does for an unknown font or a wrong fill.
function shapeRefusing(prop, extra = {}) {
  const shape = { id: 'new-1', name: 'New', type: 'text', width: 10, height: 10, children: [], remove: vi.fn(), ...extra }
  Object.defineProperty(shape, prop, { set: () => { throw new Error(`Value not valid: ${prop}`) }, get: () => undefined, configurable: true })
  return shape
}
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>'

describe('SRS-10 FR-1.8: a create that fails leaves no unreported shape', () => {
  it.each([
    ['text', 'fontFamily', { characters: 'Hi', fontFamily: 'Nope' }],
    ['rectangle', 'fills', { fills: 'wrong' }],
    ['board', 'fills', { fills: 'wrong' }],
  ])('SRS-10 FR-1.8: draw-shape removes the %s it created when %s is refused', (shapeType, prop, params) => {
    const shape = shapeRefusing(prop)
    globalThis.penpot = { createText: () => shape, createRectangle: () => shape, createBoard: () => shape }
    const r = handleDrawShape({ shapeType, params })
    expect(r.success).toBe(false)
    expect(shape.remove).toHaveBeenCalledTimes(1)
    expect(r.payload.shapeId).toBeUndefined()
  })
  it('SRS-10 FR-1.8: draw-shape reports the id when the removal fails too', () => {
    const shape = shapeRefusing('fills', { remove: () => { throw new Error('no') } })
    globalThis.penpot = { createRectangle: () => shape }
    const r = handleDrawShape({ shapeType: 'rectangle', params: { fills: 'wrong' } })
    expect(r.success).toBe(false)
    expect(r.message).toMatch(/could not be removed: new-1/)
    expect(r.payload.shapeId).toBe('new-1')
  })
  it('SRS-10 FR-1.8: clone-shape removes the clone, never the source', () => {
    const clone = shapeRefusing('fills')
    const source = { id: 's', component: () => null, clone: () => clone, remove: vi.fn() }
    globalThis.penpot = { currentPage: { getShapeById: () => source } }
    expect(handleCloneShape({ shapeId: 's', fills: 'wrong' }).success).toBe(false)
    expect(clone.remove).toHaveBeenCalledTimes(1)
    expect(source.remove).not.toHaveBeenCalled()
  })
  it('SRS-10 FR-1.8: create-group ungroups, so the grouped shapes stay', () => {
    const group = shapeRefusing('fills', { id: 'g1' })
    const ungroup = vi.fn()
    globalThis.penpot = { group: () => group, ungroup, currentPage: { getShapeById: (id) => ({ id }) } }
    expect(handleCreateGroup({ shapeIds: ['a', 'b'], fills: 'wrong' }).success).toBe(false)
    expect(ungroup).toHaveBeenCalledWith(group)
    expect(group.remove).not.toHaveBeenCalled()
  })
  it('SRS-10 FR-1.8: create-boolean keeps the boolean (it holds the source shapes) and reports its id', () => {
    const bool = shapeRefusing('fills', { id: 'b1' })
    globalThis.penpot = { createBoolean: () => bool, currentPage: { getShapeById: (id) => ({ id }) } }
    const r = handleCreateBoolean({ boolType: 'union', shapeIds: ['a', 'b'], fills: 'wrong' })
    expect(r.success).toBe(false)
    expect(bool.remove).not.toHaveBeenCalled()
    expect(r.message).toMatch(/b1/)
    expect(r.payload.shapeId).toBe('b1')
  })
  it('SRS-10 FR-1.8: an SVG shape is removed when a property is refused', () => {
    const shape = shapeRefusing('name')
    globalThis.penpot = { createShapeFromSvg: () => shape, currentPage: { getShapeById: () => null } }
    expect(handleCreateShapeFromSvg({ svgString: svg, params: { name: 'x' } }).success).toBe(false)
    const imported = shapeRefusing('name')
    globalThis.penpot.createShapeFromSvg = () => imported
    expect(handleImportSvg({ svg, name: 'x' }).success).toBe(false)
    expect(shape.remove).toHaveBeenCalledTimes(1)
    expect(imported.remove).toHaveBeenCalledTimes(1)
  })
})
