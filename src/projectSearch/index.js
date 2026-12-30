/**
 * SRS-23 step 3 (FR-2): the index of the project sources, kept in the panel. No DOM, no stores.
 *
 * @typedef {import('./source.js').ProjectSource} ProjectSource
 * @typedef {{ key: string, kind: 'file'|'library', id: string, name: string }} SourceRef
 *
 * @typedef {object} SourceReader step 4 adds library refs and `check`; nothing else changes
 * @property {() => SourceRef[]} refs step 3: [{ key: 'project', kind: 'file', id: '', name: '' }]
 * @property {(ref: SourceRef, onProgress?: (p: {done: number, total?: number}) => void) => Promise<ProjectSource>} read
 * @property {() => Promise<number|{revn: number, id?: string}|null>} revn null or a rejection = cannot be read;
 *   with an id, another file than the one indexed is told apart
 * @property {() => Promise<{ connected: {id: string, name: string}[], notConnected: {id: string, name: string}[] }>} lists
 * @property {(ref: SourceRef) => Promise<'same'|'changed'>} [check] FR-2.8, step 4
 *
 * @typedef {{ key: string, kind: string, name: string, phase: 'waiting'|'indexing'|'clean'|'stale'|'failed',
 *   dirty: boolean, indexed: boolean, building: boolean, firstBuildMs?: number, error?: string, retrying?: true,
 *   progress?: {done: number, total?: number} }} SourceState
 * @typedef {{ phase: 'never'|'reading'|'done'|'failed', connected: {id: string, name: string}[],
 *   notConnected: {id: string, name: string}[] }} ListsState
 * @typedef {import('./source.js').ProjectSnapshot & { state: { sources: Record<string, SourceState>, lists: ListsState } }} ProjectView
 */
export const LIMITS = Object.freeze({ debounceMs: 150, waitMs: 10000, listsMs: 10000, revnMs: 1000, readMs: 10000, retryMs: [1000, 4000] });

const NO_LISTS = Object.freeze({ connected: Object.freeze([]), notConnected: Object.freeze([]) });
const message = (e) => (e instanceof Error ? e.message : String(e));

/**
 * @param {{ reader: SourceReader, canRead?: () => boolean, now?: () => number, setTimer?: Function, clearTimer?: Function,
 *   auto?: boolean, onChange?: (state: { sources: SourceState[], lists: ListsState }) => void, limits?: typeof LIMITS }} deps
 *   with `auto: false` nothing is scheduled: the caller runs updateStart itself
 */
