// SRS-15 AC-18 (review) model: seeded random traces of the actions of specs/quint/srs15_guardrails.qnt
// (userSend, agentEdit, userEdit, stopTurn, checkLayout (channel A), beautyCheck (channel C, every
// finding, FR-21.11), agentDismiss, turnEnd, reviewEnd (channel B), toggle, userRestore) replayed against the real review code, end to end through the plugin's touched-shape
// tracker: the agent's edits are real MODIFY_SHAPE requests through the gate of a fake Penpot, the
// user's edits change the fake directly. Covers FR-21.2, FR-21.3, FR-21.4, FR-21.5, FR-21.11, FR-22.3.
//
// Invariants checked after every step: inv_oneRound, inv_noReviewAfterStop, inv_noResend, and for
// every suggestion given (channel A, B or C) inv_respectToggles and inv_notDismissed, and for channels
// A and B inv_onlyNew and inv_onlyTouched (beauty-check is exempt). Non-vacuity: each guard of beautyReview.js (G_NO_CHAIN, G_STOPPED, G_NO_RESEND)
// switched off breaks the matching invariant. G_ONE_ROUND alone breaks nothing in the model's
// traces (the chain guard stops the second round first, as in section 10.4 of the SRS), so it has
// its own unit case below.
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, afterEach, vi } from 'vitest'

vi.mock('@/assets/agents/agents', () => ({ agents: [] }))
vi.mock('@/utils/streamingMessageUtils', () => ({ StreamHandler: class {} }))

const store = await import('@/stores/beautyLintStore')
const settings = await import('@/stores/settingsStore')
const { $activeConversationId } = await import('@/stores/activeConversationStore')
await import('@/stores/agentsStore')
const R = await import('../beautyReview')
const tools = await import('@/assets/tools/beautyTools')
const { dispatchClientQuery } = await import('@/plugin/dispatch')
const { createFakePenpot10 } = await import('@/plugin/api10/testing/fakePenpot10')
const { resetTurnState } = await import('@/plugin/api10/turnState')
const { ClientQueryType: T } = await import('@/types/types')
const { rng } = await import('@/plugin/__tests__/beautyFixtures')

const TRACES = 2000
const STEPS = 25
const RULES = ['B-1', 'B-2']
const KEYS = [0, 1, 2, 3]
const keyName = (k) => `k${k}`
const ruleOf = (k) => k % 2
const shapeOf = (k) => Math.floor(k / 2)

const ACTIONS = ['userSend', 'agentEdit', 'userEdit', 'stopTurn', 'checkLayout', 'beautyCheck', 'agentDismiss', 'turnEnd', 'reviewEnd', 'toggle', 'userRestore']

