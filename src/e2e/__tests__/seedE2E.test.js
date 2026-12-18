import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('@/stores/settingsStore', async (importOriginal) => ({
  ...(await importOriginal()),
  checkApiKeys: vi.fn(async () => {}),
}))

import { seedE2ESettings } from '../seedE2E.js'
import { $openaiApiKey, $selectedLanguageModel, checkApiKeys } from '@/stores/settingsStore'

describe('seedE2ESettings', () => {
  beforeEach(() => {
    $openaiApiKey.set('')
    $selectedLanguageModel.set('')
    vi.mocked(checkApiKeys).mockClear()
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  it('sets key and default model, logs without values', () => {
    vi.stubEnv('VITE_E2E_OPENAI_KEY', 'sk-test-sentinel-not-a-key')
    vi.stubEnv('VITE_E2E_OPENAI_MODEL', '')
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    expect(seedE2ESettings()).toBe(true)
    expect($openaiApiKey.get()).toBe('sk-test-sentinel-not-a-key')
    expect($selectedLanguageModel.get()).toBe('gpt-4o-mini')
    expect(checkApiKeys).toHaveBeenCalledOnce()
    expect(log).toHaveBeenCalledWith('E2E seed applied')
    expect(JSON.stringify(log.mock.calls)).not.toContain('sentinel')
  })

  it('uses VITE_E2E_OPENAI_MODEL when given', () => {
    vi.stubEnv('VITE_E2E_OPENAI_KEY', 'sk-test-sentinel-not-a-key')
    vi.stubEnv('VITE_E2E_OPENAI_MODEL', 'gpt-4.1-mini')
    vi.spyOn(console, 'log').mockImplementation(() => {})
    seedE2ESettings()
    expect($selectedLanguageModel.get()).toBe('gpt-4.1-mini')
  })

  it('does nothing when the key is empty', () => {
    vi.stubEnv('VITE_E2E_OPENAI_KEY', '')
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    expect(seedE2ESettings()).toBe(false)
    expect($openaiApiKey.get()).toBe('')
    expect($selectedLanguageModel.get()).toBe('')
    expect(checkApiKeys).not.toHaveBeenCalled()
    expect(log).not.toHaveBeenCalled()
  })
})
