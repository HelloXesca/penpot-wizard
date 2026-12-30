import { describe, it, expect, vi, afterEach } from 'vitest'
import { handleDrawShape, handleCloneShape, handleModifyShape } from '../shapeHandlers.js'
import { handleCreateGroup, handleCreateBoolean } from '../compoundHandlers.js'
import { handleCreateShapeFromSvg } from '../../mainHandlers.js'
import { handleImportSvg } from '../../api10/shapes.js'

afterEach(() => { delete globalThis.penpot })

// As Penpot 2.20.2 does: an object that was removed or ungrouped has the id "", and asking for "" throws.
const lookup = (find) => (id) => {
  if (id === '') throw new Error("invalid string '' for uuid")
  return find(id)
}
const emptyPage = { getShapeById: lookup(() => null) }

// A shape that refuses one property, as Penpot does inside a script for an unknown font or a wrong fill.
function shapeRefusing(prop, extra = {}) {
  const shape = { id: 'new-1', name: 'New', type: 'text', width: 10, height: 10, children: [], ...extra }
  shape.remove ??= vi.fn(() => { shape.id = '' })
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
    globalThis.penpot = { createText: () => shape, createRectangle: () => shape, createBoard: () => shape, currentPage: emptyPage }
    const r = handleDrawShape({ shapeType, params })
    expect(r.success).toBe(false)
    expect(shape.remove).toHaveBeenCalledTimes(1)
    expect(r.payload.shapeId).toBeUndefined()
    expect(r.message).not.toMatch(/could not/)
  })
  it('SRS-10 FR-1.8: draw-shape reports the id when the removal fails too', () => {
    const shape = shapeRefusing('fills', { remove: () => { throw new Error('no') } })
    globalThis.penpot = { createRectangle: () => shape, currentPage: emptyPage }
    const r = handleDrawShape({ shapeType: 'rectangle', params: { fills: 'wrong' } })
    expect(r.success).toBe(false)
    expect(r.message).toMatch(/could not be removed: new-1/)
    expect(r.payload.shapeId).toBe('new-1')
  })
  it('SRS-10 FR-1.8: clone-shape removes the clone, never the source', () => {
    const clone = shapeRefusing('fills')
    const source = { id: 's', component: () => null, clone: () => clone, remove: vi.fn() }
    globalThis.penpot = { currentPage: { getShapeById: lookup((id) => (id === 's' ? source : null)) } }
    expect(handleCloneShape({ shapeId: 's', fills: 'wrong' }).success).toBe(false)
    expect(clone.remove).toHaveBeenCalledTimes(1)
    expect(source.remove).not.toHaveBeenCalled()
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
    globalThis.penpot = { createShapeFromSvg: () => shape, currentPage: emptyPage }
    expect(handleCreateShapeFromSvg({ svgString: svg, params: { name: 'x' } }).success).toBe(false)
    const imported = shapeRefusing('name')
    globalThis.penpot.createShapeFromSvg = () => imported
    expect(handleImportSvg({ svg, name: 'x' }).success).toBe(false)
    expect(shape.remove).toHaveBeenCalledTimes(1)
    expect(imported.remove).toHaveBeenCalledTimes(1)
  })
})

// Two shapes and a page; grouping puts them in a group whose fill is refused.
function groupWorld({ ungroup } = {}) {
  const byId = new Map(['a', 'b'].map((id) => [id, { id, name: id }]))
  const group = { id: 'g1', name: 'Group' }
  Object.defineProperty(group, 'fills', { set: () => { throw new Error('Value not valid: fills') } })
  const world = {
    currentPage: { getShapeById: lookup((id) => byId.get(id) ?? null) },
    group: vi.fn(() => { byId.set('g1', group); return group }),
    ungroup: vi.fn(ungroup ?? (() => { byId.delete('g1'); group.id = '' })),
  }
  globalThis.penpot = world
  return world
}
const groupIt = (shapeIds = ['a', 'b']) => handleCreateGroup({ shapeIds, fills: 'wrong' })

