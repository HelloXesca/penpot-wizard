// @covers SRS-16 AC-6
// SRS-16 AC-6 model-to-code link. Requirements: FR-6, FR-7.3, FR-8.3, FR-9.1, FR-9.2, FR-3.6,
// NFR-1, NFR-5. Model: specs/lean/srs16/Srs16/{Classify,Twins,Combine,Budget}.lean.
// Part A transcribes the Lean definitions on integers and enums and runs the real code against them.
// Part B asserts each Lean theorem on the code (not on the oracle). Part C runs 2,000 seeded random
// lint results and answers through the reading and combining functions and checks the invariants.
// Bounds: the finite types are enumerated completely; each float theorem adds 5,000 seeded floats
// (seed 7); the pipeline runs seeds 1..2,000. Exhaustive checks are complete for the finite types;
// random checks are evidence, not proof.
import { describe, it, expect } from 'vitest'
import {
  classify, flip, scoreVerdict, pair, mirror, needsConfirm, settle, settleJudge, pairOfJudge,
  combine, hasQuestion, asked, toAgent, mathsOf, requestBudget, flaggedMeasurements, readCheck, j3Units,
  VERDICTS, PAIRS, JUDGES, MATHS, ASKED, OUTCOMES, MAX_REQUESTS, MAX_RUNS,
} from '@/utils/judgeCombine'
import { QUESTION_SET } from '@/assets/judgeQuestions'
import { rng } from '@/plugin/__tests__/beautyFixtures'

// ---------------------------------------------------------------- Part A: the Lean oracle
const leanClassify = (k) => (k >= 80 ? 'yes' : k <= 20 ? 'no' : 'unsure')
const leanScore = (s, c) => (c < 80 ? 'unsure' : s >= 200 ? 'yes' : s <= 100 ? 'no' : 'unsure')
const leanPair = (q, t) => {
  if (q === 'yes' && t === 'no') return 'pass'
  if (q === 'no' && t === 'yes') return 'fail'
  if (q === t && q !== 'unsure') return 'contradictory'
  return 'unsure'
}
const leanMirror = (p) => (p === 'pass' ? 'fail' : p === 'fail' ? 'pass' : p)
const leanNeeds = (p) => p === 'contradictory' || p === 'unsure'
const leanSettle = (p, a, b) => {
  if (p === 'pass') return 'fine'
  if (p === 'fail') return 'flags'
  if (a !== b) return 'unsure'
  return a === 'pass' ? 'fine' : a === 'fail' ? 'flags' : 'unsure'
}
const leanCombine = (m, a) => {
  if (m !== 'fine') return a === 'flags' ? 'confirmed' : a === 'fine' ? 'probablyIntended' : 'mathsOnly'
  return a === 'flags' ? 'perceptual' : a === 'unsure' ? 'unsureItem' : 'nothing'
}
const LEAN_Q = new Set(['B-5', 'B-6', 'B-7', 'B-8', 'B-9', 'B-10'])
const leanHasQuestion = (r) => LEAN_Q.has(r)
const leanToAgent = (hints, unsureOn, m, o) => {
  if (m === 'warning') return true
  if (m === 'hint') return o === 'confirmed' ? true : hints
  if (o === 'perceptual') return true
  if (o === 'unsureItem') return unsureOn
  return false
}
const leanRequests = (b, u, c) => (b ? 1 : 2 + Math.min(u, 4) + Math.min(c, 2))

const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i)
const B = [true, false]
const RULES_11 = range(1, 11).map((i) => `B-${i}`)
const OTHER_NO_Q = ['B-1', 'B-2', 'B-3', 'B-11', 'B-10T', ...range(1, 10).map((i) => `Q-${i}`), 'Z-9']
const floats = (seed, n, lo, hi) => { const r = rng(seed); return Array.from({ length: n }, () => lo + r() * (hi - lo)) }

