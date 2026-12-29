// SRS-28 AC-10, model-based test for the card guardrails Q-11 and Q-12 (SRS-28 §10).
// 1. Every witness `example` of specs/lean/srs28/Srs28/*.lean (40) is run on the functions the rules use, with the
//    model's integers (1/100 px) turned into px, and must give the model's verdict. The list is compared with the
//    .lean files, so a changed or new example fails here. The `lost` witnesses run on the real lintDesign.
// 2. The `report` witnesses are drawn as real trees, one edge class per side, and linted.
// 3. Theorems of the model are checked on every case (merged: 64, report: 256) or on seeded random cases, against
//    oracles written from the Lean definitions.
// Bounds: SEED 0x5E280, CASES = 300 per random property, lengths in multiples of 0.25 px. Evidence, not proof.
// Not checked here (unit tests instead, SRS-28 §10): which shapes are cards, surfaces and painters, how the paint
// classes an edge, peers, the wrapper test, strokes and shadows, the choice of fix, messages.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { sameColour } from '../beautyRules/paint'
import { merged, report, shrinkBy } from '../beautyRules/q11MergedSurfaces'
import { meets, shifts } from '../beautyRules/q11Touching'
import { flush } from '../beautyRules/q12TextOnEdge'
import { overflows } from '../beautyRules/q6TextFit'
import { crowded } from '../beautyRules/quality'
import { board, findNode, rect, rng, solid, text } from './beautyFixtures'
import { G, W, applyFix28, box, card, lint, scr } from './srs28Fixtures'

const SEED = 0x5e280
const CASES = 300
const EPS = 0.05
const TOL = 2
const ORDER = ['left', 'right', 'top', 'bottom']
const px = (v) => v / 100
const int = (r, lo, hi) => lo + Math.floor(r() * (hi - lo + 1))
const rgb = (r, g, b) => ({ r, g, b })
const same = (a, b) => sameColour(rgb(...a), rgb(...b), TOL)
const S = (...v) => {
  const [innerBefore, innerAfter, band, lowAfter, highAfter, under] = v.map(Boolean)
  return { innerBefore, innerAfter, band, lowAfter, highAfter, under }
}
const C = (top, right, bottom, left) => ({ top, right, bottom, left })

/** The plain case: a white screen, a grey band down to `b`, a white card 100..400 that ends at `c` (both 1/100 px). */
const lostOnLint = (c, b) => lint(scr([
  board('B', 0, 200, 800, px(b) - 200, [card(100, 300, 300, px(c) - 300)], { name: 'Band', fills: [solid(G)], clip: false }),
])).some((f) => f.measured.sides.some((s) => s.side === 'bottom'))

/** Two white cards one above the other on a grey screen; `mark`: a dark dot on the seam; `dx`: the second card to the side. */
function touchingOnLint({ mark = false, dx = 0 } = {}) {
  const white = (id, x, y) => board(id, x, y, 200, 100, [], { fills: [solid(W)] })
  const dot = mark ? [rect('dot', 147, 197, 6, 6, { fills: [solid('#333333')] })] : []
  return lint(scr([white('A', 100, 100), white('C', 100 + dx, 200), ...dot], { fills: [solid(G)] })).some((f) => f.measured.kind === 'touching')
}

