// SRS-20 AC-12, section 10, R-7: the JavaScript migration against the Quint model
// specs/quint/srs20_guardrails_settings.qnt (oldEff, newEff, typeOk, inv_keepOff, ALL_OLD, migratedOk,
// run migrationExhaustiveTest). Bounds: all 65,536 old combinations of the model (8 old globals, Show and Suggest of
// three lint rules, one judge model, one provider), 5 rules, 3 columns, every reported level; plus all 35 rules on
// 203 sampled old settings (3 hand-made, 200 seeded random). A passing bounded check is evidence, not proof.
import '@/stores/__tests__/beautyMemoryStorage'; // FIRST
import { describe, it, expect } from 'vitest';
import { decodeGuardrailsV2, migrateGuardrails, typeOn, levelSwitch } from '../guardrailSettings';
import { GUARDRAIL_RULES, LEVELS, COLUMNS, ruleById } from '../guardrailRules';
import { BEAUTY_RULES, switchesFor } from '../beautyRulesInfo';
import { rng } from '@/plugin/__tests__/beautyFixtures';

const s = await import('@/stores/settingsStore');

// Quint RULES 0..4 with REPORTS and CONFIRMED
const MODEL_RULES = [
  { id: 'B-1', lint: true, reports: ['warning'], confirmed: [] },
  { id: 'B-6', lint: true, reports: ['warning', 'hint'], confirmed: [] },
  { id: 'B-7', lint: true, reports: ['warning', 'hint'], confirmed: ['warning'] },
  { id: 'J:overlap', lint: false, reports: ['issue', 'hint'], confirmed: [] },
  { id: 'J:structure', lint: false, reports: ['warning', 'hint'], confirmed: [] },
];

const confirmed = (r, l) => r.confirmed.includes(l);
const needsJudge = (r, l) => !r.lint || confirmed(r, l);
// Quint oldEff, line by line
function oldEff(o, c, r, l) {
  const draw = confirmed(r, l) ? (o.suggest && o.ruleSuggest[r.id] && o.judge)
    : r.lint ? (o.suggest && o.ruleSuggest[r.id] && (l !== 'hint' || o.includeHints))
    : (o.suggest && o.judge && (l !== 'hint' || o.unsure));
  if (c === 'show') return !needsJudge(r, l) && o.showRow && o.ruleShow[r.id] && (l !== 'hint' || o.showHints);
  if (c === 'send') return draw;
  return draw && o.review && (!needsJudge(r, l) || o.judgeInReview);
}
// Quint migVal, the Show me branch of a judged level (SRS-24 FR-6.8): Show me, and Send or End
function migShow(o, r, l) {
  const send = confirmed(r, l) ? (o.suggest && o.ruleSuggest[r.id]) : (l !== 'hint' || o.unsure)
  const end = send && o.review && o.judgeInReview
  return o.showRow && (!r.lint || o.ruleShow[r.id]) && l !== 'hint' && (send || end)
}
// Quint newEff = typeOk(ty, f) and sw.get(k), from the public readers
const newEff = (v2, c, r, l) =>
  typeOn(v2, r.lint ? 'lint' : 'opinion') && (!confirmed(r, l) || typeOn(v2, 'opinion')) && levelSwitch(v2, r.id, l, c);

const storedJson = (o, rules) => JSON.stringify({
  suggest: o.suggest, reviewAfterTurn: o.review, includeHints: o.includeHints, attachPicture: false, showRow: o.showRow,
  showHints: o.showHints, judge: o.judge, judgeInReview: o.judgeInReview, judgeIncludeUnsure: o.unsure,
  judgeModel: o.judgeModel, rules,
});

/** Runs old settings through the real decoder, migration and storage encoding; returns mismatch descriptions. */
function check(o, rules, ruleTable, failures) {
  const m = migrateGuardrails(s.decodeGuardrails(storedJson(o, rules)), { primaryProvider: o.provider });
  const v2 = decodeGuardrailsV2(JSON.stringify(m.v2));
  for (const c of COLUMNS) for (const r of ruleTable) {
    for (const l of r.reports) {
      // SRS-24 FR-6.8: the old settings never showed a judged level (inv_migration leaves it out)
      if (c === 'show' && needsJudge(r, l)) continue;
      if (newEff(v2, c, r, l) !== oldEff(o, c, r, l) && failures.length < 5) failures.push(`${JSON.stringify(o)} ${c} ${r.id} ${l}`);
    }
    for (const l of LEVELS) {
      // Quint migVal for reported judged levels, and inv_keepOff: Show me is never the only switch on
      if (!needsJudge(r, l) || !r.reports.includes(l)) continue;
      const shown = levelSwitch(v2, r.id, l, 'show');
      if (shown !== !!migShow(o, r, l) && failures.length < 5) failures.push(`show ${r.id} ${l} ${JSON.stringify(o)}`);
      if (shown && !levelSwitch(v2, r.id, l, 'send') && !levelSwitch(v2, r.id, l, 'end') && failures.length < 5) failures.push(`keepOff ${r.id} ${l}`);
    }
  }
  const jev = o.judgeModel === 'jev';
  if (((m.decisionModel === 'jev') !== (jev && o.provider === 'openrouter') || 'showDecisionModelNote' in m) && failures.length < 5) {
    failures.push(`decision ${JSON.stringify(o)}`);
  }
}

