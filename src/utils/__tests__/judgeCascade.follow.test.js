// @covers SRS-24 AC-1, AC-2, AC-3, AC-4, AC-7, AC-9, AC-20, AC-21
// SRS-24 FR-1, FR-3, FR-5: stage J-5 and its zoom in the cascade. Every request goes to a fake decide; no network
// (fetch is stubbed to throw) and no canvas (deps.mark is a fake).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { runCascade, createJudgeCache } from '../judgeCascade';
import { DecisionError } from '../decisionClient';
import { rng } from '@/plugin/__tests__/beautyFixtures';
import { fakeDeps, finding, lintOf, noNetwork, choice, score, node, screenTree } from './judgeCascadeFixtures';

let fetchStub;
beforeEach(() => { fetchStub = noNetwork(vi); });
afterEach(() => {
  expect(fetchStub).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
});

const noul = (p) => ({ type: 'noul', p });
const fill = [{ kind: 'solid', hex: '#000000', opacity: 1 }];
const inner = (id, x, y) => node(id, x, y, 200, 80, { fills: fill });
const TREE = screenTree('screen', [
  node('head', 0, 100, 700, 200, { fills: fill }), // head and foot together are larger than body: it stays one part
  node('body', 0, 300, 700, 300, { fills: fill, children: [inner('left', 20, 320), inner('right', 400, 320)] }),
  node('foot', 0, 700, 700, 200, { fills: fill }),
]);
const view = (box) => ({ view: { crop: box, scale: 1, box } });
const SCREEN = { x: 0, y: 0, width: 1440, height: 900 };
const BODY = { x: 0, y: 300, width: 700, height: 300 };
const pictures = { screen: view(SCREEN), body: { ...view(BODY), width: 700, height: 300 } };
const twice = (name, value, confidence) => ({ [name]: choice(value, confidence), [`${name}_b`]: choice(value, confidence) });

const BAD = { overlap: noul(0.9) };
const FOUND = { ...BAD, ...twice('cause_overlap', 'parts_collide'), ...twice('place_overlap', 'part_2'), impact_overlap: score(3) };

async function go({ fx = {}, args = {} } = {}) {
  const f = fakeDeps({ lint: lintOf([], { tree: TREE }), pictures, ...fx });
  const r = await runCascade({ screenId: 'screen', judge: 'luna', route: 'openrouter', deps: f.deps, ...args });
  return { r, ...f };
}
const row = (r, id) => [...r.breakers, ...r.pairs, ...r.findingQuestions].find((x) => x.id === id);
const j5 = (calls) => calls.filter((c) => c.stage === 'J-5');
const fail = () => new DecisionError('server', { status: 500 });
const given = (r) => [...r.breakers, ...r.pairs, ...r.findingQuestions].map((x) => [x.id, x.outcome]);

