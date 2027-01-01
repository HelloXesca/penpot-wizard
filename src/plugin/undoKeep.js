// SRS-3 FR-5.5: Penpot closes an undo block by itself 20 s after the last one begun (2.20.2,
// workspace/undo.cljs), and each write after that is its own undo step. While a block of ours is open, an empty
// one is begun and finished every few seconds: the begin restarts Penpot's clock, and the finish adds no step.
// This rests on how Penpot behaves, not on its API. If that changes, the beat does nothing.
//
// Closing the plugin stops the beat: Penpot clears the timers of a plugin it closes.
//
// Bundled into plugin.js (SES): no SES-rejected token classes in this file.

export const BEAT_MS = 5000;
/** After this a block is left to Penpot: one that is never finished must not take in the user's work for ever. */
export const HOLD_MAX_MS = 120000;

let refs = {};
const holds = new Map(); // id -> the time after which it is not kept
let timer = null;

/** plugin.js, after hardening: the private timer references (the globals are deleted). */
export function configureUndoKeep(next) {
  refs = next?.refs || {};
}

const set = (fn, ms) => (refs.setTimeout || (typeof setTimeout === 'function' ? setTimeout : null))?.(fn, ms) ?? null;
const clear = (t) => (refs.clearTimeout || (typeof clearTimeout === 'function' ? clearTimeout : null))?.(t);

function stop() {
  holds.clear();
  if (timer !== null) clear(timer);
  timer = null;
}

function beat(getHistory) {
  timer = null;
  for (const [id, until] of holds) if (Date.now() >= until) holds.delete(id);
  if (!holds.size) return;
  try {
    const history = getHistory();
    history.undoBlockFinish(history.undoBlockBegin());
  } catch (err) {
    console.warn('[undoKeep] stopped: ' + (err && err.message));
    stop();
    return;
  }
  timer = set(() => beat(getHistory), BEAT_MS);
}

/**
 * Call after `undoBlockBegin`; call the returned function before `undoBlockFinish` (again does nothing).
 * `history` is the Penpot history the block was begun on.
 */
export function keepUndoOpen(history, maxMs = HOLD_MAX_MS) {
  const id = Symbol('undo');
  holds.set(id, Date.now() + maxMs);
  if (timer === null) timer = set(() => beat(() => history), BEAT_MS);
  return () => {
    holds.delete(id);
    if (!holds.size) stop();
  };
}
