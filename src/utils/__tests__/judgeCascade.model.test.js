// @covers SRS-16 AC-3, SRS-16 AC-4
// SRS-16 model-to-code link for the cascade. Models: specs/quint/srs16_judge_cascade.qnt (invariants
// inv_oneJudge, inv_respectSwitch, inv_breakerStops, inv_onlyFlagged, inv_noContrast, inv_budget,
// inv_failStops, inv_inTurn) and specs/lean/srs16/Srs16/Budget.lean (within_budget, breaker_stops,
// clean_design_two) plus Combine.flagged_stays. Requirements: FR-2.3, FR-3, FR-3.6, FR-4.3, FR-5.5,
// FR-7.1, FR-7.3, FR-9.1, FR-11.2, NFR-2, NFR-5.
// SRS-24 FR-4.3, NFR-1: the impact questions of J-3 (Quint inv_checksFirst, inv_impactMax, inv_softImpact,
// inv_onlyFlagged, inv_noContrast; Budget.j3Units),
// SRS-24 FR-9.2 to FR-9.4: inv_goesOn and inv_breakerStops of srs16_judge_cascade.qnt, inv_noStop and inv_blank of
// srs24_follow_up.qnt (only overlap, unreadable, broken and an almost empty picture end a run; the fixture lint has no
// tree, so a clear `blank` ends it); Budget.goes_on. The mirror also knows the first-look names, and a differential run against ask.impact false on seeds
// 1..1,000 with the events none, lintFail and smallPicture (the others stop at a given request number, which
// impact requests move).
// Bounds: seeds 1..1,000, each a random lint (0..14 findings over 7 units plus the screen, rules
// B-1..B-11, some stale), random answers per question name (clear, unsure, contradictory, null, wrong
// type), a random judge and at most one random event. Each run is made twice for the determinism check.
// Random checks are evidence, not proof.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { runCascade } from '../judgeCascade';
import { requestBudget, checkFor, classify, flaggedMeasurements, j3Units, MAX_REQUESTS, MAX_FOLLOW } from '../judgeCombine';
import { opinionImpactQuestions } from '../judgeFollowUp';
import { impactSubject } from '../judgeImpact';
import { DecisionError } from '../decisionClient';
import { QUESTION_SET } from '@/assets/judgeQuestions';
import { rng } from '@/plugin/__tests__/beautyFixtures';
import { fakeDeps, finding, lintOf, noNetwork, cleanAnswer } from './judgeCascadeFixtures';

let fetchStub;
beforeEach(() => { fetchStub = noNetwork(vi); });
afterEach(() => {
  expect(fetchStub).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
});

const SEEDS = 1000;
const RULES = Array.from({ length: 11 }, (_, i) => `B-${i + 1}`);
const UNITS = ['u1', 'u2', 'u3', 'u4', 'u5', 'u6', 'u7', 'screen'];
const EVENTS = ['none', 'fail', 'off', 'abort', 'lintFail', 'smallPicture'];

const QUESTION_BY_BASE = new Map();
for (const b of QUESTION_SET.breakers) QUESTION_BY_BASE.set(b.id, { q: b, kind: 'breaker' });
for (const m of QUESTION_SET.main) {
  QUESTION_BY_BASE.set(m.id, { q: m, kind: 'main' });
  if (m.twin) QUESTION_BY_BASE.set(m.twin.id, { q: m.twin, kind: 'twin' });
}
for (const c of QUESTION_SET.checks) {
  QUESTION_BY_BASE.set(c.id, { q: c, kind: 'check' });
  if (c.companion) QUESTION_BY_BASE.set(c.companion.id, { q: c.companion, kind: 'companion' });
}
const { firstLook } = QUESTION_SET;
for (const q of firstLook.findings) {
  QUESTION_BY_BASE.set(q.id, { q, kind: 'finding' });
  if (q.second) QUESTION_BY_BASE.set(q.second.id, { q, kind: 'picture' });
}
for (const q of firstLook.picture) QUESTION_BY_BASE.set(q.id, { q, kind: 'picture' });
for (const q of firstLook.inventory) QUESTION_BY_BASE.set(q.id, { q, kind: 'inventory' });
const ALL_NAMES = [];
for (const [id, { kind }] of QUESTION_BY_BASE) {
  ALL_NAMES.push(id);
  if (kind === 'breaker' || (kind === 'finding' && QUESTION_BY_BASE.get(id).q.type === 'noul') || kind === 'twin' || kind === 'check' || (kind === 'main' && QUESTION_SET.main.find((m) => m.id === id).twin)) ALL_NAMES.push(`${id}__r1`, `${id}__r2`);
}
const ALLOWED_BASE = new Set(QUESTION_BY_BASE.keys());