describe('SRS-24 AC-1 the follow-up of a run with a problem', () => {
  it('SRS-24 AC-1 AC-9 FR-1.1: one request after the stages, then one zoom into the part it found', async () => {
    const { r, calls, markCalls, pictureCalls } = await go({ fx: { answers: { ...FOUND, ...twice('place_overlap', 'part_2') } } });
    expect(r.status).toBe('done');
    expect(calls.map((c) => c.stage)).toEqual(['J-1', 'J-5', 'J-5']);
    const [screen, zoom] = j5(calls);
    expect(screen.names).toEqual(['cause_overlap', 'cause_overlap_b', 'place_overlap', 'place_overlap_b']);
    expect(zoom.names).toEqual(['place_overlap', 'place_overlap_b']); // the cause is known
    expect(markCalls.map((m) => m.marks.map((x) => x.id))).toEqual([['head', 'body', 'foot'], ['left', 'right']]);
    expect(pictureCalls).toEqual([{ kind: 'screen', shapeId: 'screen' }, { kind: 'unit', shapeId: 'body' }]);
    expect(screen.picture.base64).toBe('AAAAscreen#m3');
    expect(calls[0].picture.base64).toBe('AAAAscreen'); // FR-3.3: the main questions never see the marks
    expect(screen.context).toContain('Numbered tags');
    for (const c of calls) expect(`${JSON.stringify(c.questions)} ${c.context}`).not.toContain('name of'); // FR-3.9
    expect(screen.context).not.toContain('one part of a larger design');
    expect(zoom.context).toContain('one part of a larger design');
    expect(row(r, 'overlap').detail).toEqual({ cause: 'parts_collide', place: { id: 'right', name: 'name of right', path: ['name of body', 'name of right'] }, whole: false, impact: 'high', sharper: true });
    expect(r.followUp).toMatchObject({ asked: ['overlap'], marks: 3, zoom: { kind: 'zoom', partId: 'body', ok: true } });
    expect(r.followSent).toBe(2);
    expect(r.requests).toBe(3);
  });

  it('SRS-24 AC-20: a zoom that finds a part makes the place more exact', async () => {
    const answers = { ...FOUND, place_overlap: (c) => choice(c.context.includes('larger design') ? 'part_1' : 'part_2'), place_overlap_b: (c) => choice(c.context.includes('larger design') ? 'part_1' : 'part_2') };
    const { r } = await go({ fx: { answers } });
    expect(row(r, 'overlap').detail).toMatchObject({ cause: 'parts_collide', place: { id: 'left', path: ['name of body', 'name of left'] }, sharper: true });
  });

  it('SRS-24 AC-1: no problem, no follow-up; and followUp: false makes none', async () => {
    const clean = await go();
    expect(clean.calls.map((c) => c.stage)).toEqual(['J-1', 'J-2']);
    expect(clean.r).toMatchObject({ followUp: null, followSent: 0, requests: 2 });
    const off = await go({ fx: { answers: FOUND }, args: { ask: { followUp: false } } });
    expect(off.calls.map((c) => c.stage)).toEqual(['J-1']);
  });

  it('SRS-24 AC-1 FR-1.4: at most 3 problems, breakers first', async () => {
    const all = { overlap: noul(0.9), unreadable: noul(0.9), clash: noul(0.9), broken: noul(0.9) };
    const { r, calls } = await go({ fx: { answers: all } });
    const [screen] = j5(calls);
    expect(r.followUp.asked).toEqual(['overlap', 'unreadable', 'clash']);
    expect(screen.names.length).toBeLessThanOrEqual(12);
    expect(screen.names.filter((n) => n.includes('broken'))).toEqual([]);
    expect(row(r, 'broken').outcome).toBe('breaker'); // still given
  });
});

