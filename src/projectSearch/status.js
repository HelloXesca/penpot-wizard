/**
 * SRS-23 FR-2.2, FR-2.6: the status of a project search answer. Pure.
 * User and agent facing words are drafts for the owner's review.
 */
import { escapeSkillDelimiters } from '@/skills/text';
import { oneLine } from './render.js';

export const WORDS = Object.freeze({
  indexing: 'still being indexed',
  stale: 'may be out of date',
  reading: 'still being read',
  notSearched: 'not searched in this version',
  inPart: 'read in part only',
  lists: 'library lists',
});

export const MAX_NAMES = 20;
const MAX_NAME = 60;

/** A library or file name inside a sentence: one line, no "<" that could open a block, 60 characters. */
export const shownName = (name) => {
  const text = oneLine(name ?? '').replaceAll('<', '&lt;');
  return escapeSkillDelimiters(text.length > MAX_NAME ? `${text.slice(0, MAX_NAME)}…` : text);
};

const FILE = 'this file';
const labelOf = (source) => (source.key === 'project' || source.root === '/project' ? FILE : shownName(source.name));

function dirtyOf(view, sources) {
  const states = view.state?.sources ?? {};
  const list = [];
  for (const source of sources) {
    const state = states[source.key];
    if (!state?.dirty) continue;
    list.push({
      source: source.root,
      name: labelOf(source),
      state: state.indexed ? WORDS.stale : WORDS.indexing,
      ...(state.phase === 'failed' ? { failed: true } : {}),
    });
  }
  if (view.state?.lists?.phase === 'reading') list.push({ source: WORDS.lists, state: WORDS.reading });
  return list;
}

/**
 * @param {import('./index.js').ProjectView} view a view without `state` counts as lists never read
 * @param {{ sources: { key: string, root: string, name: string, unread?: string[], truncated?: string[] }[] }} reached
 *   the sources the request reached, the file also when nothing of it is indexed yet
 * @returns {{ status: 'complete'|'partial', dirty: {source: string, name?: string, state: string, failed?: true}[],
 *   notConnected: string[], notConnectedTotal: number, listsUnreadable?: true, listsNotRead?: true,
 *   librariesNotReadTotal?: number, notRead: {source: string, name?: string, part: string, why?: string}[] }}
 */
export function answerStatus(view, { sources }) {
  const lists = view.state?.lists ?? { phase: 'never', connected: [], notConnected: [] };
  const dirty = dirtyOf(view, sources);
  // Penpot may list the open file itself among the libraries (FR-2.8): it is not one to connect.
  const own = (view.sources ?? []).find((s) => s.kind === 'file')?.id;
  const open = lists.notConnected.filter((l) => l.id !== own);
  const notConnected = open.slice(0, MAX_NAMES).map((l) => shownName(l.name));
  // "Could not be read" is said of a read that failed, not of one nobody asked for (no turn began).
  const listsUnreadable = lists.phase === 'failed';
  const listsNotRead = lists.phase === 'never';
  const notRead = [];
  for (const s of sources) {
    for (const part of s.unread ?? []) notRead.push({ source: s.root, part });
    for (const part of s.truncated ?? []) notRead.push({ source: s.root, part, why: WORDS.inPart });
  }
  // P-1: a connected library the plugin does not read yet. Waiting does not help, so it is not "dirty".
  const searched = new Set((view.sources ?? []).filter((s) => s.kind === 'library').map((s) => s.id));
  const unread = lists.connected.filter((x) => !searched.has(x.id));
  for (const l of unread.slice(0, MAX_NAMES)) {
    notRead.push({ source: '/libraries', name: shownName(l.name), part: 'all', why: WORDS.notSearched });
  }
  const partial = !!(dirty.length || notConnected.length || notRead.length || listsUnreadable || listsNotRead);
  return {
    status: partial ? 'partial' : 'complete',
    dirty,
    notConnected,
    notConnectedTotal: open.length,
    ...(listsUnreadable ? { listsUnreadable: true } : {}),
    ...(listsNotRead ? { listsNotRead: true } : {}),
    ...(unread.length > MAX_NAMES ? { librariesNotReadTotal: unread.length } : {}),
    notRead,
  };
}

