// SRS-20 FR-3, FR-4.4, FR-2.5: the pure view logic of the Guardrails tab (filters, topic groups, tri-state aggregates,
// bulk clicks, labels). No store imports, relative imports only (same rule as guardrailRules.js).
// Mirrors specs/quint/srs20_guardrails_settings.qnt: liveSpec, aggOf, ruleAgg, headerAgg, clickRow, clickHeader, and the
// invariants inv_ruleAgg, inv_headerCompose, inv_bulkScoped, inv_bulkUniform, inv_rowUniform.
import { GUARDRAIL_RULES, RULE_TYPES, TOPICS, LEVELS, isLocked } from './guardrailRules';
import { levelSwitch, withLevelSwitch } from './guardrailSettings';

export const FILTERS = Object.freeze(['all', 'lint', 'opinion']);
export const LEVEL_NAMES = Object.freeze({ issue: 'Issue', warning: 'Warning', hint: 'Hint' });
/** FR-3.3: the three columns, exact copy. */
export const COLUMN_INFO = Object.freeze([
  { id: 'show', name: 'Show me', description: 'In your list under the message box' },
  { id: 'send', name: 'Send to agent', description: 'While the agent draws, with a picture of the part. When it asks for a check, it gets every level of the rules that are on' },
  { id: 'end', name: 'End of turn', description: 'Sent again when the agent finishes, if still open. Costs one more agent reply per message' },
]);
export const LOCK_TITLE_OPINION = 'Opinions go to the agent only';
export const LOCK_TITLE_CONFIRMED = 'Confirmed warnings go to the agent only';
export const CONFIRMED_NOTE = 'Only when an opinion confirms the hint';

const columnName = (column) => COLUMN_INFO.find((c) => c.id === column)?.name ?? column;

/** Quint inFilter. */
export const inFilter = (filter, rule) => filter === 'all' || rule.type === filter;

const rulesIn = (filter) => GUARDRAIL_RULES.filter((r) => inFilter(filter, r));

/** FR-3.1: 'All · 35', 'Lint · 22', 'Opinion · 13'. */
export function filterButtons() {
  return [
    { id: 'all', label: `All · ${GUARDRAIL_RULES.length}` },
    ...RULE_TYPES.map((t) => ({ id: t.id, label: `${t.name} · ${typeCount(t.id)}` })),
  ];
}

export const typeCount = (typeId) => GUARDRAIL_RULES.filter((r) => r.type === typeId).length;

/** FR-3.2: topics in table order, empty ones left out; the label counts follow the filter. */
export function topicGroups(filter) {
  const out = [];
  for (const t of TOPICS) {
    const rules = rulesIn(filter).filter((r) => r.topic === t.id);
    if (!rules.length) continue;
    const parts = [t.name];
    for (const type of RULE_TYPES) {
      const n = rules.filter((r) => r.type === type.id).length;
      if (n > 0) parts.push(`${n} ${type.id}`);
    }
    out.push({ id: t.id, name: t.name, label: parts.join(' · '), rules });
  }
  return out;
}

/** Quint liveSpec: the reported levels of a rule that are not locked in the column, in the order Issue, Warning, Hint. */
export const liveLevels = (rule, column) => LEVELS.filter((l) => rule.reports.includes(l) && !isLocked(rule.id, l, column));

/** FR-3.7: a rule with two or more reported levels gets an expand button. */
export const isMultiLevel = (rule) => rule.reports.length >= 2;

/** Quint aggOf. */
export function aggOf(values) {
  if (values.length > 0 && values.every(Boolean)) return 'on';
  return values.some(Boolean) ? 'mixed' : 'off';
}

export const ruleAgg = (v2, rule, column) => aggOf(liveLevels(rule, column).map((l) => levelSwitch(v2, rule.id, l, column)));

export function headerAgg(v2, filter, column) {
  const values = [];
  for (const r of rulesIn(filter)) for (const l of liveLevels(r, column)) values.push(levelSwitch(v2, r.id, l, column));
  return aggOf(values);
}

/** False only when no rule of the filter has a live switch in the column (Show me under Opinion). */
export const headerHasLive = (filter, column) => rulesIn(filter).some((r) => liveLevels(r, column).length > 0);

export const ariaChecked = (agg) => (agg === 'on' ? 'true' : agg === 'mixed' ? 'mixed' : 'false');

function setMany(v2, keys, value) {
  let next = v2;
  for (const [ruleId, level, column] of keys) next = withLevelSwitch(next, ruleId, level, column, value);
  return next;
}

/** Quint clickRow: every live level of the rule in the column goes on unless all were on, then off. One value back. */
export function clickRule(v2, ruleId, column) {
  const rule = GUARDRAIL_RULES.find((r) => r.id === ruleId);
  if (!rule) return v2;
  const live = liveLevels(rule, column);
  if (!live.length) return v2;
  return setMany(v2, live.map((l) => [ruleId, l, column]), ruleAgg(v2, rule, column) !== 'on');
}

/** Quint clickHeader: only the rules of the filter and only the column. One value back. */
export function clickHeader(v2, filter, column) {
  const keys = [];
  for (const r of rulesIn(filter)) for (const l of liveLevels(r, column)) keys.push([r.id, l, column]);
  if (!keys.length) return v2;
  return setMany(v2, keys, headerAgg(v2, filter, column) !== 'on');
}

/** FR-3.6: the title of a locked switch, null when it is not locked. `level` may be null for an Opinion's rule control. */
export function lockTitle(rule, level, column) {
  if (level === null || level === undefined) return rule.type === 'opinion' && column === 'show' ? LOCK_TITLE_OPINION : null;
  if (!isLocked(rule.id, level, column)) return null;
  return rule.type === 'opinion' ? LOCK_TITLE_OPINION : LOCK_TITLE_CONFIRMED;
}

/** FR-3.7: labels of the level switches. */
export function levelSwitchLabel(column, ruleName, level) {
  const lv = LEVEL_NAMES[level];
  if (column === 'show') return `Show me ${ruleName} ${lv}`;
  if (column === 'send') return `Send ${ruleName} ${lv} to agent`;
  return `${ruleName} ${lv} at end of turn`;
}
export const ruleControlLabel = (column, ruleName) => `${columnName(column)} ${ruleName}, all levels`;
export const headerControlLabel = (column) => `${columnName(column)}: all rules shown`;

/** FR-2.5: the text around the "Models" link of the Opinion status line; null when there is nothing to say. */
export function opinionStatus(gate) {
  if (!gate || gate.ok || gate.reason === 'off') return null;
  if (gate.reason === 'decisions-off') return { before: 'Not running: Decisions is off in ', after: '.' };
  if (gate.reason === 'key') return { before: `Not running: needs a valid ${gate.provider || 'provider'} key. Add it in `, after: '.' };
  return null;
}
