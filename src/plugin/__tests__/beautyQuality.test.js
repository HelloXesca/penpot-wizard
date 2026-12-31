import { describe, it, expect } from 'vitest'
import { lintDesign, neededFields, DEFAULT_RULE_IDS, RULE_IDS } from '../beautyLint'
import { buildIndex } from '../designUnits'
import { RULES } from '../beautyRules'
import { mergeTolerances } from '../beautyRules/shared'
import { clusters, crowded, dead, framed, marginGroups, marginVerdict, pads, paddings, partBox, qualityUnits, sideMargins, unitAbove, unitParts, visibleBoxes } from '../beautyRules/quality'
import { BEAUTY_RULES } from '../../utils/beautyRulesInfo'
import { board, group, page, path, rect, solid, text } from './beautyFixtures'
import { bare } from './beautyP4Fixtures'
import { Q_RULES, qLint, searchResults } from './srs17Fixtures'

const ctxOf = (tree) => {
  const tol = mergeTolerances()
  return { index: buildIndex(tree, { tolerances: tol }), tol, cache: new Map() }
}
const scr = (kids, extra = {}) => page([board('S', 0, 0, 400, 800, kids, { name: 'Home', ...extra })])

describe('SRS-17 FR-1.5 tolerances', () => {
  it('SRS-17 FR-1.5: tolerances q1 to q10 hold the D-3 values and can be overridden per rule', () => {
    const t = mergeTolerances()
    expect(t.q1).toEqual({ near: 2, anchor: 0.25, background: 0.9, centreFrac: 0.02, centreMin: 1, maxParts: 200 })
    expect(t.q2).toEqual({ lo: 8, loControl: 4 })
    expect(t.q3).toEqual({ factor: 2, slack: 8, image: 0.5, equalHeight: 2 })
    expect(t.q4.limits).toEqual({ screen: 4, section: 4, card: 3 })
    for (const k of ['q1', 'q2', 'q3', 'q4', 'q5', 'q6', 'q7', 'q8', 'q9', 'q10']) expect(t[k]).toBeTruthy()
    const m = mergeTolerances({ q2: { lo: 12 } })
    expect(m.q2).toEqual({ lo: 12, loControl: 4 })
    expect(Object.isFrozen(m)).toBe(true)
    expect(Object.isFrozen(m.q2)).toBe(true)
  })
})

describe('SRS-17 FR-2.2 the numbers of the Lean model', () => {
  it('SRS-17 FR-2.2 clusters follows the Lean witnesses', () => {
    expect(clusters([2, 3, 22, 22, 22, 22, 35, 35, 35, 35], 2)).toHaveLength(3)
    expect(clusters([16, 16, 16, 16], 2)).toHaveLength(1)
    expect(clusters([16, 17], 2)).toHaveLength(1)
    expect(clusters([16, 16, 32, 32], 2)).toHaveLength(2)
    expect(clusters([], 2)).toHaveLength(0)
    expect(clusters([16, 18], 2)).toHaveLength(1)
    expect(clusters([16, 18.25], 2)).toHaveLength(2)
    const v = [2, 3, 22, 22, 35]
    expect(clusters(v.map((x) => x + 7), 2)).toHaveLength(clusters(v, 2).length)
    for (const near of [0, 1, 2, 5, 20]) expect(clusters(v, near + 1).length).toBeLessThanOrEqual(clusters(v, near).length)
  })
  it('SRS-17 FR-2.3 marginVerdict', () => {
    expect([0, 1, 2, 3, 7].map(marginVerdict)).toEqual([null, null, 'hint', 'warning', 'warning'])
  })
  it('SRS-17 FR-3.2 crowded follows the Lean witnesses', () => {
    expect(crowded(0.05, 8, 2)).toBe(true)
    expect(crowded(0.05, 8, 4)).toBe(true)
    for (const d of [16, 0, 0.03, 8, 7.9999999999]) expect(crowded(0.05, 8, d), `${d}`).toBe(false)
    expect(crowded(0.05, 4, 3)).toBe(true)
  })
  it('SRS-17 FR-4.2 pads and dead follow the Lean witnesses', () => {
    expect(dead(8, 15, 60)).toBe(true)
    expect(dead(8, 16, 15)).toBe(false)
    expect(dead(8, 24, 40)).toBe(false)
    expect(dead(8, 60, 15)).toBe(true)
    expect(pads(0, 100, 15, 40)).toEqual([15, 60])
  })
})

