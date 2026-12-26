// @covers SRS-16 AC-3, SRS-16 AC-8
// SRS-16 FR-3, FR-8, FR-2.3, FR-5.5, FR-6.4, FR-11.2: the stages of the cascade, the budget, the confirm
// stage, the switches. Every request goes to a fake decide; no network (fetch is stubbed to throw).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { runCascade, createJudgeCache, MAX_UNIT_PICTURES } from '../judgeCascade';
import { DecisionError } from '../decisionClient';
import { FOLLOW_UP_SET } from '@/assets/judgeQuestions';
import { requestBudget, MAX_REQUESTS } from '../judgeCombine';
import { QUESTION_SET } from '@/assets/judgeQuestions';
import { fakeDeps, finding, lintOf, noNetwork, score, OMIT } from './judgeCascadeFixtures';

let fetchStub;
beforeEach(() => { fetchStub = noNetwork(vi); });
afterEach(() => {
  expect(fetchStub).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
});

const noul = (p) => ({ type: 'noul', p });
const choice = (value, confidence = 0.9) => ({ type: 'choice', value, confidence, probabilities: {} });
const base = { screenId: 'screen', judge: 'luna', route: 'openrouter' };
async function go({ fx = {}, args = {} } = {}) {
  const f = fakeDeps(fx);
  const r = await runCascade({ ...base, deps: f.deps, ...args });
  return { r, ...f };
}
const stageCalls = (calls, stage) => calls.filter((c) => c.stage === stage);
const units = (n, make = (i) => finding('B-10', `u${i}`, { excess: 1 - i / 10 })) => Array.from({ length: n }, (_, i) => make(i + 1));

