// @covers SRS-16 AC-9
// SRS-16 FR-9.1, FR-9.2, NFR-1 (the pure half): the judge only adds; SRS-20 FR-5.6: a note goes where its routed level goes.
// Model-to-code link for the Quint invariant inv_notDismissed of specs/quint/srs16_judge_cascade.qnt.
// Bounds: seeds 1..1,000; each seed has 0..10 findings (rules B-1..B-11, warning or hint, some
// stale), random settings (old settings through the real migration), a random turn context, random
// dismissed and ignored keys, and 5 random outcome draws per finding. The maths block's independence
// of the outcomes holds by construction (formatSuggestionsBlock gets no outcome); that line is documentation. Random checks are evidence,
// not proof.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { eligibleSuggestions, formatSuggestionsBlock } from '../beautySuggestions';
import { collectJudgements } from '../judgeBlock';
import { mathsOf } from '../judgeCombine';
import { routes, routedLevel } from '../guardrailRouting';
import { QUESTION_SET } from '@/assets/judgeQuestions';
import { rng } from '@/plugin/__tests__/beautyFixtures';
import { noNetwork } from './judgeCascadeFixtures';
import { runOf, v2Of } from './judgeBlockFixtures';

let fetchStub;
beforeEach(() => { fetchStub = noNetwork(vi); });
afterEach(() => {
  expect(fetchStub).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
});

const SEEDS = 1000;
const RULES = Array.from({ length: 11 }, (_, i) => `B-${i + 1}`);
const OUTCOMES = ['confirmed', 'probablyIntended', 'mathsOnly'];
const CHECK_OF = Object.fromEntries(QUESTION_SET.checks.map((c) => [c.rule, c.id]));

function world(seed) {
  const r = rng(seed);
  const pick = (n) => Math.floor(r() * n);
  const n = pick(11);
  const findings = Array.from({ length: n }, (_, i) => ({
    key: `kq${i}`, rule: RULES[pick(11)], level: r() < 0.5 ? 'warning' : 'hint', stale: r() < 0.15,
    shapes: [{ id: `s${pick(4)}` }], owner: { id: `u${pick(3)}`, name: 'U', path: ['Home', 'U'] }, message: `m${i}`, measured: {}, excess: r(),
  }));
  const v2 = v2Of({
    suggest: r() < 0.9, includeHints: r() < 0.5, judgeIncludeUnsure: r() < 0.5, judge: r() < 0.9,
    rules: Object.fromEntries(RULES.filter(() => r() < 0.2).map((id) => [id, { suggest: r() < 0.5 }])),
  });
  const context = r() < 0.9 ? {
    touchedIds: ['s0', 's1', 's2', 's3', 'u0', 'u1', 'u2'].filter(() => r() < 0.6),
    createdIds: ['u0', 'u1', 'u2', 's0'].filter(() => r() < 0.3),
    baseline: r() < 0.8 ? { status: 'ok', keys: findings.filter(() => r() < 0.3).map((f) => f.key) } : { status: 'missing', keys: [] },
  } : null;
  const dismissed = Object.fromEntries(findings.filter(() => r() < 0.15).map((f) => [f.key, { reason: 'r' }]));
  const ignored = Object.fromEntries(findings.filter(() => r() < 0.1).map((f) => [f.key, { reason: 'hide' }]));
  const draw = () => findings.map(() => OUTCOMES[pick(3)]);
  return { findings, v2, context, dismissed, ignored, draw, pick };
}

const runWith = (findings, outcomes) => runOf({
  entries: findings.map((f, i) => ({
    x: {
      key: f.key, rule: f.rule, level: f.level, unitId: f.owner.id, finding: f, maths: mathsOf(f), checkId: CHECK_OF[f.rule] ?? null,
      judge0: 'unsure', judge: 'unsure', asked: 'unsure', outcome: outcomes[i], why: null,
    },
    unit: { unitId: f.owner.id, checks: [] },
  })),
  pairs: [{
    id: 'focal_point', twinId: 'focal_point_twin', type: 'noul', group: 'gestalt', answer: { type: 'noul', p: 0.1 }, twinAnswer: { type: 'noul', p: 0.9 },
    verdict: 'no', twinVerdict: 'yes', pair0: 'fail', confirm: null, judge: 'flags', outcome: 'perceptual',
  }],
});

describe('SRS-16 AC-9 FR-9.1 the judge only adds (NFR-1)', () => {
  it('SRS-16 AC-9 FR-9.1: the maths block never depends on the outcomes; a note goes where its routed level goes and is never closed', () => {
    const seen = { confirmedHint: 0, dismissed: 0, ignored: 0, confirmed: 0, probablyIntended: 0, mathsOnly: 0, warningEligible: 0, withContext: 0, notes: 0 };
    for (let seed = 1; seed <= SEEDS; seed += 1) {
      const w = world(seed);
      const base = { v2: w.v2, context: w.context, dismissed: w.dismissed, ignored: w.ignored };
      const without = eligibleSuggestions(w.findings, { ...base, column: 'end' });
      const blockWithout = formatSuggestionsBlock(without.eligible).block;
      if (w.context) seen.withContext += 1;
      seen.dismissed += Object.keys(w.dismissed).length;
      seen.ignored += Object.keys(w.ignored).length;
      for (let d = 0; d < 5; d += 1) {
        const outcomes = w.draw();
        for (const o of outcomes) seen[o] += 1;
        seen.confirmedHint += w.findings.filter((f, i) => outcomes[i] === 'confirmed' && mathsOf(f) === 'hint').length;
        // documentation, not a check: the maths block is built from `without.eligible` alone and gets no outcome, so this is a self-comparison
        expect(formatSuggestionsBlock(without.eligible).block).toBe(blockWithout);
        for (const channel of ['A', 'B']) {
          const { items } = collectJudgements(runWith(w.findings, outcomes), {
            channel, v2: w.v2, ignored: w.ignored, dismissed: w.dismissed, context: w.context,
            givenThisMessage: [], screen: { id: 'screen', name: 'Home' }, fingerprint: 'fp',
          });
          for (const it of items) {
            expect(!!w.dismissed[it.key] || !!w.ignored[it.key], `seed ${seed} ${channel} ${it.key}`).toBe(false);
            if (it.own) continue;
            expect(it.outcome === 'confirmed' || it.outcome === 'probablyIntended').toBe(true);
            const level = routedLevel(it.finding, { outcome: it.outcome });
            expect(it.level).toBe(level);
            expect(routes(channel === 'B' ? 'end' : 'request', w.v2, it.finding.rule, level), `seed ${seed} ${channel} ${it.key}`).toBe(true);
            if (channel === 'B') expect(it.finding.stale).toBe(false);
            seen.notes += 1;
          }
        }
        seen.warningEligible += without.eligible.filter((f) => f.level === 'warning').length;
      }
    }
    // non-vacuity
    for (const [k, v] of Object.entries(seen)) expect(v, k).toBeGreaterThan(0);
  });
});