describe('SRS-20 AC-12 migration against the Quint model', () => {
  it('SRS-20 AC-12 FR-11.3: the model\'s five rules are B-1, B-6, B-7, J:overlap and J:structure in the registry', () => {
    for (const r of MODEL_RULES) {
      const e = ruleById(r.id);
      expect(e.type === 'lint').toBe(r.lint);
      expect(e.reports).toEqual(r.reports);
      expect(e.confirmed).toEqual(r.confirmed);
    }
  });

  it('SRS-20 AC-12 FR-11.2, FR-11.3, FR-11.4: all 65,536 old combinations behave as before (Quint migrationExhaustiveTest)', () => {
    const failures = [];
    let count = 0;
    const t0 = Date.now();
    for (let n = 0; n < 65536; n++) {
      const bit = (i) => ((n >> i) & 1) === 1;
      const o = {
        suggest: bit(0), showRow: bit(1), showHints: bit(2), includeHints: bit(3), review: bit(4), judge: bit(5),
        judgeInReview: bit(6), unsure: bit(7),
        ruleShow: { 'B-1': bit(8), 'B-6': bit(9), 'B-7': bit(10) },
        ruleSuggest: { 'B-1': bit(11), 'B-6': bit(12), 'B-7': bit(13) },
        judgeModel: bit(14) ? 'jev' : 'luna', provider: bit(15) ? 'openrouter' : 'openai',
      };
      const rules = Object.fromEntries(['B-1', 'B-6', 'B-7'].map((id) => [id, { show: o.ruleShow[id], suggest: o.ruleSuggest[id] }]));
      check(o, rules, MODEL_RULES, failures);
      count++;
    }
    console.log(`exhaustive migration test: ${count} combinations in ${Date.now() - t0} ms`);
    expect(count).toBe(65536);
    expect(failures).toEqual([]);
  }, 30000);

  it('SRS-20 AC-12 FR-11.2, FR-11.3: all 35 rules, on sampled old settings', () => {
    const table = GUARDRAIL_RULES.map((r) => ({ id: r.id, lint: r.type === 'lint', reports: r.reports, confirmed: r.confirmed }));
    const lintIds = BEAUTY_RULES.map((b) => b.id);
    const failures = [];
    const run = (o, rules) => {
      const decoded = s.decodeGuardrails(storedJson(o, rules));
      const withTables = { ...o, ruleShow: {}, ruleSuggest: {} };
      for (const id of lintIds) {
        const sw = switchesFor(decoded.rules, id);
        withTables.ruleShow[id] = sw.show;
        withTables.ruleSuggest[id] = sw.suggest;
      }
      check(withTables, rules, table, failures);
    };
    const base = (v) => ({ suggest: v, showRow: v, showHints: v, includeHints: v, review: v, judge: v, judgeInReview: v, unsure: v, judgeModel: 'jev', provider: 'openrouter' });
    run({ suggest: true, showRow: true, showHints: true, includeHints: false, review: false, judge: false, judgeInReview: true, unsure: true, judgeModel: 'luna', provider: 'openai' }, {});
    run(base(false), {});
    run(base(true), {});
    for (let seed = 1; seed <= 200; seed++) {
      const r = rng(seed);
      const b = () => r() < 0.5;
      const o = { suggest: b(), showRow: b(), showHints: b(), includeHints: b(), review: b(), judge: b(), judgeInReview: b(), unsure: b(),
        judgeModel: b() ? 'jev' : 'luna', provider: b() ? 'openrouter' : 'openai' };
      const rules = {};
      for (const id of lintIds) {
        const k = Math.floor(r() * 4);
        if (k === 0) continue;
        rules[id] = {};
        if (k === 1 || k === 3) rules[id].show = b();
        if (k === 2 || k === 3) rules[id].suggest = b();
      }
      run(o, rules);
    }
    expect(failures).toEqual([]);
  });
});