async function trace(seed, guards, stats) {
  const fake = createFakePenpot10()
  globalThis.penpot = fake.penpot
  resetTurnState()
  const root = fake.penpot.currentPage.root
  const shapes = [0, 1].map(() => {
    const s = fake.penpot.createRectangle()
    root.appendChild(s)
    return s
  })
  store.__resetBeautyLint()
  R.__resetBeautyReview()
  R.installBeautyReview()
  R.__setReviewGuards(guards)
  R.__setReviewTransport((type, payload) => (type === T.GET_TURN_CHANGES ? dispatchClientQuery(type, payload) : Promise.resolve({ success: false })))
  settings.$guardrails.set({ ...settings.GUARDRAILS_DEFAULTS, reviewAfterTurn: true, rules: {} })
  $activeConversationId.set('c')

  const r = rng(seed)
  const pick = (n) => Math.floor(r() * n)
  const w = {
    present: new Set(KEYS.filter(() => r() < 0.5)), baseline: new Set(), phase: 'idle', masterOn: true, rulesOn: new Set([0, 1]), reviewOn: true,
    reviews: 0, dismissed: new Set(), gave: new Set(), touched: new Set(), stopped: false, log: [], turnSeq: 0, rootTurn: 0,
  }
  const finding = (k) => ({
    key: keyName(k), rule: RULES[ruleOf(k)], level: 'warning', shapes: [{ id: shapes[shapeOf(k)].id, name: 'n' }],
    owner: { id: 'unit', name: 'U', role: 'card', path: ['Home', 'U'] }, measured: {}, message: 'm', fix: { shapeId: shapes[shapeOf(k)].id, text: 'f' },
  })
  store.setLintRunner(async (req) => ({
    requestId: req.requestId, scope: { kind: 'page', pageId: 'p1', pageName: 'Home' }, checked: 3,
    findings: [...w.present].sort().map(finding), units: [], truncated: false, dropped: 0, layout: 'ok', rules: req.rules,
  }))
  const dismissedKeys = () => new Set(Object.keys(store.$beautyFile.get().dismissed).map((k) => Number(k.slice(1))))
  const entry = (k, channel) => ({
    k, master: w.masterOn, ruleOn: w.rulesOn.has(ruleOf(k)), inBaseline: w.baseline.has(k), wasDismissed: dismissedKeys().has(k),
    touchedShape: w.touched.has(shapeOf(k)), channel, givenBefore: w.gave.has(k), afterStop: w.stopped,
  })
  const give = (keys, channel) => {
    const es = keys.map((k) => entry(k, channel))
    w.log.push(...es)
    for (const k of keys) w.gave.add(k)
  }
  const keysOf = (text) => [...String(text).matchAll(/^- \[k(\d+)\]/gm)].map((m) => Number(m[1]))
  const beginPlugin = (turnId, review = false) => dispatchClientQuery(T.TURN_BEGIN, { turnId, rootTurnId: R.rootTurnIdFor(w.rootTurn), review, label: 't' })
  const endPlugin = (turnId) => dispatchClientQuery(T.TURN_END, { turnId })
  let reviewTurnId = 0
  const director = (outcome, userStopped) => ({ turnId: w.rootTurn, outcome, userStopped, directorId: 'dir', directorCanDismiss: true })
  const afterEnd = async (rev, ended) => {
    await endPlugin(ended)
    if (!rev) { w.phase = 'idle'; return }
    stats.reviews += 1
    w.reviews += 1
    w.phase = 'review'
    reviewTurnId = ++w.turnSeq
    give(rev.keys.map((k) => Number(k.slice(1))), 'B')
    await beginPlugin(reviewTurnId, true)
  }

  const enabled = (a) => ({
    userSend: w.phase === 'idle',
    agentEdit: w.phase !== 'idle',
    userEdit: true,
    stopTurn: w.phase !== 'idle',
    checkLayout: w.phase !== 'idle',
    beautyCheck: w.phase !== 'idle',
    agentDismiss: w.phase !== 'idle' && w.gave.size > 0,
    turnEnd: w.phase === 'turn',
    reviewEnd: w.phase === 'review',
    toggle: true,
    userRestore: w.phase === 'idle' && dismissedKeys().size > 0,
  })[a]

  const violations = new Set()
  for (let i = 0; i < STEPS; i += 1) {
    const ok = ACTIONS.filter(enabled)
    const a = ok[pick(ok.length)]
    if (a === 'userSend') {
      w.baseline = new Set(w.present)
      w.phase = 'turn'; w.reviews = 0; w.gave = new Set(); w.touched = new Set(); w.stopped = false
      w.rootTurn = ++w.turnSeq
      await beginPlugin(w.rootTurn)
      await R.beginSuggestionTurn({ turnId: w.rootTurn, conversationId: 'c' })
    } else if (a === 'agentEdit') {
      const sh = pick(2)
      w.present = new Set([...w.present].filter((k) => shapeOf(k) !== sh))
      for (const k of KEYS) if (shapeOf(k) === sh && r() < 0.5) w.present.add(k)
      w.touched.add(sh)
      const res = await dispatchClientQuery(T.MODIFY_SHAPE, { shapeId: shapes[sh].id, propertiesToModify: { name: `n${i}` } })
      expect(res.success).toBe(true)
    } else if (a === 'userEdit') {
      w.present = new Set(KEYS.filter(() => r() < 0.5))
      shapes[pick(2)].x += 1 // by hand: it does not pass the gate
    } else if (a === 'stopTurn') {
      if (w.phase === 'turn') {
        const rev = await R.endSuggestionTurn(director('stopped', true))
        if (rev) R.commitReview({ turnId: w.rootTurn })
        w.stopped = true
        if (rev) { give(rev.keys.map((k) => Number(k.slice(1))), 'B'); stats.reviewsAfterStop += 1; w.reviews += 1 }
        await endPlugin(w.rootTurn)
      } else {
        await R.endReviewTurn({ turnId: w.rootTurn })
        w.stopped = true
        await endPlugin(reviewTurnId)
      }
      w.phase = 'idle'
    } else if (a === 'checkLayout') {
      const res = await tools.suggestionsFor({}, { experimental_context: { delegationChain: ['dir'] } })
      const given = keysOf(res.text)
      stats.channelA += given.length
      give(given, 'A')
    } else if (a === 'beautyCheck') {
      const res = await tools.runBeautyCheck({}, { experimental_context: { delegationChain: ['dir'] } })
      const given = keysOf(res.payload.suggestions)
      stats.channelC += given.length
      for (const k of given) if (w.baseline.has(k) || !w.touched.has(shapeOf(k))) stats.checkOlder += 1
      give(given, 'C')
    } else if (a === 'agentDismiss') {
      const k = [...w.gave][pick(w.gave.size)]
      expect(store.dismissSuggestion({ key: keyName(k), reason: 'r', conversationId: 'c' }).ok).toBe(true)
      w.dismissed.add(k)
    } else if (a === 'turnEnd') {
      const rev = await R.endSuggestionTurn(director('done', false))
      if (rev) R.commitReview({ turnId: w.rootTurn })
      await afterEnd(rev, w.rootTurn)
    } else if (a === 'reviewEnd') {
      const rev = await R.endReviewTurn({ turnId: w.rootTurn })
      if (rev) R.commitReview({ turnId: w.rootTurn })
      await afterEnd(rev, reviewTurnId)
    } else if (a === 'toggle') {
      w.masterOn = r() < 0.5
      w.rulesOn = new Set([0, 1].filter(() => r() < 0.5))
      w.reviewOn = r() < 0.5
      settings.setGuardrail('suggest', w.masterOn)
      settings.setGuardrail('reviewAfterTurn', w.reviewOn)
      RULES.forEach((id, n) => settings.setRuleSwitch(id, 'suggest', w.rulesOn.has(n)))
    } else if (a === 'userRestore') {
      const k = [...dismissedKeys()][0]
      store.restoreDismissed(keyName(k))
    }
    // invariants
    if (w.reviews > 1) violations.add('inv_oneRound')
    for (const e of w.log) {
      if (!(e.master && e.ruleOn)) violations.add('inv_respectToggles')
      if (e.inBaseline && e.channel !== 'C') violations.add('inv_onlyNew')
      if (e.wasDismissed) violations.add('inv_notDismissed')
      if (!e.touchedShape && e.channel !== 'C') violations.add('inv_onlyTouched')
      if (e.channel === 'B' && e.afterStop) violations.add('inv_noReviewAfterStop')
      if (e.channel === 'B' && e.givenBefore) violations.add('inv_noResend')
    }
    if (violations.size) break
  }
  delete globalThis.penpot
  return violations
}

