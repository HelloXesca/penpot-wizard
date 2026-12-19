// SRS-7 AC-5, AC-6: level models in the settings store (no network: the catalog is set directly).
import { describe, it, expect, beforeEach } from 'vitest'

const store = await import('@/stores/settingsStore')
const {
  $primaryProvider, $modelCatalog, $isValidatedOpenai, $openaiApiKey,
  $levelModels, $levelModelIds, $intelligenceLevel, $isConnected,
  setLevelModel, setIntelligenceLevel, resetIntelligenceLevel, getLevelModelId,
  setProviderKey, choosePrimaryProvider, migrateTextModelToLevels,
} = store

const TEXT = ['gpt-6-luna', 'gpt-6.1-terra', 'gpt-6.3-sol', 'gpt-6.3-astra', 'gpt-5.5']
  .map((id) => ({ id, name: id, provider: 'openai' }))

function connect(text = TEXT) {
  $primaryProvider.set('openai')
  $openaiApiKey.set('good-key')
  $isValidatedOpenai.set(true)
  $modelCatalog.set({ openai: { text, image: [] } })
}

function memoryStorage(entries = {}) {
  const data = new Map(Object.entries(entries))
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
  }
}

beforeEach(() => {
  $primaryProvider.set(''); $modelCatalog.set({}); $isValidatedOpenai.set(false); $openaiApiKey.set('')
  $levelModels.set({}); resetIntelligenceLevel()
})

describe('SRS-7 AC-5: models per level in Settings (FR-2)', () => {
  it('AC-5: every level has its default once the list is there, and setup is complete (FR-5.1)', () => {
    expect($isConnected.get()).toBe(false)
    expect(getLevelModelId('ultra')).toBe('')
    connect()
    expect($isConnected.get()).toBe(true)
    expect($levelModelIds.get()).toEqual({
      ultra: 'gpt-6.3-astra', high: 'gpt-6.3-sol', medium: 'gpt-6.1-terra', low: 'gpt-6-luna',
    })
  })

  it('AC-5: an override is stored and used; "" goes back to the default (FR-2.2, FR-2.3)', () => {
    connect()
    setLevelModel('high', 'gpt-5.5')
    expect($levelModels.get()).toEqual({ high: 'gpt-5.5' })
    expect(getLevelModelId('high')).toBe('gpt-5.5')
    setLevelModel('high', '')
    expect($levelModels.get()).toEqual({})
    expect(getLevelModelId('high')).toBe('gpt-6.3-sol')
  })

  it('AC-5: models not in the list and unknown levels are refused (FR-2.3)', () => {
    connect()
    setLevelModel('high', 'openai/gpt-6.3-sol')
    setLevelModel('max', 'gpt-5.5')
    expect($levelModels.get()).toEqual({})
  })

  it('AC-5: an override that left the list is kept but ignored, and comes back with it (FR-2.4, FR-3.3)', () => {
    connect()
    setLevelModel('ultra', 'gpt-5.5')
    connect(TEXT.filter((m) => m.id !== 'gpt-5.5'))
    expect($levelModels.get()).toEqual({ ultra: 'gpt-5.5' })
    expect(getLevelModelId('ultra')).toBe('gpt-6.3-astra')
    connect()
    expect(getLevelModelId('ultra')).toBe('gpt-5.5')
  })

  it('AC-5: a new key or another provider clears the overrides (SRS-4 FR-1.4, FR-2.4)', () => {
    connect()
    setLevelModel('low', 'gpt-5.5')
    setProviderKey('openai', 'other-key')
    expect($levelModels.get()).toEqual({})
    connect()
    setLevelModel('low', 'gpt-5.5')
    choosePrimaryProvider('openrouter')
    expect($levelModels.get()).toEqual({})
  })
})

describe('SRS-7 AC-1 (store part): the level of the next message (FR-1.3)', () => {
  it('AC-1: starts at Low, takes known levels only, and resets to Low', () => {
    expect($intelligenceLevel.get()).toBe('low')
    setIntelligenceLevel('ultra')
    expect($intelligenceLevel.get()).toBe('ultra')
    setIntelligenceLevel('max')
    expect($intelligenceLevel.get()).toBe('ultra')
    connect()
    expect(getLevelModelId()).toBe('gpt-6.3-astra')
    resetIntelligenceLevel()
    expect($intelligenceLevel.get()).toBe('low')
  })
})

describe('SRS-7 AC-6: migration of the stored text model (FR-5.2)', () => {
  it('AC-6: a chosen model becomes the Low override and the old key is removed', () => {
    connect()
    const ls = memoryStorage({ selectedLanguageModel: 'gpt-5.5', openaiApiKey: 'good-key' })
    expect(migrateTextModelToLevels(ls)).toBe(true)
    expect($levelModels.get()).toEqual({ low: 'gpt-5.5' })
    expect(ls.getItem('selectedLanguageModel')).toBeNull()
    expect(ls.getItem('openaiApiKey')).toBe('good-key')
    expect(migrateTextModelToLevels(ls)).toBe(false) // nothing left to migrate
  })

  it('AC-6: the old default gives no override; existing overrides are not replaced', () => {
    connect()
    expect(migrateTextModelToLevels(memoryStorage({ selectedLanguageModel: 'gpt-6-luna' }))).toBe(true)
    expect($levelModels.get()).toEqual({})
    setLevelModel('high', 'gpt-5.5')
    migrateTextModelToLevels(memoryStorage({ selectedLanguageModel: 'gpt-5.5' }))
    expect($levelModels.get()).toEqual({ high: 'gpt-5.5' })
  })
})