// One row per `example` of the Lean model: [the Lean text, the rule, the code's answer, the model's verdict].
const WITNESSES = {
  Seam: [
    ['same 2 ⟨247, 247, 247⟩ ⟨255, 255, 255⟩ = false', 'Q-11', () => same([247, 247, 247], [255, 255, 255]), false],
    ['same 2 ⟨254, 254, 254⟩ ⟨255, 255, 255⟩ = true', 'Q-11', () => same([254, 254, 254], [255, 255, 255]), true],
    ['same 2 ⟨255, 255, 252⟩ ⟨255, 255, 255⟩ = false', 'Q-11', () => same([255, 255, 252], [255, 255, 255]), false],
    ['merged ⟨true, true, true, true, false, false⟩ = true', 'Q-11', () => merged(S(1, 1, 1, 1, 0, 0)), true],
    ['merged ⟨true, true, true, false, false, false⟩ = false', 'Q-11', () => merged(S(1, 1, 1, 0, 0, 0)), false],
    ['merged ⟨true, true, false, true, true, false⟩ = false', 'Q-11', () => merged(S(1, 1, 0, 1, 1, 0)), false],
    ['merged ⟨true, true, false, false, false, true⟩ = true', 'Q-11', () => merged(S(1, 1, 0, 0, 0, 1)), true],
    ['merged ⟨true, false, true, true, true, true⟩ = false', 'Q-11', () => merged(S(1, 0, 1, 1, 1, 1)), false],
    ['report ⟨Edge.visible, Edge.visible, Edge.merged, Edge.visible⟩ = true', 'Q-11', () => report(C('visible', 'visible', 'merged', 'visible')), true],
    ['report ⟨Edge.visible, Edge.merged, Edge.merged, Edge.visible⟩ = true', 'Q-11', () => report(C('visible', 'merged', 'merged', 'visible')), true],
    ['report ⟨Edge.merged, Edge.visible, Edge.merged, Edge.visible⟩ = true', 'Q-11', () => report(C('merged', 'visible', 'merged', 'visible')), true],
    ['report ⟨Edge.visible, Edge.merged, Edge.merged, Edge.merged⟩ = false', 'Q-11', () => report(C('visible', 'merged', 'merged', 'merged')), false],
    ['report ⟨Edge.visible, Edge.other, Edge.merged, Edge.visible⟩ = false', 'Q-11', () => report(C('visible', 'other', 'merged', 'visible')), false],
    ['report ⟨Edge.visible, Edge.screen, Edge.merged, Edge.screen⟩ = true', 'Q-11', () => report(C('visible', 'screen', 'merged', 'screen')), true],
    ['report ⟨Edge.merged, Edge.screen, Edge.merged, Edge.screen⟩ = true', 'Q-11', () => report(C('merged', 'screen', 'merged', 'screen')), true],
    ['report ⟨Edge.visible, Edge.visible, Edge.visible, Edge.visible⟩ = false', 'Q-11', () => report(C('visible', 'visible', 'visible', 'visible')), false],
    ['lost 50 60000 60000 = true', 'Q-11', () => lostOnLint(60000, 60000), true],
    ['lost 50 62000 60000 = true', 'Q-11', () => lostOnLint(62000, 60000), true],
    ['lost 50 58400 60000 = false', 'Q-11', () => lostOnLint(58400, 60000), false],
    ['lost 50 59950 60000 = false', 'Q-11', () => lostOnLint(59950, 60000), false],
    ['lost 50 59975 60000 = true', 'Q-11', () => lostOnLint(59975, 60000), true],
    ['shrinkBy (over 62000 60000) 1600 = 3600', 'Q-11', () => shrinkBy(px(62000 - 60000), px(1600)), px(3600)],
    ['shrinkBy (over 60000 60000) 1600 = 1600', 'Q-11', () => shrinkBy(px(60000 - 60000), px(1600)), px(1600)],
  ],
  Flush: [
    ['flush 5 0 = true', 'Q-12', () => flush(px(5), px(0)), true],
    ['flush 5 5 = true', 'Q-12', () => flush(px(5), px(5)), true],
    ['flush 5 (-5) = true', 'Q-12', () => flush(px(5), px(-5)), true],
    ['flush 5 6 = false', 'Q-12', () => flush(px(5), px(6)), false],
    ['flush 5 (-6) = false', 'Q-12', () => flush(px(5), px(-6)), false],
    ['flush 5 1600 = false', 'Q-12', () => flush(px(5), px(1600)), false],
    ['crowded 5 800 6 = true', 'Q-2', () => crowded(px(5), px(800), px(6)), true],
    ['out 5 (-6) = true', 'Q-6', () => overflows(px(5), { x0: 0, y0: 0, x1: 100, y1: 100 }, { x0: px(-6), y0: 0, x1: 100, y1: 100 }), true],
  ],
}

