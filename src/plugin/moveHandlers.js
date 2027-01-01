// SRS-25 FR-5: the run of a move, one unit per message so that Stop, a page change and a turn take effect between two.
// Only the panel sends these, after the user's click. MOVE_BEGIN saves a version, writes the lock of the run (SRS-36
// FR-1) and gives the id that MOVE_UNIT needs.
import { ClientQueryType as T } from '../types/types';
import { OTHER_MS, ownCopy, sameBox, mayGo, unsettled, verdictsOf } from '../utils/moveLock';
import { landing } from './dsLanding';
import { relocationBuilt } from '../utils/relocationSwitch';
import { fail, findShapeAnywhere, ok, pp } from './api10/common';
import { outerUndoOpen } from './api10/undoDepth';
import { handleSaveVersion } from './api10/versions';
import { runCheckedWrites } from './checkedWrite';
import { handleDrawShape } from './drawHandlers/shapeHandlers';
import { fixRunning, setMoveProbe } from './fixHandlers';
import { savedRaw, waitForLayout } from './layoutWait';
import { errorKeys, growsBound, lies, moveUnit, placeCopy, reflowedIn, returnMain } from './moveKind';
import { relayout } from './moveLayout';
import { sameInside } from './replaceKind';
import { buildLock, clearLock, isCopyIn, mark, off, origin, placesOf, readDesign, readLock, writeLock } from './moveLockFile';
import { logged } from './moveLog';

const QUIET_MS = 30000; // a panel that died must not hold the fixes for ever; no timer, a time stamp
let run = null; // { id, errors, at }

export const moveRunning = () => !!run && Date.now() - run.at < QUIET_MS;
export const resetMove = () => {
  run = null;
};
setMoveProbe(moveRunning);

// FR-4.2, FR-4.7: whether somebody moved a unit inside its parent. A layout places its own children. A variant set that
// left a parent moves the layers around it: then only the sizes are compared
function movedSince(shape, entry, lock) {
  const { parent } = shape;
  if ((parent.flex || parent.grid) && !shape.layoutChild?.absolute) return false;
  const from = reflowedIn(lock, entry.p) ? 2 : 0;
  return !sameBox(off(shape).slice(from), entry.box.slice(from));
}

const refuse = (reason) => fail(reason, { reason });

// SRS-25 FR-5.9: a write of the lock outside a unit is one undo step, not one for each of its two keys
function oneStep(write) {
  const history = outerUndoOpen() ? null : pp().history;
  const block = history?.undoBlockBegin?.();
  try {
    write();
  } finally {
    if (block !== undefined) history.undoBlockFinish(block);
  }
}
// SRS-25 §9.4: while relocation is switched off nothing starts and nothing is written
const switchedOff = () => !relocationBuilt() && 'off';
// a script run or an open session would put the move into its own undo step
const busy = (ctx) => (ctx.turn().active && 'turn') || (fixRunning() && 'fix') || (outerUndoOpen() && 'script') || null;

// SRS-36 FR-1.4: a unit that is not settled is in progress until its repair is checked, and the lock says so before the
// save: a run that ends before the repair keeps the locks. One that was in progress and is whole is checked, and one
// that has not left is to do again: else the places of its screen would not be read again
function resumed(lock, saved) {
  const verdicts = verdictsOf(lock, readDesign(pp(), lock), saved);
  const st = (u) => {
    const v = verdicts[u.id];
    if (unsettled(v)) return 'moving';
    if (u.st !== 'moving') return u.st;
    return (v.state === 'finished' && 'checked') || (v.state === 'untouched' && 'todo') || u.st;
  };
  return { ...lock, units: lock.units.map((u) => ({ ...u, st: st(u) })) };
}

/**
 * FR-1.4: whether the locks of a run may go, judged on the design as it is now; a design that cannot be read keeps
 * them. `seen` is the lock the panel judged, for a run the file may not hold.
 */
function mayClear(file, runId, seen, left) {
  const saved = file?.run === runId;
  const lock = seen ?? (saved ? file : null);
  if (lock?.run !== runId) return false;
  try {
    const verdicts = verdictsOf(lock, readDesign(pp(), lock), saved);
    return mayGo(lock, verdicts, (left && 'left') || (seen ? 'found' : 'end'));
  } catch {
    return false;
  }
}