describe('SRS-16 AC-6 refinement: the code equals the Lean model', () => {
  it('SRS-16 AC-6 classify for every percent', () => {
    for (const k of range(0, 100)) expect(classify(k / 100)).toBe(leanClassify(k))
  })
  it('SRS-16 AC-6 scoreVerdict for every score and confidence (30,401 cases)', () => {
    let n = 0
    for (const s of range(0, 300)) for (const c of range(0, 100)) { n += 1; if (scoreVerdict(s / 100, c / 100) !== leanScore(s, c)) throw new Error(`${s} ${c}`) }
    expect(n).toBe(30401)
  })
  it('SRS-16 AC-6 pair, mirror, flip, needsConfirm', () => {
    for (const q of VERDICTS) for (const t of VERDICTS) expect(pair(q, t)).toBe(leanPair(q, t))
    for (const p of PAIRS) { expect(mirror(p)).toBe(leanMirror(p)); expect(needsConfirm(p)).toBe(leanNeeds(p)) }
    expect(VERDICTS.map(flip)).toEqual(['no', 'yes', 'unsure'])
  })
  it('SRS-16 AC-6 settle for all 64 triples, and settleJudge equals settle on all 27', () => {
    for (const p of PAIRS) for (const a of PAIRS) for (const b of PAIRS) expect(settle(p, a, b)).toBe(leanSettle(p, a, b))
    for (const j of JUDGES) for (const a of JUDGES) for (const b of JUDGES) {
      expect(settleJudge(j, a, b)).toBe(settle(pairOfJudge(j), pairOfJudge(a), pairOfJudge(b)))
    }
  })
  it('SRS-16 AC-6 combine for all 12, hasQuestion and asked for B-1 to B-11', () => {
    for (const m of MATHS) for (const a of ASKED) expect(combine(m, a)).toBe(leanCombine(m, a))
    for (const r of RULES_11) {
      expect(hasQuestion(r)).toBe(leanHasQuestion(r))
      for (const j of JUDGES) expect(asked(r, j)).toBe(leanHasQuestion(r) ? j : 'notAsked')
    }
  })
  it('SRS-16 AC-6 toAgent for all 72 combinations', () => {
    for (const h of B) for (const u of B) for (const m of MATHS) for (const o of OUTCOMES) expect(toAgent(h, u, m, o)).toBe(leanToAgent(h, u, m, o))
  })
  it('SRS-16 AC-6 requestBudget', () => {
    for (const b of B) for (const u of range(0, 12)) for (const c of range(0, 6)) expect(requestBudget(b, u, c)).toBe(leanRequests(b, u, c))
  })
})

// ---------------------------------------------------------------- Part B: the theorems, on the code
const F5 = floats(7, 5000, 0, 1)

describe('SRS-16 AC-6 Classify theorems', () => {
  it('SRS-16 AC-6 Classify.middle_unsure', () => {
    for (const k of range(21, 79)) expect(classify(k / 100)).toBe('unsure')
    for (const p of floats(11, 5000, 0.2, 0.8)) if (p > 0.2 && p < 0.8) expect(classify(p)).toBe('unsure')
  })
  it('SRS-16 AC-6 Classify.yes_monotone', () => {
    for (const k of range(0, 100)) for (const q of range(k, 100)) if (classify(k / 100) === 'yes') expect(classify(q / 100)).toBe('yes')
    const a = floats(12, 5000, 0, 1); const b = floats(13, 5000, 0, 1)
    a.forEach((x, i) => { const [p, q] = x <= b[i] ? [x, b[i]] : [b[i], x]; if (classify(p) === 'yes') expect(classify(q)).toBe('yes') })
    expect(F5.some((p) => classify(p) === 'yes')).toBe(true)
  })
  it('SRS-16 AC-6 Classify.complement', () => {
    for (const k of range(0, 100)) expect(classify((100 - k) / 100)).toBe(flip(classify(k / 100)))
  })
  it('SRS-16 AC-6 Classify.low_confidence_unsure', () => {
    for (const s of range(0, 300)) for (const c of range(0, 79)) expect(scoreVerdict(s / 100, c / 100)).toBe('unsure')
    const sc = floats(14, 5000, 0, 3); const cf = floats(15, 5000, 0, 0.8)
    sc.forEach((s, i) => { if (cf[i] < 0.8) expect(scoreVerdict(s, cf[i])).toBe('unsure') })
  })
  it('SRS-16 AC-6 Classify.between_levels_unsure', () => {
    for (const s of range(101, 199)) for (const c of range(0, 100)) expect(scoreVerdict(s / 100, c / 100)).toBe('unsure')
    const sc = floats(16, 5000, 1, 2); const cf = floats(17, 5000, 0, 1)
    sc.forEach((s, i) => { if (s > 1 && s < 2) expect(scoreVerdict(s, cf[i])).toBe('unsure') })
  })
})

