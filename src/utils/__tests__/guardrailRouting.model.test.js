// SRS-20 AC-4, AC-5, AC-6, AC-7 model test (FR-5.1, FR-5.2, FR-5.3, FR-5.4, FR-5.9, FR-6.1, FR-6.2, FR-6.3).
// Invariants of specs/quint/srs20_guardrails_settings.qnt run against the real routing code:
//   inv_drawRouting, inv_requestRouting, inv_endRouting, inv_extraTurn, inv_runGate (and the Show me route, FR-5.2,
//   SRS-24 FR-6.8 routeShowSpec).
// The ORACLE below is written from the Quint defs (typeOk, ruleActive, routeDrawSpec, routeReqSpec, routeEndSpec,
// routeShowSpec, produce's ok). It does not use guardrailRouting.js; that module is the code under test.
// Bounds: part 1 is exhaustive per rule (all 59 rules, every assignment of the rule's live switches, 4 type combinations,
// 4 (Decisions, key) combinations); part 2 is 3,000 seeded whole states of the model's five rules (B-1, B-6, B-7,
// J:overlap, J:structure). A passing bounded check is evidence, not proof.
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect } from 'vitest'
import { GUARDRAIL_RULES, ruleById, LEVELS, COLUMNS } from '@/utils/guardrailRules'
import { emptyGuardrailsV2, withTypeOn, withLevelSwitch } from '@/utils/guardrailSettings'
import {
  routeDraw, routeRequest, routeEnd, routeShow, ruleActive, typeOk, ruleRuns, opinionGate, lintRuleIds, askSet, showListEnabled,
} from '@/utils/guardrailRouting'
import { eligibleSuggestions, allFindingsForCheck } from '@/utils/beautySuggestions'
import { collectJudgements } from '@/utils/judgeBlock'
import { buildView } from '@/stores/beautyLintStore'
import { rng } from '@/plugin/__tests__/beautyFixtures'
import { fnd, judged, breakerRow, pairRow, runOf, CONTEXT, SCREEN } from './judgeBlockFixtures'

// ---------------------------------------------------------------- the oracle (from the Quint model)
const reported = (r, l) => ruleById(r).reports.includes(l)
const confirmed = (r, l) => ruleById(r).confirmed.includes(l)
const isLint = (r) => ruleById(r).type === 'lint'
const live = (r) => { const out = []; for (const l of LEVELS) for (const c of COLUMNS) if (reported(r, l)) out.push([c, l]); return out }
const swGet = (sw, c, r, l) => sw[`${c}|${r}|${l}`] === true
const O = {
  typeOk: (ty, r, l) => ty[ruleById(r).type] && (!confirmed(r, l) || ty.opinion),
  ruleActive: (sw, r) => LEVELS.some((l) => COLUMNS.some((c) => reported(r, l) && swGet(sw, c, r, l))),
  draw: (sw, ty, r, l) => reported(r, l) && O.typeOk(ty, r, l) && swGet(sw, 'send', r, l),
  req: (sw, ty, r, l) => O.typeOk(ty, r, l) && O.ruleActive(sw, r) && reported(r, l),
  end: (sw, ty, r, l) => reported(r, l) && O.typeOk(ty, r, l) && swGet(sw, 'end', r, l),
  show: (sw, ty, r, l) => reported(r, l) && O.typeOk(ty, r, l) && swGet(sw, 'show', r, l),
  ok: (sw, ty, ctx, r) => ty[ruleById(r).type] && O.ruleActive(sw, r) && (isLint(r) || (ty.opinion && ctx.decisionsEnabled && ctx.primaryKeyValid)),
}

// A v2 value holding exactly the oracle's switches: every live switch of the given rules is set, the rest is the registry default.
function v2From(sw, ty, ruleIds) {
  let v2 = emptyGuardrailsV2()
  v2 = withTypeOn(v2, 'lint', ty.lint)
  v2 = withTypeOn(v2, 'opinion', ty.opinion)
  for (const r of ruleIds) for (const [c, l] of live(r)) v2 = withLevelSwitch(v2, r, l, c, swGet(sw, c, r, l))
  return v2
}

const TYPES = [{ lint: true, opinion: true }, { lint: true, opinion: false }, { lint: false, opinion: true }, { lint: false, opinion: false }]
const CTXS = [true, false].flatMap((d) => [true, false].map((k) => ({ decisionsEnabled: d, primaryKeyValid: k })))

