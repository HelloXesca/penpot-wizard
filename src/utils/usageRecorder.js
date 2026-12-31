// SRS-14 FR-1, FR-2.4, FR-3, FR-4: turn model calls into ledger entries.
//
// A UsageRecorder watches one agent stream (`fullStream` parts). Each step is one call:
// `start-step` writes a 'pending' entry, `finish-step` replaces it with the tokens and the cost
// (OpenRouter: reported; OpenAI: estimated). The stream's final `finish` part repeats the total and
// is ignored (FR-2.3). A step that never finishes (Stop, handoff, error) is closed as 'unknown'.
import {
  recordUsage,
  updateUsageEntry,
  getUsageEntry,
  markLive,
  markDone,
  getCostContext,
} from '@/stores/usageStore';
import { $activeConversationId } from '@/stores/activeConversationStore';
import { getTurnModelId } from '@/stores/streamingMessageStore';
import { $availableModels, $primaryProvider, $openrouterApiKey } from '@/stores/settingsStore';
import {
  ensurePrices,
  getPriceCache,
  estimateOpenAITextCost,
  estimateOpenAIImageCost,
} from '@/utils/usagePricing';
import { BACKGROUND_AGENT_ID } from '@/utils/usageLedger';

export const LOOKUP_DELAYS_MS = [2000, 5000, 15000]; // FR-4.1
const GENERATION_URL = 'https://openrouter.ai/api/v1/generation?id=';

const rand = () => Math.random().toString(36).slice(2, 8);

/**
 * Cost tracking must never break a turn (NFR-2): a failure here is logged, and the chat goes on.
 * It also keeps working when a store is missing (tests that mock stores in part).
 */
function safely(fn, fallback) {
  try {
    return fn();
  } catch (error) {
    console.warn('SRS-14: usage recording failed', error);
    return fallback;
  }
}
const nonNeg = (v) => (Number.isFinite(v) && v > 0 ? v : 0);

/** Which provider served a call: OpenRouter metadata says so; else the model list; else the primary. */
export function providerFor(modelId, providerMetadata) {
  if (providerMetadata?.openrouter) return 'openrouter';
  const listed = modelId ? $availableModels.get().find((m) => m.id === modelId) : null;
  return listed?.provider || $primaryProvider.get() || 'openai';
}

/** FR-1.1: tokens from an AI SDK `LanguageModelUsage` (with the deprecated fields as fallback). */
export function tokensFromUsage(u = {}) {
  return {
    inputTokens: nonNeg(u.inputTokens),
    cachedInputTokens: nonNeg(u.inputTokenDetails?.cacheReadTokens ?? u.cachedInputTokens),
    cacheWriteTokens: nonNeg(u.inputTokenDetails?.cacheWriteTokens),
    outputTokens: nonNeg(u.outputTokens),
    reasoningTokens: nonNeg(u.outputTokenDetails?.reasoningTokens ?? u.reasoningTokens),
  };
}

// --- FR-4: the late cost of an OpenRouter call -------------------------------------------

let timers = { setTimeout: (...a) => globalThis.setTimeout(...a) };
/** Tests only: replace the timer and fetch used by the lookup. */
let fetchImpl = (...a) => globalThis.fetch(...a);
export function setLookupDepsForTests({ setTimeoutImpl, fetch } = {}) {
  if (setTimeoutImpl) timers = { setTimeout: setTimeoutImpl };
  if (fetch) fetchImpl = fetch;
}

/**
 * FR-4.1, FR-4.2: ask OpenRouter's generation endpoint for the cost of a call that has a
 * generation id but no cost, after 2 s, 5 s and 15 s. Never blocks a turn; failures are logged
 * (NFR-2). The key only goes to OpenRouter, which it belongs to (NFR-3).
 */
export function scheduleCostLookup(conversationId, entryId, generationId, attempt = 0) {
  const apiKey = $openrouterApiKey.get();
  if (!generationId || !apiKey || attempt >= LOOKUP_DELAYS_MS.length) return;
  timers.setTimeout(async () => {
    const entry = getUsageEntry(conversationId, entryId);
    if (!entry || entry.costSource !== 'unknown') return;
    try {
      const res = await fetchImpl(`${GENERATION_URL}${encodeURIComponent(generationId)}`, {
        headers: { Authorization: `Bearer ${apiKey}` },
      });
      if (res.ok) {
        const data = await res.json();
        const cost = data?.data?.total_cost;
        if (Number.isFinite(cost)) {
          updateUsageEntry(conversationId, entryId, { cost, costSource: 'lookup' });
          return;
        }
      }
    } catch (error) {
      console.warn('SRS-14: generation cost lookup failed', error);
    }
    scheduleCostLookup(conversationId, entryId, generationId, attempt + 1);
  }, LOOKUP_DELAYS_MS[attempt]);
}

// --- Pricing one finished call ------------------------------------------------------------