describe('SRS-17 FR-1.2 qualityUnits', () => {
  it('SRS-17 FR-1.2 qualityUnits leaves out icons and what is inside one', () => {
    const inner = group('ig', [path('p1', 4, 4, 8, 8), path('p2', 12, 12, 8, 8)])
    const ic = board('ic', 300, 20, 24, 24, [inner], { name: 'Icon', fills: [] })
    const k = bare('K', 20, 100, 200, 100, [rect('a', 30, 110, 40, 20), rect('b', 30, 150, 40, 20)], { name: 'Card' })
    const rot = bare('R', 20, 300, 200, 100, [rect('c', 30, 310, 40, 20), rect('d', 30, 350, 40, 20)], { name: 'Turned', rotation: 30 })
    const c = ctxOf(scr([ic, k, rot]))
    const ids = qualityUnits(c, ['screen', 'section', 'card', 'control', 'icon', 'page']).map((u) => u.id)
    expect(ids).toContain('S')
    expect(ids).toContain('K')
    expect(ids).not.toContain('ic')
    expect(ids).not.toContain('ig')
    expect(ids).not.toContain('R')
  })
})

describe('SRS-17 §4 framed, partBox, unitParts', () => {
  it('SRS-17 §4 framed', () => {
    const wrap = group('gw', [rect('r1', 20, 20, 100, 100), rect('r2', 30, 30, 20, 20)])
    const loose = group('gl', [rect('r3', 200, 20, 20, 20), rect('r4', 260, 20, 20, 20)])
    const kids = [
      bare('bare', 20, 200, 100, 100, [rect('a', 30, 210, 10, 10), rect('b', 60, 210, 10, 10)]),
      bare('fill', 140, 200, 100, 100, [rect('c', 150, 210, 10, 10), rect('d', 180, 210, 10, 10)], { fills: [solid('#eeeeee')] }),
      bare('faint', 260, 200, 100, 100, [rect('e', 270, 210, 10, 10), rect('f', 300, 210, 10, 10)], { fills: [solid('#eeeeee', 0.005)] }),
      bare('stroked', 20, 320, 100, 100, [rect('g', 30, 330, 10, 10), rect('h', 60, 330, 10, 10)], { strokes: [{ color: '#000000', opacity: 1, width: 1 }] }),
      bare('grad', 140, 320, 100, 100, [rect('i', 150, 330, 10, 10), rect('j', 180, 330, 10, 10)], { fills: [{ kind: 'gradient' }] }),
      bare('img', 260, 320, 100, 100, [rect('k', 270, 330, 10, 10), rect('l', 300, 330, 10, 10)], { fills: [{ kind: 'image' }] }),
      wrap,
      loose,
      text('tx', 20, 500, 100, 20),
    ]
    const c = ctxOf(scr(kids))
    const is = (id) => framed(c, c.index.byId.get(id))
    expect(is('S')).toBe(true)
    expect(is('bare')).toBe(false)
    expect(is('fill')).toBe(true)
    expect(is('faint')).toBe(false)
    expect(is('stroked')).toBe(true)
    expect(is('grad')).toBe(true)
    expect(is('img')).toBe(true)
    expect(is('gw')).toBe(true)
    expect(is('gl')).toBe(false)
    expect(is('tx')).toBe(false)
    expect(is('page')).toBe(false)
  })

  it('SRS-17 FR-2.1 partBox: content box and free edges of a text', () => {
    const t = (id, extra) => text(id, 16, 10, 100, 20, extra)
    const c = ctxOf(scr([
      t('l', { align: 'left' }), t('r', { align: 'right' }), t('c', { align: 'center' }), t('j', { align: 'justify' }),
      t('tb', { textBounds: { x: 30, y: 12, width: 60, height: 16 } }),
      text('fx', 16, 100, 100, 60, { growType: 'fixed' }),
    ]))
    const pb = (id) => partBox(c.index.byId.get(id))
    expect([pb('l').freeLeft, pb('l').freeRight]).toEqual([false, true])
    expect([pb('r').freeLeft, pb('r').freeRight]).toEqual([true, false])
    expect([pb('c').freeLeft, pb('c').freeRight]).toEqual([true, true])
    expect([pb('j').freeLeft, pb('j').freeRight]).toEqual([false, false])
    expect([pb('tb').x0, pb('tb').x1]).toEqual([30, 90])
    expect([pb('fx').freeLeft, pb('fx').freeRight, pb('fx').x1]).toEqual([false, false, 116])
  })

  it('SRS-17 FR-2.1 unitParts: the background is left out', () => {
    const outside = rect('o', 20, 770, 100, 20)
    const ids = (r) => r.map((p) => p.node.id)
    const a = ctxOf(scr([rect('bg', 10, 20, 380, 758), outside]))
    expect(ids(unitParts(a, a.index.unitById.get('S')).background)).toEqual(['bg'])
    const b = ctxOf(scr([rect('bg', 10, 20, 380, 750), outside]))
    expect(ids(unitParts(b, b.index.unitById.get('S')).content)).toEqual(['bg', 'o'])
    const h = ctxOf(scr([rect('x', 30, 40, 50, 50), rect('y', 100, 40, 50, 50), rect('h', 10, 20, 300, 300)]))
    expect(ids(unitParts(h, h.index.unitById.get('S')).background)).toEqual(['h'])
    const t = ctxOf(scr([text('big', 0, 0, 400, 800, { growType: 'fixed' }), rect('z', 30, 40, 50, 50)]))
    expect(ids(unitParts(t, t.index.unitById.get('S')).background)).toEqual([])
  })
})

