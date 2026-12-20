// @covers SRS-16 AC-10
// SRS-16 FR-11.4: the OpenRouter key of a judge-only provider is checked with one request to the key
// endpoint; no list is fetched, no catalog or selection is written. The network is mocked.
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
const settings = await import('@/stores/settingsStore')
const { judgeRoute } = await import('@/utils/decisionClient')
const {
  $primaryProvider, $imageProviderOverride, $modelCatalog, $levelModels, $selectedImageModel, $isValidatedOpenai,
  $isValidatedOpenrouter, $openaiApiKey, $openrouterApiKey, $isConnected, $keyStatus, $openrouterError, $guardrails,
  GUARDRAILS_DEFAULTS, setProviderKey, checkProviderKey, setGuardrail, judgeOnlyProvider,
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
  $guardrails.set({ ...GUARDRAILS_DEFAULTS, rules: {} })
})

const judgeOn = () => $guardrails.set({ ...GUARDRAILS_DEFAULTS, judge: true, suggest: true, rules: {} })

describe('SRS-16 AC-10 FR-11.4: the key of a judge-only OpenRouter provider', () => {
  it('SRS-16 AC-10 FR-11.4: with the judge off, OpenRouter is not checked and nothing is requested (SRS-4 FR-3.1)', async () => {
    setProviderKey('openrouter', 'good-or')
    expect(judgeOnlyProvider('openrouter')).toBe(false)
    expect(await checkProviderKey('openrouter')).toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
    expect($isValidatedOpenrouter.get()).toBe(false)
  })

  it('SRS-16 AC-10 FR-11.4: with the judge on, a good key is validated with one /key request; no list, catalog or selection is touched', async () => {
    judgeOn()
    setProviderKey('openrouter', 'good-or')
    const connectedBefore = $isConnected.get()
    const levels = $levelModels.get()
    expect(judgeRouteAvailable('jev')).toBe(false)
    expect(await checkProviderKey('openrouter')).toBe(true)
    expect($isValidatedOpenrouter.get()).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(String(fetchMock.mock.calls[0][0])).toMatch(/\/key$/)
    expect($modelCatalog.get().openrouter).toBeUndefined()
    expect($levelModels.get()).toEqual(levels)
    expect($selectedImageModel.get()).toBe('')
    expect($isConnected.get()).toBe(connectedBefore)
    expect($keyStatus.get().openrouter).toBe('valid')
    expect(routeFor('jev')).toMatchObject({ available: true, route: 'openrouter' })
  })

  it('SRS-16 AC-10 FR-11.4: a rejected key is invalid, with the "rejected this key" text, and Jev says it needs an OpenRouter key', async () => {
    judgeOn()
    setProviderKey('openrouter', 'bad')
    expect(await checkProviderKey('openrouter')).toBe(false)
    expect($isValidatedOpenrouter.get()).toBe(false)
    expect($openrouterError.get()).toMatch(/rejected this key/)
    expect($keyStatus.get().openrouter).toBe('invalid')
    expect(routeFor('jev').message).toBe('Needs an OpenRouter key')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('SRS-16 AC-10 FR-11.4: with the master off nothing is checked; only OpenRouter can be judge-only', async () => {
    $guardrails.set({ ...GUARDRAILS_DEFAULTS, judge: true, suggest: false, rules: {} })
    setProviderKey('openrouter', 'good-or')
    expect(await checkProviderKey('openrouter')).toBe(false)
    judgeOn()
    $primaryProvider.set('openrouter')
    setProviderKey('openai', 'good-oa2')
    expect(judgeOnlyProvider('openai')).toBe(false)
    expect(await checkProviderKey('openai')).toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('SRS-16 AC-10 FR-11.4: a result for a key edited meanwhile is ignored; the judge turned off meanwhile writes nothing', async () => {
    judgeOn()
    let release
    fetchMock.mockImplementation(() => new Promise((resolve) => { release = () => resolve({ ok: true, status: 200, json: async () => ({}) }) }))
    setProviderKey('openrouter', 'good-1')
    const stale = checkProviderKey('openrouter')
    setProviderKey('openrouter', 'good-2')
    release()
    expect(await stale).toBe(false)
    expect($isValidatedOpenrouter.get()).toBe(false)
    expect($keyStatus.get().openrouter).not.toBe('checking')

    const off = checkProviderKey('openrouter')
    setGuardrail('judge', false)
    release()
    expect(await off).toBe(false)
    expect($isValidatedOpenrouter.get()).toBe(false)
    expect($openrouterError.get()).toBeNull()
  })

  it('SRS-16 AC-10 FR-11.4: editing a validated judge-only key makes it invalid at once, so Jev is unavailable until the next check', async () => {
    judgeOn()
    setProviderKey('openrouter', 'good-or')
    await checkProviderKey('openrouter')
    expect(routeFor('jev').available).toBe(true)
    setProviderKey('openrouter', 'good-or2')
    expect($isValidatedOpenrouter.get()).toBe(false)
    expect(routeFor('jev').available).toBe(false)
  })

  it('SRS-16 AC-10 FR-11.4: a network failure leaves the key invalid with the connection text', async () => {
    judgeOn()
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    setProviderKey('openrouter', 'good-or')
    expect(await checkProviderKey('openrouter')).toBe(false)
    expect($openrouterError.get()).toMatch(/Couldn't reach OpenRouter/)
  })
})

describe('SRS-16 AC-10 FR-11.4: when the key is checked', () => {
  it('SRS-16 AC-10 FR-11.4: checkApiKeys checks a stored judge-only key once with the judge on, and nothing with it off', async () => {
    setProviderKey('openrouter', 'good-or')
    await settings.checkApiKeys()
    expect(String(fetchMock.mock.calls.filter(([u]) => String(u).includes('openrouter')).length)).toBe('0')
    judgeOn()
    fetchMock.mockClear()
    await settings.checkApiKeys()
    const keyCalls = fetchMock.mock.calls.filter(([u]) => String(u).endsWith('/key'))
    expect(keyCalls).toHaveLength(1)
    expect($isValidatedOpenrouter.get()).toBe(true)
  })

  it('SRS-16 AC-10 FR-11.4: turning the judge on checks a stored unchecked or stale-valid key once; turning it off or on again with it already judge-only does not', async () => {
    setProviderKey('openrouter', 'good-or')
    $isValidatedOpenrouter.set(true) // stale
    setGuardrail('judge', true)
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    expect(String(fetchMock.mock.calls[0][0])).toMatch(/\/key$/)
    expect($modelCatalog.get().openrouter).toBeUndefined()
    setGuardrail('judge', true)
    setGuardrail('judge', false)
    await Promise.resolve()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

function judgeRouteAvailable(judge) { return routeFor(judge).available }
