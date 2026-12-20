import { describe, it, expect } from 'vitest'
import { lintDesign } from '../beautyLint'
import { level } from '../beautyRules/q9Targets'
import { board, button, mapTree, page, path, rect, solid, text } from './beautyFixtures'
import { bare, copyOf } from './beautyP4Fixtures'
import { applyQFix, shiftTree } from './srs17Fixtures'

const q9 = (tree) => lintDesign(tree, { rules: ['Q-9'] })
const mob = (children, w = 390) => page([board('S', 0, 0, w, 844, children, { name: 'Home' })])
const btn = (h, w = 120) => board('b', 16, 100, w, h, [text('bt', 16 + (w - 40) / 2, 100 + (h - 20) / 2, 40, 20, { align: 'center', characters: 'Buy' })], { name: 'Buy', fills: [solid('#1f6fd1')] })
const one = (tree) => q9(tree).findings

describe('SRS-17 AC-3 Q-9 small targets and text', () => {
  it('SRS-17 FR-10.2 level follows the Lean witnesses', () => {
    expect(level(24, 44, 32)).toBe('hint')
    expect(level(24, 44, 20)).toBe('warning')
    expect(level(24, 44, 44)).toBeNull()
    expect(level(10, 12, 11)).toBe('hint')
    expect(level(10, 12, 9)).toBe('warning')
  })

  it('SRS-17 AC-3 SRS-17 FR-10.2: a 32 px control on a mobile screen is a hint, with the message and the fix', () => {
    const r = one(mob([btn(32)]))
    expect(r).toHaveLength(1)
    const f = r[0]
    expect(f.level).toBe('hint')
    expect(f.shapes.map((s) => s.id)).toEqual(['b'])
    expect(f.owner.id).toBe('b')
    expect(f.unitLevel).toBe(false)
    expect(f.message).toBe('"Buy" is 32 px high; tap targets need at least 44 px')
    expect(f.measured).toEqual({ kind: 'target', width: 120, height: 32, size: 32, need: 44, least: 24 })
    expect(f.limit).toBe(44)
    expect(f.fix).toEqual({ action: 'resize', shapeId: 'b', height: 44, text: 'Make it 44 px high' })
  })

  it('SRS-17 AC-3 SRS-17 FR-10.2: below 24 px is a warning', () => {
    const f = one(mob([btn(20)]))[0]
    expect(f.level).toBe('warning')
    expect(f.message).toBe('"Buy" is 20 px high; tap targets need at least 44 px (24 px at the very least)')
  })

  it('SRS-17 AC-3 SRS-17 FR-10.2: near cases on each side of each limit', () => {
    expect(one(mob([btn(23.75)]))[0].level).toBe('warning')
    expect(one(mob([btn(24)]))[0].level).toBe('hint')
    const f = one(mob([btn(43.75)]))[0]
    expect(f.level).toBe('hint')
    expect(f.message).toBe('"Buy" is 43.8 px high; tap targets need at least 44 px')
    expect(one(mob([btn(44)]))).toEqual([])
    expect(one(mob([btn(48)]))).toEqual([])
    expect(one(mob([btn(32)], 480))).toHaveLength(1)
    expect(one(mob([btn(32)], 481))).toEqual([])
  })

  it('SRS-17 AC-3 SRS-17 FR-10.4: the size is the smaller side; the fix names each side below 44 px', () => {
    const ib = one(mob([rect('ib', 16, 100, 40, 48, { name: 'Icon button' })]))[0]
    expect(ib.message).toBe('"Icon button" is 40 px wide; tap targets need at least 44 px')
    expect(ib.fix.width).toBe(44)
    expect(ib.fix.height).toBeUndefined()
    expect(ib.fix.text).toBe('Make it 44 px wide')
    const cb = one(mob([rect('cb', 16, 100, 20, 20, { name: 'close btn' })]))[0]
    expect(cb.level).toBe('warning')
    expect(cb.message).toBe('"close btn" is 20 px wide and 20 px high; tap targets need at least 44 px (24 px at the very least)')
    expect(cb.fix.text).toBe('Make it 44 px wide and 44 px high')
    expect([cb.fix.width, cb.fix.height]).toEqual([44, 44])
  })

  it('SRS-17 AC-3 SRS-17 FR-10.4: applying the fix leaves no Q-9 finding', () => {
    for (const tree of [mob([btn(32)]), mob([rect('cb', 16, 100, 20, 20, { name: 'close btn' })])]) {
      expect(one(applyQFix(tree, one(tree)[0].fix))).toEqual([])
    }
    const small = page([board('S', 0, 0, 1440, 900, [text('tiny', 16, 100, 80, 14, { fontSize: 9, characters: 'Terms' })], { name: 'Desk' })])
    const f = one(small)[0]
    expect(one(mapTree(small, (n) => (n.id === f.fix.shapeId ? { ...n, fontSize: f.fix.value } : n)))).toEqual([])
  })

  it('SRS-17 FR-10.1: framed shapes named like a control are targets; texts, unframed boxes and tables are not', () => {
    expect(one(mob([rect('tb', 16, 100, 80, 32, { name: 'Tab 1' })]))).toHaveLength(1)
    expect(one(mob([rect('tg', 16, 100, 51, 31, { name: 'TOGGLE' })]))).toHaveLength(1)
    expect(one(mob([rect('tr', 16, 100, 80, 32, { name: 'Table row' })]))).toEqual([])
    expect(one(mob([text('lk', 16, 100, 80, 20, { name: 'Forgot link' })]))).toEqual([])
    const chip = (extra) => mob([bare('ch', 16, 100, 120, 32, [text('c1', 24, 106, 40, 20), text('c2', 70, 106, 40, 20)], { name: 'Chip', ...extra })])
    expect(one(chip({}))).toEqual([])
    const f = one(chip({ fills: [solid('#eef1f5')] }))
    expect(f).toHaveLength(1)
    expect(f[0].shapes.map((s) => s.id)).toEqual(['ch'])
  })

  it('SRS-17 FR-10.1: a named shape inside a control is not a second target; tabs inside a tab bar are', () => {
    const b = bare('b', 16, 100, 120, 32, [rect('bg', 16, 100, 120, 32, { name: 'button-bg' }), text('bt', 56, 106, 40, 20)], { name: 'Buy' })
    const r = one(mob([b]))
    expect(r).toHaveLength(1)
    expect(r[0].shapes.map((s) => s.id)).toEqual(['b'])
    const tab = (id, x) => board(id, x, 794, 120, 40, [text(`${id}t`, x + 40, 804, 40, 20, { align: 'center' })], { name: id === 't1' ? 'Tab 1' : 'Tab 2', fills: [solid('#eef1f5')] })
    const bar = board('bar', 0, 788, 390, 56, [tab('t1', 8), tab('t2', 140)], { name: 'Tab bar', fills: [solid('#ffffff')] })
    expect(one(mob([bar])).map((f) => f.shapes[0].id).sort()).toEqual(['t1', 't2'])
  })

  it('SRS-17 FR-10.1 SRS-17 FR-1.2: a control outside a screen is not judged; an icon tile named like a button is', () => {
    expect(one(page([button('btn')]))).toEqual([])
    const tile = (extra) => mob([board('ic', 16, 100, 20, 20, [path('g', 20, 104, 12, 12)], { name: 'Close button', fills: [solid('#eeeeee')], ...extra })])
    const f = one(tile({}))
    expect(f).toHaveLength(1)
    expect(f[0].level).toBe('warning')
    expect(f[0].shapes.map((s) => s.id)).toEqual(['ic'])
    expect(one(tile({ fills: [], opaque: false }))).toEqual([])
  })

  it('SRS-17 AC-3 SRS-17 FR-10.3: small text is a warning below 10 px and a hint below 12 px, on any screen', () => {
    const t = (s, extra) => page([board('S', 0, 0, 1440, 900, [text('tiny', 16, 100, 80, 14, { fontSize: s, characters: 'Terms', ...extra })], { name: 'Desk' })])
    const f = one(t(9))[0]
    expect(f.level).toBe('warning')
    expect(f.message).toBe('"Terms" is 9 px; use at least 12 px')
    expect(f.measured).toEqual({ kind: 'text', fontSize: 9, need: 12, least: 10 })
    expect(f.fix).toEqual({ action: 'font-size', shapeId: 'tiny', value: 12, text: 'Use font size 12 px' })
    const w = one(t(9.99))[0]
    expect([w.level, w.message]).toEqual(['warning', '"Terms" is 9.99 px; use at least 12 px'])
    expect(one(t(10))[0].level).toBe('hint')
    expect(one(t(11.99))[0].level).toBe('hint')
    expect(one(t(12))).toEqual([])
    expect(one(t(14))).toEqual([])
    expect(one(t(null, { mixedUnknown: true }))).toEqual([])
  })

  it('SRS-17 AC-3 SRS-17 NFR-4 SRS-17 NFR-3: translation changes nothing; the same tree twice gives equal findings', () => {
    const tree = mob([btn(32)])
    const a = one(tree)[0]
    const s = one(shiftTree(tree, 137.25, -48.5))[0]
    expect([s.key, s.message]).toEqual([a.key, a.message])
    expect(q9(tree)).toEqual(q9(tree))
    expect(q9(JSON.parse(JSON.stringify(tree)))).toEqual(q9(tree))
  })

  it('SRS-17 FR-1.1: copies of one component are one finding', () => {
    const a = copyOf(btn(32), '-1', { componentId: 'btn' })
    const b = { ...copyOf(btn(32), '-2', { componentId: 'btn' }) }
    const lower = mapTree(b, (n) => ({ ...n, y: n.y + 100 }))
    const r = one(mob([a, lower]))
    expect(r).toHaveLength(1)
    expect(r[0].copies).toBe(2)
    expect(r[0].message.endsWith('(in 2 instances of "Buy")')).toBe(true)
  })
})
