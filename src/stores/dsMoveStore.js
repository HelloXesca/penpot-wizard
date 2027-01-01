// SRS-25 FR-5, SRS-36 FR-1 to FR-3: plan, approve, run, stop and continue a move. The plugin reads and writes one step per message; the
// state is moved only by runReducer (utils/dsMove.js). Nothing is written without a call of `approve`, which only a
// button of the plan or of the question makes (FR-5.4). Agents and scripts have no way to answer (SRS-36 FR-3.5).
import { atom } from 'nanostores';
import { ClientQueryType as T, PluginMessageType } from '@/types/types';
import { sendMessageToPlugin } from '@/utils/pluginUtils';
import { isFromPluginHost } from '@/utils/messageSource';
import { HOME, inHome, placeKind, storedOf } from '@/utils/dsHome';
import { buildPlan, chosen, INITIAL_MOVE, runReducer } from '@/utils/dsMove';
import { answers, judgeLock, pickLock, sameAsApproved } from '@/utils/moveLock';
import {
  clearBrowserLock, endedRuns, holdTab, pushEnded, readBrowserLock, tabLive, writeBrowserLock,
} from '@/utils/moveLockStorage';
import { interruptedText, MOVE_TEXTS } from '@/assets/moveTexts';
import { relocationBuilt } from '@/utils/relocationSwitch';
import { $dsHomeMarks, chooseHome, readHome, WORK_MS } from '@/stores/dsHomeStore';
import { $fix, $moveRunning } from '@/stores/fixStore';
import { $isStreaming } from '@/stores/streamingMessageStore';
import { openFileTreePanel } from '@/stores/fileTreePanelStore';
import { setFileTreeView } from '@/stores/fileTreeStore';
import { $openUserTurns } from '@/stores/userTurnStore';

const PAUSE_MS = 30;
const PROGRESS_AFTER_MS = 1000;
const ROLLBACK_MS = 10000; // Penpot tells of an undone change a few seconds after the write
const RETRY_MS = 3000; // a copy that could not be removed yet is tried again
const CHECK_TRIES = 3;
const SHOW_MS = 50; // the message box takes the focus back first when a turn ends
const SECOND_READ_MS = 1000; // a font or a layout can be late after opening

export const $dsMove = atom(INITIAL_MOVE);

let transport = null;
let reading = 0; // grows when a read is no longer wanted
let plans = 0;
let held = []; // the units of the home read, for the families (FR-5.17)
let planMarks = 0; // the change signals when the plan was read
let active = null; // the run: { page, pending, userMoved }
let locked = false; // taken at once by startRun, so that no second run starts beside it
let ended = Promise.resolve(); // settles when the run has sent its last message
let moved = []; // every unit the run moved, for a rollback
let rolled = false; // Penpot told of a rollback that is not read yet
let waiting = []; // rolled back units whose copy could not be removed yet
let retry = Promise.resolve(); // one round of removals at a time
let retryTimer = null;
let found = null; // SRS-36 FR-2: a lock that asks for something: { action, fileId, lock, verdicts, summary }
let keptRun = null; // the run whose locks stayed for copies that wait after a rollback
let browserRun = null; // the lock of the run that goes on, as this browser stores it: { fileId, lock, rest }
let secondReadMs = SECOND_READ_MS;
let readAgain = false; // SRS-36 FR-2.2: once per opening, before a screen is first called changed

const dispatch = (event) => $dsMove.set(runReducer($dsMove.get(), event));
const patch = (p) => $dsMove.set({ ...$dsMove.get(), ...p });
const stateIs = (state) => $dsMove.get().state === state;

async function send(type, payload = {}) {
  try {
    return await (transport ?? sendMessageToPlugin)(type, { ...payload, fromPanel: true });
  } catch (err) {
    return { success: false, message: String(err?.message ?? err), payload: { reason: 'lost' } };
  }
}

async function ask(type, payload) {
  const res = await send(type, payload);
  if (!res?.success || res.payload?.pluginUnavailable) throw new Error(res?.message || 'Read failed');
  return res.payload;
}

const sameFamily = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();

async function readHomeNow(options) {
  const state = await readHome(options);
  if (state.status !== 'ready') throw new Error('The home could not be read.');
  return state;
}

const pause = () => new Promise((r) => setTimeout(r, PAUSE_MS));

/** The units as they are now and the boxes of `homeIds` or of the top layers of `pageId`, read in steps. */
async function readStates(ids, homeIds = [], pageId = undefined) {
  const states = [];
  let homes = [];
  let from = 0;
  while (from !== null) {
    const part = await ask(T.READ_DS, { part: 'units', ids, homeIds, pageId, from, workMs: WORK_MS });
    states.push(...part.units);
    if (!from) homes = part.home;
    from = part.next;
    if (from !== null) await pause();
  }
  return { states, homes };
}

