import { describe, it, expect } from 'vitest'
import { DEFAULT_RULE_IDS, RULE_IDS, lintDesign } from '../beautyLint'
import { button, page } from './beautyFixtures'
import { bare, copyOf } from './beautyP4Fixtures'

const lint = (tree, opts = {}) => lintDesign(tree, { rules: ['B-1'], ...opts })
const btn = (id, x, y, extra = {}) => button(id, { x, y, tx: 40, ...extra })
const world = (kids) => page([bare('S', 0, 0, 1200, 800, kids, { name: 'Home' })])
const copies = (n, opts = {}) => Array.from({ length: n }, (_, i) => copyOf(btn(`b${i}`, 20 + i * 200, 50), `-${i}`, { componentId: 'btn', name: 'Buy button', main: opts.mainAt === i }))

describe('SRS-15 AC-16 component copies (FR-2.6)', () => {
  it('merges three copies with the same offset into one finding with copies: 3', () => {
    const r = lint(world(copies(3)))
    expect(r.findings).toHaveLength(1)
    expect(r.findings[0].copies).toBe(3)
    expect(r.findings[0].message).toBe('"Buy" is 4 px right of centre in "Buy button" (in 3 instances of "Buy button")')
  })
  it('keeps a copy with another offset as its own finding', () => {
    const kids = [...copies(3), copyOf(btn('long', 700, 50, { tw: 60, tx: 40, text: 'Buy now' }), '-x', { componentId: 'btn', name: 'Buy button' })]
    const r = lint(world(kids))
    expect(r.findings.length).toBe(2)
    expect(r.findings.filter((f) => f.copies).map((f) => f.copies)).toEqual([3])
  })
  it('shows the main when it is among the copies', () => {
    const r = lint(world(copies(3, { mainAt: 2 })))
    expect(r.findings).toHaveLength(1)
    expect(r.findings[0].container.id).toBe('b2-2')
  })
  it('does not merge copies of two components, or shapes without a component id', () => {
    const a = copyOf(btn('b0', 20, 50), '-0', { componentId: 'one' })
    const b = copyOf(btn('b1', 220, 50), '-1', { componentId: 'two' })
    expect(lint(world([a, b])).findings).toHaveLength(2)
    const plain = [btn('p0', 20, 50), btn('p1', 220, 50), btn('p2', 420, 50)]
    const r = lint(world(plain))
    expect(r.findings).toHaveLength(3)
    expect(r.findings.every((f) => f.copies === undefined)).toBe(true)
  })
  it('does not merge a finding that spans the copies themselves (B-3)', () => {
    const row = [0, 1, 2, 3].map((i) => copyOf(bare(`k${i}`, 20 + i * (100 + (i === 3 ? 12 : 10)), 20, [], {}), `-${i}`, { componentId: 'k' }))
    const sized = row.map((n) => ({ ...n, width: 100, height: 40 }))
    const r = lintDesign(world(sized), { rules: ['B-3'] })
    expect(r.findings.every((f) => f.copies === undefined)).toBe(true)
  })
  it('merges a button nested in two card copies and counts the roll-up once', () => {
    const cardWith = (n, x) => copyOf(bare(`card${n}`, x, 20, 300, 120, [btn(`bt${n}`, x + 20, 40)], { name: 'Plan' }), `-${n}`, { componentId: 'plan' })
    const r = lint(world([cardWith(0, 20), cardWith(1, 400)]))
    expect(r.findings).toHaveLength(1)
    expect(r.findings[0].copies).toBe(2)
    const owned = r.units.reduce((a, u) => a + u.owned.warnings, 0)
    expect(owned).toBe(1)
  })
  it('opt-in rules: DEFAULT_RULE_IDS leaves out the rule of thirds', () => {
    expect(RULE_IDS).toHaveLength(22)
    expect(DEFAULT_RULE_IDS).toHaveLength(21)
    expect(DEFAULT_RULE_IDS).not.toContain('B-10T')
    expect(lintDesign(world(copies(1))).rules).toEqual(DEFAULT_RULE_IDS)
  })
})
