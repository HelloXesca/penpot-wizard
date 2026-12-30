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

// Two shapes under different parents; grouping moves both into a group, moving the group moves them,
// and ungrouping leaves them on the page root, as Penpot does.
function groupWorld({ stuck = [], ungroup: ungroupImpl } = {}) {
  const byId = new Map()
  const make = (id, x, y) => {
    const s = {
      id, name: id, x, y, parent: null, children: [],
      get parentIndex() { return this.parent ? this.parent.children.indexOf(this) : 0 },
      insertChild(i, child) {
        if (stuck.includes(child.id)) return
        child.parent?.children.splice(child.parent.children.indexOf(child), 1)
        this.children.splice(i, 0, child)
        child.parent = this
      },
    }
    byId.set(id, s)
    return s
  }
  const root = make('root', 0, 0)
  const board = make('board', 0, 0)
  const [other, a, b] = [make('other', 5, 5), make('a', 0, 10), make('b', 10, 20)]
  root.insertChild(0, board)
  root.insertChild(1, a)
  board.insertChild(0, other)
  board.insertChild(1, b)
  const group = make('g1', 0, 0)
  Object.defineProperty(group, 'x', { get: () => 0, set: (v) => { group.children.forEach((c) => { c.x += v }) } })
  Object.defineProperty(group, 'fills', { set: () => { throw new Error('Value not valid: fills') } })
  globalThis.penpot = {
    currentPage: { root, getShapeById: (id) => byId.get(id) ?? null },
    group: (shapes) => { root.insertChild(root.children.length, group); shapes.forEach((s) => group.insertChild(group.children.length, s)); return group },
    ungroup: ungroupImpl ?? (() => {
      for (const c of [...group.children]) root.insertChild(root.children.length, c)
      root.children.splice(root.children.indexOf(group), 1)
      byId.delete('g1')
    }),
  }
  return { root, board, a, b, group }
}
const groupIt = () => handleCreateGroup({ shapeIds: ['a', 'b'], x: 100, fills: 'wrong' })

describe('SRS-10 FR-1.8: a failed create-group puts the shapes back', () => {
  it('SRS-10 FR-1.8: each shape gets its parent, order and position back', () => {
    const { root, board, a, b } = groupWorld()
    const r = groupIt()
    expect(r.success).toBe(false)
    expect(root.children.map((c) => c.id)).toEqual(['board', 'a'])
    expect(board.children.map((c) => c.id)).toEqual(['other', 'b'])
    expect([a.x, a.y, b.x, b.y]).toEqual([0, 10, 10, 20])
    expect(r.message).not.toMatch(/could not/)
  })
  it('SRS-10 FR-1.8: a shape that cannot be put back is listed by id', () => {
    const world = groupWorld()
    const insert = world.board.insertChild
    world.board.insertChild = function (i, child) { if (child.id !== 'b') insert.call(this, i, child) }
    const r = groupIt()
    expect(r.message).toMatch(/could not be put back: b\./)
    expect(r.payload.notRestored).toEqual(['b'])
  })
  it.each([
    ['ungroup throws', () => { throw new Error('no') }],
    ['ungroup does nothing', () => {}],
  ])('SRS-10 FR-1.8: when %s the group id is reported', (_n, ungroup) => {
    groupWorld({ ungroup })
    const r = groupIt()
    expect(r.message).toMatch(/The group could not be undone: g1\./)
    expect(r.payload.shapeId).toBe('g1')
  })
  it('SRS-10 FR-1.8: a remove() that does nothing is noticed by reading back', () => {
    const shape = shapeRefusing('fills')
    globalThis.penpot = { createRectangle: () => shape, currentPage: { getShapeById: () => shape } }
    const r = handleDrawShape({ shapeType: 'rectangle', params: { fills: 'wrong' } })
    expect(r.message).toMatch(/could not be removed: new-1/)
    expect(r.payload.shapeId).toBe('new-1')
  })
})

