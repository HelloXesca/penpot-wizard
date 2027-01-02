// SRS-12 AC-1: the plugin sends the selection with names, types, total and seq (FR-1).
import { describe, it, expect, beforeEach } from 'vitest'
import { createSelectionPublisher, shapeKind, SELECTION_MAX_SHAPES, SELECTION_GROUP_MS } from '../selection'

const shape = (id, extra = {}) => ({ id, name: `Shape ${id}`, type: 'rectangle', ...extra })

let pp
let sent
let timers
const setTimer = (fn, ms) => { const t = { fn, ms }; timers.push(t); return t }
const clearTimer = (t) => { timers = timers.filter((x) => x !== t) }
const flush = () => { const run = timers; timers = []; run.forEach((t) => t.fn()) }
const make = () => createSelectionPublisher({ getPenpot: () => pp, send: (m) => sent.push(m), setTimer, clearTimer })

beforeEach(() => {
  pp = { selection: [], currentPage: { id: 'p1', name: 'Home' } }
  sent = []
  timers = []
})

describe('SRS-12 AC-1: selection publisher', () => {
  it('FR-1.1, FR-1.3: sends names, types, page and an increasing seq', () => {
    const pub = make()
    pp.selection = [shape('a'), shape('b', { type: 'text', name: 'Title' })]
    pub.onSelectionChange(); flush()
    pp.selection = [shape('c', { type: 'board' })]
    pub.onSelectionChange(); flush()
    expect(sent).toEqual([
      { seq: 1, pageId: 'p1', pageName: 'Home', total: 2, shapes: [
        { id: 'a', name: 'Shape a', type: 'rectangle' }, { id: 'b', name: 'Title', type: 'text' }] },
      { seq: 2, pageId: 'p1', pageName: 'Home', total: 1, shapes: [{ id: 'c', name: 'Shape c', type: 'board' }] },
    ])
  })

  it('FR-1.1, FR-7.1: 60 objects give 50 shapes and total 60', () => {
    const pub = make()
    pp.selection = Array.from({ length: 60 }, (_, i) => shape(`s${i}`))
    pub.onSelectionChange(); flush()
    expect(sent[0].total).toBe(60)
    expect(sent[0].shapes).toHaveLength(SELECTION_MAX_SHAPES)
    expect(sent[0].shapes[0].id).toBe('s0')
  })

  it('FR-1.4: events within 50 ms are sent once, with the last selection', () => {
    const pub = make()
    for (const id of ['a', 'b', 'c']) { pp.selection = [shape(id)]; pub.onSelectionChange() }
    expect(timers).toHaveLength(1)
    expect(timers[0].ms).toBe(SELECTION_GROUP_MS)
    flush()
    expect(sent).toHaveLength(1)
    expect(sent[0].shapes[0].id).toBe('c')
  })

  it('an event that leaves the selection as it was sends nothing', () => {
    const pub = make()
    pub.onSelectionChange(); flush()
    expect(sent).toEqual([])
  })

  it('FR-1.2, FR-1.3: GET_SELECTION returns the current seq without changing it', () => {
    pp.selection = [shape('a')]
    const pub = make()
    expect(pub.snapshot()).toMatchObject({ seq: 0, total: 1 })
    pp.selection = [shape('b')]
    pub.onSelectionChange(); flush()
    expect(pub.snapshot()).toMatchObject({ seq: 1, shapes: [{ id: 'b' }] })
    expect(pub.getSeq()).toBe(1)
  })

  it('FR-1.2: a snapshot taken before a waiting event sends that event at once, with the same seq', () => {
    const pub = make()
    pp.selection = [shape('a')]
    pub.onSelectionChange()
    const snap = pub.snapshot()
    expect(sent).toEqual([snap])
    expect(timers).toEqual([])
  })

  it('FR-7.3: a page change sends the selection if it changed', () => {
    const pub = make()
    pp.selection = [shape('a')]
    pub.onSelectionChange(); flush()
    pp.currentPage = { id: 'p2', name: 'Other' }
    pp.selection = []
    pub.onPageChange(); flush()
    expect(sent.at(-1)).toEqual({ seq: 2, pageId: 'p2', pageName: 'Other', total: 0, shapes: [] })
  })

  it('a rename of a selected object is sent as a new selection', () => {
    const pub = make()
    pp.selection = [shape('a')]
    pub.onSelectionChange(); flush()
    pp.selection = [shape('a', { name: 'Renamed' })]
    pub.onSelectionChange(); flush()
    expect(sent.map((m) => m.shapes[0].name)).toEqual(['Shape a', 'Renamed'])
  })

  it('shapeKind: component copies, booleans, svg and unknown types', () => {
    expect(shapeKind({ type: 'board', isComponentInstance: () => true, isComponentMainInstance: () => false })).toBe('component copy')
    expect(shapeKind({ type: 'board', isComponentInstance: () => true, isComponentMainInstance: () => true })).toBe('board')
    expect(shapeKind({ type: 'boolean' })).toBe('boolean')
    expect(shapeKind({ type: 'svg-raw' })).toBe('svg')
    expect(shapeKind({ type: 'rectangle', isComponentInstance: () => { throw new Error('x') } })).toBe('rectangle')
    expect(shapeKind({})).toBe('shape')
  })
})

// SRS-44 AC-1: how full a selected board on the page is
describe('SRS-44 FR-1.1, FR-1.2: the layers of a selected board', () => {
  const root = { id: 'root' }
  const board = (extra) => shape('b', { type: 'board', parent: root, children: Array.from({ length: 46 }), ...extra })
  const read = (s) => {
    pp = { selection: [s], currentPage: { id: 'p1', name: 'Home', root } }
    return make().snapshot().shapes[0]
  }

  it('a full board on the page has its number', () => {
    expect(read(board()).layers).toBe(46)
  })

  it('a board that was empty and has been filled since is sent again with a new seq', () => {
    const filled = board({ children: [] })
    pp = { selection: [filled], currentPage: { id: 'p1', name: 'Home', root } }
    const pub = make()
    const before = pub.snapshot()
    filled.children = Array.from({ length: 12 })
    const after = pub.snapshot()
    expect(after.seq).toBe(before.seq + 1)
    expect(after.shapes[0].layers).toBe(12)
  })

  it.each([
    ['an empty board', board({ children: [] })],
    ['a board in a board', board({ parent: { id: 'other' } })],
    ['another shape', board({ type: 'group' })],
    ['layers that cannot be read', Object.defineProperty(board(), 'children', { get: () => { throw new Error('gone') } })],
  ])('none for %s', (_what, s) => {
    expect(read(s).layers).toBeUndefined()
  })
})