function randomAnswer(name, r) {
  const { q, kind } = QUESTION_BY_BASE.get(name.replace(/__r[12]$/, ''));
  const clean = cleanAnswer(name);
  const x = r();
  const mix = kind === 'breaker' ? [0.8, 0.9, 0.96, 0.99] : [0.5, 0.72, 0.88, 0.95];
  if (x < mix[0]) return clean;
  if (x < mix[1]) { // unsure
    if (q.type === 'score') return { type: 'score', score: 1.5, confidence: 0.9 };
    if (q.type === 'choice') return { type: 'choice', value: 'other', confidence: 0.9, probabilities: {} };
    return { type: 'noul', p: 0.5 };
  }
  if (x < mix[2]) { // the other way
    if (q.type === 'score') return { type: 'score', score: 0.5, confidence: 0.9 };
    if (q.type === 'choice') {
      const values = kind === 'check' ? ['heavy_left', 'heavy_top'] : Object.keys(q.criteria).filter((k) => k !== 'other');
      return { type: 'choice', value: values[Math.floor(r() * values.length)], confidence: 0.9, probabilities: {} };
    }
    return { type: 'noul', p: clean.p > 0.5 ? 0.05 : 0.95 };
  }
  if (x < mix[3]) return null;
  return { type: 'choice', value: 'x', confidence: 2 }; // wrong type or out of range
}

/** Everything a seed decides, built from nothing but the seed: two calls give two equal, independent scenarios. */
function scenario(seed) {
  const r = rng(seed);
  const pick = (a) => a[Math.floor(r() * a.length)];
  const n = Math.floor(r() * 15);
  const findings = [];
  for (let i = 0; i < n; i += 1) {
    const rule = pick(RULES);
    let measured;
    if (rule === 'B-5') measured = r() < 0.7 ? { sizes: [22, 24], ratio: 1.09, step: 1.15 } : { sizes: [10, 30] };
    else if (rule === 'B-9') measured = r() < 0.7 ? { colours: 9 } : { radii: 2 };
    else if (rule === 'B-7') measured = { axis: 'x', side: pick(['left', 'right', 'top', 'bottom']) };
    else if (rule === 'B-10') measured = { axis: 'x', offset: 2 };
    else measured = {};
    findings.push(finding(rule, pick(UNITS), { key: `k${seed}-${i}`, level: r() < 0.5 ? 'warning' : 'hint', excess: Math.round(r() * 100) / 100, stale: r() < 0.15, measured }));
  }
  const answers = {};
  for (const name of ALL_NAMES) answers[name] = randomAnswer(name, r);
  const judge = r() < 0.5 ? 'jev' : 'luna';
  const route = judge === 'luna' && r() < 0.5 ? 'openai' : 'openrouter';
  const event = pick(EVENTS);
  const k = 1 + Math.floor(r() * 8);
  const small = new Set(UNITS.filter(() => r() < 0.4));
  return { findings, answers, judge, route, event, k, small, kind: pick(['http', 'timeout', 'parse', 'plain']) };
}

