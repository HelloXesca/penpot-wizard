import { describe, it, expect } from 'vitest'
import { lintDesign } from '../beautyLint'
import { crowded } from '../beautyRules/quality'
import { board, group, page, path, rect, solid, text } from './beautyFixtures'
import { bare } from './beautyP4Fixtures'
import { applyQFix, mirrorTree, shiftTree } from './srs17Fixtures'

const q5 = (tree) => lintDesign(tree, { rules: ['Q-5'] })
const scr = (children, extra) => page([board('S', 0, 0, 400, 800, children, { name: 'Home', ...extra })])
const R = (id, x, y, w = 100, h = 40) => rect(id, x, y, w, h)
const pair = (g, axis = 'y') => scr([R('a', 16, 100), axis === 'y' ? R('b', 16, 140 + g) : R('b', 116 + g, 100), R('c', 16, 400)])
const chip = (x, y) => board('chip', x, y, 72, 32, [text('chip-t', x + 20, y + 6, 32, 20, { align: 'center' })], { name: 'Sort chip', fills: [solid('#eef1f5')] })
const header = (dy = 0) => scr([
  group('hd', [chip(16, 100), text('count', 250, 106, 130, 20, { align: 'right' })], { name: 'Header' }),
  board('card', 16, 136 + dy, 368, 120, [R('k1', 32, 152 + dy), R('k2', 32, 200 + dy)], { name: 'Card 1', fills: [solid('#f7f8fa')] }),
])
const btn = (g) => scr([board('btn', 100, 100, 120, 40, [rect('ic', 108, 112, 16, 16), text('bt', 124 + g, 110, 60, 20)], { name: 'Button', fills: [solid('#1f6fd1')] })])