WITNESSES.Touching = [
  ['meets 100 50000 50000 = true', 'Q-11', () => meets(px(100), px(50000), px(50000)), true],
  ['meets 100 50000 50100 = true', 'Q-11', () => meets(px(100), px(50000), px(50100)), true],
  ['meets 100 50000 49900 = true', 'Q-11', () => meets(px(100), px(50000), px(49900)), true],
  ['meets 100 50000 50200 = false', 'Q-11', () => meets(px(100), px(50000), px(50200)), false],
  ['touches 100 50000 50000 20000 [true, true, true] = true', 'Q-11', () => touchingOnLint(), true],
  ['touches 100 50000 50000 20000 [true, false, true] = false', 'Q-11', () => touchingOnLint({ mark: true }), false],
  ['touches 100 50000 50000 100 [true, true, true] = false', 'Q-11', () => touchingOnLint({ dx: 199 }), false],
  ['shifts [0, 0] 1600 = [0, 1600, 3200]', 'Q-11', () => shifts([0, 0], px(1600)), [0, 16, 32]],
  ['shifts [50, 0] 1600 = [0, 1550, 3150]', 'Q-11', () => shifts([px(50), 0], px(1600)), [0, 15.5, 31.5]],
]

const leanExamples = (module) => {
  const src = readFileSync(path.resolve(process.cwd(), 'specs/lean/srs28/Srs28', `${module}.lean`), 'utf8')
  return [...src.matchAll(/^example : (.*) := by decide$/gm)].map((m) => m[1])
}

const stats = {}
const count = (name, fired) => {
  stats[name] ??= { fired: 0, quiet: 0 }
  stats[name][fired ? 'fired' : 'quiet'] += 1
}
const witnessed = (name) => {
  expect(stats[name].fired, `${name} fired`).toBeGreaterThan(20)
  expect(stats[name].quiet, `${name} quiet`).toBeGreaterThan(20)
}
afterAll(() => {
  // eslint-disable-next-line no-console
  console.log(`SRS-28 model test: 40 witnesses, seed 0x${SEED.toString(16)}, ${CASES} cases per random property, fired/quiet ${JSON.stringify(stats)}`)
})

describe('SRS-28 AC-10 the witnesses of the Lean model on the functions of the rules', () => {
  for (const [module, rows] of Object.entries(WITNESSES)) {
    it(`SRS-28 AC-10 ${module}.lean: the list is the file's examples, and the code gives the model's verdicts`, () => {
      expect(rows.map((r) => r[0])).toEqual(leanExamples(module))
      for (const [lean, rule, run, verdict] of rows) expect(run(), `${rule}: ${lean}`).toEqual(verdict)
    })
  }
  it('SRS-28 AC-10 all 40 examples of the model are covered, for Q-11, Q-12, Q-2 and Q-6', () => {
    const rows = Object.values(WITNESSES).flat()
    expect(rows).toHaveLength(40)
    expect([...new Set(rows.map((r) => r[1]))].sort()).toEqual(['Q-11', 'Q-12', 'Q-2', 'Q-6'])
  })
})

// ------------------------------------------------------------------ the `report` witnesses on lintDesign
/**
 * A card whose four edges have the given classes, on an 800 x 1000 white screen:
 * visible: the band goes on 100 px past the card; merged: the band ends at the card's edge, white past it;
 * screen: card and band reach the screen's side; other: the band ends at the card's edge as for `merged`, but a dark
 * mark in the card's last pixel stops the edge, so the card's colour is left beside the merged edge next to it.
 */
const drawn = (cls) => {
  const x0 = cls.left === 'screen' ? 0 : 200
  const x1 = cls.right === 'screen' ? 800 : 600
  const y0 = 300
  const y1 = 600
  const ext = (side) => (cls[side] === 'visible' ? 100 : 0)
  const bx0 = x0 - ext('left')
  const by0 = y0 - ext('top')
  // 20 px long, across the middle sample of its edge
  const mx = (x0 + x1) / 2 - 10
  const mark = { left: [x0, 440, 1, 20], right: [x1 - 1, 440, 1, 20], top: [mx, y0, 20, 1], bottom: [mx, y1 - 1, 20, 1] }
  return scr([
    rect('B', bx0, by0, x1 + ext('right') - bx0, y1 + ext('bottom') - by0, { name: 'Band', fills: [solid(G)] }),
    rect('K', x0, y0, x1 - x0, y1 - y0, { name: 'Card', fills: [solid(W)] }),
    text('t1', x0 + 16, y0 + 16, 100, 20),
    text('t2', x0 + 16, y0 + 48, 150, 20),
    ...ORDER.filter((s) => cls[s] === 'other').map((s) => rect(`mark-${s}`, ...mark[s], { fills: [solid('#333333')] })),
  ])
}

