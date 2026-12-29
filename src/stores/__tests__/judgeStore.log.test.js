// @covers SRS-16 AC-11
// SRS-16 FR-12.1, FR-12.2, FR-12.3: one run is priced once (the ledger, the summary line, the tool result) and
// counted once (the log), for both channels. Every request goes to a fake decide; fetch is stubbed to throw
// and asserted never called.
import { installStorage } from '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

vi.mock('@/assets/agents/agents', () => ({ agents: [] }))
vi.mock('@/utils/streamingMessageUtils', () => ({ StreamHandler: class {} }))
// SRS-20 FR-7: this test is about the log, not pictures
vi.mock('@/utils/guardrailPicture', async (orig) => ({ ...(await orig()), guardrailPictureFor: async () => ({}) }))

const store = await import('@/stores/beautyLintStore')
const settings = await import('@/stores/settingsStore')
const G = await import('@/stores/guardrailRoutingStore')
const { setType } = await import('./guardrailsTestKit')
const J = await import('@/stores/judgeStore')
const { $activeConversationId } = await import('@/stores/activeConversationStore')
const { resetTurnBudget } = await import('@/stores/turnBudget')
const { $usageLedger, loadUsage, resetUsageStoreForTests } = await import('@/stores/usageStore')
await import('@/stores/agentsStore') // enters the tools/stores import cycle from the stores side
const R = await import('../beautyReview')
const { runBeautyJudge } = await import('@/assets/tools/judgeTools')
const { ClientQueryType } = await import('@/types/types')
const { ingestOpenrouterModels, resetPriceCacheForTests, PRICE_CACHE_KEY } = await import('@/utils/usagePricing')
const { JUDGE_QUESTION_IDS, J_RUN } = await import('@/utils/judgeLog')
const { rng, mapTree } = await import('@/plugin/__tests__/beautyFixtures')
const { createWorld, balanceFinding, choice, noul, noNetwork } = await import('./judgeWorld')

const DIRECTOR = { turnId: 1, outcome: 'done', userStopped: false, directorId: 'dir', directorCanDismiss: true }
const run = (input = { shapeId: 'A', medium: 'website' }, options) => runBeautyJudge(input, options)
const flagged = (extra = {}) => ({ balance: choice('heavy_left'), ...extra })
const ledger = () => $usageLedger.get().entries.filter((e) => e.kind === 'decision')
const judgeFile = () => store.$beautyLogView.get().file
const jrun = () => judgeFile()[J_RUN]?.judge ?? {}
let world
let fetchStub
let changes

const touch = () => { changes = { rootTurnId: R.rootTurnIdFor(1), active: false, pageId: 'p1', changedIds: ['a1'], createdIds: ['A'], parentIds: [], global: false, reasons: [], overflow: false } }
const setup = (opts = {}) => {
  world = createWorld({ store, J, settings, G }, { findings: { A: [balanceFinding('A')] }, fx: { answers: flagged() }, ...opts })
  return world
}
/** Change the usage a fake request reports (index = the number of requests sent so far). */
const patchUsage = (fn) => {
  const d = world.fx.deps.decide
  world.fx.deps.decide = async (a) => {
    const out = await d(a)
    return { ...out, usage: fn(out.usage, world.fx.calls.length - 1) }
  }
  J.__setJudgeDeps({ decide: world.fx.deps.decide, picture: world.fx.deps.picture, now: world.fx.deps.now, cache: world.fx.deps.cache })
  G.__setDecisionRoute(() => world.route)
}

/** A clean browser: no counts, ledger or given judgements from earlier in the test. */
const fresh = () => {
  installStorage()
  store.__resetBeautyLint()
  J.__resetJudgeStore()
  R.__resetBeautyReview()
  resetTurnBudget()
  resetUsageStoreForTests()
  resetPriceCacheForTests()
  $activeConversationId.set('conv1')
  loadUsage('conv1')
  store.__reloadBeautyFile('f1')
  touch()
  R.__setReviewTransport(async (type) => (type === ClientQueryType.GET_TURN_CHANGES ? { success: true, payload: changes } : { success: false }))
}

