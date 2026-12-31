// SRS-20 FR-11, FR-4.4, NFR-8: the pure logic of `guardrails.v2` (decode, effective readers, delta writers and the
// migration from the SRS-15 / SRS-16 settings). No store imports. Mirrors specs/quint/srs20_guardrails_settings.qnt
// (migVal, migType, migDec).
import { RULE_TYPES, GUARDRAIL_RULES, LEVELS, COLUMNS, ruleById, isReported, isConfirmedWarning } from './guardrailRules';
import { switchesFor, ruleInfo } from './beautyRulesInfo';

export const GUARDRAILS_V2_KEY = 'guardrails.v2';

/** FR-11.1: stored form `{ v: 2, types: { [typeId]: { on } }, rules: { [ruleId]: { [level]: { show?, send?, end? } } } }`, deltas only. */
export const emptyGuardrailsV2 = () => ({ v: 2, types: {}, rules: {} });

const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const own = (o, k) => (isObj(o) && Object.hasOwn(o, k) ? o[k] : undefined);

/**
 * Any value to the normalised sparse delta. Unknown type ids, rule ids, levels and fields are dropped, as are
 * non-boolean values and values equal to the default (so a later release can change a default). Unreported levels are kept (FR-4.4). Key order is the registry's, so equal settings
 * stringify equally. The stored `v` is not checked; the output is always v: 2. Never throws (NFR-8).
 */
export function normaliseGuardrailsV2(value) {
  const out = emptyGuardrailsV2();
  if (!isObj(value)) return out;
  if (isObj(value.types)) {
    for (const t of RULE_TYPES) {
      const e = own(value.types, t.id);
      if (isObj(e) && typeof e.on === 'boolean' && e.on !== t.defaultOn) out.types[t.id] = { on: e.on };
    }
  }
  if (isObj(value.rules)) {
    for (const rule of GUARDRAIL_RULES) {
      const r = own(value.rules, rule.id);
      if (!isObj(r)) continue;
      const levels = {};
      for (const level of LEVELS) {
        const l = own(r, level);
        if (!isObj(l)) continue;
        const cols = {};
        for (const column of COLUMNS) {
          const x = own(l, column);
          if (typeof x === 'boolean' && x !== rule.defaults[level][column]) cols[column] = x;
        }
        if (Object.keys(cols).length) levels[level] = cols;
      }
      if (Object.keys(levels).length) out.rules[rule.id] = levels;
    }
  }
  return out;
}

export function decodeGuardrailsV2(raw) {
  try {
    return normaliseGuardrailsV2(JSON.parse(raw));
  } catch {
    return emptyGuardrailsV2();
  }
}

/** The type's On switch: the stored value or the type's default; unknown type: false. */
export function typeOn(v2, typeId) {
  const t = RULE_TYPES.find((x) => x.id === typeId);
  if (!t) return false;
  const e = own(own(v2, 'types'), typeId);
  return typeof e?.on === 'boolean' ? e.on : t.defaultOn;
}

/** The effective switch: stored value or default. An unknown rule, level or column reads false. */
export function levelSwitch(v2, ruleId, level, column) {
  const rule = ruleById(ruleId);
  if (!rule || !LEVELS.includes(level) || !COLUMNS.includes(column)) return false;
  const x = own(own(own(own(v2, 'rules'), ruleId), level), column);
  return typeof x === 'boolean' ? x : rule.defaults[level][column];
}

const copy = (v2) => JSON.parse(JSON.stringify(isObj(v2) ? v2 : emptyGuardrailsV2()));

/** A new value with one type switch set; the same value back for an unknown type or a non-boolean. */
export function withTypeOn(v2, typeId, on) {
  if (!RULE_TYPES.some((t) => t.id === typeId) || typeof on !== 'boolean') return v2;
  const c = copy(v2);
  if (!isObj(c.types)) c.types = {};
  c.types[typeId] = { on };
  return normaliseGuardrailsV2(c);
}

/**
 * A new value with one switch set; the same value back when the rule, level or column is unknown, the value is not
 * a boolean, or the rule does not report the level (no switch there, FR-4.4).
 */
export function withLevelSwitch(v2, ruleId, level, column, value) {
  if (!ruleById(ruleId) || !LEVELS.includes(level) || !COLUMNS.includes(column) || typeof value !== 'boolean') return v2;
  if (!isReported(ruleId, level)) return v2;
  const c = copy(v2);
  if (!isObj(c.rules)) c.rules = {};
  if (!isObj(c.rules[ruleId])) c.rules[ruleId] = {};
  if (!isObj(c.rules[ruleId][level])) c.rules[ruleId][level] = {};
  c.rules[ruleId][level][column] = value;
  return normaliseGuardrailsV2(c);
}

/**
 * SRS-24 FR-6.8, "rules that are off stay off": for every reported Opinion level and confirmed Warning whose Send and
 * End are both off, Show me is stored as off. A Hint needs no entry: its default is off. Pure and idempotent; the same
 * value back when nothing changes. Quint unlockVal.
 */
export function unlockShow(v2) {
  let next = v2;
  for (const rule of GUARDRAIL_RULES) {
    for (const level of rule.reports) {
      if (rule.type !== 'opinion' && !isConfirmedWarning(rule.id, level)) continue;
      if (!levelSwitch(next, rule.id, level, 'show')) continue;
      if (levelSwitch(next, rule.id, level, 'send') || levelSwitch(next, rule.id, level, 'end')) continue;
      next = withLevelSwitch(next, rule.id, level, 'show', false);
    }
  }
  return next;
}