describe('SRS-17 FR-2.1 margins', () => {
  const margins = (kids) => {
    const c = ctxOf(scr(kids))
    return sideMargins(c, c.index.unitById.get('S')).map((m) => [m.part.node.id, m.side, m.value, m.wide])
  }
  it('SRS-17 FR-2.1 sideMargins: anchoring, full bleed, the 25% limit, parts behind another part', () => {
    const r = (id, x, y, w = 100) => rect(id, x, y, w, 40)
    expect(margins([r('a', 100, 20)])).toEqual([['a', 'left', 100, false]])
    expect(margins([r('a', 100.25, 20)])).toEqual([])
    expect(margins([r('a', 0.04, 20)])).toEqual([])
    expect(margins([r('a', 0.25, 20)])).toEqual([['a', 'left', 0.25, false]])
    expect(margins([r('a', 16, 20, 368)])).toEqual([['a', 'left', 16, true], ['a', 'right', 16, true]])
    expect(margins([r('a', 16, 20, 48), r('b', 80, 20)])).toEqual([['a', 'left', 16, false]])
    expect(margins([r('a', 16, 20, 48), r('b', 80, 80)])).toEqual([['a', 'left', 16, false], ['b', 'left', 80, false]])
  })
  it('SRS-17 FR-2.4 marginGroups: value, target and tie-break', () => {
    const r = (id, x, y) => rect(id, x, y, 100, 40)
    const g1 = ctxOf(scr([r('a', 16, 20), r('b', 16, 80), r('c', 16, 140), r('d', 32, 200)]))
    const m1 = marginGroups(g1, g1.index.unitById.get('S'))
    expect(m1.groups.map((g) => g.value)).toEqual([16, 32])
    expect(m1.target.value).toBe(16)
    const g2 = ctxOf(scr([r('a', 32, 20), r('b', 32, 100), r('c', 16, 200), r('d', 16, 300)]))
    expect(marginGroups(g2, g2.index.unitById.get('S')).target.value).toBe(32)
    const g3 = ctxOf(scr([r('a', 16, 20), r('b', 17, 80), r('c', 17, 140), r('d', 18, 200)]))
    const m3 = marginGroups(g3, g3.index.unitById.get('S'))
    expect(m3.groups).toHaveLength(1)
    expect(m3.target.value).toBe(17)
  })
  it('SRS-17 §4 paddings', () => {
    const c = ctxOf(searchResults())
    const p = paddings(c, c.index.unitById.get('card2'))
    expect([p.top, p.bottom, p.left]).toEqual([15, 60, 16])
    expect(paddings(c, c.index.unitById.get('pill'))).toMatchObject({ top: 9, bottom: 9, left: 10 })
  })
})

describe('SRS-17 §4 visibleBoxes', () => {
  it('SRS-17 §4 visibleBoxes: unframed wrappers are looked through, down to 3 levels', () => {
    const chip = board('chip', 20, 20, 80, 30, [text('ct', 30, 25, 40, 20)], { name: 'Tag' })
    const wrapped = group('gw', [chip, rect('z', 200, 20, 1, 1, { fills: [], opaque: false })])
    let nest = rect('deep', 20, 300, 50, 50)
    for (let i = 4; i >= 1; i -= 1) nest = group(`n${i}`, [nest, rect(`pad${i}`, 20, 300, 1, 1, { fills: [], opaque: false })])
    const c = ctxOf(scr([text('tt', 20, 100, 50, 20), wrapped, nest]))
    const ids = (id, levels) => visibleBoxes(c, c.index.byId.get(id), levels).map((v) => v.info.node.id)
    expect(ids('tt')).toEqual(['tt'])
    expect(ids('gw')).toEqual(['chip'])
    expect(ids('n1', 3)).toEqual([])
    expect(ids('n1', 4)).toEqual(['deep'])
  })
})