/** The last step of a read of every copy, or null when it was stopped. */
async function scanCopies(ids, mine) {
  const started = Date.now();
  let step = await ask(T.READ_DS, { part: 'copies', start: true, units: ids, workMs: WORK_MS });
  while (mine === reading && !step.done && !step.failed) {
    if (Date.now() - started >= PROGRESS_AFTER_MS) patch({ progress: step.page });
    await pause();
    step = await ask(T.READ_DS, { part: 'copies', workMs: WORK_MS });
  }
  return mine === reading ? step : null;
}

const unread = (step) => ({ kind: 'read', text: MOVE_TEXTS.readFailed(step.failed.pageName) });

/** The units as they are now and every copy, or null when the read was stopped or a page cannot be read. */
async function readUnits(ids, state, mine) {
  const { states, homes } = await readStates(ids, state.home.places.map((p) => p.boardId).filter(Boolean));
  const step = await scanCopies(ids, mine);
  if (!step) return null;
  if (step.failed) {
    dispatch({ type: 'read-failed', notice: unread(step) });
    return null;
  }
  return { states, homes, counts: step.counts, linksTo: step.linksTo, flows: step.flows };
}

/** A new plan of the units `only` holds, else of all that are out of place. It writes nothing. */
async function readPlan(only, later = false, homeAs = null) {
  const mine = ++reading;
  dispatch({ type: 'reading' });
  planMarks = $dsHomeMarks.get();
  try {
    const state = await readHomeNow({ force: true });
    const units = state.units.filter((u) => !only || only.has(u.id));
    // FR-5.11: a way out is planned before its home is saved, so every unit is read
    const strays = units.filter((u) => homeAs || placeKind(u, state.home)).map((u) => u.id);
    const read = await readUnits(strays, state, mine);
    if (!read || mine !== reading) return null;
    // the whole home says which board holds a family (FR-1.4), also for a plan of one unit
    held = state.units.filter((u) => inHome(u, state.home));
    const all = only ? [...held, ...units.filter((u) => !inHome(u, state.home))] : state.units;
    const plan = buildPlan({ id: `plan-${++plans}`, home: state.home, units: all, pages: state.pages, homeAs, ...read });
    // a plan of named units is that of Continue: its click is the approval, and no dialog shows it
    dispatch({ type: 'planned', plan: { ...plan, quiet: !!only, later } });
    return $dsMove.get().plan;
  } catch {
    if (mine === reading) dispatch({ type: 'read-failed', notice: { kind: 'read', text: MOVE_TEXTS.systemUnread } });
    return null;
  }
}

/** FR-5.1. Refused while a question waits: it is answered first (SRS-36 FR-3.1). */
export async function makePlan({ later = false, homeAs = null } = {}) {
  // SRS-25 §9.4: nothing is read while relocation is switched off
  if (!relocationBuilt()) return null;
  // a run that is starting keeps its plan, and so its result
  if (stateIs('running') || stateIs('reading') || (locked && stateIs('approved'))) return null;
  // a unit in flight of a stopped run is not settled yet
  await ended;
  if (await extraCopies() || stateIs('reading') || await judgeLocks()) return null;
  return readPlan(null, later, homeAs);
}

/**
 * FR-5.11: a way out of "The plugin can't move these", on the user's click. The home is saved and nothing moves. A
 * board that does not exist yet is first listed in a plan, and saved by its run (D-5.4-3). Refused as a plan is.
 */
export async function takeWayOut(way) {
  if (!relocationBuilt()) return null;
  if (way.way === 'board' && !way.boardId) return makePlan({ homeAs: { pageId: way.pageId } });
  if (stateIs('running') || stateIs('reading') || locked) return null;
  await ended;
  if (await extraCopies() || await judgeLocks()) return null;
  cancelPlan();
  return chooseHome({ pageId: way.pageId, boardId: way.boardId ?? null });
}

// D-5.3-11: the plan of the agent's tool is shown when the turn ends, never during it or before its review round
function showPlan() {
  const { state, plan } = $dsMove.get();
  if (state !== 'planned' || !plan.later || $isStreaming.get() || $openUserTurns.get() || !(plan.units.length + plan.left.length)) return;
  patch({ plan: { ...plan, later: false } });
  openFileTreePanel();
  setFileTreeView('system');
}
// after the message box has taken the focus back
const showSoon = () => setTimeout(showPlan, SHOW_MS);

/** FR-3.5: a plan that is not approved, for plan-relocation. */
export async function planForAgent() {
  const plan = await makePlan({ later: true });
  if (plan) showSoon();
  return plan;
}

