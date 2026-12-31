/**
 * SRS-23 FR-2.2, FR-2.6: the status of a project search answer. Pure.
 * User and agent facing words are drafts for the owner's review.
 */
import { escapeSkillDelimiters } from '@/skills/text';
import { oneLine } from './render.js';
import { REFUSED } from './readers/comments.js';

export const WORDS = Object.freeze({
  indexing: 'still being indexed',
  stale: 'may be out of date',
  reading: 'still being read',
  comments: 'comments may be out of date',
  commentsFailed: 'could not be read',
  unread: 'not read yet',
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
export const SCREENS_ROOT = '/project/pages';
export const COMMENTS_ROOT = '/project/comments';
const PART_LABELS = { [SCREENS_ROOT]: 'the screens of this file', [COMMENTS_ROOT]: 'the comments of this file' };
const labelOf = (source) =>
  PART_LABELS[source.root] ?? (source.key === 'project' || source.root === '/project' ? FILE : shownName(source.name));

/** An entry about reusable assets: the file's or a library's, not the lists, screens or comments. */
export const isAssetEntry = (entry) => entry.source !== WORDS.lists && !Object.hasOwn(PART_LABELS, entry.source);

function stateWord(source, state) {
  if (source.root === COMMENTS_ROOT) {
    if (state.phase === 'failed') return state.indexed ? WORDS.comments : WORDS.commentsFailed;
    if (state.indexed && state.late) return WORDS.comments;
    return !state.indexed && state.phase === 'waiting' ? WORDS.unread : WORDS.reading;
  }
  return state.indexed ? WORDS.stale : WORDS.indexing;
}

function dirtyOf(view, sources, now) {
  const states = view.state?.sources ?? {};
  const list = [];
  for (const source of sources) {
    const state = states[source.key];
    if (!state?.dirty && !state?.unchecked) continue;
    // A library that was never read is "still being indexed" while its first read runs. When that read
    // failed, waiting will not help (D-8 case 2): it is "not read yet", as one that was not checked.
    const neverRead = state.kind === 'library' && !state.indexed && state.phase === 'failed';
    const unchecked = neverRead || (!!state.unchecked && !!state.indexed);
    list.push({
      source: source.root,
      name: labelOf(source),
      state: neverRead ? WORDS.unread : stateWord(source, state),
      ...(state.phase === 'failed' ? { failed: true } : {}),
      // Waiting does not help without the permission: the agent gets what the user has to do.
      ...(state.phase === 'failed' && REFUSED.test(state.error) ? { instruction: state.error } : {}),
      ...(unchecked ? { unchecked: true } : {}),
      ...(unchecked && state.checkedAt !== undefined ? { checked: Math.max(0, Math.floor((now - state.checkedAt) / 60000)) } : {}),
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
export function answerStatus(view, { sources, now = Date.now() }) {
  const lists = view.state?.lists ?? { phase: 'never', connected: [], notConnected: [] };
  const dirty = dirtyOf(view, sources, now);
  // Penpot may list the open file itself among the libraries (FR-2.8): it is not one to connect.
  const own = (view.sources ?? []).find((s) => s.kind === 'file')?.id;
  const open = lists.notConnected.filter((l) => l.id !== own);
  const notConnected = open.slice(0, MAX_NAMES).map((l) => shownName(l.name));
  // "Could not be read" is said of a read that failed, not of one nobody asked for (no turn began).
  const listsUnreadable = lists.phase === 'failed';
  const listsNotRead = lists.phase === 'never';
  const notRead = [];
  for (const s of sources) {
    for (const part of s.unread ?? []) notRead.push({ source: s.partOf ?? s.root, part });
    for (const part of s.truncated ?? []) notRead.push({ source: s.partOf ?? s.root, part, why: WORDS.inPart });
  }
  // P-1: a connected library the plugin does not read yet. Waiting does not help, so it is not "dirty".
  // A connected library with a record is said by its own state.
  const searched = new Set([...(view.sources ?? []), ...(view.refs ?? [])].filter((s) => s.kind === 'library').map((s) => s.id));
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
  // A library not checked in this turn is said on its own, with the age of its check: waiting will not help.
  const waitable = real.filter((d) => !d.unchecked);
  const named = (state) => waitable.filter((d) => d.state === state).map((d) => d.name).join(', ');
  if (named(WORDS.indexing)) out.push(`Still being indexed: ${named(WORDS.indexing)}.`);
  if (named(WORDS.stale)) out.push(`May be out of date: ${named(WORDS.stale)}.`);
  if (named(WORDS.comments)) out.push('The comments of this file may be out of date: they could not all be read.'); // draft
  if (named(WORDS.commentsFailed)) out.push('The comments of this file could not be read.'); // draft
  if (named(WORDS.unread)) out.push('The comments have not been read yet.'); // draft
  const neverRead = real.filter((d) => d.unchecked && d.state === WORDS.unread);
  if (real.some((d) => d.failed && !neverRead.includes(d))) out.push('The last attempt to read it failed.');
  out.push(...real.filter((d) => d.instruction).map((d) => d.instruction));
  if (waitable.some((d) => !d.instruction)) out.push('Search again with waitForFresh: true to wait for it.');
  if (neverRead.length) out.push(`Could not be read, so not searched: ${neverRead.map((d) => d.name).join(', ')}. Waiting will not help; searching once with waitForFresh: true tries the check again.`); // draft
  const unchecked = real.filter((d) => d.unchecked && !neverRead.includes(d));
  if (unchecked.length) {
    const age = (m) => (m === undefined ? '' : `, checked ${m < 1 ? 'less than a minute' : `${m} minute${m === 1 ? '' : 's'}`} ago`);
    out.push(
      `${unchecked.map((d) => `${d.name}: ${WORDS.stale}${age(d.checked)}.`).join(' ')} Waiting will not help; searching once with waitForFresh: true tries the check again.` // draft
    );
  }
  const reading = [named(WORDS.reading), dirty.some((d) => d.source === WORDS.lists) ? 'the lists of libraries' : ''].filter(Boolean);
  if (reading.length) out.push(`Still being read: ${reading.join(', ')}.`);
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
  if (parts.length || connected.length || notConnected.length || neverRead.length) out.push('This does not mean that nothing exists there.');
  return out.join(' ');
}

/**
 * Reusable assets are being indexed, out of date or failed: the condition of the card (FR-2.12). The
 * lists, screens, comments and a library that was only not checked are not.
 */
export const isIndexing = (status) => !!status?.dirty?.some((d) => isAssetEntry(d) && !d.unchecked);
