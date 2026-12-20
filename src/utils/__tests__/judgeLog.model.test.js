// @covers SRS-16 AC-11
// SRS-16 FR-12.1, FR-12.3: the counts and the cost of a run, on runs made by the real cascade with fake
// answers (no network). Evidence, not proof.
// Bounds: seeds 1..500; each seed makes 1 to 3 runs of a random lint (0..8 findings over 4 units and the
// screen, rules B-5..B-10) with random answers per question name (clear, unsure, the other way, null),
// one random event (none, a failing request, a stop, a switch off), a cache shared between the runs
// half of the time, both routes, and random cost fields per answered request (provider, estimate, unknown).
// Invariants: signal <= asked; settled <= rechecked <= asked; the outcome counts of a breaker or a pair
// sum to asked; requests add up; stage counts do not grow (J-3 may be skipped, so J-4 is compared with J-2); the cost run counts are at most the runs;
// costMicro is the sum of the rounded run costs; reported + estimated + unknown is the number of answered,
// non-cached requests; source is 'unknown' exactly when a request is unknown; only known rule ids and fields.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { runCascade, createJudgeCache } from '../judgeCascade'
import { QUESTION_SET } from '@/assets/judgeQuestions'
import { rng } from '@/plugin/__tests__/beautyFixtures'
import { bump, ALL_FIELDS } from '@/stores/beautyLog'
import { judgeRunCost, judgeRunCounts, JUDGE_QUESTION_IDS, J_RUN } from '../judgeLog'
import { fakeDeps, finding, lintOf, noNetwork, cleanAnswer } from './judgeCascadeFixtures'

let fetchStub
beforeEach(() => { fetchStub = noNetwork(vi) })
afterEach(() => {
  expect(fetchStub).not.toHaveBeenCalled()
  vi.unstubAllGlobals()
})

const SEEDS = 500
const RULES = ['B-5', 'B-6', 'B-7', 'B-8', 'B-9', 'B-10']
const UNITS = ['u1', 'u2', 'u3', 'u4', 'screen']

const BASES = []
for (const b of QUESTION_SET.breakers) BASES.push(b.id)
for (const m of QUESTION_SET.main) { BASES.push(m.id); if (m.twin) BASES.push(m.twin.id) }
for (const c of QUESTION_SET.checks) { BASES.push(c.id); if (c.companion) BASES.push(c.companion.id) }
const NAMES = BASES.flatMap((id) => [id, `${id}__r1`, `${id}__r2`])

function randomAnswer(name, r) {
  const clean = cleanAnswer(name)
  if (!clean) return null
  const x = r()
  if (x < 0.55) return clean
  if (x < 0.75) return clean.type === 'score' ? { ...clean, score: 1.5 } : clean.type === 'choice' ? { ...clean, value: 'other' } : { ...clean, p: 0.5 }
  if (x < 0.9) return clean.type === 'score' ? { ...clean, score: 0.4 } : clean.type === 'choice' ? { ...clean, value: 'heavy_left' } : { ...clean, p: 1 - clean.p }
  return null
}

const stat = { failed: 0, aborted: 0, cached: 0, settled: 0, unknownCost: 0, reportedCost: 0 }

