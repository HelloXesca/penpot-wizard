// @covers SRS-20 AC-9, SRS-20 AC-10
// SRS-20 FR-8.2, FR-8.3, FR-8.4, FR-8.6, FR-9.4: the actions of specs/quint/srs20_guardrails_settings.qnt (text levels,
// picker, decision model, provider) run on the real settings store, with four of the model's invariants checked after
// every action:
//   inv_oneTextLevel   (FR-8.2)        some text level is on
//   inv_pickerOn       (FR-8.3, 8.4)   between turns the picker is on a level that is on
//   inv_startLowest    (FR-8.3)        between turns, with no pick since the last turn, the picker is the start level
//   inv_jevOpenRouter  (FR-9.4)        Jev is the decision model only with OpenRouter as the primary provider
// Bounds: 1000 seeds x 30 actions. A passing bounded check is evidence, not proof.
// Command: npx vitest run src/stores/__tests__/srs20.models.model.test.js
// Not covered here: the rule-routing invariants of the same model (P2/P4), the UI (SettingsForm.test.jsx).
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, vi } from 'vitest'

vi.mock('openai', () => ({ default: class { get models() { return { list: async () => ({ data: [] }) } } } }))
globalThis.fetch = vi.fn(async () => { throw new Error('no network in the model test') })

const S = await import('@/stores/settingsStore')
const { LEVELS } = await import('@/stores/aiSetupLogic')

const PROVS = ['', 'openai', 'openrouter']
const rng = (seed) => () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648)
const startOf = (en) => ['low', 'medium', 'high', 'ultra'].find((l) => en[l])

describe('SRS-20 model: text levels, picker and decision model (Quint srs20_guardrails_settings)', () => {
  it('SRS-20 AC-9 AC-10: 1000 random sequences of 30 actions keep inv_oneTextLevel, inv_pickerOn, inv_startLowest, inv_jevOpenRouter', () => {
    const w = { refusedLast: 0, startNotLow: 0, jevSelected: 0, jevReset: 0, pickerMoved: 0 }
    for (let seed = 1; seed <= 1000; seed++) {
      const r = rng(seed)
      const pick = (xs) => xs[Math.floor(r() * xs.length)]
      S.$primaryProvider.set(''); S.$imageProviderOverride.set('')
      S.$levelEnabled.set({ ultra: true, high: true, medium: true, low: true })
      S.$decisionModel.set('luna'); S.$decisionsEnabled.set(true); S.$imagesEnabled.set(true)
      S.resetIntelligenceLevel()
      let busy = false
      let chose = false

      for (let step = 0; step < 30; step++) {
        const picker0 = S.$intelligenceLevel.get()
        const a = Math.floor(r() * 10)
        if (a === 0 || a === 1) { // toggleTextLevel
          const level = pick(LEVELS)
          const cur = S.$levelEnabled.get()
          const last = cur[level] && LEVELS.filter((l) => cur[l]).length === 1
          const changed = S.setLevelEnabled(level, !cur[level])
          if (last) { expect(changed).toBe(false); w.refusedLast += 1 }
          if (changed && !busy && !S.$levelEnabled.get()[picker0]) chose = false // the picked level went off
          if (changed && !busy && S.$intelligenceLevel.get() !== picker0) w.pickerMoved += 1
          if (busy) expect(S.$intelligenceLevel.get()).toBe(picker0) // FR-8.6: the picker does not move in a turn
        } else if (a === 2 && !busy) { // pickLevel (including refused picks of a level that is off)
          const level = pick([...LEVELS, 'junk'])
          const ok = LEVELS.includes(level) && S.$levelEnabled.get()[level]
          S.setIntelligenceLevel(level)
          if (ok) { chose = true; expect(S.$intelligenceLevel.get()).toBe(level) } else expect(S.$intelligenceLevel.get()).toBe(picker0)
        } else if (a === 3 && !busy) { // send
          S.beginLevelTurn(); busy = true
        } else if (a === 4 && busy) { // finish
          S.resetIntelligenceLevel(); busy = false; chose = false
        } else if (a === 5) { // chooseProvider
          const before = S.$decisionModel.get()
          const p = pick(PROVS)
          if (r() < 0.5) S.choosePrimaryProvider(p || 'openai')
          else S.$primaryProvider.set(p)
          if (before === 'jev' && S.$decisionModel.get() === 'luna') w.jevReset += 1
        } else if (a === 6) { // pickDecisionModel
          S.setDecisionModel(pick(['luna', 'jev', 'x']))
          if (S.$decisionModel.get() === 'jev') w.jevSelected += 1
        } else if (a === 7) S.setDecisionsEnabled(r() < 0.5) // noise
        else if (a === 8) S.setImagesEnabled(r() < 0.5) // noise
        else if (a === 9) S.setImageProviderOverride(pick(PROVS)) // noise

        const en = S.$levelEnabled.get()
        const level = S.$intelligenceLevel.get()
        expect(LEVELS.some((l) => en[l]), `seed ${seed} step ${step}: inv_oneTextLevel`).toBe(true)
        if (!busy) expect(en[level], `seed ${seed} step ${step}: inv_pickerOn`).toBe(true)
        if (!busy && !chose) expect(level, `seed ${seed} step ${step}: inv_startLowest`).toBe(startOf(en))
        if (S.$decisionModel.get() === 'jev') expect(S.$primaryProvider.get(), `seed ${seed} step ${step}: inv_jevOpenRouter`).toBe('openrouter')
        if (startOf(en) !== 'low') w.startNotLow += 1
      }
    }
    // not vacuous
    for (const [k, v] of Object.entries(w)) expect(v, `witness ${k}`).toBeGreaterThan(0)
  }, 60000)
})
