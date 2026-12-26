// @covers SRS-16 AC-11
// SRS-16 FR-12.1, FR-12.3, FR-12.4: the cost of a run, the counts a run adds to the log, the rows and the report.
// Pure: hand-made RunResults in the plan-p3 section 4.4 shape.
import { describe, it, expect } from 'vitest'
import { QUESTION_SET, questionVersion } from '@/assets/judgeQuestions'
import { judgementKey } from '../judgeBlock'
import {
  judgeRunCost, costText, judgeRunCounts, impactRunCounts, fixedJudgements, judgeLogRows, judgeShares, dropCandidate,
  judgeRunSummary, judgeReportLines, judgeQuestionLabel, JUDGE_QUESTION_IDS, J_Q_FIELDS, J_RUN_FIELDS, J_LOOK_FIELDS, firstLookCounts, followUpCounts, J_FOLLOW_FIELDS, isJudgeRuleId,
} from '../judgeLog'
import { bump, mergeCounts } from '@/stores/beautyLog'

const P = (cost) => ({ cost, costSource: 'provider' })
const E = (cost) => ({ cost, costSource: 'estimate', priceSource: 'openrouter-list', priceDate: '2026-12-19' })
const U = { cost: null, costSource: 'unknown' }

describe('SRS-16 AC-11 FR-12.1: the cost of a run', () => {
  it('SRS-16 AC-11 FR-12.1: provider costs add up; one unknown makes the run unknown but keeps the known part', () => {
    const c = judgeRunCost([P(0.0002), P(0.0003), P(0.0003)])
    expect(c).toMatchObject({ source: 'provider', reported: 3, estimated: 0, unknown: 0 })
    expect(c.usd).toBeCloseTo(0.0008, 10)
    expect(costText(c)).toBe(', $0.0008')
    const u = judgeRunCost([P(0.0002), U, P(0.0003)])
    expect(u).toMatchObject({ source: 'unknown', unknown: 1, reported: 2 })
    expect(u.usd).toBeCloseTo(0.0005, 10)
    expect(costText(u)).toBe(', cost unknown')
  })

  it('SRS-16 AC-11 FR-12.1: estimates say "about" and keep the price source and date', () => {
    const c = judgeRunCost([E(0.0005), E(0.0007)])
    expect(c).toMatchObject({ source: 'estimate', estimated: 2, priceSource: 'openrouter-list', priceDate: '2026-12-19' })
    expect(costText(c)).toBe(', about $0.0012')
    expect(judgeRunCost([P(0.0001), E(0.0001)]).source).toBe('estimate')
  })

  it('SRS-16 AC-11 FR-12.1: no priced request is "none", with no cost text; a tiny sum prints <$0.0001', () => {
    const none = judgeRunCost([])
    expect(none).toMatchObject({ source: 'none', usd: null })
    expect(costText(none)).toBe('')
    expect(costText(judgeRunCost([P(0.00002)]))).toBe(', <$0.0001')
    expect(judgeRunCost([U]).usd).toBeNull()
  })
})

