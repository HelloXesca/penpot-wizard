/**
 * SRS-23 FR-5.2, FR-5.3: the notices of each reply, built from the stored outputs of its searches,
 * so that they do not depend on what the model says. Pure.
 *
 * A source that may have been missed is named until a later search of the same reply reaches it and
 * finds it up to date. A library that was left out is named once per chat.
 */
import { currentToolId } from '@/skills/toolIds';
import { createProjectSearch, reachedBy } from './search.js';
import { WORDS } from './status.js';

export const MAX_NOTICE_NAMES = 5;

// Whether a call looked at the design, decided from its input the way the tools decide it.
const { globReaches, readReaches, grepReaches } = createProjectSearch({});
const REACHES = {
  glob: (input) => typeof input?.pattern === 'string' && globReaches(input.pattern),
  read: (input) => typeof input?.path === 'string' && readReaches(input.path),
  grep: (input) => !!input && grepReaches(input),
};

/** Tool calls in the order they were made, those of sub-agents included. */
const callsOf = (toolCalls) => (toolCalls ?? []).flatMap((c) => [c, ...callsOf(c.toolCalls)]);

/** The status of a search of the design and what it reached, or null for any other call. */
function searchStatus(call) {
  const id = currentToolId(call.toolName);
  const payload = call.output?.payload;
  if (!Object.hasOwn(REACHES, id) || !payload?.status || !REACHES[id](call.input)) return null;
  return { payload, reached: reachedBy(id, call.input) };
}

/** Names are escaped for the agent's text; the user sees them as they are (React escapes them). */
const shown = (name) => String(name).replaceAll('&lt;', '<');

function ofReply(searches) {
  const dirty = new Map();
  const unconnected = new Set();
  const unread = new Set();
  let unnamed = 0;
  let unreadMore = 0;
  let listsUnreadable = false;
  for (const { payload: s, reached } of searches) {
    const now = (s.dirty ?? []).filter((d) => d.source !== WORDS.lists);
    // A search that reached a source and does not name it found it up to date. A search of a narrower
    // path says nothing about the sources outside it.
    for (const source of dirty.keys()) if (reached(source) && !now.some((d) => d.source === source)) dirty.delete(source);
    for (const d of now) dirty.set(d.source, { ...d, name: shown(d.name ?? d.source) });
    for (const name of s.notConnected ?? []) unconnected.add(shown(name));
    unnamed = Math.max(unnamed, (s.notConnectedTotal ?? 0) - (s.notConnected?.length ?? 0));
    const named = (s.notRead ?? []).filter((n) => n.part === 'all' && n.name);
    for (const n of named) unread.add(shown(n.name));
    unreadMore = Math.max(unreadMore, (s.librariesNotReadTotal ?? 0) - named.length);
    if (s.listsUnreadable) listsUnreadable = true;
  }
  const entries = [...dirty.values()];
  // A library that could not be read at all was not searched: it has no "recent changes" to miss.
  const failed = entries.filter((d) => d.unchecked && d.state === WORDS.unread);
  // Nor has one whose first read is still running.
  const unreadYet = entries.filter((d) => d.source.startsWith('/libraries/') && d.state === WORDS.indexing);
  const partial = entries.filter((d) => !failed.includes(d) && !unreadYet.includes(d));
  return {
    partial: partial.map((d) => d.name),
    checked: partial.filter((d) => d.checked !== undefined).map((d) => ({ name: d.name, minutes: d.checked })),
    failed: failed.map((d) => d.name),
    unreadYet: unreadYet.map((d) => d.name),
    unconnected: [...unconnected],
    unnamed,
    unread: [...unread],
    unreadMore,
    listsUnreadable,
  };
}

/**
 * @param {Array<{ id: string, role: string, hidden?: boolean, toolCalls?: object[] }>} messages
 * @returns {Map<string, { partial?: string[], checked?: {name: string, minutes: number}[], failed?: string[], unreadYet?: string[],
 *   unconnected?: { names: string[], total: number },
 *   listsUnreadable?: true, unreadLibraries?: string[], unreadMore?: number }>} only the messages with a notice
 */
export function noticesFor(messages) {
  const out = new Map();
  const announced = { unconnected: new Set(), unread: new Set(), lists: false };
  for (const message of messages ?? []) {
    if (message.role !== 'assistant' || message.hidden) continue;
    // searchCalls: the searches of a reply that was handed over before it was stored
    const searches = callsOf([...(message.searchCalls ?? []), ...(message.toolCalls ?? [])]).map(searchStatus).filter(Boolean);
    if (!searches.length) continue;
    const found = ofReply(searches);
    const notice = {};
    if (found.partial.length) notice.partial = found.partial;
    if (found.checked.length) notice.checked = found.checked;
    if (found.failed.length) notice.failed = found.failed;
    if (found.unreadYet.length) notice.unreadYet = found.unreadYet;
    const names = found.unconnected.filter((n) => !announced.unconnected.has(n));
    if (names.length) {
      notice.unconnected = { names, total: names.length + found.unnamed };
      for (const n of names) announced.unconnected.add(n);
    }
    const unread = found.unread.filter((n) => !announced.unread.has(n));
    if (unread.length) {
      notice.unreadLibraries = unread;
      if (found.unreadMore) notice.unreadMore = found.unreadMore;
      for (const n of unread) announced.unread.add(n);
    }
    if (found.listsUnreadable && !announced.lists) {
      notice.listsUnreadable = true;
      announced.lists = true;
    }
    if (Object.keys(notice).length) out.set(message.id, notice);
  }
  return out;
}
