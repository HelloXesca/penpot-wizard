// SRS-14 FR-3: prices for estimating the cost of calls whose provider does not report one (OpenAI).
//
// Source order for an OpenAI text model (FR-3.2, FR-3.8): OpenRouter's public price list (the
// `openai/<id>` entries, cached), then the hardcoded table in src/assets/openaiPrices.js, else
// unknown. OpenAI image models use the hardcoded image table (FR-3.7). Calls through OpenRouter
// never use these prices: OpenRouter reports what it charged (FR-3.5).
import {
  CHECKED_ON,
  OPENAI_TEXT_PRICES,
  OPENAI_IMAGE_PRICES,
} from '@/assets/openaiPrices';

export const PRICE_CACHE_KEY = 'openrouter_prices_v1';
export const PRICE_MAX_AGE_MS = 60 * 60 * 1000; // FR-3.1: refreshed after 1 hour
export const OPENROUTER_MODELS_URL = 'https://openrouter.ai/api/v1/models';

const storage = () => globalThis.localStorage;
const num = (v) => {
  const n = typeof v === 'string' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : undefined;
};

// --- The OpenRouter price cache (FR-3.1) -------------------------------------------------

let cache = null; // { fetchedAt: number, prices: { [openaiId]: pricing } }
let inFlight = null;

/**
 * FR-3.1: keep only the `pricing` of the `openai/…` models without a `:` variant, keyed by the
 * OpenAI id. About 11 KB, against about 1 MB for the whole list.
 */
export function openaiPricesFromList(apiModels = []) {
  const prices = {};
  for (const m of apiModels) {
    const id = typeof m?.id === 'string' ? m.id : '';
    if (!id.startsWith('openai/') || id.includes(':') || !m.pricing) continue;
    prices[id.slice('openai/'.length)] = m.pricing;
  }
  return prices;
}

function readSaved() {
  try {
    const raw = storage()?.getItem(PRICE_CACHE_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw);
    if (!saved || typeof saved.fetchedAt !== 'number' || typeof saved.prices !== 'object') return null;
    return saved;
  } catch {
    return null;
  }
}

/** The cache in memory, or the saved copy. Never fetches. */
export function getPriceCache() {
  if (!cache) cache = readSaved();
  return cache;
}

/** FR-3.1: a fresh OpenRouter list (fetched for the model picker or here) fills the cache. */
export function ingestOpenrouterModels(apiModels, now = Date.now()) {
  const prices = openaiPricesFromList(apiModels);
  if (!Object.keys(prices).length) return;
  cache = { fetchedAt: now, prices };
  try {
    storage()?.setItem(PRICE_CACHE_KEY, JSON.stringify(cache));
  } catch (error) {
    console.warn('SRS-14: could not save the price cache', error);
  }
}

/**
 * FR-3.1: refresh the cache when it is older than 1 hour. Public list, no key (NFR-3). A failed
 * refresh keeps the saved copy, whatever its age. Concurrent callers share one request.
 */
export function ensurePrices({ now = Date.now(), fetchImpl = globalThis.fetch } = {}) {
  const current = getPriceCache();
  if (current && now - current.fetchedAt < PRICE_MAX_AGE_MS) return Promise.resolve(current);
  if (inFlight) return inFlight;
  if (typeof fetchImpl !== 'function') return Promise.resolve(current);
  inFlight = (async () => {
    try {
      const res = await fetchImpl(OPENROUTER_MODELS_URL);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      ingestOpenrouterModels(data?.data || [], now);
    } catch (error) {
      console.warn('SRS-14: price list refresh failed, using the saved copy', error);
    } finally {
      inFlight = null;
    }
    return getPriceCache();
  })();
  return inFlight;
}

/** Tests only. */
export function resetPriceCacheForTests() {
  cache = null;
  inFlight = null;
}

// --- Rates and the formula (FR-3.3) -------------------------------------------------------

/** OpenRouter pricing (USD per token, as strings) -> rates in USD per token. */
export function ratesFromOpenRouter(p) {
  if (!p) return null;
  const base = {
    prompt: num(p.prompt),
    completion: num(p.completion),
    cacheRead: num(p.input_cache_read),
    cacheWrite: num(p.input_cache_write),
    reasoning: num(p.internal_reasoning),
    request: num(p.request),
  };
  if (base.prompt === undefined || base.completion === undefined) return null;
  const overrides = Array.isArray(p.overrides)
    ? p.overrides
      .filter((o) => num(o?.min_prompt_tokens) !== undefined)
      .map((o) => ({
        minPromptTokens: num(o.min_prompt_tokens),
        prompt: num(o.prompt),
        completion: num(o.completion),
        cacheRead: num(o.input_cache_read),
        cacheWrite: num(o.input_cache_write),
      }))
    : [];
  return { ...base, overrides };
}