describe('SRS-20 AC-5 routing against the Quint model, exhaustive per rule (FR-5.1, FR-5.2, FR-5.3, FR-5.9, FR-6.1, FR-6.2)', () => {
  it('SRS-20 AC-5: every rule, every assignment of its live switches, 4 type combinations, 4 (Decisions, key) combinations', () => {
    expect(GUARDRAIL_RULES.length).toBe(59)
    let cases = 0
    let witnessConfirmed = 0
    const bad = []
    for (const rule of GUARDRAIL_RULES) {
      const lv = live(rule.id)
      for (let mask = 0; mask < 2 ** lv.length; mask += 1) {
        const sw = {}
        lv.forEach(([c, l], i) => { sw[`${c}|${rule.id}|${l}`] = ((mask >> i) & 1) === 1 })
        for (const ty of TYPES) {
          const v2 = v2From(sw, ty, [rule.id])
          if (ruleActive(v2, rule.id) !== O.ruleActive(sw, rule.id)) bad.push(`ruleActive ${rule.id} ${mask}`)
          for (const ctx of CTXS) {
            if (ruleRuns(v2, rule.id, ctx) !== O.ok(sw, ty, ctx, rule.id) && rule.type === 'lint') bad.push(`ruleRuns ${rule.id}`)
            if (rule.type === 'opinion' && ruleRuns(v2, rule.id, ctx) !== O.ok(sw, ty, ctx, rule.id)) bad.push(`ruleRuns ${rule.id}`)
            if (opinionGate(v2, ctx).ok !== (ty.opinion && ctx.decisionsEnabled && ctx.primaryKeyValid)) bad.push(`opinionGate ${rule.id}`)
            for (const level of LEVELS) {
              cases += 1
              const checks = [
                [routeDraw, O.draw, 'draw'], [routeRequest, O.req, 'request'], [routeEnd, O.end, 'end'], [routeShow, O.show, 'show'],
              ]
              for (const [fn, oracle, name] of checks) {
                if (fn(v2, rule.id, level) !== oracle(sw, ty, rule.id, level)) bad.push(`${name} ${rule.id} ${level} ${mask} ${JSON.stringify(ty)}`)
                if (!reported(rule.id, level) && fn(v2, rule.id, level) !== false) bad.push(`unreported ${name} ${rule.id} ${level}`)
              }
              if (typeOk(v2, rule.id, level) !== !!O.typeOk(ty, rule.id, level)) bad.push(`typeOk ${rule.id} ${level}`)
              // a confirmed Warning runs only with the lint rule running and the Opinion gate open (Quint produce's ok)
              if (confirmed(rule.id, level)) {
                const wantRuns = O.ok(sw, ty, ctx, rule.id) && ty.opinion && ctx.decisionsEnabled && ctx.primaryKeyValid
                const gotRuns = ruleRuns(v2, rule.id, ctx) && opinionGate(v2, ctx).ok
                if (gotRuns !== wantRuns) bad.push(`confirmed ${rule.id} ${level}`)
                witnessConfirmed += 1
              }
            }
          }
        }
      }
    }
    expect(bad.slice(0, 5)).toEqual([])
    expect(cases).toBeGreaterThan(20000)
    expect(witnessConfirmed).toBeGreaterThan(0)
  })
})

// ---------------------------------------------------------------- whole states of the five model rules
const FIVE = ['B-1', 'B-6', 'B-7', 'J:overlap', 'J:structure']
const S = (items) => new Set(items.map((x) => `${x.rule}|${x.level}`))
const setsEqual = (a, b) => a.size === b.size && [...a].every((x) => b.has(x))

function state(seed) {
  const r = rng(seed)
  const flip = (p = 0.5) => r() < p
  const ty = { lint: flip(0.8), opinion: flip(0.8) }
  const sw = {}
  for (const id of FIVE) for (const [c, l] of live(id)) sw[`${c}|${id}|${l}`] = flip(0.4)
  const ctx = { decisionsEnabled: flip(0.85), primaryKeyValid: flip(0.85) }
  const h = flip(0.6)          // the B-7 hint is present
  const c = h && flip(0.5)     // and the judge confirmed it: the model's (B-7, Warning)
  const overlap = flip(0.6) ? (flip() ? 'issue' : 'hint') : null
  const structure = !c && flip(0.6) ? (flip() ? 'warning' : 'hint') : null // a perceptual pair next to a confirmed B-7 would fold into its line
  const lint = [
    flip(0.7) && { rule: 'B-1', level: 'warning' }, flip(0.7) && { rule: 'B-6', level: 'warning' }, flip(0.7) && { rule: 'B-6', level: 'hint' },
    h && { rule: 'B-7', level: 'hint' },
  ].filter(Boolean)
  return { ty, sw, ctx, h, c, overlap, structure, lint, flip, r }
}

