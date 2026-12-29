// @covers SRS-16 AC-5
// Model-based test of the judge's two channels against the real judgeStore, beautyReview,
// beautyLintStore and turnBudget, with fake deps and no network. Maps to specs/quint/srs16_judge_cascade.qnt:
//   inv_runs         FR-5.4  at most 2 runs started between two userSend
//   inv_onlyTouched  FR-5.2  every request of a channel B run is about a screen holding a touched or created id;
//                            some channel A request is about an untouched screen (witness w_untouchedOnRequest)
//   inv_inTurn       FR-5.5  no request is launched after an abort, or for a run of an older message
//   inv_respectSwitch FR-11.2 judgeEnabled() was true at each launch; nothing is given while it is false
//   inv_notDismissed FR-9.5  no key is given while it is dismissed; after restore it can be given again
//   inv_oneJudge     FR-2.3  every request of a run has the judge that was set when the run started
// Bounds: 300 seeds x 14 steps. A passing bounded check is evidence, not proof.
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest'

// SRS-20 FR-7: these tests are not about pictures; the picture path would load lookAtTool and leave timers behind
vi.mock('@/utils/guardrailPicture', async (orig) => ({ ...(await orig()), guardrailPictureFor: async () => ({}) }))
vi.mock('@/assets/agents/agents', () => ({ agents: [] }))
vi.mock('@/utils/streamingMessageUtils', () => ({ StreamHandler: class {} }))

const store = await import('@/stores/beautyLintStore')
const settings = await import('@/stores/settingsStore')
const G = await import('@/stores/guardrailRoutingStore')
const { setType, setAll } = await import('./guardrailsTestKit')
const J = await import('@/stores/judgeStore')
const { $activeConversationId } = await import('@/stores/activeConversationStore')
const { resetTurnBudget, getTurnBudgetUse } = await import('@/stores/turnBudget')
await import('@/stores/agentsStore')
const R = await import('./../beautyReview')
const { runBeautyJudge } = await import('@/assets/tools/judgeTools')
const { ClientQueryType } = await import('@/types/types')
const { endJudgeWanted } = await import('@/utils/guardrailRouting')
const { createJudgeCache } = await import('@/utils/judgeCascade')
const { rng } = await import('@/plugin/__tests__/beautyFixtures')
const { createWorld, balanceFinding, warningFinding, choice, noul, noNetwork, keysOf, ownKeysOf } = await import('./judgeWorld')

const SEEDS = 300
const STEPS = 14
const DIRECTOR = { outcome: 'done', userStopped: false, directorId: 'dir', directorCanDismiss: true }
const SCREEN_IDS = { A: new Set(['A', 'a1', 'a-card', 'a-deep']), B: new Set(['B', 'b1']) }
const tick = () => new Promise((r) => setTimeout(r, 0))

let fetchStub
beforeEach(() => { fetchStub = noNetwork(vi) })
// nanostores unmounts a persistent store 1 s after its last read; let that happen before jsdom is torn down
afterAll(() => new Promise((r) => setTimeout(r, 1100)))
afterEach(() => {
  expect(fetchStub).not.toHaveBeenCalled()
  vi.unstubAllGlobals()
  store.__resetBeautyLint()
  R.__resetBeautyReview()
  J.__resetJudgeStore()
})

