import { describe, it, expect } from 'vitest'
import { lintDesign } from '../beautyLint'
import { collide, overflows, ov } from '../beautyRules/q6TextFit'
import { linesBox } from '../beautyRules/containers'
import { board, group, page, rect, solid, text } from './beautyFixtures'
import { bare } from './beautyP4Fixtures'
import { applyQFix, mirrorTree, shiftTree } from './srs17Fixtures'

const q6 = (tree, opts) => lintDesign(tree, { rules: ['Q-6'], ...opts })
const scr = (children, extra) => page([board('S', 0, 0, 400, 800, children, { name: 'Home', ...extra })])
// no line height: the bounds are the lines (the cases below are about frames and sides, not about letters)
const tb = (x, y, width, height) => ({ textBounds: { x, y, width, height }, lineHeight: null })
const pill = (textExtra, pillExtra) => scr([board('pill', 100, 100, 120, 32, [text('lb', 108, 108, 104, 16, textExtra)], { name: 'Pill', fills: [solid('#e8f0fe')], ...pillExtra })])
const two = (x2, y2, e1, e2) => scr([text('t1', 16, 100, 100, 20, e1), text('t2', x2, y2, 100, 20, e2)])
const fixed = (tree) => q6(applyQFix(tree, q6(tree).findings[0].fix)).findings
const msgs = (tree) => q6(tree).findings.map((f) => f.message)