function run(seed, mutant = null) {
  const st = state(seed)
  const { ty, sw, ctx } = st
  const v2 = v2From(sw, ty, FIVE)
  const findings = st.lint.map((f) => fnd(f.rule, { level: f.level }))
  const dismissed = {}
  const dismissedKeys = new Set()
  for (const f of findings) if (st.flip(0.15)) { dismissed[f.key] = { reason: 'r' }; dismissedKeys.add(f.key) }
  const b7 = findings.find((f) => f.rule === 'B-7')
  const entry = st.c && b7 ? judged({ rule: 'B-7', level: 'hint', outcome: 'confirmed', over: {} }) : null
  // the judged() entry builds its own finding; use that one as the B-7 finding of the run (the same rule and level)
  const all = entry ? [...findings.filter((f) => f.rule !== 'B-7'), entry.f] : findings
  if (entry && b7 && dismissedKeys.has(b7.key)) { dismissed[entry.f.key] = { reason: 'r' }; dismissedKeys.add(entry.f.key) }
  const breakers = st.overlap ? [breakerRow('overlap', 0.9, st.overlap === 'issue' ? 'breaker' : 'unsureItem')] : []
  const pairs = st.structure ? [pairRow('structure', 0.2, 0.9, st.structure === 'warning' ? 'perceptual' : 'unsureItem')] : []
  const runResult = runOf({ entries: entry ? [entry] : [], breakers, pairs })
  const o = { v2, ignored: {}, dismissed, context: CONTEXT, givenThisMessage: [], screen: SCREEN, fingerprint: 'fp1' }
  const keyOf = (f) => `${f.rule}|${f.level}`
  const levelOfLint = (f) => f.level

  const openLint = all.filter((f) => !dismissed[f.key])
  const own = []
  if (st.overlap) own.push({ rule: 'J:overlap', level: st.overlap })
  if (st.structure) own.push({ rule: 'J:structure', level: st.structure })
  const note = entry && !dismissed[entry.f.key] ? [{ rule: 'B-7', level: 'warning' }] : []
  const oracle = (fn) => new Set([...openLint.filter((f) => fn(f.rule, f.level)).map(keyOf), ...own.filter((x) => fn(x.rule, x.level)).map(keyOf), ...note.filter((x) => fn(x.rule, x.level)).map(keyOf)])
  const violations = new Set()
  const seen = {}

  // a mutant is a second way to compute the delivered set
  const draw = (rr, l) => (mutant === 'drawIgnoresType' ? O.draw(sw, { lint: true, opinion: true }, rr, l) : mutant === 'drawAnyLevel' ? LEVELS.some((x) => reported(rr, x) && swGet(sw, 'send', rr, x)) && O.typeOk(ty, rr, l) : O.draw(sw, ty, rr, l))
  const req = (rr, l) => (mutant === 'requestFollowsSend' ? O.draw(sw, ty, rr, l) : O.req(sw, ty, rr, l))
  const endR = (rr, l) => O.end(sw, ty, rr, l)

  // draw: lint part only (judge items are not given while drawing)
  const drawGot = S(eligibleSuggestions(all, { v2, column: 'send', levelOf: levelOfLint, dismissed, context: CONTEXT }).eligible)
  const drawWant = new Set(openLint.filter((f) => draw(f.rule, f.level)).map(keyOf))
  const drawReal = new Set(openLint.filter((f) => O.draw(sw, ty, f.rule, f.level)).map(keyOf))
  if (!setsEqual(mutant ? drawWant : drawGot, drawReal)) violations.add('inv_drawRouting')
  if (!mutant && !setsEqual(drawGot, drawWant)) violations.add('inv_drawRouting')
  if (drawReal.size > 0 && drawReal.size < openLint.length) seen.drawHeldBack = true

  // on request
  const reqLint = S(allFindingsForCheck(all, { v2, levelOf: levelOfLint, dismissed, context: CONTEXT }).findings.filter((t) => !t.closed).map((t) => t.finding))
  const reqJudge = S(collectJudgements(runResult, { ...o, channel: 'A' }).items)
  const reqGot = new Set([...reqLint, ...reqJudge])
  const reqWant = new Set([...openLint.filter((f) => req(f.rule, f.level)).map(keyOf), ...own.filter((x) => req(x.rule, x.level)).map(keyOf), ...note.filter((x) => req(x.rule, x.level)).map(keyOf)])
  if (!setsEqual(mutant === 'requestFollowsSend' ? reqWant : reqGot, oracle((a, b) => O.req(sw, ty, a, b)))) violations.add('inv_requestRouting')
  if (!mutant && !setsEqual(reqGot, reqWant)) violations.add('inv_requestRouting')
  if ([...reqGot].some((x) => x.endsWith('|hint') && !swGet(sw, 'send', x.split('|')[0], 'hint'))) seen.hintOnRequest = true
  if (reqGot.size > 0 && FIVE.some((id) => ty[ruleById(id).type] && !O.ruleActive(sw, id) && (findings.some((f) => f.rule === id) || own.some((x) => x.rule === id)))) seen.ruleOffHeld = true

  // end of turn
  const endLint = S(eligibleSuggestions(all, { v2, column: 'end', levelOf: levelOfLint, dismissed, context: CONTEXT, guards: mutant === 'endSendsDismissed' ? { dismissed: false } : {} }).eligible)
  const endJudge = S(collectJudgements(runResult, { ...o, channel: 'B' }).items)
  const endGot = new Set([...endLint, ...endJudge])
  const endWant = oracle(endR)
  if (!setsEqual(endGot, endWant)) violations.add('inv_endRouting')
  if (endGot.has('B-7|warning')) seen.confirmedEnd = true
  if ([...endJudge].some((x) => x.startsWith('J:'))) seen.opinionEnd = true
  // inv_extraTurn: the extra turn happens iff something is marked for the end of turn
  if ((endLint.size + endJudge.size > 0) !== (endWant.size > 0)) violations.add('inv_extraTurn')
  if (openLint.length > 0 && endWant.size === 0) seen.openNoExtra = true

  // Show me
  const view = buildView({ result: { findings: all, units: [], scope: { kind: 'page', pageName: 'p' }, checked: 0 } }, { ignored: {}, dismissed }, v2)
  const showGot = S(view.visible)
  const showWant = new Set(openLint.filter((f) => O.show(sw, ty, f.rule, f.level)).map(keyOf))
  if (!setsEqual(showGot, showWant)) violations.add('inv_showRouting')

  // the row under the message box (SRS-24 FR-11.1, showListSpec): the other lint rules are switched off first
  const onlyFive = GUARDRAIL_RULES.filter((x) => x.type === 'lint' && !FIVE.includes(x.id))
    .reduce((v, x) => x.reports.reduce((w, l) => withLevelSwitch(w, x.id, l, 'show', false), v), v2)
  const rowWant = FIVE.some((id) => isLint(id) && LEVELS.some((l) => O.show(sw, ty, id, l)))
  if (showListEnabled(onlyFive) !== rowWant) violations.add('inv_listLint')
  if (!rowWant && FIVE.some((id) => !isLint(id) && LEVELS.some((l) => O.show(sw, ty, id, l)))) seen.opinionShownNoList = true

  // run gate
  const lintWant = GUARDRAIL_RULES.filter((x) => x.type === 'lint' && FIVE.includes(x.id) && O.ok(sw, ty, ctx, x.id)).map((x) => x.id).sort()
  const lintGot = lintRuleIds(v2).filter((id) => FIVE.includes(id)).sort()
  if (lintGot.join() !== lintWant.join()) violations.add('inv_runGate')
  const ask = askSet(v2, 'request')
  for (const [id, q, list] of [['J:overlap', 'overlap', ask.breakers], ['J:structure', 'structure', ask.pairs]]) {
    if (list.includes(q) !== (ty.opinion && O.ruleActive(sw, id))) violations.add('inv_runGate')
  }
  if (opinionGate(v2, ctx).ok !== (ty.opinion && ctx.decisionsEnabled && ctx.primaryKeyValid)) violations.add('inv_runGate')
  return { violations, seen }
}

