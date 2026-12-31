// SRS-26 FR-1.10, NFR-1: the layers of the mains of this file and of the connected libraries, read in the background in
// short steps and kept for the session. Only their signatures are kept.
import { atom } from 'nanostores';
import { indexForReuse, keptLibraries } from '@/stores/reuseSource';
import { sourceOrder } from '@/projectSearch/tree';
import { WORDS } from '@/projectSearch/status';
import { THIS_FILE } from '@/utils/reuseAssets';
import { partSignature } from '@/utils/reuseParts';
import { ClientQueryType } from '@/types/types';

const WORK_MS = 12;
const PAUSE_MS = 30;
const MAX_LIBRARIES = 10;
export const AGAIN_MS = 30000;

/** libraries: id -> { id, name, status: 'reading'|'done'|'failed', readAt, total, read, noMain, capped, old, mains } */
export const $reuseMains = atom({ libraries: {} });

let deps = { send: null, done: () => {}, isTurn: () => false };
let localKnown = null;
let generation = 0;
let running = null;

/** The transport, what to do when a library was read, and whether an agent turn runs. */
export function configureMains(next) {
  deps = { ...deps, ...next };
}

/** Another file. */
export function resetMains() {
  generation += 1;
  running = null;
  localKnown = null;
  $reuseMains.set({ libraries: {} });
}

export const mainsForReuse = () => $reuseMains.get().libraries;

const put = (id, patch) => {
  const { libraries } = $reuseMains.get();
  $reuseMains.set({ libraries: { ...libraries, [id]: { ...libraries[id], ...patch } } });
};

function sources() {
  const libraries = indexForReuse()?.sources ?? keptLibraries();
  const ordered = libraries.filter((l) => l.id !== localKnown).map((l) => ({ ...l, kind: 'library' })).sort(sourceOrder);
  return [{ id: localKnown, name: THIS_FILE, local: true }, ...ordered.slice(0, MAX_LIBRARIES)];
}

/** D-4.4-9: read now, or keep the old reading. A library the index saw change is read again once it is fresh. */
function wanted(source, force, now) {
  const entry = $reuseMains.get().libraries[source.id];
  if (force || !entry) return true;
  if (source.state === WORDS.stale) entry.dirty = true;
  if (!entry.dirty || source.state || entry.status !== 'done') return false;
  if (!deps.isTurn() && now() - entry.readAt >= AGAIN_MS) return true;
  if (!entry.old) put(source.id, { old: true });
  return false;
}

const toMain = (item, source) => {
  const { id, name, path, set = null, props = null } = item;
  return { id, libraryId: source.id, libraryName: source.name, name, path, set, props, signature: partSignature(item.tree) };
};

async function readLibrary(source, { pause, now, asked }) {
  const before = $reuseMains.get().libraries[source.id];
  // a second reading keeps the old one in use until it ends
  if (before?.status !== 'done') put(source.id, { id: source.id, name: source.name, status: 'reading', read: 0, total: null, mains: [] });
  const mains = [];
  let from = 0;
  let noMain = 0;
  let reply;
  do {
    try {
      const res = await deps.send(ClientQueryType.READ_MAINS, { libraryId: source.local ? null : source.id, from, workMs: WORK_MS });
      reply = res?.success ? res.payload : null;
    } catch {
      reply = null;
    }
    if (asked !== generation) return false;
    if (!reply) {
      put(source.id, { status: 'failed', readAt: now() });
      return true;
    }
    for (const item of reply.items) {
      if (item.noMain) noMain += 1;
      else mains.push(toMain(item, source));
    }
    from = reply.next;
    if (before?.status !== 'done') put(source.id, { read: mains.length + noMain, total: reply.total });
    if (from !== null) await pause();
    if (asked !== generation) return false;
  } while (from !== null);
  put(source.id, {
    id: source.id, name: source.name, status: 'done', readAt: now(), total: reply.total, read: reply.total,
    noMain, capped: reply.capped, old: false, dirty: false, mains,
  });
  return true;
}

/**
 * One run at a time: this file first, then the connected libraries by name. `force`: Check again and Try again.
 * @returns the promise of the run
 */
export function readMains({ localId = localKnown, force = false, pause = () => new Promise((r) => setTimeout(r, PAUSE_MS)), now = Date.now } = {}) {
  localKnown = localId;
  if (!deps.send || !localKnown) return Promise.resolve();
  if (force) for (const [id, entry] of Object.entries($reuseMains.get().libraries)) if (entry.status === 'done') put(id, { old: true });
  // a request during a reading reads once more after it
  if (running) return force ? running.then(() => readMains({ force, pause, now })) : running;
  const asked = generation;
  const run = (async () => {
    for (const source of sources()) {
      if (asked !== generation) return;
      if (!wanted(source, force, now)) continue;
      if (await readLibrary(source, { pause, now, asked })) deps.done();
    }
  })().finally(() => { if (running === run) running = null; });
  running = run;
  return run;
}