beforeEach(() => {
  fetchStub = noNetwork(vi)
  fresh()
  setup()
})
afterEach(() => {
  expect(fetchStub).not.toHaveBeenCalled()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  store.__resetBeautyLint()
  R.__resetBeautyReview()
  J.__resetJudgeStore()
})

describe('SRS-16 AC-11 FR-12.1, FR-12.2: one number everywhere', () => {
  it('SRS-16 AC-11 FR-12.1: reported costs: the summary line, the payload, the ledger entries and the log carry the same sum', async () => {
    const r = await run()
    const n = r.payload.requests
    expect(n).toBeGreaterThan(0)
    const entries = ledger()
    expect(entries).toHaveLength(n)
    for (const e of entries) expect(e).toMatchObject({ agentId: 'background', label: 'Design judge (Luna)', costSource: 'provider', kind: 'decision' })
    const sum = entries.reduce((t, e) => t + e.cost, 0)
    expect(r.payload.cost).toMatchObject({ source: 'provider', reported: expect.any(Number), unknown: 0 })
    expect(r.payload.cost.usd).toBeCloseTo(sum, 10)
    expect(r.message).toMatch(new RegExp(`, \\$${sum.toFixed(4).replace('.', '\\.')}$`))
    expect(jrun().costMicro).toBe(Math.round(r.payload.cost.usd * 1e6))
    expect(jrun().costReportedRuns).toBe(1)
  })

  it('SRS-16 AC-11 FR-12.1: one request without a cost makes the run "cost unknown" and counts costUnknownRuns', async () => {
    patchUsage((u, i) => (i === 1 ? { ...u, cost: null } : u))
    const r = await run()
    expect(r.message).toMatch(/, cost unknown$/)
    expect(r.payload.cost.source).toBe('unknown')
    expect(r.payload.cost.usd).toBeGreaterThan(0)
    expect(jrun()).toMatchObject({ costUnknownRuns: 1 })
    expect(jrun().costReportedRuns).toBeUndefined()
    expect(ledger().filter((e) => e.costSource === 'unknown')).toHaveLength(1)
  })

  it('SRS-16 AC-11 FR-12.1: the OpenAI route is estimated from the price list (about $...); a list without the model gives "cost unknown"; no request is made', async () => {
    world.route = { available: true, route: 'openai', needs: null }
    patchUsage((u) => ({ ...u, cost: null, model: 'gpt-6-luna', route: 'openai' }))
    ingestOpenrouterModels([{ id: 'openai/gpt-6-luna', pricing: { prompt: '0.0000001', completion: '0.0000005' } }], Date.now())
    const r = await run()
    expect(r.message).toMatch(/, about \$0\.\d{4}$/)
    expect(r.payload.cost.source).toBe('estimate')
    expect(jrun().costEstimatedRuns).toBe(1)
    expect(ledger().every((e) => e.costSource === 'estimate' && e.priceSource === 'openrouter-list')).toBe(true)

    fresh()
    setup()
    world.route = { available: true, route: 'openai', needs: null }
    patchUsage((u) => ({ ...u, cost: null, model: 'gpt-6-luna', route: 'openai' }))
    resetPriceCacheForTests()
    ingestOpenrouterModels([{ id: 'openai/gpt-5.4-mini', pricing: { prompt: '0.00000075', completion: '0.0000045' } }], Date.now())
    const u = await run()
    expect(u.message).toMatch(/, cost unknown$/)
    expect(jrun().costUnknownRuns).toBe(1)
    // fetchStub was never called: the list is fresh, so SRS-14 asks for nothing
  })

  it('SRS-16 AC-11 FR-12.1: a second run on the unchanged screen is served from the cache: no cost part, no new ledger entry', async () => {
    await run()
    const before = ledger().length
    resetTurnBudget()
    const again = await run()
    expect(again.message).toMatch(/^Design judge \(Luna\): 0 requests \(from the cache\), \d+ judgements?$/)
    expect(ledger()).toHaveLength(before)
    expect(jrun()).toMatchObject({ runs: 2, fromCache: 1 })
  })

  it('SRS-16 AC-11 FR-12.1: a failed request adds no ledger entry; the answered ones do', async () => {
    setup({ fx: { answers: flagged(), failOn: (c) => (c.stage === 'J-2' ? new Error('down') : null) } })
    const r = await run()
    expect(r.payload.failedAt).toBe('J-2')
    expect(ledger()).toHaveLength(1) // J-1 answered, J-2 failed
    expect(jrun()).toMatchObject({ failures: 1, requests: 2 })
  })

  it('SRS-16 AC-11 FR-12.1: a channel B run is tagged beauty-review; channel A is not', async () => {
    await run()
    expect(ledger().every((e) => !e.tag)).toBe(true)
    fresh()
    setup({ guardrails: { reviewAfterTurn: true }, provider: false })
    R.installBeautyReview()
    await R.beginSuggestionTurn({ turnId: 1, conversationId: 'conv1' })
    const rv = await R.endSuggestionTurn(DIRECTOR)
    expect(rv).not.toBeNull()
    const entries = ledger()
    expect(entries.length).toBeGreaterThan(0)
    expect(entries.every((e) => e.tag === 'beauty-review')).toBe(true)
  })
})

