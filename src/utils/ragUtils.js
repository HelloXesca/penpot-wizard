import { restore } from '@orama/plugin-data-persistence';
import { search } from '@orama/orama';
import { pluginEmbeddings } from '@orama/plugin-embeddings';
import '@tensorflow/tfjs-backend-webgl';
import { withKeptModel } from './searchModelCache';

const OPENROUTER_EMBEDDINGS_URL = 'https://openrouter.ai/api/v1/embeddings';
// SRS-34 FR-7.1: the promise of each load is kept, so calls at once share one load. A failed load is
// dropped from here, so the next call tries again.
const guidePromises = new Map();
let modelPromise = null;
const hooked = new WeakSet(); // guides that already have the model's hooks

// A load is shared, so one that never ends would block every later search: after this it has failed.
// Generous, because the model is about 28 MB and nothing tells how far a download got.
export const LOAD_LIMIT_MS = 180000;

function withTimeLimit(promise) {
  let timer;
  const late = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new DOMException('The knowledge base took too long to load', 'TimeoutError')), LOAD_LIMIT_MS);
  });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

const idleStats = () => ({ state: 'idle', loads: 0, failures: 0, source: null, files: 0, bytes: 0, kept: null, reason: null, ms: null });
let modelStats = idleStats();

/** SRS-34 FR-7.5: the browser's gzip reader; pako only where it is missing or fails. */
async function unpack(buffer) {
  if (typeof DecompressionStream === 'function') {
    try {
      const stream = new Response(buffer).body.pipeThrough(new DecompressionStream('gzip'));
      return new Uint8Array(await new Response(stream).arrayBuffer());
    } catch {
      // pako below
    }
  }
  const { ungzip } = await import('pako');
  return ungzip(new Uint8Array(buffer));
}

function isLikelyHex(bytes, sampleSize = 4096) {
  const len = Math.min(bytes.length, sampleSize);
  if (!len) return false;
  for (let i = 0; i < len; i += 1) {
    const c = bytes[i];
    const isHex = (c >= 48 && c <= 57) || (c >= 97 && c <= 102);
    const isWhitespace = c === 10 || c === 13 || c === 9 || c === 32;
    if (!isHex && !isWhitespace) return false;
  }
  return true;
}

async function getQueryEmbedding(query, apiKey, modelId) {
  if (!apiKey) throw new Error('Missing API key for embedding model');
  const response = await fetch(OPENROUTER_EMBEDDINGS_URL, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ model: modelId, input: query })
  });
  if (!response.ok) {
    const err = await response.text().catch(() => '');
    throw new Error(`Embeddings API error: ${response.status} ${err}`);
  }
  const data = await response.json();
  const embedding = data?.data?.[0]?.embedding;
  if (!Array.isArray(embedding)) throw new Error('Invalid embedding response');
  return embedding;
}

async function readGuide(dbFile) {
  const response = await fetch(`/${dbFile}`);
  if (!response.ok) throw new Error(`Failed to load embeddings file: ${response.status}`);

  const decompressedBytes = await unpack(await response.arrayBuffer());

  const jsonText = new TextDecoder().decode(decompressedBytes);
  try {
    const parsed = JSON.parse(jsonText);
    return await restore('binary', parsed);
  } catch {
    if (isLikelyHex(decompressedBytes)) return restore('binary', jsonText);
    try {
      return await restore('dpack', decompressedBytes);
    } catch {
      return restore('seqproto', decompressedBytes);
    }
  }
}

function loadGuide(dbFile, cacheKey) {
  let guide = guidePromises.get(cacheKey);
  if (!guide) {
    guide = withTimeLimit(readGuide(dbFile));
    guidePromises.set(cacheKey, guide);
    guide.catch(() => {
      if (guidePromises.get(cacheKey) === guide) guidePromises.delete(cacheKey);
    });
  }
  return guide;
}

async function startModel() {
  const stats = modelStats;
  stats.loads += 1;
  stats.state = 'loading';
  const start = performance.now();
  try {
    const plugin = await withKeptModel(() => withTimeLimit(pluginEmbeddings({
      embeddings: {
        defaultProperty: 'embedding',
        onInsert: { generate: false, properties: ['text'], verbose: false }
      }
    })), { onStats: (s) => Object.assign(stats, s) });
    stats.state = 'ready';
    stats.ms = Math.round(performance.now() - start);
    return plugin;
  } catch (error) {
    stats.state = 'idle';
    stats.failures += 1;
    throw error;
  }
}

/** SRS-34 FR-7.2: one search model for every guide. */
function loadSearchModel() {
  if (!modelPromise) {
    const model = startModel();
    modelPromise = model;
    model.catch(() => {
      if (modelPromise === model) modelPromise = null;
    });
  }
  return modelPromise;
}

/**
 * SRS-34 FR-7.4: loads the search model ahead of the first search. Never throws and logs nothing; a
 * search after a failure loads again.
 * @returns {Promise<boolean>} true when the model is ready
 */
export function warmUpSearchModel() {
  return loadSearchModel().then(() => true, () => false);
}

/** What the model load did: counts, sizes and times. For the tests and the e2e measurements. */
export function searchModelStats() {
  return { ...modelStats };
}

export function __resetRagForTests() {
  guidePromises.clear();
  modelPromise = null;
  modelStats = idleStats();
}

/**
 * Public API: Initialize Orama DB from a .zip file and load it.
 * @param {string} dbFile - Path to the gzipped .zip file (served from public/)
 * @param {string} embeddingModel - 'orama' | 'openai' (orama = plugin embeddings, openai = precomputed vectors)
 * @returns {Promise<object>} Orama database instance
 */
export async function initializeOramaDb(dbFile, embeddingModel = 'orama') {
  const [db, plugin] = await Promise.all([
    loadGuide(dbFile, `${dbFile}:${embeddingModel}`),
    embeddingModel === 'orama' ? loadSearchModel() : null,
  ]);
  if (plugin && !hooked.has(db)) {
    hooked.add(db);
    if (typeof plugin.beforeSearch === 'function') {
      db.beforeSearch.push(async (...args) => plugin.beforeSearch(...args));
    }
    if (typeof plugin.beforeInsert === 'function') {
      db.beforeInsert.push(async (...args) => plugin.beforeInsert(...args));
    }
  }
  return db;
}

/**
 * Public API: Search Orama DB.
 * @param {string} query - Search query
 * @param {object} options - { dbInstance, limit?, similarity?, embeddingModel?, apiKey?, modelId? }
 * @returns {Promise<Array>} Hits array
 */
export async function searchOramaDb(query, options = {}) {
  const {
    dbInstance,
    limit = 10,
    similarity = 0.85,
    embeddingModel = 'orama',
    apiKey,
    modelId
  } = options;

  if (!dbInstance) throw new Error('Database instance not initialized');

  if (embeddingModel === 'orama') {
    const results = await search(dbInstance, {
      mode: 'hybrid',
      term: query,
      limit,
      similarity
    });
    return results.hits.map(hit => ({
      id: hit.document.id,
      text: hit.document.text,
      url: hit.document.url,
      score: hit.score
    }));
  }

  const vector = await getQueryEmbedding(query, apiKey, modelId);
  const results = await search(dbInstance, {
    mode: 'vector',
    vector: { value: vector, property: 'embedding' },
    limit,
    similarity
  });
  return results.hits.map(hit => ({
    id: hit.document.id,
    text: hit.document.text,
    url: hit.document.url,
    score: hit.score
  }));
}
