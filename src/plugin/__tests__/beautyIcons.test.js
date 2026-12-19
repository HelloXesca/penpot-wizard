import { describe, it, expect } from 'vitest'
import { lintDesign } from '../beautyLint'
import { applyFix, page } from './beautyFixtures'
import { bare, icon } from './beautyP4Fixtures'

const lint = (tree, rules) => lintDesign(tree, { rules })
const bar = (kids) => page([bare('Bar', 0, 0, 400, 60, kids, { name: 'Toolbar' })])

describe('SRS-15 AC-16 icons in B-1 and B-2 (FR-19.6)', () => {
  it('reports a 14 px glyph 2 px left of centre in a 24 px icon (tolerance 1.44 px)', () => {
    const tree = bar([icon('ic', 10, 10, { dx: -2 })])
    const r = lint(tree, ['B-1'])
    expect(r.findings).toHaveLength(1)
    expect(r.findings[0]).toMatchObject({ rule: 'B-1', limit: 1.4, message: 'The glyph is 2 px left of centre in "ic"' })
    expect(r.findings[0].measured).toMatchObject({ axis: 'x', kind: 'icon', tol: 1.4 })
    expect(r.findings[0].fix.moves).toHaveLength(2)
    expect(lint(applyFix(tree, r.findings[0].fix), ['B-1']).findings).toEqual([])
  })
  it('leaves a glyph within the tolerance quiet', () => {
    expect(lint(bar([icon('ic', 10, 10, { dx: -0.5 })]), ['B-1']).findings).toEqual([])
  })
  it('does not run B-2 inside an icon', () => {
    const i = icon('ic', 10, 10, { gw: 14, gh: 14 })
    i.children[1] = { ...i.children[1], x: i.children[1].x + 1, y: i.children[1].y + 1, width: 12, height: 12 }
    expect(lint(bar([i]), ['B-2']).findings).toEqual([])
  })
})
