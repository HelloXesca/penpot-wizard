// SRS-34 FR-7.3: keeps the search model in the browser between sessions.
//
// The model is downloaded by a dependency that takes no address and no fetch function, so `fetch` is
// wrapped while the model loads, and only there. Two addresses are looked at; every other request
// passes through as it is. What the loader asked for in a load that worked is kept in the Cache API
// under the address it asked for, with a manifest of sizes and SHA-256 hashes written last. A kept
// copy is checked before it is used; a copy with any fault is deleted and downloaded again. The hashes
// are of our own copy: they find a cut or damaged file, and do not pin what the server sends.

export const MODEL_CACHE = 'wizard-search-model-v1';
export const MODEL_LOCK = 'wizard-search-model';
export const MANIFEST_KEY = 'https://wizard.invalid/search-model/manifest.json'; // a key, never requested
export const MAX_BYTES = 64 * 1024 * 1024; // the model is about 28 MB

export const MODEL_PREFIX = 'https://tfhub.dev/tensorflow/tfjs-model/universal-sentence-encoder-lite/1/default/1/';
export const VOCAB_URL = 'https://storage.googleapis.com/tfjs-models/savedmodel/universal_sentence_encoder/vocab.json';
const SUFFIX = '?tfjs-format=file';
const MODEL_JSON = `${MODEL_PREFIX}model.json${SUFFIX}`;

export const isModelUrl = (url) => url.startsWith(MODEL_PREFIX) || url === VOCAB_URL;

/** A browser may refuse even to hand out `caches`, `crypto` or `locks`. */
const safely = (read) => {
  try {
    return read();
  } catch {
    return undefined;
  }
};

const sha256 = async (bytes, subtle) => Array.from(
  new Uint8Array(await subtle.digest('SHA-256', bytes)),
  (b) => b.toString(16).padStart(2, '0'),
).join('');

const totalBytes = (files) => [...files.values()].reduce((n, f) => n + f.bytes.byteLength, 0);

/** Has the set every file that model.json names, and the vocabulary? */
function complete(files) {
  if (!files.has(VOCAB_URL) || !files.has(MODEL_JSON)) return false;
  try {
    const { weightsManifest } = JSON.parse(new TextDecoder().decode(files.get(MODEL_JSON).bytes));
    const paths = weightsManifest.flatMap((group) => group.paths);
    return paths.length > 0 && paths.every((path) => files.has(`${MODEL_PREFIX}${path}${SUFFIX}`));
  } catch {
    return false;
  }
}

/** @returns {Promise<Map<string, {bytes: ArrayBuffer, type: string}> | null>} null: no usable copy */
export async function readKept({ caches, subtle }) {
  try {
    const cache = await caches.open(MODEL_CACHE);
    const manifest = await (await cache.match(MANIFEST_KEY))?.json();
    if (manifest?.v !== 1) return null;
    const files = new Map();
    let total = 0;
    for (const { url, size, sha256: hash, type } of manifest.files) {
      const response = isModelUrl(url) ? await cache.match(url) : undefined;
      if (!response) return null;
      const bytes = await response.arrayBuffer();
      total += bytes.byteLength;
      if (bytes.byteLength !== size || total > MAX_BYTES) return null;
      if (subtle && await sha256(bytes, subtle) !== hash) return null;
      files.set(url, { bytes, type });
    }
    return complete(files) ? files : null;
  } catch {
    return null;
  }
}

/** One tab writes or deletes at a time; a tab that gets no lock leaves it to the other one. */
function underLock(locks, work) {
  if (!locks?.request) return work();
  return locks.request(MODEL_LOCK, { ifAvailable: true }, (lock) => (lock ? work() : false));
}

export async function purge({ caches, locks }) {
  try {
    await underLock(locks, () => caches.delete(MODEL_CACHE));
  } catch {
    // nothing to do: the next load checks the copy again
  }
}