async function sweep(guards, { n = TRACES, stopAtFirst = false } = {}) {
  const stats = { reviews: 0, reviewsAfterStop: 0, channelA: 0, channelC: 0, checkOlder: 0 }
  const all = new Set()
  let traces = 0
  for (let s = 1; s <= n; s += 1) {
    traces += 1
    for (const v of await trace(s, guards, stats)) all.add(v)
    if (stopAtFirst && all.size) break
  }
  return { violations: all, stats, traces }
}

afterEach(() => { delete globalThis.penpot })

describe('SRS-15 AC-18 review model', () => {
  it('SRS-15 AC-18 review model: 2,000 traces of 25 steps (seeds 1 to 2000) hold the seven invariants, and reviews and channel A and C suggestions happen', async () => {
    const { violations, stats, traces } = await sweep({})
    console.log(`review model: ${traces} traces of ${STEPS} steps, ${stats.reviews} reviews, ${stats.channelA} channel A suggestions, ${stats.channelC} channel C suggestions, ${stats.checkOlder} of them older`)
    expect([...violations]).toEqual([])
    expect(stats.reviews).toBeGreaterThan(50)
    expect(stats.channelA).toBeGreaterThan(50)
    expect(stats.channelC).toBeGreaterThan(50)
    expect(stats.checkOlder).toBeGreaterThan(0)
  }, 120000)

  it('SRS-15 AC-18 review model: non-vacuity, each guard switched off breaks its invariant', async () => {
    const nc = await sweep({ noChain: false }, { n: 20000, stopAtFirst: true })
    console.log(`noChain off: first violation after ${nc.traces} traces`)
    expect(nc.violations.has('inv_oneRound')).toBe(true)
    expect((await sweep({ stopped: false }, { n: 20000, stopAtFirst: true })).violations.has('inv_noReviewAfterStop')).toBe(true)
    expect((await sweep({ noResend: false }, { n: 20000, stopAtFirst: true })).violations.has('inv_noResend')).toBe(true)
  }, 120000)

  it('SRS-15 AC-18 review model: G_ONE_ROUND alone breaks nothing in the traces (the chain guard comes first)', async () => {
    const { violations } = await sweep({ oneRound: false }, { n: 500 })
    expect([...violations]).toEqual([])
  }, 120000)

  it('SRS-15 AC-18 G_ONE_ROUND: with the chain guard and the round counter both off, a second end of the same turn gives a second review', async () => {
    settings.$guardrails.set({ ...settings.GUARDRAILS_DEFAULTS, reviewAfterTurn: true, rules: {} })
    $activeConversationId.set('c')
    let present = []
    const f = (key, id) => ({ key, rule: 'B-1', level: 'warning', shapes: [{ id, name: 'n' }], owner: { id: 'u', path: [] }, measured: {}, message: 'm', fix: null })
    const run = async (guards) => {
      R.__resetBeautyReview(); store.__resetBeautyLint(); R.installBeautyReview()
      R.__setReviewTransport(async () => ({ success: true, payload: { rootTurnId: R.rootTurnIdFor(1), pageId: 'p1', changedIds: ['a', 'b'], createdIds: [], parentIds: [] } }))
      store.setLintRunner(async (req) => ({ requestId: req.requestId, scope: { kind: 'page', pageId: 'p1' }, checked: 1, findings: present, units: [], truncated: false, dropped: 0, layout: 'ok', rules: req.rules }))
      R.__setReviewGuards(guards)
      present = []
      await R.beginSuggestionTurn({ turnId: 1, conversationId: 'c' })
      present = [f('k1', 'a')]
      const args = { turnId: 1, outcome: 'done', userStopped: false, directorId: 'd', directorCanDismiss: true }
      const first = await R.endSuggestionTurn(args)
      R.commitReview({ turnId: 1 })
      present = [f('k1', 'a'), f('k2', 'b')]
      const second = await R.endSuggestionTurn(args)
      R.commitReview({ turnId: 1 })
      return [first, second]
    }
    const [a1, a2] = await run({})
    expect(a1).not.toBeNull()
    expect(a2).toBeNull()
    const [b1, b2] = await run({ noChain: false })
    expect(b1).not.toBeNull()
    expect(b2).toBeNull() // the round counter still stops it
    const [c1, c2] = await run({ noChain: false, oneRound: false })
    expect(c1).not.toBeNull()
    expect(c2).not.toBeNull()
  })
})