export const approve = () => dispatch({ type: 'approve' });
export const toggleUnit = (id) => dispatch({ type: 'toggle', id });

export function cancelPlan() {
  reading += 1;
  dispatch({ type: 'new-plan' });
}

/** Takes effect after the unit in flight. */
export function stopRun() {
  reading += 1;
  dispatch({ type: 'stop' });
}

async function openPage(pageId) {
  if (!active || pageId === active.page) return true;
  active.pending.push(pageId);
  active.page = pageId;
  const res = await send(T.OPEN_PAGE, { pageId });
  return !!res.success;
}

// D-5.3-5: the board of the home that does not exist yet, left of what is on its page, as the Component Builder
// makes it. Null when the run ended meanwhile or the plugin refused.
async function createBoard(runId, { pageId, name }) {
  const { homes } = await readStates([], [], pageId);
  if (!stateIs('running')) return null;
  const min = (key) => (homes.length ? Math.min(...homes.map((h) => h.box[key])) : 0);
  const res = await send(T.MOVE_BOARD, {
    runId,
    pageId,
    params: {
      name, x: min('x') - 1000 - HOME.gap, y: min('y'), width: 1000, height: 800,
      flex: {
        dir: 'row', wrap: 'wrap', rowGap: 20, columnGap: 20, verticalPadding: 20, horizontalPadding: 20,
        layoutHorizontalSizing: 'fix', layoutVerticalSizing: 'auto',
      },
    },
  });
  if (res.success) return res.payload.shape.id;
  if (res.payload?.reason === 'turn') dispatch({ type: 'turn' });
  else if (res.payload?.pageGuard) dispatch({ type: 'page-changed' });
  return null;
}

// SRS-36 FR-1.1: the browser's lock follows the run, unit by unit
function markBrowser(id, st, extra) {
  if (!browserRun) return;
  const { fileId, lock, rest } = browserRun;
  Object.assign(lock, { at: Date.now() });
  const unit = lock.units.find((u) => u.id === id);
  // only what is known: an id that is not there yet keeps the one that is
  if (unit) Object.assign(unit, { st }, Object.fromEntries(Object.entries(extra ?? {}).filter(([, v]) => v)));
  writeBrowserLock(fileId, lock, rest);
}

/** Both locks of a run are gone: undo cannot bring its question back (FR-1.5). */
function forgetLock(fileId, run) {
  clearBrowserLock(fileId);
  pushEnded(run);
}

/** One unit; a refusal of the plugin stops the run with its reason. */
async function moveOne(runId, unit, homeId, arrived) {
  const mates = [...held.filter((u) => u.top.id === homeId), ...arrived.filter((u) => u.homeId === homeId)]
    .filter((u) => sameFamily(u.family, unit.family)).map((u) => u.id);
  markBrowser(unit.id, 'moving', { h: homeId });
  const res = await send(T.MOVE_UNIT, {
    runId,
    target: { id: unit.id, type: 'layer' },
    expects: { ...unit.state, homeId, mates },
  });
  const { reason, fixed, failed, unknown, later, bound, copyId } = res.payload ?? {};
  // a lost answer says nothing: the unit stays as being moved, as one that is checked later
  if (fixed?.length) markBrowser(unit.id, 'checked', { copy: copyId });
  else if (later?.length) markBrowser(unit.id, 'moving', { copy: copyId });
  else if (!unknown?.length && reason !== 'lost' && !res.payload?.outcomeUnknown) markBrowser(unit.id, 'todo');
  // a unit that could not be put back says so, whatever else stopped the run
  if (unknown?.length) dispatch({ type: 'unit-stuck' });
  else if (fixed?.length) {
    dispatch({ type: 'unit-fixed' });
    arrived.push({ id: unit.id, family: unit.family, homeId });
    moved.push({
      unitId: unit.id, copyId, homeId, name: unit.name, componentId: unit.componentIds[0],
      pageId: unit.from.pageId, screen: unit.from.topName, at: Date.now(),
    });
  } else if (failed?.length) dispatch({ type: 'unit-failed' });
  else if (later?.length) dispatch({ type: 'unit-later' });
  else if (bound) dispatch({ type: 'unit-bound' });
  else if (res.success && !reason) dispatch({ type: 'unit-skipped' });
  if (reason === 'turn') dispatch({ type: 'turn' });
  else if (reason === 'page') dispatch({ type: 'page-changed' });
  // an answer that got lost says nothing about the unit: the saved version is the safe way back
  else if (!res.success) dispatch({ type: reason === 'lost' || res.payload?.outcomeUnknown ? 'unit-stuck' : 'unit-failed' });
}