describe('SRS-16 AC-3 stages, order and parallelism', () => {
  it('SRS-16 AC-3 the order: lint, the screen picture, J-1, J-2, the unit picture, J-3', async () => {
    const { r, events, calls, lintCalls, pictureCalls } = await go({ fx: { lint: lintOf([finding('B-10', 'u1')]) } });
    expect(r.status).toBe('done');
    expect(events.filter((e) => e !== 'enabled')).toEqual(['lint', 'picture:screen', 'decide', 'decide', 'picture:unit', 'decide']);
    expect(lintCalls).toEqual(['screen']);
    expect(pictureCalls).toEqual([{ kind: 'screen', shapeId: 'screen' }, { kind: 'unit', shapeId: 'u1' }]);
    expect(calls.map((c) => c.stage)).toEqual(['J-1', 'J-2', 'J-3']);
    expect(r.stages).toEqual(['J-0', 'J-1', 'J-2', 'J-3']);
    expect(calls[0].names).toEqual(['overlap', 'unreadable', 'clash', 'broken']);
    expect(calls[0].picture.base64).toBe('AAAAscreen');
    expect(calls[1].picture.base64).toBe('AAAAscreen');
    expect(calls[2].picture.base64).toBe('AAAAu1');
  });

  it('SRS-16 AC-3 J-2 has 19 questions, 20 with a category (typicality, worded for the medium)', async () => {
    const a = await go();
    expect(stageCalls(a.calls, 'J-2')[0].names).toHaveLength(19);
    expect(stageCalls(a.calls, 'J-2')[0].names).not.toContain('typicality');
    expect(a.r.profile.map((p) => p.id)).not.toContain('typicality');
    const b = await go({ args: { context: { medium: 'website', category: 'shoe shop' } } });
    const j2 = stageCalls(b.calls, 'J-2')[0];
    expect(j2.names).toHaveLength(20);
    expect(j2.questions.typicality.instructions).toContain('of a website');
    expect(b.r.profile.map((p) => p.id)).toContain('typicality');
  });

  it('SRS-16 AC-3 a breaker yes ends the run after one request; a second, unsure breaker is not asked again', async () => {
    const { r, calls } = await go({ fx: { lint: lintOf([finding('B-7', 'u1')]), answers: { overlap: noul(0.9), clash: noul(0.5) } } });
    expect(r.requests).toBe(1);
    expect(calls).toHaveLength(1);
    expect(r.breakerStopped).toBe(true);
    expect(r.stages).toEqual(['J-0', 'J-1']);
    expect(r.breakers.find((b) => b.id === 'overlap').outcome).toBe('breaker');
    expect(r.breakers.find((b) => b.id === 'clash')).toMatchObject({ judge0: 'unsure', confirm: null, outcome: 'nothing' }); // only a yes breaker is a judgement (FR-3.3)
    expect(r.pairs).toEqual([]);
    expect(r.findings).toHaveLength(1);
    expect(r.findings[0]).toMatchObject({ outcome: 'mathsOnly', why: 'not-reached', asked: 'notAsked' });
  });

  it('SRS-16 AC-3 a clean design costs two requests and has no judgement', async () => {
    const { r } = await go();
    expect(r).toMatchObject({ status: 'done', requests: 2, stages: ['J-0', 'J-1', 'J-2'], breakerStopped: false });
    expect(r.pairs).toHaveLength(9);
    expect(r.pairs.every((p) => p.outcome === 'nothing' && p.pair0 === 'pass')).toBe(true);
    expect(r.breakers.every((b) => b.outcome === 'nothing')).toBe(true);
    expect(r.profile).toHaveLength(7);
    expect(r.profile[0]).toMatchObject({ id: 'calm', group: 'impression', score: 2.6, confidence: 0.9, verdict: 'yes' });
  });

  it('SRS-16 AC-3 at most 4 checks: 7 flagged units give 4 J-3 requests and 3 left out', async () => {
    const { r, calls } = await go({ fx: { lint: lintOf(units(7)) } });
    expect(stageCalls(calls, 'J-3')).toHaveLength(4);
    expect(r.requests).toBe(6);
    expect(r.leftOut.units).toBe(3);
    expect(r.units.filter((u) => u.status === 'over-budget')).toHaveLength(3);
    expect(r.units.filter((u) => u.status === 'checked')).toHaveLength(4);
    expect(r.findings.filter((f) => f.why === 'over-budget')).toHaveLength(3);
  });

  it('SRS-16 AC-3 units are asked warnings first, then by the larger excess', async () => {
    const lint = lintOf([
      finding('B-10', 'a', { level: 'hint', excess: 0.9 }), finding('B-10', 'b', { level: 'warning', excess: 0.2 }),
      finding('B-10', 'c', { level: 'warning', excess: 0.7 }), finding('B-10', 'd', { level: 'hint', excess: 0.1 }),
    ]);
    const { calls } = await go({ fx: { lint } });
    expect(stageCalls(calls, 'J-3').map((c) => c.picture.base64)).toEqual(['AAAAc', 'AAAAb', 'AAAAa', 'AAAAd']);
  });

  it('SRS-16 AC-3 one request per unit with all its checks; the balance companion only on Jev', async () => {
    const lint = lintOf([finding('B-7', 'u1'), finding('B-10', 'u1')]);
    const luna = await go({ fx: { lint } });
    expect(stageCalls(luna.calls, 'J-3')).toHaveLength(1);
    expect(stageCalls(luna.calls, 'J-3')[0].names).toEqual(['aligned', 'balance', 'impact_b7', 'impact_b10']); // SRS-24 FR-4.2: after the checks
    const jev = await go({ fx: { lint }, args: { judge: 'jev' } });
    expect(stageCalls(jev.calls, 'J-3')).toHaveLength(1);
    expect(stageCalls(jev.calls, 'J-3')[0].names).toEqual(['aligned', 'balance', 'balance_applies', 'impact_b7', 'impact_b10']);
    expect(jev.r.units[0].checks.find((c) => c.id === 'balance').companion).toEqual(noul(0.95));
    expect(luna.r.units[0].checks.find((c) => c.id === 'balance').companion).toBeUndefined();
  });

  it('SRS-16 AC-3 on Jev a missing companion answer reads as unsure', async () => {
    const lint = lintOf([finding('B-7', 'u1')]);
    const { r } = await go({ fx: { lint, answers: { balance: choice('balanced'), balance_applies: null } }, args: { judge: 'jev' } });
    expect(r.units[0].checks[0].findings[0].judge0).toBe('unsure');
    const ok = await go({ fx: { lint, answers: { balance: choice('balanced') } }, args: { judge: 'jev' } });
    expect(ok.r.units[0].checks[0].findings[0].judge0).toBe('fine');
  });

  it("SRS-16 AC-3 the screen's own findings are asked on the screen picture and count as one of the 4", async () => {
    const { r, calls, pictureCalls } = await go({ fx: { lint: lintOf([finding('B-10', 'screen', { level: 'warning' }), ...units(4)]) } });
    expect(pictureCalls.filter((p) => p.kind === 'unit').map((p) => p.shapeId)).toEqual(['u1', 'u2', 'u3']);
    const j3 = stageCalls(calls, 'J-3');
    expect(j3).toHaveLength(4);
    expect(j3[0].picture.base64).toBe('AAAAscreen');
    expect(r.units[0]).toMatchObject({ unitId: 'screen', onScreenPicture: true, status: 'checked' });
    expect(r.units[4].status).toBe('over-budget');
  });

  it('SRS-16 AC-3 a unit that cannot be pictured is counted and the next unit takes its slot', async () => {
    const pictures = { u1: { ok: false, reason: 'size' }, u2: { ok: false, reason: 'error' } };
    const { r, calls } = await go({ fx: { lint: lintOf(units(6)), pictures } });
    expect(r.units.map((u) => u.status)).toEqual(['too-small', 'picture-error', 'checked', 'checked', 'checked', 'checked']);
    expect(r.leftOut).toMatchObject({ tooSmall: 1, pictureFailed: 1, units: 0 });
    expect(stageCalls(calls, 'J-3')).toHaveLength(4);
    expect(r.findings.map((f) => f.why).slice(0, 2)).toEqual(['too-small', 'picture-error']);
  });

  it('SRS-16 AC-3 at most MAX_UNIT_PICTURES unit pictures are tried in one run', async () => {
    const { r, calls, pictureCalls } = await go({ fx: { lint: lintOf(units(12)), pictures: (a) => (a.kind === 'unit' ? { ok: false, reason: 'size' } : {}) } });
    expect(pictureCalls.filter((p) => p.kind === 'unit')).toHaveLength(MAX_UNIT_PICTURES);
    expect(stageCalls(calls, 'J-3')).toHaveLength(0);
    expect(r.stages).toEqual(['J-0', 'J-1', 'J-2']);
    expect(r.leftOut).toMatchObject({ tooSmall: 8, units: 4 });
  });

  it('SRS-16 AC-3 a failed lint skips J-3 and the run goes on; a truncated lint is still asked', async () => {
    const f = fakeDeps();
    f.deps.lint = () => Promise.reject(new Error('lint failed'));
    const r = await runCascade({ ...base, deps: f.deps });
    expect(r).toMatchObject({ status: 'done', requests: 2, lint: { ok: false, reason: 'failed' }, findings: [] });
    expect(r.stages).toEqual(['J-0', 'J-1', 'J-2']);
    const t = await go({ fx: { lint: lintOf([finding('B-10', 'u1')], { truncated: true, dropped: 3 }) } });
    expect(t.r.lint).toMatchObject({ ok: true, truncated: true, dropped: 3, findings: 1 });
    expect(stageCalls(t.calls, 'J-3')).toHaveLength(1);
  });

  it('SRS-16 AC-3 findings without a question, stale ones and near-duplicates are never asked', async () => {
    const lint = lintOf([
      finding('B-4', 'u1', { level: 'warning' }), finding('B-1', 'u2'), finding('B-11', 'u3'),
      finding('B-7', 'u4', { stale: true }), finding('B-9', 'u5', { measured: { radii: 2 } }), finding('B-5', 'u6', { measured: { sizes: [10, 30] } }),
    ]);
    const { r, calls } = await go({ fx: { lint } });
    expect(r.requests).toBe(2);
    expect(calls.flatMap((c) => c.names).filter((n) => /contrast|B-4|B-1\b|B-11/i.test(n))).toEqual([]);
    expect(r.findings.map((f) => f.why)).toEqual(['no-question', 'no-question', 'no-question', 'stale', 'no-question', 'no-question']);
    expect(r.findings.every((f) => f.outcome === 'mathsOnly' && f.asked === 'notAsked')).toBe(true);
  });

  it('SRS-16 AC-3 the stages run one after the other; the requests of a stage are launched together', async () => {
    const f = fakeDeps({ lint: lintOf(units(3)), manual: true, answers: { overlap: noul(0.5), aligned: noul(0.5) } });
    const done = runCascade({ ...base, deps: f.deps });
    await vi.waitFor(() => expect(f.calls).toHaveLength(1));
    await new Promise((res) => setTimeout(res, 20));
    expect(f.calls).toHaveLength(1); // J-2 waits for J-1
    f.release(0);
    await vi.waitFor(() => expect(f.calls).toHaveLength(2));
    await new Promise((res) => setTimeout(res, 20));
    expect(f.calls).toHaveLength(2); // J-3 waits for J-2
    f.release(1);
    await vi.waitFor(() => expect(f.calls).toHaveLength(5)); // all three J-3 requests, none released yet
    expect(f.calls.slice(2).map((c) => c.stage)).toEqual(['J-3', 'J-3', 'J-3']);
    f.release(2);
    f.release(3);
    await new Promise((res) => setTimeout(res, 20));
    expect(f.calls).toHaveLength(5); // J-4 waits for every J-3 request
    f.release(4);
    await vi.waitFor(() => expect(f.calls).toHaveLength(7)); // J-4: the screen and the unit, together
    expect(f.calls.slice(5).map((c) => c.stage)).toEqual(['J-4', 'J-4']);
    f.release(5);
    f.release(6);
    const r = await done;
    expect(r.status).toBe('done');
    expect(r.requests).toBe(7);
  });

  it('SRS-16 AC-3 the largest run is 8 requests and stays within requestBudget', async () => {
    const { r, calls } = await go({ fx: { lint: lintOf(units(7)), answers: { overlap: noul(0.5), aligned: noul(0.5) } } });
    expect(r.requests).toBe(8);
    expect(calls).toHaveLength(8);
    expect(r.requests).toBeLessThanOrEqual(requestBudget(false, 4, 2));
    expect(r.requests).toBeLessThanOrEqual(8);
  });

  it('SRS-16 AC-3 the outcome of every finding: confirmed, probably intended, perceptual, maths only', async () => {
    const left = finding('B-7', 'u1');
    const centred = finding('B-7', 'u2');
    const warn = finding('B-4', 'u3', { level: 'warning' });
    const lint = lintOf([left, centred, warn]);
    const answers = { balance: (c) => (c.picture.base64.endsWith('u1') ? choice('heavy_left') : choice('balanced')), focal_point: noul(0.1), focal_point_twin: noul(0.9) };
    const { r } = await go({ fx: { lint, answers } });
    expect(r.findings).toHaveLength(3);
    expect(r.findings.map((f) => f.outcome)).toEqual(['confirmed', 'probablyIntended', 'mathsOnly']);
    expect(r.findings[0]).toMatchObject({ key: left.key, finding: left, maths: 'hint', checkId: 'balance', judge: 'flags', asked: 'flags', why: null });
    expect(r.pairs.find((p) => p.id === 'focal_point')).toMatchObject({ pair0: 'fail', judge: 'flags', outcome: 'perceptual' });
  });
});