export function createProjectIndex({
  reader,
  canRead = () => true,
  now = Date.now,
  setTimer = (f, ms) => setTimeout(f, ms),
  clearTimer = (id) => clearTimeout(id),
  auto = true,
  onChange = () => {},
  limits = LIMITS,
}) {
  let records = new Map();
  let lists = { phase: 'never', ...NO_LISTS };
  let listsRun = 0;
  let cached = null; // the view, replaced only when something changes
  let sources = []; // the snapshots; the same array until one of them is replaced (tree.js caches on it)
  const waiters = new Set();

  const recordOf = (ref) => ({
    ref,
    snapshot: null,
    dirty: true,
    building: false,
    touched: false,
    failed: null,
    tries: 0,
    promise: null,
    timer: null,
    retrying: false,
  });
  const build = () => {
    records = new Map(reader.refs().map((ref) => [ref.key, recordOf(ref)]));
    sources = [];
  };
  build();

  /** `work` within `ms`, on the injected timers. */
  function within(work, ms, what) {
    return new Promise((resolve, reject) => {
      const timer = setTimer(() => reject(new Error(`${what} took more than ${ms} ms`)), ms);
      Promise.resolve(work).then(
        (v) => {
          clearTimer(timer);
          resolve(v);
        },
        (e) => {
          clearTimer(timer);
          reject(e);
        }
      );
    });
  }
  /** As `within`, for a call that may also throw at once. It is made now, not later. */
  function call(f, ms, what) {
    let work;
    try {
      work = f();
    } catch (e) {
      work = Promise.reject(e);
    }
    return within(work, ms, what);
  }

  const phaseOf = (r) => {
    if (r.building) return 'indexing';
    if (r.failed) return 'failed';
    if (!r.snapshot) return 'waiting';
    return r.dirty ? 'stale' : 'clean';
  };
  const stateOf = (r) => ({
    key: r.ref.key,
    kind: r.ref.kind,
    name: r.snapshot?.name || r.ref.name,
    phase: phaseOf(r),
    dirty: r.dirty,
    indexed: !!r.snapshot,
    building: r.building,
    ...(r.firstBuildMs === undefined ? {} : { firstBuildMs: r.firstBuildMs }),
    ...(r.failed ? { error: r.failed } : {}),
    ...(r.retrying ? { retrying: true } : {}),
    ...(r.building && r.progress ? { progress: r.progress } : {}),
  });

  function view() {
    cached ??= {
      sources,
      notRead: [],
      state: { sources: Object.fromEntries([...records.values()].map((r) => [r.ref.key, stateOf(r)])), lists },
    };
    return cached;
  }

  const isFresh = () => lists.phase !== 'reading' && [...records.values()].every((r) => !r.dirty && !r.building);

  function emit() {
    cached = null;
    if (waiters.size && isFresh()) for (const done of [...waiters]) done(true);
    const { state } = view();
    onChange({ sources: Object.values(state.sources), lists: state.lists });
  }

  function cancelTimer(r) {
    if (r.timer !== null) clearTimer(r.timer);
    r.timer = null;
    r.retrying = false;
  }

  /** An update later: never inside the write that asked for it (FR-2.5). Marks in the meantime join it. */
  function schedule(r, ms = limits.debounceMs, retrying = false) {
    if (!auto || !canRead() || r.building || r.timer !== null) return;
    r.retrying = retrying;
    r.timer = setTimer(() => {
      r.timer = null;
      r.retrying = false;
      updateStart(r.ref.key);
    }, ms);
  }

  function updateStart(key) {
    const r = records.get(key);
    if (!r) return Promise.resolve();
    if (r.building) return r.promise;
    if (!canRead()) return Promise.resolve();
    cancelTimer(r);
    r.building = true;
    r.touched = false;
    r.failed = null;
    r.progress = undefined;
    const started = now();
    const current = () => records.get(key) === r;
    const onProgress = (progress) => {
      if (!current() || !r.building) return;
      r.progress = progress;
      emit();
    };
    r.promise = call(() => reader.read(r.ref, onProgress), limits.readMs, 'the read').then(
      (snapshot) => {
        if (!current()) return;
        r.snapshot = snapshot;
        sources = [...records.values()].map((x) => x.snapshot).filter(Boolean);
        // FR-2.5: a change after the start keeps the source dirty. So does a write that was running
        // while the plugin read; the message at its end asks for the next read, not a timer.
        r.dirty = r.touched || !!snapshot.writing;
        r.building = false;
        r.tries = 0;
        r.firstBuildMs ??= now() - started;
        if (r.touched) schedule(r);
        emit();
      },
      (e) => {
        if (!current()) return;
        r.building = false;
        r.dirty = true;
        r.failed = message(e);
        if (r.tries < limits.retryMs.length) schedule(r, limits.retryMs[r.tries++], true);
        emit();
      }
    );
    emit();
    return r.promise;
  }

  function markDirty(key = 'project') {
    const r = records.get(key);
    if (!r) return;
    r.dirty = true;
    r.touched = true;
    r.tries = 0;
    if (r.retrying) cancelTimer(r);
    schedule(r);
    emit();
  }

  function start() {
    for (const r of records.values()) {
      if (!r.dirty || r.building) continue;
      r.tries = 0;
      if (r.retrying) cancelTimer(r);
      schedule(r);
    }
    emit();
  }

  /** FR-2.10, the lists half: in the background, so a search meanwhile says "still being read". */
  function refreshLists() {
    if (!canRead()) return Promise.resolve();
    const run = ++listsRun;
    lists = { phase: 'reading', ...NO_LISTS };
    emit();
    const end = (next) => {
      if (run !== listsRun) return;
      lists = next;
      emit();
    };
    return call(() => reader.lists(), limits.listsMs, 'the library lists').then(
      (read) => end({ phase: 'done', connected: read.connected, notConnected: read.notConnected }),
      () => end({ phase: 'failed', ...NO_LISTS })
    );
  }

  /**
   * FR-2.9: before every search. A number that differs or cannot be read makes the file dirty; another
   * file id drops the index.
   */
  async function checkRevn(limitMs = limits.revnMs) {
    const r = records.get('project');
    if (!r?.snapshot || r.building || r.dirty || !canRead()) return;
    const { snapshot } = r;
    let read = null;
    try {
      read = await call(() => reader.revn(), limitMs, 'the revision number');
    } catch {
      // cannot be read
    }
    if (records.get('project') !== r || r.snapshot !== snapshot) return;
    const { revn, id } = read && typeof read === 'object' ? read : { revn: read };
    if (id !== undefined && snapshot.id !== undefined && id !== snapshot.id) return reset();
    if (revn === null || revn === undefined || revn !== snapshot.revn) markDirty('project', 'revn');
  }

  function beginTurn() {
    start();
    refreshLists();
    // Step 4: the check of each library with reader.check, within 1 s (FR-2.8), starts here.
  }

  /** FR-2.11: true when every source is clean and the lists are read, false at the limit. */
  function waitForFresh(limitMs = limits.waitMs, signal) {
    if (isFresh()) return Promise.resolve(true);
    if (!canRead() || signal?.aborted) return Promise.resolve(false);
    return new Promise((resolve) => {
      let timer = null;
      const stop = () => done(false); // the user pressed Stop
      const done = (fresh) => {
        clearTimer(timer);
        waiters.delete(done);
        signal?.removeEventListener('abort', stop);
        resolve(fresh);
      };
      signal?.addEventListener('abort', stop);
      timer = setTimer(() => done(false), limitMs);
      waiters.add(done);
      // No debounce while somebody waits.
      for (const r of records.values()) if (r.dirty) updateStart(r.ref.key);
      // Step 4: libraries that were not checked in time are checked again here, once per turn.
    });
  }

  function retry(key) {
    const r = records.get(key);
    if (!r) return;
    r.tries = 0;
    cancelTimer(r);
    updateStart(key);
  }

  /** Another file: everything read is dropped, then read again. */
  function reset() {
    for (const r of records.values()) cancelTimer(r);
    build();
    const hadLists = lists.phase !== 'never';
    listsRun += 1;
    lists = { phase: 'never', ...NO_LISTS };
    start();
    if (hadLists) refreshLists();
  }

  async function load({ waitForFresh: wait = false, signal } = {}) {
    // FR-2.11: the limit of the wait holds for all of it, the revision checks included.
    const end = now() + limits.waitMs;
    const left = () => Math.max(0, end - now());
    await checkRevn();
    if (wait && !signal?.aborted) {
      await waitForFresh(left(), signal);
      if (!signal?.aborted) await checkRevn(Math.min(limits.revnMs, left()));
    }
    // A source nobody has asked to build yet (no turn began) is built from now on.
    for (const r of records.values()) if (!r.snapshot && !r.failed) schedule(r);
    return view();
  }

  return { start, markDirty, updateStart, checkRevn, beginTurn, refreshLists, waitForFresh, retry, reset, view, load };
}