/** Keeps a complete set. Never throws. */
export async function keep(files, { caches, subtle, locks }) {
  if (!complete(files) || totalBytes(files) > MAX_BYTES) return false;
  try {
    return await underLock(locks, async () => {
      const cache = await caches.open(MODEL_CACHE);
      await cache.delete(MANIFEST_KEY);
      const listed = [];
      for (const [url, { bytes, type }] of files) {
        await cache.put(url, new Response(bytes, { headers: { 'content-type': type } }));
        listed.push({ url, size: bytes.byteLength, type, ...(subtle ? { sha256: await sha256(bytes, subtle) } : {}) });
      }
      // last: a copy without it is not used
      await cache.put(MANIFEST_KEY, new Response(JSON.stringify({ v: 1, files: listed })));
      return true;
    });
  } catch {
    // no room, or no right to write: go on without a copy
    try {
      await caches.delete(MODEL_CACHE);
    } catch {
      // as above
    }
    return false;
  }
}

const urlOf = (input) => (typeof input === 'string' ? input : input?.url ?? String(input));
const isGet = (input, init) => (init?.method ?? input?.method ?? 'GET').toUpperCase() === 'GET';

/**
 * Runs `load` with `host.fetch` answering the model's requests from `kept`, and noting what had to
 * come from the network. `run` is filled as it goes, so it can be read after a failure.
 */
async function loadThroughFetch(load, kept, host, run) {
  const original = host.fetch;
  let active = true; // false once the load ended, in case something wrapped us meanwhile
  const wrapper = async (...args) => {
    const [input, init] = args;
    const url = active ? urlOf(input) : '';
    if (!isModelUrl(url) || !isGet(input, init)) return Reflect.apply(original, host, args);

    const file = kept?.get(url);
    if (file) {
      run.served += 1;
      run.files.set(url, file);
      return new Response(file.bytes.slice(0), { status: 200, headers: { 'content-type': file.type } });
    }
    const response = await Reflect.apply(original, host, args);
    if (response.ok) {
      try {
        const bytes = await response.clone().arrayBuffer();
        run.downloaded += 1;
        run.files.set(url, { bytes, type: response.headers.get('content-type') ?? 'application/octet-stream' });
      } catch {
        // the loader meets the same error on the answer itself
      }
    }
    return response;
  };
  host.fetch = wrapper;
  try {
    return await load();
  } finally {
    active = false;
    if (host.fetch === wrapper) host.fetch = original;
  }
}

const newRun = () => ({ files: new Map(), served: 0, downloaded: 0 });

/**
 * Loads the model from the kept copy when there is a good one, and keeps what had to be downloaded.
 * Without the Cache API `fetch` is left alone and the model is downloaded as before.
 *
 * @param {() => Promise<any>} load - loads the model
 * @param {object} [options] - the browser's parts, given by the tests; onStats({ source, files, bytes, kept, reason })
 */
export async function withKeptModel(load, {
  caches = safely(() => globalThis.caches),
  subtle = safely(() => globalThis.crypto?.subtle),
  locks = safely(() => globalThis.navigator?.locks),
  host = globalThis,
  onStats = () => {},
} = {}) {
  try {
    await caches.open(MODEL_CACHE);
  } catch {
    onStats({ source: 'network', kept: false, reason: 'no-cache' });
    return load();
  }

  const kept = await readKept({ caches, subtle });
  if (!kept) await purge({ caches, locks });

  let run = newRun();
  let value;
  try {
    value = await loadThroughFetch(load, kept, host, run);
  } catch (error) {
    // too slow says nothing against the copy
    if (!run.served || error?.name === 'TimeoutError') throw error;
    // the copy passed the check and the load still failed: delete it, one more try from the network
    await purge({ caches, locks });
    onStats({ reason: 'load-failed-with-copy' });
    run = newRun();
    value = await loadThroughFetch(load, null, host, run);
  }

  let source = null;
  if (run.served) source = run.downloaded ? 'mixed' : 'kept';
  else if (run.downloaded) source = 'network';
  onStats({ source, files: run.files.size, bytes: totalBytes(run.files), kept: source === 'kept' ? true : null });
  if (run.downloaded) {
    // not waited for: the search does not depend on it
    keep(run.files, { caches, subtle, locks }).then((ok) => onStats({ kept: ok, ...(ok ? {} : { reason: 'not-kept' }) }));
  }
  return value;
}