/** The home of a plan for a way out, saved once its board is there. False when the run ends for it. */
async function saveHome(choice, created) {
  let kept = false;
  if (stateIs('running')) {
    const state = await chooseHome(choice, { cancelled: () => !stateIs('running') });
    kept = state.session === null && state.stored === storedOf(choice);
  }
  if (!kept) dispatch({ type: stateIs('running') ? 'home-failed' : 'board-stays', created });
  return kept && stateIs('running');
}

async function runUnits(runId, plan) {
  const units = chosen(plan);
  const arrived = [];
  // a continued run counts on from what is moved already
  let index = $dsMove.get().run.moved;
  for (const { pageId } of plan.pages) {
    const here = units.filter((u) => u.from.pageId === pageId);
    if (!here.length || !stateIs('running')) continue;
    if (!await openPage(pageId)) {
      dispatch({ type: 'page-changed' });
      return;
    }
    const created = plan.create.find((c) => c.pageId === pageId);
    let boardId = null;
    if (created && stateIs('running') && here.some((u) => !u.to.boardId)) {
      boardId = await createBoard(runId, created);
      if (!boardId) {
        // a stop or a turn has ended the run: no unit failed
        if (!stateIs('running')) return;
        dispatch({ type: 'unit-start', index: index + 1, name: created.name });
        dispatch({ type: 'unit-failed' });
        return;
      }
    }
    if (plan.homeAs?.pageId === pageId) {
      const choice = { pageId, boardId: boardId ?? plan.homeAs.boardId };
      if (!await saveHome(choice, boardId ? created : null)) return;
    }
    for (const unit of here) {
      if (!stateIs('running')) return;
      index += 1;
      dispatch({ type: 'unit-start', index, name: unit.name });
      await moveOne(runId, unit, unit.to.boardId ?? boardId, arrived);
      // between two messages, so that no unit is in flight while a copy is removed
      if (rolled) await checkMoved();
    }
  }
}

const refused = (reason) => ({ kind: 'refused', text: MOVE_TEXTS.refused[reason] ?? MOVE_TEXTS.refused.lost });

/** FR-3.2: the interrupted units are set right first, each on its page. The first that fails ends the run. */
async function mendUnits(runId, mends) {
  for (const { id, still, missing, name, screen, pageId } of mends) {
    if (!stateIs('running')) return;
    if (!await openPage(pageId)) {
      dispatch({ type: 'page-changed' });
      return;
    }
    const res = await send(T.MOVE_MEND, { runId, id });
    if (!res.success) {
      dispatch({ type: 'stop' });
      return;
    }
    if (browserRun && res.payload.rest) browserRun.rest = res.payload.rest;
    markBrowser(id, still ? 'todo' : 'checked', { copy: res.payload.copyId });
    if (missing) dispatch({ type: 'mended', name, screen });
  }
}

/** The run of exactly the plan that was approved. True when the plugin began it. `resume` continues a lock. */
async function runApproved(plan, resume) {
  const stillApproved = () => stateIs('approved') && $dsMove.get().approvedId === plan.id;
  // another approval than the one this run was started with: the user clicks again
  const drop = () => { if (stateIs('approved')) dispatch({ type: 'stop' }); };
  let runId;
  let release;
  try {
    // FR-5.6: a link added after the plan. The stepped read runs again only when something changed
    let linked = [];
    if ($dsHomeMarks.get() !== planMarks) {
      const step = await scanCopies(chosen(plan).map((u) => u.id), reading);
      patch({ progress: null });
      if (step?.failed) {
        if (stillApproved()) dispatch({ type: 'begin-failed', notice: unread(step) });
        return false;
      }
      linked = step?.linksTo ?? [];
    }
    const units = plan.units.map((u) => (linked.includes(u.id) ? { ...u, on: false } : u));
    const userPage = (await readHomeNow()).openPageId;
    if (!stillApproved()) {
      drop();
      return false;
    }
    const begun = await send(T.MOVE_BEGIN, {
      label: MOVE_TEXTS.versionLabel,
      units: chosen({ units }).map((u) => ({ id: u.id, homeId: u.to.boardId })),
      resume: resume?.lock,
    });
    if (!begun.success) {
      if (stillApproved()) dispatch({ type: 'begin-failed', notice: refused(begun.payload?.reason) });
      return false;
    }
    const { lock, rest, fileId } = begun.payload;
    runId = begun.payload.runId;
    release = holdTab(fileId);
    browserRun = { fileId, lock, rest };
    writeBrowserLock(fileId, lock, rest);
    active = { page: userPage, pending: [], userMoved: false };
    moved = [];
    rolled = false;
    // a stop, a turn or another choice while the version was saved has ended the approval
    // the version of the lock is that from before the move, also when a run is continued
    dispatch({ type: 'begin-ok', version: lock.ver, planId: plan.id, linked: chosen(plan).length - chosen({ units }).length, resume });
    if (!stateIs('running')) {
      drop();
      return true;
    }
    if (resume) await mendUnits(runId, resume.mends);
    await runUnits(runId, { ...plan, units });
    // once more: Penpot can tell of a rollback late, or not before the answer
    await checkMoved();
    dispatch({ type: 'end' });
    // FR-5.10: back to the user's page, unless they moved, or an agent now works on the open one
    if (!active.userMoved && !$isStreaming.get()) await openPage(userPage);
  } catch {
    dispatch({ type: 'begin-failed', notice: refused('lost') });
    dispatch({ type: 'stop' });
  } finally {
    if (runId) {
      // a rolled back unit that still has two copies keeps the locks
      const res = await send(T.MOVE_END, { runId, keep: !!waiting.length });
      if (res.payload?.cleared && browserRun) forgetLock(browserRun.fileId, runId);
      keptRun = waiting.length ? runId : null;
      browserRun = null;
      release?.();
    }
  }
  return !!runId;
}