async function playSeed(seed, seen) {
  const rnd = rng(seed)
  const pick = (xs) => xs[Math.floor(rnd() * xs.length)]
  store.__resetBeautyLint()
  R.__resetBeautyReview()
  J.__resetJudgeStore()
  resetTurnBudget()
  $activeConversationId.set('conv1')
  const ghost = { turn: 0, runTurn: 0, channel: 'A', touchedAtStart: new Set(), judgeAtStart: null, launches: [], blocks: [], givenKeys: new Set(), ownBy: { A: new Set(), B: new Set() }, lintsAtSend: 0 }
  let changes = { rootTurnId: 'none', pageId: 'p1', changedIds: [], createdIds: [], parentIds: [], global: false, reasons: [], overflow: false }
  R.__setReviewTransport(async (type) => (type === ClientQueryType.GET_TURN_CHANGES ? { success: true, payload: changes } : { success: false }))
  const cache = createJudgeCache()
  const answers = pick([{ balance: choice('heavy_left') }, { balance: choice('heavy_left'), focal_point: noul(0.1), focal_point_twin: noul(0.9) }, {}])
  const log = (c) => {
    ghost.launches.push({
      channel: ghost.channel, screen: c.picture.base64.slice(4), touched: new Set(ghost.touchedAtStart), enabled: G.opinionRunsNow(),
      judge: c.judge, runJudge: ghost.judgeAtStart, aborted: c.signal.aborted, turn: ghost.turn, runTurn: ghost.runTurn,
    })
    return null
  }
  const world = createWorld({ store, J, settings, G }, {
    provider: false, guardrails: { reviewAfterTurn: true, judgeModel: pick(['jev', 'luna']) },
    findings: { A: [balanceFinding('A'), ...(rnd() < 0.5 ? [warningFinding('A')] : [])], B: [balanceFinding('B'), ...(rnd() < 0.5 ? [warningFinding('B')] : [])] },
    fx: { answers, cache, failOn: log },
  })
  R.installBeautyReview()
  const normalFx = () => world.setFx({ answers, cache, failOn: log })
  const snapTouched = () => { ghost.touchedAtStart = new Set([...changes.changedIds, ...changes.createdIds, ...changes.parentIds]) }
  const dismissedNow = () => new Set(Object.keys(store.$beautyFile.get().dismissed))

  const checkBlock = (text, dismissedBefore) => {
    for (const k of keysOf(text)) expect(dismissedBefore.has(k), `seed ${seed}: dismissed key ${k} given (inv_notDismissed)`).toBe(false)
  }
  const note = (text, channel, screen) => {
    for (const k of keysOf(text)) ghost.givenKeys.add(k)
    for (const k of ownKeysOf(text)) ghost.ownBy[screen].add(k)
    void channel
  }

  const actions = {
    async userSend() {
      ghost.turn += 1
      changes = { ...changes, rootTurnId: R.rootTurnIdFor(ghost.turn), changedIds: [], createdIds: [] }
      await R.beginSuggestionTurn({ turnId: ghost.turn, conversationId: 'conv1' })
      resetTurnBudget()
      ghost.lintsAtSend = world.lints.filter((l) => l.withTree && l.shapeIds).length
    },
    agentEdit() {
      changes = { ...changes, changedIds: ['a1', 'b1', 'a-deep'].filter(() => rnd() < 0.5), createdIds: ['A', 'B'].filter(() => rnd() < 0.4) }
    },
    toggle() {
      const k = pick(['opinion', 'end', 'send', 'request', 'model'])
      if (k === 'model') settings.$decisionModel.set(pick(['jev', 'luna']))
      else if (k === 'opinion') setType(settings, 'opinion', rnd() < 0.5)
      else setAll(settings, k, rnd() < 0.5, { type: 'opinion' })
    },
    async callTool() {
      ghost.channel = 'A'
      ghost.runTurn = ghost.turn
      snapTouched()
      ghost.judgeAtStart = settings.$decisionModel.get()
      const before = dismissedNow()
      const enabled = G.opinionRunsNow()
      const shape = pick(['A', 'B', 'a1', 'b1', 'a-deep'])
      const screen = shape.startsWith('a') || shape === 'A' ? 'A' : 'B'
      const launchedBefore = ghost.launches.length
      const r = await runBeautyJudge({ shapeId: shape, medium: 'website' }, {})
      expect(r.success).toBe(true)
      if (!enabled) { expect(r.payload.count, `seed ${seed}: given while off`).toBe(0); expect(ghost.launches.length).toBe(launchedBefore) }
      if (r.payload.refused === 'limit') seen.refusedThird += 1
      checkBlock(r.payload.judgements, before)
      note(r.payload.judgements, 'A', screen)
      const missing = [...before].filter((k) => ghost.ownBy[screen].has(k))
      // a key that was given for this screen and is dismissed now is not given again (the run itself was made)
      if (r.payload.status === 'done' && missing.length && missing.every((k) => !r.payload.judgements.includes(`[${k}]`))) seen.dismissedNotGiven += 1
    },
    async midRun() {
      ghost.channel = 'A'
      ghost.runTurn = ghost.turn
      snapTouched()
      ghost.judgeAtStart = settings.$decisionModel.get()
      const enabled = G.opinionRunsNow()
      world.setFx({ answers, manual: true, failOn: log })
      const ac = new AbortController()
      const launchedBefore = ghost.launches.length
      const p = runBeautyJudge({ shapeId: pick(['A', 'B']), medium: 'website' }, { abortSignal: ac.signal })
      let done = false
      p.then(() => { done = true })
      let released = 0
      const mid = pick(['abort', 'model', 'switch'])
      let did = false
      for (let i = 0; i < 400 && !done; i += 1) {
        await tick()
        if (!did && world.fx.calls.length > 0) {
          did = true
          if (mid === 'abort') { ac.abort(); seen.abortMid += 1 }
          else if (mid === 'model') settings.$decisionModel.set(settings.$decisionModel.get() === 'jev' ? 'luna' : 'jev')
          else setType(settings, 'opinion', false)
        }
        while (released < world.fx.calls.length) { world.fx.release(released); released += 1 }
      }
      const r = await p
      expect(r.success).toBe(true)
      if (!enabled) expect(world.fx.calls.length).toBe(0)
      for (const l of ghost.launches.slice(launchedBefore)) {
        expect(l.judge, `seed ${seed}: inv_oneJudge`).toBe(ghost.judgeAtStart)
        expect(l.aborted, `seed ${seed}: inv_inTurn`).toBe(false)
      }
      if (mid === 'switch' || mid === 'abort') expect(r.payload.count, `seed ${seed}: given after ${mid}`).toBe(0)
      normalFx()
    },
    async turnEnd() {
      ghost.channel = 'B'
      ghost.runTurn = ghost.turn
      snapTouched()
      ghost.judgeAtStart = settings.$decisionModel.get()
      const before = dismissedNow()
      const launchedBefore = ghost.launches.length
      const wasOn = G.opinionRunsNow() && endJudgeWanted(settings.$guardrailsV2.get())
      const r = await R.endSuggestionTurn({ ...DIRECTOR, turnId: ghost.turn })
      const mine = ghost.launches.slice(launchedBefore)
      if (!wasOn) expect(mine.length, `seed ${seed}: B run while off`).toBe(0)
      if (mine.length) seen.bRuns += 1
      if (r) {
        if (rnd() < 0.7) {
          R.commitReview({ turnId: ghost.turn })
          checkBlock(r.text, before)
          for (const s of ['A', 'B']) note(r.text, 'B', s)
        } else R.cancelReview({ turnId: ghost.turn })
      }
    },
    dismiss() {
      const keys = [...ghost.givenKeys]
      if (!keys.length) return
      const key = pick(keys)
      store.dismissSuggestion({ key, reason: 'r', conversationId: 'conv1' })
    },
    restore() {
      const keys = [...dismissedNow()]
      if (keys.length) store.restoreDismissed(pick(keys))
    },
  }

  const weights = ['userSend', 'agentEdit', 'agentEdit', 'toggle', 'callTool', 'callTool', 'midRun', 'turnEnd', 'turnEnd', 'dismiss', 'restore', 'userSend']
  await actions.userSend()
  await actions.agentEdit()
  for (let step = 0; step < STEPS; step += 1) {
    const name = pick(weights)
    await actions[name]()
    // inv_runs (FR-5.4): at most two runs started since the last userSend
    expect(getTurnBudgetUse().judgeRuns, `seed ${seed} step ${step}: inv_runs`).toBeLessThanOrEqual(2)
    expect(world.lints.filter((l) => l.withTree && l.shapeIds).length - ghost.lintsAtSend, `seed ${seed} step ${step}: inv_runs`).toBeLessThanOrEqual(2)
  }
  for (const l of ghost.launches) {
    // inv_respectSwitch (FR-11.2), inv_inTurn (FR-5.5)
    expect(l.enabled, `seed ${seed}: inv_respectSwitch`).toBe(true)
    expect(l.aborted, `seed ${seed}: inv_inTurn`).toBe(false)
    expect(l.turn, `seed ${seed}: inv_inTurn (run of an older message)`).toBe(l.runTurn)
    if (l.channel === 'B') {
      // inv_onlyTouched (FR-5.2)
      const ids = SCREEN_IDS[l.screen]
      expect([...l.touched].some((id) => ids.has(id)), `seed ${seed}: inv_onlyTouched on ${l.screen}`).toBe(true)
    } else if (![...l.touched].some((id) => SCREEN_IDS[l.screen].has(id))) seen.untouchedOnRequest += 1
  }
}

describe('SRS-16 AC-5 judge channels against the Quint model (FR-5.2, FR-5.4, FR-5.5, FR-9.5, FR-11.2, FR-2.3)', () => {
  it(`SRS-16 AC-5: ${SEEDS} seeds x ${STEPS} steps keep inv_runs, inv_onlyTouched, inv_inTurn, inv_respectSwitch, inv_notDismissed, inv_oneJudge`, async () => {
    const seen = { bRuns: 0, refusedThird: 0, dismissedNotGiven: 0, abortMid: 0, untouchedOnRequest: 0 }
    for (let seed = 1; seed <= SEEDS; seed += 1) await playSeed(seed, seen)
    // non-vacuity (each must be > 0): a channel B run, a refused third run, a dismissed key seen again by a run and not given,
    // an abort mid-run, and a channel A run on an untouched screen (w_untouchedOnRequest)
    expect(seen.bRuns).toBeGreaterThan(0)
    expect(seen.refusedThird).toBeGreaterThan(0)
    expect(seen.dismissedNotGiven).toBeGreaterThan(0)
    expect(seen.abortMid).toBeGreaterThan(0)
    expect(seen.untouchedOnRequest).toBeGreaterThan(0)
  }, 120000)
})