/**
 * SRS-24 FR-6.8, "new rules respect that choice": when no Opinion rule of before SRS-24 FR-9 has a switch on, every
 * switch of the six new rules is stored as off. Pure and idempotent; the same value back when nothing changes.
 */
export function newRulesFollow(v2) {
  const opinion = GUARDRAIL_RULES.filter((r) => r.type === 'opinion');
  // ruleActive of guardrailRouting.js (which imports this file): some switch of a reported level is on
  const active = (r) => r.reports.some((level) => COLUMNS.some((column) => levelSwitch(v2, r.id, level, column)));
  if (opinion.some((r) => r.kind !== 'finding' && active(r))) return v2;
  let next = v2;
  for (const rule of opinion.filter((r) => r.kind === 'finding')) {
    for (const level of rule.reports) {
      for (const column of COLUMNS) {
        if (levelSwitch(next, rule.id, level, column)) next = withLevelSwitch(next, rule.id, level, column, false);
      }
    }
  }
  return next;
}

/**
 * SRS-24 FR-6.8 (v1.1): `main_action` got a Hint level. Decided per column (Show me, Send, End): its Hint switch is
 * stored off when its Warning switch of that column is off, or when no older Opinion rule (not a finding question) has
 * a Hint switch of that column on. So no route starts to ask it. It never turns a switch on. Pure and idempotent; the
 * same value back when nothing changes. Quint hintVal.
 */
export const NEW_HINT_RULES = Object.freeze(['J:main_action']);

export function newHintFollows(v2) {
  const older = GUARDRAIL_RULES.filter((r) => r.type === 'opinion' && r.kind !== 'finding' && r.reports.includes('hint'));
  let next = v2;
  for (const column of COLUMNS) {
    const olderOff = older.every((r) => !levelSwitch(v2, r.id, 'hint', column));
    for (const id of NEW_HINT_RULES) {
      if (!olderOff && levelSwitch(v2, id, 'warning', column)) continue;
      if (levelSwitch(next, id, 'hint', column)) next = withLevelSwitch(next, id, 'hint', column, false);
    }
  }
  return next;
}

/**
 * SRS-24 D-20: Show me of the Hint level is stored as on for every Opinion rule that reports hints and has some switch
 * on, so its unsure opinions are on the AI review card. A rule that is off stays off; defaults do not change. No
 * question is added (AC-52). Pure and idempotent; the same value back when nothing changes. Quint hintShowVal.
 */
export function hintShowOnce(v2) {
  let next = v2;
  for (const rule of GUARDRAIL_RULES) {
    if (rule.type !== 'opinion' || !rule.reports.includes('hint')) continue;
    // ruleActive of guardrailRouting.js (which imports this file), read from the input
    if (!rule.reports.some((level) => COLUMNS.some((column) => levelSwitch(v2, rule.id, level, column)))) continue;
    if (!levelSwitch(next, rule.id, 'hint', 'show')) next = withLevelSwitch(next, rule.id, 'hint', 'show', true);
  }
  return next;
}

/**
 * FR-11.2 to FR-11.4: today's settings (the output of decodeGuardrails) to the v2 deltas, and the decision model.
 * All three levels of every rule are migrated, reported or not. `attachPicture` is not migrated (FR-7: a picture always goes with findings).
 */
export function migrateGuardrails(old, { primaryProvider } = {}) {
  const o = old;
  const types = { lint: { on: o.showRow || o.suggest }, opinion: { on: o.suggest && o.judge } };
  const rules = {};
  for (const rule of GUARDRAIL_RULES) {
    const s = rule.type === 'lint' ? switchesFor(o.rules, rule.id) : null;
    rules[rule.id] = {};
    for (const level of LEVELS) {
      const hint = level === 'hint';
      let show, send, end;
      if (rule.type === 'opinion') {
        send = hint ? o.judgeIncludeUnsure : true;
        end = send && o.reviewAfterTurn && o.judgeInReview;
        show = o.showRow && !hint && (send || end); // SRS-24 FR-6.8: never the only switch on after the change
      } else if (isConfirmedWarning(rule.id, level)) {
        send = o.suggest && s.suggest;
        end = send && o.reviewAfterTurn && o.judgeInReview;
        show = o.showRow && s.show && (send || end);
      } else {
        // SRS-25 D-5: a rule whose Hints are not shown by default keeps that, as no user chose it before the rule existed
        const hintsHidden = ruleInfo(rule.id)?.showHint === false;
        show = o.showRow && s.show && (!hint || (o.showHints && !hintsHidden));
        // SRS-26 FR-7.2: a hint that is sent by default did not exist before, so it keeps that default
        send = o.suggest && s.suggest && (!hint || o.includeHints || rule.defaults[level].send);
        end = send && o.reviewAfterTurn;
      }
      rules[rule.id][level] = { show: !!show, send: !!send, end: !!end };
    }
  }
  const jev = o.judgeModel === 'jev';
  return {
    v2: normaliseGuardrailsV2({ v: 2, types, rules }),
    decisionModel: jev && primaryProvider === 'openrouter' ? 'jev' : 'luna',
  };
}
