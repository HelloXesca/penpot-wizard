// SRS-15 AC-18 (eligibility) model: random traces of the actions of specs/quint/srs15_guardrails.qnt
// run against the real eligibleSuggestions (channel A) and allFindingsForCheck (channel C, beauty-check). Covers FR-21.2, FR-21.3, FR-21.11, FR-22.3, FR-23.2. recordGiven, dismissSuggestion and restoreDismissed are the real store functions.
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect } from 'vitest'
import { eligibleSuggestions, allFindingsForCheck } from '@/utils/beautySuggestions'
import { recordGiven, dismissSuggestion, restoreDismissed, __resetBeautyLint, $beautyFile } from '@/stores/beautyLintStore'
import { rng } from '@/plugin/__tests__/beautyFixtures'
import { emptyGuardrailsV2, withTypeOn, withLevelSwitch } from '@/utils/guardrailSettings'

// SRS-20: the world's `master` is the Lint type and `ruleOn` sets every live switch of the rule's Warning, so the
// channel A oracle (Send) and the beauty-check oracle (rule on) stay one line each.
const v2Of = (w) => RULES.reduce((v, id) => ['show', 'send', 'end'].reduce((x, c) => withLevelSwitch(x, id, 'warning', c, w.ruleOn[id]), v), withTypeOn(emptyGuardrailsV2(), 'lint', w.master))

const RULES = ['B-1', 'B-2']
const finding = (i) => ({
  key: `k${i}`, rule: RULES[i % 2], level: 'warning', shapes: [{ id: `s${i % 2}`, name: 'n' }],
  owner: { id: 'unit', path: [] }, message: 'm', fix: null, measured: {},
})
const ALL = [0, 1, 2, 3].map(finding)

const ACTIONS = ['userSend', 'agentEdit', 'userEdit', 'checkLayout', 'beautyCheck', 'agentDismiss', 'toggle', 'userRestore']

