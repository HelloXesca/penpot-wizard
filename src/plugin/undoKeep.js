// SRS-3 FR-5.5: Penpot closes an undo block by itself 20 s after the last one begun (2.20.2,
// workspace/undo.cljs), and each write after that is its own undo step. While a block of ours is open, an empty
// one is begun and finished every few seconds: the begin restarts Penpot's clock, and the finish adds no step.
// This rests on how Penpot behaves, not on its API. If that changes, the beat does nothing.
//
// Closing the plugin stops the beat: Penpot clears the timers of a plugin it closes.
//
// Bundled into plugin.js (SES): no SES-rejected token classes in this file.

export const BEAT_MS = 5000;
/** After this we finish the block ourselves: a call that never settles must not take in the user's work for ever. */
export const HOLD_MAX_MS = 120000;

let refs = {};
const holds = new Map(); // id -> { history, block, until }
let timer = null;
let tell = null;
let told = false;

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

/** plugin.js, after hardening: the private timer references (the globals are deleted), and `tell(held)`. */
export function configureUndoKeep(next) {
  refs = next?.refs || {};
  tell = next?.tell || null;
  told = false;
}

const set = (fn, ms) => (refs.setTimeout || (typeof setTimeout === 'function' ? setTimeout : null))?.(fn, ms) ?? null;
const clear = (t) => (refs.clearTimeout || (typeof clearTimeout === 'function' ? clearTimeout : null))?.(t);

function stop() {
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
  } catch (err) {
    console.warn('[undoKeep] stopped: ' + (err && err.message));
    stop();
    return;
  }
  timer = set(beat, BEAT_MS);
}

/**
 * Call after `undoBlockBegin`; call the returned function before `undoBlockFinish` (again does nothing).
 * `history` is the Penpot history the block was begun on, `block` what the begin returned.
 */
export function keepUndoOpen(history, block, maxMs = HOLD_MAX_MS) {
  const id = Symbol('undo');
  holds.set(id, { history, block, until: Date.now() + maxMs });
  if (timer === null) timer = set(beat, BEAT_MS);
  say(true);
  return () => {
    holds.delete(id);
    if (!holds.size) stop();
  };
}