describe('SRS-16 AC-6 Twins theorems', () => {
  it('SRS-16 AC-6 Twins.acquiescence_no_signal', () => {
    for (const v of VERDICTS) { expect(pair(v, v)).not.toBe('pass'); expect(pair(v, v)).not.toBe('fail') }
  })
  it('SRS-16 AC-6 Twins.pass_iff and Twins.fail_iff', () => {
    for (const q of VERDICTS) for (const t of VERDICTS) {
      expect(pair(q, t) === 'pass').toBe(q === 'yes' && t === 'no')
      expect(pair(q, t) === 'fail').toBe(q === 'no' && t === 'yes')
    }
  })
  it('SRS-16 AC-6 Twins.unsure_absorbs', () => {
    for (const v of VERDICTS) { expect(pair('unsure', v)).toBe('unsure'); expect(pair(v, 'unsure')).toBe('unsure') }
  })
  it('SRS-16 AC-6 Twins.swap_mirror', () => {
    for (const q of VERDICTS) for (const t of VERDICTS) expect(pair(t, q)).toBe(mirror(pair(q, t)))
  })
  it('SRS-16 AC-6 Twins.clear_stands', () => {
    for (const a of PAIRS) for (const b of PAIRS) { expect(settle('pass', a, b)).toBe('fine'); expect(settle('fail', a, b)).toBe('flags') }
  })
  it('SRS-16 AC-6 Twins.clear_not_reasked', () => {
    for (const p of PAIRS) if (!needsConfirm(p)) expect(['pass', 'fail']).toContain(p)
  })
  it('SRS-16 AC-6 Twins.disagree_unsure', () => {
    for (const p of PAIRS) for (const a of PAIRS) for (const b of PAIRS) if (needsConfirm(p) && a !== b) expect(settle(p, a, b)).toBe('unsure')
  })
  it('SRS-16 AC-6 Twins.settle_comm', () => {
    for (const p of PAIRS) for (const a of PAIRS) for (const b of PAIRS) expect(settle(p, a, b)).toBe(settle(p, b, a))
  })
  it('SRS-16 AC-6 Twins.flags_needs_both', () => {
    for (const p of PAIRS) for (const a of PAIRS) for (const b of PAIRS) if (needsConfirm(p) && settle(p, a, b) === 'flags') { expect(a).toBe('fail'); expect(b).toBe('fail') }
  })
})

describe('SRS-16 AC-6 Combine theorems', () => {
  it('SRS-16 AC-6 Combine.warning_never_suppressed', () => {
    for (const h of B) for (const u of B) for (const a of ASKED) expect(toAgent(h, u, 'warning', combine('warning', a))).toBe(true)
  })
  it('SRS-16 AC-6 Combine.flagged_stays', () => {
    for (const m of ['warning', 'hint']) for (const a of ASKED) expect(['confirmed', 'probablyIntended', 'mathsOnly']).toContain(combine(m, a))
  })
  it('SRS-16 AC-6 Combine.contrast_maths_only and near_miss_maths_only, and the rest of FR-7.3', () => {
    for (const r of ['B-4', ...OTHER_NO_Q]) for (const m of ['warning', 'hint']) for (const j of JUDGES) expect(combine(m, asked(r, j))).toBe('mathsOnly')
  })
  it('SRS-16 AC-6 Combine.unsure_never_decides', () => {
    for (const m of MATHS) for (const o of ['confirmed', 'probablyIntended', 'perceptual']) expect(combine(m, 'unsure')).not.toBe(o)
  })
  it('SRS-16 AC-6 Combine.hint_promoted_iff', () => {
    for (const u of B) for (const a of ASKED) expect(toAgent(false, u, 'hint', combine('hint', a))).toBe(a === 'flags')
  })
  it('SRS-16 AC-6 Combine.quiet and unsure_off_quiet', () => {
    for (const h of B) for (const u of B) for (const a of ['fine', 'notAsked']) expect(toAgent(h, u, 'fine', combine('fine', a))).toBe(false)
    for (const h of B) expect(toAgent(h, false, 'fine', combine('fine', 'unsure'))).toBe(false)
  })
  it('SRS-16 AC-6 Combine.hints_monotone', () => {
    for (const u of B) for (const m of MATHS) for (const o of OUTCOMES) if (toAgent(false, u, m, o)) expect(toAgent(true, u, m, o)).toBe(true)
  })
})

