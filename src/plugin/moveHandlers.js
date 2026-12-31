// SRS-25 FR-5: the run of a move, one unit per message so that Stop, a page change and a turn take effect between two.
// Only the panel sends these, after the user's click. MOVE_BEGIN saves a version and gives the id that MOVE_UNIT needs.
import { ClientQueryType as T } from '../types/types';
import { relocationBuilt } from '../utils/relocationSwitch';
import { fail, findShapeAnywhere, ok, pp } from './api10/common';
import { outerUndoOpen } from './api10/undoDepth';
import { handleSaveVersion } from './api10/versions';
import { runCheckedWrites } from './checkedWrite';
import { handleDrawShape } from './drawHandlers/shapeHandlers';
import { readRecord } from './dsReads';
import { fixRunning, setMoveProbe } from './fixHandlers';
import { waitForLayout } from './layoutWait';
import { clearRecord, errorKeys, growsBound, isCopyIn, moveUnit } from './moveKind';
import { logged } from './moveLog';
import { tried } from './moveTry';

const OTHER_MS = 120000; // FR-5.16, a placeholder
const QUIET_MS = 30000; // a panel that died must not hold the fixes for ever; no timer, a time stamp
let run = null; // { id, errors, at }
let inFlight = false; // a unit is between its write and its check

export const moveRunning = () => !!run && Date.now() - run.at < QUIET_MS;
export const resetMove = () => {
  run = null;
  inFlight = false;
};
setMoveProbe(moveRunning);

const refuse = (reason) => fail(reason, { reason });
// SRS-25 §9.4: while relocation is switched off nothing starts and nothing is written
const off = () => !relocationBuilt() && 'off';
// a script run or an open session would put the move into its own undo step
const busy = (ctx) => (ctx.turn().active && 'turn') || (fixRunning() && 'fix') || (outerUndoOpen() && 'script') || null;

async function begin({ label, finish }, ctx) {
  const why = off() || busy(ctx) || (moveRunning() && 'busy');
  if (why) return refuse(why);
  const record = readRecord();
  if (record && record.by !== pp().currentUser?.sessionId && Date.now() - record.at < OTHER_MS) return refuse('other');
  if (record && record.c !== finish) return refuse('record');
  // taken before the wait: a second run must not start meanwhile
  const mine = { id: `move-${Date.now()}`, at: Date.now() };
  run = mine;
  try {
    const saved = await handleSaveVersion({ label });
    if (!saved.success) throw new Error(saved.message);
    mine.errors = new Set(errorKeys(pp()));
    mine.at = Date.now();
    return ok('Move', { runId: mine.id, version: saved.payload });
  } catch {
    run = null;
    return refuse('version');
  }
}

// D-5.3-5: the home board that does not exist yet, with the id of the run as every write of it
function board({ runId, params }, ctx) {
  const why = off() || busy(ctx) || (run?.id !== runId && 'gone');
  if (why) return refuse(why);
  run.at = Date.now();
  return handleDrawShape({ shapeType: 'board', params });
}

async function unit({ runId, target, expects }, ctx) {
  const why = off() || busy(ctx) || (run?.id !== runId && 'gone');
  if (why) return refuse(why);
  const penpot = pp();
  const pageId = penpot.currentPage.id;
  if (!penpot.currentPage.getShapeById(expects?.homeId)) return refuse('page');
  const mine = run;
  mine.at = Date.now();
  // skipped before anything is written, with its own reason, and the run goes on
  if (growsBound(penpot, target, expects)) return ok('Move', { bound: true });
  // Penpot selects each instance it places: the user's selection comes back
  const chosen = Array.from(penpot.selection ?? [], (s) => s.id);
  const args = { errors: mine.errors };
  const guard = () => (ctx.turn().active && 'turn') || (penpot.currentPage.id !== pageId && 'page') || null;
  let out;
  inFlight = true;
  let kind = moveUnit;
  let wait = () => waitForLayout(2000);
  // SRS-25 LOG-5: a test build may record around the same two; a user build has no such code
  if (import.meta.env.MODE === 'e2e') [kind, wait] = logged(...tried(kind, wait, penpot), penpot, target, expects);
  try {
    out = await runCheckedWrites(penpot, kind, { targets: [target], expects: [expects], args }, { wait, guard });
  } finally {
    inFlight = false;
  }
  mine.at = Date.now();
  try {
    if (args.copyId && penpot.currentPage.id === pageId) penpot.selection = chosen.map((id) => penpot.currentPage.getShapeById(id)).filter(Boolean);
  } catch {
    // the unit is moved; only the selection is another
  }
  return ok('Move', { ...out, copyId: args.copyId ?? null });
}

/**
 * Takes away the copy that stands beside its main, so that the main stays where it is, and clears the record. A main
 * that has left has no copy beside it: only the record is cleared. `remove` is the user's Remove the copy, which says
 * so when the copy is elsewhere. Also used after a rollback.
 */
async function back({ unitId, copyId, componentId: named, remove }, ctx) {
  const why = off() || busy(ctx);
  if (why) return refuse(why);
  const main = unitId ? findShapeAnywhere(unitId)?.shape : null;
  // a main that is gone is named by the panel
  const componentId = main?.component?.()?.id ?? named;
  const copy = copyId ? findShapeAnywhere(copyId) : null;
  const half = !!main && !!copy && isCopyIn(copy.shape, main.parent.id, componentId);
  if (half) {
    // Penpot ignores a write to a page that is not open
    if (copy.page.id !== pp().currentPage.id) return refuse('page');
    copy.shape.remove();
    if (findShapeAnywhere(copyId)) return refuse('stays');
  } else if (remove && copy) return refuse('moved');
  // the record of a unit in flight is that unit's own
  else if (inFlight) return refuse('busy');
  const record = readRecord();
  if (record && record.c === componentId) clearRecord(pp());
  if (half) await waitForLayout(2000);
  return ok('Move', { removed: half, copyLeft: !half && !!copy });
}

// the copies of the plan stay until the next read: it may already run
function end({ runId }) {
  if (run?.id === runId) run = null;
  return ok('Move', {});
}

export const moveHandlers = {
  [T.MOVE_BEGIN]: { run: begin, gate: {} },
  [T.MOVE_BOARD]: { run: board, gate: { pageWrite: true, undo: true } },
  [T.MOVE_UNIT]: { run: unit, gate: { undo: true } },
  [T.MOVE_BACK]: { run: back, gate: { undo: true } },
  [T.MOVE_END]: { run: end, gate: {} },
};