describe('SRS-24 AC-3, NFR-1 a follow-up that fails changes nothing else', () => {
  const without = async (answers) => (await go({ fx: { answers }, args: { ask: { followUp: false } } })).r;
  const same = (r, plain) => {
    expect(r.status).toBe(plain.status);
    expect(given(r)).toEqual(given(plain));
    expect(r.findings).toEqual(plain.findings);
    expect(r.failure).toEqual(plain.failure);
    expect(r.profile).toEqual(plain.profile);
  };

  it.each([
    ['the screen request fails', { failOn: (c) => (c.stage === 'J-5' ? fail() : null) }, 'failed'],
    ['its answer is malformed', { answers: { ...BAD, cause_overlap: { type: 'noul', p: 1 }, place_overlap: 'x' } }, null],
    ['the marks cannot be drawn', {}, null],
  ])('SRS-24 AC-3 FR-1.6: %s', async (name, fx, why) => {
    const f = fakeDeps({ lint: lintOf([], { tree: TREE }), pictures, answers: FOUND, ...fx });
    if (name === 'the marks cannot be drawn') f.deps.mark = () => Promise.reject(new Error('canvas'));
    const r = await runCascade({ screenId: 'screen', judge: 'luna', route: 'openrouter', deps: f.deps });
    same(r, await without(fx.answers ?? FOUND));
    if (why) expect(r.followUp.steps).toEqual([{ kind: 'screen', ok: false, why }]);
    if (name === 'the marks cannot be drawn') {
      expect(j5(f.calls)[0].names).toEqual(['cause_overlap', 'cause_overlap_b']);
      expect(row(r, 'overlap').detail).toMatchObject({ cause: 'parts_collide', place: null });
    }
  });

  it('SRS-24 AC-3: a zoom whose picture is refused, or has no visible parts, keeps the screen result', async () => {
    for (const body of [{ ok: false, reason: 'size' }, { ...pictures.body, view: { crop: BODY, scale: 1, box: { ...BODY, x: 9 } } }]) {
      const { r, calls } = await go({ fx: { answers: FOUND, pictures: { ...pictures, body } } });
      expect(j5(calls)).toHaveLength(1);
      expect(r.followUp.zoom).toMatchObject({ ok: false, why: body.reason ?? 'moved' });
      expect(row(r, 'overlap').detail.place.id).toBe('body');
      same(r, await without(FOUND));
    }
  });

  it('SRS-24 AC-2 FR-1.5: with less than 5 s left no follow-up starts, and the run stays done', async () => {
    let t = 0;
    const f = fakeDeps({ lint: lintOf([], { tree: TREE }), pictures, answers: FOUND });
    const decide = f.deps.decide;
    f.deps.decide = (a) => { t += 26000; return decide(a); };
    f.deps.now = () => t;
    const r = await runCascade({ screenId: 'screen', judge: 'luna', route: 'openrouter', deps: f.deps });
    expect(r.status).toBe('done');
    expect(j5(f.calls)).toHaveLength(0);
    expect(r.followUp.steps).toEqual([{ kind: 'screen', ok: false, why: 'no-time' }]);
    expect(given(r).length).toBeGreaterThan(0);
  });

  it('SRS-24 AC-4 FR-1.7: a file change stops the follow-up and keeps the run; Stop and the switch end it', async () => {
    const f = fakeDeps({ lint: lintOf([], { tree: TREE }), pictures, answers: FOUND });
    f.deps.followWanted = () => false;
    const r = await runCascade({ screenId: 'screen', judge: 'luna', route: 'openrouter', deps: f.deps });
    expect(r.status).toBe('done');
    expect(j5(f.calls)).toHaveLength(0);
    expect(r.followUp.steps).toEqual([{ kind: 'screen', ok: false, why: 'file' }]);
    for (const [how, status] of [['stop', 'aborted'], ['off', 'off']]) {
      const ctl = new AbortController();
      let on = true;
      const g = fakeDeps({ lint: lintOf([], { tree: TREE }), pictures, answers: FOUND, enabled: () => on, manual: true });
      const run = runCascade({ screenId: 'screen', judge: 'luna', route: 'openrouter', deps: g.deps, signal: ctl.signal });
      for (let i = 0; i < 2; i += 1) {
        await vi.waitFor(() => expect(g.calls).toHaveLength(i + 1));
        if (i === 1) { if (how === 'stop') ctl.abort(); else on = false; }
        g.release(i);
      }
      const out = await run;
      expect(out.status, how).toBe(status);
      expect(out.breakers, how).toEqual([]);
      expect(g.calls, how).toHaveLength(2);
    }
  });

  it('SRS-24 AC-21 FR-5.1: a repeated run takes every J-5 request from the cache', async () => {
    const cache = createJudgeCache();
    const a = await go({ fx: { answers: FOUND, cache } });
    const b = await go({ fx: { answers: FOUND, cache } });
    expect(b.calls).toHaveLength(0);
    expect(b.r).toMatchObject({ requests: 0, cached: 3, followSent: 0 });
    expect(row(b.r, 'overlap').detail).toEqual(row(a.r, 'overlap').detail);
  });

  it('SRS-24 AC-3 NFR-1: 400 seeded runs: with any follow-up answer the SRS-16 result equals the one without', async () => {
    const rand = rng(8);
    const one = (list) => list[Math.floor(rand() * list.length)];
    const seen = { zoom: 0, detail: 0, failed: 0 };
    for (let k = 0; k < 400; k += 1) {
      const answers = {};
      for (const id of ['overlap', 'clash']) if (rand() < 0.4) answers[id] = noul(one([0.9, 0.5]));
      if (rand() < 0.5) answers.stray = noul(0.9);
      if (rand() < 0.3) answers.calm = { type: 'noul', p: 0.05 };
      for (const id of ['overlap', 'clash', 'stray', 'calm']) {
        const v = one(['part_1', 'part_2', 'part_3', 'whole', 'other', 'nonsense']);
        const conf = one([0.9, 0.5]);
        Object.assign(answers, twice(`place_${id}`, v, conf));
        Object.assign(answers, twice(`cause_${id}`, one(['parts_collide', 'two_strong', 'other']), conf));
      }
      const failAt = rand() < 0.3 ? (rand() < 0.5 ? 1 : 2) : 0;
      let n = 0;
      const lint = lintOf([finding('B-10', 'u1')], { tree: TREE });
      const a = await go({ fx: { lint, answers, failOn: (c) => (c.stage === 'J-5' && (n += 1) === failAt ? fail() : null) } });
      const b = await go({ fx: { lint, answers }, args: { ask: { followUp: false } } });
      const strip = (r) => [r.status, r.stages.filter((s) => s !== 'J-5'), given(r), r.findings.map((f) => [f.key, f.outcome]), r.profile];
      expect(strip(a.r), `seed ${k}`).toEqual(strip(b.r));
      expect(a.calls.filter((c) => c.stage !== 'J-5').map((c) => c.names), `seed ${k}`).toEqual(b.calls.map((c) => c.names));
      expect(j5(a.calls).length, `seed ${k}`).toBeLessThanOrEqual(2);
      for (const c of j5(a.calls)) expect(c.names.length).toBeLessThanOrEqual(12);
      if (a.r.followUp?.zoom) seen.zoom += 1;
      if (failAt && j5(a.calls).length) seen.failed += 1;
      if (given(a.r).length && [...a.r.breakers, ...a.r.findingQuestions].some((x) => x.detail?.place)) seen.detail += 1;
    }
    expect(seen.zoom).toBeGreaterThan(10);
    expect(seen.detail).toBeGreaterThan(10);
    expect(seen.failed).toBeGreaterThan(10);
  });

  it('SRS-24 AC-2 FR-1.5: a follow-up that hangs gives up before the run limit and leaves the run done', async () => {
    vi.useFakeTimers();
    try {
      const f = fakeDeps({ lint: lintOf([], { tree: TREE }), pictures, answers: FOUND });
      const decide = f.deps.decide;
      f.deps.decide = (a) => (Object.keys(a.questions).some((n) => n.startsWith('place_')) ? new Promise(() => {}) : decide(a));
      f.deps.now = () => Date.now();
      const run = runCascade({ screenId: 'screen', judge: 'luna', route: 'openrouter', deps: f.deps });
      await vi.advanceTimersByTimeAsync(40000);
      const r = await run;
      expect(r.status).toBe('done');
      expect(r.failure).toBeNull();
      expect(row(r, 'overlap').outcome).toBe('breaker');
      expect(r.followUp.steps[0].ok).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('SRS-24 AC-7 FR-3.5 marks that are never drawn', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('SRS-24 AC-7: after 1.5 s without marks the cause is asked on the clean picture', async () => {
    vi.useFakeTimers();
    const { deps, calls } = fakeDeps({ lint: lintOf([], { tree: TREE }), pictures, answers: FOUND });
    deps.mark = () => new Promise(() => {});
    const pending = runCascade({ screenId: 'screen', judge: 'luna', route: 'openrouter', deps });
    await vi.advanceTimersByTimeAsync(2000);
    const r = await pending;
    expect(r.status).toBe('done');
    expect(j5(calls).map((c) => c.names)).toEqual([['cause_overlap', 'cause_overlap_b']]);
    expect(j5(calls)[0].picture.base64).toBe('AAAAscreen');
  });
});

describe('SRS-24 AC-21 the size of the requests', () => {
  it('SRS-24 AC-21 NFR-2: at most 10 requests, J-5 at most 2 of them, 12 questions each', async () => {
    const answers = { ...FOUND, unreadable: noul(0.9), clash: noul(0.9), ...twice('place_unreadable', 'part_2'), ...twice('place_clash', 'part_2') };
    const { r, calls } = await go({ fx: { answers } });
    expect(j5(calls).map((c) => c.names.length)).toEqual([12, 10]); // 3 places again, and the 2 causes still unclear
    expect(r.requests).toBeLessThanOrEqual(10);
  });
});