/** The cost fields of a finished text call. */
function priceTextCall({ provider, modelId, tokens, providerMetadata }) {
  if (provider === 'openrouter') {
    const cost = providerMetadata?.openrouter?.usage?.cost; // FR-1.2, FR-3.5
    return Number.isFinite(cost) ? { cost, costSource: 'provider' } : { cost: null, costSource: 'unknown' };
  }
  const est = estimateOpenAITextCost(modelId, tokens, getPriceCache()); // FR-3.2 to FR-3.8
  return est
    ? { cost: est.cost, costSource: 'estimate', priceSource: est.priceSource, priceDate: est.priceDate }
    : { cost: null, costSource: 'unknown' };
}

/**
 * An OpenAI call priced 'unknown' because no price list was loaded yet: price it again once the
 * list arrives (a late cost, like FR-4).
 */
function repriceWhenListArrives(conversationId, entryId) {
  ensurePrices().then(() => {
    const e = getUsageEntry(conversationId, entryId);
    if (!e || e.costSource !== 'unknown' || e.provider !== 'openai' || !e.inputTokens) return;
    const est = estimateOpenAITextCost(e.modelId, e, getPriceCache());
    if (est) {
      updateUsageEntry(conversationId, entryId, {
        cost: est.cost, costSource: 'estimate', priceSource: est.priceSource, priceDate: est.priceDate,
      });
    }
  }).catch(() => {});
}

/** Write one finished text call, and start a late lookup or reprice when its cost is missing. */
function writeFinishedText(base, { usage, providerMetadata, response }) {
  const provider = providerFor(base.modelId, providerMetadata);
  const tokens = tokensFromUsage(usage);
  const priced = priceTextCall({ provider, modelId: base.modelId, tokens, providerMetadata });
  const generationId = provider === 'openrouter' && response?.id ? response.id : undefined;
  const entry = { ...base, provider, ...tokens, ...priced, ...(generationId ? { generationId } : {}) };
  recordUsage(base.conversationId, entryWithoutConversation(entry));
  if (priced.costSource === 'unknown') {
    if (provider === 'openrouter') scheduleCostLookup(base.conversationId, entry.id, generationId);
    else if (tokens.inputTokens) repriceWhenListArrives(base.conversationId, entry.id);
  }
  return entry;
}

const entryWithoutConversation = ({ conversationId: _c, ...rest }) => rest;

// --- The recorder -------------------------------------------------------------------------

export class UsageRecorder {
  /**
   * @param {object} opts
   * @param {string} opts.agentId - the agent whose model makes the calls (FR-5.1)
   * @param {string} [opts.modelId] - the call's model (defaults to the turn's model, SRS-7 FR-4)
   * @param {string} [opts.conversationId] - defaults to the active conversation
   */
  constructor({ agentId, modelId, conversationId, costKey, tag } = {}) {
    const ctx = safely(() => getCostContext(), {}) || {};
    this.agentId = agentId || 'unknown-agent';
    this.modelId = modelId || safely(() => getTurnModelId(), null) || null;
    this.conversationId = conversationId ?? safely(() => $activeConversationId.get(), null) ?? null;
    // `null` means "none"; `undefined` means "the running answer's" (D-2, SRS-15 review mark).
    this.costKey = costKey !== undefined ? costKey : ctx.costKey ?? null;
    this.tag = tag !== undefined ? tag : ctx.tag ?? null;
    this.streamId = `s_${Date.now().toString(36)}_${rand()}`;
    this.step = 0;
    this.openId = null;
    this.sawStep = false;
    this.aborted = false;
    // FR-3.1: make sure prices are loaded before the first OpenAI step ends.
    if (this.conversationId) {
      safely(() => { if (providerFor(this.modelId) === 'openai') ensurePrices().catch(() => {}); });
    }
  }

  base(id) {
    return {
      id,
      conversationId: this.conversationId,
      agentId: this.agentId,
      modelId: this.modelId,
      at: Date.now(),
      ...(this.costKey ? { costKey: this.costKey } : {}),
      ...(this.tag ? { tag: this.tag } : {}),
    };
  }

  nextId() {
    const id = `${this.streamId}:${this.step}`;
    this.step += 1;
    return id;
  }

  /** Feed every `fullStream` part here. Never throws. */
  observe(chunk) {
    if (!chunk || !this.conversationId) return;
    if (chunk.type !== 'start-step' && chunk.type !== 'finish-step' && chunk.type !== 'abort') return;
    safely(() => this.observeStep(chunk));
  }

  observeStep(chunk) {
    if (chunk.type === 'start-step') {
      if (this.openId) this.closeOpen();
      this.openId = this.nextId();
      this.sawStep = true;
      markLive(this.openId);
      recordUsage(this.conversationId, entryWithoutConversation({
        ...this.base(this.openId), provider: providerFor(this.modelId), cost: null, costSource: 'pending',
      }));
    } else if (chunk.type === 'finish-step') {
      const id = this.openId ?? this.nextId();
      this.openId = null;
      this.sawStep = true;
      writeFinishedText(this.base(id), chunk);
      markDone(id);
    } else if (chunk.type === 'abort') {
      this.aborted = true;
    }
    // 'finish' repeats the steps' usage: never counted (FR-2.3).
  }

