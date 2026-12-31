// SRS-34 phase 4: how the knowledge base loads (FR-7.1, FR-7.2, FR-7.4, FR-7.5).
import { describe, it, expect, beforeEach, afterEach, beforeAll, vi } from 'vitest';
import { gzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { create, insert } from '@orama/orama';
import { persist } from '@orama/plugin-data-persistence';
import { ungzip } from 'pako';
import { pluginEmbeddings } from '@orama/plugin-embeddings';
import { initializeOramaDb, warmUpSearchModel, searchModelStats, __resetRagForTests, LOAD_LIMIT_MS } from '../ragUtils';

vi.mock('@tensorflow/tfjs-backend-webgl', () => ({}));
vi.mock('@orama/plugin-embeddings', () => ({ pluginEmbeddings: vi.fn() }));
vi.mock('pako', async (original) => {
  const real = await original();
  return { ...real, ungzip: vi.fn(real.ungzip) };
});

const model = () => ({ beforeSearch: async () => {}, beforeInsert: () => {} });
let zip;
let fetched;

beforeAll(async () => {
  const db = await create({ schema: { id: 'string', text: 'string', embedding: 'vector[4]' } });
  await insert(db, { id: 'one', text: 'flex layout', embedding: [1, 0, 0, 0] });
  zip = gzipSync(Buffer.from(JSON.stringify(await persist(db)), 'utf8'));
});

beforeEach(() => {
  __resetRagForTests();
  pluginEmbeddings.mockReset().mockImplementation(async () => model());
  ungzip.mockClear();
  fetched = vi.fn(async () => new Response(zip));
  vi.stubGlobal('fetch', fetched);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('SRS-34 AC-12: each guide and the model load once', () => {
  it('SRS-34 AC-12: two calls at once share one load of a guide (FR-7.1)', async () => {
    const [a, b] = await Promise.all([initializeOramaDb('a.zip'), initializeOramaDb('a.zip')]);
    expect(a).toBe(b);
    expect(a.data.docs.count).toBe(1);
    expect(fetched).toHaveBeenCalledTimes(1);
    expect(pluginEmbeddings).toHaveBeenCalledTimes(1);
  });

  it('SRS-34 AC-12: a failed load of a guide is tried again (FR-7.1)', async () => {
    fetched.mockImplementationOnce(async () => new Response('', { status: 500 }));
    const both = await Promise.allSettled([initializeOramaDb('a.zip'), initializeOramaDb('a.zip')]);
    expect(both.map((r) => r.status)).toEqual(['rejected', 'rejected']);
    expect(fetched).toHaveBeenCalledTimes(1);
    await expect(initializeOramaDb('a.zip')).resolves.toBeTruthy();
    expect(fetched).toHaveBeenCalledTimes(2);
  });

  it('SRS-34 AC-12: one model for both guides, one hook on each (FR-7.2)', async () => {
    const [a, b] = await Promise.all([initializeOramaDb('a.zip'), initializeOramaDb('b.zip')]);
    await initializeOramaDb('a.zip');
    await Promise.all([initializeOramaDb('b.zip'), initializeOramaDb('a.zip')]);
    expect(a).not.toBe(b);
    expect(pluginEmbeddings).toHaveBeenCalledTimes(1);
    for (const db of [a, b]) {
      expect(db.beforeSearch).toHaveLength(1);
      expect(db.beforeInsert).toHaveLength(1);
    }
  });

  it('SRS-34 AC-12: a failed model load keeps the guide and is tried again (FR-7.1)', async () => {
    pluginEmbeddings.mockImplementationOnce(async () => { throw new Error('offline'); });
    await expect(initializeOramaDb('a.zip')).rejects.toThrow('offline');
    const db = await initializeOramaDb('a.zip');
    expect(db.beforeSearch).toHaveLength(1);
    expect(fetched).toHaveBeenCalledTimes(1);
    expect(pluginEmbeddings).toHaveBeenCalledTimes(2);
    expect(searchModelStats()).toMatchObject({ state: 'ready', loads: 2, failures: 1 });
  });

  it('SRS-34 AC-12: a background load that fails says false, and the next search loads again (FR-7.4)', async () => {
    pluginEmbeddings.mockImplementationOnce(async () => { throw new Error('offline'); });
    await expect(warmUpSearchModel()).resolves.toBe(false);
    await initializeOramaDb('a.zip');
    expect(pluginEmbeddings).toHaveBeenCalledTimes(2);
  });

  it('SRS-34 AC-12: a search shares the background load, or finds it done (FR-7.4)', async () => {
    let release;
    pluginEmbeddings.mockImplementationOnce(() => new Promise((r) => { release = r; }));
    const warm = warmUpSearchModel();
    const search = initializeOramaDb('a.zip');
    await vi.waitFor(() => expect(release).toBeTypeOf('function'));
    release(model());
    await expect(warm).resolves.toBe(true);
    await search;
    await initializeOramaDb('b.zip');
    expect(pluginEmbeddings).toHaveBeenCalledTimes(1);
  });

  it('SRS-34 AC-12: a guide with precomputed vectors never loads the model', async () => {
    const db = await initializeOramaDb('a.zip', 'openai');
    expect(db.beforeSearch).toHaveLength(0);
    expect(pluginEmbeddings).not.toHaveBeenCalled();
  });
});

describe('SRS-34 AC-12: a load that never ends does not block later searches (FR-7.1)', () => {
  const never = () => new Promise(() => {});
  const fakeTime = () => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

  it('SRS-34 AC-12: the model fails after the time limit and is loaded again', async () => {
    pluginEmbeddings.mockImplementationOnce(never);
    fakeTime();
    let ready;
    warmUpSearchModel().then((ok) => { ready = ok; });
    await vi.advanceTimersByTimeAsync(LOAD_LIMIT_MS - 1);
    expect(ready).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(ready).toBe(false);
    await expect(warmUpSearchModel()).resolves.toBe(true);
    expect(pluginEmbeddings).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('SRS-34 AC-12: a guide fails after the time limit and is loaded again', async () => {
    fetched.mockImplementationOnce(never);
    fakeTime();
    const first = expect(initializeOramaDb('a.zip', 'openai')).rejects.toThrow('too long');
    await vi.advanceTimersByTimeAsync(LOAD_LIMIT_MS);
    await first;
    vi.useRealTimers();
    await expect(initializeOramaDb('a.zip', 'openai')).resolves.toBeTruthy();
    expect(fetched).toHaveBeenCalledTimes(2);
  });
});

describe('SRS-34 AC-12: unpacking (FR-7.5)', () => {
  it("SRS-34 AC-12: uses the browser's reader, not pako", async () => {
    const db = await initializeOramaDb('a.zip');
    expect(db.data.docs.count).toBe(1);
    expect(ungzip).not.toHaveBeenCalled();
    expect(readFileSync('src/utils/ragUtils.js', 'utf8')).not.toMatch(/^import .*'pako'/m);
  });

  it('SRS-34 AC-12: falls back to pako without the reader', async () => {
    vi.stubGlobal('DecompressionStream', undefined);
    const db = await initializeOramaDb('a.zip');
    expect(db.data.docs.count).toBe(1);
    expect(ungzip).toHaveBeenCalledTimes(1);
  });

  it('SRS-34 AC-12: falls back to pako when the reader fails', async () => {
    vi.stubGlobal('DecompressionStream', class { constructor() { throw new TypeError('no gzip'); } });
    const db = await initializeOramaDb('a.zip');
    expect(db.data.docs.count).toBe(1);
    expect(ungzip).toHaveBeenCalledTimes(1);
  });
});