// ---- hand-made runs
const entry = (stage, unitId, names, extra = {}) => ({ stage, unitId, names, cached: false, ok: true, ms: 5, usage: { inputTokens: 100, outputTokens: 5, cost: 0.0002 }, cost: 0.0002, error: null, ...extra })
const BREAKERS = QUESTION_SET.breakers.map((b) => b.id)
const MAIN = QUESTION_SET.main.map((q) => q.id)
const breaker = (id, over = {}) => ({ id, judge0: 'fine', confirm: null, judge: 'fine', outcome: 'nothing', ...over })
const pair = (id, over = {}) => ({ id, pair0: 'pass', confirm: null, judge: 'fine', outcome: 'nothing', ...over })
const fullRun = (over = {}) => ({
  status: 'done', judge: 'luna', route: 'openrouter', version: 'v1', screenId: 'screen',
  stages: ['J-0', 'J-1', 'J-2', 'J-3', 'J-4'], breakerStopped: false, failure: null,
  breakers: BREAKERS.map((id) => breaker(id)),
  pairs: [pair('structure'), pair('focal_point', { pair0: 'unsure', judge0: 'unsure', confirm: { answers: [] }, judge: 'flags', outcome: 'perceptual' })],
  profile: [{ id: 'calm', verdict: 'yes' }, { id: 'typicality', verdict: 'unsure' }, { id: 'structure', verdict: 'yes' }],
  units: [{ unitId: 'u1', status: 'checked', checks: [{ id: 'balance', confirm: null, findings: [{ judge0: 'flags', judge: 'flags' }] }] }],
  findings: [{ checkId: 'balance', unitId: 'u1', asked: 'flags', outcome: 'confirmed' }],
  requests: 5, cached: 0, tokens: { input: 500, output: 25 }, ms: 2400,
  requestLog: [
    entry('J-1', null, BREAKERS), entry('J-2', null, [...MAIN, 'x']), entry('J-3', 'u1', ['balance', 'balance_applies']),
    entry('J-4', null, ['focal_point__r1', 'focal_point__r2']), entry('J-4', 'u1', ['balance__r1']),
  ],
  ...over,
})
const asObject = (list) => list.reduce((o, [r, f, n]) => ({ ...o, [`${r}|${f}`]: (o[`${r}|${f}`] ?? 0) + n }), {})
const runPart = (list) => asObject(list.filter(([r]) => r === 'J:run'))
const costOf = (usd, source = 'provider') => ({ ...judgeRunCost([]), usd, source })

describe('SRS-16 AC-11 FR-12.3: what one run adds', () => {
  it('SRS-16 AC-11 FR-12.3: a full run gives the exact J:run list', () => {
    const list = judgeRunCounts(fullRun(), costOf(0.001))
    expect(runPart(list)).toEqual({
      'J:run|runs': 1, 'J:run|runsLuna': 1, 'J:run|requests': 5, 'J:run|stageJ0': 1, 'J:run|stageJ1': 1, 'J:run|stageJ2': 1,
      'J:run|stageJ3': 1, 'J:run|stageJ4': 1, 'J:run|ms': 2400, 'J:run|tokensIn': 500, 'J:run|tokensOut': 25,
      'J:run|costMicro': 1000, 'J:run|costReportedRuns': 1,
    })
  })

  it('SRS-16 AC-11 FR-12.3: a breaker stop counts breakerStops and breakers, with no stageJ2', () => {
    const run = fullRun({
      stages: ['J-0', 'J-1'], breakerStopped: true, pairs: [], profile: [], units: [], findings: [],
      breakers: [breaker('overlap', { judge0: 'flags', judge: 'flags', outcome: 'breaker' }), breaker('clash', { outcome: 'nothing' })],
      requests: 1, requestLog: [entry('J-1', null, BREAKERS)],
    })
    const r = runPart(judgeRunCounts(run, costOf(0.0002)))
    expect(r).toMatchObject({ 'J:run|breakerStops': 1, 'J:run|breakers': 1, 'J:run|stageJ1': 1 })
    expect(r['J:run|stageJ2']).toBeUndefined()
    expect(r['J:run|noJ3']).toBeUndefined()
  })

  it('SRS-16 AC-11 FR-12.3: a failed run counts failures and the finished stages only', () => {
    const run = fullRun({ status: 'failed', stages: ['J-0', 'J-1'], failure: { stage: 'J-2' }, pairs: [], profile: [], units: [], findings: [], requests: 2,
      requestLog: [entry('J-1', null, BREAKERS), entry('J-2', null, MAIN, { ok: false, usage: null, error: { kind: 'http' } })] })
    const list = judgeRunCounts(run, costOf(0.0002))
    const r = runPart(list)
    expect(r['J:run|failures']).toBe(1)
    expect(r['J:run|stageJ1']).toBe(1)
    expect(r['J:run|stageJ2']).toBeUndefined()
    expect(asObject(list)['J:overlap|asked']).toBe(1)
    expect(asObject(list)['J:calm|asked']).toBeUndefined()
  })

  it('SRS-16 AC-11 FR-12.3: aborted and off give only J:run counts, with the requests and the cost', () => {
    for (const [status, field] of [['aborted', 'stopped'], ['off', 'switchedOff']]) {
      const list = judgeRunCounts(fullRun({ status }), costOf(0.0004, 'estimate'))
      expect(list.every(([r]) => r === 'J:run')).toBe(true)
      expect(runPart(list)).toMatchObject({ [`J:run|${field}`]: 1, 'J:run|requests': 5, 'J:run|costMicro': 400, 'J:run|costEstimatedRuns': 1 })
    }
  })

  it('SRS-16 AC-11 FR-12.3: a run with nothing flagged counts noJ3; a Jev run counts runsJev; an unknown cost counts costUnknownRuns', () => {
    const run = fullRun({ judge: 'jev', stages: ['J-0', 'J-1', 'J-2'], units: [], findings: [] })
    const r = runPart(judgeRunCounts(run, { ...judgeRunCost([U]) }))
    expect(r).toMatchObject({ 'J:run|noJ3': 1, 'J:run|runsJev': 1, 'J:run|costUnknownRuns': 1 })
    expect(r['J:run|runsLuna']).toBeUndefined()
    expect(r['J:run|costMicro']).toBeUndefined()
  })

  it('SRS-16 AC-11 FR-12.3: a cached run counts fromCache and no question', () => {
    const run = fullRun({ requests: 0, cached: 5, requestLog: fullRun().requestLog.map((e) => ({ ...e, cached: true, cost: 0, usage: null })) })
    const list = judgeRunCounts(run, judgeRunCost([]))
    expect(runPart(list)).toMatchObject({ 'J:run|fromCache': 1, 'J:run|cachedRequests': 5 })
    expect(list.filter(([r]) => r !== 'J:run')).toEqual([])
  })
})