/** Runs the approved plan; without an approval it does nothing. `resume` comes from `continueMove`. */
export async function startRun({ resume } = {}) {
  if (locked || !stateIs('approved')) return;
  const why = ($isStreaming.get() && 'turn') || ($fix.get().running && 'fix');
  if (why) {
    dispatch({ type: 'begin-failed', notice: refused(why) });
    return;
  }
  locked = true;
  let release;
  ended = new Promise((r) => { release = r; });
  $moveRunning.set(true);
  let ran = false;
  const { plan } = $dsMove.get();
  try {
    if (await extraCopies()) dispatch({ type: 'begin-failed', notice: $dsMove.get().notice });
    else if (!resume && await judgeLocks()) dispatch({ type: 'stop' });
    else ran = await runApproved(plan, resume);
  } finally {
    locked = false;
    active = null;
    $moveRunning.set(false);
    release();
  }
  if (!ran) return;
  if (rolled) await checkMoved();
  // a copy that waits is said first; the locks are judged when it is gone
  if (!waiting.length) await judgeLocks();
}

const noticed = (notice) => patch({ notice });
const dropQuestion = () => {
  found = null;
  if (['interrupted', 'other'].includes($dsMove.get().notice?.kind)) noticed(null);
};

/** The message of a lock that asks: its parts are read from the design (SRS-36 FR-3.6). */
const question = (why) => {
  const can = answers(found.summary);
  return { kind: 'interrupted', ...interruptedText(found.summary, can), can, why };
};

/**
 * Asks the plugin to remove a lock that asks nothing, or that the user answered: `how` is `{ seen }`, the lock as
 * judged, or `{ clear }`. The plugin decides, and the browser's lock stays with the file's.
 */
async function settleLocks(fileId, run, how) {
  const res = await send(T.MOVE_END, { runId: run, ...how });
  if (res.payload?.cleared) forgetLock(fileId, run);
  dropQuestion();
}

/** Reads the locks and the design, and does what they ask. True when a message waits. */
async function judgeOnce() {
  let read = await ask(T.READ_DS, { part: 'lock' });
  const browser = readBrowserLock(read.fileId);
  const picked = pickLock(read.file, browser);
  if (!picked) {
    if (read.stale) await send(T.MOVE_END, { clear: true });
    dropQuestion();
    if (read.old) noticed({ kind: 'kept', text: MOVE_TEXTS.olderMove });
    return false;
  }
  // the design is read for the units of the lock that counts
  if (picked.run !== read.file?.run) read = await ask(T.READ_DS, { part: 'lock', lock: picked });
  const { fileId, session } = read;
  const judged = judgeLock({
    file: read.file, browser, ended: endedRuns(), session, now: Date.now(), live: await tabLive(fileId),
  }, read.reads);
  if (judged.action === 'clear') {
    const { run } = judged.lock;
    await settleLocks(fileId, run, endedRuns().includes(run) ? { clear: true } : { seen: judged.lock });
    return false;
  }
  if (judged.summary?.changed && !readAgain) {
    readAgain = true;
    await new Promise((r) => setTimeout(r, secondReadMs));
    return judgeOnce();
  }
  found = { ...judged, fileId };
  noticed(judged.action === 'other' ? { kind: 'other', text: MOVE_TEXTS.someoneElse } : question());
  return true;
}

/**
 * SRS-36 FR-2: true when a message waits, and no new plan or run may start. A read that fails a few times says so and
 * holds everything back too: what it cannot see may be half done.
 */