/** The status as it goes into a payload: empty lists are left out, so a complete answer has only `status`. */
export function statusPayload({ status, dirty, notConnected, notConnectedTotal, listsUnreadable, listsNotRead, librariesNotReadTotal, notRead }) {
  return {
    status,
    ...(dirty.length ? { dirty } : {}),
    ...(notConnected.length ? { notConnected, notConnectedTotal } : {}),
    ...(listsUnreadable ? { listsUnreadable } : {}),
    ...(listsNotRead ? { listsNotRead } : {}),
    ...(librariesNotReadTotal ? { librariesNotReadTotal } : {}),
    ...(notRead.length ? { notRead } : {}),
  };
}

/** Sentences about the parts Penpot did not give, or gave in part. */
function partSentences(notRead) {
  const bySource = new Map();
  for (const x of notRead.filter((n) => n.part !== 'all')) {
    const key = `${x.why === WORDS.inPart ? 1 : 0} ${x.source}`;
    if (!bySource.has(key)) bySource.set(key, { source: x.source, inPart: x.why === WORDS.inPart, parts: [] });
    bySource.get(key).parts.push(x.part);
  }
  return [...bySource.values()].map(({ source, inPart, parts }) => {
    const label = source === '/project' ? FILE : source.replace('/libraries/', '');
    return inPart ? `Only part of the ${parts.join(', ')} in ${label} was read.` : `Not read: ${parts.join(', ')} in ${label}.`;
  });
}

/** Sentences for the agent. */
export function statusText({ status, dirty, notConnected, notConnectedTotal, listsUnreadable, listsNotRead, librariesNotReadTotal, notRead }) {
  const out = [`Status: ${status}.`];
  const real = dirty.filter((d) => d.source !== WORDS.lists);
  const named = (state) => real.filter((d) => d.state === state).map((d) => d.name).join(', ');
  if (named(WORDS.indexing)) out.push(`Still being indexed: ${named(WORDS.indexing)}.`);
  if (named(WORDS.stale)) out.push(`May be out of date: ${named(WORDS.stale)}.`);
  if (real.some((d) => d.failed)) out.push('The last attempt to read it failed.');
  if (real.length) out.push('Search again with waitForFresh: true to wait for it.');
  if (dirty.some((d) => d.source === WORDS.lists)) out.push('Still being read: the lists of libraries.');
  const parts = partSentences(notRead);
  out.push(...parts);
  const connected = notRead.filter((n) => n.part === 'all').map((n) => n.name);
  if (connected.length) {
    const more = (librariesNotReadTotal ?? connected.length) - connected.length;
    out.push(
      `Connected libraries are not searched in this version: ${connected.join(', ')}${more > 0 ? ` (and ${more} more)` : ''}. Waiting will not help; use get-library for them if you have it.`
    );
  }
  if (notConnected.length) {
    const rest = notConnectedTotal - notConnected.length;
    out.push(
      `Not connected, so not searched: ${notConnected.join(', ')}${rest > 0 ? ` (and ${rest} more)` : ''}. The user would have to connect them.`
    );
  }
  if (listsUnreadable) out.push('The list of libraries could not be read, so a library may be missing here.');
  if (listsNotRead) out.push('The lists of libraries have not been read yet, so a library may be missing here.');
  if (parts.length || connected.length || notConnected.length) out.push('This does not mean that nothing exists there.');
  return out.join(' ');
}

/** A real source is indexing, out of date or failed: the condition of the card (FR-2.12). The lists alone are not. */
export const isIndexing = (status) => !!status?.dirty?.some((d) => d.source !== WORDS.lists);
