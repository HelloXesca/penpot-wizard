// SRS-20 AC-8 (FR-7.3): bounded model test of the guardrail picture budget.
// Seeds 1..40, 200 steps each: random take / refund / reset(keep) / reset; invariants after each step.
import { describe, it, expect } from 'vitest'
import { takeGuardrailPicture, refundGuardrailPicture, resetTurnBudget, takeTurnBudget, getTurnBudgetUse } from '../turnBudget'

const rng = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32 }
const SEEDS = 40
const STEPS = 200

describe('SRS-20 AC-8 guardrail picture budget model (seeds 1..40, 200 steps)', () => {
  it('turn <= 3, end <= 1, total <= 4, look-ats untouched', () => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const r = rng(seed)
      resetTurnBudget()
      for (let i = 0; i < STEPS; i++) {
        const x = r()
        const slot = r() < 0.5 ? 'turn' : 'end'
        const lookBefore = getTurnBudgetUse().lookAts
        if (x < 0.5) takeGuardrailPicture(slot)
        else if (x < 0.7) refundGuardrailPicture(slot)
        else if (x < 0.8) resetTurnBudget({ keepLookAts: true })
        else if (x < 0.85) resetTurnBudget()
        else takeTurnBudget('lookAts')
        const u = getTurnBudgetUse()
        expect(u.guardrailPicturesEnd).toBeLessThanOrEqual(1)
        expect(u.guardrailPicturesEnd).toBeGreaterThanOrEqual(0)
        expect(u.guardrailPictures - u.guardrailPicturesEnd).toBeLessThanOrEqual(3)
        expect(u.guardrailPictures).toBeLessThanOrEqual(4)
        expect(u.guardrailPictures).toBeGreaterThanOrEqual(u.guardrailPicturesEnd)
        if (x >= 0.85) expect(u.lookAts).toBeGreaterThanOrEqual(lookBefore)
        else if (x < 0.7) expect(u.lookAts).toBe(lookBefore)
      }
    }
  })
})
