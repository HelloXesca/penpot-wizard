import { describe, it, expect } from 'vitest'
import { lintDesign } from '../beautyLint'
import { findRepeats } from '../beautyRules/b11RepeatedParts'
import { mergeTolerances } from '../beautyRules/shared'
import { buildIndex } from '../designUnits'
import { applyFix, page, rect, text } from './beautyFixtures'
import { bare } from './beautyP4Fixtures'

const b11 = (tree, opts = {}) => lintDesign(tree, { rules: ['B-11'], ...opts })
// a card: 200 x 100 with a fixed-width title `ty` from the top, and a body
const card = (n, x, y, { ty = 16, tw = 80, fs = 16, radius, w = 200, h = 100, name = `Card ${n}`, extra = {}, title = {} } = {}) =>
  bare(`c${n}`, x, y, w, h, [
    text(`ti${n}`, x + 16, y + ty, tw, 20, { characters: 'Title', growType: 'fixed', fontSize: fs, ...(radius === undefined ? {} : { borderRadius: radius }), ...title }),
    text(`bo${n}`, x + 16, y + 56, 120, 20, { characters: 'Body', growType: 'fixed' }),
  ], { name, ...extra })
const screen = (cards) => page([bare('S', 0, 0, 1000, 800, cards, { name: 'Pricing' })])
const three = (a, b, c) => screen([card(1, 20, 100, a), card(2, 300, 400, b), card(3, 600, 120, c)])

describe('SRS-15 AC-17 B-11 repeated parts', () => {
  it('reports a title 17 px from the top when the other two are 16, owner = the parent', () => {
    const r = b11(three({}, {}, { ty: 17 }))
    expect(r.findings).toHaveLength(1)
    expect(r.findings[0]).toMatchObject({ rule: 'B-11', level: 'warning', owner: { name: 'Pricing' }, fix: { action: 'move', shapeId: 'ti3', dy: -1, text: 'Move it 1 px up' } })
    expect(r.findings[0].message).toBe('"Title" in "Card 3" is 17 px from the top; in the other 2 cards it is 16 px')
  })
  it('keeps the same key wherever the card is moved', () => {
    const k = (x, y) => b11(screen([card(1, 20, 100), card(2, 300, 400), card(3, x, y, { ty: 17 })])).findings[0].key
    expect(k(600, 120)).toBe(k(13, 555))
  })
  it('is quiet above 2 px and for equal repeats', () => {
    expect(b11(three({}, {}, { ty: 19 })).findings).toEqual([])
    expect(b11(three({}, {}, {})).findings).toEqual([])
  })
  it('compares width, font size and corner radius', () => {
    expect(b11(three({}, {}, { tw: 81 })).findings[0].message).toBe('"Title" in "Card 3" is 81 px wide; in the other 2 cards it is 80 px')
    expect(b11(three({}, {}, { fs: 17 })).findings[0].message).toBe('"Title" in "Card 3" has font size 17 px; in the other 2 cards it is 16 px')
    const r = b11(three({ radius: 8 }, { radius: 8 }, { radius: 7 }))
    expect(r.findings[0].message).toBe('"Title" in "Card 3" has corner radius 7 px; in the other 2 cards it is 8 px')
    expect(r.findings[0].fix).toMatchObject({ action: 'use-value', value: 8 })
  })
  it('finds repeats by component with different names, and not a card 30% larger', () => {
    const comp = (n, x, y, o) => card(n, x, y, { name: `Plan ${n}`, extra: { component: 'copy', componentRoot: true, componentId: 'plan' }, ...o })
    expect(b11(screen([comp(1, 20, 100), comp(2, 300, 400), comp(3, 600, 120, { ty: 17 })]), {}).findings).toHaveLength(1)
    expect(b11(three({}, {}, { ty: 17, w: 260, h: 130 })).findings).toEqual([])
  })
  it('findRepeats groups by structure within 20% of the first', () => {
    const index = buildIndex(screen([card(1, 20, 100), card(2, 300, 400), card(3, 600, 120, { w: 260 })]))
    const reps = findRepeats(index.byId.get('S'), mergeTolerances().b11)
    expect(reps.map((r) => [r.by, r.units.map((u) => u.node.id)])).toEqual([['structure', ['c1', 'c2']]])
  })
  it('does not compare the anchors of centred auto-width titles with different widths, but does compare centres', () => {
    const mk = (n, x, label, cx, w) =>
      bare(`c${n}`, x, 100, 200, 100, [text(`ti${n}`, cx - w / 2, 116, w, 20, { characters: label, align: 'center' }), rect(`r${n}`, x + 20, 150, 160, 20)], { name: `Card ${n}` })
    const ok = b11(screen([mk(1, 20, 'Pro', 120, 30), mk(2, 300, 'Max', 400, 40), mk(3, 600, 'Std', 700, 50)]))
    expect(ok.findings).toEqual([])
    const off = b11(screen([mk(1, 20, 'Pro', 120, 30), mk(2, 300, 'Max', 400, 40), mk(3, 600, 'Std', 701, 50)]))
    expect(off.findings).toHaveLength(1)
    expect(off.findings[0].message).toContain('is 101 px from the left')
  })
  it('names both repeats when there are two', () => {
    const r = b11(screen([card(1, 20, 100), card(2, 300, 400, { ty: 17 })]))
    expect(r.findings).toHaveLength(1)
    expect(r.findings[0].message).toBe('"Title" is 16 px from the top in "Card 1" and 17 px in "Card 2"')
    expect(r.findings[0].fix.action).toBe('none')
  })
  it('compares parts of a flex card and the fix removes the finding', () => {
    const tree = three({ extra: { layout: 'flex', dir: 'column' } }, { extra: { layout: 'flex', dir: 'column' } }, { ty: 17, extra: { layout: 'flex', dir: 'column' } })
    const r = b11(tree)
    expect(r.findings).toHaveLength(1)
    expect(b11(applyFix(tree, r.findings[0].fix)).findings).toEqual([])
  })
})

describe('SRS-15 AC-17 B-11 fix round: message with mixed others', () => {
  it('names both values when the others are not all equal', () => {
    const r = b11(screen([card(1, 20, 100), card(2, 300, 400), card(3, 600, 120, { ty: 17 }), card(4, 900, 100, { ty: 17.5 })]))
    expect(r.findings.some((f) => /it is \d+(\.\d)? px in \d+ and \d+(\.\d)? px in \d+/.test(f.message))).toBe(true)
  })
})
