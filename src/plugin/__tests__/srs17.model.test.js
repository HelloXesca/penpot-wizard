// SRS-17 AC-9, model-based test for the quality rules Q-1, Q-2, Q-3, Q-4, Q-6, Q-9 and Q-10 (SRS-17 §10).
// 1. Every witness `example` of specs/lean/srs17/Srs17/*.lean (38) is run on the functions the rules use, with the
//    model's integers (1/100 px) turned into px, and must give the model's verdict. The list is compared with the
//    .lean files, so a changed or new example fails here.
// 2. The same witnesses go through the REAL lintDesign on small trees.
// 3. Theorems of the model are checked on random cases (seeded, reproducible) against oracles written from the
//    Lean definitions on integers.
// Bounds: SEED 0x5E170, CASES = 300 per property, integers from -6000 to 6000 (1/100 px). Evidence, not proof.
// Not checked here (unit tests instead, SRS-17 §10.2): which shapes are compared, messages, fixes, Q-5, Q-7, Q-8.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { lintDesign } from '../beautyLint'
import { offGrid } from '../beautyRules/b9Consistency'
import { tooMany } from '../beautyRules/q4Rhythm'
import { collide, overflows, ov } from '../beautyRules/q6TextFit'
import { linesBox } from '../beautyRules/containers'
import { level } from '../beautyRules/q9Targets'
import { ideal, pinched } from '../beautyRules/q10Radii'
import { clusters, crowded, dead, marginVerdict } from '../beautyRules/quality'
import { board, page, rect, rng, solid, text } from './beautyFixtures'
import { searchResults } from './srs17Fixtures'

const SEED = 0x5e170
const CASES = 300
const EPS = 0.05
const px = (v) => v / 100
const pxs = (list) => list.map(px)
const B = (x0, y0, x1, y1) => ({ x0: px(x0), y0: px(y0), x1: px(x1), y1: px(y1) })
const k = (near, list) => clusters(pxs(list), px(near)).length

// the height of the lines against the own box (FR-7.1), in 1/100 px
const tooTall = (box, h, size, line) => linesBox({ x: 0, y: 0, width: 1, height: px(h) }, px(size), line / size).height - px(box) > px(5)

