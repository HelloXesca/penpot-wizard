/**
 * SRS-23 FR-2.12: what the card needs to know about the running turn. Module state of one turn.
 * It keeps every source that a search of the turn reached, so a later search, also one of another
 * sub-agent running at the same time, cannot hide it. The card is due while any of them is being
 * indexed now.
 */
import { answerStatus, WORDS } from './status.js';

let conversation = null;
let searched = new Map(); // source root -> { source, view } or { entry }
let any = false;

export function beginSearchTurn(conversationId) {
  conversation = conversationId ?? null;
  searched = new Map();
  any = false;
}

/**
 * A glob or grep that reached the design.
 * @param {object} status its status (status.js answerStatus)
 * @param {{ sources?: object[], view?: () => object }} [now] the sources reached, and the view of the
 *   index as it is at any later time. Without them the status itself is remembered.
 */
export function noteSearch(status, { sources, view } = {}) {
  any = true;
  if (view) for (const source of sources ?? []) searched.set(source.root, { source, view });
  else for (const entry of status?.dirty ?? []) if (entry.source !== WORDS.lists) searched.set(entry.source, { entry });
}

/** The searched sources that are not up to date now, as a status; null before any search of the turn. */
export function lastSearch() {
  if (!any) return null;
  const dirty = [...searched.values()].flatMap(({ source, view, entry }) =>
    view ? answerStatus(view(), { sources: [source] }).dirty.filter((d) => d.source !== WORDS.lists) : [entry]
  );
  return { status: dirty.length ? 'partial' : 'complete', dirty };
}

export const turnConversationId = () => conversation;