describe('SRS-16 AC-11 FR-12.3: what one run adds per question', () => {
  const q = (list) => asObject(list.filter(([r]) => r !== 'J:run'))

  it('SRS-16 AC-11 FR-12.3: a breaker asked and fine is asked, signal and nothing', () => {
    const o = q(judgeRunCounts(fullRun(), costOf(0.001)))
    expect(o['J:overlap|asked']).toBe(1)
    expect(o['J:overlap|signal']).toBe(1)
    expect(o['J:overlap|oNothing']).toBe(1)
  })

  it('SRS-16 AC-11 FR-12.3: an unsure pair settled in J-4 is asked, signal absent, rechecked, settled, looks wrong; twins have no rule id', () => {
    const o = q(judgeRunCounts(fullRun(), costOf(0.001)))
    expect(o).toMatchObject({ 'J:focal_point|asked': 1, 'J:focal_point|rechecked': 1, 'J:focal_point|settled': 1, 'J:focal_point|oPerceptual': 1 })
    expect(o['J:focal_point|signal']).toBeUndefined()
    expect(Object.keys(o).some((k) => k.includes('__r') || k.includes('twin'))).toBe(false)
  })

  it('SRS-16 AC-11 FR-12.3: a pair still unsure after J-4 is rechecked without settled and counts unsure', () => {
    const run = fullRun({ pairs: [pair('focal_point', { pair0: 'unsure', confirm: { answers: [] }, judge: 'unsure', outcome: 'unsureItem' })] })
    const o = q(judgeRunCounts(run, costOf(0)))
    expect(o).toMatchObject({ 'J:focal_point|rechecked': 1, 'J:focal_point|oUnsureItem': 1 })
    expect(o['J:focal_point|settled']).toBeUndefined()
  })

  it('SRS-16 AC-11 FR-12.3: calm is asked with a signal; typicality unsure is asked without; a check on two units counts asked 2 and its outcomes', () => {
    const run = fullRun({
      units: [
        { unitId: 'u1', status: 'checked', checks: [{ id: 'balance', confirm: null, findings: [{ judge0: 'flags', judge: 'flags' }] }] },
        { unitId: 'u2', status: 'checked', checks: [{ id: 'balance', confirm: null, findings: [{ judge0: 'fine', judge: 'fine' }] }] },
      ],
      findings: [
        { checkId: 'balance', unitId: 'u1', asked: 'flags', outcome: 'confirmed' },
        { checkId: 'balance', unitId: 'u2', asked: 'fine', outcome: 'probablyIntended' },
        { checkId: 'balance', unitId: 'u2', asked: 'notAsked', outcome: 'mathsOnly' },
      ],
      requestLog: [...fullRun().requestLog, entry('J-3', 'u2', ['balance'])],
    })
    const o = q(judgeRunCounts(run, costOf(0.001)))
    expect(o).toMatchObject({ 'J:calm|asked': 1, 'J:calm|signal': 1, 'J:typicality|asked': 1, 'J:balance|asked': 2, 'J:balance|signal': 2, 'J:balance|oConfirmed': 1, 'J:balance|oProbablyIntended': 1 })
    expect(o['J:typicality|signal']).toBeUndefined()
    expect(o['J:balance|oMathsOnly']).toBeUndefined()
  })

  it('SRS-16 AC-11 FR-12.3: a question served from the cache adds nothing', () => {
    const run = fullRun({ requestLog: fullRun().requestLog.map((e) => (e.stage === 'J-1' ? { ...e, cached: true, usage: null } : e)) })
    const o = q(judgeRunCounts(run, costOf(0.001)))
    expect(o['J:overlap|asked']).toBeUndefined()
    expect(o['J:calm|asked']).toBe(1)
  })

  it('SRS-16 AC-11 FR-12.3: an unknown id in a malformed run is not emitted; every amount is a positive integer in a known field', () => {
    const run = fullRun({ breakers: [breaker('not_a_question')], requestLog: [entry('J-1', null, ['not_a_question'])] })
    const list = judgeRunCounts(run, costOf(0.00123456))
    expect(list.some(([r]) => r.includes('not_a_question'))).toBe(false)
    for (const [r, f, n] of list) {
      expect(isJudgeRuleId(r)).toBe(true)
      expect(Number.isInteger(n) && n > 0).toBe(true)
      expect([...J_Q_FIELDS, ...J_RUN_FIELDS]).toContain(f)
      expect(r === 'J:run' || JUDGE_QUESTION_IDS.includes(r.slice(2))).toBe(true)
    }
  })
})

