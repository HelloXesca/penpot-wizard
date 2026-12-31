// SRS-16 FR-1, FR-2.2, FR-2.4, FR-4.3, FR-12.1: the client of the Decisions API (OpenRouter and OpenAI).
// The only place that talks to a Decisions endpoint (FR-1.1). One request per call: no fallback
// (FR-2.4, NFR-4), and no retry but one case (FR-4.3): OpenRouter's "requires moderation" refusal. Nothing under src/plugin/ imports this module (NFR-9).
// Request and answer shapes are ASSUMED (spike S-1 not run); see the S-1 table in the plan.
import { JUDGE_MODELS } from '../assets/judgeQuestions';

export const DECISION_ENDPOINTS = Object.freeze({
  openrouter: 'https://openrouter.ai/api/alpha/decisions',
  openai: 'https://api.openai.com/v1/decisions',
});
export const DECISION_TIMEOUT_MS = 10000; // FR-4.3, NFR-3
export const DECISION_ERROR_KINDS = ['http', 'parse', 'timeout', 'aborted', 'config'];
export const ASSET_KEY_RE = /^img-[0-9a-f]{8}$/;
// FR-4.3: OpenRouter now and then refuses a harmless request with this; the same request is sent again
export const MODERATION_REPEATS = 2;
const MODERATION_RE = /requires moderation/i;

const ROUTES = ['openrouter', 'openai'];
const KEY_LIKE = /\b(sk-[A-Za-z0-9_-]{8,})/g;

/** FR-4.3: every failure of a decision request. `message` is a fixed template (no response text, no key). */
export class DecisionError extends Error {
  constructor(kind, message, { status = null, judge = null, route = null, detail = '', limit = null, refusal = null } = {}) {
    super(message);
    this.name = 'DecisionError';
    this.kind = kind;
    this.status = status;
    this.judge = judge;
    this.route = route;
    this.detail = detail;
    this.limit = limit; // SRS-24 R-17: which limit of the provider refused the request (limitKind), else null
    this.refusal = refusal; // 'moderation' for the refusal that is repeated, else null
    this.tries = 1; // how many times decide() sent the request
  }
}

const LIMITS = [
  ['tokens-per-minute', /tokens per min|\bTPM\b/i],
  ['requests-per-minute', /requests per min|\bRPM\b/i],
  ['requests-per-day', /requests per day|\bRPD\b/i],
  ['quota', /quota|billing/i],
];

/**
 * SRS-24 R-17: the limit a 429 names, recognised by fixed patterns; 'rate' for any other 429, null for any other
 * status. Only the fixed word leaves: no provider text is passed on (SRS-16 FR-4.3).
 */
export function limitKind(status, text) {
  if (status !== 429) return null;
  return LIMITS.find(([, re]) => re.test(String(text ?? '')))?.[0] ?? 'rate';
}

const isPlain = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const isStr = (x) => typeof x === 'string' && x !== '';
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

function redact(text, apiKey) {
  let out = String(text ?? '');
  if (apiKey) out = out.split(apiKey).join('[key]');
  return out.replace(KEY_LIKE, '[key]');
}

const clean = (text, apiKey) => redact(String(text ?? '').replace(/\s+/g, ' ').trim(), apiKey).slice(0, 200);

/** FR-4.3: a short hint from an error body, for debugging only. */
function detailOf(text, apiKey) {
  let hint = text;
  try {
    const j = JSON.parse(text);
    if (isPlain(j) && isPlain(j.error) && typeof j.error.message === 'string') hint = j.error.message;
    else if (isPlain(j) && typeof j.error === 'string') hint = j.error;
  } catch { /* not JSON: the text itself */ }
  return clean(hint, apiKey);
}

