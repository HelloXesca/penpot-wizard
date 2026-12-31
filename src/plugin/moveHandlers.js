// SRS-25 FR-5: the run of a move, one unit per message so that Stop, a page change and a turn take effect between two.
// Only the panel sends these, after the user's click. MOVE_BEGIN saves a version, writes the lock of the run (SRS-36
// FR-1) and gives the id that MOVE_UNIT needs.
import { ClientQueryType as T } from '../types/types';
import { OTHER_MS, ownCopy, sameBox } from '../utils/moveLock';
import { relocationBuilt } from '../utils/relocationSwitch';
import { fail, findShapeAnywhere, ok, pp } from './api10/common';
import { outerUndoOpen } from './api10/undoDepth';
import { handleSaveVersion } from './api10/versions';
import { runCheckedWrites } from './checkedWrite';
import { handleDrawShape } from './drawHandlers/shapeHandlers';
import { fixRunning, setMoveProbe } from './fixHandlers';
import { savedRaw, waitForLayout } from './layoutWait';
import { errorKeys, growsBound, moveUnit, placeCopy } from './moveKind';
import { buildLock, clearLock, isCopyIn, mark, readLock, writeLock } from './moveLockFile';
import { logged } from './moveLog';
import { tried } from './moveTry';

const QUIET_MS = 30000; // a panel that died must not hold the fixes for ever; no timer, a time stamp
let run = null; // { id, errors, at }

export const moveRunning = () => !!run && Date.now() - run.at < QUIET_MS;
export const resetMove = () => {
  run = null;
};
setMoveProbe(moveRunning);

const refuse = (reason) => fail(reason, { reason });
// SRS-25 §9.4: while relocation is switched off nothing starts and nothing is written
const off = () => !relocationBuilt() && 'off';
// a script run or an open session would put the move into its own undo step
const busy = (ctx) => (ctx.turn().active && 'turn') || (fixRunning() && 'fix') || (outerUndoOpen() && 'script') || null;

// `resume` is the lock of an interrupted run that the user chose to continue: its id is the claim (SRS-36 FR-3.2)
async function begin({ label, units = [], resume }, ctx) {
  const why = off() || busy(ctx) || (moveRunning() && 'busy');
  if (why) return refuse(why);
  const old = readLock();
  if (old && old.run !== resume?.run) {
    return refuse(old.by !== pp().currentUser?.sessionId && Date.now() - old.at < OTHER_MS ? 'other' : 'record');
  }
  // taken before the wait: a second run must not start meanwhile
  const mine = { id: resume?.run ?? `move-${Date.now()}`, at: Date.now() };
  run = mine;
  let saved;
  try {
    saved = await handleSaveVersion({ label });
    if (!saved.success) throw new Error(saved.message);
    mine.errors = new Set(errorKeys(pp()));
  } catch {
    run = null;
    return refuse('version');
  }
  // FR-1.2: nothing changes before the lock is in the file and Penpot has saved it
  try {
    const { createdAt, label: named } = saved.payload;
    const lock = resume
      ? { ...resume, by: pp().currentUser?.sessionId ?? null, at: Date.now() }
      : buildLock(pp(), { run: mine.id, ver: { createdAt, label: named }, units });
    writeLock(pp(), lock);
    if (readLock()?.run !== mine.id || await savedRaw(5000) !== 'ok') throw new Error('not saved');
  } catch {
    if (old) writeLock(pp(), old);
    else clearLock(pp());
    run = null;
    return refuse('save');
  }
  mine.at = Date.now();
  const { rest, ...lock } = readLock();
  return ok('Move', { runId: mine.id, version: saved.payload, lock, rest, fileId: pp().currentFile.id });
}

// D-5.3-5: the home board that does not exist yet, with the id of the run as every write of it
function board({ runId, params }, ctx) {
  const why = off() || busy(ctx) || (run?.id !== runId && 'gone');
  if (why) return refuse(why);
  run.at = Date.now();
  return handleDrawShape({ shapeType: 'board', params });
}

function reselect(penpot, pageId, ids) {
  try {
    if (penpot.currentPage.id === pageId) penpot.selection = ids.map((id) => penpot.currentPage.getShapeById(id)).filter(Boolean);
  } catch {
    // the unit is moved; only the selection is another
  }
}

