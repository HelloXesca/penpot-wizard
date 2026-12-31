/**
 * SRS-23 FR-2.12, D-8: what the card needs to know about the running turn. Module state of one turn.
 * Per source, what the latest search that reached it found AT SEARCH TIME. Only a later search that
 * reaches the same source and finds it up to date clears it: searches of skills, of nothing or of
 * other sources change nothing, and neither do writes made after a clean search.
 */
import { WORDS } from './status.js';

let conversation = null;
let found = new Map(); // record key (the root when the caller names no sources) -> its entry in `dirty`
let any = false;

export function beginSearchTurn(conversationId) {
  conversation = conversationId ?? null;
  found = new Map();
  any = false;
}

/**
 * A glob or grep that reached the design.
 * @param {object} status its status (status.js answerStatus)
 * @param {{ sources?: { root: string }[] }} [reached] the sources it reached; without them, the ones
 *   the status names as dirty
 */
export function noteSearch(status, { sources } = {}) {
  any = true;
  const dirty = (status?.dirty ?? []).filter((d) => d.source !== WORDS.lists);
  const keys = new Map((sources ?? []).map((s) => [s.root, s.key ?? s.root]));
  for (const key of keys.values()) found.delete(key);
  for (const entry of dirty) found.set(keys.get(entry.source) ?? entry.source, entry);
}

/** The sources whose latest search of the turn found them out of date; null before any search. */
export function lastSearch() {
  if (!any) return null;
  const dirty = [...found.values()];
  return { status: dirty.length ? 'partial' : 'complete', dirty };
}

export const turnConversationId = () => conversation;
