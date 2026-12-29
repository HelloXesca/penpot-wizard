// @covers SRS-24 AC-2, AC-3, AC-4, AC-8, AC-20, AC-21
// SRS-24 FR-1.5 to FR-1.7, FR-3.3, FR-3.5, FR-3.6, FR-5.1, FR-9.4: the zoom and the limits of J-5 in the cascade.
// Every request goes to a fake decide; no network (fetch is stubbed to throw) and no canvas.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { runCascade, createJudgeCache, ZOOM_PICTURE_MS, ZOOM_TREE_MS } from '../judgeCascade';
import { fakeDeps, lintOf, noNetwork, choice, score, node, screenTree } from './judgeCascadeFixtures';

let fetchStub;
beforeEach(() => { fetchStub = noNetwork(vi); });
afterEach(() => {
  expect(fetchStub).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const noul = (p) => ({ type: 'noul', p });
const fill = [{ kind: 'solid', hex: '#000000', opacity: 1 }];
const solid = (id, x, y, w, h, over = {}) => node(id, x, y, w, h, { fills: fill, ...over });
const inner = () => [solid('left', 20, 320, 200, 80), solid('right', 400, 320, 200, 80)];
const treeOf = (kids = inner()) => screenTree('screen', [
  solid('head', 0, 100, 700, 200), solid('body', 0, 300, 700, 300, { children: kids }), solid('foot', 0, 700, 700, 200),
]);
const view = (box) => ({ view: { crop: box, scale: 1, box } });
const SCREEN = { x: 0, y: 0, width: 1440, height: 900 };
const BODY = { x: 0, y: 300, width: 700, height: 300 };
const pictures = { screen: view(SCREEN), body: { ...view(BODY), width: 700, height: 300 } };
const twice = (name, value) => ({ [name]: choice(value), [`${name}_b`]: choice(value) });
const FOUND = { overlap: noul(0.9), ...twice('cause_overlap', 'parts_collide'), ...twice('place_overlap', 'part_2'), impact_overlap: score(3) };
const args = { screenId: 'screen', judge: 'luna', route: 'openrouter' };

const setup = (fx = {}) => fakeDeps({ lint: lintOf([], { tree: treeOf() }), pictures, answers: FOUND, ...fx });
const run = (f, extra = {}) => runCascade({ ...args, deps: f.deps, ...extra });
const overlap = (r) => r.breakers.find((b) => b.id === 'overlap');
const j5 = (calls) => calls.filter((c) => c.stage === 'J-5');
/** Do `before` when the zoom's picture is asked for. */
const atZoomPicture = (f, before) => {
  const picture = f.deps.picture;
  f.deps.picture = (a) => { if (a.kind === 'unit') { const r = before(); if (r) return r; } return picture(a); };
};
/** The lint reads after the first one give `next`. */
const thenRead = (f, next) => {
  const lint = f.deps.lint;
  let n = 0;
  f.deps.lint = (id) => (n++ ? next() : lint(id));
};

describe('SRS-24 AC-8 FR-3.3 the design changes during the run', () => {
  const keptOuter = (r, f) => {
    expect(r.status).toBe('done');
    expect(r.followUp.zoom).toMatchObject({ ok: false, why: 'moved' });
    expect(j5(f.calls)).toHaveLength(1);
    expect(overlap(r).detail.place.id).toBe('body');
  };
  const swapped = [solid('right', 20, 320, 200, 80), solid('left', 400, 320, 200, 80)];

  it.each([
    ['two layers swapped', swapped],
    ['two layers swapped in place and order', [solid('left', 400, 320, 200, 80), solid('right', 20, 320, 200, 80)].reverse()],
    ['a layer moved', [solid('left', 20, 320, 200, 80), solid('right', 400, 420, 200, 80)]],
    ['a layer replaced by one that looks the same', [solid('left', 20, 320, 200, 80), solid('other', 400, 320, 200, 80)]],
  ])('SRS-24 AC-8: %s before the zoom: no zoom, the outer place is kept', async (_, kids) => {
    const f = setup();
    thenRead(f, () => Promise.resolve(lintOf([], { tree: treeOf(kids) })));
    keptOuter(await run(f), f);
  });

  it.each([
    ['fails', () => Promise.reject(new Error('gone'))],
    ['is cut', () => Promise.resolve(lintOf([], { tree: treeOf(), truncated: true }))],
  ])('SRS-24 AC-3: no zoom when the second read %s', async (_, next) => {
    const f = setup();
    thenRead(f, next);
    keptOuter(await run(f), f);
  });

  it('SRS-24 AC-3: a second read that never settles is given up after its time', async () => {
    vi.useFakeTimers();
    const f = setup();
    thenRead(f, () => new Promise(() => {}));
    const pending = run(f);
    await vi.advanceTimersByTimeAsync(ZOOM_TREE_MS + 100);
    keptOuter(await pending, f);
  });

  it('SRS-24 AC-8: unchanged layers are zoomed into; the read is no model request', async () => {
    const f = setup();
    const r = await run(f);
    expect(r.followUp.zoom).toMatchObject({ ok: true });
    expect(f.lintCalls).toEqual(['screen', 'screen']);
    expect(r.requests).toBe(3);
    expect(overlap(r).detail.place.id).toBe('right');
  });
});

describe('SRS-24 AC-2, AC-3, AC-20 the time of the zoom and of J-5', () => {
  it('SRS-24 AC-3 FR-1.5: a zoom picture that never settles is given up, and the run is done', async () => {
    vi.useFakeTimers();
    const f = setup();
    atZoomPicture(f, () => new Promise(() => {}));
    const pending = run(f);
    await vi.advanceTimersByTimeAsync(ZOOM_PICTURE_MS + 100);
    const r = await pending;
    expect(r.status).toBe('done');
    expect(r.followUp.zoom).toMatchObject({ ok: false, why: 'late' });
  });

  it('SRS-24 AC-20: a zoom picture over the size limit is not asked about', async () => {
    const f = setup({ pictures: { ...pictures, body: { ...pictures.body, width: 4000 } } });
    const r = await run(f);
    expect(j5(f.calls)).toHaveLength(1);
    expect(r.followUp.zoom).toMatchObject({ ok: false, why: 'size' });
  });

  it('SRS-24 AC-2: a run limit during J-5 leaves the run done', async () => {
    vi.useFakeTimers();
    const f = setup(); // the clock stands still, so only the run's own timer ends it
    const lint = f.deps.lint;
    f.deps.lint = (id) => new Promise((ok) => { setTimeout(() => ok(lint(id)), 23000); });
    const decide = f.deps.decide;
    f.deps.decide = (a) => (Object.keys(a.questions)[0].startsWith('cause_') ? new Promise(() => {}) : decide(a));
    const pending = run(f);
    await vi.advanceTimersByTimeAsync(31000);
    const r = await pending;
    expect(r.status).toBe('done');
    expect(r.failure).toBeNull();
    expect(overlap(r).outcome).toBe('breaker');
  });

  it('SRS-24 AC-2 FR-1.5: the request of J-5 ends 1 s before the run limit', async () => {
    vi.useFakeTimers();
    const f = setup();
    f.deps.now = () => Date.now();
    const lint = f.deps.lint;
    f.deps.lint = (id) => new Promise((ok) => { setTimeout(() => ok(lint(id)), 23000); });
    const decide = f.deps.decide;
    f.deps.decide = (a) => (Object.keys(a.questions)[0].startsWith('cause_') ? new Promise(() => {}) : decide(a));
    let r = null;
    const pending = run(f).then((out) => { r = out; });
    await vi.advanceTimersByTimeAsync(28900);
    expect(r).toBeNull();
    await vi.advanceTimersByTimeAsync(200);
    await pending;
    expect(r.status).toBe('done');
    expect(r.followUp.steps[0]).toMatchObject({ ok: false, why: 'failed' });
  });

  it('SRS-24 FR-1.7: the switch turned off and then the run limit in J-5 is off, not done', async () => {
    vi.useFakeTimers();
    let on = true;
    const f = setup({ enabled: () => on });
    const lint = f.deps.lint;
    f.deps.lint = (id) => new Promise((ok) => { setTimeout(() => ok(lint(id)), 23000); }); // so the run limit comes first
    const decide = f.deps.decide;
    f.deps.decide = (a) => {
      if (!Object.keys(a.questions)[0].startsWith('cause_')) return decide(a);
      on = false;
      return new Promise(() => {});
    };
    const pending = run(f); // the clock stands still: the request has its 10 s, the run only 7 s more
    await vi.advanceTimersByTimeAsync(31000);
    const r = await pending;
    expect(r.status).toBe('off');
    expect(r.breakers).toEqual([]);
  });
});

describe('SRS-24 AC-4 FR-1.7 between the screen request and the zoom', () => {
  it.each(['before the zoom picture', 'during the zoom picture'])('SRS-24 AC-4: Stop, the switch and a file change %s: no zoom request', async (when) => {
    for (const [how, status] of [['stop', 'aborted'], ['off', 'off'], ['file', 'done']]) {
      const ctl = new AbortController();
      let on = true;
      let wanted = true;
      const act = () => { if (how === 'stop') ctl.abort(); else if (how === 'off') on = false; else wanted = false; };
      const f = setup({ enabled: () => on });
      f.deps.followWanted = () => wanted;
      if (when === 'during the zoom picture') atZoomPicture(f, act);
      else {
        const decide = f.deps.decide;
        f.deps.decide = (a) => { if (Object.keys(a.questions)[0].startsWith('cause_')) act(); return decide(a); };
      }
      const r = await run(f, { signal: ctl.signal });
      expect(r.status, how).toBe(status);
      expect(j5(f.calls), how).toHaveLength(1);
      if (when !== 'during the zoom picture') expect(f.pictureCalls, how).toHaveLength(1);
    }
  });

  it('SRS-24 AC-4: Stop, the switch and a file change while the marks are drawn: no J-5 request', async () => {
    for (const [how, status] of [['stop', 'aborted'], ['off', 'off'], ['file', 'done']]) {
      const ctl = new AbortController();
      let on = true;
      let wanted = true;
      const f = setup({ enabled: () => on });
      f.deps.followWanted = () => wanted;
      const mark = f.deps.mark;
      f.deps.mark = (p, m) => { if (how === 'stop') ctl.abort(); else if (how === 'off') on = false; else wanted = false; return mark(p, m); };
      const r = await run(f, { signal: ctl.signal });
      expect(r.status, how).toBe(status);
      expect(j5(f.calls), how).toHaveLength(0);
    }
  });
});

describe('SRS-24 FR-3.5, FR-9.4, FR-3.6, FR-5.1 what J-5 and its requests depend on', () => {
  it('SRS-24 AC-14 FR-6.1: an unsure judgement gets no cause, place or impact', async () => {
    const r = await run(setup({ answers: { ...FOUND, overlap: noul(0.5) } }));
    expect(overlap(r)?.outcome ?? r.pairs.find((p) => p.id === 'overlap')?.outcome).not.toBe('breaker');
    expect(overlap(r)).not.toHaveProperty('detail');
  });

  it('SRS-24 FR-3.5: a truncated tree gives no marks, so no place and no zoom', async () => {
    const f = setup({ lint: lintOf([], { tree: treeOf(), truncated: true }) });
    const r = await run(f);
    expect(f.markCalls).toEqual([]);
    expect(j5(f.calls).map((c) => c.names)).toEqual([['cause_overlap', 'cause_overlap_b']]);
    expect(overlap(r).detail.place).toBeNull();
  });

  it('SRS-24 FR-9.4: an almost empty picture is not followed up', async () => {
    const f = setup({ lint: lintOf([], { tree: screenTree('screen', []) }), answers: { ...FOUND, blank: noul(0.95) } });
    const r = await run(f);
    expect(r.notJudged).toBeTruthy();
    expect(j5(f.calls)).toEqual([]);
  });

  it('SRS-24 AC-20 FR-3.6: the part with the higher impact is zoomed into, before the one with more problems', async () => {
    const two = () => screenTree('screen', [
      solid('head', 0, 100, 700, 250, { children: [solid('a', 20, 120, 200, 80), solid('b', 400, 120, 200, 80)] }),
      solid('body', 0, 350, 700, 250, { children: [solid('left', 20, 370, 200, 80), solid('right', 400, 370, 200, 80)] }),
      solid('foot', 0, 600, 700, 250), // no part is as large as the others together
    ]);
    const answers = {
      overlap: noul(0.9), unreadable: noul(0.9), clash: noul(0.9),
      ...twice('place_overlap', 'part_1'), ...twice('place_unreadable', 'part_1'), ...twice('place_clash', 'part_2'),
      impact_overlap: score(1), impact_unreadable: score(1), impact_clash: score(3),
    };
    const f = fakeDeps({
      lint: lintOf([], { tree: two() }), answers,
      pictures: { screen: view(SCREEN), body: { ...view({ x: 0, y: 350, width: 700, height: 250 }), width: 700, height: 250 } },
    });
    const r = await run(f);
    expect(r.followUp.zoom).toMatchObject({ partId: 'body' });
  });

  it('SRS-24 AC-21 FR-5.1: the follow-up version is in the cache key of a J-1 that asks impacts', async () => {
    const keys = [];
    const cache = createJudgeCache();
    const spy = { get: (k) => { keys.push(k); return cache.get(k); }, set: (k, v) => cache.set(k, v) };
    const { FOLLOW_UP_SET, QUESTION_SET } = await import('@/assets/judgeQuestions');
    await run(setup({ cache: spy, answers: {} }));
    const first = String(keys[0]);
    expect(first).toContain(`${QUESTION_SET.version}+${FOLLOW_UP_SET.version}`);
  });
});
