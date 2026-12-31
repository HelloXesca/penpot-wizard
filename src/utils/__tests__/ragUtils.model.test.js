/**
 * @covers SRS-34 FR-7.1 FR-7.2 FR-7.4
 * The steps of specs/quint/srs34_search_model.qnt on the real loader (src/utils/ragUtils.js) and the real
 * rule of the background load (src/utils/ragWarmUp.js). The network and the model library are answered by
 * the test, when the walk says so. A copy of the model's state runs beside the code and the two are
 * compared after every step. Seeded random walks: evidence, not proof.
 */
import { describe, it, expect, vi, afterAll } from 'vitest';
import { gzipSync } from 'node:zlib';
import { pluginEmbeddings } from '@orama/plugin-embeddings';
import { initializeOramaDb, warmUpSearchModel, __resetRagForTests } from '../ragUtils';
import { shouldWarmUp } from '../ragWarmUp';

vi.mock('@tensorflow/tfjs-backend-webgl', () => ({}));
vi.mock('@orama/plugin-embeddings', () => ({ pluginEmbeddings: vi.fn() }));
vi.mock('@orama/plugin-data-persistence', () => ({ restore: vi.fn(async () => ({ beforeSearch: [], beforeInsert: [] })) }));
// shouldWarmUp reads no store
vi.mock('@/stores/streamingMessageStore', () => ({}));
vi.mock('@/stores/agentsStore', () => ({}));
vi.mock('@/stores/activeConversationStore', () => ({}));

const SEED = 34;
const WALKS = 200;
const STEPS = 25;
const zip = gzipSync('{}');

function random(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((ok, no) => { resolve = ok; reject = no; });
  return { promise, resolve, reject };
};
const tick = () => new Promise((r) => setTimeout(r, 0));
const load = () => ({ state: 'idle', starts: 0, fails: 0, oks: 0 });
const start = (l) => { l.state = 'loading'; l.starts += 1; };

const reached = { bothGuides: 0, retryWorked: 0, warmFirst: 0, waitedOnWarm: 0, warmFailed: 0, sharedGuide: 0 };