/**
 * SRS-16 FR-2.2 as amended by SRS-20 FR-10.3. Pure: no store, no request. One route per judge: the primary provider's.
 * A judge with no model on that route is unavailable (Jev with OpenAI).
 * @param {{ judge: string, primaryProvider: ''|'openai'|'openrouter', keys?: { openai?: string, openrouter?: string },
 *           valid?: { openai?: boolean, openrouter?: boolean }, models?: object }} input
 * @returns {{ available: boolean, route: 'openrouter'|'openai'|null, reason: null|'unknown-judge'|'no-primary-provider'|'no-route'|'no-valid-key', needs: 'openrouter'|'openai'|null, message: string }}
 */
export function judgeRoute({ judge, primaryProvider, keys = {}, valid = {}, models = JUDGE_MODELS }) {
  const no = (reason, message, route = null, needs = null) => ({ available: false, route, reason, needs, message });
  if (typeof judge !== 'string' || !has(models, judge) || !isPlain(models[judge])) return no('unknown-judge', 'Unknown judge');
  if (primaryProvider !== 'openrouter' && primaryProvider !== 'openai') return no('no-primary-provider', 'Choose a provider first');
  const route = primaryProvider;
  if (!has(models[judge], route)) {
    const other = Object.keys(models[judge]).find((r) => r === 'openrouter' || r === 'openai') ?? null;
    return no('no-route', other === 'openrouter' ? 'Needs OpenRouter as your provider' : other === 'openai' ? 'Needs OpenAI as your provider' : 'Unknown judge', null, other);
  }
  const ok = typeof keys[route] === 'string' && keys[route].trim() !== '' && valid[route] === true;
  if (!ok) return no('no-valid-key', route === 'openrouter' ? 'Needs an OpenRouter key' : 'Needs an OpenAI key', route, route);
  return { available: true, route, reason: null, needs: null, message: '' };
}

/** FR-2.2. Private. Reads the settings once. The only place this module touches a store (dynamic import). */
async function judgeSettings() {
  const s = await import('../stores/settingsStore');
  return {
    primaryProvider: s.$primaryProvider.get(),
    keys: { openai: s.$openaiApiKey.get(), openrouter: s.$openrouterApiKey.get() },
    valid: { openai: s.$isValidatedOpenai.get(), openrouter: s.$isValidatedOpenrouter.get() },
  };
}

const settingsKey = async (route) => (await judgeSettings()).keys[route];

