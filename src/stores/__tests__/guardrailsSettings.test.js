// SRS-15 AC-20 / SRS-16 FR-11.7: the old `guardrails` atom, kept for the picture switch and the one-time migration
// (decodeGuardrails, GUARDRAILS_DEFAULTS, setGuardrail). The rule-switch helpers went with the old tab (SRS-20 FR-10.2).
import './beautyMemoryStorage'
import { describe, it, expect, beforeEach } from 'vitest'

const s = await import('@/stores/settingsStore')

beforeEach(() => {
  localStorage.clear()
  s.$guardrails.set({ ...s.GUARDRAILS_DEFAULTS, rules: {} })
})

describe('SRS-15 AC-20 guardrails settings', () => {
  it('SRS-15 AC-20 FR-23.2: defaults: suggestions on, review off, hints off, row on', () => {
    const g = s.$guardrails.get()
    expect(g).toMatchObject({ suggest: true, reviewAfterTurn: false, includeHints: false, attachPicture: false, showRow: true, showHints: true })
  })

  it('SRS-15 AC-20: bad JSON and unknown keys give the defaults', () => {
    expect(s.decodeGuardrails('{nope')).toMatchObject({ suggest: true, rules: {} })
    const d = s.decodeGuardrails(JSON.stringify({ suggest: 'yes', includeHints: true, evil: 1, rules: { 'B-1': { show: 3, suggest: false }, x: 5 } }))
    expect(d.suggest).toBe(true)
    expect(d.includeHints).toBe(true)
    expect(d.evil).toBeUndefined()
    expect(d.rules).toEqual({ 'B-1': { suggest: false } })
  })

  it('SRS-15 AC-20: unknown keys are ignored by setGuardrail', () => {
    s.setGuardrail('nope', true)
    s.setGuardrail('suggest', 'x')
    expect(s.$guardrails.get().nope).toBeUndefined()
    expect(s.$guardrails.get().suggest).toBe(true)
  })
})

describe('SRS-16 FR-11.7 judge settings', () => {
  it('SRS-16 FR-11.7: defaults', () => {
    expect(s.$guardrails.get()).toMatchObject({ judge: false, judgeInReview: true, judgeIncludeUnsure: true, judgeModel: 'luna' })
  })

  it('SRS-16 FR-11.7: a stored object without the fields decodes to the defaults', () => {
    const d = s.decodeGuardrails(JSON.stringify({ suggest: false }))
    expect(d).toMatchObject({ suggest: false, judge: false, judgeInReview: true, judgeIncludeUnsure: true, judgeModel: 'luna' })
  })

  it('SRS-16 FR-11.7: booleans and the model round-trip', () => {
    s.setGuardrail('judge', true)
    s.setGuardrail('judgeInReview', false)
    s.setGuardrail('judgeIncludeUnsure', false)
    s.$guardrails.set({ ...s.$guardrails.get(), judgeModel: 'jev' })
    const d = s.decodeGuardrails(localStorage.guardrails)
    expect(d).toMatchObject({ judge: true, judgeInReview: false, judgeIncludeUnsure: false, judgeModel: 'jev' })
  })

  it('SRS-16 FR-11.7: any other judgeModel decodes to luna', () => {
    for (const bad of ['both', '', 42, null, true]) {
      expect(s.decodeGuardrails(JSON.stringify({ judgeModel: bad })).judgeModel).toBe('luna')
    }
  })

  it('SRS-16 FR-11.7: setGuardrail on judgeModel does nothing', () => {
    s.setGuardrail('judgeModel', true)
    expect(s.$guardrails.get().judgeModel).toBe('luna')
  })

  it('SRS-16 FR-11.7: malformed JSON still gives the defaults', () => {
    expect(s.decodeGuardrails('{nope')).toMatchObject({ judge: false, judgeModel: 'luna', rules: {} })
  })
})