async function walk(next) {
  __resetRagForTests();
  const pick = (list) => list[Math.floor(next() * list.length)];
  const zips = { 0: null, 1: null };
  const fetches = [0, 0];
  vi.stubGlobal('fetch', vi.fn((url) => {
    const g = url === '/g0.zip' ? 0 : 1;
    fetches[g] += 1;
    zips[g] = deferred();
    return zips[g].promise;
  }));
  let library;
  pluginEmbeddings.mockReset().mockImplementation(() => { library = deferred(); return library.promise; });

  // the copy of the model's state
  const model = load();
  const guide = [load(), load()];
  const searches = [];
  let warm = false;
  let warmed = false;
  let canSearch = false;

  // what the code did
  const real = [];
  const dbs = [new Set(), new Set()];
  const warmResults = [];
  let warmCalls = 0;

  const actions = {
    search: {
      enabled: () => searches.length < 4,
      run: () => {
        const g = pick([0, 1]);
        if (guide[g].state === 'loading') reached.sharedGuide += 1;
        if (model.state === 'idle') start(model);
        if (guide[g].state === 'idle') start(guide[g]);
        const done = model.state === 'ready' && guide[g].state === 'ready';
        searches.push({ g, status: done ? 'ok' : 'waiting', onWarm: warm && model.state === 'loading', failedOwn: false });
        const record = { status: 'waiting' };
        real.push(record);
        initializeOramaDb(`g${g}.zip`).then(
          (db) => { record.status = 'ok'; record.db = db; dbs[g].add(db); },
          () => { record.status = 'err'; },
        );
      },
    },
    modelOk: {
      enabled: () => model.state === 'loading',
      run: () => {
        model.state = 'ready';
        model.oks += 1;
        for (const q of searches) if (q.status === 'waiting' && guide[q.g].state === 'ready') q.status = 'ok';
        if (warm) warmed = true;
        if (warm && !searches.length) reached.warmFirst += 1;
        warm = false;
        library.resolve({ beforeSearch: () => {}, beforeInsert: () => {} });
      },
    },
    modelFail: {
      enabled: () => model.state === 'loading',
      run: () => {
        model.state = 'idle';
        model.fails += 1;
        for (const q of searches) if (q.status === 'waiting') Object.assign(q, { status: 'err', failedOwn: true });
        if (warm && !searches.length) reached.warmFailed += 1;
        warm = false;
        library.reject(new Error('no model'));
      },
    },
    guideOk: {
      enabled: () => guide.some((l) => l.state === 'loading'),
      run: () => {
        const g = pick([0, 1].filter((i) => guide[i].state === 'loading'));
        guide[g].state = 'ready';
        guide[g].oks += 1;
        for (const q of searches) if (q.status === 'waiting' && q.g === g && model.state === 'ready') q.status = 'ok';
        zips[g].resolve(new Response(zip));
      },
    },
    guideFail: {
      enabled: () => guide.some((l) => l.state === 'loading'),
      run: () => {
        const g = pick([0, 1].filter((i) => guide[i].state === 'loading'));
        guide[g].state = 'idle';
        guide[g].fails += 1;
        for (const q of searches) if (q.status === 'waiting' && q.g === g) Object.assign(q, { status: 'err', failedOwn: true });
        zips[g].resolve(new Response('', { status: 500 }));
      },
    },
    answer: {
      enabled: () => true,
      run: () => { canSearch = next() < 0.5; },
    },
    // the end of an answer: the real rule decides whether the model loads in the background
    warmStart: {
      enabled: () => !warm && !warmed,
      run: () => {
        const go = shouldWarmUp({
          wasStreaming: true,
          streaming: false,
          toolIds: canSearch ? ['design-styles-rag'] : [],
          messages: [{ role: 'user' }],
        });
        expect(go).toBe(canSearch); // inv_warm_gate
        if (!go) return;
        if (model.state === 'idle') start(model);
        if (model.state === 'ready') warmed = true;
        else warm = true;
        const index = warmCalls;
        warmCalls += 1;
        warmUpSearchModel().then((ok) => { warmResults[index] = ok; });
      },
    },
  };

  const trace = [];
  for (let i = 0; i < STEPS; i += 1) {
    const name = pick(Object.keys(actions).filter((n) => actions[n].enabled()));
    trace.push(name);
    actions[name].run();
    await tick();
    await vi.waitFor(() => {
      expect(real.map((r) => r.status), trace.join(' ')).toEqual(searches.map((q) => q.status));
    }, { interval: 1 });
    const where = trace.join(' ');

    // inv_one_load: one request per start, never two loads of one thing in flight
    expect(pluginEmbeddings.mock.calls.length, where).toBe(model.starts);
    expect(fetches, where).toEqual(guide.map((l) => l.starts));
    for (const l of [model, ...guide]) expect(l.starts, where).toBeLessThanOrEqual(l.fails + 1);
    // inv_retry: a search fails only because a load it waited on failed
    for (const q of searches) if (q.status === 'err') expect(q.failedOwn, where).toBe(true);
    // inv_one_model: one model, one hook on each guide
    expect(model.oks, where).toBeLessThanOrEqual(1);
    for (const set of dbs) {
      expect(set.size, where).toBeLessThanOrEqual(1);
      for (const db of set) expect(db.beforeSearch, where).toHaveLength(1);
    }
    // inv_silent: the background load only ever answers true or false
    expect(warmResults.filter((ok) => ok !== undefined).length, where).toBe(warm ? warmCalls - 1 : warmCalls);
  }

  if ([0, 1].every((g) => searches.some((q) => q.status === 'ok' && q.g === g))) reached.bothGuides += 1;
  if (model.fails && searches.some((q) => q.status === 'ok')) reached.retryWorked += 1;
  if (searches.some((q) => q.status === 'ok' && q.onWarm)) reached.waitedOnWarm += 1;
}

describe('SRS-34 FR-7.1, FR-7.2, FR-7.4: the model of the loads on the real loader', () => {
  const logs = ['log', 'warn', 'error'].map((name) => vi.spyOn(console, name));
  afterAll(() => {
    vi.unstubAllGlobals();
    logs.forEach((log) => log.mockRestore());
  });

  it(`SRS-34 AC-12: ${WALKS} seeded walks of ${STEPS} steps keep the five rules`, async () => {
    const next = random(SEED);
    for (let i = 0; i < WALKS; i += 1) await walk(next);
    for (const log of logs) expect(log).not.toHaveBeenCalled();
    for (const [state, times] of Object.entries(reached)) expect(times, state).toBeGreaterThan(0);
  }, 60000);
});