/** FR-1.5: `img-` + 8 hex from crypto.getRandomValues (4 bytes). */
export function newAssetKey(random = (a) => globalThis.crypto.getRandomValues(a)) {
  const b = random(new Uint8Array(4));
  return 'img-' + Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

// FR-1.4, FR-2.5: bad arguments are found before any request.
function validate({ judge, route, picture, context, questions, models }) {
  const bad = (msg) => new DecisionError('config', msg, { judge, route });
  if (!isPlain(models) || typeof judge !== 'string' || !has(models, judge)) throw bad('Unknown judge');
  if (!ROUTES.includes(route)) throw bad('Unknown route');
  const slug = isPlain(models[judge]) && has(models[judge], route) ? models[judge][route] : null;
  if (!isStr(slug)) throw bad(`The ${judge} judge has no model on the ${route} route`);
  if (slug.startsWith('~') || slug.endsWith('-latest')) throw bad('A model alias is never sent');
  if (!isPlain(questions) || Object.keys(questions).length === 0) throw bad('No questions');
  for (const [name, q] of Object.entries(questions)) {
    if (name === '') throw bad('A question has an empty name');
    if (!isPlain(q)) throw bad(`Question "${name}" is not an object`);
    if (!isStr(q.instructions)) throw bad(`Question "${name}" has no instructions`);
    if (q.type === 'box') throw bad(`Box questions are not supported ("${name}")`);
    if (!['noul', 'choice', 'score'].includes(q.type)) throw bad(`Unknown question type "${q.type}" ("${name}")`);
    const c = q.criteria;
    if (q.type === 'choice') {
      if (!isPlain(c) || Object.keys(c).length < 2 || !Object.values(c).every((d) => d === null || typeof d === 'string')) throw bad(`Bad criteria ("${name}")`);
    } else if (q.type === 'score') {
      if (!Array.isArray(c) || c.length < 2 || c.length > 10 || !c.every(isStr)) throw bad(`Bad criteria ("${name}")`);
    } else if (c !== undefined) {
      if (!isPlain(c) || ['true', 'false'].some((k) => c[k] !== undefined && typeof c[k] !== 'string')) throw bad(`Bad criteria ("${name}")`);
    }
  }
  // SRS-34 FR-11.12: a request may go without a picture; one that is given is checked as before
  if (picture === undefined) {
    if (typeof context !== 'string') throw bad('The context must be a string');
    return { model: slug };
  }
  if (!isPlain(picture) || !isStr(picture.base64)) throw bad('No picture');
  const MIME = { 'image/png': 'png', 'image/jpeg': 'jpeg' };
  let base64 = picture.base64;
  let format;
  if (base64.startsWith('data:')) {
    const comma = base64.indexOf(',');
    if (comma < 0) throw bad('The picture data URL has no data');
    format = MIME[base64.slice(5, comma).split(';')[0]];
    if (format === undefined) throw bad('The picture must be png or jpeg');
    base64 = base64.slice(comma + 1);
    if (base64 === '') throw bad('The picture data URL has no data');
  }
  if (format === undefined) {
    if (picture.format !== undefined) format = picture.format;
    else if (picture.mediaType === undefined) format = 'png';
    else format = MIME[picture.mediaType];
  }
  if (format !== 'png' && format !== 'jpeg') throw bad('The picture must be png or jpeg');
  if (typeof context !== 'string') throw bad('The context must be a string');
  return { model: slug, picture: { base64, format } };
}

const authored = (q) => ({ type: q.type, instructions: q.instructions, ...(q.criteria !== undefined ? { criteria: q.criteria } : {}) });

function openaiQuestion(name, q) {
  if (q.type === 'noul') {
    let instructions = q.instructions;
    if (q.criteria?.true) instructions += ` Answer yes when: ${q.criteria.true}`;
    if (q.criteria?.false) instructions += ` Answer no when: ${q.criteria.false}`;
    return { type: 'predicate', name, instructions };
  }
  if (q.type === 'choice') {
    return { type: 'choice', name, instructions: q.instructions, choices: Object.entries(q.criteria).map(([value, d]) => (d === null ? { value } : { value, description: d })) };
  }
  return { type: 'score', name, instructions: q.instructions, levels: q.criteria.map((description, i) => ({ label: String(i), description })) };
}

/** FR-1.2. Pure. Returns { url, body }. Without a picture the body has no image part and no assets. */
export function buildRequest({ route, model, context, picture, questions, assetKey }) {
  if (route === 'openai') {
    return {
      url: DECISION_ENDPOINTS.openai,
      body: {
        model,
        input: [{ role: 'user', content: [
          { type: 'input_text', text: context },
          ...(picture ? [{ type: 'input_image', image_url: `data:image/${picture.format};base64,${picture.base64}` }] : []),
        ] }],
        questions: Object.entries(questions).map(([name, q]) => openaiQuestion(name, q)),
      },
    };
  }
  return {
    url: DECISION_ENDPOINTS.openrouter,
    body: {
      model,
      state: picture ? [context, assetKey] : [context],
      ...(picture ? { assets: { [assetKey]: { type: 'image', format: picture.format, data_base64: picture.base64 } } } : {}),
      questions: Object.fromEntries(Object.entries(questions).map(([name, q]) => [name, authored(q)])),
    },
  };
}

const num = (x, lo, hi) => (typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi ? x : undefined);
const first = (a, keys) => {
  for (const k of keys) if (has(a, k) && a[k] !== undefined) return a[k];
  return undefined;
};

function oneAnswer(a, q) {
  if (q.type === 'noul' && typeof a === 'number') {
    const p = num(a, 0, 1);
    return p === undefined ? null : { type: 'noul', p };
  }
  if (!isPlain(a)) return null;
  if (typeof a.type === 'string') {
    const okType = q.type === 'noul' ? a.type === 'noul' || a.type === 'predicate' : a.type === q.type;
    if (!okType) return null;
  }
  if (q.type === 'noul') {
    const p = num(first(a, ['noul', 'probability', 'p', 'answer']), 0, 1);
    return p === undefined ? null : { type: 'noul', p };
  }
  const confidence = num(a.confidence, 0, 1);
  if (q.type === 'choice') {
    const value = first(a, ['choice', 'value', 'answer']);
    if (typeof value !== 'string' || !has(q.criteria, value)) return null;
    const probabilities = {};
    let pr = a.probabilities;
    if (Array.isArray(pr)) {
      const byValue = {};
      for (const e of pr) if (isPlain(e) && typeof e.value === 'string' && !has(byValue, e.value)) byValue[e.value] = e.probability;
      pr = byValue;
    }
    if (isPlain(pr)) for (const [k, v] of Object.entries(pr)) if (has(q.criteria, k) && num(v, 0, 1) !== undefined) probabilities[k] = v;
    return { type: 'choice', value, confidence: confidence === undefined ? null : confidence, probabilities };
  }
  const score = num(first(a, ['score', 'value']), 0, q.criteria.length - 1);
  if (score === undefined || confidence === undefined) return null;
  return { type: 'score', score, confidence };
}

/** FR-1.3. Pure, never throws for a bad single answer. Returns { answers, matched }. */
export function normalizeAnswers(rawAnswers, questions) {
  const index = {};
  if (Array.isArray(rawAnswers)) {
    for (const item of rawAnswers) if (isPlain(item) && typeof item.name === 'string' && !has(index, item.name)) index[item.name] = item;
  } else if (isPlain(rawAnswers)) {
    for (const [k, v] of Object.entries(rawAnswers)) index[k] = v;
  }
  const answers = {};
  let matched = 0;
  for (const [name, q] of Object.entries(questions)) {
    if (has(index, name)) {
      matched += 1;
      answers[name] = oneAnswer(index[name], q);
    } else answers[name] = null;
  }
  return { answers, matched };
}

/** FR-1.6, FR-12.1. Pure. `cost` is null when not reported (never 0). */
export function normalizeUsage(json, { route, model }) {
  const u = isPlain(json) && isPlain(json.usage) ? json.usage : {};
  const tok = (x) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? x : null);
  const inputTokens = tok(u.prompt_tokens ?? u.input_tokens);
  const outputTokens = tok(u.completion_tokens ?? u.output_tokens);
  let totalTokens = tok(u.total_tokens);
  if (totalTokens === null && inputTokens !== null && outputTokens !== null) totalTokens = inputTokens + outputTokens;
  return {
    inputTokens, outputTokens, totalTokens,
    cost: route === 'openrouter' ? tok(u.cost) : null,
    generationId: typeof json?.id === 'string' ? json.id : null,
    model, route,
  };
}