async function judgeLocks() {
  if (!relocationBuilt()) return false;
  for (let tries = 1; ; tries += 1) {
    try {
      return await judgeOnce();
    } catch {
      if (tries === CHECK_TRIES) {
        found = null;
        noticed({ kind: 'other', text: MOVE_TEXTS.lockUnread });
        return true;
      }
      await pause();
    }
  }
}

const shownAs = () => found?.summary && JSON.stringify([found.lock.run, question()]);

/**
 * True when the question still stands as the user read it: it is judged again first, and when the run or the words
 * differ, the new question is shown and nothing is done.
 */
async function stillAsked() {
  await ended;
  const shown = shownAs();
  if ($dsMove.get().notice?.kind !== 'interrupted' || !shown) return false;
  return await judgeLocks() && found?.action === 'ask' && shownAs() === shown;
}

/**
 * FR-4.5: the page of a unit in progress is open again: the plugin has Penpot lay it out, without a click, and reads
 * the design anew. What is still wrong asks.
 */
async function pageBack(pageId) {
  await ended;
  if (!await judgeLocks() || found?.action !== 'ask') return;
  const unit = found.lock.units.find((u) => u.st === 'moving' && u.pg === pageId);
  if (!unit) return;
  const { fileId, lock } = found;
  const res = await send(T.MOVE_MEND, { runId: lock.run, id: unit.id, only: 'layout' });
  // the run that paused counted without this component
  if (res.success) dispatch({ type: 'healed' });
  if (res.payload?.cleared) forgetLock(fileId, lock.run);
  await judgeLocks();
}

/** FR-2.1: when the plugin opens, and for another file. */
export async function checkLock() {
  await ended;
  return judgeLocks();
}

/**
 * SRS-36 FR-3.2: the click approves what is left of the run that was interrupted. A version is saved, the units in two
 * places are set right and the rest is moved. A unit that changed since the first approval is left out and named.
 */
export async function continueMove() {
  if (!await stillAsked() || found.summary.changed) return;
  const { lock, verdicts, summary } = found;
  const half = lock.units.filter((u) => verdicts[u.id].left.length);
  // a main that is still in its screen is moved by the run, after its repair
  const still = (u) => verdicts[u.id].left.includes('extra');
  const todo = lock.units.filter((u) => verdicts[u.id].state === 'untouched' && (!verdicts[u.id].left.length || still(u)));
  const plan = await readPlan(new Set(todo.map((u) => u.id)));
  // the question stays, with what stood in the way
  if (!plan) {
    const { notice } = $dsMove.get();
    if (found) noticed(question(notice?.text));
    return;
  }
  const changed = [];
  const of = (id) => todo.find((u) => u.id === id);
  const units = plan.units.map((u) => {
    // the home of the approval: of the unit, or the board the run made for those before it
    const on = sameAsApproved(of(u.id), u.state, u.to.boardId, of(u.id).h ?? lock.units.find((x) => x.h)?.h);
    if (!on) changed.push(u.name);
    return { ...u, on };
  });
  changed.push(...plan.left.filter((u) => of(u.id)).map((u) => u.name));
  const mends = half.map((u) => ({
    pageId: u.pg, still: still(u), missing: verdicts[u.id].left.includes('missing'),
    ...summary.faults.find((f) => f.id === u.id),
  }));
  if (!mends.length && !chosen({ units }).length) {
    dispatch({ type: 'new-plan' });
    // nothing is left to repair and something changed: an ordinary plan, with its own approval
    if (changed.length) {
      await settleLocks(found.fileId, lock.run, { seen: lock, left: true });
      await makePlan();
    } else await judgeLocks();
    return;
  }
  patch({ plan: { ...plan, units, resume: true } });
  approve();
  await startRun({ resume: { lock: { ...lock }, mends, total: summary.total, moved: summary.moved, leftOut: changed } });
  const { notice, state: now, plan: left } = $dsMove.get();
  // the plan of a continue is never shown, so it does not stay
  if ((now === 'planned' || now === 'approved') && left.quiet) {
    dispatch({ type: 'new-plan' });
    noticed(notice);
  }
  if (['refused', 'read'].includes(notice?.kind) && found) noticed(question(notice.text));
}

/** FR-3.3: changes nothing in the design and removes both locks. What stays missing is said once more. */
export async function ignoreMove() {
  if (!await stillAsked()) return;
  const { fileId, lock, summary } = found;
  const missing = summary.faults.filter((f) => f.left.includes('missing'));
  await settleLocks(fileId, lock.run, { clear: true });
  forgetRun();
  if (missing.length) noticed({ kind: 'kept', text: missing.map((f) => MOVE_TEXTS.staysMissing(f.name, f.screen)).join(' ') });
}

