// Undo session for engine A (QuickJS), SRS-3 FR-5.1, FR-5.2, FR-5.3; plan v2 WP-2.2, 4.5;
// Quint model specs/quint/srs3_hardening.qnt (undoMatchesRun, rollbackSound).
//
// The QuickJS engine runs on the UI side, so the undo block must live in the plugin:
//   SCRIPT_BEGIN { runId, watchdogMs } -> { undoGrouped }
//   SCRIPT_END   { runId, deleteShapeIds? } -> { deleted, deleteFailures, undoGrouped }
//
// Rules (mirrors scriptRunner.js): undoBlockFinish is called EXACTLY once per begun block on
// every path (end, watchdog, superseded by another begin, abandonAll); shape deletion for
// rollback runs AFTER the block is closed, newest first; failures are reported, never thrown.
// deleteShapeIds is in creation order; it is deleted in reverse.
//
// Bundled into plugin.js (SES): no SES-rejected token classes in this file, not even in
// comments or strings.

import { enterOuterUndo, leaveOuterUndo } from '../api10/undoDepth';

const DEFAULT_WATCHDOG_MS = 90000;

let deps = { refs: {}, getPenpot: () => globalThis.penpot };
const sessions = new Map(); // runId -> { blockId, timer }

/** Called once by plugin.js after hardening: private timer refs (globals are deleted). */
export function configureUndoSession(next) {
  deps = {
    refs: (next && next.refs) || {},
    getPenpot: (next && next.getPenpot) || (() => globalThis.penpot),
  };
  sessions.clear();
}

function schedule(fn, ms) {
  const set = deps.refs.setTimeout || (typeof setTimeout === 'function' ? setTimeout : null);
  return set ? set(fn, ms) : null;
}

function cancel(timer) {
  if (timer === null || timer === undefined) return;
  const clear = deps.refs.clearTimeout || (typeof clearTimeout === 'function' ? clearTimeout : null);
  if (clear) clear(timer);
}

/** Close one session's block exactly once. Returns true when the block closed cleanly. */
function closeSession(runId) {
  const s = sessions.get(runId);
  if (!s) return false;
  sessions.delete(runId);
  cancel(s.timer);
  leaveOuterUndo();
  try {
    deps.getPenpot().history.undoBlockFinish(s.blockId);
    return true;
  } catch (err) {
    console.warn('[undoSession] undoBlockFinish failed: ' + (err && err.message));
    return false;
  }
}

export function beginSession({ runId, watchdogMs } = {}) {
  // a second begin (any run, including a repeat of the same id) closes the first
  for (const id of [...sessions.keys()]) closeSession(id);
  let blockId;
  try {
    const history = deps.getPenpot().history;
    if (!history || typeof history.undoBlockBegin !== 'function') return { undoGrouped: false };
    blockId = history.undoBlockBegin();
  } catch (err) {
    console.warn('[undoSession] undoBlockBegin failed: ' + (err && err.message));
    return { undoGrouped: false };
  }
  const ms = Number.isFinite(watchdogMs) && watchdogMs > 0 ? watchdogMs : DEFAULT_WATCHDOG_MS;
  const session = { blockId, timer: null };
  session.timer = schedule(() => {
    // orphaned block (the UI died or never sent SCRIPT_END): close it, once
    if (sessions.get(runId) === session) closeSession(runId);
  }, ms);
  sessions.set(runId, session);
  enterOuterUndo(); // SRS-10 FR-1.3: tools called by the run do not open their own block
  return { undoGrouped: true };
}

function deleteShapes(ids) {
  const deleted = [];
  const deleteFailures = [];
  const penpot = deps.getPenpot();
  const list = Array.isArray(ids) ? [...ids].reverse() : [];
  for (const id of list) {
    try {
      const page = penpot.currentPage;
      const shape = page.getShapeById(id);
      if (!shape) {
        deleted.push(id); // already gone
        continue;
      }
      shape.remove();
      if (page.getShapeById(id)) deleteFailures.push({ id, error: 'shape still exists after remove()' });
      else deleted.push(id);
    } catch (err) {
      deleteFailures.push({ id, error: (err && err.message) || String(err) });
    }
  }
  return { deleted, deleteFailures };
}

export function endSession({ runId, deleteShapeIds } = {}) {
  const known = sessions.has(runId);
  const undoGrouped = known ? closeSession(runId) : false;
  // rollback happens only after the block is closed
  const { deleted, deleteFailures } = deleteShapes(deleteShapeIds);
  return { deleted, deleteFailures, undoGrouped };
}

/** Close every open block (used on teardown). */
export function abandonAll() {
  let closed = 0;
  for (const id of [...sessions.keys()]) if (closeSession(id)) closed += 1;
  return { closed };
}

export const hasSession = (runId) => sessions.has(runId);

export function openSessionCount() {
  return sessions.size;
}