const MESSAGES = {
  timeout: (ms) => `Decision request timed out after ${ms} ms`,
  aborted: () => 'Decision request was stopped',
};

/**
 * FR-1.1. The only function that calls a Decisions API. One request, no fallback. A moderation refusal of
 * OpenRouter is sent again, at most MODERATION_REPEATS times, inside the same time limit (FR-4.3).
 * @param {object} a
 * @param {'jev'|'luna'} a.judge
 * @param {'openrouter'|'openai'} a.route from judgeRoute(); decide does not choose it
 * @param {{ base64: string, format?: 'png'|'jpeg', mediaType?: string }} [a.picture] none for SRS-34 FR-11
 * @param {string} a.context
 * @param {object} a.questions OpenRouter form, keyed by name
 * @param {AbortSignal} [a.signal]
 * @param {string} [a.apiKey] default: the route's key from the settings
 * @param {Function} [a.fetchImpl] default: globalThis.fetch, read at call time
 * @param {number} [a.timeoutMs] default DECISION_TIMEOUT_MS
 * @param {object} [a.models] default JUDGE_MODELS
 * @param {() => number} [a.now] default () => performance.now()
 * @param {() => boolean} [a.mayRepeat] sync, asked before each repeat: false sends nothing more (FR-11.2)
 * Answers: a noul, choice or score that is out of range becomes null, except that a choice with a valid option
 * but a bad or missing confidence keeps the value with confidence null (FR-6.4 reads confidence).
 * @returns {Promise<{ answers: object, usage: object, ms: number, tries: number }>}
 * @throws {DecisionError}
 */
