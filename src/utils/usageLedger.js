// SRS-14 FR-2, FR-5, FR-6.3, FR-7: the usage ledger of one conversation, as pure functions.
//
// An entry is one call: { id, agentId, modelId, provider, at, inputTokens, cachedInputTokens,
// cacheWriteTokens, outputTokens, reasoningTokens, cost, costSource, generationId?, costKey?,
// tag?, priceSource?, priceDate? }. `costSource` is 'provider' (OpenRouter's number), 'estimate'
// (tokens × a price), 'lookup' (OpenRouter's generation endpoint, FR-4), 'unknown', or 'pending'
// while the call runs. A folded entry (FR-6.3) also has `calls` and `unknownCalls`.

export const BACKGROUND_AGENT_ID = 'background';
export const MAX_ENTRIES = 2000;
const FOLD_TO = 1500;

/** A known cost: a finite number from a source other than 'unknown' or 'pending'. */
export const hasKnownCost = (e) => Number.isFinite(e?.cost) && e.costSource !== 'unknown' && e.costSource !== 'pending';

const callsOf = (e) => (Number.isInteger(e?.calls) && e.calls > 0 ? e.calls : 1);
const unknownOf = (e) => {
  if (Number.isInteger(e?.unknownCalls)) return e.unknownCalls;
  if (e?.costSource === 'pending') return 0;
  return hasKnownCost(e) ? 0 : 1;
};
const isEstimated = (e) => e?.costSource === 'estimate' || e?.estimated === true;

/**
 * FR-5: totals from the ledger, the single source of truth (FR-5.3). A call counts for the agent
 * that ran it (FR-5.1); the session total is the sum of the agents' totals (FR-5.2).
 */
export function summarizeUsage(entries = []) {
  const byAgent = new Map();
  const total = {
    cost: 0, calls: 0, unknownCalls: 0, runningCalls: 0, inputTokens: 0, outputTokens: 0,
    estimated: false, reported: false, priceDate: null, beautyReviewCost: 0,
  };
  const estimateSources = new Set();
  for (const e of entries) {
    const id = e.agentId || 'unknown-agent';
    if (!byAgent.has(id)) {
      byAgent.set(id, { agentId: id, cost: 0, calls: 0, unknownCalls: 0, inputTokens: 0, outputTokens: 0, estimated: false });
    }
    const row = byAgent.get(id);
    const known = hasKnownCost(e);
    const calls = callsOf(e);
    const unknown = unknownOf(e);
    row.calls += calls;
    total.calls += calls;
    row.unknownCalls += unknown;
    total.unknownCalls += unknown;
    if (e.costSource === 'pending') total.runningCalls += 1;
    row.inputTokens += e.inputTokens || 0;
    row.outputTokens += e.outputTokens || 0;
    total.inputTokens += e.inputTokens || 0;
    total.outputTokens += e.outputTokens || 0;
    // A folded entry (it has `calls`) keeps the known part of its cost even when some calls were unknown.
    const countsCost = known || (Number.isFinite(e.cost) && Number.isInteger(e.calls));
    if (countsCost) {
      row.cost += e.cost;
      total.cost += e.cost;
      if (e.tag === 'beauty-review') total.beautyReviewCost += e.cost;
    }
    if (countsCost && isEstimated(e)) {
      row.estimated = true;
      total.estimated = true;
      if (e.priceDate && (!total.priceDate || e.priceDate > total.priceDate)) total.priceDate = e.priceDate;
      if (e.priceSource) estimateSources.add(e.priceSource);
    }
    if (known && (e.costSource === 'provider' || e.costSource === 'lookup')) total.reported = true;
  }
  const agents = [...byAgent.values()].sort((a, b) => b.cost - a.cost || b.calls - a.calls);
  return { ...total, estimateSources: [...estimateSources].sort(), partial: total.unknownCalls > 0, agents };
}

/** The weakest source among folded entries: unknown over estimate over provider/lookup. */
function weakest(entries) {
  if (entries.some((e) => unknownOf(e) > 0)) return 'unknown';
  if (entries.some(isEstimated)) return 'estimate';
  return 'provider';
}

/**
 * FR-6.3: past MAX_ENTRIES, the oldest entries are folded into one entry per agent, so the totals
 * do not change. Running ('pending') entries are never folded.
 */
export function foldLedger(entries, now = Date.now()) {
  if (entries.length <= MAX_ENTRIES) return entries;
  const cut = entries.length - FOLD_TO;
  const old = entries.slice(0, cut).filter((e) => e.costSource !== 'pending');
  const keep = [...entries.slice(0, cut).filter((e) => e.costSource === 'pending'), ...entries.slice(cut)];
  const groups = new Map();
  for (const e of old) {
    const key = e.agentId || 'unknown-agent';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(e);
  }
  const folded = [...groups.entries()].map(([agentId, list]) => {
    const known = list.filter((e) => Number.isFinite(e.cost) && (hasKnownCost(e) || e.calls));
    const priceDates = list.map((e) => e.priceDate).filter(Boolean).sort();
    return {
      id: `folded:${agentId}:${now}`,
      agentId,
      at: list[0].at,
      calls: list.reduce((n, e) => n + callsOf(e), 0),
      unknownCalls: list.reduce((n, e) => n + unknownOf(e), 0),
      inputTokens: list.reduce((n, e) => n + (e.inputTokens || 0), 0),
      outputTokens: list.reduce((n, e) => n + (e.outputTokens || 0), 0),
      cost: known.reduce((n, e) => n + e.cost, 0),
      costSource: weakest(list),
      estimated: list.some(isEstimated),
      ...(priceDates.length ? { priceDate: priceDates[priceDates.length - 1] } : {}),
    };
  });
  return [...folded, ...keep];
}

const usd = (min, max) => new Intl.NumberFormat(undefined, {
  style: 'currency', currency: 'USD', minimumFractionDigits: min, maximumFractionDigits: max,
});

/**
 * FR-7.1: "$0.42", "<$0.01" under a cent, "about $0.42" with an estimate, "$0.42+" when partial.
 * `precise` (the breakdown) shows up to 4 decimals instead of "<$0.01". `compact` (the header,
 * where the panel is 320 px wide) writes the estimate as "~$0.42".
 */
export function formatCost(cost, { estimated = false, partial = false, precise = false, compact = false } = {}) {
  let text;
  if (!Number.isFinite(cost)) text = '—';
  else if (precise) text = cost > 0 && cost < 0.0001 ? `<${usd(4, 4).format(0.0001)}` : usd(2, 4).format(cost);
  else text = cost > 0 && cost < 0.01 ? `<${usd(2, 2).format(0.01)}` : usd(2, 2).format(cost);
  if (estimated && Number.isFinite(cost)) text = compact ? `~${text}` : `about ${text}`;
  if (partial) text = `${text}+`;
  return text;
}

/** Entries of one answer (D-2), by the cost key the answer's message carries. */
export const entriesForKey = (entries, costKey) => (costKey ? entries.filter((e) => e.costKey === costKey) : []);
