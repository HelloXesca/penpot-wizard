// SRS-3 FR-5.5: Penpot closes an undo block by itself 20 s after the last one begun (2.20.2,
// workspace/undo.cljs), and each write after that is its own undo step. While a block of ours is open, an empty
// one is begun and finished every few seconds: the begin restarts Penpot's clock, and the finish adds no step.
// This rests on how Penpot behaves, not on its API. If that changes, the beat does nothing.
//
// Closing the plugin stops the beat: Penpot clears the timers of a plugin it closes.
//
// SRS-37 FR-5.3: a stopped plugin cannot close its block, Penpot frees it 21 to 24 s after the last one begun. So
// while a block of ours is open a mark with that time is kept in the plugin's browser storage, per tab and file. A
// plugin that starts and finds a young mark has the panel hold its writes until the block is free.
//
// Bundled into plugin.js (SES): no SES-rejected token classes in this file.

export const BEAT_MS = 5000;
/** After this we finish the block ourselves: a call that never settles must not take in the user's work for ever. */
export const HOLD_MAX_MS = 120000;
export const CUT_WAIT_MS = 25000;
const STALE_MS = 600000; // a live tab refreshes its mark every BEAT_MS
const PREFIX = 'cut/';

let refs = {};
const holds = new Map(); // id -> { history, block, until }
let timer = null;
let tell = null;
let told = false;
let store = null;
let keyOf = null;
let marked = null; // the key written, kept so that the same one is removed

/** FR-5.6: the panel hears when the first block is held and when none is. */
function say(held) {
  if (held === told) return;
  told = held;
  try {
    tell?.(held);
  } catch {
    // the panel is gone
  }
}

// Storage that refuses or is full: no mark, and no wait after a cut run
function mark() {
  try {
    if (!store) return;
    marked ??= keyOf();
    store.setItem(marked, String(Date.now()));
  } catch {
    // no mark
  }
}

function unmark() {
  try {
    if (marked !== null) store.removeItem(marked);
  } catch {
    // it ages by itself
  }
  marked = null;
}

/** For a block begun elsewhere while one of ours is held: it restarts Penpot's clock too. */
export function undoBegun() {
  if (holds.size) mark();
}

/** Once at the start: how long the writes must wait for a block that a stopped plugin of this tab left. */
export function cutRunWait() {
  try {
    if (!store) return 0;
    const now = Date.now();
    const own = keyOf();
    for (const key of [...store.getKeys()]) {
      if (key === own || !key.startsWith(PREFIX)) continue;
      if (!(Math.abs(now - Number(store.getItem(key))) < STALE_MS)) store.removeItem(key);
    }
    const value = store.getItem(own);
    if (value === null || value === undefined) return 0;
    // A young mark stays: a second reload during the wait must find it
    const age = now - Number(value);
    if (age >= CUT_WAIT_MS) {
      store.removeItem(own);
      return 0;
    }
    if (age >= 0) return CUT_WAIT_MS - age;
    store.setItem(own, String(now)); // a clock set back, or a broken value
    return CUT_WAIT_MS;
  } catch {
    return 0;
  }
}

/**
 * plugin.js, after hardening: the private timer references (the globals are deleted), `tell(held)`, and for the mark
 * of FR-5.3 a `store` (as penpot.localStorage) and `key()`.
 */
export function configureUndoKeep(next) {
  refs = next?.refs || {};
  tell = next?.tell || null;
  told = false;
  store = next?.store || null;
  keyOf = next?.key || null;
  marked = null;
}

const set = (fn, ms) => (refs.setTimeout || (typeof setTimeout === 'function' ? setTimeout : null))?.(fn, ms) ?? null;
const clear = (t) => (refs.clearTimeout || (typeof clearTimeout === 'function' ? clearTimeout : null))?.(t);

/** `clean`: our blocks are finished. If not, Penpot may still hold one, and the mark stays. */
function stop(clean = true) {
  if (clean) unmark();
  else marked = null;
  holds.clear();
  if (timer !== null) clear(timer);
  timer = null;
  say(false);
}

function beat() {
  timer = null;
  // Not left to Penpot: the beats of later blocks would keep it alive. Its owner may finish it again: no harm.
  for (const [id, { history, block, until }] of holds) {
    if (Date.now() < until) continue;
    holds.delete(id);
    try {
      history.undoBlockFinish(block);
    } catch (err) {
      console.warn('[undoKeep] could not finish a block: ' + (err && err.message));
    }
  }
  if (!holds.size) {
    stop();
    return;
  }
  try {
    const { history } = holds.values().next().value;
    history.undoBlockFinish(history.undoBlockBegin());
    mark();
  } catch (err) {
    console.warn('[undoKeep] stopped: ' + (err && err.message));
    stop(false);
    return;
  }
  timer = set(beat, BEAT_MS);
}

/**
 * Call after `undoBlockBegin`; call the returned function when the block is finished, or just before (again does
 * nothing). With `false`, the finish failed: the beat stops as ever, and the mark stays (SRS-45 FR-3.2).
 * `history` is the Penpot history the block was begun on, `block` what the begin returned.
 */
export function keepUndoOpen(history, block, maxMs = HOLD_MAX_MS) {
  const id = Symbol('undo');
  holds.set(id, { history, block, until: Date.now() + maxMs });
  mark();
  if (timer === null) timer = set(beat, BEAT_MS);
  say(true);
  return (finished) => {
    holds.delete(id);
    if (!holds.size) stop(finished !== false);
  };
}
