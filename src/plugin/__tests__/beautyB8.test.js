import { describe, it, expect } from 'vitest'
import { lintDesign } from '../beautyLint'
import { parseColour } from '../colourMath'
import { angle, chromatic, clash, deviation, hueOf } from '../beautyRules/hue'
import { mapTree, page, solid, text } from './beautyFixtures'
import { bare, filled } from './beautyP4Fixtures'

const b8 = (tree, opts = {}) => lintDesign(tree, { rules: ['B-8'], ...opts })
// a screen of 800 x 600 whose two halves have these colours
const halves = (c1, c2, extra = {}) => page([bare('S', 0, 0, 800, 600, [filled('l', 0, 0, 400, 600, c1), filled('r', 400, 0, 400, 600, c2)], { name: 'Home', ...extra })])

describe('SRS-15 AC-14 hue maths (Lean Hue witnesses)', () => {
  it('angle, deviation and clash', () => {
    expect(angle(215, 28)).toBe(173)
    expect(clash(10, 215, 28)).toBe(false)
    expect(clash(10, 215, 300)).toBe(true)
    expect(deviation(85)).toMatchObject({ dev: 35, template: 'triadic', target: 120 })
    expect(deviation(30).dev).toBe(0)
    expect(hueOf({ r: 255, g: 0, b: 0 })).toBe(0)
    expect(chromatic(parseColour('#808080'))).toBe(false)
    expect(chromatic(parseColour('#111111'))).toBe(false)
  })
})

describe('SRS-15 AC-14 B-8 colour harmony', () => {
  const blue = '#1f6fd1'
  const magenta = '#c21fd1'
  it('is quiet for a dominant blue and an amber accent (near complementary)', () => {
    expect(b8(halves(blue, '#d18a1f')).findings).toEqual([])
  })
  it('reports blue and magenta with the angle and the template', () => {
    const r = b8(halves(blue, magenta))
    expect(r.findings).toHaveLength(1)
    const f = r.findings[0]
    expect(f).toMatchObject({ rule: 'B-8', level: 'hint', unitLevel: true })
    expect(f.message).toMatch(/^Colours #1f6fd1 and #c21fd1 in "Home" are \d+° apart, \d+° from a triadic pair$/)
    expect(f.fix.action).toBe('colour')
  })
  it('leaves out greys, near-black, small areas and small badges', () => {
    expect(b8(halves(blue, '#808080')).findings).toEqual([])
    expect(b8(halves(blue, '#101010')).findings).toEqual([])
    const small = page([bare('S', 0, 0, 800, 600, [filled('l', 0, 0, 800, 560, blue), filled('r', 0, 560, 800, 17, magenta)])])
    expect(b8(small).findings).toEqual([])
    const badges = page([bare('S', 0, 0, 800, 600, [filled('l', 0, 0, 800, 600, blue), filled('a', 10, 10, 20, 20, '#d11f1f'), filled('b', 40, 10, 20, 20, '#d1a91f'), filled('c', 70, 10, 20, 20, '#1fd145')])])
    expect(b8(badges).findings).toEqual([])
  })
  it('does not count library colours (by hex, refId, token)', () => {
    expect(b8(halves(blue, magenta), { libraryColours: [{ id: 'c1', name: 'Accent', color: magenta, opacity: 1 }] }).findings).toEqual([])
    const ref = halves(blue, magenta)
    ref.children[0].children[1].fills = [{ kind: 'solid', color: magenta, opacity: 1, refId: 'x' }]
    expect(b8(ref).findings).toEqual([])
    const tok = halves(blue, magenta)
    tok.children[0].children[1].tokens = ['fill']
    expect(b8(tok).findings).toEqual([])
  })
  it('owns the pair at the card that holds both, and at the section when each card holds one', () => {
    const card = (id, x, kids) => bare(id, x, 0, 400, 600, kids, { name: id })
    const both = page([bare('S', 0, 0, 800, 600, [card('Card 1', 0, [filled('l', 0, 0, 200, 600, blue), filled('r', 200, 0, 200, 600, magenta)]), card('Card 2', 400, [filled('k', 400, 0, 400, 600, blue)])], { name: 'Home' })])
    expect(b8(both).findings.map((f) => f.owner.name)).toEqual(['Card 1'])
    const split = page([bare('S', 0, 0, 800, 600, [card('Card 1', 0, [filled('l', 0, 0, 400, 600, blue)]), card('Card 2', 400, [filled('r', 400, 0, 400, 600, magenta)])], { name: 'Home' })])
    expect(b8(split).findings.map((f) => f.owner.name)).toEqual(['Home'])
  })
  it('gives one hint for several clashing pairs, and the fix removes it', () => {
    const tree = page([bare('S', 0, 0, 800, 600, [filled('a', 0, 0, 267, 600, blue), filled('b', 267, 0, 267, 600, magenta), filled('c', 534, 0, 266, 600, '#d1c21f')], { name: 'Home' })])
    const r = b8(tree)
    expect(r.findings).toHaveLength(1)
    const fixed = mapTree(tree, (n) => (n.id === r.findings[0].fix.shapeId ? { ...n, fills: [solid(r.findings[0].fix.value)] } : n))
    expect(b8(fixed).findings.filter((f) => f.rule === 'B-8')).toEqual([])
  })
  it('writes unit scores', () => {
    expect(b8(halves(blue, magenta)).units.find((u) => u.role === 'screen').scores['B-8']).toMatchObject({ hues: 2 })
  })
})

describe('SRS-15 AC-14 B-8 fix round: eligible children', () => {
  it('a clash inside a control is reported at the card above, not lost', () => {
    const ctl = bare('Btn', 0, 0, 300, 40, [filled('a', 0, 0, 150, 40, '#d11f1f'), filled('b', 150, 0, 150, 40, '#1fd145'), text('lbl', 10, 10, 40, 20)], { name: 'Btn', component: 'copy', componentRoot: true })
    const tree = page([bare('S', 0, 0, 300, 60, [ctl], { name: 'Home' })])
    const r = b8(tree)
    expect(r.units.find((u) => u.id === 'Btn').role).toBe('control')
    expect(r.findings).toHaveLength(1)
    expect(r.findings[0].owner.name).toBe('Home')
  })
  it('uses an for an analogous template name', () => {
    expect(b8(halves('#1f6fd1', '#d1c21f')).findings[0]?.message ?? '').not.toMatch(/ a analogous/)
  })
})