describe('SRS-28 AC-10 the witnesses of the Lean model on lintDesign', () => {
  const cards = leanExamples('Seam').map((e) => e.match(/^report ⟨(.*)⟩ = (true|false)$/)).filter(Boolean)
    .map(([, classes, verdict]) => [C(...classes.split(', ').map((c) => c.replace('Edge.', ''))), verdict === 'true'])

  it('SRS-28 AC-10 FR-2.7: each `report` example, drawn: a finding exactly when the model says so, with the merged edges', () => {
    expect(cards).toHaveLength(8)
    for (const [cls, verdict] of cards) {
      const found = lint(drawn(cls))
      expect(found.length, JSON.stringify(cls)).toBe(verdict ? 1 : 0)
      if (verdict) expect(found[0].measured.sides.map((s) => s.side), JSON.stringify(cls)).toEqual(ORDER.filter((s) => cls[s] === 'merged'))
    }
  })

  it('SRS-28 AC-10 FR-2.7: the quiet drawings are quiet for the reason named', () => {
    // without the mark, the `other` drawing is a corner card and is reported
    expect(lint(drawn(C('visible', 'merged', 'merged', 'visible')))).toHaveLength(1)
    expect(lint(drawn(C('visible', 'other', 'merged', 'visible')))).toEqual([])
    // three merged edges are quiet, and each two of them are reported
    for (const two of [C('visible', 'merged', 'merged', 'visible'), C('visible', 'visible', 'merged', 'merged'), C('visible', 'merged', 'visible', 'merged')]) expect(lint(drawn(two)), JSON.stringify(two)).toHaveLength(1)
  })

  it('SRS-28 AC-10 FR-3.2: the change is 36 px for a 20 px overhang and 16 px when flush', () => {
    const by = (h) => lint(scr([box([card(200, 300, 300, h)], { clip: false })]))[0].measured.sides[0].by
    expect([by(320), by(300)]).toEqual([36, 16])
  })

  it('SRS-28 AC-10 FR-4.2: a text on the edge is Q-12\'s, near it Q-2\'s, outside Q-6\'s, far inside nobody\'s', () => {
    const at = (d, extra) => lint(scr([board('K', 100, 100, 300, 200, [text('a', 100 + d, 116, 100, 20, extra), text('b', 116, 148, 150, 20)], { name: 'Card', fills: [solid(G)] })]), ['Q-12', 'Q-2', 'Q-6']).map((f) => f.rule)
    expect([at(0), at(0.05), at(0.06)]).toEqual([['Q-12'], ['Q-12'], ['Q-2']])
    expect(at(-0.06, { textBounds: { x: 99.94, y: 116, width: 90, height: 20 } })).toEqual(['Q-6'])
    expect(at(16)).toEqual([])
  })
})

// ------------------------------------------------------------------ theorems
describe('SRS-28 AC-10 model-based: theorems of Touching.lean on the functions of the rules', () => {
  it('every_seam_gap, none_touches, seams_not_crowded, cut_gap on random runs (SRS-28 FR-8.6)', () => {
    const r = rng(SEED + 3)
    for (let i = 0; i < CASES; i += 1) {
      const seams = Array.from({ length: int(r, 1, 6) }, () => int(r, -4, 4) / 4)
      const gap = int(r, 8, 64)
      const d = shifts(seams, gap)
      expect(d).toHaveLength(seams.length + 1)
      expect(d[0]).toBe(0)
      seams.forEach((g, k) => {
        const after = g + d[k + 1] - d[k]
        expect(after).toBeCloseTo(gap, 9)
        expect(meets(1, 500, 500 + after)).toBe(false)
        expect(crowded(EPS, 8, after)).toBe(false)
        expect(500 + g - (500 - (gap - g))).toBeCloseTo(gap, 9)
      })
    }
  })

  it('separator_quiet: a mark on any of the three points of the seam stops the finding (SRS-28 FR-8.2)', () => {
    const white = (id, y) => board(id, 100, y, 200, 100, [], { fills: [solid(W)] })
    const at = (x) => lint(scr([white('A', 100), white('C', 200), rect('dot', x - 3, 197, 6, 6, { fills: [solid('#333333')] })], { fills: [solid(G)] }))
    for (const x of [150, 200, 250]) expect(at(x).filter((f) => f.measured.kind === 'touching'), `${x}`).toEqual([])
    expect(at(120).filter((f) => f.measured.kind === 'touching')).toHaveLength(1)
  })
})

