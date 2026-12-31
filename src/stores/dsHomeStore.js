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

let transport = null;
let marks = 1; // counts the change signals
let readAt = 0; // the count the shown read started at
let reading = null; // the read that runs

const send = (type, payload) => (transport ?? sendMessageToPlugin)(type, { ...payload, fromPanel: true });
const patch = (p) => $dsHome.set({ ...$dsHome.get(), ...p });
const failed = (res) => !res?.success || !!res.payload?.pluginUnavailable;

const decide = ({ session, stored, pages, units, tops }) => decideHome({ stored: session ?? stored, pages, units, tops });

async function ask(payload) {
  const res = await send(ClientQueryType.READ_DS, payload);
  if (failed(res)) throw new Error(res?.message || 'Read failed');
  return res.payload;
}

async function read() {
  // a change that arrives while the read runs leaves it old (D-5.1-8)
  const at = marks;
  patch({ status: 'loading' });
  try {
    const { file, openPageId, stored, pages } = await ask({ part: 'home' });
    const items = [];
    const tops = [];
    let from = 0;
    while (from !== null) {
      const step = await ask({ part: 'places', from, workMs: WORK_MS });
      items.push(...step.items);
      tops.push(...step.tops);
      from = step.next;
      if (from !== null) await new Promise((r) => setTimeout(r, PAUSE_MS));
    }
    const before = $dsHome.get();
    const sameFile = before.fileId === null || before.fileId === file.id;
    const next = {
      ...before,
      status: 'ready', fileId: file.id, openPageId, stored, pages, tops, units: unitsOf(items, tops),
      session: sameFile ? before.session : null,
      notice: sameFile ? before.notice : null,
    };
    readAt = at;
    $dsHome.set({ ...next, home: decide(next) });
  } catch {
    patch({ status: 'error' });
  }
  return $dsHome.get();
}

/** The home of the open file, read again when it was never read, something changed since, or `force`. */
export async function readHome({ force = false } = {}) {
  const state = $dsHome.get();
  if (!force && !reading && state.status === 'ready' && readAt === marks) return state;
  reading ??= read().finally(() => { reading = null; });
  return reading;
}

/** FR-1.5: saves the user's choice in the file; a file that does not keep it leaves it for the session. */
export async function chooseHome(choice) {
  let state = await readHome();
  if (state.status !== 'ready') return state;
  const value = storedOf(choice);
  let res;
  try {
    res = await send(ClientQueryType.SAVE_DS_HOME, { fileId: state.fileId, value, expected: state.stored });
  } catch (err) {
    res = { success: false, message: err instanceof Error ? err.message : String(err) };
  }
  if (!failed(res)) patch({ stored: value, session: null, notice: null });
  else if (res.payload?.conflict || res.payload?.fileChanged) {
    state = await readHome({ force: true });
    patch({ notice: res.message });
    return $dsHome.get();
  } else patch({ session: value, notice: HOME_TEXTS.sessionOnly });
  patch({ home: decide($dsHome.get()) });
  return $dsHome.get();
}

function onMessage(event) {
  if (!isFromPluginHost(event)) return; // PYA VULN-010
  const { type, payload } = event.data ?? {};
  if (type === PluginMessageType.PAGE_CHANGE) patch({ openPageId: payload?.pageId ?? null });
  else if (type === CONTENT_SAVE || (type === PluginMessageType.PROJECT_WRITE && !payload?.comments)) marks += 1;
  else if (type === PluginMessageType.FILE_CHANGE) {
    marks += 1;
    // another file: nothing read or chosen before is about this one
    if (payload?.event === 'filechange') $dsHome.set(INITIAL);
  }
}

if (typeof window !== 'undefined') window.addEventListener('message', onMessage);

export function __setDsHomeTransport(fn) {
  transport = fn;
}

export function resetDsHomeStoreForTests() {
  transport = null;
  reading = null;
  marks += 1;
  $dsHome.set(INITIAL);
}
