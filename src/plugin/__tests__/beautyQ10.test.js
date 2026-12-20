import { describe, it, expect } from 'vitest'
import { lintDesign } from '../beautyLint'
import { TOLERANCES } from '../beautyRules/shared'
import { ideal, pinched, radiusSlack } from '../beautyRules/q10Radii'
import { board, group, mapTree, page, path, rect, solid, text } from './beautyFixtures'
import { bare } from './beautyP4Fixtures'
import { mirrorTree, shiftTree } from './srs17Fixtures'

const q10 = (tree) => lintDesign(tree, { rules: ['Q-10'] })
const scr = (children, extra) => page([board('S', 0, 0, 400, 800, children, { name: 'Home', ...extra })])
const card = (rout, inner, extra = {}, innerExtra = {}) =>
  scr([board('K', 40, 100, 300, 200, [rect('in', 40 + inner.dx, 100 + inner.dy, inner.w ?? 100, inner.h ?? 60, { borderRadius: inner.r, ...innerExtra }), rect('o', 200, 250, 20, 20)], { name: 'Card', fills: [solid('#f2f2f2')], borderRadius: rout, ...extra })])
const W = () => card(24, { dx: 8, dy: 8, r: 24 })
const setRadius = (tree, fix) => mapTree(tree, (n) => (n.id === fix.shapeId ? { ...n, borderRadius: fix.value } : n))