describe('SRS-16 AC-8 the confirm stage (J-4)', () => {
  const j4 = (calls) => stageCalls(calls, 'J-4');

  it('SRS-16 AC-8 an unsure breaker, a contradictory pair, an unsure pair and an unsure check are asked again; clear ones are not', async () => {
    const lint = lintOf([finding('B-10', 'u1'), finding('B-6', 'u2')]);
    const answers = {
      overlap: noul(0.5), proximity: noul(0.9), proximity_twin: noul(0.9), similarity: noul(0.9), similarity_twin: noul(0.5),
      figure_ground: { type: 'score', score: 0.5, confidence: 0.9 }, figure_ground_twin: noul(0.9),
      aligned: noul(0.5), grouping: noul(0.95),
    };
    const { r, calls } = await go({ fx: { lint, answers } });
    expect(j4(calls)).toHaveLength(2);
    const screen = j4(calls)[0].names;
    expect(screen).toEqual(['overlap__r1', 'overlap__r2', 'proximity__r1', 'proximity_twin__r1', 'proximity__r2', 'proximity_twin__r2', 'similarity__r1', 'similarity_twin__r1', 'similarity__r2', 'similarity_twin__r2']);
    expect(j4(calls)[1].names).toEqual(['aligned__r1', 'aligned__r2']);
    expect(r.breakers.filter((b) => b.confirm).map((b) => b.id)).toEqual(['overlap']);
    expect(r.pairs.filter((p) => p.confirm).map((p) => p.id)).toEqual(['proximity', 'similarity']);
    const fg = r.pairs.find((p) => p.id === 'figure_ground');
    expect(fg).toMatchObject({ pair0: 'fail', judge: 'flags', confirm: null });
    const grouping = r.units.find((u) => u.unitId === 'u2').checks[0];
    expect(grouping).toMatchObject({ confirm: null });
    expect(grouping.findings[0].judge).toBe(grouping.findings[0].judge0);
  });

  it('SRS-16 AC-8 each question is re-asked twice with its two rewordings; a pair sends four, a score keeps its levels', async () => {
    const answers = { overlap: noul(0.5), structure: { type: 'score', score: 1.5, confidence: 0.9 }, structure_twin: noul(0.5) };
    const { calls } = await go({ fx: { answers } });
    const q = j4(calls)[0].questions;
    const ov = QUESTION_SET.breakers[0];
    expect(q.overlap__r1.instructions).toBe(ov.rewordings[0]);
    expect(q.overlap__r2.instructions).toBe(ov.rewordings[1]);
    const st = QUESTION_SET.main.find((m) => m.id === 'structure');
    expect(Object.keys(q).filter((n) => n.startsWith('structure'))).toHaveLength(4);
    expect(q.structure__r1).toEqual({ type: 'score', instructions: st.rewordings[0], criteria: st.criteria });
    expect(q.structure__r2.criteria).toEqual(st.criteria);
    expect(q.structure_twin__r2.instructions).toBe(st.twin.rewordings[1]);
  });

  it('SRS-16 AC-8 the options of a choice are reversed in the second asking, `other` stays last; the Jev companion is sent once', async () => {
    const lint = lintOf([finding('B-7', 'u1')]);
    const { r, calls } = await go({ fx: { lint, answers: { balance: choice('other') } }, args: { judge: 'jev' } });
    const q = j4(calls)[0].questions;
    expect(Object.keys(q.balance__r1.criteria)).toEqual(['balanced', 'heavy_left', 'heavy_right', 'heavy_top', 'heavy_bottom', 'other']);
    expect(Object.keys(q.balance__r2.criteria)).toEqual(['heavy_bottom', 'heavy_top', 'heavy_right', 'heavy_left', 'balanced', 'other']);
    expect(j4(calls)[0].names.filter((n) => n === 'balance_applies')).toHaveLength(1);
    expect(r.units[0].checks[0].confirm.companion).toEqual(noul(0.95));
  });

  it('SRS-16 AC-8 the second asking of a check uses its second rewording; Luna sends no companion in J-4; a companion missing on Jev is unsure', async () => {
    const lint = lintOf([finding('B-10', 'u1'), finding('B-7', 'u1')]);
    const answers = { aligned: noul(0.5), balance: choice('other') };
    const luna = await go({ fx: { lint, answers } });
    const q = j4(luna.calls)[0].questions;
    const rows = Object.fromEntries(QUESTION_SET.checks.map((c) => [c.id, c]));
    expect(q.aligned__r2.instructions).toBe(rows.aligned.rewordings[1]);
    expect(q.balance__r2.instructions).toBe(rows.balance.rewordings[1]);
    expect(j4(luna.calls)[0].names).not.toContain('balance_applies');
    const jev = await go({ fx: { lint: lintOf([finding('B-7', 'u1')]), answers: { balance: choice('balanced'), balance_applies: OMIT } }, args: { judge: 'jev' } });
    expect(jev.r.units[0].checks[0]).toMatchObject({ companion: null });
    expect(jev.r.units[0].checks[0].findings[0].judge0).toBe('unsure');
  });

  it('SRS-16 AC-8 one picture per confirm request: the screen, and the unit with only its unclear checks; breakers first', async () => {
    const lint = lintOf([finding('B-10', 'u1'), finding('B-6', 'u1')]);
    const answers = { overlap: noul(0.5), focal_point: noul(0.9), focal_point_twin: noul(0.5), aligned: noul(0.5) };
    const { calls } = await go({ fx: { lint, answers } });
    expect(j4(calls)).toHaveLength(2);
    expect(j4(calls)[0].picture.base64).toBe('AAAAscreen');
    expect(j4(calls)[0].names[0]).toBe('overlap__r1');
    expect(j4(calls)[0].names.every((n) => /^(overlap|focal_point|focal_point_twin)__r[12]$/.test(n))).toBe(true);
    expect(j4(calls)[1].picture.base64).toBe('AAAAu1');
    expect(j4(calls)[1].names).toEqual(['aligned__r1', 'aligned__r2']);
  });

  it('SRS-16 AC-8 at most 6 screen items, breakers first; the rest stay unsure and are counted', async () => {
    const answers = { overlap: noul(0.5), clash: noul(0.5) };
    for (const id of ['structure', 'engagement', 'colour', 'craft', 'proximity', 'similarity', 'focal_point']) answers[`${id}_twin`] = noul(0.5);
    const { r, calls } = await go({ fx: { answers } });
    const ids = new Set(j4(calls)[0].names.map((n) => n.replace(/(_twin)?__r[12]$/, '')));
    expect([...ids]).toEqual(['overlap', 'clash', 'structure', 'engagement', 'colour', 'craft']);
    expect(r.leftOut.confirmItems).toBe(3);
    for (const id of ['proximity', 'similarity', 'focal_point']) {
      expect(r.pairs.find((p) => p.id === id)).toMatchObject({ judge: 'unsure', outcome: 'unsureItem', confirm: null });
    }
  });

  it('SRS-16 AC-8 only the unit with the most unclear checks is asked; a tie goes to the earlier unit', async () => {
    const lint = lintOf([
      finding('B-10', 'A', { level: 'warning', excess: 0.9 }), finding('B-10', 'B', { level: 'warning', excess: 0.5 }), finding('B-6', 'B', { level: 'warning', excess: 0.5 }),
    ]);
    const grouping = (c) => (c.picture.base64.endsWith('B') ? noul(0.5) : noul(0.95));
    const { r, calls } = await go({ fx: { lint, answers: { aligned: noul(0.5), grouping } } });
    expect(j4(calls)).toHaveLength(1);
    expect(j4(calls)[0].picture.base64).toBe('AAAAB');
    expect(j4(calls)[0].names).toEqual(['aligned__r1', 'aligned__r2', 'grouping__r1', 'grouping__r2']);
    expect(r.leftOut.confirmChecks).toBe(1);
    expect(r.units.find((u) => u.unitId === 'A')).toMatchObject({ confirmed: false });
    expect(r.units.find((u) => u.unitId === 'B')).toMatchObject({ confirmed: true });
    const tie = await go({ fx: { lint: lintOf([finding('B-10', 'A', { level: 'warning', excess: 0.9 }), finding('B-10', 'B', { level: 'warning', excess: 0.5 })]), answers: { aligned: noul(0.5) } } });
    expect(j4(tie.calls)[0].picture.base64).toBe('AAAAA');
    expect(tie.r.leftOut.confirmChecks).toBe(1);
  });

  describe('settling the two new readings', () => {
    const settleRun = async (r1, r2, base = {}) => {
      const answers = { focal_point: noul(0.9), focal_point_twin: noul(0.9), ...base, ...r1, ...r2 };
      const { r } = await go({ fx: { answers } });
      return r.pairs.find((p) => p.id === 'focal_point');
    };
    const fail = (k) => ({ [`focal_point__r${k}`]: noul(0.1), [`focal_point_twin__r${k}`]: noul(0.9) });
    const pass = (k) => ({ [`focal_point__r${k}`]: noul(0.9), [`focal_point_twin__r${k}`]: noul(0.1) });
    const unsure = (k) => ({ [`focal_point__r${k}`]: noul(0.5), [`focal_point_twin__r${k}`]: noul(0.5) });

    it('SRS-16 AC-8 both flag: flags (perceptual); both fine: fine; they disagree or one is unsure: unsure', async () => {
      expect(await settleRun(fail(1), fail(2))).toMatchObject({ judge: 'flags', outcome: 'perceptual', pair0: 'contradictory' });
      expect(await settleRun(pass(1), pass(2))).toMatchObject({ judge: 'fine', outcome: 'nothing' });
      expect(await settleRun(fail(1), pass(2))).toMatchObject({ judge: 'unsure', outcome: 'unsureItem' });
      expect(await settleRun(fail(1), unsure(2))).toMatchObject({ judge: 'unsure' });
      expect(await settleRun(unsure(1), unsure(2))).toMatchObject({ judge: 'unsure' });
    });

    it('SRS-16 AC-8 swapping the two new answers gives the same result', async () => {
      for (const [a, b] of [[fail, pass], [fail, unsure], [pass, unsure], [fail, fail], [pass, pass]]) {
        const x = await settleRun(a(1), b(2));
        const y = await settleRun(b(1), a(2));
        expect(y.judge).toBe(x.judge);
        expect(y.outcome).toBe(x.outcome);
      }
    });

    it('SRS-16 AC-8 an unsure breaker that settles to yes is a breaker judgement; the run was not cut short', async () => {
      const answers = { overlap: noul(0.5), overlap__r1: noul(0.9), overlap__r2: noul(0.9) };
      const { r } = await go({ fx: { answers } });
      expect(r.breakers.find((b) => b.id === 'overlap')).toMatchObject({ judge0: 'unsure', judge: 'flags', outcome: 'breaker' });
      expect(r.breakerStopped).toBe(false);
      expect(r.stages).toEqual(['J-0', 'J-1', 'J-2', 'J-4']);
    });

    it('SRS-16 AC-8 a breaker whose two new readings disagree stays unsure, in either order', async () => {
      for (const [x, y] of [[0.9, 0.1], [0.1, 0.9]]) {
        const answers = { overlap: noul(0.5), overlap__r1: noul(x), overlap__r2: noul(y) };
        const { r } = await go({ fx: { answers } });
        expect(r.breakers.find((b) => b.id === 'overlap')).toMatchObject({ judge: 'unsure', outcome: 'unsureItem' });
      }
    });

    it('SRS-16 AC-8 an unclear check that settles to flags is confirmed; to fine, probably intended', async () => {
      const lint = lintOf([finding('B-10', 'u1')]);
      const flags = await go({ fx: { lint, answers: { aligned: noul(0.5), aligned__r1: noul(0.1), aligned__r2: noul(0.1) } } });
      expect(flags.r.findings[0]).toMatchObject({ judge0: 'unsure', judge: 'flags', outcome: 'confirmed' });
      const fine = await go({ fx: { lint, answers: { aligned: noul(0.5), aligned__r1: noul(0.95), aligned__r2: noul(0.95) } } });
      expect(fine.r.findings[0]).toMatchObject({ judge: 'fine', outcome: 'probablyIntended' });
    });
  });

  it('SRS-16 AC-8 there is no second round: what stays unsure stays unsure and the total stays within 8', async () => {
    const lint = lintOf([finding('B-10', 'u1')]);
    const answers = { overlap: noul(0.5), aligned: noul(0.5), overlap__r1: noul(0.5), overlap__r2: noul(0.5), aligned__r1: noul(0.5), aligned__r2: noul(0.5) };
    const { r, calls } = await go({ fx: { lint, answers } });
    expect(j4(calls)).toHaveLength(2);
    expect(calls).toHaveLength(5);
    expect(r.requests).toBe(5);
    expect(r.findings[0]).toMatchObject({ judge: 'unsure', outcome: 'mathsOnly' });
    expect(r.breakers[0]).toMatchObject({ judge: 'unsure', outcome: 'unsureItem' });
  });

  it('SRS-16 AC-8 only an unclear check: one confirm request; only screen items: one', async () => {
    const unit = await go({ fx: { lint: lintOf([finding('B-10', 'u1')]), answers: { aligned: noul(0.5) } } });
    expect(j4(unit.calls)).toHaveLength(1);
    expect(j4(unit.calls)[0].picture.base64).toBe('AAAAu1');
    const screen = await go({ fx: { answers: { clash: noul(0.5) } } });
    expect(j4(screen.calls)).toHaveLength(1);
    expect(j4(screen.calls)[0].picture.base64).toBe('AAAAscreen');
    const none = await go();
    expect(j4(none.calls)).toHaveLength(0);
  });
});

