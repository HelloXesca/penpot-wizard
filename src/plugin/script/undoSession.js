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
import { keepUndoOpen } from '../undoKeep';
import { madeBy, removeOwn, wrappersOf, stillThere, LEFT } from '../api10/ownShapes';
import { addOwn, endOwn, ownList } from './protected';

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
  let finished = false;
  try {
    deps.getPenpot().history.undoBlockFinish(s.blockId);
    finished = true;
  } catch (err) {
    console.warn('[undoSession] undoBlockFinish failed: ' + (err && err.message));
  } finally {
    // SRS-45 FR-3.2: the mark goes only with the block. `finally`: after a close `console` is gone too
    s.release?.(finished);
  }
  return finished;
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
  const session = { blockId, timer: null, inner: new Set(), wrappers: new Set(), own: ownList() };
  session.timer = schedule(() => {
    // orphaned block (the UI died or never sent SCRIPT_END): close it, once
    if (sessions.get(runId) !== session) return;
    closeSession(runId);
    endOwn(); // SRS-38 FR-1.4: no SCRIPT_END will end this run
  }, ms);
  session.release = keepUndoOpen(deps.getPenpot().history, blockId, ms);
  sessions.set(runId, session);
  enterOuterUndo(); // SRS-10 FR-1.3: tools called by the run do not open their own block
  return { undoGrouped: true };
}

/** What an api.* call of this run made besides the ids it returns as created. Only the run's own calls. */
export function noteMade({ runId, type, input, payload } = {}) {
  const session = sessions.get(runId);
  if (!session) return;
  addOwn(payload?.madeIds, session.own);
  for (const id of madeBy(type, input, payload)) session.inner.add(id);
  for (const id of wrappersOf(type, input, payload)) session.wrappers.add(id);
}

// SRS-3 FR-5.4, as in the plugin engine. Without the session (the watchdog closed it) only the
// ids to delete count as the script's own.
function deleteShapes(ids, { inner = [], wrappers = [] } = {}) {
  const deleted = [];
  const deleteFailures = [];
  const ungrouped = [];
  const list = Array.isArray(ids) ? [...ids].reverse() : [];
  let why;
  const remove = removeOwn(deps.getPenpot(), new Set([...list, ...inner]), new Set(), (text) => { why = text; }, ungrouped);
  for (const id of list) {
    why = 'shape still exists after remove()';
    try {
      if (remove(id)) deleted.push(id);
      else deleteFailures.push({ id, error: why });
    } catch (err) {
      deleteFailures.push({ id, error: (err && err.message) || String(err) });
    }
  }
  for (const id of Array.isArray(ids) ? stillThere(deps.getPenpot(), wrappers) : []) {
    if (!deleteFailures.some((f) => f.id === id)) deleteFailures.push({ id, error: 'rollback kept ' + id + ' (' + LEFT + ')' });
  }
  return { deleted, deleteFailures, ...(ungrouped.length ? { ungrouped } : {}) };
}

/** The ids that tools made in this run beside the ledger, also the layers inside an import or a clone. */
export const madeInside = (runId) => [...(sessions.get(runId)?.inner ?? [])];

export function endSession({ runId, deleteShapeIds } = {}) {
  const session = sessions.get(runId);
  const undoGrouped = session ? closeSession(runId) : false;
  // rollback happens only after the block is closed
  return { ...deleteShapes(deleteShapeIds, session), undoGrouped };
}

/** Close every open block (used on teardown). */
export function abandonAll() {
  let closed = 0;
  for (const id of [...sessions.keys()]) if (closeSession(id)) closed += 1;
  endOwn();
  return { closed };
}

export const hasSession = (runId) => sessions.has(runId);

export function openSessionCount() {
  return sessions.size;
}
