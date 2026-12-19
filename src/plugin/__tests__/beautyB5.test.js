import { describe, it, expect } from 'vitest'
import { lintDesign } from '../beautyLint'
import { tooClose } from '../beautyRules/b5TypeScale'
import { mapTree, page, text } from './beautyFixtures'
import { bare } from './beautyP4Fixtures'

const b5 = (tree, opts = {}) => lintDesign(tree, { rules: ['B-5'], ...opts })
const screen = (sizes, extra = () => ({})) =>
  page([bare('S', 0, 0, 800, 600, sizes.map((fs, i) => text(`t${i}`, 20, 20 + i * 40, 200, 30, { fontSize: fs, ...extra(i) })), { name: 'Home' })])
const closes = (r) => r.findings.filter((f) => f.measured.sizes && f.rule === 'B-5')

describe('SRS-15 AC-14 B-5 sizes too close', () => {
  it('tooClose matches the Lean witnesses on 1/10 px', () => {
    expect(tooClose(220, 240)).toBe(true)
    expect(tooClose(180, 240)).toBe(false)
    expect(tooClose(130, 140)).toBe(true)
    expect(tooClose(160, 160)).toBe(false)
  })
  it('reports 22 and 24 px with a fix of 26', () => {
    const r = b5(screen([22, 24]))
    expect(r.findings).toHaveLength(1)
    expect(r.findings[0]).toMatchObject({ rule: 'B-5', level: 'hint', fix: { action: 'font-size', value: 26, shapeId: 't1' } })
    expect(r.findings[0].message).toBe('Font sizes 22 and 24 px in "Home" are close; they may not read as two levels')
    expect(r.findings[0].owner.name).toBe('Home')
  })
  it('does not report 18 and 24 px, and reports 13 and 14 px with a fix of 15', () => {
    expect(b5(screen([18, 24])).findings).toEqual([])
    expect(b5(screen([13, 14])).findings[0].fix.value).toBe(15)
  })
  it('treats 16 and 16.04 px as one size (FR-1.4)', () => {
    expect(b5(screen([16, 16.04])).findings).toEqual([])
  })
  it('compares only the same weight and colour', () => {
    expect(b5(screen([22, 24], (i) => ({ fontWeight: i ? 700 : 400 }))).findings).toEqual([])
  })
  it('leaves out sizes of the library typographies, but not one of them against a free size', () => {
    const tree = screen([22, 24])
    expect(b5(tree).findings).toHaveLength(1)
    const withLib = mapTree(tree, (n) => (n.isPage ? { ...n, typographySizes: [22, 24] } : n))
    expect(b5(withLib).findings).toEqual([])
    const one = mapTree(tree, (n) => (n.isPage ? { ...n, typographySizes: [22] } : n))
    expect(b5(one).findings).toHaveLength(1)
  })
  it('owns a pair at the deepest unit: in one card, not repeated at the screen', () => {
    const tree = page([bare('S', 0, 0, 800, 600, [bare('C', 20, 20, 300, 200, [text('a', 30, 30, 100, 20, { fontSize: 22 }), text('b', 30, 60, 100, 20, { fontSize: 24 })], { name: 'Card' })], { name: 'Home' })])
    const r = b5(tree)
    expect(r.findings).toHaveLength(1)
    expect(r.findings[0].owner.name).toBe('Card')
  })
  it('one size in each of two cards is owned by the section above', () => {
    const tree = page([bare('S', 0, 0, 800, 600, [
      bare('C1', 20, 20, 300, 200, [text('a', 30, 30, 100, 20, { fontSize: 22 })], { name: 'Card 1' }),
      bare('C2', 340, 20, 300, 200, [text('b', 350, 30, 100, 20, { fontSize: 24 })], { name: 'Card 2' }),
    ], { name: 'Home' })])
    const r = b5(tree)
    expect(r.findings).toHaveLength(1)
    expect(r.findings[0].owner.name).toBe('Home')
  })
  it('applying the fix removes the finding', () => {
    const tree = screen([22, 24])
    const r = b5(tree)
    const fixed = mapTree(tree, (n) => (n.id === r.findings[0].fix.shapeId ? { ...n, fontSize: r.findings[0].fix.value } : n))
    expect(closes(b5(fixed))).toEqual([])
  })
})

describe('SRS-15 AC-14 B-5 spread, line length and line height', () => {
  it('a scale of 1.25 has no spread; sizes that follow no ratio get a hint with a scale', () => {
    expect(b5(screen([12, 15, 18.75])).findings).toEqual([])
    const r = b5(screen([12, 13, 24]))
    const spread = r.findings.filter((f) => f.message.includes('no common ratio'))
    expect(spread).toHaveLength(1)
    expect(spread[0].fix.text).toMatch(/^Use a [\d.]+ scale from 12 px: /)
  })
  it('a page with one screen reports the spread at the screen only', () => {
    const r = b5(screen([12, 13, 24]))
    expect(r.findings.filter((f) => f.message.includes('no common ratio')).map((f) => f.owner.role)).toEqual(['screen'])
  })
  const para = (extra) => page([bare('S', 0, 0, 800, 600, [text('p', 20, 20, extra.w ?? 800, extra.h ?? 60, { fontSize: 16, growType: 'fixed', characters: 'x'.repeat(extra.chars ?? 200), charCount: extra.chars ?? 200, ...extra.node })])])
  it('line length: 104 characters per line and 20 characters per line are reported, 24 px text and one line are not', () => {
    expect(b5(para({ w: 832 })).findings[0].message).toMatch(/has about 104 characters per line/)
    expect(b5(para({ w: 160, h: 80, chars: 100 })).findings[0].message).toMatch(/has about 20 characters per line/)
    expect(b5(para({ w: 832, h: 20 })).findings).toEqual([])
    expect(b5(para({ w: 1200, h: 60, node: { fontSize: 24 } })).findings).toEqual([])
    expect(b5(para({ w: 832, node: { growType: 'auto-width' } })).findings).toEqual([])
  })
  it('line height 1.05 and 2.4 are reported, 1.5 is not', () => {
    const lh = (v, h) => page([bare('S', 0, 0, 800, 600, [text('p', 20, 20, 400, h, { fontSize: 16, growType: 'fixed', lineHeight: v, characters: 'a few words', charCount: 11 })])])
    expect(b5(lh(1.05, 40)).findings[0].message).toBe('"a few words" has line height 1.05; 1.2 to 2 read best')
    expect(b5(lh(2.4, 80)).findings).toHaveLength(1)
    expect(b5(lh(1.5, 48)).findings).toEqual([])
  })
  it('writes units[].scores for screens', () => {
    const r = b5(screen([12, 15, 18.75]))
    expect(r.units.find((u) => u.role === 'screen').scores['B-5']).toEqual({ sizes: 3, spread: 0 })
  })
})
