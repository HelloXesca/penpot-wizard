import { describe, it, expect } from 'vitest'
import { analyzeLayout, toLayoutNode } from '../layoutCheck.js'

// Small builders. Children are listed bottom -> top (paint order).
const board = (id, x, y, w, h, children = [], extra = {}) =>
  ({ id, name: id, type: 'board', x, y, width: w, height: h, clip: true, opaque: true, children, ...extra })
const rect = (id, x, y, w, h, extra = {}) =>
  ({ id, name: id, type: 'rectangle', x, y, width: w, height: h, opaque: true, ...extra })
const text = (id, x, y, w, h, extra = {}) =>
  ({ id, name: id, type: 'text', x, y, width: w, height: h, content: true, ...extra })
const types = (r) => r.issues.map((i) => `${i.type}:${i.shape.id}`)

describe('analyzeLayout: covered (layer order)', () => {
  it('reports text fully under a background stacked above it, with the covering shape and a fix', () => {
    const r = analyzeLayout(board('view', 0, 0, 400, 300, [
      text('price', 20, 20, 100, 24),
      rect('card-bg', 0, 0, 200, 100),
    ]))
    expect(types(r)).toEqual(['covered:price'])
    const issue = r.issues[0]
    expect(issue.severity).toBe('error')
    expect(issue.coverage).toBe(1)
    expect(issue.coveredBy.map((b) => b.id)).toEqual(['card-bg'])
    expect(issue.fix).toMatch(/bring-to-front-shape/)
    expect(r.counts).toEqual({ errors: 1, warnings: 0 })
  })

  it('is quiet when the same shapes are in the right order', () => {
    const r = analyzeLayout(board('view', 0, 0, 400, 300, [
      rect('card-bg', 0, 0, 200, 100),
      text('price', 20, 20, 100, 24),
    ]))
    expect(r.issues).toEqual([])
  })

  it('partly covered text is a warning, under 25% is not reported', () => {
    const half = analyzeLayout(board('v', 0, 0, 400, 300, [text('t', 0, 0, 100, 20), rect('r', 50, 0, 100, 20)]))
    expect(half.issues[0]).toMatchObject({ type: 'covered', severity: 'warning' })
    expect(half.issues[0].coverage).toBeCloseTo(0.5, 1)
    const edge = analyzeLayout(board('v', 0, 0, 400, 300, [text('t', 0, 0, 100, 20), rect('r', 90, 0, 100, 20)]))
    expect(edge.issues).toEqual([])
  })

  it('compares across boards in paint order (a later card covers an earlier card badge)', () => {
    const r = analyzeLayout(board('view', 0, 0, 800, 400, [
      board('card-1', 0, 0, 300, 300, [rect('bg1', 0, 0, 300, 300), text('badge', 290, 10, 100, 24)], { clip: false }),
      board('card-2', 280, 0, 300, 300, [rect('bg2', 280, 0, 300, 300)]),
    ]))
    expect(r.issues.find((i) => i.type === 'covered')).toMatchObject({ shape: { id: 'badge' }, severity: 'error' })
  })

  it('an image-filled board is not covered by its own children (text on a hero image is fine)', () => {
    const r = analyzeLayout(board('view', 0, 0, 800, 600, [
      board('hero', 0, 0, 800, 400, [rect('overlay', 0, 300, 800, 100), text('title', 40, 40, 400, 60)], { content: true }),
    ]))
    expect(r.issues).toEqual([])
  })

  it('an image fill counts as content and as an occluder', () => {
    const r = analyzeLayout(board('v', 0, 0, 400, 400, [
      rect('photo', 0, 0, 200, 200, { content: true }),
      rect('later-photo', 0, 0, 200, 200, { content: true }),
    ]))
    expect(types(r)).toEqual(['covered:photo'])
  })

  it('ignores hidden, transparent and non-opaque shapes as occluders', () => {
    const r = analyzeLayout(board('v', 0, 0, 400, 300, [
      text('t', 0, 0, 100, 20),
      rect('hidden', 0, 0, 100, 20, { hidden: true }),
      rect('ghost', 0, 0, 100, 20, { opacity: 0.4 }),
      rect('outline', 0, 0, 100, 20, { opaque: false }),
      { id: 'g', name: 'g', type: 'group', x: 0, y: 0, width: 100, height: 20, opacity: 0.5, children: [rect('in-faded-group', 0, 0, 100, 20)] },
    ]))
    expect(r.issues).toEqual([])
  })

  it('an occluder clipped away by its board does not count', () => {
    const r = analyzeLayout(board('v', 0, 0, 600, 300, [
      text('t', 300, 0, 100, 20),
      board('small', 0, 0, 200, 200, [rect('wide', 0, 0, 500, 20)]),
    ]))
    expect(r.issues).toEqual([])
  })
})

