// @covers SRS-14 AC-1, AC-2, AC-3, AC-5, AC-6, SRS-16 AC-11: from stream parts to ledger entries and totals.
import { installStorage } from '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { UsageRecorder, recordBackgroundTextCall, recordImageCall, recordDecisionCall, setLookupDepsForTests, LOOKUP_DELAYS_MS } from '../usageRecorder'
import { StreamHandler } from '../streamingMessageUtils'
import {
  $usageLedger, $usageSummary, loadUsage, recordUsage, resetUsageStoreForTests, setCostContext, markLive,
} from '@/stores/usageStore'
import { ingestOpenrouterModels, resetPriceCacheForTests, estimateOpenAITextCost, getPriceCache } from '../usagePricing'
import { $openrouterApiKey } from '@/stores/settingsStore'
import { loadUsageFromStorage } from '../usageStorage'
import { summarizeUsage, foldLedger, formatCost, MAX_ENTRIES } from '../usageLedger'
import { deleteConversationData } from '../messagesStorageUtils'

const CONV = 'conv-1'
const usage = (inputTokens, outputTokens, cached = 0, reasoning = 0) => ({
  inputTokens, outputTokens, totalTokens: inputTokens + outputTokens,
  inputTokenDetails: { noCacheTokens: inputTokens - cached, cacheReadTokens: cached, cacheWriteTokens: 0 },
  outputTokenDetails: { textTokens: outputTokens - reasoning, reasoningTokens: reasoning },
})
const orStep = (cost, id = 'gen-1') => ({
  type: 'finish-step', usage: usage(100, 20), response: { id },
  providerMetadata: { openrouter: { usage: cost === undefined ? {} : { cost } } },
})
const oaStep = (u = usage(12000, 800, 8000)) => ({ type: 'finish-step', usage: u, response: { id: 'resp_1' }, providerMetadata: { openai: {} } })
const start = { type: 'start-step' }

async function* parts(list, { throwAbort = false } = {}) {
  for (const p of list) yield p
  if (throwAbort) {
    const e = new Error('The operation was aborted')
    e.name = 'AbortError'
    throw e
  }
}