async function oneSeed(seed) {
  const r = rng(seed)
  const pick = (a) => a[Math.floor(r() * a.length)]
  const findings = Array.from({ length: Math.floor(r() * 9) }, (_, i) => finding(pick(RULES), pick(UNITS), { key: `k${seed}-${i}`, level: r() < 0.5 ? 'warning' : 'hint' }))
  const answers = Object.fromEntries(NAMES.map((n) => [n, randomAnswer(n, r)]))
  const judge = r() < 0.5 ? 'jev' : 'luna'
  const route = judge === 'luna' && r() < 0.5 ? 'openai' : 'openrouter'
  const event = pick(['none', 'none', 'fail', 'stop', 'off'])
  const k = 1 + Math.floor(r() * 6)
  const cache = r() < 0.5 ? createJudgeCache() : null
  const runs = 1 + Math.floor(r() * 3)
  let counts = {}
  let sumRequests = 0
  let sumMicro = 0
  let nonCachedOk = 0
  let reported = 0
  let estimated = 0
  let unknown = 0
  let runsWithCost = 0
  let runsWithUnknown = 0
  for (let i = 0; i < runs; i += 1) {
    const ac = new AbortController()
    const f = fakeDeps({ lint: lintOf(findings), answers, cache: cache ?? createJudgeCache(),
      failOn: () => (event === 'fail' && i === 0 && f.calls.length === k ? new Error('x') : null) })
    const decide = f.deps.decide
    f.deps.decide = (a) => { const out = decide(a); if (event === 'stop' && f.calls.length === k) ac.abort(); return out }
    f.deps.isEnabled = () => !(event === 'off' && f.calls.length >= k)
    const run = await runCascade({ screenId: 'screen', judge, route, deps: f.deps, signal: ac.signal })
    const priced = run.requestLog.filter((e) => e.ok === true && e.cached === false).map(() => {
      const x = r()
      return x < 0.4 ? { cost: Math.round(r() * 1000) / 1e6, costSource: 'provider' }
        : x < 0.7 ? { cost: Math.round(r() * 1000) / 1e6, costSource: 'estimate', priceSource: 'openrouter-list', priceDate: '2026-12-19' }
          : { cost: null, costSource: 'unknown' }
    })
    const cost = judgeRunCost(priced)
    expect(cost.source === 'unknown', `seed ${seed}`).toBe(cost.unknown > 0)
    nonCachedOk += priced.length
    reported += cost.reported; estimated += cost.estimated; unknown += cost.unknown
    if (cost.source !== 'none') runsWithCost += 1
    if (cost.source === 'unknown') runsWithUnknown += 1
    sumRequests += run.requests
    sumMicro += Math.round((cost.usd ?? 0) * 1e6)
    for (const [rule, field, n] of judgeRunCounts(run, cost)) counts = bump(counts, rule, 'judge', field, n)
    if (run.status === 'failed') stat.failed += 1
    if (run.status === 'aborted' || run.status === 'off') stat.aborted += 1
    if (run.cached > 0) stat.cached += 1
    if (cost.source === 'unknown') stat.unknownCost += 1
    if (cost.reported > 0) stat.reportedCost += 1
    if (run.pairs.some((p) => p.confirm && p.judge !== 'unsure')) stat.settled += 1
  }
  const tag = `seed ${seed}`
  const J = (rule) => counts[rule]?.judge ?? {}
  for (const [rule, levels] of Object.entries(counts)) {
    expect(Object.keys(levels), tag).toEqual(['judge'])
    expect(rule === J_RUN || (rule.startsWith('J:') && JUDGE_QUESTION_IDS.includes(rule.slice(2))), `${tag} ${rule}`).toBe(true)
    for (const [field, n] of Object.entries(levels.judge)) {
      expect(ALL_FIELDS, `${tag} ${field}`).toContain(field)
      expect(Number.isInteger(n) && n >= 0, `${tag} ${rule} ${field}`).toBe(true)
    }
    if (rule === J_RUN) continue
    const c = J(rule)
    const a = c.asked ?? 0
    expect(c.signal ?? 0, `${tag} ${rule}`).toBeLessThanOrEqual(a)
    expect(c.rechecked ?? 0, `${tag} ${rule}`).toBeLessThanOrEqual(a)
    expect(c.settled ?? 0, `${tag} ${rule}`).toBeLessThanOrEqual(c.rechecked ?? 0)
    const isCheck = QUESTION_SET.checks.some((x) => x.id === rule.slice(2))
    if (!isCheck) {
      const sum = ['oBreaker', 'oConfirmed', 'oPerceptual', 'oProbablyIntended', 'oMathsOnly', 'oUnsureItem', 'oNothing'].reduce((t, fld) => t + (c[fld] ?? 0), 0)
      if (QUESTION_SET.breakers.some((x) => x.id === rule.slice(2)) || QUESTION_SET.main.some((x) => x.id === rule.slice(2) && x.twin)) expect(sum, `${tag} ${rule}`).toBe(a)
    }
  }
  const run = J(J_RUN)
  expect(run.requests ?? 0, tag).toBe(sumRequests)
  // J-3 is skipped when nothing is flagged, so J-4 follows J-2 (not J-3)
  for (const [hi, lo] of [[1, 0], [2, 1], [3, 2], [4, 2]]) expect(run[`stageJ${hi}`] ?? 0, tag).toBeLessThanOrEqual(run[`stageJ${lo}`] ?? 0)
  expect((run.costReportedRuns ?? 0) + (run.costEstimatedRuns ?? 0) + (run.costUnknownRuns ?? 0), tag).toBeLessThanOrEqual(run.runs ?? 0)
  expect((run.costReportedRuns ?? 0) + (run.costEstimatedRuns ?? 0) + (run.costUnknownRuns ?? 0), tag).toBe(runsWithCost)
  expect(run.costUnknownRuns ?? 0, tag).toBe(runsWithUnknown)
  expect(run.costMicro ?? 0, tag).toBe(sumMicro)
  expect(run.costMicro ?? 0).toBeGreaterThanOrEqual(0)
  expect(reported + estimated + unknown, tag).toBe(nonCachedOk)
}

describe('SRS-16 AC-11 FR-12.1, FR-12.3: the counts and the cost of runs made by the real cascade', () => {
  it(`SRS-16 AC-11 FR-12.3: the invariants hold over ${SEEDS} seeds`, async () => {
    for (let seed = 1; seed <= SEEDS; seed += 1) await oneSeed(seed)
  }, 120000)

  it('SRS-16 AC-11 FR-12.3: the seeds are not vacuous', () => {
    for (const [name, n] of Object.entries(stat)) expect(n, name).toBeGreaterThan(0)
  })
})