describe('analyzeLayout: clipping, overflow and text overlap', () => {
  it('content fully outside a clipping board is an error, half outside a warning', () => {
    const r = analyzeLayout(board('v', 0, 0, 1000, 1000, [
      board('card', 0, 0, 200, 100, [text('gone', 300, 0, 50, 20), text('half', 150, 0, 100, 20)], { opaque: false }),
    ]))
    expect(r.issues.find((i) => i.shape.id === 'gone')).toMatchObject({ type: 'clipped', severity: 'error', visible: 0 })
    expect(r.issues.find((i) => i.shape.id === 'half')).toMatchObject({ type: 'clipped', severity: 'warning' })
  })

  it('content sticking out of a non-clipping board is a warning; the checked root is exempt', () => {
    const r = analyzeLayout(board('v', 0, 0, 1000, 1000, [
      board('card', 0, 0, 200, 100, [text('spill', 150, 0, 100, 20)], { clip: false, opaque: false }),
    ], { clip: false }))
    expect(r.issues).toEqual([expect.objectContaining({ type: 'outside-parent', severity: 'warning', parent: { id: 'card', name: 'card' } })])
  })

  it('reports overlapping texts once per pair', () => {
    const r = analyzeLayout(board('v', 0, 0, 400, 300, [text('a', 0, 0, 100, 20), text('b', 0, 5, 100, 20), text('c', 0, 100, 100, 20)]))
    expect(r.issues).toEqual([expect.objectContaining({ type: 'text-overlap', shape: { id: 'a', name: 'a' }, other: { id: 'b', name: 'b' }, severity: 'error' })])
  })

  it('touching edges are not overlaps', () => {
    const r = analyzeLayout(board('v', 0, 0, 400, 300, [text('a', 0, 0, 100, 20), text('b', 0, 20, 100, 20), rect('r', 100, 0, 50, 20)]))
    expect(r.issues).toEqual([])
  })
})

describe('analyzeLayout: output', () => {
  it('lists errors before warnings, caps the list and says so', () => {
    const many = Array.from({ length: 30 }, (_, i) => [text(`t${i}`, i * 300, 0, 100, 20), rect(`r${i}`, i * 300 + 50, 0, 100, 20)]).flat()
    const r = analyzeLayout(board('v', 0, 0, 10000, 300, [text('err', 0, 100, 100, 20), rect('cover', 0, 100, 100, 20), ...many]), { maxIssues: 5 })
    expect(r.issues).toHaveLength(5)
    expect(r.issues[0]).toMatchObject({ shape: { id: 'err' }, severity: 'error' })
    expect(r.truncated).toBe(true)
    expect(r.counts.errors + r.counts.warnings).toBe(31)
  })

  it('skips nodes without finite geometry and respects maxNodes', () => {
    const kids = [text('bad', NaN, 0, 10, 10), text('ok', 0, 0, 10, 10)]
    expect(analyzeLayout(board('v', 0, 0, 400, 300, kids)).checked).toBe(2) // 'bad' is skipped
    const r = analyzeLayout(board('v', 0, 0, 400, 300, [...kids, text('more', 0, 50, 10, 10)]), { maxNodes: 2 })
    expect(r.checked).toBe(2)
    expect(r.truncated).toBe(true)
  })
})

describe('toLayoutNode', () => {
  it('derives content, opaque and clip from Penpot shape properties', () => {
    const base = { id: 'i', name: 'n', x: 1, y: 2, width: 3, height: 4 }
    expect(toLayoutNode({ ...base, type: 'text', fills: [{ fillColor: '#000' }] })).toMatchObject({ content: true, opaque: false })
    expect(toLayoutNode({ ...base, type: 'rectangle', fills: [{ fillColor: '#fff' }] })).toMatchObject({ content: false, opaque: true })
    expect(toLayoutNode({ ...base, type: 'rectangle', fills: [{ fillColor: '#fff', fillOpacity: 0.3 }] })).toMatchObject({ opaque: false })
    expect(toLayoutNode({ ...base, type: 'rectangle', fills: [] })).toMatchObject({ opaque: false })
    expect(toLayoutNode({ ...base, type: 'rectangle', fills: [{ fillImage: { id: 'img' } }] })).toMatchObject({ content: true, opaque: true })
    expect(toLayoutNode({ ...base, type: 'board', fills: [], clipContent: false })).toMatchObject({ clip: false })
    expect(toLayoutNode({ ...base, type: 'board', fills: [] })).toMatchObject({ clip: true })
    expect(toLayoutNode({ ...base, type: 'group', fills: [{ fillColor: '#fff' }] })).toMatchObject({ opaque: false })
    expect(toLayoutNode({ ...base, type: 'text', fills: 'mixed', visible: false })).toMatchObject({ hidden: true, content: true })
  })
})

describe('analyzeLayout: thin shapes (found by the SRS-5 model test)', () => {
  it('a 1px-high text fully inside its clipping board is not reported as clipped', () => {
    const r = analyzeLayout(board('b', 0, 0, 100, 100, [text('line', 10, 10, 50, 1)], { opaque: false }))
    expect(r.issues).toEqual([])
  })
  it('a 1px-high text fully outside its clipping board is still reported', () => {
    const r = analyzeLayout(board('b', 0, 0, 100, 100, [text('line', 200, 10, 50, 1)], { opaque: false }))
    expect(r.issues).toEqual([expect.objectContaining({ type: 'clipped', severity: 'error', visible: 0 })])
  })
})
