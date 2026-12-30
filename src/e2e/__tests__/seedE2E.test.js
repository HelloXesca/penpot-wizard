import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('@/stores/settingsStore', async (importOriginal) => ({
  ...(await importOriginal()),
  checkApiKeys: vi.fn(async () => {}),
}))

import { seedE2ESettings } from '../seedE2E.js'
import {
  $openaiApiKey, $openrouterApiKey, $primaryProvider, $levelModels, $decisionModel, $guardrailsV2, checkApiKeys,
} from '@/stores/settingsStore'
import { opinionGateNow } from '@/stores/guardrailRoutingStore'
import { emptyGuardrailsV2 } from '@/utils/guardrailSettings'

const OA = 'sk-test-sentinel-not-a-key'
const OR = 'or-e2e-sentinel-not-a-key'
const VARS = [
  'VITE_E2E_OPENAI_KEY', 'VITE_E2E_OPENROUTER_KEY', 'VITE_E2E_PROVIDER', 'VITE_E2E_MODEL',
  'VITE_E2E_OPENAI_MODEL', 'VITE_E2E_OPENROUTER_MODEL', 'VITE_E2E_DECISION_MODEL',
]
const env = (values) => { for (const [k, v] of Object.entries(values)) vi.stubEnv(k, v) }
const levels = (m) => ({ ultra: m, high: m, medium: m, low: m })
const spies = () => ['log', 'info', 'warn', 'error', 'debug'].map((m) => vi.spyOn(console, m).mockImplementation(() => {}))

describe('seedE2ESettings', () => {
  let consoles
  beforeEach(() => {
    // every variable stubbed, so nothing is read from an env file
    for (const name of VARS) vi.stubEnv(name, '')
    $openaiApiKey.set('')
    $openrouterApiKey.set('')
    $primaryProvider.set('')
    $levelModels.set({})
    $decisionModel.set('luna')
    $guardrailsV2.set(emptyGuardrailsV2())
    vi.mocked(checkApiKeys).mockClear()
    consoles = spies()
  })
  afterEach(() => {
    expect(JSON.stringify(consoles.map((s) => s.mock.calls))).not.toContain('sentinel')
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  const nothingSeeded = () => {
    expect(seedE2ESettings()).toBe(false)
    expect($openaiApiKey.get()).toBe('')
    expect($openrouterApiKey.get()).toBe('')
    expect($primaryProvider.get()).toBe('')
    expect($levelModels.get()).toEqual({})
    expect(checkApiKeys).not.toHaveBeenCalled()
    for (const spy of consoles) expect(spy).not.toHaveBeenCalled()
  }

  it('SRS-7 FR-3: sets the OpenAI key and default model, logs without values', () => {
    env({ VITE_E2E_OPENAI_KEY: OA })
    expect(seedE2ESettings()).toBe(true)
    expect($openaiApiKey.get()).toBe(OA)
    expect($primaryProvider.get()).toBe('openai')
    expect($levelModels.get()).toEqual(levels('gpt-4o-mini'))
    expect(checkApiKeys).toHaveBeenCalledOnce()
    expect(consoles[0]).toHaveBeenCalledWith('E2E seed applied')
  })

  it('SRS-7 FR-3: uses VITE_E2E_OPENAI_MODEL, and VITE_E2E_MODEL before it', () => {
    env({ VITE_E2E_OPENAI_KEY: OA, VITE_E2E_OPENAI_MODEL: 'gpt-4.1-mini' })
    seedE2ESettings()
    expect($levelModels.get().low).toBe('gpt-4.1-mini')
    env({ VITE_E2E_MODEL: 'gpt-4.1' })
    seedE2ESettings()
    expect($levelModels.get().low).toBe('gpt-4.1')
  })

  it('SRS-3 L3 E2E: does nothing without a key', () => {
    nothingSeeded()
  })

  it('SRS-3 L3 E2E: seeds both keys, OpenAI first without a choice', () => {
    env({ VITE_E2E_OPENAI_KEY: OA, VITE_E2E_OPENROUTER_KEY: OR })
    expect(seedE2ESettings()).toBe(true)
    expect($openaiApiKey.get()).toBe(OA)
    expect($openrouterApiKey.get()).toBe(OR)
    expect($primaryProvider.get()).toBe('openai')
  })

  it('SRS-20 FR-9.4: seeds OpenRouter with its model and Jev', () => {
    env({
      VITE_E2E_OPENAI_KEY: OA, VITE_E2E_OPENROUTER_KEY: OR, VITE_E2E_PROVIDER: 'openrouter',
      VITE_E2E_OPENROUTER_MODEL: 'vendor/model', VITE_E2E_DECISION_MODEL: 'jev',
    })
    expect(seedE2ESettings()).toBe(true)
    expect($primaryProvider.get()).toBe('openrouter')
    expect($levelModels.get()).toEqual(levels('vendor/model'))
    expect($decisionModel.get()).toBe('jev')
  })

  it('SRS-20 FR-9.4: Jev with OpenAI stays Luna', () => {
    env({ VITE_E2E_OPENAI_KEY: OA, VITE_E2E_DECISION_MODEL: 'jev' })
    seedE2ESettings()
    expect($decisionModel.get()).toBe('luna')
  })

  it('SRS-7 FR-3: an OpenRouter key alone picks OpenRouter and the level defaults', () => {
    env({ VITE_E2E_OPENROUTER_KEY: OR })
    $levelModels.set(levels('old-model'))
    expect(seedE2ESettings()).toBe(true)
    expect($primaryProvider.get()).toBe('openrouter')
    expect($openaiApiKey.get()).toBe('')
    expect($levelModels.get()).toEqual({})
  })

  it('SRS-3 L3 E2E: a provider without its key seeds nothing', () => {
    env({ VITE_E2E_OPENAI_KEY: OA, VITE_E2E_PROVIDER: 'openrouter' })
    nothingSeeded()
  })

  it('SRS-3 L3 E2E: an unknown provider seeds nothing', () => {
    env({ VITE_E2E_OPENAI_KEY: OA, VITE_E2E_PROVIDER: 'constructor' })
    nothingSeeded()
  })

  it.each(['example.com', 'localhost.evil.com', '127.0.0.1.nip.io', '0.0.0.0', ''])(
    'SRS-3 L3 E2E: seeds nothing on host "%s"',
    (hostname) => {
      env({ VITE_E2E_OPENAI_KEY: OA, VITE_E2E_OPENROUTER_KEY: OR })
      vi.stubGlobal('location', { hostname })
      nothingSeeded()
    },
  )

  it('SRS-3 L3 E2E: seeds on 127.0.0.1', () => {
    env({ VITE_E2E_OPENAI_KEY: OA })
    vi.stubGlobal('location', { hostname: '127.0.0.1' })
    expect(seedE2ESettings()).toBe(true)
  })

  it('SRS-20 FR-6.1: the judge is off after the seed', () => {
    env({ VITE_E2E_OPENAI_KEY: OA })
    seedE2ESettings()
    expect(opinionGateNow()).toEqual({ ok: false, reason: 'off' })
  })
})
