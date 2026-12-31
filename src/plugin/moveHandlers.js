// SRS-25 FR-5: the run of a move, one unit per message so that Stop, a page change and a turn take effect between two.
// Only the panel sends these, after the user's click. MOVE_BEGIN saves a version and gives the id that MOVE_UNIT needs.
import { ClientQueryType as T } from '../types/types';
import { fail, findShapeAnywhere, ok, pp } from './api10/common';
import { handleSaveVersion } from './api10/versions';
import { runCheckedWrites } from './checkedWrite';
import { forgetCopies, readRecord } from './dsReads';
import { fixRunning, setMoveProbe } from './fixHandlers';
import { waitForLayout } from './layoutWait';
import { clearRecord, errorKeys, isCopyIn, moveUnit } from './moveKind';

const OTHER_MS = 120000; // FR-5.16, a placeholder
const QUIET_MS = 30000; // a panel that died must not hold the fixes for ever; no timer, a time stamp
let run = null; // { id, errors, at }

export const moveRunning = () => !!run && Date.now() - run.at < QUIET_MS;
export const resetMove = () => {
  run = null;
};
setMoveProbe(moveRunning);

const refuse = (reason) => fail(reason, { reason });
const busy = (ctx) => (ctx.turn().active && 'turn') || (fixRunning() && 'fix') || null;

async function begin({ label, finish }, ctx) {
  const why = busy(ctx) || (moveRunning() && 'busy');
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

async function unit({ runId, target, expects }, ctx) {
  const why = busy(ctx) || (run?.id !== runId && 'gone');
  if (why) return refuse(why);
  const penpot = pp();
  const pageId = penpot.currentPage.id;
  if (!penpot.currentPage.getShapeById(expects?.homeId)) return refuse('page');
  const mine = run;
  mine.at = Date.now();
  // Penpot selects each instance it places: the user's selection comes back
  const chosen = Array.from(penpot.selection ?? [], (s) => s.id);
  const args = { errors: mine.errors };
  const guard = () => (ctx.turn().active && 'turn') || (penpot.currentPage.id !== pageId && 'page') || null;
  const out = await runCheckedWrites(penpot, moveUnit, { targets: [target], expects: [expects], args },
    { wait: () => waitForLayout(2000), guard });
  mine.at = Date.now();
  try {
    if (args.copyId && penpot.currentPage.id === pageId) penpot.selection = chosen.map((id) => penpot.currentPage.getShapeById(id)).filter(Boolean);
  } catch {
    // the unit is moved; only the selection is another
  }
  const status = (out.fixed.length && 'fixed') || (out.unknown && 'stuck') || (out.skipped.length && 'skipped') || 'failed';
  return ok('Move', { status, copyId: args.copyId ?? null, why: out.why?.[target.id], reason: out.reason });
}

/**
 * Takes away the copy that stands beside its main, so that the main stays where it is, and clears the record. A main
 * that has left has no copy beside it: only the record is cleared. Used by Remove the copy and after a rollback.
 */
function back({ unitId, copyId, homeId }, ctx) {
  const why = busy(ctx);
  if (why) return refuse(why);
  const main = unitId ? findShapeAnywhere(unitId)?.shape : null;
  const componentId = main?.component?.()?.id;
  const copy = copyId ? findShapeAnywhere(copyId) : null;
  const half = !!main && !!copy && isCopyIn(copy.shape, main.parent.id, componentId);
  if (half) {
    // Penpot ignores a write to a page that is not open
    if (copy.page.id !== pp().currentPage.id) return refuse('page');
    copy.shape.remove();
    if (findShapeAnywhere(copyId)) return refuse('stays');
  }
  const record = readRecord();
  if (record && (!main || record.c === componentId)) clearRecord(pp());
  return ok('Move', { removed: half, inHome: !!main && main.parent.id === homeId });
}

function end({ runId }) {
  if (run?.id === runId) {
    run = null;
    forgetCopies();
  }
  return ok('Move', {});
}

export const moveHandlers = {
  [T.MOVE_BEGIN]: { run: begin, gate: {} },
  [T.MOVE_UNIT]: { run: unit, gate: { undo: true } },
  [T.MOVE_BACK]: { run: back, gate: { undo: true } },
  [T.MOVE_END]: { run: end, gate: {} },
};
