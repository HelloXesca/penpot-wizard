/**
 * SRS-23 step 3 (FR-2): the index of the project sources, kept in the panel. No DOM, no stores.
 *
 * @typedef {import('./source.js').ProjectSource} ProjectSource
 * Step 4: the open file has up to three records, each with its own dirty flag: 'project' (assets),
 * 'project#screens' and 'project#comments'. A connected library is one record, 'lib:<id>'.
 * @typedef {{ key: string, kind: 'file'|'library', part?: 'screens'|'comments', id: string, name: string }} SourceRef
 *
 * @typedef {object} SourceReader
 * @property {() => SourceRef[]} refs the records of the open file; libraries come by syncLibraries
 * @property {(ref: SourceRef, onProgress?: (p: {done: number, total?: number}) => void, previous?: object) => Promise<ProjectSource>} read
 *   for a part record it gives { pages } or { comments }, with `truncated`, `writing` and `revn` when known
 * @property {() => Promise<number|{revn: number|null, id?: string}|null>} revn a null revn, null or a rejection =
 *   cannot be read
 * @property {() => Promise<{ connected: {id: string, name: string}[], notConnected: {id: string, name: string}[] }>} lists
 * @property {(known: Record<string, string>) => Promise<object>} [check] FR-2.8: the library check (plan 3.2 §2);
 *   only a reader that has it reads libraries
 *
 * Every reply carries the id of the open file: of read() as `id`, of lists() and check() as `file.id`, of
 * revn() as `id`. The index is of one file: a reply with another id drops everything.
 *
 * `unchecked`, `checkedAt` (ms): a library not checked in this turn. `late`: comments past their limit.
 * @typedef {{ key: string, kind: string, part?: string, id: string, unchecked?: true, checkedAt?: number, late?: true,
 *   name: string, phase: 'waiting'|'indexing'|'clean'|'stale'|'failed',
 *   dirty: boolean, indexed: boolean, building: boolean, firstBuildMs?: number, error?: string, retrying?: true,
 *   progress?: {done: number, total?: number} }} SourceState
 * @typedef {{ phase: 'never'|'reading'|'done'|'failed', connected: {id: string, name: string}[],
 *   notConnected: {id: string, name: string}[] }} ListsState
 * @typedef {import('./source.js').ProjectSnapshot & { state: { sources: Record<string, SourceState>, lists: ListsState } }} ProjectView
 */
import { REFUSED } from './readers/comments.js';

export const LIMITS = Object.freeze({
  debounceMs: 150, waitMs: 10000, listsMs: 10000, revnMs: 1000, readMs: 10000, retryMs: [1000, 4000],
  checkMs: 1000, checkReadMs: 10000, commentsMs: 10000, commentsHardMs: 60000, screensReadMs: 60000,
  interestMs: 120000, maxDebounceMs: 5000, checkRounds: 20,
});

