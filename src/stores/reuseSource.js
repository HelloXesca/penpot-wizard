// SRS-26 FR-1.10: the connected libraries' colours come from the SRS-23 index when it can read, else from the lint read.
import { $projectIndex, projectIndex, privacyShown } from '@/stores/projectIndexStore';
import { projectSearchOn } from '@/projectSearch/switch';
import { WORDS } from '@/projectSearch/status';

/** Reads which libraries are connected again: Penpot says nothing when the user connects or disconnects one. */
export const refreshLibraryLists = () => projectIndex.refreshLists();

/** SRS-26 FR-4.6: the index reads the connected libraries again. */
export const recheckLibraries = () => projectIndex.recheckLibraries();

/** The index as reuseAssets takes it, or null when the lint read must give the libraries itself. */
export function indexForReuse() {
  if (!projectSearchOn() || !privacyShown()) return null;
  const view = projectIndex.view();
  const { lists, sources: states = {} } = view.state ?? {};
  if (lists?.phase !== 'done') return null;
  const own = view.sources.find((s) => s.kind === 'file')?.id;
  const sources = lists.connected.filter((l) => l.id !== own).map(({ id, name }) => {
    const snapshot = view.sources.find((s) => s.kind === 'library' && s.id === id);
    const state = states[`lib:${id}`];
    let word = null;
    if (!snapshot || !state?.indexed) word = state?.phase === 'failed' ? WORDS.commentsFailed : WORDS.indexing;
    else if (state.dirty || state.unchecked) word = WORDS.stale;
    return { id, name, state: word, colours: snapshot?.assets?.colors ?? [], typographies: snapshot?.assets?.typographies ?? [] };
  });
  return { usable: true, sources, notConnected: lists.notConnected.filter((l) => l.id !== own).map(({ name }) => ({ name })) };
}

// Without the index the plugin reads up to 10 libraries of 500 colours in one go, so they are read once and kept: until
// Check again, a fix that found its asset changed, or another file. A library connected meanwhile is seen then.
let libraries = null;
let generation = 0; // a read under way when the libraries were forgotten is of the old file
export const keptLibraries = () => libraries ?? [];
export const forgetLibraries = () => { libraries = null; generation += 1; };

/** What the lint client needs to compare with: the index, or the libraries kept from a read, or a new read. */
export function reuseDeps() {
  const index = indexForReuse();
  const asked = generation;
  return {
    index,
    needsLibraries: index === null && libraries === null,
    libraries: index === null ? libraries : null,
    keep: (read) => { if (asked === generation) libraries = read; },
  };
}

export const INDEX_LINT_MS = 3000;

/** Calls `onChange` when what R-1 takes from the index changed, at most every INDEX_LINT_MS. A lint changes no index. */
export function watchReuseIndex(onChange, { read = indexForReuse, store = $projectIndex } = {}) {
  const signature = () => JSON.stringify(read());
  let last = signature();
  let timer = null;
  let since = -Infinity;
  const check = () => {
    timer = null;
    const now = signature();
    if (now === last) return;
    last = now;
    since = Date.now();
    onChange();
  };
  const stop = store.listen(() => {
    if (timer !== null) return;
    const wait = since + INDEX_LINT_MS - Date.now();
    if (wait > 0) timer = setTimeout(check, wait);
    else check();
  });
  return () => {
    stop();
    if (timer !== null) clearTimeout(timer);
  };
}