describe('SRS-16 AC-11 FR-12.3: fixed by the agent (R-6)', () => {
  const key = (fingerprint, outcome = 'perceptual') => judgementKey({ question: 'focal_point', unitId: 'screen', outcome, version: questionVersion('focal_point'), fingerprint }) // SRS-24 FR-9.10
  const open = () => new Map([['screen|focal_point', { key: key('fp1'), outcome: 'perceptual' }]])
  const run = (over = {}) => fullRun({ breakers: [], pairs: [pair('focal_point', { outcome: 'nothing' })], ...over })
  const args = (over = {}) => ({ screenId: 'screen', fingerprint: 'fp2', dismissed: {}, ...over })

  it('SRS-16 AC-11 FR-12.3: fixed when the look changed and the question now passes', () => {
    expect(fixedJudgements(open(), run(), args())).toEqual({ fixed: ['focal_point'], closed: ['screen|focal_point'] })
  })

  it('SRS-16 AC-11 FR-12.3: not fixed when the fingerprint is the same or a nonce, the item was cached, or the outcome is still perceptual', () => {
    expect(fixedJudgements(open(), run(), args({ fingerprint: 'fp1' }))).toEqual({ fixed: [], closed: [] })
    expect(fixedJudgements(open(), run(), args({ fingerprint: 'rabc' }))).toEqual({ fixed: [], closed: [] })
    const cached = run({ requestLog: run().requestLog.map((e) => ({ ...e, cached: true, usage: null })) })
    expect(fixedJudgements(open(), cached, args())).toEqual({ fixed: [], closed: [] })
    const still = run({ pairs: [pair('focal_point', { outcome: 'perceptual' })] })
    expect(fixedJudgements(open(), still, args())).toEqual({ fixed: [], closed: [] })
    expect(fixedJudgements(open(), run(), args({ screenId: 'other' }))).toEqual({ fixed: [], closed: [] })
  })

  it('SRS-24 AC-25: a run on an almost empty picture fixes nothing', () => {
    expect(fixedJudgements(open(), run({ notJudged: true }), args())).toEqual({ fixed: [], closed: [] })
  })

  it('SRS-24 FR-9.10: a finding question that was given and now reads fine is fixed; an unsure one is not', () => {
    const gave = () => new Map([['screen|stray', { key: judgementKey({ question: 'stray', unitId: 'screen', outcome: 'perceptual', version: questionVersion('stray'), fingerprint: 'fp1' }), outcome: 'perceptual' }]])
    const read = (judge) => fullRun({
      breakers: [], pairs: [], findingQuestions: [{ id: 'stray', judge, outcome: 'nothing' }],
      requestLog: [entry('J-1', null, ['stray'])],
    })
    expect(fixedJudgements(gave(), read('fine'), args())).toEqual({ fixed: ['stray'], closed: ['screen|stray'] })
    expect(fixedJudgements(gave(), read('unsure'), args()).fixed).toEqual([])
  })

  it('SRS-16 AC-11 FR-12.3: a dismissed key is only closed, never fixed', () => {
    const o = open()
    const d = { [o.get('screen|focal_point').key]: {} }
    expect(fixedJudgements(o, run(), args({ dismissed: d }))).toEqual({ fixed: [], closed: ['screen|focal_point'] })
  })
})