let storage
beforeEach(() => {
  storage = installStorage()
  resetUsageStoreForTests()
  resetPriceCacheForTests()
  ingestOpenrouterModels([
    { id: 'openai/gpt-5.4-mini', pricing: { prompt: '0.00000075', completion: '0.0000045', input_cache_read: '0.000000075' } },
  ], Date.now())
  loadUsage(CONV)
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

describe('SRS-14 AC-1: one entry per step (FR-1.1, FR-1.2, FR-2.3)', () => {
  it('an OpenRouter step records the reported cost and the generation id', () => {
    const r = new UsageRecorder({ agentId: 'director', modelId: 'anthropic/x', conversationId: CONV })
    r.observe(start)
    expect($usageLedger.get().entries[0].costSource).toBe('pending')
    expect($usageSummary.get().partial).toBe(false) // a running call is not "unknown"
    r.observe(orStep(0.0123))
    r.observe({ type: 'finish', totalUsage: usage(100, 20) }) // repeats the total: ignored
    r.close()
    const [e] = $usageLedger.get().entries
    expect($usageLedger.get().entries).toHaveLength(1)
    expect(e).toMatchObject({ agentId: 'director', modelId: 'anthropic/x', provider: 'openrouter', cost: 0.0123, costSource: 'provider', generationId: 'gen-1', inputTokens: 100, outputTokens: 20 })
  })

  it('an OpenAI step is estimated from the price list', () => {
    const r = new UsageRecorder({ agentId: 'director', modelId: 'gpt-5.4-mini', conversationId: CONV })
    r.observe(start)
    r.observe(oaStep())
    const [e] = $usageLedger.get().entries
    expect(e.costSource).toBe('estimate')
    expect(e.cost).toBeCloseTo(0.0072, 10)
    expect(e).toMatchObject({ cachedInputTokens: 8000, provider: 'openai', priceSource: 'openrouter-list' })
    expect($usageSummary.get().estimated).toBe(true)
  })

  it('several steps of one stream are several entries, through the StreamHandler', async () => {
    const r = new UsageRecorder({ agentId: 'director', modelId: 'x', conversationId: CONV })
    const h = new StreamHandler(parts([start, orStep(0.01, 'g1'), start, orStep(0.02, 'g2'), { type: 'finish' }]), 'parent-call', r)
    await h.handleStream()
    const s = $usageSummary.get()
    expect(s.calls).toBe(2)
    expect(s.cost).toBeCloseTo(0.03, 10)
    expect(s.partial).toBe(false)
  })

  it('carries the answer cost key and the review mark from the cost context (D-2)', () => {
    setCostContext({ costKey: 'cost_a', tag: 'beauty-review' })
    const r = new UsageRecorder({ agentId: 'drawer', conversationId: CONV })
    r.observe(orStep(0.5))
    expect($usageLedger.get().entries[0]).toMatchObject({ costKey: 'cost_a', tag: 'beauty-review' })
    expect($usageSummary.get().beautyReviewCost).toBeCloseTo(0.5, 10)
  })
})

describe('SRS-14 AC-2: a call counts for the agent that ran it (FR-5.1, FR-5.2)', () => {
  it('a specialist called by the director has its own row, and the total is the sum', () => {
    const director = new UsageRecorder({ agentId: 'director', conversationId: CONV })
    director.observe(start)
    // the director's tool runs a specialist (queryAgent creates its own recorder with the specialist's id)
    const drawer = new UsageRecorder({ agentId: 'drawer', conversationId: CONV })
    drawer.observe(start)
    drawer.observe(orStep(0.2, 'g-d'))
    director.observe(orStep(0.1, 'g-p'))
    const s = $usageSummary.get()
    expect(s.agents.map((a) => [a.agentId, a.cost])).toEqual([['drawer', 0.2], ['director', 0.1]])
    expect(s.cost).toBeCloseTo(s.agents.reduce((n, a) => n + a.cost, 0), 12)
  })
})

describe('SRS-14 AC-3: a stopped stream (FR-2.4)', () => {
  it('a step that never finished is unknown, and the total is partial', async () => {
    const r = new UsageRecorder({ agentId: 'director', conversationId: CONV })
    const h = new StreamHandler(parts([start, orStep(0.01), start], { throwAbort: true }), 'parent-call', r)
    await expect(h.handleStream()).rejects.toThrow(/abort/)
    const s = $usageSummary.get()
    expect(s.calls).toBe(2)
    expect(s.unknownCalls).toBe(1)
    expect(s.partial).toBe(true)
    expect(formatCost(s.cost, s)).toBe('$0.01+')
  })

  it('a stream stopped before its first step still leaves an unknown entry', () => {
    const r = new UsageRecorder({ agentId: 'director', conversationId: CONV })
    r.observe({ type: 'abort' })
    r.close()
    expect($usageSummary.get()).toMatchObject({ calls: 1, unknownCalls: 1, partial: true })
  })

  it('an OpenAI model with no price is unknown', () => {
    const r = new UsageRecorder({ agentId: 'director', modelId: 'gpt-99-imaginary', conversationId: CONV })
    r.observe(oaStep(usage(10, 10)))
    expect($usageLedger.get().entries[0].costSource).toBe('unknown')
  })
})

describe('SRS-14 AC-5: the late cost of an OpenRouter call (FR-4)', () => {
  it('asks the generation endpoint, sets the cost and clears "partial"', async () => {
    $openrouterApiKey.set('sk-or-test')
    const timers = []
    const fetch = vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 404 })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ data: { total_cost: 0.0042 } }) })
    setLookupDepsForTests({ setTimeoutImpl: (fn, ms) => timers.push({ fn, ms }), fetch })
    const r = new UsageRecorder({ agentId: 'director', conversationId: CONV })
    r.observe(orStep(undefined, 'gen-late'))
    expect($usageSummary.get().partial).toBe(true)
    expect(timers.map((t) => t.ms)).toEqual([LOOKUP_DELAYS_MS[0]])
    await timers.shift().fn() // first try: not ready yet
    expect(timers.map((t) => t.ms)).toEqual([LOOKUP_DELAYS_MS[1]])
    await timers.shift().fn()
    expect(fetch.mock.calls[0][0]).toContain('generation?id=gen-late')
    expect(fetch.mock.calls[0][1].headers.Authorization).toBe('Bearer sk-or-test')
    expect($usageLedger.get().entries[0]).toMatchObject({ cost: 0.0042, costSource: 'lookup' })
    expect($usageSummary.get().partial).toBe(false)
    expect(timers).toHaveLength(0)
  })

  it('gives up after the third try', async () => {
    $openrouterApiKey.set('sk-or-test')
    const timers = []
    const fetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
    setLookupDepsForTests({ setTimeoutImpl: (fn, ms) => timers.push({ fn, ms }), fetch })
    new UsageRecorder({ agentId: 'director', conversationId: CONV }).observe(orStep(undefined, 'gen-x'))
    for (let i = 0; i < 3; i += 1) await timers.shift().fn()
    expect(fetch).toHaveBeenCalledTimes(3)
    expect(timers).toHaveLength(0)
    expect($usageSummary.get().partial).toBe(true)
  })
})