describe('SRS-16 AC-6 Budget theorems', () => {
  it('SRS-16 AC-6 Budget.within_budget', () => {
    for (const b of B) for (const u of range(0, 50)) for (const c of range(0, 50)) expect(requestBudget(b, u, c)).toBeLessThanOrEqual(MAX_REQUESTS)
  })
  it('SRS-16 AC-6 Budget.breaker_stops and clean_design_two', () => {
    for (const u of range(0, 20)) for (const c of range(0, 20)) expect(requestBudget(true, u, c)).toBe(1)
    expect(requestBudget(false, 0, 0)).toBe(2)
  })
  it('SRS-24 AC-24 Budget.goes_on', () => {
    for (const u of range(0, 20)) for (const c of range(0, 20)) expect(requestBudget(false, u, c)).toBeGreaterThanOrEqual(2)
  })
  it('SRS-16 AC-6 Budget.units_monotone', () => {
    for (const u of range(0, 30)) for (const v of range(u, 30)) for (const c of range(0, 5)) expect(requestBudget(false, u, c)).toBeLessThanOrEqual(requestBudget(false, v, c))
  })
  it('SRS-16 AC-6 Budget.per_message (40,000 cases)', () => {
    let n = 0
    for (const b1 of B) for (const b2 of B) for (const u1 of range(0, 9)) for (const u2 of range(0, 9)) for (const c1 of range(0, 9)) for (const c2 of range(0, 9)) {
      n += 1
      if (requestBudget(b1, u1, c1) + requestBudget(b2, u2, c2) > MAX_RUNS * MAX_REQUESTS) throw new Error('over budget')
    }
    expect(n).toBe(40000)
  })
  it('SRS-16 AC-6 a bad count is read as 0', () => {
    expect(requestBudget(false, NaN, undefined)).toBe(2)
    expect(requestBudget(false, -3, 1.9)).toBe(3)
  })
})

describe('SRS-16 AC-6 the 14 examples of the Lean files', () => {
  it('SRS-16 AC-6 Classify examples', () => {
    expect([0.8, 0.79, 0.2, 0.21, 0.5].map(classify)).toEqual(['yes', 'unsure', 'no', 'unsure', 'unsure'])
    expect([scoreVerdict(2.4, 0.88), scoreVerdict(2.4, 0.79), scoreVerdict(1.0, 0.9), scoreVerdict(1.5, 0.95)]).toEqual(['yes', 'unsure', 'no', 'unsure'])
  })
  it('SRS-16 AC-6 Twins examples', () => {
    expect(pair(classify(0.91), classify(0.08))).toBe('pass')
    expect(pair(classify(0.91), classify(0.88))).toBe('contradictory')
    expect(pair(classify(0.91), classify(0.45))).toBe('unsure')
    expect([settle('contradictory', 'fail', 'fail'), settle('contradictory', 'fail', 'pass'), settle('unsure', 'pass', 'pass'), settle('unsure', 'contradictory', 'contradictory')]).toEqual(['flags', 'unsure', 'fine', 'unsure'])
  })
  it('SRS-16 AC-6 Combine and Budget examples', () => {
    expect(combine('hint', asked('B-7', 'flags'))).toBe('confirmed')
    expect(combine('hint', asked('B-7', 'fine'))).toBe('probablyIntended')
    expect(combine('fine', 'flags')).toBe('perceptual')
    expect(combine('warning', asked('B-4', 'fine'))).toBe('mathsOnly')
    expect(toAgent(false, false, 'hint', combine('hint', asked('B-8', 'fine')))).toBe(false)
    expect(requestBudget(false, 9, 5)).toBe(8)
    expect(requestBudget(false, 1, 0)).toBe(3)
  })
})

describe('SRS-16 AC-6 float edges (FR-6.5, FR-1.3)', () => {
  it('SRS-16 AC-6 thresholds are compared unrounded', () => {
    expect(classify(0.8 - 1e-12)).toBe('unsure')
    expect(classify(0.2 + 1e-12)).toBe('unsure')
    expect(classify(0.7999)).toBe('unsure')
    expect(classify(0.8)).toBe('yes')
    expect(classify(0.2)).toBe('no')
  })
  it('SRS-16 AC-6 malformed values are unsure', () => {
    for (const v of [NaN, null, undefined, '0.9', -0.1, 1.1, Infinity, {}]) expect(classify(v)).toBe('unsure')
    expect(scoreVerdict(3.5, 1)).toBe('unsure')
    expect(scoreVerdict(2.5, NaN)).toBe('unsure')
    expect(scoreVerdict(-1, 1)).toBe('unsure')
    expect(scoreVerdict('2.4', 0.9)).toBe('unsure')
  })
})