describe('SRS-10 FR-1.8: a create-group that fails', () => {
  it('SRS-10 FR-1.8: undoes the group and says the shapes may have moved, turned or changed order', () => {
    const world = groupWorld()
    const r = groupIt()
    expect(r.success).toBe(false)
    expect(world.ungroup).toHaveBeenCalledTimes(1)
    expect(r.message).toMatch(/The group was undone: the shapes are no longer grouped, and may have moved, been turned or changed order: a, b\. Undo the change or check them\.$/)
    expect(r.payload.mayHaveChanged).toEqual(['a', 'b'])
    expect(r.payload.shapeId).toBeUndefined()
  })
  it.each([
    ['ungroup throws', () => { throw new Error('no') }],
    ['ungroup does nothing', () => {}],
  ])('SRS-10 FR-1.8: when %s the group id is reported', (_n, ungroup) => {
    groupWorld({ ungroup })
    const r = groupIt()
    expect(r.message).toMatch(/The group could not be undone: g1\./)
    expect(r.payload.shapeId).toBe('g1')
    expect(r.payload.mayHaveChanged).toBeUndefined()
  })
  it.each([
    ['no ids', []],
    ['an id that is not on the page', ['a', 'zz']],
  ])('SRS-10 FR-1.8: with %s nothing is grouped', (_n, shapeIds) => {
    const world = groupWorld()
    expect(groupIt(shapeIds).success).toBe(false)
    expect(world.group).not.toHaveBeenCalled()
  })
  it('SRS-10 FR-1.8: a remove() that does nothing is noticed by reading back', () => {
    const shape = shapeRefusing('fills', { remove: () => {} })
    globalThis.penpot = { createRectangle: () => shape, currentPage: { getShapeById: lookup(() => shape) } }
    const r = handleDrawShape({ shapeType: 'rectangle', params: { fills: 'wrong' } })
    expect(r.message).toMatch(/could not be removed: new-1/)
    expect(r.payload.shapeId).toBe('new-1')
  })
})

// Outside a script Penpot does not throw: it keeps the old value without a word.
function deafShape(ignored = [], over = {}) {
  const values = { fontFamily: 'sourcesanspro', fills: [{ fillColor: '#b1b2b5', fillOpacity: 1 }] }
  const shape = { id: 's1', name: 'S', type: 'text', width: 10, height: 10, children: [], remove: vi.fn(), component: () => null, resize: () => {}, ...over }
  for (const key of Object.keys(values)) {
    Object.defineProperty(shape, key, {
      enumerable: true,
      get: () => values[key],
      set: (v) => {
        if (ignored.includes(key)) return
        // Penpot adds its own defaults and writes colours in lower case
        values[key] = key === 'fills' ? v.map((f) => ({ fillOpacity: 1, ...f, ...(f.fillColor && { fillColor: f.fillColor.toLowerCase() }) })) : v
      },
    })
  }
  return shape
}
function world1(shape) {
  globalThis.penpot = { createText: () => shape, createRectangle: () => shape, currentPage: { getShapeById: lookup(() => shape) } }
}

describe('SRS-10 FR-1.8: a font or fill that Penpot did not take is reported', () => {
  const red = [{ fillColor: '#FF0000' }]
  it('SRS-10 FR-1.8: draw-shape says the font was not applied and keeps the shape', () => {
    const shape = deafShape(['fontFamily'])
    world1(shape)
    const r = handleDrawShape({ shapeType: 'text', params: { characters: 'Hi', fontFamily: 'Nope Sans', fills: red } })
    expect(r.success).toBe(true)
    expect(r.message).toBe('Shape drawn, but the font "Nope Sans" was not applied.')
    expect(r.payload.notApplied).toEqual(['fontFamily'])
    expect(shape.remove).not.toHaveBeenCalled()
  })
  it('SRS-10 FR-1.8: draw, modify and clone say the fills were not applied', () => {
    const shape = deafShape(['fills'])
    shape.clone = () => shape
    world1(shape)
    const results = [
      handleDrawShape({ shapeType: 'rectangle', params: { fills: red } }),
      handleModifyShape({ shapeId: 's1', propertiesToModify: { fills: red } }),
      handleCloneShape({ shapeId: 's1', fills: red }),
    ]
    for (const r of results) {
      expect(r.success).toBe(true)
      expect(r.message).toMatch(/, but the fills were not applied\.$/)
      expect(r.payload.notApplied).toEqual(['fills'])
    }
  })
  it('SRS-10 FR-1.8: values Penpot writes its own way are not reported', () => {
    const shape = deafShape()
    world1(shape)
    for (const params of [
      { fontFamily: 'Source Sans Pro', fills: [{ fillColor: '#ABCDEF', fillOpacity: 0.5 }] },
      { fills: [{ fillColorGradient: { type: 'linear', stops: [] } }] },
      { fills: [] },
    ]) {
      const r = handleModifyShape({ shapeId: 's1', propertiesToModify: params })
      expect(r.message).toBe('Shape modified successfully')
      expect(r.payload.notApplied).toBeUndefined()
    }
  })
})
