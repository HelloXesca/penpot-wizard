// SRS-24 FR-4: how noticeable a lint finding is. Which findings are asked about, on which units, what the answer
// reads as, and which findings go first. Pure: no store, no network, no Date, no random.
//
// Maps to specs/lean/srs24/Srs24/Impact.lean: readImpact (readImpact), highFirst (highFirst, one group).
// Deliberate difference: Lean takes any Nat (the score in hundredths); here a score outside 0..3, or not a finite
// number, reads as not judged.
import { FOLLOW_UP_SET } from '../assets/judgeQuestions';
import { variantOf } from '../assets/findingTexts';
import { mathsOf, MAX_IMPACT_UNITS, MAX_IMPACT_RULES } from './judgeCombine';

const { instructions, criteria, thresholds, never, problems } = FOLLOW_UP_SET.impact;

/** FR-4.4: the level nearest to the score; the confidence is not used. null: not judged. */
export function readImpact(answer) {
  if (answer?.type !== 'score') return null;
  const s = answer.score;
  if (typeof s !== 'number' || !Number.isFinite(s) || s < 0 || s > criteria.length - 1) return null;
  return s >= thresholds.high ? 'high' : s >= thresholds.medium ? 'medium' : 'low';
}

/** FR-4.2: what a finding is asked about, its rule or its variant of Appendix A; null: never asked. */
export function impactSubject(finding) {
  const rule = finding?.rule;
  const owner = finding?.owner?.id;
  if (never.includes(rule) || finding?.stale === true || typeof owner !== 'string' || owner === '') return null;
  const variant = variantOf(finding);
  const id = variant && Object.hasOwn(problems, `${rule}/${variant}`) ? `${rule}/${variant}` : rule;
  if (!Object.hasOwn(problems, id)) return null;
  const name = `impact_${id.toLowerCase().replace('-', '').replace(/[^a-z0-9]+/g, '_')}`;
  return { id, rule, variant: id === rule ? null : variant, name };
}

/** FR-4.1. Nothing of the design goes into the text. */
export const impactQuestion = (subject) =>
  ({ type: 'score', instructions: instructions.replace('<problem>', problems[subject.id]), criteria: [...criteria] });

const excessOf = (f) => (Number.isFinite(f?.excess) ? f.excess : 0);
const byExcess = (a, b) => b.excess - a.excess || a.first - b.first;

/**
 * FR-4.2, FR-4.3.
 * @returns {{ byUnit: Map<string, object[]>, added: object[] }} byUnit: the subjects to ask per pictured unit;
 *   added: the units pictured for impact only, largest excess first.
 */
export function impactPlan(lint, { checkUnitIds = [], opinionAsked = false, enabled = true } = {}) {
  const byUnit = new Map();
  if (!enabled) return { byUnit, added: [] };
  const units = new Map(); // unit id -> { owner, subjects }
  (lint?.findings ?? []).forEach((f, index) => {
    const s = impactSubject(f);
    if (!s) return;
    let u = units.get(f.owner.id);
    if (!u) units.set(f.owner.id, (u = { owner: f.owner, subjects: new Map() }));
    let row = u.subjects.get(s.id);
    if (!row) u.subjects.set(s.id, (row = { ...s, level: 'hint', excess: 0, first: index, findings: [] }));
    row.findings.push(f);
    if (mathsOf(f) === 'warning') row.level = 'warning';
    row.excess = Math.max(row.excess, excessOf(f));
  });

  const isCheck = new Set(checkUnitIds);
  const rank = (r) => (r.level === 'warning' ? 0 : 1);
  const asked = (u) => [...u.subjects.values()].sort((a, b) => rank(a) - rank(b) || byExcess(a, b)).slice(0, MAX_IMPACT_RULES);
  const added = [];
  if (opinionAsked) {
    const wanted = [];
    for (const [unitId, u] of units) {
      const warnings = [...u.subjects.values()].filter((r) => r.level === 'warning');
      if (isCheck.has(unitId) || !warnings.length) continue;
      wanted.push({ unitId, u, excess: Math.max(...warnings.map((r) => r.excess)), first: Math.min(...warnings.map((r) => r.first)) });
    }
    for (const { unitId, u, excess } of wanted.sort(byExcess).slice(0, MAX_IMPACT_UNITS)) {
      const o = u.owner;
      added.push({ unitId, name: o.name, role: o.role, path: o.path, level: 'warning', excess });
    }
  }
  for (const id of [...checkUnitIds, ...added.map((a) => a.unitId)]) {
    const u = units.get(id);
    if (u) byUnit.set(id, asked(u));
  }
  return { byUnit, added };
}

/**
 * FR-4.6: every item keeps a slot of its own group; within a group the High ones come first, both kinds in the order
 * of today. Without a High item the same array comes back.
 */
export function highFirst(items, groupOf, isHigh) {
  if (!items.some((x) => isHigh(x))) return items;
  const groups = new Map();
  for (const x of items) {
    const g = groupOf(x);
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(x);
  }
  for (const [g, list] of groups) groups.set(g, [...list.filter((x) => isHigh(x)), ...list.filter((x) => !isHigh(x))]);
  const next = new Map();
  return items.map((x) => {
    const g = groupOf(x);
    const i = next.get(g) ?? 0;
    next.set(g, i + 1);
    return groups.get(g)[i];
  });
}
