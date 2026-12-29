// @covers SRS-20 AC-11
// SRS-20 FR-10.2, FR-10.3, FR-10.5: the judge-only key path is gone. A provider that is not in use is never checked,
// whatever the Opinion and Decisions settings say; a stored OpenRouter key is kept. The network is mocked.
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, beforeEach, vi } from 'vitest'

vi.mock('openai', () => ({
  default: class {
    constructor({ apiKey }) { this.apiKey = apiKey }
    get models() {
      const ok = this.apiKey.startsWith('good')
      return {
        list: async () => {
          if (!ok) { const e = new Error('401'); e.status = 401; throw e }
          return { data: [{ id: 'gpt-6-luna', created: 3 }, { id: 'gpt-image-2.6-flare', created: 2 }] }
        },
      }
    }
  },
}))

let fetchMock
import { emptyGuardrailsV2, withTypeOn } from '@/utils/guardrailSettings'
const settings = await import('@/stores/settingsStore')
const { judgeRoute } = await import('@/utils/decisionClient')
const {
  $primaryProvider, $imageProviderOverride, $modelCatalog, $levelModels, $selectedImageModel, $isValidatedOpenai,
  $isValidatedOpenrouter, $openaiApiKey, $openrouterApiKey, $openrouterError, $guardrailsV2,
  setProviderKey, checkProviderKey, checkApiKeys, setDecisionsEnabled, setDecisionModel, setImageProviderOverride,
} = settings

const routeFor = (judge) => judgeRoute({
  judge,
  primaryProvider: $primaryProvider.get(),
  keys: { openai: $openaiApiKey.get(), openrouter: $openrouterApiKey.get() },
  valid: { openai: $isValidatedOpenai.get(), openrouter: $isValidatedOpenrouter.get() },
})

beforeEach(() => {
  fetchMock = vi.fn(async (url, opts = {}) => {
    const ok = (opts.headers?.Authorization || '').startsWith('Bearer good')
    if (String(url).endsWith('/key')) return { ok, status: ok ? 200 : 401, json: async () => ({}) }
    return { ok: true, status: 200, json: async () => ({ data: [] }) }
  })
  globalThis.fetch = fetchMock
  $primaryProvider.set('openai'); $imageProviderOverride.set(''); $modelCatalog.set({})
  $levelModels.set({}); $selectedImageModel.set('')
  $openaiApiKey.set('good-oa'); $openrouterApiKey.set('')
  $isValidatedOpenai.set(true); $isValidatedOpenrouter.set(false)
  $guardrailsV2.set(emptyGuardrailsV2())
  setDecisionsEnabled(true)
})

const judgeOn = () => { $guardrailsV2.set(withTypeOn(emptyGuardrailsV2(), 'opinion', true)); setDecisionsEnabled(true); setDecisionModel('jev') }
const orRequests = () => fetchMock.mock.calls.filter(([u]) => String(u).includes('openrouter.ai'))

describe('SRS-20 AC-11 FR-10.2, FR-10.5: the judge-only key path is gone', () => {
  beforeEach(() => {
    judgeOn()
    setProviderKey('openrouter', 'good-or')
    fetchMock.mockClear()
  })

  it('SRS-20 AC-11 FR-10.2: checkApiKeys makes no OpenRouter request and leaves its state as it was', async () => {
    const before = { valid: $isValidatedOpenrouter.get(), error: $openrouterError.get() }
    await checkApiKeys()
    expect(orRequests()).toHaveLength(0)
    expect($isValidatedOpenrouter.get()).toBe(before.valid)
    expect($openrouterError.get()).toBe(before.error)
  })

  it('SRS-20 AC-11 FR-10.2: checkProviderKey(openrouter) is false with no request', async () => {
    expect(await checkProviderKey('openrouter')).toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('SRS-20 AC-11 FR-10.2: turning the Opinion type, Decisions or the decision model on and off starts no request', async () => {
    $guardrailsV2.set(withTypeOn($guardrailsV2.get(), 'opinion', false))
    setDecisionsEnabled(false)
    setDecisionModel('luna')
    $guardrailsV2.set(withTypeOn($guardrailsV2.get(), 'opinion', true))
    setDecisionsEnabled(true)
    setDecisionModel('jev')
    await Promise.resolve()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('SRS-20 AC-11 FR-10.5: the stored OpenRouter key is kept; judgeOnlyProvider no longer exists', () => {
    expect($openrouterApiKey.get()).toBe('good-or')
    expect(settings.judgeOnlyProvider).toBeUndefined()
  })

  it('SRS-20 AC-11 FR-10.2: an OpenRouter image override is a provider in use, so its key is checked as before', async () => {
    setImageProviderOverride('openrouter')
    expect(await checkProviderKey('openrouter')).toBe(true)
    expect(orRequests().length).toBeGreaterThan(0)
    expect($isValidatedOpenrouter.get()).toBe(true)
  })

  it('SRS-20 AC-11 FR-10.3: Jev on OpenAI is unavailable whatever the OpenRouter key says; Luna uses OpenAI', () => {
    $isValidatedOpenrouter.set(true)
    expect(routeFor('jev')).toMatchObject({ available: false, reason: 'no-route', message: 'Needs OpenRouter as your provider' })
    expect(routeFor('luna')).toMatchObject({ available: true, route: 'openai' })
  })
})