// oracles, written from the Lean definitions
const nearI = (tol, a, b) => a - b <= tol && b - a <= tol
const sameI = (tol, a, b) => nearI(tol, a.r, b.r) && nearI(tol, a.g, b.g) && nearI(tol, a.b, b.b)
const mergedI = (s) => s.innerBefore && s.innerAfter && (s.band ? s.lowAfter || s.highAfter : s.under)
const CLASSES = ['visible', 'merged', 'screen', 'other']
const mergedCountI = (c) => [c.top, c.right, c.bottom, c.left].filter((v) => v === 'merged').length
const badI = (a, b) => (a === 'merged' && b === 'other') || (b === 'merged' && a === 'other')
const reportI = (c) => mergedCountI(c) >= 1 && mergedCountI(c) <= 2 && !badI(c.top, c.right) && !badI(c.right, c.bottom) && !badI(c.bottom, c.left) && !badI(c.left, c.top)
const lostI = (hair, cardEnd, bandEnd) => bandEnd - cardEnd < hair

const SAMPLES = Array.from({ length: 64 }, (_, i) => S(...[5, 4, 3, 2, 1, 0].map((b) => (i >> b) & 1)))
const CARDS = CLASSES.flatMap((t) => CLASSES.flatMap((r) => CLASSES.flatMap((b) => CLASSES.map((l) => C(t, r, b, l)))))