// `resume` is the lock of an interrupted run that the user chose to continue: its id is the claim (SRS-36 FR-3.2)
async function begin({ label, units = [], resume }, ctx) {
  const why = switchedOff() || busy(ctx) || (moveRunning() && 'busy');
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
      ? { ...resumed(resume, !!old), by: pp().currentUser?.sessionId ?? null, at: Date.now() }
      : buildLock(pp(), { run: mine.id, ver: { createdAt, label: named }, units });
    oneStep(() => writeLock(pp(), lock));
    if (readLock()?.run !== mine.id || await savedRaw(5000) !== 'ok') throw new Error('not saved');
  } catch {
    oneStep(() => (old ? writeLock(pp(), old) : clearLock(pp())));
    run = null;
    return refuse('save');
  }
  mine.at = Date.now();
  const { rest, ...lock } = readLock();
  return ok('Move', { runId: mine.id, version: saved.payload, lock, rest, fileId: pp().currentFile.id });
}

// D-5.3-5: the home board that does not exist yet, with the id of the run as every write of it
function board({ runId, params }, ctx) {
  const why = switchedOff() || busy(ctx) || (run?.id !== runId && 'gone');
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
  const why = switchedOff() || busy(ctx) || (run?.id !== runId && 'gone');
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
  // FR-4.2: a unit that no longer stands where it did at rest is not taken as it is
  const now = penpot.currentPage.getShapeById(target.id);
  if (now?.parent?.id === entry.p && movedSince(now, entry, lock)) return ok('Move', { skipped: [target.id] });
  // skipped before anything is written, with its own reason, and the run goes on
  if (growsBound(penpot, target, expects)) return ok('Move', { bound: true });
  // Penpot selects each instance it places: the user's selection comes back
  const chosen = Array.from(penpot.selection ?? [], (s) => s.id);
  const args = { errors: mine.errors, lock: entry };
  const guard = () => (ctx.turn().active && 'turn') || (penpot.currentPage.id !== pageId && 'page') || null;
  let kind = moveUnit;
  let wait = () => waitForLayout(2000);
  // SRS-25 LOG-5: a test build may record around the same two; a user build has no such code
  if (import.meta.env.MODE === 'e2e') [kind, wait] = logged(kind, wait, penpot, target, expects);
  const out = await runCheckedWrites(penpot, kind, { targets: [target], expects: [expects], args }, { wait, guard });
  mine.at = Date.now();
  if (args.copyId) reselect(penpot, pageId, chosen);
  return ok('Move', { ...out, copyId: args.copyId ?? null });
}

// a home without layout does not bring the main inside itself
function intoHome(main, home) {
  if (home.flex || home.grid || lies(main, home)) return;
  const { x, y, grow } = landing(home, Array.from(home.children).filter((c) => c.id !== main.id), main, new Set());
  if (grow) home.resize(grow.width, grow.height);
  main.x = x;
  main.y = y;
}

/** SRS-36 FR-3.2: the check at the end of a repair, by the same verdict that makes the question. */
function settled(penpot, id, pageId, waited) {
  if (waited === 'timeout' || penpot.currentPage.id !== pageId) return false;
  const lock = readLock();
  return !unsettled(verdictsOf(lock, readDesign(penpot, lock), true, id)[id]);
}

const sameCell = (a, b) => ['row', 'column', 'rowSpan', 'columnSpan'].every((k) => a?.[k] === b[k]);

/** SRS-36 FR-3.4: the check after Go back: the original where it was, its copy gone, nothing else written. */
function isPutBack(penpot, entry, before, copyId) {
  const main = penpot.currentPage.getShapeById(entry.id);
  const parent = main?.parent;
  if (parent?.id !== entry.p || (copyId && findShapeAnywhere(copyId))) return false;
  const now = placesOf(parent);
  const others = ({ kids }) => kids.filter(([id]) => id !== entry.id && id !== copyId);
  const was = others(before);
  const layout = !!(parent.flex || parent.grid);
  // a layout places its own children: after a change its order or cell is the place
  const from = layout && !main.layoutChild?.absolute ? 2 : 0;
  return main.parentIndex === entry.i && (!entry.cell || sameCell(main.layoutCell, entry.cell))
    && sameBox(off(main).slice(from), entry.box.slice(from)) && now.l === before.l
    && others(now).length === was.length
    && others(now).every(([id, ...box], i) => id === was[i][0] && (layout || sameBox(box, was[i].slice(1))));
}

