import { describe, it, expect } from 'vitest'
import { buildIndex } from '../designUnits'
import { mergeTolerances } from '../beautyRules/shared'
import { ownsPair, scopeParents, summariesOf } from '../beautyRules/parts'
import { board, group, page, rect, solid } from './beautyFixtures'
import { bare, filled, icon, image } from './beautyP4Fixtures'

const ctxOf = (tree) => {
  const tol = mergeTolerances()
  return { index: buildIndex(tree, { tolerances: tol }), tol, cache: new Map(), libraryColours: null, pageBackground: null, options: {}, skip: () => {} }
}
const unit = (ctx, id) => ctx.index.unitById.get(id)

describe('SRS-15 AC-16 one summary pass (FR-19.3)', () => {
  const leaves = () => [image('a', 10, 20, 40, 30), image('b', 120, 80, 30, 30), image('c', 220, 140, 50, 40), image('d', 60, 150, 20, 20)]
  const sums = (tree) => {
    const ctx = ctxOf(tree)
    summariesOf(ctx)
    const { w, wx, wy, n } = unit(ctx, 'B').info.summary.p4
    return { w, wx, wy, n, ctx }
  }
  it('gives the same sums for three nestings of the same leaves, equal to the sums over the leaves', () => {
    const [a, b, c, d] = leaves()
    const flat = sums(page([board('B', 0, 0, 300, 200, leaves())]))
    const groups = sums(page([board('B', 0, 0, 300, 200, [group('g', [a, b]), c, d])]))
    const deep = sums(page([board('B', 0, 0, 300, 200, [group('g1', [a, group('g2', [b, group('g3', [c, d])])])])]))
    const expected = leaves().reduce((s, l) => ({ w: s.w + l.width * l.height * 0.5, wx: s.wx + l.width * l.height * 0.5 * (l.x + l.width / 2) }), { w: 0, wx: 0 })
    for (const s of [flat, groups, deep]) {
      expect(s.n).toBe(4)
      expect(s.w).toBeCloseTo(expected.w, 6)
      expect(s.wx).toBeCloseTo(expected.wx, 6)
    }
  })
  it('asks for the background once per weighted leaf, whatever the depth', () => {
    const tree = (depth) => {
      let inner = [rect('r1', 10, 10, 20, 20, { fills: [solid('#000000')] }), rect('r2', 50, 10, 20, 20, { fills: [solid('#000000')] })]
      for (let i = 0; i < depth; i += 1) inner = [group(`g${i}`, inner)]
      return page([board('B', 0, 0, 300, 200, inner)])
    }
    for (const depth of [0, 1, 4]) {
      const ctx = ctxOf(tree(depth))
      summariesOf(ctx)
      summariesOf(ctx)
      expect(ctx.cache.get('p4bgCalls')).toBe(2)
    }
  })
  it('caps a map at 64 keys and marks the summary', () => {
    const many = Array.from({ length: 70 }, (_, i) => filled(`f${i}`, i * 5, 0, 4, 4, '#' + (0x100000 + i * 0x010203).toString(16)))
    const ctx = ctxOf(page([board('B', 0, 0, 400, 100, many)]))
    summariesOf(ctx)
    const s = unit(ctx, 'B').info.summary.p4
    expect(s.all.size).toBe(64)
    expect(s.over).toBe(true)
  })
})

describe('SRS-15 AC-16 owned pairs (FR-19.4) and scope parents', () => {
  const world = () =>
    page([
      bare('Home', 0, 0, 2000, 2000, [
        bare('Pricing', 0, 0, 1500, 1500, [
          bare('Card1', 0, 0, 400, 400, [bare('Button', 10, 10, 100, 40, [filled('x', 10, 10, 50, 40, '#111111'), filled('y', 60, 10, 50, 40, '#222222')])]),
          bare('Card2', 500, 0, 400, 400, [filled('z', 500, 0, 100, 100, '#333333'), filled('w', 600, 0, 100, 100, '#444444')]),
        ]),
      ]),
    ])
  const both = (a, b) => (cs) => cs.all.has(a) && cs.all.has(b)
  it('gives a pair inside the button to the button only', () => {
    const ctx = ctxOf(world())
    summariesOf(ctx)
    const p = both('#111111', '#222222')
    expect(['Button', 'Card1', 'Pricing', 'Home'].map((id) => ownsPair(ctx, unit(ctx, id), p))).toEqual([true, false, false, false])
  })
  it('gives a pair across two cards to the section above them', () => {
    const ctx = ctxOf(world())
    summariesOf(ctx)
    const p = both('#111111', '#333333')
    expect(['Button', 'Card1', 'Card2', 'Pricing', 'Home'].map((id) => ownsPair(ctx, unit(ctx, id), p))).toEqual([true, true, true, true, false])
  })
  it('keeps a flex board and leaves out the inside of an icon', () => {
    const tree = page([bare('S', 0, 0, 500, 500, [bare('Row', 0, 0, 300, 50, [filled('a', 0, 0, 50, 50, '#ccc'), filled('b', 60, 0, 50, 50, '#ccc')], { layout: 'flex', dir: 'row' }), icon('ic', 400, 400)])])
    const ctx = ctxOf(tree)
    expect(scopeParents(ctx).map((p) => p.node.id)).toEqual(['S', 'Row'])
  })
})