describe('SRS-16 AC-11 FR-12.3, FR-12.4: rows and report', () => {
  const counts = {
    'J:run': { judge: { runs: 2, runsLuna: 1, runsJev: 1, requests: 8, cachedRequests: 3, ms: 5000, costMicro: 1600, costEstimatedRuns: 1, costUnknownRuns: 1, stageJ1: 2, stageJ2: 2, stageJ3: 1, noJ3: 1, failures: 1 } },
    'J:balance': { judge: { asked: 4, signal: 3, suggested: 2, dismissedByAgent: 1, rechecked: 2, settled: 1, oConfirmed: 2, oNothing: 0 } },
    'J:overlap': { judge: { asked: 10, signal: 10, oNothing: 10 } },
    'J:focal_point': { judge: { asked: 5, signal: 4, fixedByAgent: 1, suggested: 1 } },
    'J:zzz_unknown': { judge: { asked: 1 } },
  }

  it('SRS-16 AC-11 FR-12.3: rows are in question-set order with their names; unknown ids come last; J:run is no row', () => {
    const rows = judgeLogRows(counts)
    expect(rows.map((r) => r.question)).toEqual(['overlap', 'focal_point', 'balance', 'zzz_unknown'])
    expect(rows.map((r) => r.name)).toEqual(['breaker: overlap', 'focal point', 'Balance (balance)', 'zzz_unknown'])
    expect(judgeQuestionLabel('calm')).toBe('calm')
  })

  it('SRS-16 AC-11 FR-12.4: shares are null on a zero divisor; the candidate floor is 50 asked or 50 given and over half', () => {
    expect(judgeShares({ asked: 4, signal: 3, suggested: 2, dismissedByAgent: 1, rechecked: 2, settled: 1 })).toEqual({ unsure: 0.25, dismissed: 0.5, settled: 0.5 })
    expect(judgeShares({ asked: 0 })).toEqual({ unsure: null, dismissed: null, settled: null })
    expect(dropCandidate({ asked: 49, signal: 0 })).toBe(false)
    expect(dropCandidate({ asked: 50, signal: 0 })).toBe(true)
    expect(dropCandidate({ asked: 50, signal: 25 })).toBe(false) // exactly half
    expect(dropCandidate({ asked: 50, signal: 24 })).toBe(true)
    expect(dropCandidate({ suggested: 49, dismissedByAgent: 49 })).toBe(false)
    expect(dropCandidate({ suggested: 50, dismissedByAgent: 26 })).toBe(true)
    expect(dropCandidate({ suggested: 50, dismissedByAgent: 25 })).toBe(false)
  })

  it('SRS-16 AC-11 FR-12.3: the run summary lines, plural, zero lines left out; null with no run', () => {
    expect(judgeRunSummary({})).toBeNull()
    const { lines } = judgeRunSummary(counts)
    expect(lines).toEqual([
      'Runs: 2 (Luna 1, Jev 1).',
      'Requests: 8, and 3 served from the cache.',
      'Stages reached: J-1 2, J-2 2, J-3 1, J-4 0. Runs with nothing to check in J-3: 1.',
      'Failed: 1. Stopped: 0. Switched off during the run: 0.',
      'Average time: 2.5 s.',
      'Cost: $0.0016, estimated for 1 run, unknown for 1 run.',
    ])
    const one = judgeRunSummary({ 'J:run': { judge: { runs: 1, runsLuna: 1, costMicro: 800, costEstimatedRuns: 2, costUnknownRuns: 3 } } })
    expect(one.lines).toEqual(['Runs: 1 (Luna 1, Jev 0).', 'Cost: $0.0008, estimated for 2 runs, unknown for 3 runs.'])
  })

  it('SRS-16 AC-11 FR-12.3: the report has every count, no outcomes with a zero, the candidate note, and nothing when nothing is counted', () => {
    const lines = judgeReportLines({ ...counts, 'J:overlap': { judge: { asked: 50, signal: 10, oNothing: 50 } } })
    expect(lines[0]).toMatch(/^ {2}Design judge runs: Runs: 2 /)
    const balance = lines.find((l) => l.includes('J:balance'))
    expect(balance).toBe('  J:balance Balance (balance): asked 4, signal 3, asked again 2, settled 1, given 2, fixed by the agent 0, dismissed by the agent 1, restored by you 0; outcomes: confirmed 2; unsure 25%, dismissed 50%')
    expect(balance).not.toMatch(/nothing 0|breaker 0/)
    expect(lines.find((l) => l.includes('J:overlap'))).toMatch(/; candidate to drop from the question set$/)
    expect(judgeReportLines({})).toEqual([])
  })
})