describe('SRS-17 AC-3 Q-5 crowded neighbours', () => {
  it('SRS-17 AC-3 SRS-17 FR-6.2: two boxes 4 px apart are a warning, with the message and the fix', () => {
    const r = q5(pair(4))
    expect(r.findings).toHaveLength(1)
    const f = r.findings[0]
    expect(f.level).toBe('warning')
    expect(f.shapes.map((s) => s.id)).toEqual(['a', 'b'])
    expect(f.container.id).toBe('S')
    expect(f.owner.id).toBe('S')
    expect(f.message).toBe('"a" is 4 px from "b"')
    expect(f.measured).toEqual({ kind: 'crowded', axis: 'y', gap: 4, lo: 8 })
    expect(f.limit).toBe(8)
    expect(f.excess).toBe(0.5)
    expect(f.fix.text).toBe('Leave at least 8 px between them (move "b" 4 px down)')
    expect(f.fix.moves).toEqual([{ shapeId: 'b', dx: 0, dy: 4 }])
    const x = q5(pair(4, 'x')).findings[0]
    expect(x.fix.text).toBe('Leave at least 8 px between them (move "b" 4 px right)')
    expect(x.fix.moves).toEqual([{ shapeId: 'b', dx: 4, dy: 0 }])
  })

  it('SRS-17 AC-3 SRS-17 FR-6.2: near cases on each side of each limit', () => {
    const n = (g) => q5(pair(g)).findings.length
    expect([7.75, 8, 0, 0.04, 0.25].map(n)).toEqual([1, 0, 0, 0, 1])
    expect(q5(scr([R('a', 16, 100), R('b', 120, 144)])).findings).toEqual([])
  })

  it('SRS-17 AC-3 SRS-17 FR-6.2: 4 px inside a control, 8 px elsewhere', () => {
    const f = q5(btn(3)).findings
    expect(f).toHaveLength(1)
    expect(f[0].message).toBe('"ic" is 3 px from "bt"')
    expect(f[0].fix.text).toBe('Leave at least 4 px between them (move "bt" 1 px right)')
    expect(f[0].limit).toBe(4)
    expect(f[0].owner.id).toBe('btn')
    expect(q5(btn(3.75)).findings).toHaveLength(1)
    expect(q5(btn(4)).findings).toEqual([])
    expect(q5(btn(6)).findings).toEqual([])
  })

  it('SRS-17 AC-3 SRS-17 FR-6.2: two texts are line spacing; a text and a framed box are crowded', () => {
    expect(q5(scr([text('t1', 16, 100, 100, 20), text('t2', 16, 124, 100, 20)])).findings).toEqual([])
    expect(q5(scr([text('t1', 16, 100, 100, 20), R('b', 16, 124)])).findings.map((f) => f.message)).toEqual(['"t1" is 4 px from "b"'])
  })

  it('SRS-17 FR-6.2: the unknown edge of a fixed text is not measured', () => {
    const t = (extra) => q5(scr([text('t1', 16, 100, 200, 20, { growType: 'fixed', ...extra }), R('b', 220, 100, 20, 20)])).findings.map((f) => f.message)
    expect(t({})).toEqual([])
    expect(t({ textBounds: { x: 16, y: 100, width: 80, height: 20 } })).toEqual([])
    expect(t({ textBounds: { x: 16, y: 100, width: 199, height: 20 } })).toEqual(['"t1" is 5 px from "b"'])
    expect(t({ align: 'right' })).toEqual(['"t1" is 4 px from "b"'])
  })

  it('SRS-17 AC-6 Q-5 compares a chip inside an unframed header group with the card below the group', () => {
    const tree = header()
    const r = q5(tree)
    expect(r.findings).toHaveLength(1)
    const f = r.findings[0]
    expect(f.shapes.map((s) => s.id)).toEqual(['chip', 'card'])
    expect(f.container.id).toBe('S')
    expect(f.message).toBe('"Sort chip" is 4 px from "Card 1"')
    expect(f.fix.text).toBe('Leave at least 8 px between them (move "Card 1" 4 px down)')
    expect(q5(applyQFix(tree, f.fix)).findings).toEqual([])
    expect(q5(header(4)).findings).toEqual([])
  })

  it('SRS-17 AC-6 SRS-17 FR-6.4: when the wrapper is the later part, the wrapper moves', () => {
    const tree = scr([
      board('card', 16, 100, 368, 120, [R('k1', 32, 116), R('k2', 32, 164)], { name: 'Card 1', fills: [solid('#f7f8fa')] }),
      group('ft', [chip(16, 224), text('count', 250, 230, 130, 20, { align: 'right' })], { name: 'Footer' }),
    ])
    const f = q5(tree).findings
    expect(f).toHaveLength(1)
    expect(f[0].message).toBe('"Card 1" is 4 px from "Sort chip"')
    expect(f[0].shapes.map((s) => s.id)).toEqual(['card', 'chip'])
    expect(f[0].fix.text).toBe('Leave at least 8 px between them (move "Footer" 4 px down)')
    expect(f[0].fix.moves).toEqual([{ shapeId: 'ft', dx: 0, dy: 4 }])
    expect(q5(applyQFix(tree, f[0].fix)).findings).toEqual([])
  })

  it('SRS-17 FR-6.3: one finding per pair of parts, for its smallest gap', () => {
    const tree = scr([group('hd', [rect('c1', 16, 100, 60, 30), rect('c2', 100, 100, 60, 33)], { name: 'Header' }), R('card', 16, 136, 300, 100)])
    const f = q5(tree).findings
    expect(f).toHaveLength(1)
    expect(f[0].message).toBe('"c2" is 3 px from "card"')
    expect(f[0].fix.moves[0]).toEqual({ shapeId: 'card', dx: 0, dy: 5 })
  })

  it('SRS-17 FR-6.1: a part between two others is their neighbour; the two are not compared', () => {
    const f = q5(scr([R('a', 16, 100), rect('dv', 16, 142, 100, 2), R('b', 16, 146)])).findings
    expect(f.map((x) => x.message).sort()).toEqual(['"a" is 2 px from "dv"', '"dv" is 2 px from "b"'])
  })

  it('SRS-17 FR-6.4 SRS-17 FR-1.4: in a flex parent the fix names the gap, once', () => {
    const list = (extra) => scr([board('L', 16, 100, 200, 300, [R('a', 16, 100), R('b', 16, 144), { ...R('c', 16, 188), ...extra }], { name: 'List', layout: 'flex', dir: 'column', rowGap: 4 })])
    const f = q5(list()).findings
    expect(f).toHaveLength(1)
    expect(f[0].shapes.map((s) => s.id)).toEqual(['a', 'b'])
    expect(f[0].owner.id).toBe('L')
    expect(f[0].measured.pairs).toBe(2)
    expect(f[0].fix).toEqual({ action: 'gap', shapeId: 'L', value: 8, text: 'Set the gap of "List" to at least 8 px' })
    const abs = q5(list({ absolute: true })).findings
    expect(abs).toHaveLength(2)
    expect(abs.filter((x) => x.fix.moves)).toHaveLength(1)
  })

  it('SRS-17 FR-1.2: an icon is one box; it crowds a framed box, not a text', () => {
    const ic = (other) => scr([bare('ico', 16, 100, 24, 24, [path('g1', 20, 104, 16, 16), path('g2', 22, 106, 8, 8)], { name: 'Icon' }), other])
    expect(q5(ic(text('lb', 46, 102, 60, 20))).findings).toEqual([])
    const f = q5(ic(R('rr', 46, 100))).findings
    expect(f.map((x) => x.message)).toEqual(['"Icon" is 6 px from "rr"'])
    expect(f[0].shapes.map((s) => s.id)).toEqual(['ico', 'rr'])
  })

  it('SRS-17 FR-6.3: the fixes of a chain of crowded pairs add up when applied one after the other', () => {
    const tree = scr([R('a', 16, 100), R('b', 16, 144), R('c', 16, 188)])
    const f = q5(tree).findings
    expect(f.map((x) => x.fix.moves[0].dy)).toEqual([4, 8])
    let t = tree
    for (const x of f) t = applyQFix(t, x.fix)
    expect(q5(t).findings).toEqual([])
  })

  it('SRS-17 FR-6.1: screens on the page are not compared', () => {
    const tree = page([board('S1', 0, 0, 400, 800, [R('a', 16, 16), R('b', 16, 100)]), board('S2', 404, 0, 400, 800, [R('c', 420, 16), R('d', 420, 100)])])
    expect(q5(tree).findings).toEqual([])
  })

  it('SRS-17 NFR-2: a parent with more than 200 children is not judged', () => {
    const many = (k) => scr(Array.from({ length: k }, (_, i) => rect(`m${i}`, 16, 10 + i * 3.5, 100, 3)))
    expect(q5(many(200)).findings).toHaveLength(199)
    expect(q5(many(201)).findings).toEqual([])
  })

  it('SRS-17 AC-3 SRS-17 NFR-4: translation keeps the keys; mirroring swaps the two', () => {
    const tree = pair(4, 'x')
    const a = q5(tree).findings[0]
    const b = q5(shiftTree(tree, 137.25, -48.5)).findings[0]
    expect([b.key, b.message]).toEqual([a.key, a.message])
    const m = q5(mirrorTree(tree)).findings[0]
    expect(m.message).toBe('"b" is 4 px from "a"')
    expect(m.fix.moves).toEqual([{ shapeId: 'a', dx: 4, dy: 0 }])
    expect(m.measured).toEqual(a.measured)
    const v = q5(pair(4)).findings[0]
    const vm = q5(mirrorTree(pair(4))).findings[0]
    expect([vm.message, vm.fix.moves]).toEqual([v.message, v.fix.moves])
  })

  it('SRS-17 NFR-3: the same tree twice, its JSON copy, and the children reversed give the same messages', () => {
    for (const tree of [pair(4), header()]) {
      const base = q5(tree)
      expect(q5(JSON.parse(JSON.stringify(tree)))).toEqual(base)
      const s = tree.children[0]
      const rev = q5({ ...tree, children: [{ ...s, children: [...s.children].reverse() }] })
      expect(rev.findings.map((f) => f.message).sort()).toEqual(base.findings.map((f) => f.message).sort())
    }
  })

  it('SRS-17 FR-6.2 uses Edge.crowded', () => {
    expect(crowded(0.05, 8, 4)).toBe(true)
    expect(crowded(0.05, 8, 8)).toBe(false)
    expect(crowded(0.05, 8, 0)).toBe(false)
    expect(crowded(0.05, 4, 3)).toBe(true)
  })
})