export async function decide(a) {
  const { judge, route, context, questions, signal, models = JUDGE_MODELS, timeoutMs = DECISION_TIMEOUT_MS, now = () => performance.now(), mayRepeat = () => true } = a;
  const ctx = { judge: judge ?? null, route: route ?? null };
  const fail = (kind, message, extra = {}) => new DecisionError(kind, message, { ...ctx, ...extra });
  const { model, picture } = validate({ judge, route, picture: a.picture, context, questions, models });
  if (signal?.aborted) throw fail('aborted', MESSAGES.aborted());
  const apiKey = String((a.apiKey ?? await settingsKey(route)) ?? '').trim();
  if (signal?.aborted) throw fail('aborted', MESSAGES.aborted()); // the abort may land while the key is read
  if (apiKey === '') throw fail('config', `No API key for the ${route} route`);
  let assetKey = picture ? newAssetKey() : undefined;
  for (let i = 0; picture && context.includes(assetKey); i += 1) {
    if (i >= 5) throw fail('config', 'Could not draw a free asset key');
    assetKey = newAssetKey();
  }
  const { url, body } = buildRequest({ route, model, context, picture, questions, assetKey });
  const fetchImpl = a.fetchImpl ?? ((...args) => globalThis.fetch(...args));

  const controller = new AbortController();
  let why = null;
  const timer = setTimeout(() => { why ??= 'timeout'; controller.abort(); }, timeoutMs);
  const onAbort = () => { why ??= 'aborted'; controller.abort(); };
  signal?.addEventListener('abort', onAbort, { once: true });
  const gone = new Promise((_, reject) => {
    controller.signal.addEventListener('abort', () => reject(fail(why, MESSAGES[why](timeoutMs))), { once: true });
  });
  gone.catch(() => {});
  if (signal?.aborted) onAbort();

  const exchange = async () => {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const text = await res.text();
    if (!res.ok) {
      // the whole body is tested: `detail` is cut to a length that may not reach the words
      const refusal = route === 'openrouter' && res.status === 400 && MODERATION_RE.test(text) ? 'moderation' : null;
      throw fail('http', `Decision request failed (HTTP ${res.status})`, { status: res.status, detail: detailOf(text, apiKey), limit: limitKind(res.status, text), refusal });
    }
    let json;
    try { json = JSON.parse(text); } catch { throw fail('parse', 'Decision answer was not JSON', { detail: clean(text, apiKey) }); }
    let raw = isPlain(json) ? json.answers : undefined;
    if (raw === undefined && isPlain(json)) raw = json.data?.answers;
    if (!isPlain(raw) && !Array.isArray(raw)) throw fail('parse', 'Decision answer had no answers', { detail: detailOf(text, apiKey) });
    const { answers, matched } = normalizeAnswers(raw, questions);
    if (matched === 0) throw fail('parse', 'Decision answer answered none of the questions', { detail: detailOf(text, apiKey) });
    return { answers, usage: normalizeUsage(json, { route, model }) };
  };

  const t0 = now();
  let tries = 0;
  try {
    for (;;) {
      tries += 1;
      try {
        const out = await Promise.race([exchange(), gone]);
        return { ...out, ms: Math.round(now() - t0), tries };
      } catch (err) {
        // one timer and one signal for all tries: nothing is sent after a time-out or a Stop
        if (err?.refusal !== 'moderation' || why !== null || tries > MODERATION_REPEATS || !mayRepeat()) throw err;
      }
    }
  } catch (err) {
    const out = why ? fail(why, MESSAGES[why](timeoutMs))
      : err instanceof DecisionError ? err
        : fail('http', 'Decision request failed (network)', { detail: clean(err?.message, apiKey) });
    out.tries = tries;
    throw out;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}