describe('SRS-24 AC-18 FR-8.1: the impact counts of a run', () => {
  const q = (unitId, rule, level, over = {}) => ({ unitId, rule, name: `impact_${rule.toLowerCase().replace('-', '')}`, level, warning: true, ...over })
  const impacts = [q('u1', 'B-3', 'high'), q('u1', 'B-1', 'medium', { warning: false }), q('u1', 'B-2', 'low'), q('u1', 'B-11', null)]
  const log = (over = {}) => [entry('J-3', 'u1', impacts.map((x) => x.name), over)]

  it('SRS-24 AC-18: one count per rule and level, not judged too', () => {
    expect(impactRunCounts({ status: 'done', impacts, requestLog: log() })).toEqual([
      ['B-3', 'warning', 'impactHigh', 1], ['B-1', 'hint', 'impactMedium', 1], ['B-2', 'warning', 'impactLow', 1], ['B-11', 'warning', 'impactNone', 1],
    ])
  })

  it('SRS-24 AC-18: a cached run, a failed request and a dead run count nothing', () => {
    expect(impactRunCounts({ status: 'done', impacts, requestLog: log({ cached: true }) })).toEqual([])
    expect(impactRunCounts({ status: 'done', impacts, requestLog: log({ ok: false }) })).toEqual([])
    for (const status of ['aborted', 'off']) expect(impactRunCounts({ status, impacts, requestLog: log() })).toEqual([])
    expect(impactRunCounts(undefined)).toEqual([])
  })
})

