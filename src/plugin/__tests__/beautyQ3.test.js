import { describe, it, expect } from 'vitest'
import { lintDesign } from '../beautyLint'
import { board, group, page, rect, solid, text } from './beautyFixtures'
import { image } from './beautyP4Fixtures'
import { applyQFix, mirrorTree, shiftTree } from './srs17Fixtures'

const q3 = (tree, opts) => lintDesign(tree, { rules: ['Q-3'], ...opts })
const scr = (children, extra) => page([board('S', 0, 0, 800, 800, children, { name: 'Home', ...extra })])
// a filled card with 20 px high rects at the given y offsets (first at t, last ending at h - b)
function cardAt(id, x, y, w, h, t, b, extra = {}) {
  const last = h - b - 20
  const mid = (t + last) / 2
  const kids = [rect(`${id}a`, x + 16, y + t, 100, 20), rect(`${id}b`, x + 16, y + mid, 100, 20), rect(`${id}c`, x + 16, y + last, 100, 20)]
  return board(id, x, y, w, h, kids, { name: 'Card', fills: [solid('#f2f2f2')], ...extra })
}
const K = (t, b, h = 123, extra) => scr([cardAt('K', 40, 40, 300, h, t, b, extra)])

describe('SRS-17 AC-3 Q-3 empty space', () => {
  it('SRS-17 AC-3 SRS-17 FR-4.2: 15 px above and 60 px below is a warning, with the height fix', () => {
    const r = q3(K(15, 60))
    expect(r.findings).toHaveLength(1)
    const f = r.findings[0]
    expect(f.message).toBe('"Card" has 60 px of empty space below its content and 15 px above')
    expect(f.shapes.map((s) => s.id)).toEqual(['K'])
    expect(f.owner.id).toBe('K')
    expect(f.measured).toMatchObject({ top: 15, bottom: 60, side: 'below' })
    expect(f.limit).toBe(38)
    expect(f.fix.height).toBe(78)
    expect(f.fix.text).toBe('Set its height to 78 px')
  })

  it('SRS-17 AC-3 SRS-17 FR-4.2: near cases on each side of the limit', () => {
    const n = (t, b) => q3(K(t, b, 200)).findings.length
    expect(n(15, 38)).toBe(0)
    expect(n(15, 38.25)).toBe(1)
    expect(n(16, 15)).toBe(0)
    expect(n(38, 15)).toBe(0)
    expect(n(38.25, 15)).toBe(1)
    expect(n(24, 40)).toBe(0)
  })

  it('SRS-17 AC-3 SRS-17 FR-4.4: space above gives the move and the height', () => {
    const f = q3(K(60, 15)).findings[0]
    expect(f.message).toBe('"Card" has 60 px of empty space above its content and 15 px below')
    expect(f.fix.text).toBe('Move the content 45 px up and set the height to 78 px')
    expect(f.fix.moves.map((m) => [m.shapeId, m.dy])).toEqual([['Ka', -45], ['Kb', -45], ['Kc', -45]])
  })

  it('SRS-17 AC-3 SRS-17 FR-4.4: applying the fix leaves no Q-3 finding', () => {
    const grp = scr([group('G', [rect('gbg', 40, 40, 300, 123, { fills: [solid('#f2f2f2')] }), rect('ga', 56, 55, 100, 20), rect('gb', 56, 70, 100, 20), rect('gc', 56, 83, 100, 20)])])
    for (const tree of [K(15, 60), K(60, 15), grp]) {
      const f = q3(tree).findings[0]
      expect(f).toBeTruthy()
      expect(q3(applyQFix(tree, f.fix)).findings).toEqual([])
    }
    expect(q3(grp).findings[0].fix.moves).toEqual([{ shapeId: 'gbg', dx: 0, dy: 0, height: 78 }])
  })

  it('SRS-17 AC-4 Q-3 on a flex board names the sizing', () => {
    const tree = K(12, 80, 123, { layout: 'flex', dir: 'column', justifyContent: 'start', alignItems: 'start' })
    const f = q3(tree).findings
    expect(f).toHaveLength(1)
    expect(f[0].fix.text).toBe('Set its height to fit the content')
    expect(f[0].fix.action).toBe('sizing')
  })

  it('SRS-17 AC-5 Q-3 is quiet on a row of three pricing cards of the same height with different content', () => {
    const row = (h2 = 300) => [
      cardAt('A', 40, 40, 200, 300, 16, 16),
      board('B', 264, 40, 200, h2, [rect('b1', 280, 56, 100, 20), rect('b2', 280, 100, 100, 20), rect('b3', 280, 130, 20, 20)], { name: 'Card', fills: [solid('#f2f2f2')] }),
      board('C', 488, 40, 200, 300, [rect('c1', 504, 56, 100, 20), rect('c2', 504, 90, 100, 20)], { name: 'Card', fills: [solid('#f2f2f2')] }),
    ]
    expect(q3(scr(row())).findings).toEqual([])
    expect(q3(scr([row()[1]])).findings).toHaveLength(1)
    expect(q3(scr(row(302))).findings).toEqual([])
    expect(q3(scr(row(302.25))).findings.map((f) => f.shapes[0].id)).toEqual(['B'])
  })

  it('SRS-17 AC-5 Q-3 is quiet on a photo card', () => {
    const photo = (h, ch) => scr([board('P', 40, 40, 300, 240, [image('ph', 40, 40, 300, h), text('cap', 56, 40 + ch, 100, 20)], { name: 'Photo', fills: [solid('#f2f2f2')] })])
    expect(q3(photo(160, 176 - 40)).findings).toEqual([])
    expect(q3(photo(120, 176 - 40)).findings).toEqual([])
    expect(q3(photo(108, 116)).findings).toHaveLength(1)
  })

  it('SRS-17 AC-3 SRS-17 FR-4.1: boxes that are not judged (the box container case cannot reach Q-3: it is a control)', () => {
    const mk = (id, extra, fills = [solid('#f2f2f2')]) => scr([board(id, 40, 40, 300, 300, [rect(`${id}a`, 56, 55, 100, 20), rect(`${id}b`, 56, 100, 100, 20)], { name: 'Card', fills, ...extra })])
    expect(q3(mk('A', {}, [])).findings).toEqual([])
    expect(q3(scr([board('B', 40, 40, 300, 300, [rect('b1', 56, 55, 100, 20)], { name: 'Card', fills: [solid('#f2f2f2')] })])).findings).toEqual([])
    expect(q3(mk('C', { layout: 'flex', dir: 'column', justifyContent: 'center' })).findings).toEqual([])
    expect(q3(mk('D', { layout: 'flex', dir: 'row', alignItems: 'center' })).findings).toEqual([])
    const btn = scr([board('btn', 40, 40, 160, 60, [rect('r', 40, 40, 160, 60), text('t', 56, 50, 60, 20)], { name: 'Button' })])
    expect(q3(btn).findings).toEqual([])
    expect(q3(page([board('SC', 0, 0, 400, 800, [rect('s1', 16, 16, 100, 20), rect('s2', 16, 40, 100, 20)], { name: 'Screen' })])).findings).toEqual([])
    expect(q3(scr([board('E', 40, 40, 300, 123, [rect('e1', 56, 55, 100, 20), rect('e2', 56, 150, 100, 40)], { name: 'Card', fills: [solid('#f2f2f2')] })])).findings).toEqual([])
    expect(q3(mk('F', {})).findings).toHaveLength(1)
  })

  it('SRS-17 AC-3 SRS-17 NFR-4: translation and mirroring change nothing', () => {
    const tree = K(15, 60)
    const base = q3(tree).findings
    expect(q3(shiftTree(tree, 137.25, -48.5)).findings.map((f) => [f.key, f.message])).toEqual(base.map((f) => [f.key, f.message]))
    expect(q3(mirrorTree(tree)).findings.map((f) => [f.key, f.message])).toEqual(base.map((f) => [f.key, f.message]))
  })
})