// ---------------------------------------------------------------- Part C: the seeded pipeline
const deepFreeze = (o) => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(deepFreeze) } return o }
const RULES_C = ['B-1', 'B-2', 'B-3', 'B-4', 'B-5', 'B-6', 'B-7', 'B-8', 'B-9', 'B-10', 'B-11', 'B-10T', 'Q-3']
const SIDES = ['left', 'right', 'top', 'bottom']
const PS = [0, 0.1, 0.2, 0.21, 0.5, 0.79, 0.8, 0.95, 1]
const KEYS = ['balanced', 'heavy_left', 'heavy_right', 'heavy_top', 'heavy_bottom', 'other', 'heavy_middle', '__proto__']

function measuredFor(rule, r) {
  const pick = (a) => a[Math.floor(r() * a.length)]
  if (rule === 'B-5') return r() < 0.5 ? { sizes: [22, 24], ratio: 1.09, step: 1.15 } : pick([{ sizes: [10, 12], spread: 0.2, scale: 1.25 }, { cpl: 120, lines: 4 }])
  if (rule === 'B-9') return r() < 0.5 ? pick([{ colours: 9, radii: 2, sizes: 3, paddings: 4 }, { strokes: 2 }]) : pick([{ values: [8, 9], uses: [4, 1] }, { value: 13, grid: 4 }, { strokes: [1, 2] }])
  if (rule === 'B-7') return { axis: 'x', side: pick(SIDES) }
  return {}
}
// independent of the code under test: the FR-7.2 rows and their variants
const hasQ = (f) => LEAN_Q.has(f.rule)
  && (f.rule !== 'B-5' || typeof f.measured.ratio === 'number')
  && (f.rule !== 'B-9' || typeof f.measured.colours === 'number' || typeof f.measured.strokes === 'number')
const recompute = (u) => {
  const fs = u.checks.flatMap((c) => c.findings)
  return { level: fs.some((f) => f.level === 'warning') ? 'warning' : 'hint', excess: Math.max(0, ...fs.map((f) => (Number.isFinite(f.excess) ? f.excess : 0))) }
}
const lintFor = (seed) => {
  const r = rng(seed)
  const n = Math.floor(r() * 13)
  const findings = Array.from({ length: n }, (_, i) => {
    const rule = RULES_C[Math.floor(r() * RULES_C.length)]
    const u = Math.floor(r() * 4)
    return {
      rule, level: r() < 0.5 ? 'warning' : 'hint', owner: { id: `u${u}`, name: `U${u}`, role: 'card', path: ['Home', `u${u}`] },
      stale: r() < 0.15 ? true : undefined, excess: Math.floor(r() * 4 * 10) / 10, measured: measuredFor(rule, r), key: `k${i}`, shapes: [],
    }
  })
  return deepFreeze({ findings })
}
const ansFor = (r, check) => {
  const pick = (a) => a[Math.floor(r() * a.length)]
  if (r() < 0.1) return null
  if (check.type === 'choice') return { type: 'choice', value: pick(KEYS), confidence: pick([0.5, 0.79, 0.8, 0.95]) }
  return { type: 'noul', p: r() < 0.7 ? pick(PS) : r() }
}

function run(lint, seed) {
  const r = rng(seed * 7919)
  const { units } = flaggedMeasurements(lint)
  const out = new Map()
  const checked = new Set()
  for (const u of units) for (const c of u.checks) {
    const check = QUESTION_SET_CHECK(c.id)
    const ans = ansFor(r, check); const ca = ansFor(r, { type: 'noul' }); const a2 = ansFor(r, check); const b2 = ansFor(r, check)
    const comp = check.type === 'choice' && r() < 0.5 ? ca : undefined
    for (const f of c.findings) {
      const j0 = readCheck(check, ans, f, comp)
      const ja = readCheck(check, a2, f, comp); const jb = readCheck(check, b2, f, comp)
      const j = settleJudge(j0, ja, jb)
      out.set(f, { j0, j, outcome: combine(mathsOf(f), asked(f.rule, j, f)), unit: u.unitId, check: c })
      checked.add(f)
    }
  }
  for (const f of lint.findings) if (!checked.has(f)) out.set(f, { j0: null, j: null, outcome: combine(mathsOf(f), 'notAsked'), unit: null, check: null })
  return { units, rows: [...out.entries()] }
}
const QUESTION_SET_CHECK = (id) => QUESTION_SET.checks.find((c) => c.id === id)