describe('SRS-16 FR-2.3 one judge for the whole run', () => {
  it('SRS-16 AC-3 a run keeps the judge and the route it started with, whatever the argument or the setting does later', async () => {
    let setting = 'jev';
    const args = { ...base, judge: 'jev', route: 'openrouter' };
    const f = fakeDeps({ lint: lintOf([finding('B-10', 'u1')]) });
    const inner = f.deps.isEnabled;
    f.deps.isEnabled = () => {
      if (f.calls.length >= 1) { setting = 'luna'; args.judge = 'luna'; args.route = 'openai'; }
      return inner();
    };
    args.deps = f.deps;
    const r = await runCascade(args);
    expect(setting).toBe('luna');
    expect(f.calls.length).toBeGreaterThan(1);
    expect(f.calls.every((c) => c.judge === 'jev' && c.route === 'openrouter')).toBe(true);
    expect(r).toMatchObject({ judge: 'jev', route: 'openrouter' });
    const second = await go({ args: { judge: 'luna' }, fx: { lint: lintOf([finding('B-10', 'u1')]) } });
    expect(second.calls.every((c) => c.judge === 'luna')).toBe(true);
  });

  it('SRS-16 AC-3 an unknown judge or a route the judge does not have fails at the start with no call', async () => {
    for (const args of [{ judge: 'nobody' }, { judge: 'jev', route: 'openai' }, { route: 'x' }, { screenId: '' }, { judge: undefined }]) {
      const { r, calls, lintCalls, pictureCalls } = await go({ args });
      expect(r).toMatchObject({ status: 'failed', requests: 0, failure: { stage: 'start', kind: 'config' } });
      expect(calls.length + lintCalls.length + pictureCalls.length).toBe(0);
    }
    const none = await runCascade();
    expect(none.status).toBe('failed');
  });
});

