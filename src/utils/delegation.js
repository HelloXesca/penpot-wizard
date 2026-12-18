// Delegation guards (SRS-6). Pure: no stores, no SDK.
//
// A delegation chain lists the agents of one nested call path, caller first, for example
// ['penpot-wizard', 'web-projects-director']. It travels with each call through the AI SDK
// `experimental_context` ({ delegationChain }), so parallel calls never share it.
//
// PUBLIC API
//   MAX_DELEGATION_DEPTH        delegations allowed below the agent the user talks to (3)
//   MAX_HANDOFFS_PER_TURN       conversation handoffs allowed per user message (2)
//   checkDelegation(chain, targetId, { knownIds, leafIds? }) -> { ok: true, chain } | { ok: false, reason, message }
//   checkHandoff({ chain, turnHolders, targetId, knownIds }) -> { ok: true, turnHolders } | { ok: false, reason, message }
//   chainFromContext(context, fallbackAgentId) -> string[]

export const MAX_DELEGATION_DEPTH = 3;
export const MAX_HANDOFFS_PER_TURN = 2;

const isId = (v) => typeof v === 'string' && v.length > 0;

/** The chain carried by a tool call, or [fallback] for a top-level call without context. */
export function chainFromContext(context, fallbackAgentId) {
  const chain = context && Array.isArray(context.delegationChain) ? context.delegationChain.filter(isId) : [];
  if (chain.length > 0) return chain;
  return isId(fallbackAgentId) ? [fallbackAgentId] : [];
}

/** Specialists the caller may use instead: known agents not in the chain and not excluded. */
function alternatives(knownIds, chain, exclude = []) {
  const taken = new Set([...chain, ...exclude]);
  return knownIds.filter((id) => !taken.has(id));
}

function refuse(reason, message) {
  return { ok: false, reason, message };
}

/**
 * May the last agent of `chain` send a query to `targetId`?
 * Refused: unknown target; the caller itself (self); an agent already in the chain (cycle);
 * a chain that would have more than MAX_DELEGATION_DEPTH delegations (depth).
 */
export function checkDelegation(chain, targetId, { knownIds = [], leafIds = [] } = {}) {
  const path = Array.isArray(chain) ? chain.filter(isId) : [];
  const caller = path[path.length - 1];
  const others = alternatives(knownIds, path).join(', ') || 'none';

  if (!knownIds.includes(targetId)) {
    return refuse('unknown', `Unknown agent "${targetId}". Available: ${alternatives(knownIds, path).join(', ')}.`);
  }
  if (caller && leafIds.includes(caller)) {
    return refuse('leaf', `${caller} cannot delegate. Do the work with your own tools and report what you could not do.`);
  }
  if (targetId === caller) {
    return refuse('self', `You are ${targetId}: do not send the query to yourself. Do the work with your own tools, or split it among: ${others}.`);
  }
  if (path.includes(targetId)) {
    return refuse('cycle', `${targetId} is already working on this request (chain: ${path.join(' → ')}). Do not send work back up the chain. Do it yourself, or use: ${others}.`);
  }
  if (path.length > MAX_DELEGATION_DEPTH) {
    return refuse('depth', `Delegation limit reached (chain: ${path.join(' → ')}; at most ${MAX_DELEGATION_DEPTH} levels). Do the work with your own tools and report what is left.`);
  }
  return { ok: true, chain: [...path, targetId] };
}

/**
 * May the agent at the end of `chain` hand the conversation to `targetId`?
 * `turnHolders`: agents that held the conversation since the user's last message, first one first.
 * Refused: unknown target; called from inside a delegated call (nested); handing to itself (self);
 * to an agent that already held it this turn (ping-pong); more than MAX_HANDOFFS_PER_TURN handoffs.
 */
export function checkHandoff({ chain, turnHolders, targetId, knownIds = [] }) {
  const path = Array.isArray(chain) ? chain.filter(isId) : [];
  const holders = Array.isArray(turnHolders) ? turnHolders.filter(isId) : [];
  const current = path[path.length - 1] ?? holders[holders.length - 1];

  if (!knownIds.includes(targetId)) {
    return refuse('unknown', `Unknown agent "${targetId}". Available: ${alternatives(knownIds, [], [current]).join(', ')}.`);
  }
  if (path.length > 1) {
    return refuse('nested', `Only the agent talking to the user can hand over the conversation. You were called by ${path[path.length - 2]}: finish your part and reply to it.`);
  }
  if (targetId === current) {
    return refuse('self', `You are ${targetId}: the conversation is already yours. Continue with your own tools.`);
  }
  if (holders.includes(targetId)) {
    return refuse('pingpong', `${targetId} already handled this message (${holders.join(' → ')}). Do not hand it back; finish it yourself or ask the user.`);
  }
  if (holders.length > MAX_HANDOFFS_PER_TURN) {
    return refuse('limit', `Too many handoffs for one message (${holders.join(' → ')}). Finish it yourself or ask the user.`);
  }
  return { ok: true, turnHolders: [...holders, targetId] };
}
