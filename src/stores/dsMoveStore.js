// SRS-25 FR-5: plan, approve, run, stop and continue a move. The plugin reads and writes one step per message; the
// state is moved only by runReducer (utils/dsMove.js). Nothing is written without a call of `approve`, which only a
// button of the plan makes (FR-5.4). Agents and scripts have no way to this store.
import { atom } from 'nanostores';
import { ClientQueryType as T, PluginMessageType } from '@/types/types';
import { sendMessageToPlugin } from '@/utils/pluginUtils';
import { isFromPluginHost } from '@/utils/messageSource';
import { HOME, inHome, placeKind, storedOf } from '@/utils/dsHome';
import { buildPlan, chosen, INITIAL_MOVE, leftText, recordAction, runReducer } from '@/utils/dsMove';
import { MOVE_TEXTS } from '@/assets/moveTexts';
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

const full = ({ path, name }) => (path ? `${path} / ${name}` : name);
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

/** A new plan of the units `only` names, else of all that are out of place. It writes nothing. */
async function readPlan(only, later = false, homeAs = null) {
  const mine = ++reading;
  dispatch({ type: 'reading' });
  planMarks = $dsHomeMarks.get();
  try {
    const state = await readHomeNow({ force: true });
    const units = state.units.filter((u) => !only || u.id === only);
    // FR-5.11: a way out is planned before its home is saved, so every unit is read
    const strays = units.filter((u) => homeAs || placeKind(u, state.home)).map((u) => u.id);
    const read = await readUnits(strays, state, mine);
    if (!read || mine !== reading) return null;
    // the whole home says which board holds a family (FR-1.4), also for a plan of one unit
    held = state.units.filter((u) => inHome(u, state.home));
    const all = only ? [...held, ...units.filter((u) => !inHome(u, state.home))] : state.units;
    const plan = buildPlan({ id: `plan-${++plans}`, home: state.home, units: all, pages: state.pages, homeAs, ...read });
    // the plan of one unit is that of Finish the move: its click is the approval, and no dialog shows it
    dispatch({ type: 'planned', plan: { ...plan, quiet: !!only, later } });
    return $dsMove.get().plan;
  } catch {
    if (mine === reading) dispatch({ type: 'read-failed', notice: { kind: 'read', text: MOVE_TEXTS.systemUnread } });
    return null;
  }
}

/** FR-5.1. Refused while a record waits: it is settled first (FR-5.16). */
export async function makePlan({ later = false, homeAs = null } = {}) {
  // SRS-25 §9.4: nothing is read while relocation is switched off
  if (!relocationBuilt()) return null;
  // a run that is starting keeps its plan, and so its result
  if (stateIs('running') || stateIs('reading') || (locked && stateIs('approved'))) return null;
  // a unit in flight of a stopped run is not settled yet
  await ended;
  if (await extraCopies() || stateIs('reading') || await judgeRecord()) return null;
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
  if (await extraCopies() || await judgeRecord()) return null;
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

/** One unit; a refusal of the plugin stops the run with its reason. */
async function moveOne(runId, unit, homeId, arrived) {
  const mates = [...held.filter((u) => u.top.id === homeId), ...arrived.filter((u) => u.homeId === homeId)]
    .filter((u) => sameFamily(u.family, unit.family)).map((u) => u.id);
  const res = await send(T.MOVE_UNIT, {
    runId,
    target: { id: unit.id, type: 'layer' },
    expects: { ...unit.state, homeId, mates, copyId: unit.copyId },
  });
  const { reason, fixed, failed, unknown, bound, copyId } = res.payload ?? {};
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
  let index = 0;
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

/** The run of exactly the plan that was approved. True when the plugin began it. */
async function runApproved(plan, finish) {
  const stillApproved = () => stateIs('approved') && $dsMove.get().approvedId === plan.id;
  // another approval than the one this run was started with: the user clicks again
  const drop = () => { if (stateIs('approved')) dispatch({ type: 'stop' }); };
  let runId;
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
    const begun = await send(T.MOVE_BEGIN, { label: MOVE_TEXTS.versionLabel, finish });
    if (!begun.success) {
      if (stillApproved()) dispatch({ type: 'begin-failed', notice: refused(begun.payload?.reason) });
      return false;
    }
    runId = begun.payload.runId;
    active = { page: userPage, pending: [], userMoved: false };
    moved = [];
    rolled = false;
    // a stop, a turn or another choice while the version was saved has ended the approval
    dispatch({ type: 'begin-ok', version: begun.payload.version, planId: plan.id, linked: chosen(plan).length - chosen({ units }).length });
    if (!stateIs('running')) {
      drop();
      return true;
    }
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
    if (runId) await send(T.MOVE_END, { runId });
  }
  return !!runId;
}

/** Runs the approved plan; without an approval it does nothing. `finish` names the component of a record. */
export async function startRun({ finish } = {}) {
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
    else ran = await runApproved(plan, finish);
  } finally {
    locked = false;
    active = null;
    $moveRunning.set(false);
    release();
  }
  if (!ran) return;
  if (rolled) await checkMoved();
  await judgeRecord();
}