/**
 * SRS-36 FR-3.4: one component goes back into its screen, on a screen that has changed too, and nothing else is written.
 * A check that does not pass marks it, and it is not tried again.
 */
async function putBack(penpot, lock, entry) {
  const errors = new Set(errorKeys(penpot));
  const parent = penpot.currentPage.getShapeById(entry.p);
  const before = placesOf(parent);
  const copy = Array.from(parent.children).find((c) => c.id === entry.copy);
  const copyId = copy?.id ?? null;
  const main = findShapeAnywhere(entry.id)?.shape;
  // in a grid the copy goes first and the layout runs, else the arriving main gets a new column
  if (copy && parent.grid) {
    if (!sameInside(copy, main)) return refuse('edited');
    copy.remove();
    await waitForLayout(2000);
    // the original is still home: the next question offers Go back again
    if (penpot.currentPage.id !== entry.pg) return refuse('stays');
  }
  const [dx, dy, width, height] = entry.box;
  const [ox, oy] = origin(parent);
  // returnMain removes the copy that is still there
  if (copy && !parent.grid && !sameInside(copy, main)) return refuse('edited');
  returnMain(penpot, { id: entry.id }, {
    unit: { parentId: entry.p, index: entry.i, cell: entry.cell }, box: { x: ox + dx, y: oy + dy, width, height },
    copyId, settings: entry.l, constraints: entry.k,
  });
  const waited = await waitForLayout(2000);
  const done = waited !== 'timeout' && penpot.currentPage.id === entry.pg && isPutBack(penpot, entry, before, copyId)
    && !errorKeys(penpot).some((key) => !errors.has(key));
  mark(penpot, entry.id, done ? 'todo' : 'moving', done ? { copy: null } : { x: 2 });
  return done ? ok('Move', {}) : refuse('unsure');
}

/**
 * SRS-36 FR-3.2: sets one interrupted unit right on Continue, and only on a screen that is as the plugin left it. A copy
 * beside its main is taken away, and the run then moves the unit; a copy that is missing is placed again in the place
 * the lock holds; a layout is run again. `only: 'layout'` (FR-4.5) is for a page that is open again, without a click: it
 * writes layout values that are there and nothing else of the design. `back` (FR-3.4) puts the unit back, with the lock
 * the panel judged (`seen`) when that of the file is gone. A Continue that does not pass its check is not tried again.
 */
