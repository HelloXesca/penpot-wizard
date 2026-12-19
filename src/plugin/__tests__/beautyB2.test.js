import { describe, it, expect } from 'vitest'
import { lintDesign } from '../beautyLint'
import { applyFix, board, button, page, path, rect, text } from './beautyFixtures'

const b2 = (tree, opts = {}) => lintDesign(tree, { rules: ['B-2'], ...opts })
const screen = (children, extra) => page([board('S', 0, 0, 1000, 1000, children, extra)])
// a column of texts: [name, left]
const col = (lefts, w = 60) => lefts.map(([id, x], i) => text(id, x, 20 + i * 40, w, 20, { characters: id }))

describe('SRS-15 AC-3 B-2 nearly aligned edges', () => {
  it('reports lefts 1 px apart, with the message and a one-shape fix', () => {
    const r = b2(screen(col([['Title', 24], ['Price', 25]])))
    expect(r.findings).toHaveLength(1)
    const f = r.findings[0]
    expect(f.message).toBe('Left edges of "Title" and "Price" are 1 px apart')
    expect(f.fix.action).toBe('align')
    expect(f.fix.moves).toEqual([{ shapeId: 'Price', dx: -1, dy: 0 }])
    expect(f.fix.text).toBe('Align them (move "Price" 1 px left)')
    expect(f.owner.id).toBe('S')
  })
  it('applies the 0.05 px tolerance and the 2 px limit', () => {
    const n = (a, b) => b2(screen(col([['a', a], ['b', b]]))).findings.length
    expect(n(24, 24.0004)).toBe(0)
    expect(n(24, 24.03)).toBe(0)
    expect(n(24, 40)).toBe(0)
    expect(n(24, 26)).toBe(1)
    expect(n(24, 26.1)).toBe(0)
  })
  it('groups three shapes into one finding and moves only the odd one', () => {
    const three = b2(screen(col([['a', 24], ['b', 25], ['c', 26]])))
    expect(three.findings).toHaveLength(1)
    expect(three.findings[0].shapes).toHaveLength(3)
    expect(three.findings[0].message).toContain('1 to 2 px apart')
    const odd = b2(screen(col([['a', 24], ['b', 24], ['c', 25]])))
    expect(odd.findings).toHaveLength(1)
    expect(odd.findings[0].fix.moves.map((m) => m.shapeId)).toEqual(['c'])
  })
  it('gives one finding for same-size rectangles shifted 1 px, not three', () => {
    const r = b2(screen([rect('a', 20, 20, 100, 30), rect('b', 21, 80, 100, 30)]))
    expect(r.findings).toHaveLength(1)
    expect(r.findings[0].measured.edge).toBe('left')
  })
  it('leaves the free edges of auto-width texts alone, and aligned edges quiet', () => {
    const r = b2(screen([text('a', 20, 20, 40, 20), text('b', 20, 60, 80, 20)]))
    expect(r.findings).toEqual([])
    const sameLeft = b2(screen([text('a', 20, 20, 40, 20), text('b', 20, 60, 41, 20)]))
    expect(sameLeft.findings).toEqual([])
    const right = b2(screen([rect('a', 20, 20, 100, 20), rect('b', 20, 60, 101, 20)]))
    expect(right.findings).toEqual([])
  })
  it('compares only neighbours', () => {
    const between = b2(screen([rect('a', 20, 20, 50, 20), rect('m', 20, 100, 50, 20), rect('b', 21, 180, 50, 20)]))
    // m sits between a and b: a-b is not a pair, m-b is
    expect(between.findings.map((f) => f.shapes.map((s) => s.id))).toEqual([['m', 'b']])
    const other = b2(screen([rect('a', 20, 20, 50, 20), rect('m', 300, 100, 50, 20), rect('b', 21, 180, 50, 20)]))
    expect(other.findings).toHaveLength(1)
  })
  it('leaves out sibling-button pairs, also when only B-2 runs', () => {
    const tree = screen([rect('bg', 100, 100, 120, 40), text('t', 136.5, 110, 48, 20, { align: 'center' })])
    expect(b2(tree).findings).toEqual([])
  })
  it('skips layout-managed children but not absolute ones', () => {
    const managed = board('S', 0, 0, 1000, 1000, [rect('a', 20, 20, 50, 20), rect('b', 21, 100, 50, 20)], { layout: 'flex', dir: 'column' })
    expect(b2(page([managed])).findings).toEqual([])
    const abs = board('S', 0, 0, 1000, 1000, [rect('a', 20, 20, 50, 20, { absolute: true }), rect('b', 21, 100, 50, 20, { absolute: true })], { layout: 'flex', dir: 'column' })
    expect(b2(page([abs])).findings).toHaveLength(1)
  })
  it('leaves out rotated shapes, icons, and parents with too many children', () => {
    expect(b2(screen([rect('a', 20, 20, 50, 20), rect('b', 21, 100, 50, 20, { rotation: 30 })])).findings).toEqual([])
    const icon = board('I', 0, 0, 24, 24, [path('p1', 2, 2, 10, 10), path('p2', 3, 14, 10, 8)])
    expect(b2(page([icon])).findings).toEqual([])
    const many = (n) => screen(Array.from({ length: n }, (_, i) => rect(`r${i}`, i % 2 ? 20 : 20, i * 30, 50, 20)))
    expect(b2(many(201)).skipped.tooManyChildren).toBe(1)
    expect(b2(many(200)).skipped.tooManyChildren).toBe(0)
  })
  it('leaves a case-1 box alone: its label against its own background', () => {
    for (const off of [1, 1.5]) {
      const tree = page([board('S', 0, 0, 1000, 1000, [
        board('Button', 100, 100, 120, 40, [rect('bg', 100, 100, 120, 40), text('t', 136 + off, 110, 48, 20, { align: 'center' })]),
      ])])
      expect(b2(tree).findings).toEqual([])
    }
    const loose = screen([rect('bg', 100, 100, 120, 40), text('t', 136, 110, 48, 20, { align: 'center' })])
    expect(b2(loose).findings).toEqual([])
  })
  it('splits a chain of near-misses so that no group spans more than 2 px', () => {
    const r = b2(screen(col([['a', 10], ['b', 12], ['c', 14]])))
    expect(r.findings).toHaveLength(1)
    expect(r.findings[0].measured.max).toBeLessThanOrEqual(2)
  })
  it('does not double report what B-1 reports', () => {
    const tree = page([button('btn', { tx: 40 })])
    expect(lintDesign(tree, { rules: ['B-2'] }).findings).toEqual([])
  })
  it('applying the fix leaves no finding', () => {
    const tree = screen(col([['a', 24], ['b', 25], ['c', 26]]))
    const f = b2(tree).findings[0]
    expect(b2(applyFix(tree, f.fix)).findings).toEqual([])
  })
})