describe('SRS-14 AC-6: saving and reloading (FR-6)', () => {
  it('after a reload the totals are the same', () => {
    const r = new UsageRecorder({ agentId: 'director', conversationId: CONV })
    r.observe(orStep(0.25))
    const before = $usageSummary.get()
    resetUsageStoreForTests()
    loadUsage(CONV)
    expect($usageSummary.get().cost).toBe(before.cost)
    expect($usageSummary.get().calls).toBe(before.calls)
  })

  it('a call cut by a reload becomes unknown', () => {
    const r = new UsageRecorder({ agentId: 'director', conversationId: CONV })
    r.observe(start) // the page goes away here
    resetUsageStoreForTests()
    loadUsage(CONV)
    expect($usageSummary.get()).toMatchObject({ unknownCalls: 1, partial: true, runningCalls: 0 })
  })

  it('a conversation with messages from before SRS-14 is marked legacy', () => {
    storage.setItem('messages_v2_old', JSON.stringify([{ role: 'user', content: 'hi', timestamp: new Date().toISOString() }]))
    loadUsage('old')
    expect($usageLedger.get()).toMatchObject({ conversationId: 'old', legacy: true, entries: [] })
    loadUsage('brand-new')
    expect($usageLedger.get().legacy).toBe(false)
  })

  it('writes to the conversation the call started in, even after a switch', () => {
    const r = new UsageRecorder({ agentId: 'director', conversationId: CONV })
    r.observe(start)
    loadUsage('other')
    r.observe(orStep(0.3))
    expect($usageLedger.get().entries).toHaveLength(0)
    expect(loadUsageFromStorage(CONV).entries[0]).toMatchObject({ cost: 0.3, costSource: 'provider' })
  })

  it('deleting the conversation deletes its ledger', () => {
    new UsageRecorder({ agentId: 'director', conversationId: CONV }).observe(orStep(0.1))
    expect(loadUsageFromStorage(CONV)).not.toBeNull()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    deleteConversationData(CONV)
    expect(loadUsageFromStorage(CONV)).toBeNull()
  })
})

describe('SRS-14 FR-1.3, FR-1.5: background calls', () => {
  it('a title or summary is a Background entry, without the answer cost key', () => {
    setCostContext({ costKey: 'cost_a', tag: null })
    recordBackgroundTextCall({ conversationId: CONV, modelId: 'x', usage: usage(50, 10), providerMetadata: { openrouter: { usage: { cost: 0.001 } } }, response: { id: 'g' } })
    expect($usageLedger.get().entries[0]).toMatchObject({ agentId: 'background', cost: 0.001 })
    expect($usageLedger.get().entries[0].costKey).toBeUndefined()
  })

  it('images: OpenRouter reported, OpenAI estimated', () => {
    recordImageCall({ conversationId: CONV, modelId: 'google/img', provider: 'openrouter', usage: {}, reportedCost: 0.04, generationId: 'gen-i' })
    recordImageCall({ conversationId: CONV, modelId: 'gpt-image-2', provider: 'openai', usage: { inputTokens: 50, outputTokens: 4000 } })
    const [a, b] = $usageLedger.get().entries
    expect(a).toMatchObject({ agentId: 'background', kind: 'image', cost: 0.04, costSource: 'provider' })
    expect(b.cost).toBeCloseTo((50 * 5 + 4000 * 30) / 1e6, 12)
    expect(b.costSource).toBe('estimate')
  })
})