async function runSeed(seed) {
  const s = scenario(seed);
  const ac = new AbortController();
  const log = [];
  const f = fakeDeps({
    lint: lintOf(s.findings),
    answers: s.answers,
    pictures: (a) => (a.kind === 'unit' && s.event === 'smallPicture' && s.small.has(a.shapeId) ? { ok: false, reason: 'size' } : {}),
    failOn: (call) => {
      if (s.event !== 'fail' || f.calls.length !== s.k) return null;
      const err = s.kind === 'plain' ? new Error('x') : new DecisionError(s.kind, 'x', { status: s.kind === 'http' ? 500 : null });
      call.failed = true;
      return err;
    },
  });
  const decide = f.deps.decide;
  f.deps.decide = (a) => {
    const out = decide(a);
    log.push({ at: 'decide', n: f.calls.length });
    if (s.event === 'abort' && f.calls.length === s.k - 1) ac.abort();
    return out;
  };
  // a second event on every third failing seed: the switch also goes off when the failing request is launched
  const alsoOff = s.event === 'fail' && seed % 3 === 0;
  const enabled = () => !((s.event === 'off' && f.calls.length >= s.k - 1) || (alsoOff && f.calls.length >= s.k));
  f.deps.isEnabled = () => { const v = enabled(); log.push({ at: 'enabled', v }); return v; };
  if (s.event === 'lintFail') f.deps.lint = () => Promise.reject(new Error('lint failed'));
  if (s.event === 'abort' && s.k === 1) ac.abort();
  const r = await runCascade({ screenId: 'screen', judge: s.judge, route: s.route, deps: f.deps, signal: ac.signal });
  return { s: { ...s, alsoOff }, f, r, log, ac };
}

const unitOf = (call) => call.picture.base64.slice(4);
const impactOnly = (call) => call.names.every((n) => n.startsWith('impact_'));