// One row per `example` of the Lean model: [the Lean text, the rule, the code's answer, the model's verdict].
// Verdicts: Margins.Verdict and Target.Level .quiet is null in the code.
const WITNESSES = {
  Margins: [
    ['clusters 200 [200, 300, 2200, 2200, 2200, 2200, 3500, 3500, 3500, 3500] = 3', 'Q-1', () => k(200, [200, 300, 2200, 2200, 2200, 2200, 3500, 3500, 3500, 3500]), 3],
    ['verdict 3 = .warning', 'Q-1', () => marginVerdict(3), 'warning'],
    ['clusters 200 [1600, 1600, 1600, 1600] = 1', 'Q-1', () => k(200, [1600, 1600, 1600, 1600]), 1],
    ['clusters 200 [1600, 1700] = 1', 'Q-1', () => k(200, [1600, 1700]), 1],
    ['verdict (clusters 200 [1600, 1600, 3200, 3200]) = .hint', 'Q-1', () => marginVerdict(k(200, [1600, 1600, 3200, 3200])), 'hint'],
  ],
  Edge: [
    ['crowded 5 800 200 = true', 'Q-2', () => crowded(px(5), px(800), px(200)), true],
    ['crowded 5 800 400 = true', 'Q-2', () => crowded(px(5), px(800), px(400)), true],
    ['crowded 5 800 1600 = false', 'Q-2', () => crowded(px(5), px(800), px(1600)), false],
    ['crowded 5 800 0 = false', 'Q-2', () => crowded(px(5), px(800), px(0)), false],
    ['crowded 5 800 3 = false', 'Q-2', () => crowded(px(5), px(800), px(3)), false],
    ['crowded 5 400 300 = true', 'Q-2', () => crowded(px(5), px(400), px(300)), true],
  ],
  Padding: [
    ['dead 800 1500 6000 = true', 'Q-3', () => dead(px(800), px(1500), px(6000)), true],
    ['dead 800 1600 1500 = false', 'Q-3', () => dead(px(800), px(1600), px(1500)), false],
    ['dead 800 2400 4000 = false', 'Q-3', () => dead(px(800), px(2400), px(4000)), false],
  ],
  Rhythm: [
    ['tooMany 100 4 [400, 1200, 1600, 2000, 2700, 4200] = true', 'Q-4', () => tooMany(px(100), 4, pxs([400, 1200, 1600, 2000, 2700, 4200])), true],
    ['tooMany 100 4 [800, 1600, 1600, 2400] = false', 'Q-4', () => tooMany(px(100), 4, pxs([800, 1600, 1600, 2400])), false],
    ['offGrid 400 2700 = true', 'Q-4', () => offGrid(px(400), px(2700), EPS), true],
  ],
  Overlap: [
    ['collide 5 ⟨27400, 35400, 33000, 37000⟩ ⟨28000, 35400, 34600, 37000⟩ = true', 'Q-6', () => collide(px(5), B(27400, 35400, 33000, 37000), B(28000, 35400, 34600, 37000)), true],
    ['collide 5 ⟨0, 0, 1000, 1000⟩ ⟨1000, 0, 2000, 1000⟩ = false', 'Q-6', () => collide(px(5), B(0, 0, 1000, 1000), B(1000, 0, 2000, 1000)), false],
    ['overflows 5 ⟨0, 0, 12000, 3200⟩ ⟨800, 800, 12100, 2400⟩ = true', 'Q-6', () => overflows(px(5), B(0, 0, 12000, 3200), B(800, 800, 12100, 2400)), true],
    ['overflows 5 ⟨0, 0, 12000, 3200⟩ ⟨800, 800, 11200, 2400⟩ = false', 'Q-6', () => overflows(px(5), B(0, 0, 12000, 3200), B(800, 800, 11200, 2400)), false],
    ['tooTall 5 2400 2600 2000 2400 = false', 'Q-6', () => tooTall(2400, 2600, 2000, 2400), false],
    ['tooTall 5 3400 3600 2800 3360 = false', 'Q-6', () => tooTall(3400, 3600, 2800, 3360), false],
    ['tooTall 5 3400 6960 2800 3360 = true', 'Q-6', () => tooTall(3400, 6960, 2800, 3360), true],
    ['tooTall 5 2400 4600 2000 2400 = true', 'Q-6', () => tooTall(2400, 4600, 2000, 2400), true],
    ['tooTall 5 2000 2600 2000 2000 = false', 'Q-6', () => tooTall(2000, 2600, 2000, 2000), false],
    ['tooTall 5 3000 2600 2000 3000 = false', 'Q-6', () => tooTall(3000, 2600, 2000, 3000), false],
    ['tooTall 5 2000 4400 2000 2000 = true', 'Q-6', () => tooTall(2000, 4400, 2000, 2000), true],
    ['tooTall 5 6000 8600 2000 6000 = true', 'Q-6', () => tooTall(6000, 8600, 2000, 6000), true],
    ['tooTall 5 1600 2600 2000 1600 = false', 'Q-6', () => tooTall(1600, 2600, 2000, 1600), false],
    ['tooTall 5 2000 3000 2000 2000 = false', 'Q-6', () => tooTall(2000, 3000, 2000, 2000), false],
  ],
  Radius: [
    ['pinched 600 800 2400 1600 = false', 'Q-10', () => pinched(px(600), px(800), px(2400), px(1600)), false],
    ['pinched 600 2400 2400 800 = true', 'Q-10', () => pinched(px(600), px(2400), px(2400), px(800)), true],
  ],
  Target: [
    ['level 2400 4400 3200 = .hint', 'Q-9', () => level(px(2400), px(4400), px(3200)), 'hint'],
    ['level 2400 4400 2000 = .warning', 'Q-9', () => level(px(2400), px(4400), px(2000)), 'warning'],
    ['level 2400 4400 4400 = .quiet', 'Q-9', () => level(px(2400), px(4400), px(4400)), null],
    ['level 1000 1200 1100 = .hint', 'Q-9', () => level(px(1000), px(1200), px(1100)), 'hint'],
    ['level 1000 1200 900 = .warning', 'Q-9', () => level(px(1000), px(1200), px(900)), 'warning'],
  ],
}

const leanExamples = (module) => {
  const src = readFileSync(path.resolve(process.cwd(), 'specs/lean/srs17/Srs17', `${module}.lean`), 'utf8')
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
  console.log(`SRS-17 model test: 38 witnesses, seed 0x${SEED.toString(16)}, ${CASES} cases per property, fired/quiet ${JSON.stringify(stats)}`)
})

