// SRS-20 FR-4, FR-5, FR-6: where a finding goes, by channel, and which rules run. Pure: no store imports. Mirrors
// specs/quint/srs20_guardrails_settings.qnt name by name (typeOk, ruleActive, routeDrawSpec, routeReqSpec,
// routeShowSpec, routeEndSpec, produce's ok). Every caller turns a finding into (ruleId, level) first (lintLevel, outcomeLevel,
// routedLevel) and then asks one of the routes: no function here takes a "confirmed" flag.
//
// The judge code keeps its channel values 'A' and 'B' (ledger tags, logs). In SRS-20 words, A (the beauty-judge
// tool) is "on request" and B (the review round) is "end of turn": JUDGE_CHANNEL_ROUTE is the mapping.
import {
  RULE_TYPES, GUARDRAIL_RULES, COLUMNS, CONFIRMED_WARNING_RULES, ruleById, isReported, isConfirmedWarning,
} from './guardrailRules';
import { typeOn, levelSwitch } from './guardrailSettings';
import { isHealthRule, HEALTH_NOT_SENT } from './beautyRulesInfo';

/** FR-4.1, FR-4.5: the words the agent and the user read. */
export const LEVEL_WORD = Object.freeze({ issue: 'Issue', warning: 'Warning', hint: 'Hint' });
/** The judge code's channel value to the route of this module ('A' is the tool, on request; 'B' the review round). */
export const JUDGE_CHANNEL_ROUTE = Object.freeze({ A: 'request', B: 'end' });

/** FR-4.2. 'warning' -> 'warning', 'issue' -> 'issue', anything else -> 'hint'. */
export function lintLevel(finding) {
  const l = finding?.level;
  return l === 'warning' || l === 'issue' ? l : 'hint';
}

/** FR-4.3. A judgement of its own: breaker -> issue, perceptual -> warning, unsureItem -> hint; anything else null. */
export function outcomeLevel(outcome) {
  if (outcome === 'breaker') return 'issue';
  if (outcome === 'perceptual') return 'warning';
  if (outcome === 'unsureItem') return 'hint';
  return null;
}

/** FR-5.6. A note on a lint finding: its lint level, except a hint the judge confirmed, which is a Warning. */
export function routedLevel(finding, judgement) {
  const l = lintLevel(finding);
  return l === 'hint' && judgement?.outcome === 'confirmed' ? 'warning' : l;
}

/** Quint typeOk. Unknown rule: false. */
export function typeOk(v2, ruleId, level) {
  const rule = ruleById(ruleId);
  if (!rule) return false;
  return typeOn(v2, rule.type) && (!isConfirmedWarning(ruleId, level) || typeOn(v2, 'opinion'));
}

/** Quint ruleActive, FR-6.2: some switch of a reported level, in any column, is on. SRS-24 FR-6.8: Show me alone
 * keeps a rule on. Does not look at the type. */
export function ruleActive(v2, ruleId) {
  const rule = ruleById(ruleId);
  if (!rule) return false;
  return rule.reports.some((level) => COLUMNS.some((column) => levelSwitch(v2, ruleId, level, column)));
}

/** Quint routeDrawSpec, FR-5.1. */
export const routeDraw = (v2, ruleId, level) => isReported(ruleId, level) && typeOk(v2, ruleId, level) && levelSwitch(v2, ruleId, level, 'send');
/** Quint routeReqSpec, FR-5.9. */
export const routeRequest = (v2, ruleId, level) => typeOk(v2, ruleId, level) && ruleActive(v2, ruleId) && isReported(ruleId, level);
/** Quint routeEndSpec, FR-5.3. */
export const routeEnd = (v2, ruleId, level) => isReported(ruleId, level) && typeOk(v2, ruleId, level) && levelSwitch(v2, ruleId, level, 'end');
/** FR-5.2, SRS-24 FR-6.8. Both types; a confirmed Warning also needs Opinion on (typeOk). Quint routeShowSpec. */
export const routeShow = (v2, ruleId, level) => isReported(ruleId, level) && typeOk(v2, ruleId, level)
  && levelSwitch(v2, ruleId, level, 'show');

/** SRS-24 FR-6.8: some rule of the type can show a finding in the list. */
export const showWanted = (v2, type) => GUARDRAIL_RULES.some((r) => r.type === type && r.reports.some((l) => routeShow(v2, r.id, l)));

const ROUTES = { draw: routeDraw, request: routeRequest, end: routeEnd, show: routeShow };
/** One entry point: route is 'draw' | 'request' | 'end' | 'show'. Unknown route: false. */
export function routes(route, v2, ruleId, level) {
  const fn = Object.hasOwn(ROUTES, route) ? ROUTES[route] : null;
  return fn ? fn(v2, ruleId, level) : false;
}