const ASSETS = 'project';
const SCREENS = 'project#screens';
const COMMENTS = 'project#comments';
const everything = () => true;
/** Reads at once, for a waiter, of a record that ended dirty because a write was running. */
const WAIT_REREADS = 3;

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
  const waiters = new Set(); // { wants, done }
  let interestAt = -Infinity; // when a turn began or a search wanted the screens
  // FR-2.8: the library check. One run per turn at a time; `epoch` changes with the file.
  let turn = 0;
  let epoch = 0;
  let fileId = null; // of the first reply that gave one, since the last reset
  let running = null; // { turn, epoch, again, promise }
  let recheckedTurn = -1;
  // Lists and checks both give the connected set; an answer asked before the applied one does not count.
  let asked = 0;
  let applied = 0;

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

  /** The file's source is its asset snapshot with the pages and comments of its part records. */
  function withParts(snapshot) {
    const screens = records.get(SCREENS)?.snapshot;
    const comments = records.get(COMMENTS)?.snapshot;
    if (!screens && !comments) return snapshot;
    return {
      ...snapshot,
      ...(screens ? { pages: screens.pages } : {}),
      ...(comments ? { comments: comments.comments } : {}),
      truncated: [...(snapshot.truncated ?? []), ...(screens?.truncated ?? []), ...(comments?.truncated ?? [])],
    };
  }

  /** A new list, so that the tree is built again: after a snapshot or the set of records changed. */
  function assemble() {
    sources = [...records.values()]
      .filter((r) => !r.ref.part && r.snapshot)
      .map((r) => (r.ref.kind === 'file' ? withParts(r.snapshot) : r.snapshot));
  }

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
  function stateOf(r) {
    // A part cannot be searched before the file's assets are read: it then counts as not indexed.
    const hidden = !!r.ref.part && !records.get(ASSETS)?.snapshot;
    return {
      key: r.ref.key,
      kind: r.ref.kind,
      ...(r.ref.part ? { part: r.ref.part } : {}),
      id: r.ref.id,
      name: r.snapshot?.name || r.ref.name,
      phase: phaseOf(r),
      dirty: r.dirty || hidden,
      indexed: !!r.snapshot && !hidden,
      building: r.building,
      ...(r.firstBuildMs === undefined ? {} : { firstBuildMs: r.firstBuildMs }),
      ...(r.failed ? { error: r.failed } : {}),
      ...(r.retrying ? { retrying: true } : {}),
      ...(r.building && r.progress ? { progress: r.progress } : {}),
      ...(r.unchecked ? { unchecked: true } : {}),
      ...(r.checkedAt === undefined ? {} : { checkedAt: r.checkedAt }),
      ...(r.late ? { late: true } : {}),
    };
  }

  function view() {
    cached ??= {
      sources,
      refs: [...records.values()].map((r) => r.ref),
      notRead: [],
      readsLibraries: !!reader.check,
      state: { sources: Object.fromEntries([...records.values()].map((r) => [r.ref.key, stateOf(r)])), lists },
    };
    return cached;
  }

  const wanted = (wants) => [...records.values()].filter((r) => wants(stateOf(r)));
  /** Somebody waits for this record: it gets no debounce (FR-2.11). */
  const waitedFor = (r) => [...waiters].some((w) => w.wants(stateOf(r)));
  const isFresh = (wants = everything) => lists.phase !== 'reading' && wanted(wants).every((r) => !r.dirty && !r.building && !r.unchecked);

  const isLibrary = (r) => r.ref.kind === 'library' && !!reader.check;
  /** A library this request reaches was not checked, or is out of date. */
  const needsCheck = (wants) => wanted(wants).some((r) => isLibrary(r) && (r.unchecked || r.dirty));
  /** The user may not read comments: another read gives the same. */
  const isRefused = (r) => r.ref.part === 'comments' && !r.building && !!r.failed && REFUSED.test(r.failed);
  /**
   * Waiting will not help: all that is left are refused comments, and libraries whose check was
   * already tried again this turn.
   */
  function isStuck(wants) {
    if (lists.phase === 'reading') return false;
    const left = wanted(wants).filter((r) => r.dirty || r.building || r.unchecked);
    return !!left.length && left.every((r) => isRefused(r) || (isLibrary(r) && !running && recheckedTurn === turn));
  }

  function emit() {
    cached = null;
    for (const waiter of [...waiters]) {
      if (isFresh(waiter.wants)) waiter.done(true);
      else if (isStuck(waiter.wants)) waiter.done(false);
    }
    const { state } = view();
    onChange({ sources: Object.values(state.sources), lists: state.lists });
  }

  function cancelTimer(r) {
    if (r.timer !== null) clearTimer(r.timer);
    r.timer = null;
    r.retrying = false;
  }

  /** Screens cost more the larger the file: they wait twice as long as their last read took. */
  const debounceOf = (r) =>
    r.ref.part === 'screens' ? Math.min(limits.maxDebounceMs, Math.max(limits.debounceMs, 2 * (r.lastWorkMs ?? 0))) : limits.debounceMs;
  const readLimit = (r) =>
    r.ref.part === 'screens' ? limits.screensReadMs : r.ref.part === 'comments' ? limits.commentsHardMs : limits.readMs;

  /** An update later: never inside the write that asked for it (FR-2.5). Marks in the meantime join it. */
  function schedule(r, ms = debounceOf(r), retrying = false) {
    // Libraries are read through the check only: at turn start, on waitForFresh and on retry.
    if (!auto || !canRead() || r.building || r.timer !== null || isLibrary(r)) return;
    // Screens are read again only while somebody needs them: a designer who is not chatting pays nothing.
    if (r.ref.part === 'screens' && now() - interestAt > limits.interestMs) return;
    r.retrying = retrying;
    if (!retrying && waitedFor(r)) ms = 0;
    r.timer = setTimer(() => {
      r.timer = null;
      r.retrying = false;
      updateStart(r.ref.key);
    }, ms);
  }

  function updateStart(key) {
    const r = records.get(key);
    if (!r) return Promise.resolve();
    // A library is read through the check only (plan 3.2 Q-4).
    if (isLibrary(r)) return checkLibraries();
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
    r.promise = call(() => reader.read(r.ref, onProgress, r.snapshot ?? undefined), readLimit(r), 'the read').then(
      (snapshot) => {
        if (!current() || otherFile(snapshot.id)) return;
        r.snapshot = snapshot;
        r.lastWorkMs = now() - started;
        assemble();
        // FR-2.5: a change after the start keeps the source dirty. So does a write that was running
        // while the plugin read; the message at its end asks for the next read, not a timer.
        r.dirty = r.touched || !!snapshot.writing;
        r.building = false;
        r.tries = 0;
        r.firstBuildMs ??= now() - started;
        if (!r.dirty) {
          r.rereads = 0;
          delete r.late;
          clearTimer(r.lateTimer);
        }
        if (r.touched) schedule(r);
        else if (r.dirty && waitedFor(r) && (r.rereads ?? 0) < WAIT_REREADS) {
          r.rereads = (r.rereads ?? 0) + 1;
          schedule(r, 0);
        }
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

  /** A change of the file marks its assets and its screens; comments are marked on their own. */
  function markDirty(key = ASSETS) {
    const marked = (key === ASSETS ? [ASSETS, SCREENS] : [key]).map((k) => records.get(k)).filter(Boolean);
    if (!marked.length) return;
    for (const r of marked) {
      r.dirty = true;
      r.touched = true;
      r.tries = 0;
      r.rereads = 0;
      if (r.retrying) cancelTimer(r);
      schedule(r);
    }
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
    const seq = ++asked;
    lists = { phase: 'reading', ...NO_LISTS };
    emit();
    const end = (next, connected) => {
      if (run !== listsRun) return;
      lists = next;
      // Before anybody is told the lists are read: a new library must not be missing then.
      const added = !!reader.check && !!connected && syncFrom(seq, connected);
      emit();
      if (!added) return;
      // A newly connected library is checked now (FR-2.4); a running check may not know it.
      if (running) running.again = true;
      else checkLibraries();
    };
    return call(() => reader.lists(), limits.listsMs, 'the library lists').then(
      (read) => {
        if (run !== listsRun || otherFile(read.file?.id)) return;
        end({ phase: 'done', connected: read.connected, notConnected: read.notConnected }, read.connected);
      },
      () => end({ phase: 'failed', ...NO_LISTS })
    );
  }

  /**
   * One record per connected library, from an answer asked at `seq`. It does not tell the listeners.
   * @returns whether a library is new
   */
  function syncFrom(seq, connected) {
    if (seq < applied) return false;
    applied = seq;
    const keys = new Set(connected.map((l) => `lib:${l.id}`));
    let changed = false;
    let added = false;
    for (const [key, r] of records) {
      if (r.ref.kind !== 'library' || keys.has(key)) continue;
      cancelTimer(r);
      records.delete(key);
      changed = true;
    }
    for (const { id, name } of connected) {
      const key = `lib:${id}`;
      const r = records.get(key);
      if (!r) {
        records.set(key, { ...recordOf({ key, kind: 'library', id, name }), unchecked: true });
        added = true;
      } else if (r.ref.name !== name) r.ref = { ...r.ref, name };
      else continue;
      changed = true;
    }
    if (changed) assemble();
    return added;
  }

  function syncLibraries(connected) {
    syncFrom(++asked, connected);
    emit();
  }

  const libraryRecords = () => [...records.values()].filter((r) => r.ref.kind === 'library');

  /** What one reply says about one library. */
  function applyCheck(r, answer, known, ms) {
    if (answer.same) {
      // Only of the content this check was told about.
      if (!r.snapshot || r.snapshot.hash !== known[r.ref.id]) return;
    } else if (answer.source) {
      r.snapshot = answer.source;
      r.firstBuildMs ??= ms;
    } else {
      if (answer.error) r.failed = String(answer.error);
      return;
    }
    r.dirty = r.touched;
    r.unchecked = false;
    r.checkedAt = now();
    r.failed = null;
  }

  /** One check, repeated while the reply leaves libraries for later or a new one appeared. */
  async function runCheck(me) {
    const stale = () => me.epoch !== epoch || me.turn !== turn;
    const settle = () => libraryRecords().forEach((r) => { r.building = false; });
    const started = now();
    // The limit ends a plugin that always leaves one more for later: what is left stays unchecked.
    for (let more = true, round = 1; more; round += 1) {
      me.again = false;
      const known = {};
      for (const r of libraryRecords()) {
        r.touched = false;
        if (r.snapshot) known[r.ref.id] = r.snapshot.hash;
        else {
          r.building = true;
          r.failed = null;
        }
      }
      const seq = ++asked;
      emit();
      let reply = null;
      let failure = null;
      try {
        reply = await call(() => reader.check(known), limits.checkReadMs, 'the library check');
      } catch (e) {
        failure = message(e);
      }
      // A reply of an older turn, or of another file, says nothing about now. A newer run owns the records.
      if (stale()) break;
      settle();
      if (failure !== null) {
        for (const r of libraryRecords()) if (!r.snapshot) r.failed = failure;
        break;
      }
      if (otherFile(reply.file?.id)) return;
      syncFrom(seq, reply.connected);
      let later = false;
      let got = 0;
      for (const r of libraryRecords()) {
        const answer = reply.libraries[r.ref.id];
        if (!answer) continue;
        if (answer.later) later = true;
        else {
          if (answer.source) got += 1;
          applyCheck(r, answer, known, now() - started);
        }
      }
      if (got) assemble();
      more = ((later && got > 0) || me.again) && round < limits.checkRounds;
    }
    if (running !== me) return;
    running = null;
    settle();
    // FR-2.11: somebody waits for a library that this run left behind: the retry of the turn, at once.
    if (recheckedTurn !== turn && canRead() && [...waiters].some((w) => needsCheck(w.wants))) {
      recheckedTurn = turn;
      checkLibraries();
    } else emit();
  }

  /** FR-2.8: reads the connected libraries again. Calls in the same turn share the running check. */
  function checkLibraries() {
    if (!reader.check || !canRead()) return Promise.resolve();
    if (running && running.turn === turn && running.epoch === epoch) return running.promise;
    const me = { turn, epoch, again: false, promise: null };
    running = me;
    me.promise = runCheck(me);
    return me.promise;
  }

  /**
   * SRS-26 FR-4.6: the user asked to compare again. Every library counts as unchecked until it was read; one that could
   * not be stays so.
   */
  function recheckLibraries() {
    if (!reader.check || !canRead()) return Promise.resolve();
    for (const r of libraryRecords()) r.unchecked = true;
    emit();
    if (running && running.turn === turn && running.epoch === epoch) running.again = true;
    return checkLibraries();
  }

  /**
   * FR-2.9: before every search. A number that differs or cannot be read makes the file dirty. The file
   * id is compared even when no record is watched: another file drops the index.
   */
  async function checkRevn(limitMs = limits.revnMs) {
    if (!canRead()) return;
    const watched = [ASSETS, SCREENS]
      .map((key) => records.get(key))
      .filter((r) => r?.snapshot && !r.building && !r.dirty && (!r.ref.part || r.snapshot.revn !== undefined))
      .map((r) => ({ r, snapshot: r.snapshot }));
    // With nothing watched only the id is of use; at the end of a wait there is no time left to ask.
    if (!watched.length && (fileId === null || limitMs <= 0)) return;
    const at = epoch;
    let read = null;
    try {
      read = await call(() => reader.revn(), limitMs, 'the revision number');
    } catch {
      // cannot be read
    }
    const { revn, id } = read && typeof read === 'object' ? read : { revn: read };
    if (at !== epoch || otherFile(id)) return;
    for (const { r, snapshot } of watched) {
      if (records.get(r.ref.key) !== r || r.snapshot !== snapshot) continue;
      if (revn === null || revn === undefined || revn !== snapshot.revn) markDirty(r.ref.key, 'revn');
    }
  }

  /**
   * The start of a turn. Every library is unchecked from here (D-11). Resolves when the library check
   * is done or after checkMs; it never rejects. A later reply of the same turn still counts (Q-6).
   */
  function beginTurn() {
    turn += 1;
    interestAt = now();
    for (const r of libraryRecords()) if (reader.check) r.unchecked = true;
    // A page that could not be read is tried again.
    if (records.get(SCREENS)?.snapshot?.again) markDirty(SCREENS);
    start();
    refreshLists();
    // C: comments have no signal of their own, so each turn reads them again, without the debounce.
    const comments = records.get(COMMENTS);
    if (comments) {
      delete comments.late;
      markDirty(COMMENTS);
      updateStart(COMMENTS);
      // FR-2.10: past the limit they count as out of date; the read goes on.
      clearTimer(comments.lateTimer);
      comments.lateTimer = setTimer(() => {
        if (records.get(COMMENTS) !== comments || !comments.dirty) return;
        comments.late = true;
        emit();
      }, limits.commentsMs);
    }
    if (!reader.check || !canRead()) return Promise.resolve();
    const done = checkLibraries();
    return new Promise((resolve) => {
      const timer = setTimer(resolve, limits.checkMs);
      const end = () => {
        clearTimer(timer);
        resolve();
      };
      done.then(end, end);
    });
  }

  const noteInterest = (wants) => {
    const screens = records.get(SCREENS);
    if (screens && wants(stateOf(screens))) interestAt = now();
  };

  /** FR-2.11: true when every wanted record is clean and the lists are read, false at the limit. */
  function waitForFresh(limitMs = limits.waitMs, signal, wants = everything) {
    noteInterest(wants);
    if (isFresh(wants)) return Promise.resolve(true);
    if (!canRead() || signal?.aborted) return Promise.resolve(false);
    return new Promise((resolve) => {
      let timer = null;
      const stop = () => done(false); // the user pressed Stop
      const waiter = { wants, done: null };
      const done = (fresh) => {
        clearTimer(timer);
        waiters.delete(waiter);
        signal?.removeEventListener('abort', stop);
        resolve(fresh);
      };
      waiter.done = done;
      signal?.addEventListener('abort', stop);
      timer = setTimer(() => done(false), limitMs);
      waiters.add(waiter);
      // No debounce while somebody waits.
      for (const r of wanted(wants)) {
        r.rereads = 0;
        if (r.dirty && !isLibrary(r)) updateStart(r.ref.key);
      }
      // FR-2.11: a library check that failed or left a library unchecked is tried again, once per turn.
      if (!running && recheckedTurn !== turn && needsCheck(wants)) {
        recheckedTurn = turn;
        checkLibraries();
      } else if (isStuck(wants)) done(false);
    });
  }

  function retry(key) {
    const r = records.get(key);
    if (!r) return;
    r.tries = 0;
    cancelTimer(r);
    updateStart(key);
  }

  /**
   * Whether a reply is of another file than the index; everything is then dropped. Only a reply to a
   * request made since the last reset gets here, so a late reply of the old file cannot reset again
   * and again.
   */
  function otherFile(id) {
    if (!id) return false;
    fileId ??= id;
    if (id === fileId) return false;
    reset();
    return true;
  }

  /** Another file: everything read is dropped, then read again. */
  function reset() {
    fileId = null;
    for (const r of records.values()) cancelTimer(r);
    build();
    epoch += 1;
    running = null;
    applied = ++asked;
    const hadLists = lists.phase !== 'never';
    listsRun += 1;
    lists = { phase: 'never', ...NO_LISTS };
    start();
    if (hadLists) {
      refreshLists();
      checkLibraries();
    }
  }

  async function load({ waitForFresh: wait = false, signal, wants = everything } = {}) {
    // FR-2.11: the limit of the wait holds for all of it, the revision checks included.
    const end = now() + limits.waitMs;
    const left = () => Math.max(0, end - now());
    await checkRevn();
    if (wait && !signal?.aborted) {
      await waitForFresh(left(), signal, wants);
      if (!signal?.aborted) await checkRevn(Math.min(limits.revnMs, left()));
    }
    // A source nobody has asked to build yet (no turn began) is built from now on.
    // Screens left out of date for lack of interest are read again for a search that reaches them.
    noteInterest(wants);
    for (const r of wanted(wants)) if ((!r.snapshot || r.ref.part === 'screens') && r.dirty && !r.failed) schedule(r);
    return view();
  }

  return { start, markDirty, updateStart, checkRevn, beginTurn, checkLibraries, recheckLibraries, syncLibraries, refreshLists, waitForFresh, retry, reset, view, load };
}