describe('SRS-16 AC-11 FR-12.3: the log after a run', () => {
  it('SRS-16 AC-11 FR-12.3: a beauty-judge run counts J:run (runs, requests, stages, ms, cost), each question asked, and what was given', async () => {
    const r = await run()
    expect(jrun()).toMatchObject({ runs: 1, runsLuna: 1, requests: r.payload.requests, stageJ0: 1, stageJ1: 1, stageJ2: 1 })
    expect(jrun().costMicro).toBeGreaterThan(0)
    const file = judgeFile()
    expect(file['J:overlap'].judge.asked).toBe(1)
    expect(file['J:balance'].judge).toMatchObject({ asked: 1, suggested: 1, oConfirmed: 1 })
    expect(store.$beautyLogView.get().total['J:run'].judge.runs).toBe(1)
  })

  it('SRS-16 AC-11 FR-12.3: a confirmed check counts suggested once, also when given twice in the conversation', async () => {
    await run()
    resetTurnBudget()
    world.fx.cache.clear?.()
    setup({ findings: { A: world.findings.A }, fx: { answers: flagged() } })
    await run()
    expect(judgeFile()['J:balance'].judge.suggested).toBe(1)
    expect(judgeFile()['J:balance'].judge.asked).toBe(2)
  })

  it('SRS-16 AC-11 FR-12.3: both channels count one run each; a refused call adds nothing', async () => {
    setType(settings, 'opinion', false)
    await run()
    setType(settings, 'opinion', true)
    await run({ shapeId: 'nope', medium: 'website' })
    world.otherPage.zz = { name: 'Shape', page: 'Landing' }
    await run({ shapeId: 'zz', medium: 'website' })
    world.route = { available: false, route: null, needs: 'openrouter' }
    await run()
    world.route = { available: true, route: 'openrouter', needs: null }
    await run(); await run()
    const limited = await run() // the third in a message
    expect(limited.payload.refused).toBe('limit')
    expect(jrun().runs).toBe(2)
    // channel B
    fresh()
    setup({ guardrails: { reviewAfterTurn: true }, provider: false })
    R.installBeautyReview()
    await R.beginSuggestionTurn({ turnId: 1, conversationId: 'conv1' })
    await R.endSuggestionTurn(DIRECTOR)
    expect(jrun().runs).toBe(1)
  })

  it('SRS-16 AC-11 FR-12.3: Stop and a switch-off count the run, its requests and its cost, and no question', async () => {
    setup({ fx: { manual: true, answers: flagged() } })
    const ac = new AbortController()
    const p = run(undefined, { abortSignal: ac.signal })
    await vi.waitFor(() => expect(world.fx.calls.length).toBe(1))
    world.fx.release(0)
    await vi.waitFor(() => expect(world.fx.calls.length).toBe(2))
    ac.abort()
    await p
    expect(jrun()).toMatchObject({ runs: 1, stopped: 1, requests: 2, costMicro: 200 })
    expect(Object.keys(judgeFile())).toEqual([J_RUN])

    fresh()
    setup({ fx: { manual: true, answers: flagged() } })
    const q = run()
    await vi.waitFor(() => expect(world.fx.calls.length).toBe(1))
    setType(settings, 'opinion', false)
    world.fx.release(0)
    await q
    expect(jrun()).toMatchObject({ runs: 1, switchedOff: 1, costMicro: 200 })
    expect(Object.keys(judgeFile())).toEqual([J_RUN])
  })

  it('SRS-16 AC-11 FR-12.3: dismissed, restored and fixed by the agent are counted under the question', async () => {
    setup({ findings: { A: [] }, fx: { answers: { focal_point: noul(0.1), focal_point_twin: noul(0.9) } } })
    const r = await run()
    const keys = [...r.payload.judgements.matchAll(/^- \[(j[0-9a-z]+)\]/gm)].map((m) => m[1])
    expect(keys.length).toBeGreaterThan(0)
    expect(judgeFile()['J:focal_point'].judge.suggested).toBe(1)
    expect(store.dismissSuggestion({ key: keys[0], reason: 'intended', conversationId: 'conv1' }).ok).toBe(true)
    expect(judgeFile()['J:focal_point'].judge.dismissedByAgent).toBe(1)
    store.restoreDismissed(keys[0])
    expect(judgeFile()['J:focal_point'].judge.restoredByUser).toBe(1)
    // given again after the restore; the design changes and the question now passes: fixed by the agent
    resetTurnBudget()
    world.fx.cache.clear?.()
    setup({ findings: { A: [] }, fx: { answers: { focal_point: noul(0.1), focal_point_twin: noul(0.9) } } })
    await run()
    expect(judgeFile()['J:focal_point'].judge.fixedByAgent).toBe(0)
    world.tree = mapTree(world.tree, (n) => (n.id === 'a1' ? { ...n, width: 77 } : n))
    resetTurnBudget()
    world.setFx({ answers: {} })
    await run()
    expect(judgeFile()['J:focal_point'].judge.fixedByAgent).toBe(1)
  })

  it('SRS-16 AC-11 FR-12.3: an unchanged tree is not "fixed"; a dismissed judgement is not "fixed"', async () => {
    setup({ findings: { A: [] }, fx: { answers: { focal_point: noul(0.1), focal_point_twin: noul(0.9) } } })
    const r = await run()
    resetTurnBudget()
    world.setFx({ answers: {} })
    await run()
    expect(judgeFile()['J:focal_point'].judge.fixedByAgent).toBe(0)

    fresh()
    setup({ findings: { A: [] }, fx: { answers: { focal_point: noul(0.1), focal_point_twin: noul(0.9) } } })
    const second = await run()
    const keys = [...second.payload.judgements.matchAll(/^- \[(j[0-9a-z]+)\]/gm)].map((m) => m[1])
    for (const k of keys) store.dismissSuggestion({ key: k, reason: 'ok', conversationId: 'conv1' })
    world.tree = mapTree(world.tree, (n) => (n.id === 'a1' ? { ...n, width: 55 } : n))
    resetTurnBudget()
    world.setFx({ answers: {} })
    await run()
    expect(judgeFile()['J:focal_point'].judge.fixedByAgent).toBe(0)
    expect(r.success).toBe(true)
  })

  it('SRS-16 AC-11 FR-12.3: after a reload the counts are back; "All files" holds the sum of two files; Reset clears them', async () => {
    await run()
    const asked = judgeFile()['J:overlap'].judge.asked
    store.__reloadBeautyFile('f1')
    expect(judgeFile()['J:overlap'].judge.asked).toBe(asked)
    store.__reloadBeautyFile('f2')
    expect(judgeFile()[J_RUN]).toBeUndefined()
    resetTurnBudget()
    world.fx.cache.clear?.()
    setup()
    await run()
    expect(jrun().runs).toBe(1)
    expect(store.$beautyLogView.get().total[J_RUN].judge.runs).toBe(2)
    store.resetLog()
    expect(judgeFile()).toEqual({})
    expect(store.$beautyLogView.get().total).toEqual({})
  })

  it('SRS-16 AC-11 FR-12.3: a failing log never breaks the run: the tool still answers', async () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota') })
    const r = await run()
    spy.mockRestore()
    expect(r.success).toBe(true)
    expect(r.payload.count).toBeGreaterThan(0)
    expect(r.message).toMatch(/^Design judge \(Luna\)/)
  })
})