/** FR-5.8: settles a record first, then a new plan of what is left, which needs a new approval. */
export async function continueMove() {
  await makePlan();
}

const readRecord = () => ask(T.READ_DS, { part: 'record' });

/** What the record asks for, from the main and the copy as the plugin reads them now (FR-5.16). */
async function judge(read) {
  if (!read.record) return { action: 'none', unit: null };
  const state = await readHomeNow({ force: true });
  const id = state.units.find((u) => u.componentIds.includes(read.record.c))?.id;
  const unit = (id && (await readStates([id])).states[0]) || null;
  const home = !!unit && inHome({ top: { id: unit.top ?? unit.pageId, pageId: unit.pageId } }, state.home);
  return { unit, action: recordAction(read.record, { unit, copy: !!read.copy }, { session: read.session, now: Date.now(), inHome: home }) };
}

const noticed = (notice) => patch({ notice });
const dropRecordNotice = () => {
  if (['interrupted', 'other'].includes($dsMove.get().notice?.kind)) noticed(null);
};
const interrupted = (unit, text) => {
  const name = full(unit);
  const screen = unit.topName ?? '';
  return { kind: 'interrupted', name, screen, text: text(name, screen) };
};

async function judgeRecord() {
  if (!relocationBuilt()) return false;
  try {
    const read = await readRecord();
    const { record } = read;
    const { action, unit } = await judge(read);
    if (action === 'other') noticed({ kind: 'other', text: MOVE_TEXTS.someoneElse });
    else if (action === 'ask') noticed(interrupted(unit, (name, screen) => MOVE_TEXTS.interrupted(screen, name)));
    else {
      // no copy is named, so nothing but the record is written
      if (action === 'clear') await send(T.MOVE_BACK, { unitId: unit?.id, componentId: record.c });
      dropRecordNotice();
    }
    return action === 'other' || action === 'ask';
  } catch {
    return false;
  }
}

/**
 * FR-5.16: at the start, after a run and for another file. A record that needs nothing is cleared without a word.
 * @returns {Promise<boolean>} true when a message waits, and no new plan may start
 */
export async function checkRecord() {
  await ended;
  return judgeRecord();
}