describe('SRS-17 AC-9 the witnesses of the Lean model on the functions of the rules', () => {
  for (const [module, rows] of Object.entries(WITNESSES)) {
    it(`SRS-17 AC-9 ${module}.lean: the list is the file's examples, and the code gives the model's verdicts`, () => {
      expect(rows.map((r) => r[0])).toEqual(leanExamples(module))
      for (const [lean, rule, run, verdict] of rows) expect(run(), `${rule}: ${lean}`).toEqual(verdict)
    })
  }
  it('SRS-17 AC-9 all 38 examples of the model are covered, for Q-1, Q-2, Q-3, Q-4, Q-6, Q-9 and Q-10', () => {
    const rows = Object.values(WITNESSES).flat()
    expect(rows).toHaveLength(38)
    expect([...new Set(rows.map((r) => r[1]))].sort()).toEqual(['Q-1', 'Q-10', 'Q-2', 'Q-3', 'Q-4', 'Q-6', 'Q-9'])
  })
})

// ------------------------------------------------------------------ the witnesses on lintDesign
const lint = (tree, rule) => lintDesign(tree, { rules: [rule] }).findings.filter((f) => f.rule === rule)
const scr = (children, w = 390, extra = {}) => page([board('S', 0, 0, w, 844, children, { name: 'Home', ...extra })])
const R = (id, x, y, w = 100, h = 40, extra = {}) => rect(id, x, y, w, h, extra)

describe('SRS-17 AC-9 the witnesses of the Lean model on lintDesign', () => {
  it('SRS-17 AC-9 Q-1 Margins: 2, 3, 22 and 35 px are three margins, a warning; 16 px everywhere is quiet; 16 and 17 px are one; 16 and 32 px a hint', () => {
    const q1 = lint(searchResults(), 'Q-1')
    expect(q1.map((f) => [f.level, f.measured.k, f.measured.margins])).toEqual([['warning', 3, [2, 22, 35]]])
    const at = (insets) => scr(insets.map((m, i) => R(`p${i}`, m, 20 + i * 60)), 400)
    expect(lint(at([16, 16, 16, 16]), 'Q-1')).toEqual([])
    expect(lint(at([16, 17]), 'Q-1')).toEqual([])
    expect(lint(at([16, 16, 32, 32]), 'Q-1').map((f) => f.level)).toEqual(['hint'])
  })
  it('SRS-17 AC-9 Q-2 Edge: 2 and 4 px from the edge are crowded, 16, 0 and 0.03 px are not; 3 px inside a control is', () => {
    const at = (d) => lint(scr([R('a', d, 100), R('b', 16, 200), R('c', 16, 300)], 400), 'Q-2').length
    expect([2, 4, 16, 0, 0.03].map(at)).toEqual([1, 1, 0, 0, 0])
    const btn = scr([board('btn', 100, 100, 120, 40, [rect('ic', 103, 112, 16, 16), text('bt', 130, 110, 60, 20)], { name: 'Button', fills: [solid('#1f6fd1')] })], 400)
    expect(lint(btn, 'Q-2').map((f) => f.measured.sides)).toEqual([[{ side: 'left', d: 3 }]])
  })
  it('SRS-17 AC-9 Q-3 Padding: 15 and 60 px is empty space; 16 and 15 px, and 24 and 40 px, are not', () => {
    const card = (t, b) => scr([board('K', 40, 40, 300, t + 48 + b, [R('a', 56, 40 + t, 100, 20), R('b', 56, 40 + t + 28, 100, 20)], { name: 'Card', fills: [solid('#f2f2f2')] })], 800)
    expect(lint(card(15, 60), 'Q-3').map((f) => [f.measured.top, f.measured.bottom])).toEqual([[15, 60]])
    expect(lint(card(16, 15), 'Q-3')).toEqual([])
    expect(lint(card(24, 40), 'Q-3')).toEqual([])
  })
  it('SRS-17 AC-9 Q-4 Rhythm: gaps 4, 12, 16, 20, 27 and 42 px are too many for a screen; 8, 16, 16 and 24 px are not; 27 px is off the grid', () => {
    const col = (gaps) => { let y = 20; const out = [R('p0', 16, y)]; gaps.forEach((g, i) => { y += 40 + g; out.push(R(`p${i + 1}`, 16, y)) }); return scr(out, 400) }
    expect(lint(col([4, 12, 16, 20, 27, 42]), 'Q-4').map((f) => [f.measured.kind, f.measured.k])).toEqual([['rhythm', 6]])
    expect(lint(col([8, 16, 16, 24]), 'Q-4')).toEqual([])
    expect(lint(col([16, 16, 16, 27]), 'Q-4').map((f) => [f.measured.kind, f.measured.offGrid])).toEqual([['grid', [27]]])
  })
  it('SRS-17 AC-9 Q-6 Overlap: the two texts of the time pill collide; texts side by side do not; a label 1 px out of its pill overflows', () => {
    const T = (id, x0, y0, x1, y1, extra = {}) => text(id, x0, y0, x1 - x0, y1 - y0, extra)
    expect(lint(scr([T('a', 274, 354, 330, 370), T('b', 280, 354, 346, 370)]), 'Q-6').map((f) => f.measured.kind)).toEqual(['collision'])
    expect(lint(scr([T('a', 0, 0, 10, 10), T('b', 10, 0, 20, 10)]), 'Q-6')).toEqual([])
    const pill = (x1) => scr([board('pill', 0, 0, 120, 32, [T('lb', 8, 8, 112, 24, { textBounds: { x: 8, y: 8, width: x1 - 8, height: 16 } })], { name: 'Pill', fills: [solid('#e8f0fe')] })])
    expect(lint(pill(121), 'Q-6').map((f) => [f.measured.kind, f.measured.wider])).toEqual([['overflow', 1]])
    expect(lint(pill(112), 'Q-6')).toEqual([])
  })
  it('SRS-17 AC-9 Q-9 Target: a 32 px chip is a hint, a 20 px button a warning, 44 px nothing; 11 px text a hint, 9 px a warning', () => {
    const chip = (h) => lint(scr([board('c', 16, 100, 72, h, [text('ct', 36, 100 + (h - 16) / 2, 32, 16, { align: 'center' })], { name: 'Sort chip', fills: [solid('#eef1f5')] })]), 'Q-9').map((f) => f.level)
    expect([32, 20, 44].map(chip)).toEqual([['hint'], ['warning'], []])
    const size = (s) => lint(scr([text('t', 16, 100, 80, 14, { fontSize: s })]), 'Q-9').map((f) => f.level)
    expect([11, 9, 12].map(size)).toEqual([['hint'], ['warning'], []])
  })
  it('SRS-17 AC-9 Q-10 Radius: an 8 px button 16 px inside a 24 px card is quiet; a 24 px box 8 px inside is a hint', () => {
    const card = (rin, p) => lint(scr([board('K', 40, 100, 300, 200, [rect('in', 40 + p, 100 + p, 100, 60, { borderRadius: rin }), R('o', 200, 250, 20, 20)], { name: 'Card', fills: [solid('#f2f2f2')], borderRadius: 24 })], 400), 'Q-10')
    expect(card(8, 16)).toEqual([])
    expect(card(24, 8).map((f) => [f.measured.ideal, f.measured.slack])).toEqual([[16, 6]])
  })
})