describe('SRS-17 AC-3 Q-6 text that does not fit', () => {
  it('SRS-17 FR-7.1 SRS-17 FR-7.2 ov, collide and overflows follow the Lean witnesses', () => {
    expect(collide(0.05, { x0: 274, y0: 354, x1: 330, y1: 370 }, { x0: 280, y0: 354, x1: 346, y1: 370 })).toBe(true)
    expect(collide(0.05, { x0: 280, y0: 354, x1: 346, y1: 370 }, { x0: 274, y0: 354, x1: 330, y1: 370 })).toBe(true)
    expect(collide(0.05, { x0: 0, y0: 0, x1: 10, y1: 10 }, { x0: 10, y0: 0, x1: 20, y1: 10 })).toBe(false)
    expect(overflows(0.05, { x0: 0, y0: 0, x1: 120, y1: 32 }, { x0: 8, y0: 8, x1: 121, y1: 24 })).toBe(true)
    expect(overflows(0.05, { x0: 0, y0: 0, x1: 120, y1: 32 }, { x0: 8, y0: 8, x1: 112, y1: 24 })).toBe(false)
    expect(ov(0, 10, 4, 20)).toBe(6)
    expect(ov(0, 10, 12, 20)).toBe(-2)
  })

  it('SRS-17 AC-3 SRS-17 FR-7.1: a label 1 px out of its pill is a warning, with the message and the fix', () => {
    const r = q6(pill(tb(108, 108, 113, 16)))
    expect(r.findings).toHaveLength(1)
    const f = r.findings[0]
    expect(f.level).toBe('warning')
    expect(f.shapes.map((s) => s.id)).toEqual(['lb'])
    expect(f.container.id).toBe('pill')
    expect(f.owner.id).toBe('pill')
    expect(f.message).toBe('"lb" is 1 px wider than "Pill"')
    expect(f.measured).toEqual({ kind: 'overflow', of: 'frame', wider: 1, taller: 0, padding: 8, growWidth: 9, growHeight: 0 })
    expect(f.fix.text).toBe('Make "Pill" 9 px wider, or shorten the text')
    expect(f.fix.width).toBe(129)
    expect(f.fix.moves).toEqual([{ shapeId: 'pill', dx: 0, dy: 0, width: 129 }])
  })

  it('SRS-17 AC-3 SRS-17 FR-7.1: near cases on each side of the limit', () => {
    for (const w of [104, 112, 112.04]) expect(q6(pill(tb(108, 108, w, 16))).findings).toEqual([])
    expect(msgs(pill(tb(108, 108, 112.25, 16)))).toEqual(['"lb" is 0.3 px wider than "Pill"'])
    expect(msgs(pill(tb(108, 99.75, 100, 16)))).toEqual(['"lb" is 0.3 px taller than "Pill"'])
  })

  it('SRS-17 AC-3 SRS-17 FR-7.4: taller, out on the left, out on both sides, both axes', () => {
    const t = q6(pill(tb(108, 108, 100, 26))).findings[0]
    expect(t.message).toBe('"lb" is 2 px taller than "Pill"')
    expect(t.fix.text).toBe('Make "Pill" 10 px taller, or shorten the text')
    expect(t.fix.height).toBe(42)
    const l = q6(pill({ align: 'right', ...tb(97, 108, 115, 16) })).findings[0]
    expect(l.message).toBe('"lb" is 3 px wider than "Pill"')
    expect(l.fix.text).toBe('Make "Pill" 11 px wider, or shorten the text')
    expect(l.fix.moves).toEqual([{ shapeId: 'pill', dx: 0, dy: 0, width: 131 }, { shapeId: 'lb', dx: 11, dy: 0 }])
    const b = q6(pill({ align: 'center', ...tb(95, 108, 130, 16) })).findings[0]
    expect(b.message).toBe('"lb" is 10 px wider than "Pill"')
    expect(b.measured.padding).toBe(0)
    expect(b.fix.text).toBe('Make "Pill" 10 px wider, or shorten the text')
    expect(b.fix.moves).toEqual([{ shapeId: 'pill', dx: 0, dy: 0, width: 130 }, { shapeId: 'lb', dx: 5, dy: 0 }])
    const both = q6(pill(tb(108, 108, 115, 30))).findings[0]
    expect(both.message).toBe('"lb" is 3 px wider and 6 px taller than "Pill"')
    expect(both.fix.text).toBe('Make "Pill" 11 px wider and 14 px taller, or shorten the text')
    expect([both.fix.width, both.fix.height]).toEqual([131, 46])
  })

  it('SRS-17 FR-7.4 SRS-17 FR-1.4: in a flex pill the padding is the layout\'s, and a managed text is not moved', () => {
    const tree = pill({ align: 'center', ...tb(95, 108, 130, 16) }, { layout: 'flex', dir: 'row', justifyContent: 'center', paddingLeft: 12, paddingRight: 12 })
    const f = q6(tree).findings[0]
    expect(f.measured).toMatchObject({ wider: 10, padding: 12, growWidth: 34 })
    expect(f.fix.text).toBe('Make "Pill" 34 px wider, or shorten the text')
    expect(f.fix.moves).toEqual([{ shapeId: 'pill', dx: 0, dy: 0, width: 154 }])
  })

  it('SRS-17 AC-3 SRS-17 FR-7.4: applying the fix leaves no Q-6 finding', () => {
    const own = (extra) => scr([text('t', 16, 100, 200, 20, extra)])
    const trees = [
      pill(tb(108, 108, 113, 16)),
      pill(tb(108, 108, 100, 26)),
      pill({ align: 'right', ...tb(97, 108, 115, 16) }),
      pill({ align: 'center', ...tb(95, 108, 130, 16) }),
      pill(tb(108, 108, 115, 30)),
      pill(tb(108, 99.75, 100, 16)),
      own({ growType: 'fixed', ...tb(16, 100, 180, 44) }),
      own({ growType: 'auto-height', ...tb(16, 100, 224, 18) }),
      two(60, 110),
      two(20, 110),
    ]
    for (const tree of trees) {
      expect(q6(tree).findings.length).toBeGreaterThan(0)
      expect(fixed(tree)).toEqual([])
    }
  })

  it('SRS-17 AC-3 SRS-17 FR-7.1: a fixed text whose lines do not fit its own box', () => {
    const own = (extra) => scr([text('t', 16, 100, 200, 20, extra)])
    const r = q6(own({ growType: 'fixed', ...tb(16, 100, 180, 44) }))
    expect(r.findings).toHaveLength(1)
    const f = r.findings[0]
    expect(f.message).toBe('"t" is 24 px taller than its box')
    expect(f.owner.id).toBe('S')
    expect(f.container).toBeUndefined()
    expect(f.measured).toEqual({ kind: 'overflow', of: 'box', wider: 0, taller: 24 })
    expect(f.fix).toEqual({ action: 'resize', shapeId: 't', height: 44, text: 'Make its box 24 px taller, or shorten the text' })
    expect(q6(own({ growType: 'fixed', ...tb(16, 100, 180, 20.04) })).findings).toEqual([])
    expect(msgs(own({ growType: 'fixed', ...tb(16, 100, 180, 20.25) }))).toEqual(['"t" is 0.3 px taller than its box'])
    const w = q6(own({ growType: 'auto-height', ...tb(16, 100, 224, 18) })).findings[0]
    expect(w.message).toBe('"t" is 24 px wider than its box')
    expect(w.fix.width).toBe(224)
    expect(q6(own({ growType: 'auto-height', ...tb(16, 100, 180, 44) })).findings).toEqual([])
    expect(q6(own({ ...tb(15, 99, 203, 23) })).findings).toEqual([])
  })

  it('SRS-17 FR-7.1 SRS-17 FR-7.3: which texts and frames are checked', () => {
    expect(q6(pill({ growType: 'fixed', x: 108, width: 130 })).findings).toEqual([])
    expect(q6(pill({ x: 108, width: 130 })).findings).toEqual([])
    const card = scr([bare('K', 100, 100, 100, 60, [text('t', 108, 108, 60, 16, tb(108, 108, 130, 16)), rect('r', 108, 130, 20, 20)], { name: 'Card' })])
    expect(q6(card).findings).toEqual([])
    const f = q6(scr([text('t', 300, 100, 120, 20, tb(300, 100, 120, 18))])).findings[0]
    expect(f.message).toBe('"t" is 20 px wider than "Home"')
    expect(f.measured.padding).toBe(0)
    expect(f.fix.text).toBe('Make "Home" 20 px wider, or shorten the text')
  })

  it('SRS-17 FR-7.1: a measured text wholly outside its frame is not overflow (N-53)', () => {
    const lost = scr([board('pill', 20, 20, 120, 32, [text('lab', 300, 300, 60, 20, tb(300, 300, 60, 20))], { name: 'Pill', fills: [solid('#e8f0fe')] })])
    expect(q6(lost).findings).toEqual([])
    expect(q6(pill(tb(108, 108, 113, 16))).findings).toHaveLength(1)
  })

  it('SRS-17 AC-3 SRS-17 FR-7.2: two texts drawn over each other are a warning, with the message and the fix', () => {
    const r = q6(two(60, 110))
    expect(r.findings).toHaveLength(1)
    const f = r.findings[0]
    expect(f.shapes.map((s) => s.id)).toEqual(['t1', 't2'])
    expect(f.owner.id).toBe('S')
    expect(f.container).toBeUndefined()
    expect(f.message).toBe('"t1" and "t2" are drawn over each other')
    expect(f.measured).toEqual({ kind: 'collision', overlapX: 56, overlapY: 10 })
    expect(f.excess).toBe(0.28)
    expect(f.fix).toEqual({ action: 'separate', shapeId: 't2', dx: 60, dy: 0, moves: [{ shapeId: 't2', dx: 60, dy: 0 }], text: 'Move "t2" below or beside "t1", or merge them into one text' })
    expect(q6(two(20, 110)).findings[0].fix.moves).toEqual([{ shapeId: 't2', dx: 0, dy: 10 }])
  })

  it('SRS-17 AC-3 SRS-17 FR-7.2: near cases on each side of the limit', () => {
    expect(q6(two(116, 100)).findings).toEqual([])
    expect(q6(two(115.96, 100)).findings).toEqual([])
    expect(q6(two(115.75, 100)).findings).toHaveLength(1)
    expect(q6(two(16, 119.96)).findings).toEqual([])
    expect(q6(two(16, 119.75)).findings).toHaveLength(1)
  })

  it('SRS-17 FR-7.2: the order of the two does not matter', () => {
    const a = q6(two(60, 110)).findings[0]
    const b = q6(scr([text('t2', 60, 110, 100, 20), text('t1', 16, 100, 100, 20)])).findings[0]
    expect([b.key, b.message, b.fix]).toEqual([a.key, a.message, a.fix])
  })

  it('SRS-17 FR-7.3: measured lines are used when known, the own box when not', () => {
    const t = (withBounds) => scr([
      text('title', 16, 100, 300, 20, { growType: 'fixed', ...(withBounds ? tb(16, 101, 120, 18) : {}) }),
      text('price', 276, 100, 40, 20, { align: 'right', ...(withBounds ? tb(280, 101, 36, 18) : {}) }),
    ])
    expect(q6(t(true)).findings).toEqual([])
    expect(msgs(t(false))).toEqual(['"title" and "price" are drawn over each other'])
  })

  it('SRS-17 FR-7.2: only texts of the same unit, or inside the same control, are compared', () => {
    const other = scr([text('t1', 16, 100, 100, 20), board('K', 16, 90, 200, 60, [text('t2', 60, 110, 100, 20), rect('r', 20, 95, 10, 10)], { name: 'Card', fills: [solid('#eeeeee')] })])
    expect(q6(other).findings).toEqual([])
    const row = (h, extra) => scr([board('btn', 16, 100, 200, h, [text('a', 30, 110, 80, 20), group('g', [rect('ic', 150, 112, 16, 16), text('b', 90, 110, 50, 20)])], { name: 'Row', ...extra })])
    const c = q6(row(40, { component: 'copy', componentRoot: true, componentId: 'c1' })).findings
    expect(c.map((f) => f.message)).toEqual(['"a" and "b" are drawn over each other'])
    expect(c[0].owner.id).toBe('btn')
    expect(q6(row(140)).findings).toEqual([])
  })

  it('SRS-17 FR-7.2 SRS-17 NFR-2: at most 300 texts per lint', () => {
    const many = (first) => {
      const filler = Array.from({ length: 300 }, (_, i) => text(`f${i}`, 16 + (i % 3) * 120, 200 + Math.floor(i / 3) * 24, 100, 20))
      const pair = [text('t1', 16, 100, 100, 20), text('t2', 60, 110, 100, 20)]
      return page([board('S', 0, 0, 400, 3000, first ? [...pair, ...filler] : [...filler, ...pair], { name: 'Home' })])
    }
    expect(q6(many(true)).findings).toHaveLength(1)
    expect(q6(many(false)).findings).toEqual([])
  })

  it('SRS-17 FR-1.4: a managed text gets no move', () => {
    const tree = scr([board('F', 16, 100, 300, 60, [text('t1', 16, 100, 100, 20), text('t2', 60, 110, 100, 20)], { name: 'Row', layout: 'flex', dir: 'row', fills: [], opaque: false })])
    const f = q6(tree).findings
    expect(f).toHaveLength(1)
    expect(f[0].fix.moves).toBeUndefined()
    expect(f[0].fix.dx).toBeUndefined()
  })

  it('SRS-17 FR-12.4: a Q-6 finding is stale while the layout is pending', () => {
    expect(q6(two(60, 110), { layoutStale: true }).findings[0].stale).toBe(true)
    expect(q6(two(60, 110)).findings[0].stale).toBeUndefined()
  })

  it('SRS-17 AC-3 SRS-17 NFR-4: translation keeps the keys; mirroring gives the mirrored findings', () => {
    const w = pill(tb(108, 108, 113, 16))
    const a = q6(w).findings[0]
    const s = q6(shiftTree(w, 137.25, -48.5)).findings[0]
    expect([s.key, s.message]).toEqual([a.key, a.message])
    const m = q6(mirrorTree(w)).findings[0]
    expect([m.message, m.level, m.measured]).toEqual([a.message, a.level, a.measured])
    expect(m.fix.moves).toContainEqual({ shapeId: 'lb', dx: 9, dy: 0 })
    expect(fixed(mirrorTree(w))).toEqual([])
    const t = two(60, 110)
    const tm = q6(mirrorTree(t)).findings[0]
    const to = q6(t).findings[0]
    expect([tm.message, tm.key, tm.measured]).toEqual([to.message, to.key, to.measured])
    expect(msgs(mirrorTree(scr([text('a', 16, 100, 100, 20), text('b', 60, 100, 100, 20)])))).toEqual(['"b" and "a" are drawn over each other'])
  })

  it('SRS-17 NFR-3: the same tree twice, and its JSON copy, give equal findings', () => {
    for (const tree of [pill(tb(108, 108, 113, 16)), two(60, 110)]) {
      expect(q6(tree)).toEqual(q6(tree))
      expect(q6(JSON.parse(JSON.stringify(tree)))).toEqual(q6(tree))
    }
  })
})