describe('SRS-20 AC-5 routing against the Quint model, whole states (inv_drawRouting, inv_requestRouting, inv_endRouting, inv_extraTurn, inv_runGate)', () => {
  it('SRS-20 AC-5: 3,000 seeded states of B-1, B-6, B-7, J:overlap, J:structure hold every invariant, and the witnesses occur', () => {
    const all = new Set()
    const seen = {}
    for (let s = 1; s <= 3000; s += 1) {
      const r = run(s)
      for (const v of r.violations) all.add(v)
      Object.assign(seen, r.seen)
    }
    expect([...all]).toEqual([])
    for (const k of ['drawHeldBack', 'hintOnRequest', 'ruleOffHeld', 'confirmedEnd', 'opinionEnd', 'openNoExtra', 'opinionShownNoList']) expect(seen[k], `witness ${k}`).toBe(true)
  }, 30000)

  it('SRS-20 AC-5: non-vacuity, a wrong route breaks its invariant', () => {
    const hit = (mutant) => { for (let s = 1; s <= 3000; s += 1) if (run(s, mutant).violations.size > 0) return true; return false }
    expect(hit('requestFollowsSend')).toBe(true)
    expect(hit('drawIgnoresType')).toBe(true)
    expect(hit('drawAnyLevel')).toBe(true)
    expect(hit('endSendsDismissed')).toBe(true)
  })
})