const { QUESTION_SET } = await import('@/assets/judgeQuestions')
const LOOK_NAMES = [...QUESTION_SET.firstLook.picture, ...QUESTION_SET.firstLook.inventory].map((q) => q.id)
const LOOK_ID = new RegExp(`^((${LOOK_NAMES.join('|')})|(screen_kind|main_action|needs)=[a-z_]+)$`)

describe('SRS-16 AC-11 NFR-8 (SRS-15 NFR-8): the storage budget over 2,000 runs', () => {
  it('SRS-16 AC-11: only known rule ids and integer fields, the file stays small and does not grow after 200 runs, nothing else is written', async () => {
    const r = rng(7)
    const pick = (a) => a[Math.floor(r() * a.length)]
    const sets = [
      {}, flagged(), flagged({ focal_point: noul(0.1), focal_point_twin: noul(0.9) }),
      { overlap: noul(0.95) }, { balance: choice('heavy_left', 0.5), focal_point: noul(0.5), focal_point_twin: noul(0.5) },
      { calm: { type: 'score', score: 1.4, confidence: 0.9 }, structure: { type: 'score', score: 0.4, confidence: 0.9 }, structure_twin: noul(0.9) },
    ]
    let at200 = 0
    for (let i = 1; i <= 2000; i += 1) {
      resetTurnBudget()
      world.setFx({ answers: pick(sets), usage: undefined })
      if (r() < 0.2) patchUsage((u) => ({ ...u, cost: null }))
      await run({ shapeId: pick(['A', 'B']), medium: 'website' }, { toolCallId: `t${i}` })
      if (i === 200) at200 = localStorage.getItem('beautyLint:file:f1').length
    }
    const counts = JSON.parse(localStorage.getItem('beautyLint:file:f1')).counts
    for (const [rule, levels] of Object.entries(counts)) {
      // SRS-24 FR-8.3: the first look also counts its picture and inventory ids and the chosen options
      expect(rule === J_RUN || (rule.startsWith('J:') && (JUDGE_QUESTION_IDS.includes(rule.slice(2)) || LOOK_ID.test(rule.slice(2)))) || !rule.startsWith('J:'), rule).toBe(true)
      for (const c of Object.values(levels)) for (const n of Object.values(c)) expect(Number.isInteger(n)).toBe(true)
    }
    const stored = localStorage.getItem('beautyLint:file:f1')
    expect(stored.length).toBeLessThan(20000)
    expect(stored.length).toBeLessThanOrEqual(at200 * 1.2)
    expect(stored).not.toMatch(/AAAA|base64|Screen A|Screen B/)
    expect(jrun().runs).toBe(2000)
    const keys = Object.keys(JSON.parse(JSON.stringify(Object.fromEntries(Array.from({ length: localStorage.length }, (_, i) => [localStorage.key(i), 1])))))
    const allowed = (k) => k.startsWith('beautyLint:') || k.startsWith('usage_v1_') || k === PRICE_CACHE_KEY || k === 'guardrails'
    expect(keys.filter((k) => !allowed(k))).toEqual([])
  }, 120000)
})
