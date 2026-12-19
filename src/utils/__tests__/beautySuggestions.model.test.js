// SRS-15 AC-18 (eligibility) model: random traces of the actions of specs/quint/srs15_guardrails.qnt
// run against the real eligibleSuggestions. Covers FR-21.2, FR-21.3, FR-22.3, FR-23.2. recordGiven, dismissSuggestion and restoreDismissed are the real store functions.
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect } from 'vitest'
import { eligibleSuggestions } from '@/utils/beautySuggestions'
import { recordGiven, dismissSuggestion, restoreDismissed, __resetBeautyLint, $beautyFile } from '@/stores/beautyLintStore'
import { rng } from '@/plugin/__tests__/beautyFixtures'

const RULES = ['B-1', 'B-2']
const finding = (i) => ({
  key: `k${i}`, rule: RULES[i % 2], level: 'warning', shapes: [{ id: `s${i % 2}`, name: 'n' }],
  owner: { id: 'unit', path: [] }, message: 'm', fix: null, measured: {},
})
const ALL = [0, 1, 2, 3].map(finding)

const ACTIONS = ['userSend', 'agentEdit', 'userEdit', 'checkLayout', 'agentDismiss', 'toggle', 'userRestore']

function trace(seed, guards, steps = 25) {
  __resetBeautyLint()
  const r = rng(seed)
  const pick = (n) => Math.floor(r() * n)
  const w = { present: new Set([0, 1]), baseline: new Set(), touched: new Set(), master: true, ruleOn: { 'B-1': true, 'B-2': true }, dismissed: new Set(), givenKeys: new Set() }
  const violations = new Set()
  for (let i = 0; i < steps; i += 1) {
    const a = ACTIONS[pick(ACTIONS.length)]
    if (a === 'userSend') { w.baseline = new Set(w.present); w.touched = new Set() }
    else if (a === 'agentEdit') { const s = pick(2); w.touched.add(`s${s}`); for (const k of [s, s + 2]) w.present.add(k) }
    else if (a === 'userEdit') { const k = pick(4); if (w.present.has(k)) w.present.delete(k); else w.present.add(k) }
    else if (a === 'toggle') { if (r() < 0.5) w.master = !w.master; else { const id = RULES[pick(2)]; w.ruleOn[id] = !w.ruleOn[id] } }
    else if (a === 'agentDismiss') { const k = [...w.givenKeys][pick(Math.max(1, w.givenKeys.size))]; if (k !== undefined && dismissSuggestion({ key: k, reason: 'r', conversationId: 'c' }).ok) w.dismissed.add(k) }
    else if (a === 'userRestore') { const k = [...w.dismissed][pick(Math.max(1, w.dismissed.size))]; if (k !== undefined) { restoreDismissed(k); w.dismissed.delete(k) } }
    else {
      const findings = ALL.filter((_, k) => w.present.has(k))
      const settings = { suggest: w.master, includeHints: false, rules: Object.fromEntries(RULES.map((id) => [id, { suggest: w.ruleOn[id] }])) }
      const context = { touchedIds: [...w.touched], createdIds: [], baseline: { status: 'ok', keys: [...w.baseline].map((k) => `k${k}`) } }
      const dismissed = $beautyFile.get().dismissed
      const { eligible } = eligibleSuggestions(findings, { settings, context, dismissed, guards })
      for (const e of eligible) {
        const k = Number(e.key.slice(1))
        if (!w.master || !w.ruleOn[e.rule]) violations.add('inv_respectToggles')
        if (w.baseline.has(k)) violations.add('inv_onlyNew')
        if (!w.touched.has(e.shapes[0].id)) violations.add('inv_onlyTouched')
        if (w.dismissed.has(e.key)) violations.add('inv_notDismissed')
        w.givenKeys.add(e.key)
      }
      recordGiven('c', eligible)
    }
  }
  return violations
}

const sweep = (guards, n = 2000) => {
  const all = new Set()
  for (let s = 1; s <= n; s += 1) for (const v of trace(s, guards)) all.add(v)
  return all
}

describe('SRS-15 AC-18 (eligibility) model', () => {
  it('SRS-15 AC-18 (eligibility) model: 2,000 traces of 25 steps hold the four invariants', () => {
    expect([...sweep({})]).toEqual([])
  })

  it('SRS-15 AC-18 (eligibility) model: non-vacuity, each guard switched off breaks its invariant', () => {
    expect(sweep({ toggles: false }).has('inv_respectToggles')).toBe(true)
    expect(sweep({ baseline: false }).has('inv_onlyNew')).toBe(true)
    expect(sweep({ touched: false }).has('inv_onlyTouched')).toBe(true)
    expect(sweep({ dismissed: false }).has('inv_notDismissed')).toBe(true)
  })
})