describe('SRS-24 AC-18 the counts of the first look (FR-8.3)', () => {
  const q = (list) => Object.fromEntries(list.filter(([r]) => r !== 'J:run' || true).map(([r, f, n]) => [`${r}|${f}`, n]))
  const look = (over = {}) => ({
    asked: true, blank: null, blankVerdict: 'no', wireframeVerdict: 'unsure', kind: 'form', mainAction: null,
    seen: ['has_field'], notSeen: ['has_button'], unclear: ['has_logo'], lines: ['Judged as: a form. Seen: form field.', 'No button is seen.'], ...over,
  })
  const row = (id, judge0, over = {}) => ({ id, judge0, judge: judge0, confirm: null, outcome: judge0 === 'flags' ? 'perceptual' : 'nothing', ...over })
  const run = (over = {}) => fullRun({
    breakers: [], pairs: [], findingQuestions: [row('stray', 'flags'), row('main_action', 'unsure')], firstLook: look(),
    requestLog: [entry('J-1', null, ['stray', 'main_action', 'blank'])], ...over,
  })

  it('SRS-24 AC-18: each count once for a first request answered now', () => {
    expect(firstLookCounts(run())).toEqual([
      ['J:stray', 'aYes', 1], ['J:main_action', 'aUnsure', 1], ['J:main_action=none', 'chosen', 1], ['J:blank', 'aFine', 1],
      ['J:wireframe', 'aUnsure', 1], ['J:screen_kind=form', 'chosen', 1], ['J:has_field', 'seen', 1], ['J:has_button', 'notSeen', 1],
      ['J:has_logo', 'unclear', 1], ['J:needs=has_button', 'lineShown', 1],
    ])
    const counted = q(judgeRunCounts(run(), costOf(0.001)))
    expect(counted).toMatchObject({ 'J:stray|asked': 1, 'J:stray|signal': 1, 'J:stray|oPerceptual': 1, 'J:main_action|asked': 1 })
    expect(judgeQuestionLabel('stray')).toBe('Something left behind')
  })

  it('SRS-24 AC-18: nothing from the cache, a stopped or a switched-off run; a line that was cut is not counted', () => {
    const cached = run({ requestLog: run().requestLog.map((e) => ({ ...e, cached: true })) })
    for (const r of [cached, run({ status: 'aborted' }), run({ status: 'off' }), run({ firstLook: null })]) expect(firstLookCounts(r)).toEqual([])
    expect(firstLookCounts(run({ firstLook: look({ lines: [] }) })).filter(([, f]) => f === 'lineShown')).toEqual([])
  })

  it('SRS-24 AC-18, AC-25: a run on an almost empty picture counts as such and not as one with nothing to check', () => {
    const c = q(judgeRunCounts(run({ notJudged: true, stages: ['J-0', 'J-1'] }), costOf(0.001)))
    expect(c['J:run|blankStops']).toBe(1)
    expect(c['J:run|noJ3']).toBeUndefined()
  })

  it('SRS-24 AC-18: the fields survive a merge and are in the report', () => {
    const counts = firstLookCounts(run()).reduce((acc, [rule, field, n]) => bump(acc, rule, 'judge', field, n), {})
    const both = mergeCounts(counts, counts)
    expect(both['J:has_field'].judge.seen).toBe(2)
    const report = judgeReportLines(both)
    expect(report).toContain('  First look:')
    expect(report).toContain('    J:has_button: not seen 2')
    expect(report).toContain('    J:screen_kind=form: chosen 2')
    expect(judgeLogRows(both)).toEqual([])
    expect(Object.keys(counts).every(isJudgeRuleId)).toBe(true)
    for (const [, field] of firstLookCounts(run())) expect(J_LOOK_FIELDS).toContain(field)
  })
})

