// @covers SRS-14 AC-4, AC-8, AC-10: prices, the id mapping, the formulas and the price cache.
import { installStorage } from '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import {
  openaiPricesFromList,
  ingestOpenrouterModels,
  ensurePrices,
  getPriceCache,
  resetPriceCacheForTests,
  ratesFromOpenRouter,
  costFromRates,
  candidateIds,
  openaiTextRates,
  estimateOpenAITextCost,
  estimateOpenAIImageCost,
  PRICE_CACHE_KEY,
  PRICE_MAX_AGE_MS,
  OPENROUTER_MODELS_URL,
} from '../usagePricing'
import { CHECKED_ON, OPENAI_TEXT_PRICES, OPENAI_IMAGE_PRICES } from '@/assets/openaiPrices'

// A saved copy of OpenRouter's list entries (prices of 2026-12-19).
const LIST = [
  { id: 'openai/gpt-5.4-mini', pricing: { prompt: '0.00000075', completion: '0.0000045', input_cache_read: '0.000000075' } },
  {
    id: 'openai/gpt-6.3-astra',
    pricing: {
      prompt: '0.000008', completion: '0.00004', input_cache_read: '0.0000004', input_cache_write: '0.00001',
      overrides: [{ min_prompt_tokens: 272000, prompt: '0.000016', completion: '0.00006', input_cache_read: '0.0000008', input_cache_write: '0.00002' }],
    },
  },
  { id: 'openai/gpt-4o', pricing: { prompt: '0.0000025', completion: '0.00001', input_cache_read: '0.00000125' } },
  { id: 'openai/gpt-6.3-astra:batch', pricing: { prompt: '0.000004', completion: '0.00002' } },
  { id: 'anthropic/some-model', pricing: { prompt: '0.000003', completion: '0.000015' } },
]
const NOW = Date.parse('2026-12-20T10:00:00Z')
const cacheOf = (list = LIST, fetchedAt = NOW) => ({ fetchedAt, prices: openaiPricesFromList(list) })

let storage
beforeEach(() => {
  storage = installStorage()
  resetPriceCacheForTests()
})

describe('SRS-14 AC-8: the price cache (FR-3.1)', () => {
  it('keeps only openai/ prices without a variant, keyed by the OpenAI id', () => {
    const prices = openaiPricesFromList(LIST)
    expect(Object.keys(prices).sort()).toEqual(['gpt-4o', 'gpt-5.4-mini', 'gpt-6.3-astra'])
  })

  it('fetches the public list without a key and saves it', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true, json: async () => ({ data: LIST }) }))
    await ensurePrices({ now: NOW, fetchImpl })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    const [url, init] = fetchImpl.mock.calls[0]
    expect(url).toBe(OPENROUTER_MODELS_URL)
    expect(init?.headers?.Authorization).toBeUndefined() // NFR-3: no key
    expect(JSON.parse(storage.getItem(PRICE_CACHE_KEY)).prices['gpt-5.4-mini']).toBeTruthy()
  })

  it('does not fetch again within the hour, and fetches after it', async () => {
    ingestOpenrouterModels(LIST, NOW)
    const fetchImpl = vi.fn(async () => ({ ok: true, json: async () => ({ data: LIST }) }))
    await ensurePrices({ now: NOW + PRICE_MAX_AGE_MS - 1, fetchImpl })
    expect(fetchImpl).not.toHaveBeenCalled()
    await ensurePrices({ now: NOW + PRICE_MAX_AGE_MS, fetchImpl })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('falls back to the saved copy, whatever its age, when the fetch fails', async () => {
    storage.setItem(PRICE_CACHE_KEY, JSON.stringify(cacheOf(LIST, NOW - 30 * 24 * 3600e3)))
    resetPriceCacheForTests()
    const fetchImpl = vi.fn(async () => { throw new Error('offline') })
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const cache = await ensurePrices({ now: NOW, fetchImpl })
    expect(cache.prices['gpt-4o']).toBeTruthy()
    expect(estimateOpenAITextCost('gpt-4o', { inputTokens: 1000, outputTokens: 0 }, getPriceCache()).cost).toBeCloseTo(0.0025, 10)
  })

  it('with no list and no saved copy, the general models are unknown', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: false, status: 503 }))
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    await ensurePrices({ now: NOW, fetchImpl })
    expect(estimateOpenAITextCost('gpt-5.4-mini', { inputTokens: 10, outputTokens: 10 }, getPriceCache())).toBeNull()
  })

  it('callers at the same time share one request', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true, json: async () => ({ data: LIST }) }))
    await Promise.all([ensurePrices({ now: NOW, fetchImpl }), ensurePrices({ now: NOW, fetchImpl })])
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })
})