/** FR-3.4: the version from before the move, offered while no screen of the run differs. The view asks first. */
export async function goBack() {
  if (!await stillAsked() || !answers(found.summary).restore) return;
  const { fileId, lock } = found;
  const res = await send(T.RESTORE_VERSION, { createdAt: lock.ver.createdAt, label: lock.ver.label, wait: true });
  if (!res.success) {
    noticed(question(MOVE_TEXTS.restoreFailed));
    return;
  }
  forgetLock(fileId, lock.run);
  found = null;
  dispatch({ type: 'new-plan' });
  noticed({ kind: 'restored', text: MOVE_TEXTS.restored });
}

/** The unfinished components go back one by one, each on its page; the first that does not ends it. */
async function putBackUnits({ fileId, lock, summary }) {
  const { openPageId } = await readHomeNow();
  let page = openPageId;
  let res;
  for (const { id } of summary.faults) {
    const unit = lock.units.find((u) => u.id === id);
    if (unit.pg !== page) {
      await send(T.OPEN_PAGE, { pageId: unit.pg });
      page = unit.pg;
    }
    res = await send(T.MOVE_MEND, { runId: lock.run, id, back: true, seen: lock });
    if (!res.success) {
      if (res.payload?.reason === 'unsure') {
        // also in the browser, for when the lock of the file is gone
        unit.x = 2;
        const { rest, ...mine } = lock;
        writeBrowserLock(fileId, mine, rest);
      }
      break;
    }
  }
  if (page !== openPageId) await send(T.OPEN_PAGE, { pageId: openPageId });
  return !!res?.success;
}

/** FR-3.4: Go back on a screen that changed: only the unfinished components are put back, and nothing else is written. */
export async function putBack() {
  if (locked || $isStreaming.get() || $fix.get().running) return;
  locked = true;
  let release;
  try {
    if (!await stillAsked() || !answers(found.summary).back) return;
    const asked = found;
    const { fileId, lock, summary } = asked;
    ended = new Promise((r) => { release = r; });
    $moveRunning.set(true);
    const done = await putBackUnits(asked);
    if (done) await settleLocks(fileId, lock.run, { seen: lock, left: true });
    // what is left, or could not be put back, is asked about
    if (await judgeLocks() || !done) return;
    dispatch({ type: 'new-plan' });
    const back = summary.faults.map((f) => MOVE_TEXTS.isBack(f.name, f.screen)).join(' ');
    noticed({ kind: 'restored', text: `${back} ${MOVE_TEXTS.staysIn(summary.moved, summary.total)}` });
  } catch {
    // the question stays as it was
    await judgeLocks();
  } finally {
    locked = false;
    $moveRunning.set(false);
    release?.();
  }
}

/** The locks stay and the message returns the next time. */
export function closeNotice() {
  found = null;
  noticed(null);
}

/** FR-5.9: the dialog asks first. */
export async function restoreVersion() {
  await ended;
  const { version } = $dsMove.get();
  if (!version || stateIs('running')) return;
  // SRS-36 FR-3.4: with an open lock, judged again at the click: what was edited since is not overwritten
  if (await judgeLocks() && !(found?.summary && answers(found.summary).restore)) return;
  const res = await send(T.RESTORE_VERSION, { createdAt: version.createdAt, label: version.label, wait: true });
  if (res.success) {
    dispatch({ type: 'new-plan' });
    noticed({ kind: 'restored', text: MOVE_TEXTS.restored });
  } else noticed({ kind: 'restore', text: MOVE_TEXTS.restoreFailed });
}

// a page that is not open takes no write: it is opened and the user's comes back
async function backOnPage(unit) {
  const payload = { unitId: unit.unitId, copyId: unit.copyId, componentId: unit.componentId };
  const res = await send(T.MOVE_BACK, payload);
  if (res.payload?.reason !== 'page' || $isStreaming.get()) return res;
  const { openPageId } = await readHomeNow();
  await send(T.OPEN_PAGE, { pageId: unit.pageId });
  const again = await send(T.MOVE_BACK, payload);
  await send(T.OPEN_PAGE, { pageId: openPageId });
  return again;
}

async function backAll(open) {
  clearTimeout(retryTimer);
  for (const unit of [...waiting]) {
    // another file empties the list, and nothing more is sent
    if (!waiting.includes(unit)) break;
    const res = await (open ? backOnPage(unit) : send(T.MOVE_BACK, { unitId: unit.unitId, copyId: unit.copyId, componentId: unit.componentId }));
    if (!res.success || !waiting.includes(unit)) continue;
    waiting = waiting.filter((w) => w !== unit);
    if (res.payload?.copyLeft) {
      const text = res.payload.edited ? MOVE_TEXTS.leftEdited : MOVE_TEXTS.copyKept;
      noticed({ kind: 'kept', text: text(unit.name) });
    }
  }
  if (waiting.length) {
    noticed({ kind: 'rollback', text: MOVE_TEXTS.rollbackPending(waiting[0].name) });
    retryTimer = setTimeout(retryBacks, RETRY_MS);
    return;
  }
  if ($dsMove.get().notice?.kind === 'rollback') noticed(null);
  if (!locked) await closePutBack();
}