function check(seed, { s, f, r, log }) {
  const tag = `seed ${seed} (${s.event} k=${s.k})`;
  const { calls } = f;
  // inv_oneJudge (FR-2.3)
  expect(calls.every((c) => c.judge === s.judge && c.route === s.route), tag).toBe(true);
  expect(r.judge, tag).toBe(s.judge);
  // inv_respectSwitch (FR-11.2): the switch read true right before every request; off gives nothing
  const seq = log.filter((e) => e.at === 'enabled' || e.at === 'decide');
  seq.forEach((e, i) => { if (e.at === 'decide') expect(seq[i - 1], tag).toEqual({ at: 'enabled', v: true }); });
  if (r.status === 'off' || r.status === 'aborted') {
    expect([r.breakers, r.pairs, r.findings, r.units, r.profile].every((a) => a.length === 0) && r.picture === null, tag).toBe(true);
  }
  // inv_breakerStops (FR-3.3), inv_goesOn (SRS-24 FR-9.2, FR-9.4)
  if (r.stages.includes('J-1')) {
    const yes = (id) => { const x = s.answers[id]; return x?.type === 'noul' && classify(x.p) === 'yes'; };
    const ended = yes('blank');
    const stopped = !ended && ['overlap', 'unreadable', 'broken'].some(yes);
    if (r.status !== 'off' && r.status !== 'aborted') {
      expect(r.notJudged, tag).toBe(ended);
      expect(r.breakerStopped, tag).toBe(stopped);
      if (ended) {
        for (const row of [...r.breakers, ...r.pairs, ...r.findingQuestions]) expect(row.outcome, `${tag} ${row.id}`).toBe('nothing');
      }
    }
    // SRS-24 FR-1.3: after a stopping breaker only J-5 follows; an almost empty picture has no J-5
    if (ended) expect(calls, tag).toHaveLength(1);
    else if (stopped) {
      expect(calls.filter((c) => c.stage !== 'J-5'), tag).toHaveLength(1);
      expect(calls.length, `${tag} inv_breakerBudget`).toBeLessThanOrEqual(1 + MAX_FOLLOW);
    }
    else if (r.status === 'done' && s.event === 'none') expect(calls.length, tag).toBeGreaterThan(1);
  }
  // inv_onlyFlagged (FR-7.1) and inv_noContrast (FR-7.3)
  const problems = new Set([...r.breakers, ...r.pairs, ...(r.findingQuestions ?? [])]
    .filter((x) => x.outcome === 'breaker' || x.outcome === 'perceptual').map((x) => x.id));
  for (const c of calls) {
    if (c.stage === 'J-5') { // SRS-24 FR-1.2, FR-1.4: only problems, at most 3 of them (Quint inv_onlyBad, inv_perRequest)
      const asked = new Set(c.names.map((n) => n.replace(/^(cause|place)_/, '').replace(/_b$/, '').replace(/_(several_compete|hard_to_find)$/, '')));
      if (r.status === 'done' || r.status === 'failed') for (const id of asked) expect(problems.has(id), `${tag} ${id}`).toBe(true);
      expect(asked.size, tag).toBeLessThanOrEqual(3);
      expect(c.names.filter((n) => !/^(cause|place)_/.test(n)), tag).toEqual([]);
      continue;
    }
    const opinion = c.stage === 'J-1' || c.stage === 'J-2';
    if (opinion) { // SRS-24 FR-4.2: the impacts of these questions' findings
      expect(c.names.filter((n) => n.startsWith('impact_')).sort(), tag).toEqual(Object.keys(opinionImpactQuestions(c.names)).sort());
    }
    // SRS-24: an impact question is only about a non-stale finding of its subject on that unit, never B-4
    for (const name of opinion ? [] : c.names.filter((n) => n.startsWith('impact_'))) {
      expect(c.stage, tag).toBe('J-3');
      expect(name, tag).not.toBe('impact_b4');
      expect(s.findings.some((x) => impactSubject(x)?.name === name && x.owner.id === unitOf(c) && x.stale !== true), `${tag} ${name}`).toBe(true);
    }
    const names = c.names.filter((n) => !n.startsWith('impact_'));
    for (const name of names) expect(ALLOWED_BASE.has(name.replace(/__r[12]$/, '')), `${tag} ${name}`).toBe(true);
    if (c.stage !== 'J-3' && !(c.stage === 'J-4' && c.names.some((nm) => QUESTION_BY_BASE.get(nm.replace(/__r[12]$/, '')).kind === 'check'))) continue;
    const unit = unitOf(c);
    for (const name of names) {
      const base = name.replace(/__r[12]$/, '');
      const entry = QUESTION_BY_BASE.get(base);
      if (entry.kind === 'companion') continue;
      expect(entry.kind, tag).toBe('check');
      expect(s.findings.some((x) => x.rule === entry.q.rule && x.owner.id === unit && x.stale !== true && checkFor(x) !== null), `${tag} ${name} on ${unit}`).toBe(true);
    }
  }
  // inv_budget, Budget.within_budget, clean_design_two (FR-3.6)
  const j3 = calls.filter((c) => c.stage === 'J-3').length;
  const j4 = calls.filter((c) => c.stage === 'J-4').length;
  const j5 = calls.filter((c) => c.stage === 'J-5').length;
  expect(calls.length, tag).toBe(r.requests);
  expect(r.requests, tag).toBeLessThanOrEqual(MAX_REQUESTS);
  expect(r.requests - j5, tag).toBeLessThanOrEqual(8);
  expect(j5, tag).toBeLessThanOrEqual(MAX_FOLLOW);
  expect(j3, tag).toBeLessThanOrEqual(4);
  expect(j4, tag).toBeLessThanOrEqual(2);
  const short = r.breakerStopped || !!r.notJudged;
  expect(r.requests, tag).toBeLessThanOrEqual(requestBudget(short, j3, j4, j5));
  expect(requestBudget(short, j3, j4, j5), tag).toBeLessThanOrEqual(MAX_REQUESTS);
  // Budget.j3Units (SRS-24 FR-4.3): with nothing going wrong, J-3 pictures exactly that many units
  if (s.event === 'none' && !r.breakerStopped && !r.notJudged && r.lint?.ok) {
    const checkUnits = new Set(flaggedMeasurements({ findings: s.findings }).units.map((u) => u.unitId));
    const warnUnits = new Set(s.findings.filter((x) => x.level === 'warning' && impactSubject(x) && !checkUnits.has(x.owner.id)).map((x) => x.owner.id));
    expect(j3, tag).toBe(j3Units(checkUnits.size, warnUnits.size, true));
  }
  if (r.status === 'done' && s.findings.every((x) => checkFor(x) === null || x.stale === true) && s.event === 'none' && r.stages.length === 3) expect(r.requests, tag).toBe(2);
  // inv_failStops (FR-4.3)
  const failed = calls.find((c) => c.failed);
  if (failed && failed.stage === 'J-5') { // SRS-24 FR-1.6, Quint inv_followSoft
    expect(r.status, tag).toBe(s.alsoOff ? 'off' : 'done');
    expect(calls.slice(calls.indexOf(failed) + 1), tag).toEqual([]);
  } else if (failed && failed.stage === 'J-3' && impactOnly(failed)) { // SRS-24 NFR-1, Quint inv_softImpact
    expect(r.status, tag).toBe(s.alsoOff ? 'off' : 'done');
  } else if (failed) {
    const i = calls.indexOf(failed);
    expect(r.status, tag).toBe(s.alsoOff ? 'off' : 'failed');
    if (!s.alsoOff) expect(r.failure.stage, tag).toBe(failed.stage);
    // SRS-24: the impact-only requests run beside J-3 and J-4, so one can be launched after a later check request
    expect(calls.slice(i + 1).filter((c) => !impactOnly(c)).every((c) => c.stage === failed.stage), tag).toBe(true);
  } else if (s.event === 'fail') {
    expect(r.status, tag).not.toBe('failed');
  }
  // inv_inTurn (FR-5.5)
  if (s.event === 'abort') {
    if (s.k === 1) expect(calls, tag).toHaveLength(0);
    if (calls.length >= s.k - 1 || s.k === 1) expect(r.status, tag).toBe('aborted');
    expect(calls.length, tag).toBeLessThanOrEqual(Math.max(0, s.k - 1));
  } else expect(r.status, tag).not.toBe('aborted');
  // Combine.flagged_stays (FR-9.1): every lint finding once, as confirmed, probably intended or maths only
  if (r.status === 'done' || r.status === 'failed') {
    if (r.lint?.ok) {
      expect(r.findings, tag).toHaveLength(s.findings.length);
      expect(new Set(r.findings.map((x) => x.key)).size, tag).toBe(s.findings.length);
      expect(r.findings.every((x) => ['confirmed', 'probablyIntended', 'mathsOnly'].includes(x.outcome)), tag).toBe(true);
    } else expect(r.findings, tag).toEqual([]);
  }
  if (s.event === 'lintFail') expect(r.lint, tag).toMatchObject({ ok: false });
}