describe('SRS-16 FR-11.2 the switch', () => {
  it('SRS-16 AC-3 off from the start: no request, nothing kept', async () => {
    const { r, calls } = await go({ fx: { enabled: false, lint: lintOf([finding('B-10', 'u1')]) } });
    expect(calls).toHaveLength(0);
    expect(r).toMatchObject({ status: 'off', requests: 0, breakers: [], pairs: [], findings: [], units: [], profile: [], picture: null });
  });

  it('SRS-16 AC-3 off after J-1: exactly one request, the money is counted, nothing is given', async () => {
    const f = fakeDeps({ lint: lintOf([finding('B-10', 'u1')]) });
    f.deps.isEnabled = () => f.calls.length < 1;
    const r = await runCascade({ ...base, deps: f.deps });
    expect(f.calls).toHaveLength(1);
    expect(r).toMatchObject({ status: 'off', requests: 1, breakers: [], pairs: [], findings: [], units: [] });
    expect(r.requestLog).toHaveLength(1);
    expect(r.cost.reported).toBeCloseTo(0.0002);
  });

  it('SRS-16 AC-3 the switch is read once before each request, and once at the end', async () => {
    const { r, events } = await go({ fx: { lint: lintOf([finding('B-10', 'u1')]) } });
    const seq = events.filter((e) => e === 'enabled' || e === 'decide');
    expect(seq).toEqual(['enabled', 'decide', 'enabled', 'decide', 'enabled', 'decide', 'enabled']);
    expect(r.status).toBe('done');
  });

  it('SRS-16 AC-3 off only at the end: the result is dropped; a throwing switch reads as off', async () => {
    let n = 0;
    const { r } = await go({ fx: { enabled: () => ++n <= 2 } });
    expect(r).toMatchObject({ status: 'off', requests: 2, pairs: [], breakers: [] });
    const t = await go({ fx: { enabled: () => { throw new Error('store gone'); } } });
    expect(t.r.status).toBe('off');
    expect(t.calls).toHaveLength(0);
  });
});

describe('SRS-16 FR-5.5 stop', () => {
  it('SRS-16 AC-3 a signal aborted before the start: no lint, no picture, no request', async () => {
    const ac = new AbortController();
    ac.abort();
    const { r, calls, lintCalls, pictureCalls } = await go({ args: { signal: ac.signal } });
    expect(r.status).toBe('aborted');
    expect(calls.length + lintCalls.length + pictureCalls.length).toBe(0);
  });

  it('SRS-16 AC-3 aborted while J-2 is pending: the run settles at once and nothing is given', async () => {
    const ac = new AbortController();
    const f = fakeDeps({ manual: true, lint: lintOf([finding('B-10', 'u1')]) });
    const done = runCascade({ ...base, deps: f.deps, signal: ac.signal });
    await vi.waitFor(() => expect(f.calls).toHaveLength(1));
    f.release(0);
    await vi.waitFor(() => expect(f.calls).toHaveLength(2));
    expect(f.calls[1].signal.aborted).toBe(false);
    ac.abort();
    const r = await done;
    expect(r).toMatchObject({ status: 'aborted', requests: 2, breakers: [], pairs: [], findings: [], units: [], picture: null });
    expect(f.calls[1].signal.aborted).toBe(true);
    expect(f.calls).toHaveLength(2);
    expect(r.requestLog[1]).toMatchObject({ ok: false, error: { kind: 'dropped' } });
  });

  it('SRS-16 AC-3 aborted between J-2 and J-3: no J-3 request', async () => {
    const ac = new AbortController();
    const f = fakeDeps({ lint: lintOf([finding('B-10', 'u1')]) });
    const picture = f.deps.picture;
    f.deps.picture = (arg) => { if (arg.kind === 'unit') ac.abort(); return picture(arg); };
    const r = await runCascade({ ...base, deps: f.deps, signal: ac.signal });
    expect(r.status).toBe('aborted');
    expect(f.calls.map((c) => c.stage)).toEqual(['J-1', 'J-2']);
  });
});

