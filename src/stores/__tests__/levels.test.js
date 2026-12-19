// SRS-7 AC-4, AC-6: intelligence levels, pure logic (src/stores/aiSetupLogic.js).
import { describe, it, expect } from 'vitest'
import {
  LEVELS,
  DEFAULT_LEVEL,
  newestTierModel,
  defaultModelForLevel,
  resolveLevelModel,
  resolveAllLevels,
  levelOverridesFromLegacy,
  levelOptionText,
} from '../aiSetupLogic'

const list = (...ids) => ids.map((id) => ({ id }))
const ALL = list('gpt-6-luna', 'gpt-6.1-terra', 'gpt-6.3-sol', 'gpt-6.2-sol', 'gpt-6.3-astra', 'gpt-5.5', 'gpt-image-2.6-flare')

describe('SRS-7 AC-4: default model per level (FR-3)', () => {
  it('AC-4: levels in display order, Low first by default (FR-1.2, FR-1.3)', () => {
    expect(LEVELS).toEqual(['ultra', 'high', 'medium', 'low'])
    expect(DEFAULT_LEVEL).toBe('low')
    expect(levelOptionText('high', 'gpt-6.3-sol')).toBe('High · Harder tasks, slower · gpt-6.3-sol')
    expect(levelOptionText('low', '')).toBe('Low · Quick edits, fastest, lowest cost')
  })

  it('AC-4: all tiers present: Low Luna, Medium Terra, High Sol, Ultra Astra (FR-3.1)', () => {
    expect(resolveAllLevels('openai', ALL, {})).toEqual({
      low: 'gpt-6-luna', medium: 'gpt-6.1-terra', high: 'gpt-6.3-sol', ultra: 'gpt-6.3-astra',
    })
  })

  it('AC-4: the newest version of a tier wins, whatever the list order', () => {
    expect(newestTierModel('openai', 'sol', list('gpt-6.2-sol', 'gpt-6.10-sol', 'gpt-6.3-sol', 'gpt-7-sol-mini'))).toBe('gpt-6.10-sol')
    expect(newestTierModel('openai', 'sol', list('gpt-6-sol', 'gpt-7-sol'))).toBe('gpt-7-sol')
    expect(newestTierModel('openai', 'sol', list('gpt-6-solar', 'my-gpt-6-sol'))).toBe('')
  })

  it('AC-4: OpenRouter uses the openai/ prefix, and each provider ignores the other form', () => {
    const or = list('openai/gpt-6-luna', 'openai/gpt-6.1-terra', 'openai/gpt-6.3-sol', 'openai/gpt-6.3-astra', 'gpt-6-luna')
    expect(resolveAllLevels('openrouter', or, {})).toEqual({
      low: 'openai/gpt-6-luna', medium: 'openai/gpt-6.1-terra', high: 'openai/gpt-6.3-sol', ultra: 'openai/gpt-6.3-astra',
    })
    expect(newestTierModel('openai', 'terra', or)).toBe('')
  })

  it('AC-4: a missing tier falls back to the nearest lower tier (FR-3.2)', () => {
    const l = list('gpt-6-luna', 'gpt-6.3-astra')
    expect(resolveAllLevels('openai', l, {})).toEqual({
      low: 'gpt-6-luna', medium: 'gpt-6-luna', high: 'gpt-6-luna', ultra: 'gpt-6.3-astra',
    })
  })

  it('AC-4: with no lower tier, the nearest higher tier (FR-3.2)', () => {
    const l = list('gpt-6.3-sol', 'gpt-6.3-astra')
    expect(resolveAllLevels('openai', l, {})).toEqual({
      low: 'gpt-6.3-sol', medium: 'gpt-6.3-sol', high: 'gpt-6.3-sol', ultra: 'gpt-6.3-astra',
    })
  })

  it('AC-4: with no tier at all, OpenAI takes the first model and OpenRouter the cheapest priced one', () => {
    expect(defaultModelForLevel('openai', 'ultra', list('gpt-5.5', 'gpt-5'))).toBe('gpt-5.5')
    const or = [{ id: 'z/pricey', price: 10 }, { id: 'y/cheap:batch', price: 0.1 }, { id: 'x/cheap', price: 0.5 }]
    expect(defaultModelForLevel('openrouter', 'high', or)).toBe('x/cheap')
  })

  it('AC-4: an empty list or an unknown level gives ""', () => {
    expect(defaultModelForLevel('openai', 'low', [])).toBe('')
    expect(defaultModelForLevel('openai', 'max', ALL)).toBe('')
  })

  it('AC-4: an override in the list wins; one that is not in the list is ignored (FR-3.3)', () => {
    expect(resolveLevelModel('openai', ALL, { high: 'gpt-5.5' }, 'high')).toBe('gpt-5.5')
    expect(resolveLevelModel('openai', ALL, { high: 'gone' }, 'high')).toBe('gpt-6.3-sol')
    expect(resolveLevelModel('openai', ALL, { high: 'gpt-5.5' }, 'low')).toBe('gpt-6-luna')
  })
})

describe('SRS-7 AC-6: migration of the single text model (FR-5.2)', () => {
  const l = list('gpt-6-luna', 'gpt-5.5')
  it('AC-6: a model the user chose becomes the Low override', () => {
    expect(levelOverridesFromLegacy('gpt-5.5', l)).toEqual({ low: 'gpt-5.5' })
  })
  it('AC-6: the old default, an empty value or a model not in the list gives no override', () => {
    expect(levelOverridesFromLegacy('gpt-6-luna', l)).toEqual({})
    expect(levelOverridesFromLegacy('openai/gpt-6-luna', list('openai/gpt-6-luna'))).toEqual({})
    expect(levelOverridesFromLegacy('', l)).toEqual({})
    expect(levelOverridesFromLegacy('gpt-4o', l)).toEqual({})
  })
})