// measured in real Penpot, 1 January 2027 (SRS-40 AC-5): size, line height, box and `textBounds`
describe('SRS-17 FR-7.1 the bounds of letters are taller than a line', () => {
  const own = (size, lineHeight, box, bounds, extra = {}) => scr([text('t', 16, 100, 120, box, {
    growType: 'fixed', fontSize: size, lineHeight, textBounds: { x: 16, y: 99, width: 110, height: bounds }, ...extra,
  })])

  it('SRS-17 FR-7.1 one line that fits its line is quiet: 20 px in 24 has bounds of 26, 28 px in 34 has 36', () => {
    for (const tree of [own(20, 1.2, 24, 26), own(28, 1.2, 34, 36), own(28, 1, 28, 36), own(24, 1.5, 36, 31)]) expect(msgs(tree)).toEqual([])
  })

  it('SRS-17 FR-7.1 lines that do not fit are named: two of 28 px in 34, two of 20 px in 24, three at 1.5', () => {
    expect(msgs(own(28, 1.2, 34, 69.6))).toEqual(['"t" is 33.2 px taller than its box'])
    expect(msgs(own(20, 1, 24, 46))).toEqual(['"t" is 16 px taller than its box'])
    expect(msgs(own(20, 1.5, 60, 86))).toEqual(['"t" is 26 px taller than its box'])
  })

  it('SRS-17 FR-7.1 a label in its pill is judged by its line too, and a long word by its width', () => {
    const label = { fontSize: 20, lineHeight: 1.2, textBounds: { x: 108, y: 103, width: 100, height: 26 } }
    expect(msgs(scr([board('pill', 100, 104, 120, 24, [text('lb', 108, 104, 104, 24, label)], { name: 'Pill', fills: [solid('#e8f0fe')] })]))).toEqual([])
    expect(msgs(own(20, 1.2, 24, 26, { textBounds: { x: 16, y: 99, width: 140, height: 26 } }))).toEqual(['"t" is 20 px wider than its box'])
    expect(msgs(own(20, 1.2, 24, 26, { growType: 'auto-width', textBounds: { x: 16, y: 99, width: 140, height: 26 } }))).toEqual([])
  })

  it('SRS-17 FR-7.1 with sizes or line heights mixed the bounds are used: a 40 px line and five of 12 px in 60', () => {
    expect(msgs(own(40, 1.2, 60, 118, { mixedLines: true }))).toEqual(['"t" is 58 px taller than its box'])
  })

  it('SRS-17 FR-7.1 lines are counted for letters of 1.2 to 1.5 x the size, line heights 0.8 to 3 and 1 to 12 lines', () => {
    const wrong = []
    for (const size of [10, 20, 28, 64]) {
      for (const letters of [1.2, 1.3, 1.4, 1.5]) {
        for (const lh of [0.8, 1, 1.2, 1.5, 2, 3]) {
          for (let lines = 1; lines <= 12; lines += 1) {
            const bounds = letters * size + (lines - 1) * lh * size
            const got = linesBox({ x: 0, y: 0, width: 1, height: bounds }, size, lh).height
            if (Math.abs(got - Math.min(bounds, lines * lh * size)) > 1e-9) wrong.push({ size, letters, lh, lines, got })
          }
        }
      }
    }
    expect(wrong).toEqual([])
  })

  it('SRS-17 FR-7.1 the cases of the review: two lines at 3 in 60 are named, one line at 0.8 or with tall letters is not', () => {
    expect(msgs(own(20, 3, 60, 86))).toHaveLength(1)
    expect(msgs(own(20, 0.8, 16, 26))).toEqual([])
    expect(msgs(own(20, 1, 20, 30))).toEqual([])
  })
})
