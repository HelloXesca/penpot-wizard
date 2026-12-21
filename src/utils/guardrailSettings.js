// SRS-20 FR-11, FR-4.4, NFR-8: the pure logic of `guardrails.v2` (decode, effective readers, delta writers and the
// migration from the SRS-15 / SRS-16 settings). No store imports. Mirrors specs/quint/srs20_guardrails_settings.qnt
// (migVal, migType, migDec).
import { RULE_TYPES, GUARDRAIL_RULES, LEVELS, COLUMNS, ruleById, isLocked, isReported, isConfirmedWarning } from './guardrailRules';
import { switchesFor } from './beautyRulesInfo';

export const GUARDRAILS_V2_KEY = 'guardrails.v2';

/** FR-11.4: the one-time note, exact text. */
export const DECISION_MODEL_NOTE = 'Opinion rules now use gpt-6-luna (Luna Decisions) through OpenAI. TypeSafe Jev needs OpenRouter as your provider.';

/** FR-11.1: stored form `{ v: 2, types: { [typeId]: { on } }, rules: { [ruleId]: { [level]: { show?, send?, end? } } } }`, deltas only. */
export const emptyGuardrailsV2 = () => ({ v: 2, types: {}, rules: {} });

const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const own = (o, k) => (isObj(o) && Object.hasOwn(o, k) ? o[k] : undefined);

/**
 * Any value to the normalised sparse delta. Unknown type ids, rule ids, levels and fields are dropped, as are
 * non-boolean values, values equal to the default (so a later release can change a default) and values of
 * locked switches. Unreported levels are kept (FR-4.4). Key order is the registry's, so equal settings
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
          if (typeof x === 'boolean' && !isLocked(rule.id, level, column) && x !== rule.defaults[level][column]) cols[column] = x;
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

/** The effective switch: stored value or default. A locked switch, or an unknown rule, level or column, reads false. */
export function levelSwitch(v2, ruleId, level, column) {
  const rule = ruleById(ruleId);
  if (!rule || !LEVELS.includes(level) || !COLUMNS.includes(column)) return false;
  if (isLocked(ruleId, level, column)) return false;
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
 * a boolean, the switch is locked, or the rule does not report the level (no switch there, FR-4.4).
 */
export function withLevelSwitch(v2, ruleId, level, column, value) {
  if (!ruleById(ruleId) || !LEVELS.includes(level) || !COLUMNS.includes(column) || typeof value !== 'boolean') return v2;
  if (isLocked(ruleId, level, column) || !isReported(ruleId, level)) return v2;
  const c = copy(v2);
  if (!isObj(c.rules)) c.rules = {};
  if (!isObj(c.rules[ruleId])) c.rules[ruleId] = {};
  if (!isObj(c.rules[ruleId][level])) c.rules[ruleId][level] = {};
  c.rules[ruleId][level][column] = value;
  return normaliseGuardrailsV2(c);
}

/**
 * FR-11.2 to FR-11.4: today's settings (the output of decodeGuardrails) to the v2 deltas, the decision model and
 * whether the one-time note is due. All three levels of every rule are migrated, reported or not. `attachPicture`
 * is not migrated (FR-7: a picture always goes with findings).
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
        show = false;
        send = hint ? o.judgeIncludeUnsure : true;
        end = send && o.reviewAfterTurn && o.judgeInReview;
      } else if (isConfirmedWarning(rule.id, level)) {
        show = false;
        send = o.suggest && s.suggest;
        end = send && o.reviewAfterTurn && o.judgeInReview;
      } else {
        show = o.showRow && s.show && (!hint || o.showHints);
        send = o.suggest && s.suggest && (!hint || o.includeHints);
        end = send && o.reviewAfterTurn;
      }
      rules[rule.id][level] = { show: !!show, send: !!send, end: !!end };
    }
  }
  const jev = o.judgeModel === 'jev';
  return {
    v2: normaliseGuardrailsV2({ v: 2, types, rules }),
    decisionModel: jev && primaryProvider === 'openrouter' ? 'jev' : 'luna',
    // Q2: the note's text names OpenAI, so only an OpenAI user gets it
    showDecisionModelNote: jev && primaryProvider === 'openai',
  };
}