async function unit({ runId, target, expects }, ctx) {
  const why = off() || busy(ctx) || (run?.id !== runId && 'gone');
  if (why) return refuse(why);
  const penpot = pp();
  const pageId = penpot.currentPage.id;
  if (!penpot.currentPage.getShapeById(expects?.homeId)) return refuse('page');
  const mine = run;
  mine.at = Date.now();
  const lock = readLock();
  if (lock?.run !== runId) return refuse('gone');
  const entry = lock.units.find((u) => u.id === target.id);
  // gone when the run began, so no place of it was read
  if (!entry) return ok('Move', { skipped: [target.id] });
  // skipped before anything is written, with its own reason, and the run goes on
  if (growsBound(penpot, target, expects)) return ok('Move', { bound: true });
  // Penpot selects each instance it places: the user's selection comes back
  const chosen = Array.from(penpot.selection ?? [], (s) => s.id);
  const args = { errors: mine.errors, lock: entry };
  const guard = () => (ctx.turn().active && 'turn') || (penpot.currentPage.id !== pageId && 'page') || null;
  let out;
  let kind = moveUnit;
  let wait = () => waitForLayout(2000);
  // SRS-25 LOG-5: a test build may record around the same two; a user build has no such code
  if (import.meta.env.MODE === 'e2e') [kind, wait] = logged(...tried(kind, wait, penpot), penpot, target, expects);
  out = await runCheckedWrites(penpot, kind, { targets: [target], expects: [expects], args }, { wait, guard });
  mine.at = Date.now();
  if (args.copyId) reselect(penpot, pageId, chosen);
  return ok('Move', { ...out, copyId: args.copyId ?? null });
}

/**
 * SRS-36 FR-3.2: sets one interrupted unit right on Continue. A copy beside its main is taken away, and the run then
 * moves the unit; a copy that is missing is placed again in the place the lock holds. Anything else stays as it is.
 */
async function mend({ runId, id }, ctx) {
  const why = off() || busy(ctx) || (run?.id !== runId && 'gone');
  if (why) return refuse(why);
  run.at = Date.now();
  const lock = readLock();
  const entry = lock?.units.find((u) => u.id === id);
  if (!entry) return refuse('gone');
  const penpot = pp();
  // Penpot ignores a write to a page that is not open
  if (penpot.currentPage.id !== entry.pg) return refuse('page');
  const main = findShapeAnywhere(id)?.shape;
  const parent = penpot.currentPage.getShapeById(entry.p);
  if (!main || !parent || entry.bare) return refuse('stays');
  const copies = Array.from(parent.children).filter((c) => c.id !== id && isCopyIn(c, entry.p, entry.c))
    .map((c) => ({ id: c.id, box: [c.x, c.y, c.width, c.height] }));
  const copy = ownCopy(entry, copies, lock.rest?.[entry.p]);
  if (main.parent.id === entry.p) {
    if (copy) penpot.currentPage.getShapeById(copy.id).remove();
    mark(penpot, id, 'todo', { copy: null });
    await waitForLayout(2000);
    return ok('Move', {});
  }
  const component = main.component?.();
  if (main.parent.id !== entry.h || copy || !component) return refuse('stays');
  const chosen = Array.from(penpot.selection ?? [], (s) => s.id);
  const [x, y, width, height] = entry.box;
  const made = {
    unit: { componentId: entry.c, index: entry.i, cell: entry.cell }, box: { x, y, width, height }, layerName: main.name,
    settings: entry.l, constraints: entry.k, cells: [], lockId: id,
  };
  placeCopy(penpot, component, parent, {}, made);
  await waitForLayout(2000);
  reselect(penpot, entry.pg, chosen);
  const placed = penpot.currentPage.getShapeById(made.copyId);
  const right = isCopyIn(placed, entry.p, entry.c) && sameBox([placed.x, placed.y, placed.width, placed.height], entry.box)
    && !errorKeys(penpot).some((key) => !run.errors.has(key));
  if (!right) return refuse('stays');
  mark(penpot, id, 'checked');
  return ok('Move', { copyId: made.copyId });
}

/** Takes away the copy that stands beside its main, so that the main stays where it is: used after a rollback. */
async function back({ unitId, copyId, componentId: named }, ctx) {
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
    await waitForLayout(2000);
  }
  return ok('Move', { removed: half, copyLeft: !half && !!copy });
}

// SRS-36 FR-1.4: the lock goes when no unit of the run is unchecked; `clear` is Ignore, and a lock that asks nothing.
// The copies of the plan stay until the next read: it may already run
function end({ runId, clear, keep }) {
  if (run?.id === runId) run = null;
  const lock = readLock();
  const done = !!lock && lock.run === runId && !keep && !lock.units.some((u) => u.st === 'moving');
  const cleared = !off() && !moveRunning() && (!!clear || done);
  if (cleared) clearLock(pp());
  return ok('Move', { cleared });
}

export const moveHandlers = {
  [T.MOVE_BEGIN]: { run: begin, gate: {} },
  [T.MOVE_BOARD]: { run: board, gate: { pageWrite: true, undo: true } },
  [T.MOVE_UNIT]: { run: unit, gate: { undo: true } },
  [T.MOVE_MEND]: { run: mend, gate: { undo: true } },
  [T.MOVE_BACK]: { run: back, gate: { undo: true } },
  [T.MOVE_END]: { run: end, gate: {} },
};