describe('SRS-17 FR-1.2 unitAbove', () => {
  it('SRS-17 FR-1.2 unitAbove: the nearest unit of a role above a shape, its own unit left out', () => {
    const ico = bare('ico', 32, 116, 24, 24, [path('g', 36, 120, 16, 16)])
    const btn = board('btn', 32, 160, 120, 40, [text('bt', 72, 170, 40, 20, { align: 'center' })], { name: 'Buy', fills: [solid('#1f6fd1')] })
    const c = ctxOf(page([board('S', 0, 0, 390, 844, [board('K', 16, 100, 300, 200, [ico, btn], { name: 'Card', fills: [solid('#f2f2f2')] })], { name: 'Home' })]))
    const at = (id, role) => unitAbove(c.index.byId.get(id), role)?.id ?? null
    expect(at('g', 'icon')).toBe('ico')
    expect(at('ico', 'icon')).toBeNull()
    expect(at('ico', 'card')).toBe('K')
    expect(at('bt', 'control')).toBe('btn')
    expect(at('btn', 'control')).toBeNull()
    expect(at('btn', 'screen')).toBe('S')
    expect(at('S', 'screen')).toBeNull()
  })
})

describe('SRS-17 §4 visibleBoxes of an icon', () => {
  it('SRS-17 §4 SRS-17 FR-1.2 visibleBoxes: an icon is one box, framed only by its own fill or stroke', () => {
    const ico = (extra) => bare('ico', 16, 100, 24, 24, [path('g1', 20, 104, 16, 16), path('g2', 22, 106, 8, 8)], extra)
    const one = (tree, id) => {
      const c = ctxOf(tree)
      return visibleBoxes(c, c.index.byId.get(id), 3).map((v) => [v.info.node.id, v.framed])
    }
    expect(one(scr([ico({})]), 'ico')).toEqual([['ico', false]])
    expect(one(scr([group('gw', [ico({}), rect('z', 200, 20, 1, 1, { fills: [], opaque: false })])]), 'gw')).toEqual([['ico', false]])
    expect(one(scr([ico({ fills: [solid('#eeeeee')] })]), 'ico')).toEqual([['ico', true]])
  })
})