/** A run whose rolled back units are all back has said what happened: its locks go, unless something is still wrong. */
async function closePutBack() {
  const run = keptRun;
  if (!run) return;
  keptRun = null;
  const { notice } = $dsMove.get();
  if (await judgeLocks() && found?.lock.run === run && !found.summary.faults.length) {
    await settleLocks(found.fileId, run, { seen: found.lock, left: true });
  }
  // what the run said stays, unless it was a question that is no more
  if (!found && !['interrupted', 'other'].includes(notice?.kind)) noticed(notice);
}

/** Removes the copies of rolled back units; what the plugin refuses now is tried again. */
function retryBacks(open = false) {
  retry = retry.then(() => waiting.length && backAll(open)).catch(() => {});
  return retry;
}

/** True while a rolled back unit still has two copies: nothing new is planned or run then. */
async function extraCopies() {
  if (!waiting.length) return false;
  const pending = () => noticed({ kind: 'rollback', text: MOVE_TEXTS.rollbackPending(waiting[0].name) });
  // said before the wait: the copies are removed one page at a time
  pending();
  await retryBacks(true);
  if (!waiting.length) return false;
  pending();
  return true;
}

// FR-5.7, last sentence: Penpot undid a change after the plugin had read it back. Which one is not told in a way to
// rely on, so every unit of the run is read again
async function checkMoved() {
  rolled = false;
  if (!moved.length) return;
  let states;
  for (let tries = 1; !states; tries += 1) {
    try {
      ({ states } = await readStates(moved.map((m) => m.unitId)));
    } catch {
      if (tries === CHECK_TRIES) {
        noticed({ kind: 'unchecked', text: MOVE_TEXTS.unchecked });
        return;
      }
      await pause();
    }
  }
  for (const unit of [...moved]) {
    const now = states.find((s) => s.id === unit.unitId);
    if (!now || now.parentId === unit.homeId || !moved.includes(unit)) continue;
    moved = moved.filter((m) => m !== unit);
    waiting.push(unit);
    dispatch({ type: 'rollback', name: unit.name });
  }
  await retryBacks();
}

function onRollback() {
  // during a run it is read between two units
  if (active) rolled = true;
  else if (moved.length && Date.now() - moved[moved.length - 1].at < ROLLBACK_MS) checkMoved();
}

function onPageChange(pageId) {
  if (!active) return;
  const asked = active.pending.indexOf(pageId);
  if (asked >= 0) active.pending.splice(0, asked + 1);
  else if (pageId !== active.page) {
    active.userMoved = true;
    dispatch({ type: 'page-changed' });
  }
}

function onMessage(event) {
  if (!relocationBuilt() || !isFromPluginHost(event)) return; // PYA VULN-010
  const { type, payload } = event.data ?? {};
  if (type === PluginMessageType.PAGE_CHANGE) {
    onPageChange(payload?.pageId);
    retryBacks();
    // the page of a unit in progress may be open again, also during the run that left it
    if (locked ? active?.userMoved : found) pageBack(payload?.pageId);
  }
  else if (type !== PluginMessageType.FILE_CHANGE) return;
  else if (payload?.event === 'contentrollback') onRollback();
  else if (payload?.event === 'filechange') {
    // another file: nothing planned, approved or running is about this one
    reading += 1;
    forgetRun();
    held = [];
    found = null;
    readAgain = false;
    dispatch({ type: 'reload' });
    checkLock();
  }
}

function forgetRun() {
  moved = [];
  waiting = [];
  rolled = false;
  keptRun = null;
  retry = Promise.resolve();
  clearTimeout(retryTimer);
}

if (typeof window !== 'undefined') window.addEventListener('message', onMessage);

$isStreaming.listen((streaming) => {
  if (streaming) dispatch({ type: 'turn' });
  else {
    retryBacks();
    showSoon();
  }
});

$openUserTurns.listen((open) => { if (!open) showSoon(); });

export function __setDsMoveTransport(fn, secondRead = 0) {
  transport = fn;
  secondReadMs = secondRead;
}

export function resetDsMoveStoreForTests() {
  transport = null;
  secondReadMs = SECOND_READ_MS;
  readAgain = false;
  reading += 1;
  held = [];
  active = null;
  locked = false;
  ended = Promise.resolve();
  found = null;
  browserRun = null;
  forgetRun();
  $moveRunning.set(false);
  $dsMove.set(INITIAL_MOVE);
}
