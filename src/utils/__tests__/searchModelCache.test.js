// @vitest-environment node
// SRS-34 FR-7.3: the search model is kept between sessions, checked before use, and never in the way.
import { describe, it, expect, vi } from 'vitest';
import {
  withKeptModel, keep, isModelUrl, MODEL_CACHE, MANIFEST_KEY, MODEL_PREFIX, VOCAB_URL,
} from '../searchModelCache';

const file = (name) => `${MODEL_PREFIX}${name}?tfjs-format=file`;
const MODEL_JSON = file('model.json');
const SHARDS = [file('group1-shard1of2'), file('group1-shard2of2')];
const FILES = {
  [MODEL_JSON]: JSON.stringify({ modelTopology: {}, weightsManifest: [{ paths: ['group1-shard1of2', 'group1-shard2of2'] }] }),
  [SHARDS[0]]: 'first weights',
  [SHARDS[1]]: 'second weights',
  [VOCAB_URL]: '[["a",1]]',
};
const URLS = Object.keys(FILES);

/** The parts of the Cache API the module uses, on Maps. */
function fakeCaches({ quota = false } = {}) {
  const stores = new Map();
  const puts = [];
  return {
    stores,
    puts,
    open: async (name) => {
      if (!stores.has(name)) stores.set(name, new Map());
      const entries = stores.get(name);
      return {
        match: async (key) => entries.get(key)?.clone(),
        put: async (key, response) => {
          if (quota) throw new DOMException('full', 'QuotaExceededError');
          puts.push(key);
          entries.set(key, response);
        },
        delete: async (key) => entries.delete(key),
        keys: async () => [...entries.keys()],
      };
    },
    delete: async (name) => stores.delete(name),
  };
}

const freeLocks = { request: async (_name, _options, work) => work({}) };
const busyLocks = { request: async (_name, _options, work) => work(null) };

const network = (overrides = {}) => vi.fn(async (url) => {
  const body = url in overrides ? overrides[url] : FILES[url];
  return body === undefined || body === null
    ? new Response('not found', { status: 404 })
    : new Response(body, { headers: { 'content-type': 'application/json' } });
});

/** Like the model loader: asks through `host.fetch` for every file. */
const loader = (host, { extra = [], check } = {}) => vi.fn(async () => {
  const got = {};
  for (const url of [...URLS, ...extra]) {
    const response = await host.fetch(url, {});
    got[url] = await response.text();
    if (!response.ok && URLS.includes(url)) throw new Error('download failed');
  }
  check?.(got);
  return got;
});

async function session(caches, { fetch = network(), locks = freeLocks, extra, check, subtle = crypto.subtle } = {}) {
  const host = { fetch };
  const stats = {};
  const load = loader(host, { extra, check });
  const got = await withKeptModel(load, { caches, subtle, locks, host, onStats: (s) => Object.assign(stats, s) });
  if (stats.kept === null) await vi.waitFor(() => expect(stats.kept).not.toBeNull());
  return { got, stats, fetch, host, load };
}

const entries = (caches) => caches.stores.get(MODEL_CACHE) ?? new Map();
const expectGoodCopy = (caches) => expect([...entries(caches).keys()].sort()).toEqual([...URLS, MANIFEST_KEY].sort());