describe('SRS-14 AC-4: the estimate (FR-3.2, FR-3.3)', () => {
  it('matches the worked example in FR-3.1 (gpt-5.4-mini)', () => {
    const est = estimateOpenAITextCost('gpt-5.4-mini', { inputTokens: 12000, cachedInputTokens: 8000, outputTokens: 800 }, cacheOf())
    expect(est.cost).toBeCloseTo(0.0072, 10)
    expect(est.priceSource).toBe('openrouter-list')
    expect(est.priceDate).toBe('2026-12-20')
  })

  it('prices cache writes and reasoning', () => {
    const rates = ratesFromOpenRouter({ prompt: '1', completion: '10', input_cache_read: '0.1', input_cache_write: '2', internal_reasoning: '20', request: '5' })
    // uncached 5×1 + cached 3×0.1 + write 2×2 + text out 4×10 + reasoning 1×20 + request 5
    expect(costFromRates(rates, { inputTokens: 10, cachedInputTokens: 3, cacheWriteTokens: 2, outputTokens: 5, reasoningTokens: 1 }))
      .toBeCloseTo(5 + 0.3 + 4 + 40 + 20 + 5, 10)
  })

  it('missing cache and reasoning rates fall back to the prompt and completion rates', () => {
    const rates = ratesFromOpenRouter({ prompt: '1', completion: '10' })
    expect(costFromRates(rates, { inputTokens: 10, cachedInputTokens: 4, outputTokens: 3, reasoningTokens: 2 })).toBe(10 + 30)
  })

  it('uses the long-context override from its threshold on', () => {
    const tokens = (inputTokens) => ({ inputTokens, outputTokens: 1000 })
    const below = estimateOpenAITextCost('gpt-6.3-astra', tokens(271999), cacheOf()).cost
    const at = estimateOpenAITextCost('gpt-6.3-astra', tokens(272000), cacheOf()).cost
    expect(below).toBeCloseTo(271999 * 8e-6 + 1000 * 40e-6, 8)
    expect(at).toBeCloseTo(272000 * 16e-6 + 1000 * 60e-6, 8)
  })

  it('maps dated ids to the bare id and never uses : variants', () => {
    expect(candidateIds('gpt-4o-2024-08-06')).toEqual(['gpt-4o-2024-08-06', 'gpt-4o'])
    expect(candidateIds('gpt-6.3-astra-20261211')).toEqual(['gpt-6.3-astra-20261211', 'gpt-6.3-astra'])
    expect(candidateIds('gpt-6.3-astra:batch')).toEqual([])
    expect(estimateOpenAITextCost('gpt-4o-2024-08-06', { inputTokens: 1e6, outputTokens: 0 }, cacheOf()).cost).toBeCloseTo(2.5, 10)
    expect(estimateOpenAITextCost('gpt-6.3-astra:batch', { inputTokens: 1e6 }, cacheOf())).toBeNull()
  })

  it('an unknown model is unknown', () => {
    expect(estimateOpenAITextCost('gpt-99-imaginary', { inputTokens: 5, outputTokens: 5 }, cacheOf())).toBeNull()
  })
})

describe('SRS-14 AC-10: the hardcoded OpenAI prices (FR-3.7, FR-3.8)', () => {
  it('the table was checked in the last 90 days', () => {
    const age = (Date.now() - Date.parse(`${CHECKED_ON}T00:00:00Z`)) / 86400e3
    // When this fails, read https://developers.openai.com/api/docs/pricing again and update the file.
    expect(age).toBeLessThan(90)
  })

  it('lookup order: OpenRouter list, then the table, then unknown', () => {
    const listHasIt = { fetchedAt: NOW, prices: { 'gpt-5-search-api': { prompt: '0.000001', completion: '0.000001' } } }
    expect(openaiTextRates('gpt-5-search-api', listHasIt).source).toBe('openrouter-list')
    expect(openaiTextRates('gpt-5-search-api', cacheOf()).source).toBe('openai-table')
    expect(openaiTextRates('gpt-5-search-api', null).source).toBe('openai-table')
    expect(openaiTextRates('nothing-like-this', cacheOf())).toBeNull()
  })

  it('a specialized model uses its table price, and its long-context price above 272K', () => {
    const short = estimateOpenAITextCost('gpt-6-cyber', { inputTokens: 200000, cachedInputTokens: 0, outputTokens: 1e6 }, null)
    expect(short.cost).toBeCloseTo(200000 * 20e-6 + 100, 6)
    expect(short.priceDate).toBe(CHECKED_ON)
    const long = estimateOpenAITextCost('gpt-6-cyber', { inputTokens: 300000, outputTokens: 0 }, null)
    expect(long.cost).toBeCloseTo(300000 * 40e-6, 8)
    const cached = estimateOpenAITextCost('chat-latest', { inputTokens: 1e6, cachedInputTokens: 1e6, outputTokens: 0 }, null)
    expect(cached.cost).toBeCloseTo(0.5, 10)
  })

  it('every table row has numeric prices', () => {
    for (const [id, row] of Object.entries(OPENAI_TEXT_PRICES)) {
      expect(typeof row.input, id).toBe('number')
      expect(typeof row.output, id).toBe('number')
    }
    for (const [id, row] of Object.entries(OPENAI_IMAGE_PRICES)) {
      expect(typeof row.imageOutput, id).toBe('number')
    }
  })

  it('an image call: input × text price + output × image output price', () => {
    const est = estimateOpenAIImageCost('gpt-image-2', { inputTokens: 50, outputTokens: 4000 })
    expect(est.cost).toBeCloseTo((50 * 5 + 4000 * 30) / 1e6, 12)
  })

  it('an image call without usage, or a shut-down model, is unknown', () => {
    expect(estimateOpenAIImageCost('gpt-image-2', undefined)).toBeNull()
    expect(estimateOpenAIImageCost('dall-e-3', { inputTokens: 1, outputTokens: 1 })).toBeNull()
  })
})