describe('SRS-24 AC-18 FR-8.1: the counts of the follow-up', () => {
  const entry = (stage, names, over = {}) => ({ stage, unitId: null, names, cached: false, ok: true, ...over })
  const row = (id, detail, over = {}) => ({ id, outcome: 'perceptual', ...(detail ? { detail } : {}), ...over })
  const run = (over = {}) => ({
    status: 'done', judge: 'luna', stages: ['J-0', 'J-1', 'J-2', 'J-5'],
    requestLog: [entry('J-1', ['impact_overlap']), entry('J-2', ['impact_structure', 'impact_calm']), entry('J-5', ['cause_overlap'])],
    breakers: [row('overlap', { cause: 'parts_collide', place: { id: 'p' }, impact: 'high', sharper: true }, { outcome: 'breaker' })],
    pairs: [row('structure', { whole: true }), row('calm', null, { outcome: 'nothing' })],
    findingQuestions: [], followUp: { asked: ['overlap', 'structure'], steps: [{ kind: 'screen', ok: true, why: null }], zoom: { ok: true } },
    ...over,
  })
  const counts = (r) => followUpCounts(r).map(([rule, field]) => `${rule} ${field}`).sort()

  it('SRS-24 AC-18: each count once, per question; a row without a problem counts nothing', () => {
    expect(counts(run())).toEqual([
      'J:overlap causeKnown', 'J:overlap followed', 'J:overlap impactHigh', 'J:overlap placeKnown', 'J:overlap placeSharper',
      'J:structure followed', 'J:structure impactNone', 'J:structure placeKnown',
    ])
    for (const [, field] of followUpCounts(run())) expect([...J_FOLLOW_FIELDS, 'impactHigh', 'impactNone']).toContain(field)
  })

  it('SRS-24 AC-18: nothing from the cache, a stopped or switched off run or a failed J-5 request', () => {
    const cached = run({ requestLog: run().requestLog.map((e) => ({ ...e, cached: true })) })
    for (const r of [cached, run({ status: 'aborted' }), run({ status: 'off' }), null]) expect(followUpCounts(r)).toEqual([])
    const failed = run({
      requestLog: [entry('J-5', ['cause_overlap'], { ok: false })], breakers: [row('overlap', null, { outcome: 'breaker' })],
      followUp: { asked: ['overlap'], steps: [{ kind: 'screen', ok: false, why: 'failed' }], zoom: null },
    })
    expect(followUpCounts(failed)).toEqual([])
    expect(judgeRunCounts(failed).map(([, f]) => f)).toContain('followFailed')
  })

  it('SRS-24 AC-18 FR-8.2: stage J-5 and the zoom are counted, and the report names them', () => {
    const of = (r) => [...judgeRunCounts(r), ...followUpCounts(r)]
    expect(of(run()).map(([, f]) => f)).toEqual(expect.arrayContaining(['stageJ5', 'zooms']))
    expect(of(run({ followUp: { asked: [], steps: [], zoom: { ok: false } } })).map(([, f]) => f)).toContain('zoomFailed')
    const bumped = of(run()).reduce((acc, [rule, field, n]) => bump(acc, rule, 'judge', field, n), {})
    const merged = mergeCounts(bumped, bumped)
    expect(merged['J:overlap'].judge.placeSharper).toBe(2)
    const asked = bump(merged, 'J:overlap', 'judge', 'asked', 2)
    const report = judgeReportLines(asked).join('\n')
    expect(report).toContain('followed up 2, cause known 2, place known 2, placed closer 2; impact: high 2, medium 0, low 0, not judged 0')
    expect(report).toContain('Followed up: 2 runs, failed 0.')
    expect(report).toContain('Zoomed into a part: 2, failed 0.')
  })
})