describe('SRS-34 AC-13: the model is kept between sessions (FR-7.3)', () => {
  it('SRS-34 AC-13: looks at the two model addresses only', () => {
    for (const url of URLS) expect(isModelUrl(url)).toBe(true);
    for (const url of ['https://api.openai.com/v1/responses', '/penpotRagToolContents.zip', `${VOCAB_URL}.bak`, 'https://tfhub.dev/other']) {
      expect(isModelUrl(url), url).toBe(false);
    }
  });

  it('SRS-34 AC-13: the first load downloads, then keeps every file with the manifest last', async () => {
    const caches = fakeCaches();
    const { got, stats, fetch, host } = await session(caches);
    expect(got).toEqual(FILES);
    expect(fetch).toHaveBeenCalledTimes(URLS.length); // nothing extra is sent
    expectGoodCopy(caches);
    expect(caches.puts.at(-1)).toBe(MANIFEST_KEY);
    expect(stats).toMatchObject({ source: 'network', files: URLS.length, kept: true });
    expect(host.fetch).toBe(fetch);
  });

  it('SRS-34 AC-13: the second load makes no request for the model', async () => {
    const caches = fakeCaches();
    await session(caches);
    const offline = vi.fn(async () => { throw new Error('offline'); });
    const { got, stats } = await session(caches, { fetch: offline });
    expect(offline).not.toHaveBeenCalled();
    expect(got).toEqual(FILES);
    expect(stats).toMatchObject({ source: 'kept', kept: true });
  });

  it('SRS-34 AC-13: another request during the load passes through as it is and is not kept', async () => {
    const caches = fakeCaches();
    const other = 'https://api.openai.com/v1/responses';
    const fetch = network({ [other]: 'private answer' });
    const host = { fetch };
    const init = { method: 'POST', body: 'private words' };
    await withKeptModel(async () => {
      await host.fetch(other, init);
      await loader(host)();
    }, { caches, subtle: crypto.subtle, locks: freeLocks, host });
    await vi.waitFor(() => expectGoodCopy(caches));
    expect(fetch.mock.calls[0][0]).toBe(other);
    expect(fetch.mock.calls[0][1]).toBe(init);
  });

  const faults = {
    'no manifest': (e) => e.delete(MANIFEST_KEY),
    'a shard missing': (e) => e.delete(SHARDS[1]),
    'another size': (e) => e.set(SHARDS[0], new Response('short')),
    'another hash': (e) => e.set(SHARDS[0], new Response('FIRST weights')),
    'no vocabulary': (e) => e.delete(VOCAB_URL),
  };
  for (const [name, damage] of Object.entries(faults)) {
    it(`SRS-34 AC-13: ${name}: deleted, downloaded and kept again`, async () => {
      const caches = fakeCaches();
      await session(caches);
      damage(entries(caches));
      const { got, fetch } = await session(caches);
      expect(got).toEqual(FILES);
      expect(fetch).toHaveBeenCalledTimes(URLS.length);
      expectGoodCopy(caches);
    });
  }

  for (const [name, json] of [['model.json that is not JSON', '<html>'], ['model.json without weights', '{"modelTopology":{}}']]) {
    it(`SRS-34 AC-13: a ${name} is not kept, and a kept one is not used`, async () => {
      const caches = fakeCaches();
      await session(caches, { fetch: network({ [MODEL_JSON]: json }) });
      expect(entries(caches).size).toBe(0);
      // a copy whose size and hash are right but whose shape is wrong
      await session(caches);
      const bytes = new TextEncoder().encode(json);
      const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (b) => b.toString(16).padStart(2, '0')).join('');
      const manifest = await entries(caches).get(MANIFEST_KEY).json();
      Object.assign(manifest.files.find((f) => f.url === MODEL_JSON), { size: bytes.length, sha256: hash });
      entries(caches).set(MODEL_JSON, new Response(json));
      entries(caches).set(MANIFEST_KEY, new Response(JSON.stringify(manifest)));
      const { got, fetch } = await session(caches);
      expect(got).toEqual(FILES);
      expect(fetch).toHaveBeenCalledTimes(URLS.length);
    });
  }

  it('SRS-34 AC-13: a checked copy that the loader refuses is deleted and downloaded once', async () => {
    const caches = fakeCaches();
    await session(caches);
    let refused = 0;
    const check = () => { if (!refused) { refused = 1; throw new Error('bad weights'); } };
    const { got, fetch, load } = await session(caches, { check });
    expect(got).toEqual(FILES);
    expect(load).toHaveBeenCalledTimes(2);
    expect(fetch).toHaveBeenCalledTimes(URLS.length);
    expectGoodCopy(caches);
  });

  it('SRS-34 AC-13: when the network fails too, the load fails and no copy stays', async () => {
    const caches = fakeCaches();
    await session(caches);
    const fetch = vi.fn(async () => { throw new Error('offline'); });
    const host = { fetch };
    const load = vi.fn(async () => {
      await (await host.fetch(URLS[0])).text();
      await host.fetch(URLS[1]);
      throw new Error('bad weights');
    });
    await expect(withKeptModel(load, { caches, subtle: crypto.subtle, locks: freeLocks, host })).rejects.toThrow('offline');
    expect(load).toHaveBeenCalledTimes(2);
    expect(entries(caches).size).toBe(0);
    expect(host.fetch).toBe(fetch);
  });

  it('SRS-34 AC-13: a 404 is returned as it is and nothing is kept', async () => {
    const caches = fakeCaches();
    const fetch = network({ [SHARDS[1]]: null });
    const host = { fetch };
    const load = loader(host);
    await expect(withKeptModel(load, { caches, subtle: crypto.subtle, locks: freeLocks, host })).rejects.toThrow('download failed');
    expect(load).toHaveBeenCalledTimes(1); // without a kept copy there is no second try
    expect(entries(caches).size).toBe(0);
    expect(host.fetch).toBe(fetch);
  });
});