function trace(seed, guards, opts = {}, stats = {}, steps = 25) {
  __resetBeautyLint()
  const r = rng(seed)
  const pick = (n) => Math.floor(r() * n)
  const w = { present: new Set([0, 1]), baseline: new Set(), touched: new Set(), master: true, ruleOn: { 'B-1': true, 'B-2': true }, dismissed: new Set(), givenKeys: new Set() }
  const violations = new Set()
  for (let i = 0; i < steps; i += 1) {
    let a = ACTIONS[pick(ACTIONS.length)]
    if (opts.onlyCheck && a === 'checkLayout') a = 'beautyCheck'
    if (a === 'userSend') { w.baseline = new Set(w.present); w.touched = new Set() }
    else if (a === 'agentEdit') { const s = pick(2); w.touched.add(`s${s}`); for (const k of [s, s + 2]) w.present.add(k) }
    else if (a === 'userEdit') { const k = pick(4); if (w.present.has(k)) w.present.delete(k); else w.present.add(k) }
    else if (a === 'toggle') { if (r() < 0.5) w.master = !w.master; else { const id = RULES[pick(2)]; w.ruleOn[id] = !w.ruleOn[id] } }
    else if (a === 'agentDismiss') { const k = [...w.givenKeys][pick(Math.max(1, w.givenKeys.size))]; if (k !== undefined && dismissSuggestion({ key: k, reason: 'r', conversationId: 'c' }).ok) w.dismissed.add(k) }
    else if (a === 'userRestore') { const k = [...w.dismissed][pick(Math.max(1, w.dismissed.size))]; if (k !== undefined) { restoreDismissed(k); w.dismissed.delete(k) } }
    else {
      const findings = ALL.filter((_, k) => w.present.has(k))
      const v2 = v2Of(w)
      const context = { touchedIds: [...w.touched], createdIds: [], baseline: { status: 'ok', keys: [...w.baseline].map((k) => `k${k}`) } }
      const dismissed = $beautyFile.get().dismissed
      if (a === 'beautyCheck') {
        const { findings: tagged } = allFindingsForCheck(findings, { v2, context, dismissed, guards })
        const open = tagged.filter((t) => !t.closed)
        if (Object.keys(guards).length === 0) {
          // the oracle is the Quint checkSet, written from the world state
          const want = [...w.present].filter((k) => w.master && w.ruleOn[RULES[k % 2]] && !w.dismissed.has(`k${k}`)).map((k) => `k${k}`).sort()
          if (open.map((t) => t.finding.key).sort().join() !== want.join()) violations.add('oracle_checkSet')
          for (const t of open) {
            const k = Number(t.finding.key.slice(1))
            const age = !w.baseline.has(k) && w.touched.has(t.finding.shapes[0].id) ? 'new' : 'older'
            if (t.age !== age) violations.add('oracle_age')
          }
          const wantClosed = [...w.present].filter((k) => w.master && w.ruleOn[RULES[k % 2]] && w.dismissed.has(`k${k}`)).map((k) => `k${k}`).sort()
          if (tagged.filter((t) => t.closed).map((t) => t.finding.key).sort().join() !== wantClosed.join()) violations.add('oracle_closed')
        }
        for (const t of open) {
          const k = Number(t.finding.key.slice(1))
          if (!w.master || !w.ruleOn[t.finding.rule]) violations.add('inv_respectToggles')
          if (w.dismissed.has(t.finding.key)) violations.add('inv_notDismissed')
          if (w.baseline.has(k) || !w.touched.has(t.finding.shapes[0].id)) stats.checkOlder = (stats.checkOlder ?? 0) + 1
          w.givenKeys.add(t.finding.key)
        }
        recordGiven('c', open.map((t) => t.finding))
        continue
      }
      let eligible
      if (opts.aUsesFull) eligible = allFindingsForCheck(findings, { v2, context, dismissed, guards }).findings.filter((t) => !t.closed).map((t) => t.finding)
      else eligible = eligibleSuggestions(findings, { v2, context, dismissed, guards }).eligible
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

const sweep = (guards, opts = {}, stats = {}, n = 2000) => {
  const all = new Set()
  for (let s = 1; s <= n; s += 1) for (const v of trace(s, guards, opts, stats)) all.add(v)
  return all
}

describe('SRS-15 AC-18 (eligibility) model', () => {
  it('SRS-15 AC-18 (eligibility) model: 2,000 traces of 25 steps hold the four invariants and the beauty-check oracle', () => {
    const stats = {}
    expect([...sweep({}, {}, stats)]).toEqual([])
    expect(stats.checkOlder).toBeGreaterThan(0)
  })

  it('SRS-15 AC-18 (eligibility) model: non-vacuity, each guard switched off breaks its invariant', () => {
    expect(sweep({ toggles: false }).has('inv_respectToggles')).toBe(true)
    expect(sweep({ baseline: false }).has('inv_onlyNew')).toBe(true)
    expect(sweep({ touched: false }).has('inv_onlyTouched')).toBe(true)
    expect(sweep({ dismissed: false }).has('inv_notDismissed')).toBe(true)
  })

  it('SRS-15 AC-18 G_A_SCOPED: check-layout giving the full list breaks inv_onlyNew and inv_onlyTouched', () => {
    const v = sweep({}, { aUsesFull: true })
    expect(v.has('inv_onlyNew')).toBe(true)
    expect(v.has('inv_onlyTouched')).toBe(true)
  })

  it('SRS-15 AC-18 model: the beauty-check path alone also breaks on the toggle and dismissed guards', () => {
    const only = (guards) => {
      const all = new Set()
      for (let s = 1; s <= 500; s += 1) for (const v of trace(s, guards, { onlyCheck: true })) all.add(v)
      return all
    }
    expect(only({ toggles: false }).has('inv_respectToggles')).toBe(true)
    expect(only({ dismissed: false }).has('inv_notDismissed')).toBe(true)
  })
})
