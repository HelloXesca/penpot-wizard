import { describe, it, expect } from 'vitest'
import { lintDesign } from '../beautyLint'
import { moment, offBalance } from '../beautyRules/b7Balance'
import { board, group, page, rect, solid } from './beautyFixtures'
import { bare, image } from './beautyP4Fixtures'

const b7 = (tree, opts = {}) => lintDesign(tree, { rules: ['B-7'], ...opts })
const scoreOf = (r, role = 'screen') => r.units.find((u) => u.role === role).scores['B-7']
// a 300 x 200 board; an image of area 160 centred at cx1 (weight 80), an image of area 100 centred at cx2 (weight 50)
const explainer = (cx1, cx2, { y = 95 } = {}) => page([board('B', 0, 0, 300, 200, [image('a', cx1 - 8, y, 16, 10), image('b', cx2 - 5, y, 10, 10)], { name: 'Hero' })])

describe('SRS-15 AC-14 B-7 balance', () => {
  it('moment and offBalance give the Lean witnesses', () => {
    expect(offBalance(3900, moment(300, 130, 80 * 94 + 50 * 262))).toBe(false)
    expect(offBalance(3900, moment(300, 130, 80 * 94 + 50 * 150))).toBe(true)
  })
  it('is quiet for the explainer board and reports scores without a finding', () => {
    const r = b7(explainer(94, 262))
    expect(r.findings).toEqual([])
    expect(scoreOf(r)).toMatchObject({ weight: 130 })
    expect(scoreOf(r).x).toBeCloseTo(((2 * (80 * 94 + 50 * 262) - 300 * 130) / (2 * 300 * 130)) * 100, 1)
  })
  it('reports a badge in the middle: heavy on the left', () => {
    const r = b7(explainer(94, 150))
    expect(r.findings).toHaveLength(1)
    expect(r.findings[0]).toMatchObject({ rule: 'B-7', level: 'hint', unitLevel: true, measured: { axis: 'x', side: 'left' } })
    expect(r.findings[0].message).toMatch(/^"Hero" is heavy on the left: its centre of mass is \d+% left of the middle$/)
    expect(r.findings[0].shapes.map((s) => s.id)).toEqual(['a', 'b'])
    expect(r.findings[0].fix.action).toBe('none')
  })
  it('the mirror image says right, a symmetric board is quiet', () => {
    expect(b7(explainer(206, 150)).findings[0].measured.side).toBe('right')
    const sym = page([board('B', 0, 0, 300, 200, [image('a', 20, 95, 16, 10), image('b', 264, 95, 16, 10)])])
    expect(b7(sym).findings).toEqual([])
  })
  it('skips a long unit (aspect above 2) and a unit with one shape', () => {
    expect(b7(page([board('B', 0, 0, 300, 700, [image('a', 10, 10, 50, 50), image('b', 20, 100, 50, 50)])])).findings).toEqual([])
    const one = b7(page([board('B', 0, 0, 300, 200, [image('a', 10, 90, 50, 20)])]))
    expect(one.findings).toEqual([])
    expect(scoreOf(one)).toBeUndefined()
  })
  it('judges the vertical centre of a card but not of a section', () => {
    const inner = (w, h) => bare('K', 10, 10, w, h, [image('a', 20, 20, 60, 20), image('b', 30, 40, 40, 20)], { name: 'K' })
    const tree = (w, h) => page([board('S', 0, 0, 1200, 1200, [inner(w, h)])])
    const card = b7(tree(300, 300), { rules: ['B-7'] })
    expect(card.findings.filter((f) => f.measured.axis === 'y' && f.owner.role === 'card').map((f) => f.measured.side)).toEqual(['top'])
    const section = b7(tree(700, 300))
    expect(section.findings.filter((f) => f.measured.axis === 'y' && f.owner.role === 'section')).toEqual([])
  })
  it('weighs a dark shape less on a dark board, and a shape on an image half its area', () => {
    const dark = (bg) => page([board('B', 0, 0, 300, 200, [rect('a', 10, 10, 100, 100, { fills: [solid('#222222')] }), rect('b', 200, 10, 50, 50, { fills: [solid('#222222')] })], { fills: [solid(bg)] })])
    expect(scoreOf(b7(dark('#111111'))).weight).toBeLessThan(scoreOf(b7(dark('#ffffff'))).weight)
    const img = page([board('B', 0, 0, 300, 200, [image('a', 0, 0, 100, 100), rect('b', 10, 10, 20, 20, { fills: [solid('#000000')] })])])
    expect(scoreOf(b7(img)).weight).toBe(5000 + 200)
  })
  it('gives equal scores for the same leaves flat and nested (FR-19.3)', () => {
    const leaves = () => [image('a', 10, 20, 40, 30), image('b', 120, 80, 30, 30), image('c', 220, 140, 50, 40), image('d', 60, 150, 20, 20)]
    const flat = page([board('B', 0, 0, 300, 200, leaves())])
    const [a, b, c, d] = leaves()
    const nested = page([board('B', 0, 0, 300, 200, [group('g1', [a, group('g2', [b, c])]), d])])
    const s1 = scoreOf(b7(flat))
    const s2 = scoreOf(b7(nested))
    expect(s2.weight).toBe(s1.weight)
    expect(s2.x).toBeCloseTo(s1.x, 6)
    expect(s2.y).toBeCloseTo(s1.y, 6)
  })
})