describe('SRS-17 FR-1.1 registration', () => {
  it('SRS-17 FR-1.1: the Q rules are registered after B-11 and before B-10T', () => {
    const q = RULE_IDS.filter((id) => id.startsWith('Q-'))
    expect(q).toEqual(['Q-1', 'Q-2', 'Q-3', 'Q-4', 'Q-5', 'Q-6', 'Q-7', 'Q-8', 'Q-9', 'Q-10', 'Q-11', 'Q-12'])
    for (const id of q) {
      expect(RULE_IDS.indexOf(id)).toBeGreaterThan(RULE_IDS.indexOf('B-11'))
      expect(RULE_IDS.indexOf(id)).toBeLessThan(RULE_IDS.indexOf('B-10T'))
      expect(DEFAULT_RULE_IDS).toContain(id)
    }
  })
  it('SRS-28 AC-8 FR-1.1: Q-11 and Q-12 are warnings after Q-10, on by default, and ask for strokes and shadows', () => {
    const at = (id) => RULE_IDS.indexOf(id)
    expect([at('Q-11'), at('Q-12'), at('B-10T')]).toEqual([at('Q-10') + 1, at('Q-10') + 2, at('Q-10') + 7])
    for (const id of ['Q-11', 'Q-12']) {
      expect(RULES.find((r) => r.id === id).levels).toEqual(['warning'])
      expect(DEFAULT_RULE_IDS).toContain(id)
      expect(neededFields([id])).toEqual(expect.arrayContaining(['shadows', 'strokes']))
    }
    expect(neededFields(['Q-2'])).not.toContain('shadows')
  })
  it('SRS-17 FR-1.1: Q rules have the SRS-15 rule shape', () => {
    for (const r of RULES.filter((x) => x.id.startsWith('Q-'))) {
      expect(typeof r.id).toBe('string')
      expect(typeof r.name).toBe('string')
      expect(Array.isArray(r.levels)).toBe(true)
      expect(Array.isArray(r.need)).toBe(true)
      expect(typeof r.run).toBe('function')
    }
  })
  it('SRS-17 FR-12.4: a Q finding on a text is stale while the layout is pending', () => {
    const k = board('K', 100, 100, 200, 120, [rect('a', 116, 116, 40, 40), text('tt', 103, 170, 60, 20)], { name: 'Card' })
    const tree = scr([k])
    const f = lintDesign(tree, { rules: ['Q-2'], layoutStale: true }).findings
    expect(f).toHaveLength(1)
    expect(f[0].shapes.map((s) => s.id)).toEqual(['tt'])
    expect(f[0].stale).toBe(true)
    expect(lintDesign(tree, { rules: ['Q-2'] }).findings[0].stale).toBeUndefined()
  })
  it('SRS-17 FR-1.1: Q findings have the SRS-15 finding format', () => {
    const r = qLint(searchResults())
    expect(new Set(r.findings.map((f) => f.rule))).toEqual(new Set(['Q-1', 'Q-2', 'Q-3', 'Q-4', 'Q-5', 'Q-6', 'Q-7', 'Q-9']))
    for (const f of r.findings) expect(f.unitLevel).toBe(false)
    const allowed = new Set(['rule', 'level', 'shapes', 'container', 'owner', 'measured', 'limit', 'excess', 'fix', 'message', 'key', 'stale', 'unitLevel', 'copies'])
    expect(JSON.parse(JSON.stringify(r))).toEqual(r)
    for (const f of r.findings) {
      for (const k of Object.keys(f)) expect(allowed.has(k), k).toBe(true)
      for (const k of ['rule', 'level', 'shapes', 'owner', 'measured', 'limit', 'excess', 'fix', 'message', 'key']) expect(f).toHaveProperty(k)
      expect(f.fix.text).toBeTruthy()
      const json = JSON.stringify(f)
      for (const n of f.message.replace(/"[^"]*"/g, '').match(/\d+(\.\d+)?/g) ?? []) expect(json, `${f.rule}: ${n}`).toContain(n)
    }
    expect(Object.keys(r.skipped).sort()).toEqual(['contrastCap', 'contrastUnknown', 'depth', 'hidden', 'invalid', 'mixed', 'reuseNotChecked', 'rotated', 'textUnknown', 'tiny', 'tooManyChildren', 'transparent'].sort())
  })
  it('SRS-17 FR-12.4: a Q-5 finding on a text is stale while the layout is pending', () => {
    const tree = scr([text('t1', 16, 100, 100, 20), rect('b', 16, 124, 100, 40)])
    const f = lintDesign(tree, { rules: ['Q-5'], layoutStale: true }).findings
    expect(f).toHaveLength(1)
    expect(f[0].stale).toBe(true)
  })
  it('SRS-17 FR-1.3 SRS-17 FR-12.3: the fields the new rules ask for', () => {
    expect(neededFields(['Q-6'])).toContain('textBounds')
    expect(neededFields(['Q-10'])).toContain('radius')
    const known = ['text', 'textBounds', 'layout', 'strokes', 'radius', 'component', 'componentIds', 'shadows']
    for (const r of RULES.filter((x) => x.id.startsWith('Q-'))) for (const f of r.need) expect(known, `${r.id}: ${f}`).toContain(f)
  })
  it('SRS-17 FR-12.1: the rule table and the registry agree', () => {
    for (const r of BEAUTY_RULES) {
      expect(['beauty', 'quality', 'reuse', 'health']).toContain(r.group)
      expect(r.id.startsWith({ quality: 'Q-', reuse: 'R-', beauty: 'B-', health: 'H-' }[r.group]), r.id).toBe(true)
    }
    const tableQ = BEAUTY_RULES.filter((r) => r.group === 'quality')
    expect(tableQ.map((r) => r.id)).toEqual(RULE_IDS.filter((id) => id.startsWith('Q-')))
    expect(Q_RULES).toEqual(tableQ.map((r) => r.id))
    for (const r of tableQ) {
      expect(r.show).toBe(true)
      expect(r.suggest).toBe(true)
      const rule = RULES.find((x) => x.id === r.id)
      expect(r.name).toBe(rule.name)
      expect(r.levels).toEqual(rule.levels)
    }
  })
})