describe('SRS-16 AC-6 seeded pipeline (2,000 random lint results and answers)', () => {
  it('SRS-16 AC-6 the invariants of FR-9.1, FR-7.1, FR-7.3, FR-7.4, FR-3.5, FR-3.6, NFR-1 and NFR-5 hold', () => {
    const counts = Object.fromEntries(OUTCOMES.map((o) => [o, 0]))
    const rules = new Set()
    for (let seed = 1; seed <= 2000; seed += 1) {
      const lint = lintFor(seed)
      const { units, rows } = run(lint, seed)
      for (const [f, x] of rows) {
        counts[x.outcome] += 1
        if (x.check) rules.add(f.rule)
        // 1. warning_never_suppressed, 5. hint_promoted_iff
        for (const h of B) for (const u of B) {
          const given = toAgent(h, u, mathsOf(f), x.outcome)
          if (mathsOf(f) === 'warning') if (!given) throw new Error(`warning suppressed, seed ${seed}`)
          if (!h && mathsOf(f) === 'hint' && given !== (x.j === 'flags')) throw new Error(`hint rule, seed ${seed}`)
        }
        // 2. flagged_stays
        expect(['confirmed', 'probablyIntended', 'mathsOnly']).toContain(x.outcome)
        // 3, 4. FR-7.3, FR-7.1
        if (x.check === null) expect(x.outcome).toBe('mathsOnly')
        else {
          expect(f.stale).not.toBe(true)
          expect(f.rule).toBe(x.check.rule)
          expect(hasQ(f)).toBe(true)
        }
        // 6. unsure_never_decides
        if (x.j === 'unsure') expect(x.outcome).toBe('mathsOnly')
        // 7. clear_stands
        if (x.j0 !== null && x.j0 !== 'unsure') expect(x.j).toBe(x.j0)
      }
      for (const u of units) for (const c of u.checks) for (const f of c.findings) expect(f.owner.id).toBe(u.unitId)
      // (b) completeness: every live finding with a question is in a check
      for (const [f, x] of rows) if (hasQ(f) && f.stale !== true) expect(x.check).not.toBeNull()
      // 8. FR-3.5
      for (let i = 1; i < units.length; i += 1) {
        const [p, q] = [units[i - 1], units[i]]
        const [rp, rq] = [recompute(p), recompute(q)]
        expect(p.level).toBe(rp.level)
        expect(p.excess).toBe(rp.excess)
        expect(rp.level === 'warning' || rq.level === 'hint').toBe(true)
        if (rp.level === rq.level) expect(rp.excess).toBeGreaterThanOrEqual(rq.excess)
      }
      for (const u of units) { const r = recompute(u); expect(u.level).toBe(r.level); expect(u.excess).toBe(r.excess) }
      // 9. within_budget
      expect(requestBudget(false, units.length, seed % 7)).toBeLessThanOrEqual(MAX_REQUESTS)
      // 10. NFR-5: deterministic, input untouched
      const again = run(structuredClone(lint), seed)
      expect(again.rows.map(([f, x]) => [f, { ...x, check: x.check?.id ?? null }])).toEqual(rows.map(([f, x]) => [f, { ...x, check: x.check?.id ?? null }]))
    }
    for (const o of ['confirmed', 'probablyIntended', 'mathsOnly']) expect(counts[o]).toBeGreaterThan(0)
    for (const r of ['B-5', 'B-6', 'B-7', 'B-8', 'B-9', 'B-10']) expect(rules.has(r)).toBe(true)
  })
})

// SRS-24 AC-11 FR-4.3: j3Units against specs/lean/srs16/Srs16/Budget.lean, checks and warns 0..12, both opinion.
describe('SRS-24 AC-11 the units of J-3', () => {
  const lean = (c, w, o) => Math.min(c, 4) + (o ? Math.min(Math.min(w, 2), 4 - Math.min(c, 4)) : 0)
  it('SRS-24 AC-11 FR-4.3: equals Budget.j3Units, at most 4, never pushes a check out', () => {
    for (let c = 0; c <= 12; c += 1) for (let w = 0; w <= 12; w += 1) for (const o of [true, false]) {
      const n = j3Units(c, w, o)
      expect(n).toBe(lean(c, w, o))
      expect(n).toBeLessThanOrEqual(4)
      expect(n).toBeGreaterThanOrEqual(Math.min(c, 4))
      if (!o) expect(n).toBe(Math.min(c, 4))
    }
  })
})
