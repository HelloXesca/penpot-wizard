// @covers SRS-14 AC-9: the actions of specs/quint/srs14_session_cost.qnt run on the real recorder
// and store (src/utils/usageRecorder.js, src/stores/usageStore.js), with the model's seven
// invariants checked after every step. Bounds as in the model: 4 calls, 3 agents, costs 0..2.
import { installStorage } from './beautyMemoryStorage'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { UsageRecorder } from '@/utils/usageRecorder'
import {
  $usageLedger, $usageSummary, loadUsage, updateUsageEntry, resetUsageStoreForTests,
} from '@/stores/usageStore'
import { loadUsageFromStorage } from '@/utils/usageStorage'
import { summarizeUsage, hasKnownCost } from '@/utils/usageLedger'
import { ingestOpenrouterModels, resetPriceCacheForTests } from '@/utils/usagePricing'

const CONV = 'conv-model'
const CALLS = [0, 1, 2, 3]
const AGENTS = ['director', 'drawer', 'background']
const COSTS = [0, 1, 2]
const SEQUENCES = 1000
const STEPS = 30

function lcg(seed) {
  let s = seed >>> 0
  return (n) => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return (s >>> 16) % n // high bits: the low bits of an LCG cycle quickly
  }
}

const tokensFor = (k) => ({ inputTokens: k, outputTokens: 0, inputTokenDetails: {}, outputTokenDetails: {} })

function newWorld() {
  return {
    phase: CALLS.map(() => 0), // 0 not started, 1 running, 2 ended
    runner: CALLS.map(() => null),
    caller: CALLS.map(() => null),
    rec: CALLS.map(() => null),
    entryId: CALLS.map(() => null),
    witnessed: new Set(),
  }
}

/** The model's actions. Each returns false when its guard does not hold. */
const actions = {
  start(w, c, who, by) {
    if (w.phase[c] !== 0) return false
    if (!(who === by || (who === 1 && by === 0))) return false
    const rec = new UsageRecorder({ agentId: AGENTS[who], modelId: 'unit-model', conversationId: CONV, costKey: null, tag: null })
    rec.observe({ type: 'start-step' })
    w.phase[c] = 1
    w.runner[c] = AGENTS[who]
    w.caller[c] = AGENTS[by]
    w.rec[c] = rec
    w.entryId[c] = `${rec.streamId}:0`
    return true
  },
  finishStep(w, c, k, isEst) {
    if (w.phase[c] !== 1) return false
    w.rec[c].observe(isEst
      ? { type: 'finish-step', usage: tokensFor(k), response: { id: 'r' }, providerMetadata: { openai: {} } }
      : { type: 'finish-step', usage: tokensFor(1), response: { id: `gen-${c}` }, providerMetadata: { openrouter: { usage: { cost: k } } } })
    w.rec[c].observe({ type: 'finish' }) // the repeated total: must not add anything
    w.phase[c] = 2
    return true
  },
  stop(w, c) {
    if (w.phase[c] !== 1) return false
    w.rec[c].close({ aborted: true })
    w.phase[c] = 2
    return true
  },
  lateCost(w, c, k) {
    const e = $usageLedger.get().entries.find((x) => x.id === w.entryId[c])
    if (!e || e.costSource !== 'unknown') return false
    updateUsageEntry(CONV, e.id, { cost: k, costSource: 'lookup' })
    w.witnessed.add('late')
    return true
  },
  reload(w) {
    resetUsageStoreForTests() // the page goes away: running calls are cut
    loadUsage(CONV)
    CALLS.forEach((c) => { if (w.phase[c] === 1) { w.phase[c] = 2; w.rec[c] = null } })
    return true
  },
}

function checkInvariants(w) {
  const entries = $usageLedger.get().entries
  const s = $usageSummary.get()
  // inv_sessionIsSum (FR-5.2)
  expect(s.cost).toBeCloseTo(s.agents.reduce((n, a) => n + a.cost, 0), 9)
  // inv_matchesLedger (FR-2.3, FR-5.3, FR-6.2): shown totals = what the saved ledger adds up to
  const saved = summarizeUsage(loadUsageFromStorage(CONV)?.entries || [])
  expect(s.cost).toBeCloseTo(saved.cost, 9)
  expect(s.calls).toBe(saved.calls)
  for (const a of s.agents) expect(a.cost).toBeCloseTo(saved.agents.find((b) => b.agentId === a.agentId)?.cost ?? 0, 9)
  // inv_once (FR-2.3): each call at most one entry
  const ids = entries.map((e) => e.id)
  expect(new Set(ids).size).toBe(ids.length)
  expect(ids.length).toBeLessThanOrEqual(CALLS.length)
  // inv_attribution (FR-5.1)
  CALLS.forEach((c) => {
    const e = entries.find((x) => x.id === w.entryId[c])
    if (e) expect(e.agentId).toBe(w.runner[c])
  })
  // inv_noSilentGap (FR-2.4): every ended call has a settled entry
  CALLS.forEach((c) => {
    if (w.phase[c] !== 2) return
    const e = entries.find((x) => x.id === w.entryId[c])
    expect(e, `call ${c}`).toBeTruthy()
    expect(e.costSource).not.toBe('pending')
  })
  // inv_partialHonest (FR-7.1, FR-7.3)
  expect(s.partial).toBe(entries.some((e) => e.costSource === 'unknown'))
  // inv_estimateHonest (FR-3.4)
  expect(s.estimated).toBe(entries.some((e) => hasKnownCost(e) && e.costSource === 'estimate'))

  // witnesses
  if (entries.some((e) => { const c = w.entryId.indexOf(e.id); return c >= 0 && w.runner[c] !== w.caller[c] })) w.witnessed.add('delegated')
  if (s.partial && s.cost > 0) w.witnessed.add('partial')
  if (s.estimated) w.witnessed.add('estimate')
  if (w.witnessed.has('late') && !s.partial && entries.some((e) => e.costSource === 'lookup')) w.witnessed.add('lateCleared')
}

beforeEach(() => {
  installStorage()
  resetUsageStoreForTests()
  resetPriceCacheForTests()
  // One unit per input token, so an estimated call of k tokens costs k units, as in the model.
  ingestOpenrouterModels([{ id: 'openai/unit-model', pricing: { prompt: '1', completion: '0' } }], Date.now())
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

describe('SRS-14 AC-9: model-based test of the ledger', () => {
  it(`${SEQUENCES} random sequences of ${STEPS} steps keep the invariants`, () => {
    const seen = new Set()
    for (let seed = 7; seed < 7 + SEQUENCES; seed += 1) {
      const rnd = lcg(seed)
      installStorage()
      resetUsageStoreForTests()
      loadUsage(CONV)
      const w = newWorld()
      checkInvariants(w)
      for (let step = 0; step < STEPS; step += 1) {
        const c = rnd(CALLS.length)
        const pick = rnd(6)
        if (pick === 0) actions.start(w, c, rnd(3), rnd(3))
        else if (pick === 1) actions.finishStep(w, c, COSTS[rnd(3)], rnd(2) === 1)
        else if (pick === 2) actions.stop(w, c)
        else if (pick === 3) actions.lateCost(w, c, COSTS[rnd(3)])
        else if (pick === 4) actions.reload(w)
        else actions.start(w, c, 1, 0) // delegation, so it is not rare
        checkInvariants(w)
      }
      w.witnessed.forEach((x) => seen.add(x))
    }
    // the interesting states were reached (as the model's witnesses)
    expect([...seen].sort()).toEqual(['delegated', 'estimate', 'late', 'lateCleared', 'partial'])
  })
})