/** FR-5.16: a click that approves that one unit as it is now; a version is saved first. */
export async function finishMove() {
  await ended;
  if ($dsMove.get().notice?.kind !== 'interrupted') return;
  const read = await readRecord();
  const { action, unit: main } = await judge(read);
  const plan = action === 'ask' ? await readPlan(main.id) : null;
  const unit = plan?.units[0];
  // the message of the record stays, with what stood in the way
  const still = (why) => noticed({ ...interrupted(main, (name, screen) => MOVE_TEXTS.interrupted(screen, name)), why });
  // the plan of a finish is never shown, so it does not stay
  const drop = () => {
    const { plan: left, notice } = $dsMove.get();
    if (stateIs('planned') && left.quiet) {
      dispatch({ type: 'new-plan' });
      noticed(notice);
    }
  };
  if (action === 'ask' && !plan) {
    const { notice } = $dsMove.get();
    if (notice?.kind === 'read') still(notice.text);
    else await judgeRecord();
    return;
  }
  if (!unit) {
    const left = plan?.left[0];
    if (!left) {
      await judgeRecord();
      return;
    }
    dispatch({ type: 'new-plan' });
    still(MOVE_TEXTS.cannotFinish(leftText(left.why)));
    return;
  }
  // the copy is read from Penpot; one that is gone or elsewhere is placed again
  if (read.copy?.pageId === unit.from.pageId) unit.copyId = read.copy.id;
  approve();
  await startRun({ finish: read.record.c });
  drop();
  const { notice } = $dsMove.get();
  if (['refused', 'read'].includes(notice?.kind)) still(notice.text);
}

/** FR-5.16: the main stays in its screen and the copy goes. */
export async function removeCopy() {
  await ended;
  if ($dsMove.get().notice?.kind !== 'interrupted') return;
  try {
    const read = await readRecord();
    const { action, unit } = await judge(read);
    if (action === 'ask' && read.copy) {
      const { openPageId } = await readHomeNow();
      const elsewhere = read.copy.pageId !== openPageId;
      if (elsewhere) await ask(T.OPEN_PAGE, { pageId: read.copy.pageId });
      const res = await send(T.MOVE_BACK, { unitId: unit.id, copyId: read.copy.id, remove: true });
      if (elsewhere) await send(T.OPEN_PAGE, { pageId: openPageId });
      // the copy was put somewhere else: it is not removed, and that is said
      if (res.payload?.reason === 'moved') {
        noticed(interrupted(unit, MOVE_TEXTS.copyMoved));
        return;
      }
    }
  } catch {
    // the record stays, and it is judged again
  }
  await judgeRecord();
}

/** The record stays in the file and the message returns the next time. */
export const closeNotice = () => noticed(null);

/** FR-5.9: the dialog asks first. */
export async function restoreVersion() {
  await ended;
  const { version } = $dsMove.get();
  if (!version || stateIs('running')) return;
  const res = await send(T.RESTORE_VERSION, { createdAt: version.createdAt, label: version.label });
  if (res.success) dispatch({ type: 'new-plan' });
  else noticed({ kind: 'restore', text: MOVE_TEXTS.restoreFailed });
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
    if (res.payload?.copyLeft) noticed({ kind: 'kept', text: MOVE_TEXTS.copyKept(unit.name) });
  }
  if (waiting.length) {
    noticed({ kind: 'rollback', text: MOVE_TEXTS.rollbackPending(waiting[0].name) });
    retryTimer = setTimeout(retryBacks, RETRY_MS);
  } else if ($dsMove.get().notice?.kind === 'rollback') noticed(null);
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
  }
  else if (type !== PluginMessageType.FILE_CHANGE) return;
  else if (payload?.event === 'contentrollback') onRollback();
  else if (payload?.event === 'filechange') {
    // another file: nothing planned, approved or running is about this one
    reading += 1;
    forgetRun();
    held = [];
    dispatch({ type: 'reload' });
    checkRecord();
  }
}

function forgetRun() {
  moved = [];
  waiting = [];
  rolled = false;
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

export function __setDsMoveTransport(fn) {
  transport = fn;
}

export function resetDsMoveStoreForTests() {
  transport = null;
  reading += 1;
  held = [];
  active = null;
  locked = false;
  ended = Promise.resolve();
  forgetRun();
  $moveRunning.set(false);
  $dsMove.set(INITIAL_MOVE);
}