describe('SRS-17 AC-3 Q-10 nested corner radii', () => {
  it('SRS-17 FR-11.2 SRS-17 FR-11.3 ideal and pinched follow the Lean witnesses', () => {
    expect(pinched(6, 8, 24, 16)).toBe(false)
    expect(pinched(6, 24, 24, 8)).toBe(true)
    expect(ideal(24, 8)).toBe(16)
    expect(ideal(24, 30)).toBe(0)
    expect(radiusSlack(TOLERANCES.q10, 24)).toBe(6)
    expect(radiusSlack(TOLERANCES.q10, 4)).toBe(2)
  })

  it('SRS-17 AC-3 SRS-17 FR-11.3: a 24 px box 8 px inside a 24 px card is a hint, with the message and the fix', () => {
    const r = q10(W())
    expect(r.findings).toHaveLength(1)
    const f = r.findings[0]
    expect(f.level).toBe('hint')
    expect(f.shapes.map((s) => s.id)).toEqual(['in'])
    expect(f.container.id).toBe('K')
    expect(f.owner.id).toBe('K')
    expect(f.message).toBe('"in" has radius 24 px in "Card" (radius 24 px, 8 px away); concentric corners need 16 px')
    expect(f.measured).toEqual({ kind: 'radius', inner: 24, outer: 24, away: 8, ideal: 16, slack: 6, corner: 'top-left' })
    expect(f.limit).toBe(22)
    expect(f.fix).toEqual({ action: 'radius', shapeId: 'in', value: 16, text: 'Set its radius to 16 px' })
    expect(q10(card(24, { dx: 16, dy: 16, r: 8 })).findings).toEqual([])
  })

  it('SRS-17 AC-3 SRS-17 FR-11.3: near cases on each side of each limit', () => {
    expect(q10(card(24, { dx: 8, dy: 8, r: 22 })).findings).toEqual([])
    expect(q10(card(24, { dx: 8, dy: 8, r: 22.25 })).findings[0].message).toContain('has radius 22.3 px')
    const z = q10(card(24, { dx: 48, dy: 48, r: 8 })).findings
    expect(z).toHaveLength(1)
    expect(z[0].message).toBe('"in" has radius 8 px in "Card" (radius 24 px, 48 px away); concentric corners need 0 px')
    expect(z[0].fix.value).toBe(0)
    expect(q10(card(24, { dx: 48.25, dy: 48.25, r: 8 })).findings).toEqual([])
    expect(q10(card(24, { dx: 48, dy: 48, r: 6 })).findings).toEqual([])
    expect(q10(card(4, { dx: 0, dy: 0, r: 6 })).findings).toEqual([])
    const s = q10(card(4, { dx: 0, dy: 0, r: 6.25 })).findings
    expect(s).toHaveLength(1)
    expect(s[0].measured).toMatchObject({ away: 0, ideal: 4, slack: 2 })
  })

  it('SRS-17 AC-3 SRS-17 FR-11.4: setting the radius of the fix leaves no Q-10 finding', () => {
    for (const tree of [W(), card(24, { dx: 48, dy: 48, r: 8 })]) {
      expect(q10(setRadius(tree, q10(tree).findings[0].fix)).findings).toEqual([])
    }
  })

  it('SRS-17 FR-11.3: a smaller inner radius, a pill and a circle are never reported', () => {
    expect(q10(card(24, { dx: 8, dy: 8, r: 0 })).findings).toEqual([])
    expect(q10(card(24, { dx: 8, dy: 8, r: 4 })).findings).toEqual([])
    expect(q10(card(12, { dx: 8, dy: 8, r: 24, w: 48, h: 48 })).findings).toEqual([])
    expect(q10(card(12, { dx: 8, dy: 8, r: 999, w: 120, h: 40 })).findings).toEqual([])
  })

  it('SRS-17 FR-11.1: the outer shape must be framed and rounded; the inner one framed', () => {
    expect(q10(card(0, { dx: 8, dy: 8, r: 24 })).findings).toEqual([])
    expect(q10(card(null, { dx: 8, dy: 8, r: 24 })).findings).toEqual([])
    expect(q10(card(24, { dx: 8, dy: 8, r: 24 }, { fills: [], opaque: false })).findings).toEqual([])
    const noFill = { fills: [], opaque: false }
    expect(q10(card(24, { dx: 8, dy: 8, r: 24 }, {}, noFill)).findings).toEqual([])
    expect(q10(card(24, { dx: 8, dy: 8, r: 24 }, {}, { ...noFill, strokes: [{ color: '#000000', opacity: 1, width: 1 }] })).findings).toHaveLength(1)
    expect(q10(card(24, { dx: -4, dy: 8, r: 24 })).findings).toEqual([])
  })

  it('SRS-17 FR-11.1: the outer shape is the parent, or the background of the unit', () => {
    const kids = () => [rect('bg', 40, 100, 300, 200, { name: 'Back', borderRadius: 24 }), rect('in', 48, 108, 100, 60, { borderRadius: 24 }), rect('o', 200, 250, 20, 20)]
    const f = q10(scr([bare('K', 40, 100, 300, 200, kids(), { name: 'Card' })])).findings
    expect(f).toHaveLength(1)
    expect(f[0].container.id).toBe('bg')
    expect(f[0].message).toBe('"in" has radius 24 px in "Back" (radius 24 px, 8 px away); concentric corners need 16 px')
    const g = q10(scr([group('grp', kids(), { name: 'Group' })])).findings
    expect(g).toHaveLength(1)
    expect(g[0].message).toBe(f[0].message)
    expect(g[0].owner.id).toBe('grp')
    const tile = board('tile', 48, 108, 120, 80, [text('t1', 60, 120, 40, 16), text('t2', 60, 150, 40, 16)], { name: 'Tile', fills: [solid('#e8f0fe')], borderRadius: 24 })
    const t = q10(scr([board('K', 40, 100, 300, 200, [tile, rect('o', 200, 250, 20, 20)], { name: 'Card', fills: [solid('#f2f2f2')], borderRadius: 24 })])).findings
    expect(t.map((x) => x.message)).toEqual(['"Tile" has radius 24 px in "Card" (radius 24 px, 8 px away); concentric corners need 16 px'])
  })

  it('SRS-17 FR-11.1: the radius of a pill-shaped outer box is half its height', () => {
    const tree = scr([board('C', 40, 100, 200, 40, [rect('in', 44, 104, 80, 32, { borderRadius: 14 }), text('t', 130, 110, 40, 20)], { name: 'Chip', fills: [solid('#eef1f5')], borderRadius: 999 })])
    expect(q10(tree).findings).toEqual([])
  })

  it('SRS-17 FR-11.3: one finding for a box in two corners', () => {
    const f = q10(card(24, { dx: 8, dy: 8, r: 24, w: 284 })).findings
    expect(f).toHaveLength(1)
    expect(f[0].measured.corner).toBe('top-left')
  })

  it('SRS-17 AC-3 SRS-17 NFR-4: translation keeps the key; mirroring gives the mirrored finding', () => {
    const a = q10(W()).findings[0]
    const s = q10(shiftTree(W(), 137.25, -48.5)).findings[0]
    expect([s.key, s.message]).toEqual([a.key, a.message])
    const m = q10(mirrorTree(W())).findings[0]
    expect([m.message, m.key]).toEqual([a.message, a.key])
    expect(m.measured).toEqual({ ...a.measured, corner: 'top-right' })
  })

  it('SRS-17 NFR-3 SRS-17 FR-1.2: the same tree twice gives equal findings; nothing inside an icon is judged', () => {
    expect(q10(W())).toEqual(q10(W()))
    expect(q10(JSON.parse(JSON.stringify(W())))).toEqual(q10(W()))
    const icon = board('ico', 16, 100, 24, 24, [rect('ir', 18, 102, 12, 12, { borderRadius: 8 }), path('ip', 24, 108, 8, 8)], { name: 'Icon', fills: [solid('#eeeeee')], borderRadius: 8 })
    expect(q10(scr([icon, rect('z', 100, 300, 20, 20)])).findings).toEqual([])
  })
})