describe('SRS-34 AC-12: keeping the model never stops the search (FR-7.3)', () => {
  it('SRS-34 AC-12: without room the load works and no copy stays', async () => {
    const caches = fakeCaches({ quota: true });
    const { got, stats } = await session(caches);
    expect(got).toEqual(FILES);
    expect(stats).toMatchObject({ kept: false, reason: 'not-kept' });
    expect(caches.stores.has(MODEL_CACHE)).toBe(false);
  });

  const refused = { open: async () => { throw new DOMException('no', 'SecurityError'); } };
  for (const [name, caches] of [['without the Cache API', undefined], ['when the cache cannot be opened', refused]]) {
    it(`SRS-34 AC-12: ${name}, fetch is left alone`, async () => {
      const fetch = network();
      let seen;
      const host = { fetch };
      const value = await withKeptModel(async () => { seen = host.fetch; return 'model'; }, { caches, host });
      expect(value).toBe('model');
      expect(seen).toBe(fetch);
    });
  }

  it('SRS-34 AC-12: while another tab holds the lock nothing is written', async () => {
    const caches = fakeCaches();
    const { got } = await session(caches, { locks: busyLocks });
    expect(got).toEqual(FILES);
    expect(caches.puts).toEqual([]);
  });

  it('SRS-34 AC-12: without the Locks API the copy is written', async () => {
    const caches = fakeCaches();
    await session(caches, { locks: null });
    expectGoodCopy(caches);
  });

  it('SRS-34 AC-12: a fetch that something else replaced during the load is left as it is', async () => {
    const host = { fetch: network() };
    let later;
    let through;
    await withKeptModel(async () => {
      through = host.fetch;
      later = vi.fn((...args) => through(...args));
      host.fetch = later;
    }, { caches: fakeCaches(), locks: freeLocks, host });
    expect(host.fetch).toBe(later);
    // our wrapper, still in that chain, only passes requests on now
    await expect((await host.fetch(VOCAB_URL)).text()).resolves.toBe(FILES[VOCAB_URL]);
  });
});

describe('SRS-34 AC-13: rules of the kept copy (FR-7.3)', () => {
  it('SRS-34 AC-13: an answer that is not ok is never kept, also when the loader goes on', async () => {
    const caches = fakeCaches();
    await session(caches, { extra: [file('not-there')] });
    expectGoodCopy(caches);
  });

  it('SRS-34 AC-13: only GET requests are answered from the copy', async () => {
    const caches = fakeCaches();
    await session(caches);
    const fetch = network();
    const host = { fetch };
    await withKeptModel(async () => {
      await host.fetch(VOCAB_URL, { method: 'HEAD' });
      await host.fetch(new Request(VOCAB_URL, { method: 'POST', body: 'x' }));
    }, { caches, subtle: crypto.subtle, locks: freeLocks, host });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('SRS-34 AC-13: after the load a wrapper that stayed in a chain answers nothing from the copy', async () => {
    const caches = fakeCaches();
    await session(caches);
    const fetch = network();
    const host = { fetch };
    let through;
    await withKeptModel(async () => {
      through = host.fetch;
      host.fetch = (...args) => through(...args);
    }, { caches, subtle: crypto.subtle, locks: freeLocks, host });
    await host.fetch(VOCAB_URL);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('SRS-34 AC-13: without crypto.subtle the copy is kept and used, checked by size and shape', async () => {
    const caches = fakeCaches();
    await session(caches, { subtle: null });
    const { got, fetch } = await session(caches, { subtle: null });
    expect(got).toEqual(FILES);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('SRS-34 AC-13: a bad copy is deleted whole before the download', async () => {
    const caches = fakeCaches();
    await session(caches);
    entries(caches).delete(MANIFEST_KEY);
    entries(caches).set(file('left-over'), new Response('old'));
    await session(caches);
    expectGoodCopy(caches);
  });

  it('SRS-34 AC-13: the old manifest is gone before the first file is written', async () => {
    const caches = fakeCaches();
    await session(caches);
    const files = new Map(URLS.map((url) => [url, { bytes: new TextEncoder().encode(FILES[url]).buffer, type: 'text/plain' }]));
    const open = caches.open;
    const manifestThere = [];
    caches.open = async (name) => {
      const cache = await open(name);
      return { ...cache, put: (key, response) => { manifestThere.push(entries(caches).has(MANIFEST_KEY)); return cache.put(key, response); } };
    };
    await expect(keep(files, { caches, subtle: crypto.subtle, locks: freeLocks })).resolves.toBe(true);
    expect(manifestThere).toEqual(Array(URLS.length + 1).fill(false));
  });

  it('SRS-34 AC-13: a load that takes too long does not delete the copy or try again', async () => {
    const caches = fakeCaches();
    await session(caches);
    const host = { fetch: network() };
    const load = vi.fn(async () => {
      await host.fetch(VOCAB_URL);
      throw new DOMException('late', 'TimeoutError');
    });
    await expect(withKeptModel(load, { caches, subtle: crypto.subtle, locks: freeLocks, host })).rejects.toThrow('late');
    expect(load).toHaveBeenCalledTimes(1);
    expectGoodCopy(caches);
  });
});