/** A row of OPENAI_TEXT_PRICES (USD per 1M tokens) -> rates in USD per token. */
export function ratesFromOpenAITable(row) {
  if (!row) return null;
  const perToken = (v) => (typeof v === 'number' ? v / 1e6 : undefined);
  return {
    prompt: perToken(row.input),
    completion: perToken(row.output),
    cacheRead: perToken(row.cachedInput ?? undefined),
    cacheWrite: perToken(row.cacheWrite ?? undefined),
    reasoning: undefined,
    request: undefined,
    overrides: row.long
      ? [{
        minPromptTokens: row.long.minPromptTokens,
        prompt: perToken(row.long.input),
        completion: perToken(row.long.output),
        cacheRead: perToken(row.long.cachedInput ?? undefined),
        cacheWrite: perToken(row.long.cacheWrite ?? undefined),
      }]
      : [],
  };
}

/**
 * FR-3.3: (input − cached − cacheWrite) × prompt + cached × cacheRead + cacheWrite × cacheWrite
 * + (output − reasoning) × completion + reasoning × reasoning rate + request. Missing cache or
 * reasoning rates fall back to the prompt or completion rate. A long-context override applies
 * when the input tokens reach its threshold.
 */
export function costFromRates(rates, tokens) {
  if (!rates) return undefined;
  const input = Math.max(0, tokens.inputTokens || 0);
  const cached = Math.min(input, Math.max(0, tokens.cachedInputTokens || 0));
  const cacheWrite = Math.min(input - cached, Math.max(0, tokens.cacheWriteTokens || 0));
  const output = Math.max(0, tokens.outputTokens || 0);
  const reasoning = Math.min(output, Math.max(0, tokens.reasoningTokens || 0));

  const tier = (rates.overrides || [])
    .filter((o) => input >= o.minPromptTokens)
    .sort((a, b) => b.minPromptTokens - a.minPromptTokens)[0];
  const r = tier
    ? {
      ...rates,
      prompt: tier.prompt ?? rates.prompt,
      completion: tier.completion ?? rates.completion,
      cacheRead: tier.cacheRead ?? rates.cacheRead,
      cacheWrite: tier.cacheWrite ?? rates.cacheWrite,
    }
    : rates;

  const uncached = input - cached - cacheWrite;
  return uncached * r.prompt
    + cached * (r.cacheRead ?? r.prompt)
    + cacheWrite * (r.cacheWrite ?? r.prompt)
    + (output - reasoning) * r.completion
    + reasoning * (r.reasoning ?? r.completion)
    + (r.request ?? 0);
}

// --- Lookup (FR-3.2, FR-3.8) --------------------------------------------------------------

const DATE_SUFFIX = /-(\d{4}-\d{2}-\d{2}|\d{8})$/;

/** FR-3.2: the id as is, then without a trailing date. `:` variants are never used. */
export function candidateIds(modelId) {
  if (typeof modelId !== 'string' || !modelId || modelId.includes(':')) return [];
  const bare = modelId.replace(/^openai\//, '');
  const ids = [bare];
  if (DATE_SUFFIX.test(bare)) ids.push(bare.replace(DATE_SUFFIX, ''));
  return ids;
}

/**
 * The rates for an OpenAI text model and where they came from, or null.
 * @returns {{ rates, source: 'openrouter-list' | 'openai-table', priceDate: string } | null}
 */
export function openaiTextRates(modelId, priceCache = getPriceCache()) {
  const ids = candidateIds(modelId);
  if (priceCache?.prices) {
    for (const id of ids) {
      const rates = ratesFromOpenRouter(priceCache.prices[id]);
      if (rates) {
        return { rates, source: 'openrouter-list', priceDate: new Date(priceCache.fetchedAt).toISOString().slice(0, 10) };
      }
    }
  }
  for (const id of ids) {
    const rates = ratesFromOpenAITable(OPENAI_TEXT_PRICES[id]);
    if (rates) return { rates, source: 'openai-table', priceDate: CHECKED_ON };
  }
  return null;
}

/** FR-3.3 to FR-3.8: estimated cost of an OpenAI text call, or null when no price is known. */
export function estimateOpenAITextCost(modelId, tokens, priceCache) {
  const found = openaiTextRates(modelId, priceCache);
  if (!found) return null;
  const cost = costFromRates(found.rates, tokens);
  if (!Number.isFinite(cost)) return null;
  return { cost, priceSource: found.source, priceDate: found.priceDate };
}

/**
 * FR-3.7: estimated cost of an OpenAI image call from the tokens OpenAI returns, or null when the
 * model is not in the table or the call reported no output tokens.
 */
export function estimateOpenAIImageCost(modelId, usage) {
  const row = candidateIds(modelId).map((id) => OPENAI_IMAGE_PRICES[id]).find(Boolean);
  const out = num(usage?.outputTokens);
  if (!row || out === undefined) return null;
  const input = num(usage?.inputTokens) ?? 0;
  const cost = (input * row.textInput + out * row.imageOutput) / 1e6;
  return { cost, priceSource: 'openai-table', priceDate: CHECKED_ON };
}
