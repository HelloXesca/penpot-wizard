// SRS-15 AC-20: the Guardrails switches (FR-10, FR-23.2 to FR-23.6).
import './beautyMemoryStorage'
import { describe, it, expect, beforeEach } from 'vitest'

const s = await import('@/stores/settingsStore')

beforeEach(() => {
  localStorage.clear()
  s.$guardrails.set({ ...s.GUARDRAILS_DEFAULTS, rules: {} })
})

describe('SRS-15 AC-20 guardrails settings', () => {
  it('SRS-15 AC-20 FR-23.2: defaults: suggestions on, review off, hints off, row on, thirds off, balance not shown', () => {
    const g = s.$guardrails.get()
    expect(g).toMatchObject({ suggest: true, reviewAfterTurn: false, includeHints: false, attachPicture: false, showRow: true, showHints: true })
    expect(s.ruleSwitches('B-10T')).toEqual({ show: false, suggest: false })
    expect(s.ruleSwitches('B-7')).toEqual({ show: false, suggest: true })
    expect(s.ruleSwitches('B-1')).toEqual({ show: true, suggest: true })
  })

  it('SRS-15 AC-20 FR-23.4: a rule switch is an override that is saved and survives a decode', () => {
    s.setRuleSwitch('B-1', 'suggest', false)
    expect(s.ruleSwitches('B-1')).toEqual({ show: true, suggest: false })
    const raw = localStorage.guardrails
    expect(s.decodeGuardrails(raw).rules).toEqual({ 'B-1': { suggest: false } })
    s.setRuleSwitch('B-1', 'suggest', true) // back to the default: the override is dropped
    expect(s.$guardrails.get().rules).toEqual({})
  })

  it('SRS-15 AC-20: bad JSON and unknown keys give the defaults', () => {
    expect(s.decodeGuardrails('{nope')).toMatchObject({ suggest: true, rules: {} })
    const d = s.decodeGuardrails(JSON.stringify({ suggest: 'yes', includeHints: true, evil: 1, rules: { 'B-1': { show: 3, suggest: false }, x: 5 } }))
    expect(d.suggest).toBe(true)
    expect(d.includeHints).toBe(true)
    expect(d.evil).toBeUndefined()
    expect(d.rules).toEqual({ 'B-1': { suggest: false } })
  })

  it('SRS-15 AC-20 FR-23.4: Reset to defaults clears the rule switches and keeps the other switches', () => {
    s.setGuardrail('includeHints', true)
    s.setRuleSwitch('B-2', 'show', false)
    s.resetGuardrailRules()
    expect(s.$guardrails.get().rules).toEqual({})
    expect(s.$guardrails.get().includeHints).toBe(true)
  })

  it('SRS-15 AC-20 FR-10.2: a rule with both switches off does not run; row and suggest purposes differ', () => {
    s.setRuleSwitch('B-3', 'show', false)
    expect(s.activeRuleIds(s.$guardrails.get(), 'row')).toContain('B-3') // still suggested
    s.setRuleSwitch('B-3', 'suggest', false)
    expect(s.activeRuleIds(s.$guardrails.get(), 'row')).not.toContain('B-3')
    expect(s.activeRuleIds(s.$guardrails.get(), 'suggest')).not.toContain('B-3')
    expect(s.activeRuleIds(s.$guardrails.get(), 'row')).not.toContain('B-10T')
    s.setGuardrail('suggest', false)
    expect(s.activeRuleIds(s.$guardrails.get(), 'row')).not.toContain('B-7') // balance: not shown, suggestions off
    expect(s.activeRuleIds(s.$guardrails.get(), 'row')).toContain('B-1')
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
    s.setJudgeModel('jev')
    const d = s.decodeGuardrails(localStorage.guardrails)
    expect(d).toMatchObject({ judge: true, judgeInReview: false, judgeIncludeUnsure: false, judgeModel: 'jev' })
  })

  it('SRS-16 FR-11.7: any other judgeModel decodes to luna', () => {
    for (const bad of ['both', '', 42, null, true]) {
      expect(s.decodeGuardrails(JSON.stringify({ judgeModel: bad })).judgeModel).toBe('luna')
    }
  })

  it('SRS-16 FR-11.7: setGuardrail on judgeModel and setJudgeModel with a bad value do nothing', () => {
    s.setGuardrail('judgeModel', true)
    expect(s.$guardrails.get().judgeModel).toBe('luna')
    s.setJudgeModel('x')
    expect(s.$guardrails.get().judgeModel).toBe('luna')
  })

  it('SRS-16 FR-11.2: judgeEnabled needs suggest and judge', () => {
    expect(s.judgeEnabled()).toBe(false)
    s.setGuardrail('judge', true)
    expect(s.judgeEnabled()).toBe(true)
    s.setGuardrail('suggest', false)
    expect(s.judgeEnabled()).toBe(false)
  })

  it('SRS-16 FR-11.7: malformed JSON still gives the defaults', () => {
    expect(s.decodeGuardrails('{nope')).toMatchObject({ judge: false, judgeModel: 'luna', rules: {} })
  })
})
