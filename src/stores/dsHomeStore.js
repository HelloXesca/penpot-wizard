// SRS-25 FR-1: the home of the open file's design system, as the panel and the agents' tools see it.
// The plugin is read in short steps and the rule runs here (utils/dsHome.js). Must not import the panel stores.
import { atom } from 'nanostores';
import { ClientQueryType, PluginMessageType } from '@/types/types';
import { sendMessageToPlugin } from '@/utils/pluginUtils';
import { isFromPluginHost } from '@/utils/messageSource';
import { CONTENT_SAVE } from '@/utils/beautyEvents';
import { decideHome, HOME_TEXTS, storedOf, unitsOf } from '@/utils/dsHome';

/** NFR-1: the work the plugin may do in one step, and the pause before the next. */
export const WORK_MS = 12;
const PAUSE_MS = 30;

const INITIAL = {
  status: 'idle', // 'idle' | 'loading' | 'ready' | 'error'
  home: null, units: [], tops: [], pages: [], stored: '', fileId: null, openPageId: null,
  session: null, // a choice that the file did not keep (FR-1.5)
  notice: null,
};

export const $dsHome = atom(INITIAL);

/** Counts the change signals; the open view follows it. */
export const $dsHomeMarks = atom(1);

let transport = null;
let readAt = 0; // the count the shown read started at
let reading = null; // the read that runs
let generation = 0; // grows with another file: what was asked before is about the old one
let pageChanges = 0;

const mark = () => $dsHomeMarks.set($dsHomeMarks.get() + 1);

const send = (type, payload) => (transport ?? sendMessageToPlugin)(type, { ...payload, fromPanel: true });
const patch = (p) => $dsHome.set({ ...$dsHome.get(), ...p });
const failed = (res) => !res?.success || !!res.payload?.pluginUnavailable;

const decide = ({ session, stored, pages, units, tops }) => decideHome({ stored: session ?? stored, pages, units, tops });

async function ask(payload) {
  const res = await send(ClientQueryType.READ_DS, payload);
  if (failed(res)) throw new Error(res?.message || 'Read failed');
  return res.payload;
}

const pause = () => new Promise((r) => setTimeout(r, PAUSE_MS));

/**
 * Part `home` in its steps, joined; `step` reads one. Null when a step gives nothing: never a part of the pages.
 * A page deleted or another file opened between two steps would shift the pages, so it begins again, twice at most.
 */
export async function readPages(step, again = 2) {
  const pages = [];
  let first;
  for (let from = 0; from !== null;) {
    const read = await step({ part: 'home', from, workMs: WORK_MS });
    if (!read) return null;
    first ??= read;
    if (read.total !== first.total || read.file.id !== first.file.id) return again ? readPages(step, again - 1) : null;
    pages.push(...read.pages);
    from = read.next;
    if (from !== null) await pause();
  }
  return { ...first, pages };
}

async function read() {
  // a change that arrives while the read runs leaves it old (D-5.1-8)
  const at = $dsHomeMarks.get();
  const [file0, page0] = [generation, pageChanges];
  patch({ status: 'loading' });
  try {
    const { file, openPageId, stored, pages } = await readPages(ask);
    const items = [];
    const tops = [];
    let from = 0;
    while (from !== null && file0 === generation) {
      const step = await ask({ part: 'places', from, workMs: WORK_MS });
      items.push(...step.items);
      tops.push(...step.tops);
      from = step.next;
      if (from !== null) await pause();
    }
    if (file0 !== generation) return readHome();
    const before = $dsHome.get();
    const sameFile = before.fileId === null || before.fileId === file.id;
    const session = sameFile ? before.session : null;
    const next = {
      ...before,
      status: 'ready', fileId: file.id, stored, pages, tops, units: unitsOf(items, tops), session,
      // a page change that arrived meanwhile is newer than the page the read started on
      openPageId: page0 === pageChanges ? openPageId : before.openPageId,
      // a notice about one save is over with the next read
      notice: session === null ? null : HOME_TEXTS.sessionOnly,
    };
    readAt = at;
    $dsHome.set({ ...next, home: decide(next) });
  } catch {
    if (file0 !== generation) return readHome();
    patch({ status: 'error' });
  }
  return $dsHome.get();
}

/** The home of the open file, read again when it was never read, something changed since, or `force`. */
export async function readHome({ force = false } = {}) {
  // a read that runs may be older than what a forced one is asked for
  if (force && reading) await reading;
  const state = $dsHome.get();
  if (!force && !reading && state.status === 'ready' && readAt === $dsHomeMarks.get()) return state;
  if (!reading) {
    const run = read().finally(() => { if (reading === run) reading = null; });
    reading = run;
  }
  return reading;
}

/**
 * FR-1.5: saves the user's choice in the file; a file that does not keep it leaves it for the session.
 * `cancelled` is asked once the file is read; `onSend` is called when the choice is on its way.
 */
export async function chooseHome(choice, { cancelled, onSend } = {}) {
  const file0 = generation;
  let state = await readHome();
  if (state.status !== 'ready' || file0 !== generation || cancelled?.()) return state;
  onSend?.();
  const value = storedOf(choice);
  let res;
  try {
    res = await send(ClientQueryType.SAVE_DS_HOME, { fileId: state.fileId, value, expected: state.stored });
  } catch (err) {
    res = { success: false, message: err instanceof Error ? err.message : String(err) };
  }
  if (file0 !== generation) return $dsHome.get();
  const { conflict, fileChanged, readBack } = res.payload ?? {};
  if (!failed(res)) patch({ stored: value, session: null, notice: null });
  else if (readBack) patch({ session: value, notice: HOME_TEXTS.sessionOnly });
  else {
    await readHome({ force: true });
    // an answer that got lost: the file can have the choice all the same
    if (fileChanged || $dsHome.get().stored !== value) {
      patch({ notice: conflict || fileChanged ? res.message : HOME_TEXTS.notSaved });
      return $dsHome.get();
    }
    patch({ session: null, notice: null });
  }
  state = $dsHome.get();
  patch({ home: decide(state) });
  return $dsHome.get();
}

function onMessage(event) {
  if (!isFromPluginHost(event)) return; // PYA VULN-010
  const { type, payload } = event.data ?? {};
  if (type === PluginMessageType.PAGE_CHANGE) {
    pageChanges += 1;
    patch({ openPageId: payload?.pageId ?? null });
  } else if (type === CONTENT_SAVE || (type === PluginMessageType.PROJECT_WRITE && !payload?.comments)) mark();
  else if (type === PluginMessageType.FILE_CHANGE) {
    // another file: nothing read or chosen before is about this one
    if (payload?.event === 'filechange') {
      generation += 1;
      reading = null;
      $dsHome.set(INITIAL);
    }
    mark();
  }
}

if (typeof window !== 'undefined') window.addEventListener('message', onMessage);

export function __setDsHomeTransport(fn) {
  transport = fn;
}

export function resetDsHomeStoreForTests() {
  transport = null;
  reading = null;
  generation += 1;
  $dsHome.set(INITIAL);
  mark();
}