describe('SRS-20 AC-7 the questions of a run follow the rules that run (FR-6.3, FR-6.4)', () => {
  const PAIRS = QUESTION_SET.main.filter((q) => q.twin).map((q) => q.id);
  const BREAKERS = QUESTION_SET.breakers.map((b) => b.id);

  it('SRS-20 AC-7 FR-6.3: with ask.breakers = [clash] the J-1 request holds only clash', async () => {
    const { r, calls } = await go({ args: { ask: { breakers: ['clash'] } } });
    expect(stageCalls(calls, 'J-1')[0].names).toEqual(['clash']);
    expect(r.breakers.map((b) => b.id)).toEqual(['clash']);
    expect(stageCalls(calls, 'J-2')).toHaveLength(1);
  });

  it('SRS-20 AC-7 FR-6.3: with ask.breakers = [] there is no J-1 request and the J-2 request is the first', async () => {
    const { r, calls } = await go({ args: { ask: { breakers: [] } } });
    expect(calls[0].stage).toBe('J-2');
    expect(r.stages).toEqual(['J-0', 'J-2']);
    expect(r.breakers).toEqual([]);
  });

  it('SRS-20 AC-7 FR-6.4: an answer "yes" for a breaker that is not asked does not stop the run', async () => {
    const { r, calls } = await go({ args: { ask: { breakers: ['clash'] } }, fx: { answers: { overlap: noul(0.99) } } });
    expect(r.breakerStopped).toBe(false)
    expect(calls.some((c) => c.stage === 'J-2')).toBe(true);
    expect(r.breakers.map((b) => b.id)).toEqual(['clash']);
  });

  it('SRS-20 AC-7 FR-6.3: with ask.pairs = [] there is no J-2 request and no profile', async () => {
    const { r, calls } = await go({ args: { ask: { pairs: [] } } });
    expect(stageCalls(calls, 'J-2')).toHaveLength(0);
    expect(r.profile).toEqual([]);
    expect(r.pairs).toEqual([]);
    expect(r.stages).toEqual(['J-0', 'J-1']);
  });

  it('SRS-20 AC-7 FR-6.3: ask.pairs = [structure] asks structure, its twin and calm (and typicality with a category) only', async () => {
    const a = await go({ args: { ask: { pairs: ['structure'] } } });
    expect(stageCalls(a.calls, 'J-2')[0].names.sort()).toEqual(['calm', 'structure', 'structure_twin']);
    expect(a.r.pairs.map((p) => p.id)).toEqual(['structure']);
    const b = await go({ args: { ask: { pairs: ['structure'] }, context: { medium: 'website', category: 'shoes' } } });
    expect(stageCalls(b.calls, 'J-2')[0].names.sort()).toEqual(['calm', 'structure', 'structure_twin', 'typicality']);
  });

  it('SRS-20 AC-7 FR-6.3: the confirm stage re-asks only asked ids', async () => {
    const { calls } = await go({ args: { ask: { breakers: ['clash'], pairs: ['proximity'] } }, fx: { answers: { clash: noul(0.5), proximity: noul(0.5), proximity_twin: noul(0.5) } } });
    const j4 = stageCalls(calls, 'J-4')[0];
    expect(j4.names.sort()).toEqual(['clash__r1', 'clash__r2', 'proximity__r1', 'proximity__r2', 'proximity_twin__r1', 'proximity_twin__r2']);
  });

  it('SRS-20 AC-7 FR-6.4: nothing to ask gives 0 requests and no picture call', async () => {
    const { r, calls, pictureCalls } = await go({
      fx: { lint: lintOf([finding('B-10', 'u1')]) },
      args: { ask: { breakers: [], pairs: [], checkRules: [] } },
    });
    expect(r.status).toBe('done');
    expect(r.requests).toBe(0);
    expect(calls).toHaveLength(0);
    expect(pictureCalls).toHaveLength(0);
  });

  it('SRS-20 AC-7 FR-6.3: checkRules narrows the flagged units; a flagged unit alone still runs J-3', async () => {
    const lint = lintOf([finding('B-10', 'u1'), finding('B-7', 'u2')]);
    const a = await go({ fx: { lint }, args: { ask: { breakers: [], pairs: [], checkRules: ['B-7'] } } });
    expect(a.calls.map((c) => c.stage)).toEqual(['J-3']);
    expect(a.r.units.map((u) => u.unitId)).toEqual(['u2']);
    expect(a.pictureCalls.map((p) => p.shapeId)).toEqual(['screen', 'u2']);
  });

  it('SRS-20 AC-7 FR-6.4: every combination of 0/1/4 breakers, 0/1/9 pairs and 0..5 flagged units stays within the request budget', async () => {
    let runs = 0;
    for (const nb of [0, 1, 4]) for (const np of [0, 1, 9]) for (let nu = 0; nu <= 5; nu += 1) {
      const lint = lintOf(Array.from({ length: nu }, (_, i) => finding('B-10', `u${i + 1}`, { excess: 1 - i / 10 })));
      const unsure = { clash: noul(0.5), overlap: noul(0.5), unreadable: noul(0.5), broken: noul(0.5) };
      const { r, calls } = await go({ fx: { lint, answers: { ...unsure, proximity: noul(0.5), proximity_twin: noul(0.5) } }, args: { ask: { breakers: BREAKERS.slice(0, nb), pairs: PAIRS.slice(0, np), checkRules: ['B-10'] } } });
      expect(r.requests, `${nb} ${np} ${nu}`).toBeLessThanOrEqual(MAX_REQUESTS);
      expect(calls.length).toBeLessThanOrEqual(MAX_REQUESTS);
      if (!nb && !np && !nu) expect(calls).toHaveLength(0);
      runs += 1;
    }
    expect(runs).toBe(54);
  });

  it('SRS-20 AC-7 FR-6.3: two runs with different ask do not share a cache entry', async () => {
    const f = fakeDeps();
    await runCascade({ ...base, deps: f.deps, ask: { breakers: ['clash'] } });
    const n = f.calls.length;
    await runCascade({ ...base, deps: f.deps, ask: { breakers: ['overlap'] } });
    expect(f.calls.length).toBeGreaterThan(n); // the J-1 request was sent again: another key
    expect(f.calls.filter((c) => c.stage === 'J-1').map((c) => c.names)).toEqual([['clash'], ['overlap']]);
  });
});