  closeOpen() {
    const id = this.openId;
    this.openId = null;
    recordUsage(this.conversationId, entryWithoutConversation({
      ...this.base(id), provider: providerFor(this.modelId),
      inputTokens: 0, outputTokens: 0, cost: null, costSource: 'unknown',
    }));
    markDone(id);
  }

  /**
   * FR-2.4: when the stream ends. A step still open, or a stopped stream that never started a step,
   * gets an 'unknown' entry, so the total says it is partial.
   */
  close({ aborted = false } = {}) {
    if (!this.conversationId) return;
    safely(() => {
      if (this.openId) this.closeOpen();
      else if ((aborted || this.aborted) && !this.sawStep) {
        this.openId = this.nextId();
        this.closeOpen();
      }
    });
  }
}

/** FR-1.3: a single call outside an agent stream (titles and summaries), under Background. */
export function recordBackgroundTextCall(args) {
  safely(() => recordBackgroundTextCallUnsafe(args));
}

function recordBackgroundTextCallUnsafe({ conversationId, modelId, usage, providerMetadata, response }) {
  const r = new UsageRecorder({ agentId: BACKGROUND_AGENT_ID, modelId, conversationId, costKey: null, tag: null });
  r.observe({ type: 'finish-step', usage, providerMetadata, response });
}

/**
 * FR-1.3, FR-1.5, FR-3.7: an image call, under Background. OpenRouter: the cost it reports;
 * OpenAI: tokens × the hardcoded image price.
 */
export function recordImageCall(args) {
  safely(() => recordImageCallUnsafe(args));
}

function recordImageCallUnsafe({ conversationId, modelId, provider, usage, reportedCost, generationId }) {
  const convId = conversationId ?? $activeConversationId.get() ?? null;
  if (!convId) return;
  const id = `img_${Date.now().toString(36)}_${rand()}`;
  let priced;
  if (provider === 'openrouter') {
    priced = Number.isFinite(reportedCost) ? { cost: reportedCost, costSource: 'provider' } : { cost: null, costSource: 'unknown' };
  } else {
    const est = estimateOpenAIImageCost(modelId, usage);
    priced = est
      ? { cost: est.cost, costSource: 'estimate', priceSource: est.priceSource, priceDate: est.priceDate }
      : { cost: null, costSource: 'unknown' };
  }
  recordUsage(convId, {
    id, agentId: BACKGROUND_AGENT_ID, modelId, provider, at: Date.now(), kind: 'image',
    inputTokens: nonNeg(usage?.inputTokens), outputTokens: nonNeg(usage?.outputTokens),
    ...priced, ...(generationId ? { generationId } : {}),
  });
  if (priced.costSource === 'unknown' && provider === 'openrouter') scheduleCostLookup(convId, id, generationId);
}

/**
 * SRS-16 FR-12.1: one decision request of the design judge, or of fast edits (SRS-34 FR-11.11, `label`), under Background. OpenRouter: the cost it
 * reports; OpenAI: SRS-14's estimate (OpenRouter's list, else the table). Returns the cost fields it
 * priced, also when there is no conversation (then nothing is written). Never throws.
 * @param {{ conversationId?: string|null, id: string, judge: 'jev'|'luna', route: 'openrouter'|'openai',
 *           usage: object|null, tag?: string|null, label?: string }} a
 * @returns {{ cost: number|null, costSource: 'provider'|'estimate'|'unknown', priceSource?: string, priceDate?: string }}
 */
export function recordDecisionCall(a) {
  return safely(() => recordDecisionCallUnsafe(a), { cost: null, costSource: 'unknown' });
}

function recordDecisionCallUnsafe({ conversationId, id, judge, route, usage, tag, label }) {
  const modelId = usage?.model ?? null;
  const inputTokens = nonNeg(usage?.inputTokens);
  const outputTokens = nonNeg(usage?.outputTokens);
  let priced = { cost: null, costSource: 'unknown' };
  if (route === 'openrouter') {
    if (Number.isFinite(usage?.cost)) priced = { cost: usage.cost, costSource: 'provider' };
  } else if (inputTokens > 0) {
    const est = estimateOpenAITextCost(modelId, { inputTokens, outputTokens }, getPriceCache());
    if (est) priced = { cost: est.cost, costSource: 'estimate', priceSource: est.priceSource, priceDate: est.priceDate };
  }
  const convId = conversationId ?? $activeConversationId.get() ?? null;
  if (!convId) return priced;
  const generationId = route === 'openrouter' && usage?.generationId ? usage.generationId : undefined;
  recordUsage(convId, {
    id, agentId: BACKGROUND_AGENT_ID, modelId, provider: route, at: Date.now(), kind: 'decision',
    label: label ?? `Design judge (${judge === 'jev' ? 'Jev' : 'Luna'})`,
    inputTokens, cachedInputTokens: 0, cacheWriteTokens: 0, outputTokens, reasoningTokens: 0,
    ...priced, ...(generationId ? { generationId } : {}), ...(tag ? { tag } : {}),
  });
  if (priced.costSource === 'unknown') {
    if (route === 'openrouter') scheduleCostLookup(convId, id, generationId);
    else if (inputTokens > 0) repriceWhenListArrives(convId, id);
  }
  return priced;
}
