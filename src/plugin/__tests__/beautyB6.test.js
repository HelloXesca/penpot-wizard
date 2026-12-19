import { describe, it, expect } from 'vitest'
import { lintDesign } from '../beautyLint'
import { proximity } from '../beautyRules/b6Proximity'
import { applyFix, page } from './beautyFixtures'
import { bare, card } from './beautyP4Fixtures'

const b6 = (tree, opts = {}) => lintDesign(tree, { rules: ['B-6'], ...opts })
const row = (between, inside, { n = 3, extra = {}, selection } = {}) => {
  const cards = Array.from({ length: n }, (_, i) => card(`c${i}`, 20 + i * (120 + between), 20, { gap: inside, extra: { name: `Card ${i + 1}`, ...extra } }))
  return page([bare('S', 0, 0, 1200, 600, cards, { name: 'Pricing', ...(selection ?? {}) })])
}

describe('SRS-15 AC-14 B-6 proximity', () => {
  it('proximity() follows the Lean witnesses', () => {
    expect(proximity(6, 30, 0.05)).toBe(null)
    expect(proximity(12, 8, 0.05)).toBe('attached')
    expect(proximity(8, 12, 0.05)).toBe('weak')
    expect(proximity(12, 24, 0.05)).toBe(null)
  })
  it('is quiet when the gap between cards is far larger than inside', () => {
    expect(b6(row(30, 6)).findings).toEqual([])
  })
  it('warns when cards are closer than their parts, with a fix of twice the inside gap', () => {
    const r = b6(row(8, 12))
    expect(r.findings).toHaveLength(1)
    expect(r.findings[0]).toMatchObject({ rule: 'B-6', level: 'warning', measured: { inside: 12, between: 8, cards: 3, outlined: false }, fix: { action: 'spacing', value: 24 } })
    expect(r.findings[0].message).toBe('The 3 cards in "Pricing" are 8 px apart, closer than the 12 px inside them; parts look attached to the next card')
    expect(r.findings[0].fix.text).toBe('Make the gap between cards at least 24 px')
  })
  it('gives a hint when the ratio is between 1 and 2, with the ratio in the message', () => {
    const r = b6(row(12, 8))
    expect(r.findings).toHaveLength(1)
    expect(r.findings[0]).toMatchObject({ level: 'hint', measured: { ratio: 1.5 } })
    expect(r.findings[0].message).toBe('Cards in "Pricing" are only 1.5 times further apart than their parts')
  })
  it('outlined cards make the attached case a hint', () => {
    const r = b6(row(8, 12, { extra: { fills: [{ kind: 'solid', color: '#ffffff', opacity: 1 }], opaque: true } }))
    expect(r.findings[0].level).toBe('hint')
    expect(r.findings[0].measured.outlined).toBe(true)
  })
  it('one larger spacer before a button does not change the inside gap', () => {
    const mk = (i) => {
      const c = card(`c${i}`, 20 + i * 128, 20, { titles: ['A', 'B', 'C', 'D'], gap: 12, extra: { name: `Card ${i + 1}` } })
      c.children[3] = { ...c.children[3], y: c.children[3].y + 20 }
      return c
    }
    const r = b6(page([bare('S', 0, 0, 1200, 600, [mk(0), mk(1), mk(2)])]))
    expect(r.findings[0].measured.inside).toBe(12)
  })
  it('checks cards of a flex row, leaves a rotated card and a single card out', () => {
    const flex = row(8, 12, { selection: { layout: 'flex', dir: 'row', columnGap: 8 } })
    expect(b6(flex).findings).toHaveLength(1)
    const rot = row(8, 12)
    rot.children[0].children[1].rotation = 30
    rot.children[0].children[2].rotation = 30
    expect(b6(rot).findings).toEqual([])
    expect(b6(row(8, 12, { n: 1 })).findings).toEqual([])
  })
  it('checks a selected card against its siblings (FR-19.8) but not two unselected siblings alone', () => {
    const ctxCard = (n) => ({ ...n, scope: 'context', unread: true, children: [] })
    const tree = row(8, 12)
    const [c0, c1, c2] = tree.children[0].children
    const one = page([{ ...tree.children[0], scope: 'chain', children: [c0, ctxCard(c1), ctxCard(c2)] }])
    expect(b6(one).findings).toHaveLength(1)
    const none = page([{ ...tree.children[0], scope: 'chain', children: [ctxCard(c0), ctxCard(c1), ctxCard(c2)] }])
    expect(b6(none).findings).toEqual([])
  })
  it('applying the moves leaves no finding', () => {
    const tree = row(8, 12)
    const f = b6(tree).findings[0]
    expect(f.fix.moves).toHaveLength(2)
    expect(b6(applyFix(tree, f.fix)).findings).toEqual([])
  })
})