describe('SRS-24 AC-11 impact questions in J-3', () => {
  const warn = (rule, unit, over = {}) => finding(rule, unit, { level: 'warning', ...over });
  const j3 = (calls) => stageCalls(calls, 'J-3');
  const names = (calls) => j3(calls).map((c) => c.picture.base64.slice(4));
  const reading = (r) => ({ status: r.status, breakers: r.breakers, pairs: r.pairs, units: r.units, outcomes: r.findings.map((f) => [f.key, f.judge, f.outcome]) });

  it('SRS-24 AC-11 FR-4.2: one request holds the check and the impacts, and no impact answer changes the check', async () => {
    const lint = lintOf([finding('B-10', 'u1'), warn('B-3', 'u1')]);
    const seen = [];
    for (const a of [score(0), score(1.5), score(3), null]) {
      const { r, calls } = await go({ fx: { lint, answers: { impact_b3: a, impact_b10: a } } });
      expect(j3(calls)).toHaveLength(1);
      expect(j3(calls)[0].names).toEqual(['aligned', 'impact_b3', 'impact_b10']);
      seen.push(r.findings.map((f) => f.judge0));
    }
    for (const s of seen) expect(s).toEqual(seen[0]);
  });

  it('SRS-24 AC-11 FR-4.3: a unit with a check is never pushed out; at most 2 units are added, only for Warnings', async () => {
    const warns = [warn('B-3', 'w1', { excess: 1 }), warn('B-3', 'w2', { excess: 3 }), warn('B-3', 'w3', { excess: 2 })];
    const four = await go({ fx: { lint: lintOf([...units(4), ...warns]) } });
    expect(names(four.calls)).toEqual(['u1', 'u2', 'u3', 'u4']);
    expect(four.r.impactUnits.map((u) => u.status)).toEqual(['over-budget', 'over-budget']);
    expect(four.r.leftOut).toMatchObject({ units: 0, impactUnits: 2 });
    expect(four.pictureCalls.filter((p) => p.shapeId.startsWith('w'))).toEqual([]);
    const three = await go({ fx: { lint: lintOf([...units(3), ...warns]) } });
    expect(names(three.calls)).toEqual(['u1', 'u2', 'u3', 'w2']);
    expect(three.r.units).toHaveLength(3);
    const none = await go({ fx: { lint: lintOf(warns) } });
    expect(names(none.calls)).toEqual(['w2', 'w3']);
    expect(none.r.impactUnits.map((u) => [u.unitId, u.status])).toEqual([['w2', 'checked'], ['w3', 'checked']]);
    const hints = await go({ fx: { lint: lintOf([finding('B-3', 'h1')]) } });
    expect(j3(hints.calls)).toEqual([]);
    for (const x of [four, three, none, hints]) expect(x.r.requests).toBeLessThanOrEqual(MAX_REQUESTS);
  });

  it('SRS-24 AC-11 FR-4.3: without an Opinion question no unit is added; ask.impact false asks none', async () => {
    const lint = lintOf([finding('B-10', 'u1'), warn('B-3', 'w1')]);
    const a = await go({ fx: { lint }, args: { ask: { breakers: [], pairs: [] } } });
    expect(names(a.calls)).toEqual(['u1']);
    expect(a.calls[0].names).toEqual(['aligned', 'impact_b10']);
    const off = await go({ fx: { lint }, args: { ask: { impact: false } } });
    expect(names(off.calls)).toEqual(['u1']);
    expect(j3(off.calls)[0].names).toEqual(['aligned']);
    expect(off.r.impacts).toEqual([]);
  });

  it('SRS-24 AC-11 FR-4.2: at most 4 impact questions per unit, warnings first; B-4, Q-9 and B-10T give none', async () => {
    const many = [finding('B-1', 'u1'), ...['B-2', 'B-3', 'B-11', 'Q-4', 'Q-5'].map((r) => warn(r, 'u1'))];
    const a = await go({ fx: { lint: lintOf(many) } });
    expect(j3(a.calls)[0].names).toEqual(['impact_b2', 'impact_b3', 'impact_b11', 'impact_q4']);
    const never = await go({ fx: { lint: lintOf([warn('B-4', 'u1'), warn('Q-9', 'u2'), warn('B-10T', 'u3')]) } });
    expect(j3(never.calls)).toEqual([]);
    expect(never.r.requests).toBe(2);
  });

  it('SRS-24 AC-11 NFR-3: a clean design makes 2 requests, and one with a breaker 1', async () => {
    expect((await go()).r.requests).toBe(2);
    expect((await go({ fx: { answers: { overlap: noul(0.9) } } })).r.requests).toBe(1);
  });

  it('SRS-24 AC-11 FR-4.4: the findings of one rule on a unit get one impact, others none', async () => {
    const lint = lintOf([warn('B-3', 'u1'), finding('B-3', 'u1'), finding('B-3', 'u2'), warn('B-4', 'u1')]);
    const { r } = await go({ fx: { lint, answers: { impact_b3: score(2.6, 0.1) } } });
    expect(r.findings.map((f) => f.impact)).toEqual(['high', 'high', null, null]);
    expect(r.findings.map((f) => f.impactAsked)).toEqual([true, true, false, false]);
    expect(r.impacts).toEqual([{
      unitId: 'u1', rule: 'B-3', variant: null, subject: 'B-3', name: 'impact_b3', answered: true, answer: score(2.6, 0.1),
      level: 'high', keys: [lint.findings[0].key, lint.findings[1].key], warning: true,
    }]);
    const refused = await go({ fx: { lint, answers: { impact_b3: { type: 'refusal' } } } });
    expect(refused.r.findings.map((f) => f.impact)).toEqual([null, null, null, null]);
    expect(refused.r.impacts[0]).toMatchObject({ answered: true, level: null });
  });

  it('SRS-24 AC-12 NFR-1: a failed impact-only request leaves the run as it was, J-4 included', async () => {
    const lint = lintOf([finding('B-10', 'u1'), warn('B-3', 'w1')]);
    const answers = { aligned: noul(0.5) };
    const off = await go({ fx: { lint, answers }, args: { ask: { impact: false } } });
    const errors = [...['http', 'timeout', 'parse'].map((k) => new DecisionError(k, 'x')), new Error('x')];
    for (const err of errors) {
      const f = await go({ fx: { lint, answers, failOn: (c) => (c.names.join() === 'impact_b3' ? err : null) } });
      expect(f.r.status).toBe('done');
      expect(reading(f.r)).toEqual(reading(off.r));
      expect(f.r.stages).toContain('J-4');
      expect(f.r.impacts.find((x) => x.unitId === 'w1')).toMatchObject({ answered: false, level: null });
      expect(f.r.impactUnits[0].status).toBe('impact-failed');
    }
  });

  it('SRS-24 AC-12 NFR-1: an impact-only request that never settles is given up after 4 s and aborted', async () => {
    vi.useFakeTimers();
    try {
      const f = fakeDeps({ lint: lintOf([warn('B-3', 'w1')]) });
      const decide = f.deps.decide;
      let signal = null;
      f.deps.decide = (a) => {
        if (!a.questions.impact_b3) return decide(a);
        signal = a.signal;
        return new Promise(() => {});
      };
      const p = runCascade({ ...base, deps: f.deps });
      await vi.advanceTimersByTimeAsync(3999);
      expect(signal.aborted).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      const r = await p;
      expect(signal.aborted).toBe(true);
      expect(r.status).toBe('done');
      expect(r.requestLog.at(-1)).toMatchObject({ stage: 'J-3', ok: false, error: { kind: 'timeout' } });
      expect(r.impacts[0].answered).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('SRS-24 AC-12 NFR-1: the picture of an added unit is waited for at most 4 s', async () => {
    vi.useFakeTimers();
    try {
      const f = fakeDeps({ lint: lintOf([warn('B-3', 'w1')]) });
      const picture = f.deps.picture;
      f.deps.picture = (a) => (a.kind === 'unit' ? new Promise(() => {}) : picture(a));
      const p = runCascade({ ...base, deps: f.deps });
      await vi.advanceTimersByTimeAsync(4000);
      const r = await p;
      expect(r.status).toBe('done');
      expect(r.impactUnits[0].status).toBe('picture-error');
      expect(r.leftOut).toMatchObject({ impactUnits: 1, pictureFailed: 0 });
    } finally {
      vi.useRealTimers();
    }
  });

  // timed requests and pictures: `ms(call)` for a request, `pictureMs` for the picture of an added unit
  const slowLint = lintOf([finding('B-10', 'u1'), warn('B-3', 'w1')])
  const timed = async ({ ms, pictureMs, ask, at = 60000 }) => {
    vi.useFakeTimers()
    try {
      const f = fakeDeps({ lint: slowLint, answers: { aligned: noul(0.5), impact_b3: score(2.6) } })
      const { decide, picture } = f.deps
      const after = (n, v) => new Promise((resolve) => setTimeout(() => resolve(v()), n))
      const started = []
      f.deps.decide = (a) => { const p = decide(a); started.push({ names: Object.keys(a.questions), at: Date.now() - t0, signal: a.signal }); return after(ms(Object.keys(a.questions)), () => p) }
      f.deps.picture = (a) => (a.shapeId === 'w1' ? after(pictureMs, () => picture(a)) : picture(a))
      const t0 = Date.now()
      f.deps.now = () => Date.now() - t0
      let r = null
      let done = null
      runCascade({ ...base, deps: f.deps, ...(ask ? { ask } : {}) }).then((x) => { r = x; done = Date.now() - t0 })
      await vi.advanceTimersByTimeAsync(at)
      return { r, done, started }
    } finally {
      vi.useRealTimers()
    }
  }

  it('SRS-24 AC-12 NFR-1: slow impact work runs beside J-3 and J-4 and never fails the run', async () => {
    const slow = (names) => (names.some((n) => n.endsWith('__r1')) ? 8000 : names.includes('aligned') ? 1000 : names.join() === 'impact_b3' ? 3900 : 7400)
    const off = await timed({ ms: slow, pictureMs: 3900, ask: { impact: false } })
    const on = await timed({ ms: slow, pictureMs: 3900 })
    expect(off.r.status).toBe('done')
    expect(on.r.status).toBe('done')
    expect(on.done).toBe(off.done)
    expect(reading(on.r)).toEqual(reading(off.r))
    const j4 = (x) => x.started.find((c) => c.names.some((n) => n.endsWith('__r1'))).at
    expect(j4(on)).toBe(j4(off))
    expect(on.r.impacts.find((x) => x.unitId === 'w1')).toMatchObject({ answered: true, level: 'high' })
    expect(on.r.stages).toEqual(['J-0', 'J-1', 'J-2', 'J-3', 'J-4'])
    expect(on.r.requests).toBeLessThanOrEqual(MAX_REQUESTS)
  })

  it('SRS-24 AC-12 NFR-1: the run waits for the impact at the end, but not past the run limit', async () => {
    // J-4 ends at 0.4 s; the added unit's picture and request (from 0.2 s) are still on their way
    const quick = (names) => (names.join() === 'impact_b3' ? 3900 : 100)
    const joined = await timed({ ms: quick, pictureMs: 3900 })
    expect(joined.done).toBe(8000)
    expect(joined.r.impacts.find((x) => x.unitId === 'w1')).toMatchObject({ level: 'high' })
    // J-4 ends at 29.8 s: nothing is left to wait
    const late = (names) => (names.some((n) => n.endsWith('__r1')) ? 14900 : names.join() === 'impact_b3' ? 3900 : names.includes('aligned') ? 100 : 7400)
    const r = await timed({ ms: late, pictureMs: 3900 })
    expect(r.r.status).toBe('done')
    expect(r.done).toBe(29800)
  })

  it('SRS-24 AC-12 NFR-1: no impact request is sent after a request of the run failed, or after a stop', async () => {
    for (const how of ['fail', 'stop']) {
      let shown
      const f = fakeDeps({ lint: lintOf([finding('B-10', 'u1'), warn('B-3', 'w1')]) })
      const ac = new AbortController()
      const { decide, picture } = f.deps
      f.deps.picture = (a) => (a.shapeId === 'w1' ? new Promise((resolve) => { shown = () => resolve(picture(a)) }) : picture(a))
      f.deps.decide = (a) => {
        if (!a.questions.aligned) return decide(a)
        if (how === 'stop') { ac.abort(); return decide(a) }
        const failed = Promise.reject(new DecisionError('http', 'x'))
        queueMicrotask(() => shown()) // the added picture arrives as the check fails
        return failed
      }
      const r = await runCascade({ ...base, deps: f.deps, signal: ac.signal })
      shown()
      await new Promise((resolve) => setTimeout(resolve, 0))
      expect(r.status, how).toBe(how === 'stop' ? 'aborted' : 'failed')
      expect(f.calls.filter((c) => c.names.join() === 'impact_b3'), how).toEqual([])
    }
  })

  it('SRS-24 FR-8.1: a J-3 that failed is not listed as finished because an impact request was sent', async () => {
    const f = fakeDeps({ lint: lintOf([finding('B-10', 'u1'), warn('B-3', 'w1')]) })
    const { decide } = f.deps
    let sent
    const impactSent = new Promise((resolve) => { sent = resolve })
    f.deps.decide = (a) => {
      if (a.questions.impact_b3) { sent(); return decide(a) }
      return a.questions.aligned ? impactSent.then(() => { throw new DecisionError('http', 'x') }) : decide(a)
    }
    const r = await runCascade({ ...base, deps: f.deps })
    expect(r).toMatchObject({ status: 'failed', failure: { stage: 'J-3' }, stages: ['J-0', 'J-1', 'J-2'] })
    expect(f.calls.filter((c) => c.names.join() === 'impact_b3')).toHaveLength(1)
  })

  it('SRS-24 AC-12 NFR-3: with less than 15 s left at J-3 no unit is added', async () => {
    for (const [at, added] of [[14000, 1], [16000, 0]]) {
      const f = fakeDeps({ lint: lintOf([finding('B-10', 'u1'), warn('B-3', 'w1')]) });
      let t = 0;
      const decide = f.deps.decide;
      f.deps.decide = (a) => { t = at; return decide(a); };
      f.deps.now = () => t;
      const r = await runCascade({ ...base, deps: f.deps });
      expect(r.impactUnits, `${at}`).toHaveLength(added);
      expect(r.leftOut.impactUnits, `${at}`).toBe(1 - added);
      expect(j3(f.calls), `${at}`).toHaveLength(1 + added);
    }
  });

  it('SRS-24 FR-5.1: the version of the impact questions is in the J-3 cache key only, and a second run is answered from it', async () => {
    const inner = createJudgeCache();
    const keys = [];
    const cache = { get: (k) => { keys.push(k); return inner.get(k); }, set: (k, v) => inner.set(k, v) };
    const fx = { lint: lintOf([warn('B-3', 'u1')]), answers: { impact_b3: score(2.6), proximity: noul(0.5) }, cache };
    const a = await go({ fx });
    const withBoth = keys.filter((k) => k.includes(FOLLOW_UP_SET.version));
    expect(withBoth).toHaveLength(1);
    expect(withBoth[0]).toContain(`${QUESTION_SET.version}+${FOLLOW_UP_SET.version}`);
    expect(keys.length).toBeGreaterThan(3);
    expect(a.r.version).toBe(QUESTION_SET.version);
    const b = await go({ fx });
    expect(j3(b.calls)).toEqual([]);
    expect(b.r.impacts).toEqual(a.r.impacts);
  });
});
