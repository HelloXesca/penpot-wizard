// SRS-24 D-20, AC-52: the one-time change that turns Show me on for Opinion hints asks no question that was not asked.
import { describe, it, expect } from 'vitest'
import {
  emptyGuardrailsV2, hintShowOnce, levelSwitch, normaliseGuardrailsV2, withLevelSwitch,
} from '../guardrailSettings'
import { askSet, endJudgeWanted, ruleActive } from '../guardrailRouting'
import { GUARDRAIL_RULES, COLUMNS, RULE_TYPES } from '../guardrailRules'

const OPINION = GUARDRAIL_RULES.filter((r) => r.type === 'opinion')
const questions = (v2) => ({ request: askSet(v2, 'request'), end: askSet(v2, 'end'), wanted: endJudgeWanted(v2) })

/** A small seeded generator (mulberry32), so a failure repeats. */
const seeded = (start) => {
  let seed = start
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

describe('SRS-24 AC-52 the Hint Show me change', () => {
  it('SRS-24 AC-52: over 3,000 seeded random settings the questions asked are the same before and after', () => {
    const random = seeded(20261229)
    let changed = 0
    for (let n = 0; n < 3000; n += 1) {
      const types = Object.fromEntries(RULE_TYPES.map((t) => [t.id, { on: random() < 0.8 }]))
      // some rules wholly off, so they are seen too
      const rules = Object.fromEntries(OPINION.map((r) => {
        const dead = random() < 0.3
        return [r.id, Object.fromEntries(r.reports.map((l) => [l, Object.fromEntries(COLUMNS.map((c) => [c, !dead && random() < 0.5]))]))]
      }))
      const before = normaliseGuardrailsV2({ v: 2, types, rules })
      const after = hintShowOnce(before)
      if (after !== before) changed += 1
      expect(questions(after)).toEqual(questions(before))
    }
    expect(changed).toBeGreaterThan(2000)
  })

  it('SRS-24 AC-52: exhaustive over the 64 settings of one breaker and one pair', () => {
    for (const id of ['J:clash', 'J:structure']) {
      const rule = OPINION.find((r) => r.id === id)
      const keys = rule.reports.flatMap((l) => COLUMNS.map((c) => [l, c]))
      expect(keys).toHaveLength(6)
      for (let bits = 0; bits < 64; bits += 1) {
        const before = keys.reduce((v, [l, c], i) => withLevelSwitch(v, id, l, c, !!(bits & (1 << i))), emptyGuardrailsV2())
        const after = hintShowOnce(before)
        expect(questions(after), `${id} ${bits}`).toEqual(questions(before))
        expect(ruleActive(after, id)).toBe(ruleActive(before, id))
        expect(levelSwitch(after, id, 'hint', 'show')).toBe(bits !== 0)
      }
    }
  })

  it('SRS-24 AC-52: a rule that is off keeps Hint Show me off, a rule with any switch on gets it, nothing else changes', () => {
    const off = OPINION.find((r) => r.id === 'J:structure')
    let v2 = off.reports.reduce((v, l) => COLUMNS.reduce((w, c) => withLevelSwitch(w, off.id, l, c, false), v), emptyGuardrailsV2())
    v2 = withLevelSwitch(v2, 'B-7', 'hint', 'show', false)
    const after = hintShowOnce(v2)
    expect(levelSwitch(after, off.id, 'hint', 'show')).toBe(false)
    for (const rule of GUARDRAIL_RULES) {
      for (const level of rule.reports) {
        for (const column of COLUMNS) {
          const hintShow = rule.type === 'opinion' && level === 'hint' && column === 'show' && rule.id !== off.id
          expect(levelSwitch(after, rule.id, level, column), `${rule.id} ${level} ${column}`)
            .toBe(hintShow ? true : levelSwitch(v2, rule.id, level, column))
        }
      }
    }
    expect(hintShowOnce(after)).toBe(after)
  })
})