async function mend({ runId, id, only, back, seen }, ctx) {
  const why = switchedOff() || busy(ctx) || (only || back ? moveRunning() && 'busy' : run?.id !== runId && 'gone');
  if (why) return refuse(why);
  if (run) run.at = Date.now();
  const filed = readLock();
  const lock = filed ?? (back ? seen : null);
  const entry = lock?.run === runId && lock.units.find((u) => u.id === id);
  if (!entry) return refuse('gone');
  const penpot = pp();
  // Penpot ignores a write to a page that is not open
  if (penpot.currentPage.id !== entry.pg) return refuse('page');
  const judged = verdictsOf(lock, readDesign(penpot, lock), !!filed)[id];
  if (back) return judged.back ? putBack(penpot, lock, entry) : refuse('changed');
  if (judged.state === 'changed') return refuse('changed');
  const main = findShapeAnywhere(id)?.shape;
  const parent = penpot.currentPage.getShapeById(entry.p);
  if (!main || !parent) return refuse('stays');
  const copies = entry.bare ? [] : Array.from(parent.children).filter((c) => c.id !== id && isCopyIn(c, entry.p, entry.c))
    .map((c) => ({ id: c.id, box: off(c, parent) }));
  const copy = ownCopy(entry, copies, lock.rest?.[entry.p]);
  const errors = run?.errors;
  const newErrors = () => !!errors && errorKeys(penpot).some((key) => !errors.has(key));
  const failed = () => {
    // not checked at all when the user opened another page
    if (!only && penpot.currentPage.id === entry.pg) mark(penpot, id, 'moving', { x: 1 });
    return refuse('stays');
  };
  if (main.parent.id === entry.p && !only) {
    if (copy) {
      const extra = penpot.currentPage.getShapeById(copy.id);
      if (!sameInside(extra, main)) return refuse('edited');
      extra.remove();
    } else relayout(parent);
    const waited = await waitForLayout(2000);
    // the lock says `todo` only once all is in its place: else the locks would go while something is off
    if (!settled(penpot, id, entry.pg, waited)) return failed();
    mark(penpot, id, 'todo', { copy: null });
    return ok('Move', { rest: readLock().rest });
  }
  const home = main.parent;
  if (home.id !== entry.h) return refuse('stays');
  const chosen = Array.from(penpot.selection ?? [], (s) => s.id);
  let copyId = copy?.id ?? null;
  if (!only && !copy && !entry.bare) {
    const component = main.component?.();
    if (!component) return refuse('stays');
    // the layout runs before the copy is placed, so that it pushes nothing (FR-4.6)
    relayout(home);
    relayout(parent);
    await waitForLayout(2000);
    // another page, or a screen that went, during the wait: nothing is placed
    if (penpot.currentPage.id !== entry.pg || !penpot.currentPage.getShapeById(entry.p)) return refuse('stays');
    const [dx, dy, width, height] = entry.box;
    const [ox, oy] = origin(parent);
    const made = {
      unit: { componentId: entry.c, index: entry.i, cell: entry.cell }, box: { x: ox + dx, y: oy + dy, width, height }, layerName: main.name,
      settings: entry.l, constraints: entry.k, lockId: id,
    };
    placeCopy(penpot, component, parent, made);
    copyId = made.copyId;
    reselect(penpot, entry.pg, chosen);
  } else {
    if (!only) intoHome(main, home);
    relayout(home);
    relayout(parent);
  }
  const waited = await waitForLayout(2000);
  if (newErrors() || !settled(penpot, id, entry.pg, waited)) return failed();
  mark(penpot, id, 'checked', copyId && { copy: copyId });
  // the page came back: the run is over
  const cleared = !!only && mayClear(readLock(), runId);
  if (cleared) clearLock(penpot);
  return ok('Move', { copyId, cleared, rest: readLock()?.rest });
}

/** Takes away the copy that stands beside its main, so that the main stays where it is: used after a rollback. */
async function back({ unitId, copyId, componentId: named }, ctx) {
  const why = switchedOff() || busy(ctx);
  if (why) return refuse(why);
  const main = unitId ? findShapeAnywhere(unitId)?.shape : null;
  // a main that is gone is named by the panel
  const componentId = main?.component?.()?.id ?? named;
  const copy = copyId ? findShapeAnywhere(copyId) : null;
  const half = !!main && !!copy && isCopyIn(copy.shape, main.parent.id, componentId);
  if (half) {
    // Penpot ignores a write to a page that is not open
    if (copy.page.id !== pp().currentPage.id) return refuse('page');
    // a rollback can wait for a page or a turn: the user can have edited the copy meanwhile
    if (!sameInside(copy.shape, main)) return ok('Move', { removed: false, copyLeft: true, edited: true });
    copy.shape.remove();
    if (findShapeAnywhere(copyId)) return refuse('stays');
    await waitForLayout(2000);
  }
  return ok('Move', { removed: half, copyLeft: !half && !!copy });
}

// SRS-36 FR-1.4: the only place where the lock of a run goes at its end or when it is found. `clear` is the user's
// Ignore, a run that had ended, or a text that is no lock; all else is judged. Only the named run's lock is removed.
// The copies of the plan stay until the next read: it may already run
function end({ runId, clear, keep, seen, left }) {
  if (run?.id === runId) run = null;
  const lock = readLock();
  const named = !lock || lock.run === runId;
  const cleared = !switchedOff() && !moveRunning() && (clear ? named : !keep && mayClear(lock, runId, seen, left));
  if (cleared && named) oneStep(() => clearLock(pp()));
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