describe('SRS-14 FR-6.3, FR-7.1: folding and formats', () => {
  it('folding past the limit keeps the totals', () => {
    const entries = Array.from({ length: MAX_ENTRIES + 1 }, (_, i) => ({
      id: `e${i}`, agentId: i % 3 ? 'a' : 'b', cost: i % 7 ? 0.001 : null, costSource: i % 7 ? (i % 2 ? 'estimate' : 'provider') : 'unknown',
      inputTokens: 1, outputTokens: 2,
    }))
    const before = summarizeUsage(entries)
    const folded = foldLedger(entries)
    expect(folded.length).toBeLessThanOrEqual(MAX_ENTRIES)
    const after = summarizeUsage(folded)
    for (const k of ['cost', 'calls', 'unknownCalls', 'inputTokens', 'outputTokens', 'partial', 'estimated']) {
      if (k === 'cost') expect(after.cost).toBeCloseTo(before.cost, 9)
      else expect(after[k], k).toEqual(before[k])
    }
  })

  it('recordUsage folds when the ledger is full', () => {
    for (let i = 0; i <= MAX_ENTRIES; i += 1) recordUsage(CONV, { id: `e${i}`, agentId: 'a', cost: 0.001, costSource: 'provider' })
    expect($usageLedger.get().entries.length).toBeLessThanOrEqual(MAX_ENTRIES)
    expect($usageSummary.get().calls).toBe(MAX_ENTRIES + 1)
  })

  it('formats the header amounts', () => {
    expect(formatCost(0.42)).toBe('$0.42')
    expect(formatCost(0.004)).toBe('<$0.01')
    expect(formatCost(0.42, { estimated: true })).toBe('about $0.42')
    expect(formatCost(0.42, { estimated: true, compact: true })).toBe('~$0.42')
    expect(formatCost(0.42, { partial: true })).toBe('$0.42+')
    expect(formatCost(0.0072, { precise: true })).toBe('$0.0072')
  })

  it('a live pending entry is not settled to unknown on load', () => {
    markLive('live-1')
    recordUsage(CONV, { id: 'live-1', agentId: 'a', cost: null, costSource: 'pending' })
    resetUsageStoreForTests()
    markLive('live-1')
    loadUsage(CONV)
    expect($usageLedger.get().entries[0].costSource).toBe('pending')
  })
})