// ------------------------------------------------------------------ theorems, on random integers (1/100 px)
const int = (r, lo, hi) => lo + Math.floor(r() * (hi - lo + 1))
// oracles, written from the Lean definitions
const ovI = (a0, a1, b0, b1) => (a1 <= b1 ? a1 : b1) - (a0 <= b0 ? b0 : a0)
const collideI = (eps, a, b) => eps < ovI(a[0], a[2], b[0], b[2]) && eps < ovI(a[1], a[3], b[1], b[3])
const overflowsI = (eps, f, c) => eps < f[0] - c[0] || eps < c[2] - f[2] || eps < f[1] - c[1] || eps < c[3] - f[3]
const idealI = (rout, p) => (rout <= p ? 0 : rout - p)
const pinchedI = (slack, rin, rout, p) => idealI(rout, p) + slack < rin
const levelI = (w, h, s) => (s < w ? 'warning' : s < h ? 'hint' : null)
const RANK = { null: 0, hint: 1, warning: 2 }
const box = (r) => { const x0 = int(r, -3000, 3000); const y0 = int(r, -3000, 3000); return [x0, y0, x0 + int(r, 0, 3000), y0 + int(r, 0, 3000)] }

describe('SRS-17 AC-9 model-based: theorems of the Lean model hold on the functions of Q-6, Q-9 and Q-10', () => {
  it('Overlap.ov, ov_symm, ov_translate, collide, collide_symm, side_by_side_quiet (SRS-17 FR-7.2)', () => {
    const r = rng(SEED)
    for (let i = 0; i < CASES; i += 1) {
      const a = box(r)
      // half of the cases near `a`, so that collisions happen
      const b = r() < 0.5 ? box(r) : [a[0] + int(r, -40, 40), a[1] + int(r, -40, 40), a[2] + int(r, -40, 40), a[3] + int(r, -40, 40)]
      const d = int(r, -5000, 5000)
      expect(ov(px(a[0]), px(a[2]), px(b[0]), px(b[2]))).toBeCloseTo(px(ovI(a[0], a[2], b[0], b[2])), 6)
      expect(ov(px(a[0]), px(a[2]), px(b[0]), px(b[2]))).toBe(ov(px(b[0]), px(b[2]), px(a[0]), px(a[2])))
      const expected = collideI(5, a, b)
      count('collide', expected)
      expect(collide(EPS, B(...a), B(...b)), `${a} ${b}`).toBe(expected)
      expect(collide(EPS, B(...b), B(...a))).toBe(expected)
      expect(collide(EPS, B(a[0] + d, a[1] + d, a[2] + d, a[3] + d), B(b[0] + d, b[1] + d, b[2] + d, b[3] + d)), `moved ${d}`).toBe(expected)
      const beside = [a[2] + int(r, 0, 500), b[1], a[2] + int(r, 500, 900), b[3]]
      expect(collide(EPS, B(...a), B(...beside))).toBe(false)
    }
    witnessed('collide')
  })
  it('Overlap.overflows, inside_quiet (SRS-17 FR-7.1)', () => {
    const r = rng(SEED + 1)
    for (let i = 0; i < CASES; i += 1) {
      const f = box(r)
      const c = [f[0] + int(r, -20, 200), f[1] + int(r, -20, 200), f[2] - int(r, -20, 200), f[3] - int(r, -20, 200)]
      const expected = overflowsI(5, f, c)
      count('overflows', expected)
      expect(overflows(EPS, B(...f), B(...c)), `${f} ${c}`).toBe(expected)
      if (f[0] <= c[0] && c[2] <= f[2] && f[1] <= c[1] && c[3] <= f[3]) expect(overflows(EPS, B(...f), B(...c))).toBe(false)
    }
    witnessed('overflows')
  })
  it('Target.level, monotone, large_quiet, warning_sound (SRS-17 FR-10.2, SRS-17 FR-10.3)', () => {
    const r = rng(SEED + 2)
    for (let i = 0; i < CASES; i += 1) {
      const [w, h] = r() < 0.5 ? [2400, 4400] : [1000, 1200]
      const s1 = int(r, 0, 2 * h)
      const s2 = s1 + int(r, 0, h)
      const got = level(px(w), px(h), px(s1))
      count('level', got !== null)
      expect(got, `${w} ${h} ${s1}`).toBe(levelI(w, h, s1))
      expect(RANK[level(px(w), px(h), px(s2))]).toBeLessThanOrEqual(RANK[got])
      if (s1 >= h) expect(got).toBe(null)
      if (got === 'warning') expect(s1).toBeLessThan(w)
    }
    witnessed('level')
  })
  it('Radius.ideal, pinched, ideal_nonneg, ideal_le_outer, concentric_quiet, square_quiet, smaller_monotone (SRS-17 FR-11.2, SRS-17 FR-11.3)', () => {
    const r = rng(SEED + 3)
    for (let i = 0; i < CASES; i += 1) {
      const rout = int(r, 0, 4800)
      const p = int(r, 0, 2 * rout + 100)
      const rin = int(r, 0, 4800)
      const slack = Math.max(200, Math.floor(rout / 4))
      expect(ideal(px(rout), px(p))).toBeCloseTo(px(idealI(rout, p)), 6)
      expect(ideal(px(rout), px(p))).toBeGreaterThanOrEqual(0)
      expect(ideal(px(rout), px(p))).toBeLessThanOrEqual(px(rout))
      const expected = pinchedI(slack, rin, rout, p)
      count('pinched', expected)
      expect(pinched(px(slack), px(rin), px(rout), px(p)), `${slack} ${rin} ${rout} ${p}`).toBe(expected)
      expect(pinched(px(slack), ideal(px(rout), px(p)), px(rout), px(p))).toBe(false)
      expect(pinched(px(slack), 0, px(rout), px(p))).toBe(false)
      if (expected) expect(pinched(px(slack), px(rin + int(r, 0, 1000)), px(rout), px(p))).toBe(true)
    }
    witnessed('pinched')
  })
})
