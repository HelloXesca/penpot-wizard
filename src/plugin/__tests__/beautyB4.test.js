import { describe, it, expect } from 'vitest'
import { lintDesign } from '../beautyLint'
import { board, ellipse, group, page, path, rect, solid, text } from './beautyFixtures'

const b4 = (tree, opts = {}) => lintDesign(tree, { rules: ['B-4'], ...opts })
const t = (extra = {}) => text('t', 20, 20, 100, 20, extra)
const onWhite = (extra, under = []) => page([board('S', 0, 0, 400, 300, [...under, t(extra)])])
const colour = (hex) => ({ fills: [solid(hex)] })

describe('SRS-15 AC-13 B-4 text contrast', () => {
  it('passes black on white and reports 21 when the threshold is raised above it', () => {
    expect(b4(onWhite()).findings).toEqual([])
    const r = b4(onWhite(), { tolerances: { b4: { normal: 22 } } })
    expect(r.findings).toHaveLength(1)
    expect(r.findings[0].measured.ratio).toBe(21)
  })
  it('uses 4.5 for normal text and 3 for large text', () => {
    expect(b4(onWhite(colour('#767676'))).findings).toEqual([])
    const f = b4(onWhite(colour('#777777'))).findings
    expect(f).toHaveLength(1)
    expect(f[0]).toMatchObject({ rule: 'B-4', limit: 4.5, level: 'warning', fix: { action: 'colour' } })
    expect(b4(onWhite({ ...colour('#777777'), fontSize: 24 })).findings).toEqual([])
    expect(b4(onWhite({ ...colour('#777777'), fontSize: 18.66, fontWeight: 700 })).findings).toEqual([])
    expect(b4(onWhite({ ...colour('#777777'), fontSize: 18.6, fontWeight: 700 })).findings).toHaveLength(1)
    expect(f[0].message).toMatch(/^"t" has contrast 4\.\d\d : 1 on #ffffff; it needs 4\.5 : 1$/)
  })
  it('proposes a colour that passes and keeps the hue', () => {
    const tree = onWhite(colour('#999999'))
    const f = b4(tree).findings[0]
    const fixed = onWhite(colour(f.fix.value))
    expect(b4(fixed).findings).toEqual([])
    const blue = b4(onWhite(colour('#7a9bff'))).findings[0]
    expect(blue.fix.value).toMatch(/^#[0-9a-f]{6}$/)
    expect(b4(onWhite(colour(blue.fix.value))).findings).toEqual([])
  })
  it('finds the background: the card under the text, a translucent layer, text opacity', () => {
    const dark = page([board('S', 0, 0, 400, 300, [rect('card', 0, 0, 200, 100, colourFill('#ffffff')), t()], { fills: [solid('#111111')] })])
    expect(b4(dark).findings).toEqual([])
    const halfBlack = onWhite(colour('#777777'), [rect('shade', 0, 0, 300, 100, { fills: [solid('#000000', 0.5)] })])
    const r = b4(halfBlack)
    expect(r.findings[0].measured).toMatchObject({ background: '#808080', backgroundSource: 'shape' })
    const nested = page([board('S', 0, 0, 400, 300, [group('G', [text('t', 20, 20, 100, 20, { opacity: 0.5 }), rect('x', 300, 200, 10, 10)], { opacity: 0.5 })])])
    expect(b4(nested).findings[0].measured.alpha).toBe(0.25)
  })
  it('ignores hidden, beside and clipped-away rectangles', () => {
    const hidden = onWhite(colour('#777777'), [rect('h', 0, 0, 300, 100, { hidden: true, fills: [solid('#000000')] })])
    expect(b4(hidden).findings[0].measured.background).toBe('#ffffff')
    const beside = onWhite({}, [rect('b', 200, 0, 50, 100, { fills: [solid('#000000')] })])
    expect(b4(beside).findings).toEqual([])
    const clipper = board('Clip', 300, 200, 50, 50, [rect('big', 0, 0, 400, 300, { fills: [solid('#000000')] })], { fills: [], opaque: false })
    expect(b4(onWhite({}, [clipper])).findings).toEqual([])
  })
  it('does not guess when it cannot know the background', () => {
    const unknown = (tree) => b4(tree).skipped.contrastUnknown
    expect(unknown(onWhite({ fills: [{ kind: 'gradient' }] }))).toBe(1)
    expect(unknown(onWhite({}, [rect('i', 0, 0, 300, 100, { fills: [{ kind: 'image' }] })]))).toBe(1)
    expect(unknown(page([board('S', 0, 0, 400, 300, [t()], { fills: [{ kind: 'gradient' }] })]))).toBe(1)
    expect(unknown(onWhite({ blendMode: 'multiply' }))).toBe(1)
    expect(unknown(onWhite({}, [rect('m', 0, 0, 300, 100, { blendMode: 'multiply' })]))).toBe(1)
    expect(unknown(onWhite({}, [path('p', 0, 0, 300, 100)]))).toBe(1)
    expect(unknown(onWhite({}, [rect('r', 0, 0, 300, 100, { rotation: 20 })]))).toBe(1)
    const e = b4(onWhite(colour('#777777'), [ellipse('e', 100, 0, 10, 10, { fills: [solid('#000000')] })]))
    expect(e.findings[0].measured.background).toBe('#ffffff') // the ellipse does not cover the text centre
  })
  it('takes a missing fill opacity as 1 and counts a text with no font size', () => {
    const r = b4(onWhite({ fills: [{ kind: 'solid', color: '#777777' }] }, [rect('bg', 0, 0, 300, 100, { fills: [{ kind: 'solid', color: '#ffffff' }] })]))
    expect(r.findings[0].measured.alpha).toBe(1)
    expect(Number.isNaN(r.findings[0].excess)).toBe(false)
    expect(b4(onWhite({ fontSize: null })).skipped.contrastUnknown).toBe(1)
  })
  it('uses the page background, then white', () => {
    const bare = page([t(colour('#777777'))])
    const named = b4(bare, { pageBackground: '#e8e9ea' }).findings[0].measured
    expect(named).toMatchObject({ background: '#e8e9ea', backgroundSource: 'page' })
    expect(b4(bare).findings[0].measured).toMatchObject({ background: '#ffffff', backgroundSource: 'default' })
  })
  it('SRS-15 AC-4: a "context" cut does not hide the page background; a "cap" cut does', () => {
    const mk = (cut) => page([board('S', 0, 0, 500, 500, [t(colour('#777777'))], { fills: [], opaque: false, cut })])
    expect(b4(mk('context')).findings).toHaveLength(1)
    expect(b4(mk('cap')).findings).toHaveLength(0)
  })
  it('stops at 300 texts', () => {
    const many = Array.from({ length: 301 }, (_, i) => text(`t${i}`, 10, 10 + i, 50, 10, { ...colour('#aaaaaa'), characters: `t${i}` }))
    const r = b4(page([board('S', 0, 0, 1000, 4000, many)]))
    expect(r.findings).toHaveLength(300)
    expect(r.skipped.contrastCap).toBe(1)
  })
})

function colourFill(hex) { return { fills: [solid(hex)] } }