describe('SRS-28 AC-10 model-based: theorems of the Lean model on the functions of the rules', () => {
  it('same, same_refl, same_symm, same_monotone (SRS-28 FR-1.5)', () => {
    const r = rng(SEED)
    for (let i = 0; i < CASES; i += 1) {
      const a = rgb(int(r, 0, 255), int(r, 0, 255), int(r, 0, 255))
      const b = r() < 0.5 ? rgb(int(r, 0, 255), int(r, 0, 255), int(r, 0, 255)) : rgb(a.r + int(r, -4, 4), a.g + int(r, -4, 4), a.b + int(r, -4, 4))
      const got = sameColour(a, b, TOL)
      count('same', got)
      expect(got).toBe(sameI(TOL, a, b))
      expect(sameColour(a, a, 0)).toBe(true)
      expect(sameColour(b, a, TOL)).toBe(got)
      if (got) expect(sameColour(a, b, TOL + int(r, 0, 5))).toBe(true)
    }
    witnessed('same')
  })

  it('merged_sound, stacked_quiet, no_band_quiet, covered_band_merged, line_quiet on all 64 samples (SRS-28 FR-2.2 to FR-2.5)', () => {
    for (const s of SAMPLES) {
      const got = merged(s)
      expect(got).toBe(mergedI(s))
      if (got) expect(s.innerBefore && s.innerAfter && (s.band ? s.lowAfter || s.highAfter : s.under)).toBe(true)
      if (s.band && !s.lowAfter && !s.highAfter) expect(got).toBe(false)
      if (!s.band && !s.under) expect(got).toBe(false)
      if (s.innerBefore && s.innerAfter && !s.band && s.under) expect(got).toBe(true)
      if (!s.innerBefore || !s.innerAfter) expect(got).toBe(false)
    }
  })

  it('report_sound, split_quiet, none_quiet, other_quiet, corner_reported, single_reported, full_width_reported, report_turn on all 256 cards (SRS-28 FR-2.7, NFR-6)', () => {
    expect(CARDS).toHaveLength(256)
    for (const c of CARDS) {
      const got = report(c)
      const n = mergedCountI(c)
      expect(got, JSON.stringify(c)).toBe(reportI(c))
      if (got) expect(n >= 1 && n <= 2).toBe(true)
      if (n >= 3 || n === 0) expect(got).toBe(false)
      if (c.bottom === 'merged' && (c.right === 'other' || c.left === 'other')) expect(got).toBe(false)
      expect(report(C(c.left, c.top, c.right, c.bottom))).toBe(got)
    }
    expect(report(C('visible', 'merged', 'merged', 'visible'))).toBe(true)
    for (const t of CLASSES) expect(report(C(t, 'visible', 'merged', 'visible'))).toBe(true)
    for (const t of ['visible', 'merged']) expect(report(C(t, 'screen', 'merged', 'screen'))).toBe(true)
  })

  /** A grey band 100..700 x 200..600, clip off, and a white card that ends `d` px past (or before) its end on one side. */
  const plain = (side, d, tight) => {
    const at = {
      bottom: [200, 300, 300, 300 + d],
      top: [200, 200 - d, 300, 200 + d],
      right: [400, 300, 300 + d, 200],
      left: [100 - d, 300, 300 + d, 200],
    }[side]
    const [x, y, w, h] = at
    // tight: the content ends 16 px from the far edge, so the card cannot get smaller and the band must grow
    const second = tight && side === 'bottom' ? text('t2', x + 16, y + h - 36, 150, 20)
      : tight && side === 'right' ? text('t2', x + w - 136, y + 48, 120, 20, { align: 'right' })
        : text('t2', x + 16, y + 48, 150, 20)
    return scr([box([board('K', x, y, w, h, [text('t1', x + 16, y + 16, 100, 20), second], { name: 'Card', fills: [solid(W)] })], { clip: false })])
  }
  const BAND_END = { top: (n) => n.y, bottom: (n) => n.y + n.height, left: (n) => n.x, right: (n) => n.x + n.width }
  const SIGN = { top: -1, bottom: 1, left: -1, right: 1 }

  it('lost, inside_quiet, shorten_gap, grow_gap, shorten_clears, grow_clears, fix_positive, fix_not_crowded (SRS-28 FR-2.2, FR-3.2 to FR-3.4)', () => {
    const r = rng(SEED + 1)
    for (let i = 0; i < CASES; i += 1) {
      const side = ORDER[int(r, 0, 3)]
      const d = r() < 0.3 ? int(r, -4, 0) / 4 : int(r, -160, 160) / 4
      const tree = plain(side, d, r() < 0.5)
      const found = lint(tree).filter((f) => f.measured.sides.some((s) => s.side === side))
      const expected = lostI(50, Math.round(d * 100), 0)
      count('lost', expected)
      expect(found.length, `${side} ${d}`).toBe(expected ? 1 : 0)
      const f = found[0]
      if (!f?.fix.moves) continue
      const s = f.measured.sides[0]
      expect(Math.abs(s.by - (d + s.gap))).toBeLessThan(0.06)
      expect(s.by).toBeGreaterThan(0)
      const after = applyFix28(tree, f.fix)
      const shown = SIGN[side] * (BAND_END[side](findNode(after, 'B')) - BAND_END[side](findNode(after, 'K')))
      expect(Math.abs(shown - s.gap), `${side} ${d}: ${f.fix.text}`).toBeLessThan(0.06)
      count(findNode(after, 'B').width === 600 && findNode(after, 'B').height === 400 ? 'shorten' : 'grow', true)
      expect(lint(after)).toEqual([])
      expect(lint(after, ['Q-2']).filter((g) => g.shapes.some((x) => x.id === 'K' || x.id.startsWith('t')))).toEqual([])
    }
    witnessed('lost')
    expect(stats.shorten.fired).toBeGreaterThan(20)
    expect(stats.grow.fired).toBeGreaterThan(20)
  }, 30000)

  it('flush, crowded and out are disjoint and leave nothing below lo; fix_quiet, touch_is_flush, flush_sound (SRS-28 FR-4.2, FR-5.4, FR-6)', () => {
    const r = rng(SEED + 2)
    const frame = { x0: 0, y0: 0, x1: 1000, y1: 1000 }
    const three = (lo, d) => [flush(EPS, px(d)), crowded(EPS, px(lo), px(d)), overflows(EPS, frame, { x0: px(d), y0: 0, x1: 1000, y1: 1000 })]
    for (let i = 0; i < CASES; i += 1) {
      const lo = r() < 0.5 ? 800 : 400
      const d = r() < 0.5 ? int(r, -20, 20) : int(r, -2000, 2000)
      const got = three(lo, d)
      count('flush', got[0])
      count('crowded', got[1])
      count('out', got[2])
      expect(got, `${lo} ${d}`).toEqual([-5 <= d && d <= 5, 5 < d && d < lo, 5 < -d])
      expect(got.filter(Boolean)).toHaveLength(d < lo ? 1 : 0)
      expect(three(lo, int(r, lo, 3200))).toEqual([false, false, false])
      expect(flush(EPS, 0)).toBe(true)
    }
    for (const name of ['flush', 'crowded', 'out']) witnessed(name)
  })
})
