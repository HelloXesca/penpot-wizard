import { describe, it, expect } from 'vitest'
import { lintDesign } from '../beautyLint'
import { countLines } from '../beautyRules/b10AlignmentLines'
import { applyFix, page, text } from './beautyFixtures'
import { bare, filled, image } from './beautyP4Fixtures'

const b10 = (tree, opts = {}) => lintDesign(tree, { rules: ['B-10'], ...opts })
const col = (lefts, widths = lefts.map(() => 100)) =>
  page([bare('S', 0, 0, 600, 800, lefts.map((x, i) => filled(`p${i}`, x, 20 + i * 60, widths[i], 40, '#cccccc')), { name: 'Home' })])

describe('SRS-15 AC-14 B-10 alignment lines', () => {
  it('countLines groups values within 1.5 px, greedy from the most used', () => {
    expect(countLines([10, 11.5, 30], 1.5).lines).toBe(2)
    expect(countLines([10, 11.6, 30], 1.5).lines).toBe(3)
    expect(countLines([0, 1.5, 3], 1.5).lines).toBe(1)
    expect(countLines([], 1.5).lines).toBe(0)
  })
  it('scores a centre aligned column and a row of equal cards as 1', () => {
    const centred = col([100, 150, 175, 125, 140], [400, 300, 250, 350, 320])
    const r = b10(centred)
    expect(r.findings).toEqual([])
    expect(r.units.find((u) => u.role === 'screen').scores['B-10']).toMatchObject({ n: 5, lines: 1, order: 1, family: 'centre' })
    const row = page([bare('S', 0, 0, 800, 300, [0, 1, 2, 3].map((i) => filled(`c${i}`, 20 + i * 150, 40 + (i % 2) * 10, 120, 100 + (i % 2) * -10 + 0, '#ccc')), { name: 'Home' })])
    expect(b10(row).units.find((u) => u.role === 'screen').scores['B-10'].order).toBeGreaterThanOrEqual(0.5)
  })
  it('hints a column of five with four lines and gives moves that lower the count', () => {
    const tree = col([24, 31, 40, 52, 24])
    const r = b10(tree)
    expect(r.findings).toHaveLength(1)
    expect(r.findings[0]).toMatchObject({ rule: 'B-10', level: 'hint', unitLevel: true, message: '"Home" uses 4 alignment lines for 5 shapes', fix: { action: 'align', value: 24 } })
    const after = b10(applyFix(tree, r.findings[0].fix))
    expect(after.findings).toEqual([])
    expect(after.units.find((u) => u.role === 'screen').scores['B-10'].lines).toBe(1)
  })
  it('does not score three children, flex children, overlapping layouts, or rotated children', () => {
    expect(b10(col([24, 31, 40])).units.find((u) => u.role === 'screen').scores['B-10']).toBeUndefined()
    const flex = col([24, 31, 40, 52, 24])
    flex.children[0].layout = 'flex'
    expect(b10(flex).findings).toEqual([])
    const overlap = page([bare('S', 0, 0, 600, 800, [0, 1, 2, 3, 4].map((i) => filled(`p${i}`, i * 13, i * 7, 200, 200, '#ccc')))])
    expect(b10(overlap).findings).toEqual([])
    const rot = col([24, 31, 40, 52, 24])
    rot.children[0].children[1].rotation = 30
    rot.children[0].children[2].rotation = 30
    expect(b10(rot).findings).toEqual([])
  })
  it('leaves a background rectangle out', () => {
    const tree = page([bare('S', 0, 0, 600, 800, [filled('bg', 0, 0, 600, 800, '#eee'), ...[24, 31, 40, 52].map((x, i) => text(`t${i}`, x, 20 + i * 60, 80, 20))], { name: 'Home' })])
    expect(b10(tree).findings[0].message).toBe('"Home" uses 4 alignment lines for 4 shapes')
  })
})

describe('SRS-15 AC-14 B-10T rule of thirds (opt in)', () => {
  const shot = (cx, cy, size = 140) => page([bare('S', 0, 0, 600, 400, [image('subject', cx - size / 2, cy - size / 2, size, size), filled('dot', 5, 5, 4, 4, '#eeeeee')], { name: 'Hero' })])
  it('runs only when asked for', () => {
    const tree = shot(100, 60)
    expect(lintDesign(tree).findings.some((f) => f.rule === 'B-10T')).toBe(false)
    const r = lintDesign(tree, { rules: ['B-10T'] })
    expect(r.findings).toHaveLength(1)
    expect(r.findings[0]).toMatchObject({ rule: 'B-10T', level: 'hint', unitLevel: true })
    expect(r.findings[0].message).toBe('"subject" in "Hero" is on no third and not in the centre')
    expect(r.findings[0].fix).toMatchObject({ action: 'move', shapeId: 'subject' })
  })
  it('is quiet on a crossing, in the centre, and when the subject covers most of the unit', () => {
    const t = (tree) => lintDesign(tree, { rules: ['B-10T'] }).findings
    expect(t(shot(200, 133.3333))).toEqual([])
    expect(t(shot(300, 200))).toEqual([])
    expect(t(shot(150, 100, 330))).toEqual([])
  })
})