const opinionType = RULE_TYPES.find((t) => t.id === 'opinion');

/** FR-6.1. ctx = { decisionsEnabled, primaryKeyValid }. */
export function opinionGate(v2, ctx) {
  if (!typeOn(v2, 'opinion')) return { ok: false, reason: 'off' };
  return opinionType.canRun(ctx);
}

/** Quint produce's ok, FR-6.2, FR-6.4. */
export function ruleRuns(v2, ruleId, ctx) {
  const rule = ruleById(ruleId);
  if (!rule) return false;
  return typeOn(v2, rule.type) && ruleActive(v2, ruleId) && (rule.type !== 'opinion' || opinionGate(v2, ctx).ok);
}

// SRS-25 FR-6.1: the health rules are Lint rules of their own run; the page lint never gets them
const pageLint = (r) => r.type === 'lint' && !isHealthRule(r.id);

/** FR-6.2, FR-6.5: ids of the lint rules that run, in registry order. [] when Lint is off. */
export function lintRuleIds(v2) {
  if (!typeOn(v2, 'lint')) return [];
  return GUARDRAIL_RULES.filter((r) => pageLint(r) && ruleActive(v2, r.id)).map((r) => r.id);
}

/** FR-6.5: Lint is on and some lint rule has a live switch on in one of `columns`. */
export function lintWanted(v2, columns = COLUMNS) {
  if (!typeOn(v2, 'lint')) return false;
  return GUARDRAIL_RULES.some((r) => pageLint(r) && r.reports.some((l) => columns.some((c) => levelSwitch(v2, r.id, l, c))));
}

/** SRS-24 FR-11.1: the row under the message box holds measured findings, so it needs a lint rule with Show me (Quint showListSpec). */
export const showListEnabled = (v2) => showWanted(v2, 'lint');

/** FR-5.9, FR-10.4: names of the rules of `type` that are off (type on, not ruleActive). */
export function rulesOffNames(v2, type) {
  if (!typeOn(v2, type)) return [];
  return GUARDRAIL_RULES.filter((r) => r.type === type && !isHealthRule(r.id) && !ruleActive(v2, r.id)).map((r) => r.name);
}

/** The switch that decides whether a health finding goes to the agent after a turn (D-5.2-2). */
export const HEALTH_SEND_COLUMN = 'send';

/** SRS-25 FR-6.5: the health rules that run after a turn: Lint is on, and Show me or Send is on at a level. */
export function healthRuleIds(v2) {
  if (!typeOn(v2, 'lint')) return [];
  // H-7 needs every layer: never after a turn
  return GUARDRAIL_RULES.filter((r) => isHealthRule(r.id) && r.id !== 'H-7' && r.reports.some((l) => ['show', HEALTH_SEND_COLUMN].some((c) => levelSwitch(v2, r.id, l, c))))
    .map((r) => r.id);
}

export const healthWanted = (v2) => healthRuleIds(v2).length > 0;

export const healthSends = (v2, ruleId, level) => !HEALTH_NOT_SENT.includes(ruleId) && isReported(ruleId, level)
  && typeOk(v2, ruleId, level) && levelSwitch(v2, ruleId, level, HEALTH_SEND_COLUMN);

const hasEnd = (v2, rule) => rule.reports.some((l) => levelSwitch(v2, rule.id, l, 'end'));

/**
 * FR-6.3, FR-6.4, D-4. mode 'request' | 'end'. Which questions one judge run may ask. Does not check the gate: the
 * caller does. With the Opinion type off all four are empty.
 * @returns {{ breakers: string[], pairs: string[], findings: string[], checkRules: string[] }}
 */
export function askSet(v2, mode) {
  const out = { breakers: [], pairs: [], findings: [], checkRules: [] };
  const bucket = { breaker: out.breakers, pair: out.pairs, finding: out.findings }; // SRS-24 FR-9.9
  if (!typeOn(v2, 'opinion')) return out;
  const keep = (r) => ruleActive(v2, r.id) && (mode !== 'end' || hasEnd(v2, r));
  for (const r of GUARDRAIL_RULES) {
    if (r.type !== 'opinion' || !keep(r)) continue;
    bucket[r.kind].push(r.question);
  }
  out.checkRules = lintRuleIds(v2).filter((id) => mode !== 'end' || hasEnd(v2, ruleById(id)));
  return out;
}

/** FR-5.3: the end-of-turn judge run is wanted. */
export function endJudgeWanted(v2) {
  if (!typeOn(v2, 'opinion')) return false;
  const a = askSet(v2, 'end');
  if (a.breakers.length || a.pairs.length || a.findings.length) return true;
  return typeOn(v2, 'lint') && CONFIRMED_WARNING_RULES.some((id) => levelSwitch(v2, id, 'warning', 'end'));
}