describe('SRS-16 AC-11 FR-12.1: one decision request is one ledger entry under Background', () => {
  const decUsage = (over = {}) => ({ inputTokens: 1800, outputTokens: 40, totalTokens: 1840, cost: 0.0003, generationId: 'gen-d1', model: 'typesafe/jev-1.14', route: 'openrouter', ...over })

  it('SRS-16 AC-11 FR-12.1: OpenRouter with a reported cost is a provider entry with the label, model, tokens and generation id, in the Background row', () => {
    const r = recordDecisionCall({ conversationId: CONV, id: 'judge_a_0', judge: 'jev', route: 'openrouter', usage: decUsage() })
    expect(r).toEqual({ cost: 0.0003, costSource: 'provider' })
    const entries = $usageLedger.get().entries
    expect(entries).toHaveLength(1)
    expect(entries[0]).toMatchObject({
      id: 'judge_a_0', agentId: 'background', kind: 'decision', label: 'Design judge (Jev)', modelId: 'typesafe/jev-1.14',
      provider: 'openrouter', inputTokens: 1800, outputTokens: 40, cost: 0.0003, costSource: 'provider', generationId: 'gen-d1',
    })
    expect(entries[0].costKey).toBeUndefined()
    const s = summarizeUsage(entries)
    expect(s.cost).toBeCloseTo(0.0003, 10)
    expect(s.agents.find((a) => a.agentId === 'background')).toMatchObject({ calls: 1 })
  })

  it('SRS-16 AC-11 FR-12.1: OpenRouter without a cost is unknown and a lookup is scheduled; the answer fills it in; without a generation id nothing is scheduled', async () => {
    $openrouterApiKey.set('sk-or-test')
    const timers = []
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ data: { total_cost: 0.0009 } }) })
    setLookupDepsForTests({ setTimeoutImpl: (fn, ms) => timers.push({ fn, ms }), fetch })
    const r = recordDecisionCall({ conversationId: CONV, id: 'judge_b_0', judge: 'jev', route: 'openrouter', usage: decUsage({ cost: null }), tag: 'beauty-review' })
    expect(r).toEqual({ cost: null, costSource: 'unknown' })
    expect($usageLedger.get().entries[0]).toMatchObject({ costSource: 'unknown', tag: 'beauty-review' })
    expect(timers.map((t) => t.ms)).toEqual([LOOKUP_DELAYS_MS[0]])
    await timers.shift().fn()
    expect($usageLedger.get().entries[0]).toMatchObject({ cost: 0.0009, costSource: 'lookup' })
    recordDecisionCall({ conversationId: CONV, id: 'judge_b_1', judge: 'jev', route: 'openrouter', usage: decUsage({ cost: null, generationId: null }) })
    expect(timers).toHaveLength(0)
  })

  it('SRS-16 AC-11 FR-12.1: OpenAI is priced with SRS-14 from the list; a list without the model and the shipped table give unknown; no tokens give unknown', () => {
    ingestOpenrouterModels([{ id: 'openai/gpt-6-luna', pricing: { prompt: '0.0000001', completion: '0.0000005' } }], Date.now())
    const u = decUsage({ model: 'gpt-6-luna', route: 'openai', cost: null, generationId: null })
    const r = recordDecisionCall({ conversationId: CONV, id: 'judge_c_0', judge: 'luna', route: 'openai', usage: u })
    const want = estimateOpenAITextCost('gpt-6-luna', { inputTokens: 1800, outputTokens: 40 }, getPriceCache())
    expect(r).toMatchObject({ cost: want.cost, costSource: 'estimate', priceSource: 'openrouter-list' })
    expect(r.cost).toBeCloseTo(1800 * 1e-7 + 40 * 5e-7, 10)
    expect($usageLedger.get().entries[0]).toMatchObject({ provider: 'openai', label: 'Design judge (Luna)', costSource: 'estimate' })
    // a list without the model: gpt-6-luna never matches the gpt-6-luna-healthcare row of the table
    resetPriceCacheForTests()
    ingestOpenrouterModels([{ id: 'openai/gpt-5.4-mini', pricing: { prompt: '0.00000075', completion: '0.0000045' } }], Date.now())
    expect(recordDecisionCall({ conversationId: CONV, id: 'judge_c_1', judge: 'luna', route: 'openai', usage: u })).toEqual({ cost: null, costSource: 'unknown' })
    expect(recordDecisionCall({ conversationId: CONV, id: 'judge_c_2', judge: 'luna', route: 'openai', usage: { ...u, inputTokens: 0, outputTokens: 0 } })).toEqual({ cost: null, costSource: 'unknown' })
  })

  it('SRS-16 AC-11 FR-12.1: an OpenAI entry priced with no list starts unknown and becomes an estimate when the list arrives', async () => {
    localStorage.removeItem('openrouter_prices_v1')
    resetPriceCacheForTests()
    const list = { data: [{ id: 'openai/gpt-6-luna', pricing: { prompt: '0.0000001', completion: '0.0000005' } }] }
    const fetchStub = vi.fn(async () => ({ ok: true, json: async () => list }))
    vi.stubGlobal('fetch', fetchStub)
    const u = decUsage({ model: 'gpt-6-luna', route: 'openai', cost: null, generationId: null })
    const r = recordDecisionCall({ conversationId: CONV, id: 'judge_e_0', judge: 'luna', route: 'openai', usage: u })
    expect(r).toEqual({ cost: null, costSource: 'unknown' })
    expect($usageLedger.get().entries[0].costSource).toBe('unknown')
    await vi.waitFor(() => expect($usageLedger.get().entries[0].costSource).toBe('estimate'))
    expect($usageLedger.get().entries[0]).toMatchObject({ priceSource: 'openrouter-list' })
    expect($usageLedger.get().entries[0].cost).toBeCloseTo(1800 * 1e-7 + 40 * 5e-7, 10)
    vi.unstubAllGlobals()
  })

  it('SRS-16 AC-11 FR-12.1: no conversation returns the cost and writes nothing; no usage is unknown; a throwing ledger never throws', () => {
    const r = recordDecisionCall({ conversationId: null, id: 'judge_d_0', judge: 'jev', route: 'openrouter', usage: decUsage() })
    expect(r).toEqual({ cost: 0.0003, costSource: 'provider' })
    expect($usageLedger.get().entries).toHaveLength(0)
    expect(recordDecisionCall({ conversationId: CONV, id: 'judge_d_1', judge: 'jev', route: 'openrouter', usage: null })).toEqual({ cost: null, costSource: 'unknown' })
    expect($usageLedger.get().entries[0]).toMatchObject({ inputTokens: 0, costSource: 'unknown', provider: 'openrouter' })
    const get = vi.spyOn($usageLedger, 'get').mockImplementation(() => { throw new Error('boom') })
    expect(recordDecisionCall({ conversationId: CONV, id: 'judge_d_2', judge: 'jev', route: 'openrouter', usage: decUsage() })).toEqual({ cost: null, costSource: 'unknown' })
    get.mockRestore()
  })
})
