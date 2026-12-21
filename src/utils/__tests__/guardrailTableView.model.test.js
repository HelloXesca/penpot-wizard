// SRS-20 AC-3 (FR-3.4, FR-3.5, FR-3.6, FR-4.4): the tri-state controls on the REAL 35-rule registry, against the
// invariants of specs/quint/srs20_guardrails_settings.qnt (inv_ruleAgg, inv_headerCompose, inv_bulkScoped,
// inv_bulkUniform, inv_rowUniform). Bounds: 200 seeds x 40 random steps (toggle one level switch, click a rule control,
// click a header under a random filter, change the filter, toggle a type). A passing bounded run is evidence, not proof.
import { describe, it, expect, beforeAll } from 'vitest';
import { GUARDRAIL_RULES, LEVELS, COLUMNS, isLocked, isReported } from '../guardrailRules';
import { emptyGuardrailsV2, levelSwitch, withLevelSwitch, withTypeOn, typeOn } from '../guardrailSettings';
import { FILTERS, inFilter, liveLevels, ruleAgg, headerAgg, clickRule, clickHeader, aggOf } from '../guardrailTableView';
import { rng } from '@/plugin/__tests__/beautyFixtures';

const SEEDS = 200;
const STEPS = 40;
const pick = (r, a) => a[Math.floor(r() * a.length)];
const snap = (v2) => Object.fromEntries(GUARDRAIL_RULES.flatMap((r) => LEVELS.flatMap((l) => COLUMNS.map((c) => [`${r.id}|${l}|${c}`, levelSwitch(v2, r.id, l, c)]))));
const compose = (aggs) => (aggs.length > 0 && aggs.every((a) => a === 'on') ? 'on' : aggs.every((a) => a === 'off') ? 'off' : 'mixed');

function collect() {
  const records = [];
  for (let seed = 1; seed <= SEEDS; seed++) {
    const r = rng(seed);
    let v2 = emptyGuardrailsV2();
    let filter = 'all';
    for (let step = 0; step < STEPS; step++) {
      const before = v2;
      const kind = pick(r, ['level', 'rule', 'header', 'filter', 'type']);
      const column = pick(r, COLUMNS);
      let info = { kind, column, filter };
      if (kind === 'level') {
        const rule = pick(r, GUARDRAIL_RULES);
        const level = pick(r, LEVELS); // may be unreported or locked on purpose
        v2 = withLevelSwitch(v2, rule.id, level, column, !levelSwitch(v2, rule.id, level, column));
      } else if (kind === 'rule') {
        const rule = pick(r, GUARDRAIL_RULES);
        v2 = clickRule(v2, rule.id, column);
        info = { ...info, rule };
      } else if (kind === 'header') {
        v2 = clickHeader(v2, filter, column);
      } else if (kind === 'filter') {
        filter = pick(r, FILTERS);
      } else {
        const t = pick(r, ['lint', 'opinion']);
        v2 = withTypeOn(v2, t, !typeOn(v2, t));
      }
      records.push({ before, after: v2, filter, info, seed, step });
    }
  }
  return records;
}

let RECORDS = [];
const walk = (check) => { for (const rec of RECORDS) check(rec); };

describe('SRS-20 AC-3 the tri-state controls on the real registry (bounded: 200 seeds x 40 steps)', () => {
  beforeAll(() => { RECORDS = collect(); }, 120000);

  it('SRS-20 AC-3 FR-3.4 inv_ruleAgg: a rule control is on iff every live level is on, off iff none is', () => {
    walk(({ after }) => {
      for (const rule of GUARDRAIL_RULES) for (const c of COLUMNS) {
        const live = liveLevels(rule, c);
        if (!live.length) continue;
        const vals = live.map((l) => levelSwitch(after, rule.id, l, c));
        const agg = ruleAgg(after, rule, c);
        expect(agg === 'on').toBe(vals.every(Boolean));
        expect(agg === 'off').toBe(vals.every((x) => !x));
      }
    });
  }, 120000);

  it('SRS-20 AC-3 FR-3.5 inv_headerCompose: the header agrees with the rule controls under it', () => {
    walk(({ after, filter }) => {
      for (const c of COLUMNS) {
        const aggs = GUARDRAIL_RULES.filter((r) => inFilter(filter, r) && liveLevels(r, c).length > 0).map((r) => ruleAgg(after, r, c));
        expect(headerAgg(after, filter, c)).toBe(compose(aggs));
      }
    });
    expect(aggOf([])).toBe('off');
  }, 120000);

  it('SRS-20 AC-3 FR-3.5 inv_bulkScoped: a header click changes only its column and only the rules the filter shows', () => {
    walk(({ before, after, filter, info }) => {
      if (info.kind !== 'header') return;
      const a = snap(before), b = snap(after);
      for (const k of Object.keys(a)) {
        const [id, , c] = k.split('|');
        const rule = GUARDRAIL_RULES.find((x) => x.id === id);
        if (c !== info.column || !inFilter(filter, rule)) expect(b[k]).toBe(a[k]);
      }
    });
  }, 120000);

  it('SRS-20 AC-3 FR-3.5 inv_bulkUniform: after a header click its column is all on or all off', () => {
    walk(({ after, filter, info }) => {
      if (info.kind !== 'header') return;
      const vals = [];
      for (const r of GUARDRAIL_RULES.filter((x) => inFilter(filter, x))) for (const l of liveLevels(r, info.column)) vals.push(levelSwitch(after, r.id, l, info.column));
      if (!vals.length) return;
      expect(vals.every(Boolean) || vals.every((x) => !x)).toBe(true);
    });
  }, 120000);

  it('SRS-20 AC-3 FR-3.4 inv_rowUniform: after a rule click every live level of the rule is the same', () => {
    walk(({ after, info }) => {
      if (info.kind !== 'rule') return;
      const live = liveLevels(info.rule, info.column);
      if (!live.length) return;
      const vals = live.map((l) => levelSwitch(after, info.rule.id, l, info.column));
      expect(vals.every(Boolean) || vals.every((x) => !x)).toBe(true);
    });
  }, 120000);

  it('SRS-20 AC-3 FR-3.6, FR-4.4: no click ever stores a value for a locked or unreported switch', () => {
    walk(({ after }) => {
      const stored = JSON.parse(JSON.stringify(after));
      for (const [id, levels] of Object.entries(stored.rules)) {
        for (const [level, cols] of Object.entries(levels)) for (const c of Object.keys(cols)) {
          expect(isLocked(id, level, c)).toBe(false);
          expect(isReported(id, level)).toBe(true);
        }
      }
    });
  }, 120000);
});