// Three shapes of one parent, others between them. The group lands where the lowest or the highest
// was, and insertChild may count its index with or without the shape being moved.
function orderWorld({ names = 'aqrbcs', lands = 'low', counts = 'without', flex = false, onGroup = () => {}, refuse = {} } = {}) {
  const byId = new Map()
  const make = (id) => {
    const state = { x: id.charCodeAt(0), y: 7, width: 40, height: 20, rotation: 0, flipX: false, flipY: false }
    const s = {
      id, name: id, parent: null, children: [], state,
      get parentIndex() { return this.parent.children.indexOf(this) },
      resize(w, h) { if (!refuse[id]?.includes('size')) { state.width = w; state.height = h } },
      insertChild(i, child) {
        const from = child.parent?.children.indexOf(child) ?? -1
        const at = counts === 'with' && child.parent === this && from >= 0 && from < i ? i - 1 : i
        child.parent?.children.splice(from, 1)
        this.children.splice(at, 0, child)
        child.parent = this
      },
    }
    for (const key of Object.keys(state)) {
      if (!(key in s)) Object.defineProperty(s, key, { get: () => state[key], set: (v) => { if (!refuse[id]?.includes(key)) state[key] = v } })
    }
    byId.set(id, s)
    return s
  }
  const root = make('root')
  if (flex) root.flex = {}
  for (const n of names) root.insertChild(root.children.length, make(n))
  const group = make('g1')
  Object.defineProperty(group, 'fills', { set: () => { onGroup(group.children); throw new Error('Value not valid: fills') } })
  globalThis.penpot = {
    currentPage: { root, getShapeById: (id) => byId.get(id) ?? null },
    group: (shapes) => {
      const places = shapes.map((s) => s.parentIndex)
      const at = lands === 'low' ? Math.min(...places) : Math.max(...places) - shapes.length + 1
      ;[...shapes].sort((a, b) => a.parentIndex - b.parentIndex).forEach((s) => group.insertChild(group.children.length, s))
      root.insertChild(at, group)
      return group
    },
    ungroup: () => {
      const at = root.children.indexOf(group)
      const inside = group.children.splice(0)
      inside.forEach((c) => { c.parent = root })
      root.children.splice(at, 1, ...inside)
      byId.delete('g1')
    },
  }
  const order = () => root.children.map((c) => c.id).join('')
  return { root, order, get: (id) => byId.get(id) }
}
const group3 = (shapeIds = ['a', 'b', 'c']) => handleCreateGroup({ shapeIds, fills: 'wrong' })

describe('SRS-10 FR-1.8: a failed create-group restores order and geometry', () => {
  const cases = ['low', 'high'].flatMap((lands) => ['with', 'without'].flatMap((counts) =>
    ['abc', 'cba', 'cab', 'bac'].map((ids) => [lands, counts, ids])))
  it.each(cases)('SRS-10 FR-1.8: the order comes back (group lands %s, index %s the shape, ids %s)', (lands, counts, ids) => {
    const world = orderWorld({ lands, counts })
    const r = group3([...ids])
    expect(world.order()).toBe('aqrbcs')
    expect(r.payload.notRestored).toBeUndefined()
  })
  it('SRS-10 FR-1.8: shapes left in the wrong order are listed', () => {
    const world = orderWorld({ lands: 'high' })
    world.root.insertChild = function (_i, child) { // ignores the index
      child.parent?.children.splice(child.parentIndex, 1)
      child.parent = this
      this.children.push(child)
    }
    expect(group3().payload.notRestored).toEqual(expect.arrayContaining(['a']))
  })
  const change = (children) => children.forEach((c) => {
    Object.assign(c, { rotation: 90, flipX: true, flipY: true, x: c.x + 100, y: c.y + 3 })
    c.resize(80, 60)
  })
  it('SRS-10 FR-1.8: size, rotation, flips and position come back', () => {
    const world = orderWorld({ onGroup: change })
    const r = group3()
    expect(world.get('b').state).toEqual({ x: 98, y: 7, width: 40, height: 20, rotation: 0, flipX: false, flipY: false })
    expect(r.payload.notRestored).toBeUndefined()
  })
  it.each(['size', 'rotation', 'flipX', 'flipY', 'x'])('SRS-10 FR-1.8: a shape whose %s stays changed is listed', (what) => {
    const refuse = {}
    orderWorld({ refuse, onGroup: (children) => { change(children); refuse.b = [what] } })
    expect(group3().payload.notRestored).toEqual(['b'])
  })
  it('SRS-10 FR-1.8: a difference under 0.5 px is not reported', () => {
    const refuse = {}
    orderWorld({ refuse, onGroup: (children) => { children.forEach((c) => { c.x += 0.2 }); refuse.b = ['x'] } })
    expect(group3().payload.notRestored).toBeUndefined()
  })
  it('SRS-10 FR-1.8: in a flex parent only parent and order are checked', () => {
    const refuse = {}
    const world = orderWorld({ flex: true, refuse, onGroup: (children) => { children.forEach((c) => { c.x += 50 }); refuse.b = ['x'] } })
    expect(group3().payload.notRestored).toBeUndefined()
    expect(world.order()).toBe('aqrbcs')
  })
})