describe('SRS-16 AC-3 the cascade against the Quint invariants and Budget.lean', () => {
  it(`SRS-16 AC-3 ${SEEDS} seeded runs keep every invariant and give the same result twice`, async () => {
    const seen = { events: {}, breakerStop: 0, notJudged: 0, wentOn: 0, full: 0, follow: 0, failStage: {}, off: 0, aborted: 0, confirmed: 0, done: 0 };
    for (let seed = 1; seed <= SEEDS; seed += 1) {
      const a = await runSeed(seed);
      check(seed, a);
      const b = await runSeed(seed);
      expect(b.r, `seed ${seed} twice`).toEqual(a.r);
      const { s, r } = a;
      seen.events[s.event] = (seen.events[s.event] ?? 0) + 1;
      if (r.breakerStopped) seen.breakerStop += 1;
      if (r.notJudged) seen.notJudged += 1;
      if (!r.breakerStopped && r.requests > 1 && r.breakers.some((x) => x.id === 'clash' && x.judge0 === 'flags')) seen.wentOn += 1;
      if (r.requestLog.filter((e) => e.stage !== 'J-5').length === 8) seen.full += 1;
      if (r.stages.includes('J-5')) seen.follow += 1;
      if (r.failure) seen.failStage[r.failure.stage] = (seen.failStage[r.failure.stage] ?? 0) + 1;
      if (r.status === 'off') seen.off += 1;
      if (r.status === 'aborted') seen.aborted += 1;
      if (r.status === 'done') seen.done += 1;
    }
    // non-vacuity: every kind of event, a breaker stop, a full run and each stage as the failing stage occurred
    for (const e of EVENTS) expect(seen.events[e], `event ${e}`).toBeGreaterThan(0);
    expect(seen.breakerStop).toBeGreaterThan(0);
    expect(seen.off).toBeGreaterThan(0);
    expect(seen.notJudged).toBeGreaterThan(0);
    expect(seen.wentOn).toBeGreaterThan(0);
    expect(seen.aborted).toBeGreaterThan(0);
    expect(seen.done).toBeGreaterThan(0);
    for (const st of ['J-1', 'J-2', 'J-3', 'J-4']) expect(seen.failStage[st], `failure stage ${st}`).toBeGreaterThan(0);
    expect(seen.full, 'a run of 8 requests before J-5').toBeGreaterThan(0);
    expect(seen.follow, 'a run with a follow-up').toBeGreaterThan(0);
  }, 120000);

  it(`SRS-24 AC-12 NFR-1 ${SEEDS} seeds: the impact answers change no reading, finding or outcome`, async () => {
    const without = (x) => { const { impact, impactAsked, ...rest } = x; return rest; };
    const seen = { judged: 0, soft: 0, added: 0 };
    for (let seed = 1; seed <= SEEDS; seed += 1) {
      const s = scenario(seed);
      if (!['none', 'lintFail', 'smallPicture'].includes(s.event)) continue;
      const rand = rng(seed + 100000);
      const answers = { ...s.answers };
      for (const f of s.findings) {
        const name = impactSubject(f)?.name;
        if (!name) continue;
        const x = rand();
        answers[name] = x < 0.6 ? { type: 'score', score: rand() * 3, confidence: rand() } : x < 0.8 ? null : { type: 'noul', p: 0.9 };
      }
      const failSoft = rand() < 0.3;
      const go = (ask) => {
        const f = fakeDeps({
          lint: lintOf(s.findings),
          answers,
          pictures: (a) => (a.kind === 'unit' && s.event === 'smallPicture' && s.small.has(a.shapeId) ? { ok: false, reason: 'size' } : {}),
          failOn: (call) => (failSoft && impactOnly(call) ? new DecisionError('http', 'x', { status: 500 }) : null),
        });
        if (s.event === 'lintFail') f.deps.lint = () => Promise.reject(new Error('lint failed'));
        return runCascade({ screenId: 'screen', judge: s.judge, route: s.route, deps: f.deps, ask });
      };
      const a = await go({ impact: false });
      const b = await go({});
      const tag = `seed ${seed} (${s.event})`;
      for (const key of ['status', 'breakerStopped', 'notJudged', 'breakers', 'findingQuestions', 'firstLook', 'pairs', 'profile', 'units']) expect(b[key], `${tag} ${key}`).toEqual(a[key]);
      expect({ ...b.leftOut, impactUnits: 0 }, tag).toEqual(a.leftOut);
      expect(b.findings.map(without), tag).toEqual(a.findings.map(without));
      expect(b.stages.filter((x) => x !== 'J-3'), tag).toEqual(a.stages.filter((x) => x !== 'J-3'));
      if (b.findings.some((x) => x.impact)) seen.judged += 1;
      if (b.impacts.some((x) => !x.answered)) seen.soft += 1;
      if (b.impactUnits.length) seen.added += 1;
    }
    for (const [what, n] of Object.entries(seen)) expect(n, what).toBeGreaterThan(0);
  }, 120000);

  it('SRS-16 AC-3 a hand-made run of exactly 8 requests keeps the budget and the clean run needs 2', async () => {
    const lint = lintOf(UNITS.slice(0, 7).map((u, i) => finding('B-10', u, { key: `h${i}`, excess: 1 - i / 10 })));
    const f = fakeDeps({ lint, answers: { overlap: { type: 'noul', p: 0.5 }, aligned: { type: 'noul', p: 0.5 } } });
    const r = await runCascade({ screenId: 'screen', judge: 'luna', route: 'openrouter', deps: f.deps });
    expect(r.requests).toBe(8); // nothing is a problem, so no J-5
    expect(r.requests).toBeLessThanOrEqual(requestBudget(false, 4, 2));
    const clean = await runCascade({ screenId: 'screen', judge: 'luna', route: 'openrouter', deps: fakeDeps().deps });
    expect(clean.requests).toBe(2);
    expect(requestBudget(true, 0, 0)).toBe(1);
    expect(requestBudget(false, 0, 0)).toBeGreaterThanOrEqual(2); // SRS-24, Budget.goes_on
  });
});
