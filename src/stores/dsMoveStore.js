// SRS-25 FR-5: plan, approve, run, stop and continue a move. The plugin reads and writes one step per message; the
// state is moved only by runReducer (utils/dsMove.js). Nothing is written without a call of `approve`, which only a
// button of the plan makes (FR-5.4). Agents and scripts have no way to this store.
import { atom } from 'nanostores';
import { ClientQueryType as T, PluginMessageType } from '@/types/types';
import { sendMessageToPlugin } from '@/utils/pluginUtils';
import { isFromPluginHost } from '@/utils/messageSource';
import { HOME, inHome, placeKind } from '@/utils/dsHome';
import { buildPlan, chosen, INITIAL_MOVE, recordAction, runReducer } from '@/utils/dsMove';
import { MOVE_TEXTS } from '@/assets/moveTexts';
import { readHome, WORK_MS } from '@/stores/dsHomeStore';
import { $fix, $moveRunning } from '@/stores/fixStore';
import { $isStreaming } from '@/stores/streamingMessageStore';

const PAUSE_MS = 30;
const PROGRESS_AFTER_MS = 1000;
const ROLLBACK_MS = 10000; // Penpot tells of an undone change a few seconds after the write
const IDS_PER_READ = 50;

export const $dsMove = atom(INITIAL_MOVE);

let transport = null;
let reading = 0; // grows when a read is no longer wanted
let plans = 0;
let held = []; // the units of the home read, for the families (FR-5.17)
let active = null; // the run: { page, pending, userMoved }
let last = null; // the unit moved last, for a rollback: { unitId, copyId, homeId, name, at }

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

/** The units as they are now and every copy, or null when the read was stopped or a page cannot be read. */
async function readUnits(ids, state, mine) {
  const homeIds = state.home.places.map((p) => p.boardId).filter(Boolean);
  const states = [];
  let homes = [];
  let from = 0;
  do {
    const part = await ask(T.READ_DS, { part: 'units', ids: ids.slice(from, from + IDS_PER_READ), homeIds, pageId: state.openPageId });
    states.push(...part.units);
    homes = part.home;
    from += IDS_PER_READ;
  } while (from < ids.length && mine === reading);
  const started = Date.now();
  let step = await ask(T.READ_DS, { part: 'copies', start: true, units: ids, workMs: WORK_MS });
  while (mine === reading && !step.done && !step.failed) {
    if (Date.now() - started >= PROGRESS_AFTER_MS) patch({ progress: step.page });
    await new Promise((r) => setTimeout(r, PAUSE_MS));
    step = await ask(T.READ_DS, { part: 'copies', workMs: WORK_MS });
  }
  if (mine !== reading) return null;
  if (step.failed) {
    dispatch({ type: 'read-failed', notice: { kind: 'read', text: MOVE_TEXTS.readFailed(step.failed.pageName) } });
    return null;
  }
  return { states, homes, counts: step.counts, linksTo: step.linksTo, flows: step.flows };
}

/** A new plan of the units `only` names, else of all that are out of place. It writes nothing. */
async function readPlan(only) {
  const mine = ++reading;
  dispatch({ type: 'reading' });
  try {
    const state = await readHomeNow({ force: true });
    const units = state.units.filter((u) => !only || u.id === only);
    const strays = units.filter((u) => placeKind(u, state.home)).map((u) => u.id);
    const read = await readUnits(strays, state, mine);
    if (!read || mine !== reading) return null;
    // the whole home says which board holds a family (FR-1.4), also for a plan of one unit
    held = state.units.filter((u) => inHome(u, state.home));
    const all = only ? [...held, ...units.filter((u) => !inHome(u, state.home))] : state.units;
    dispatch({
      type: 'planned',
      plan: buildPlan({ id: `plan-${++plans}`, home: state.home, units: all, pages: state.pages, ...read }),
    });
    return $dsMove.get().plan;
  } catch {
    if (mine === reading) dispatch({ type: 'read-failed', notice: { kind: 'read', text: MOVE_TEXTS.refused.lost } });
    return null;
  }
}

/** FR-5.1. Refused while a record waits: it is settled first (FR-5.16). */
export async function makePlan() {
  if (stateIs('running') || stateIs('reading')) return;
  if (await checkRecord()) return;
  await readPlan();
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

// D-5.3-5: the board of the home that does not exist yet, as the Component Builder makes it
async function createBoard({ pageId, name }) {
  const { page } = await ask(T.READ_DS, { part: 'units', ids: [], pageId });
  const res = await send(T.DRAW_SHAPE, {
    shapeType: 'board',
    pageId,
    params: {
      name, x: page.minX - 1000 - HOME.gap, y: page.minY, width: 1000, height: 800,
      flex: {
        dir: 'row', wrap: 'wrap', rowGap: 20, columnGap: 20, verticalPadding: 20, horizontalPadding: 20,
        layoutHorizontalSizing: 'fix', layoutVerticalSizing: 'auto',
      },
    },
  });
  return res.success ? res.payload.shape.id : null;
}

/** One unit; a refusal of the plugin stops the run with its reason. */
async function moveOne(runId, unit, homeId, moved) {
  const mates = [...held.filter((u) => u.top.id === homeId), ...moved.filter((u) => u.homeId === homeId)]
    .filter((u) => sameFamily(u.family, unit.family)).map((u) => u.id);
  const res = await send(T.MOVE_UNIT, {
    runId,
    target: { id: unit.id, type: 'layer' },
    expects: { ...unit.state, homeId, mates, copyId: unit.copyId },
  });
  const { status, reason, copyId } = res.payload ?? {};
  if (reason === 'turn') dispatch({ type: 'turn' });
  else if (reason === 'page') dispatch({ type: 'page-changed' });
  // an answer that got lost says nothing about the unit: the saved version is the safe way back
  else if (!res.success) dispatch({ type: reason === 'lost' || res.payload?.outcomeUnknown ? 'unit-stuck' : 'unit-failed' });
  else if (status === 'fixed') {
    dispatch({ type: 'unit-fixed' });
    moved.push({ id: unit.id, family: unit.family, homeId });
    last = { unitId: unit.id, copyId, homeId, name: unit.name, at: Date.now() };
  } else dispatch({ type: `unit-${status}` });
}

async function runUnits(runId, plan) {
  const units = chosen(plan);
  const moved = [];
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
    if (created && here.some((u) => !u.to.boardId)) {
      boardId = await createBoard(created);
      if (!boardId) {
        dispatch({ type: 'unit-start', index: index + 1, name: created.name });
        dispatch({ type: 'unit-failed' });
        return;
      }
    }
    for (const unit of here) {
      if (!stateIs('running')) return;
      index += 1;
      dispatch({ type: 'unit-start', index, name: unit.name });
      await moveOne(runId, unit, unit.to.boardId ?? boardId, moved);
    }
  }
}

const refused = (reason) => ({ kind: 'refused', text: MOVE_TEXTS.refused[reason] ?? MOVE_TEXTS.refused.lost });

/** Runs the approved plan; without an approval it does nothing. `finish` names the component of a record. */
export async function startRun({ finish } = {}) {
  if (!stateIs('approved') || active) return;
  const why = ($isStreaming.get() && 'turn') || ($fix.get().running && 'fix');
  if (why) {
    dispatch({ type: 'begin-failed', notice: refused(why) });
    return;
  }
  const { plan } = $dsMove.get();
  $moveRunning.set(true);
  let runId;
  try {
    const userPage = (await readHomeNow()).openPageId;
    const begun = await send(T.MOVE_BEGIN, { label: MOVE_TEXTS.versionLabel, finish });
    if (!begun.success) {
      dispatch({ type: 'begin-failed', notice: refused(begun.payload?.reason) });
      return;
    }
    runId = begun.payload.runId;
    active = { page: userPage, pending: [], userMoved: false };
    last = null;
    // a stop or a turn while the version was saved has ended the approval
    dispatch({ type: 'begin-ok', version: begun.payload.version });
    if (!stateIs('running')) return;
    await runUnits(runId, plan);
    dispatch({ type: 'end' });
    // FR-5.10: back to the user's page, unless they moved, or an agent now works on the open one
    if (!active.userMoved && !$isStreaming.get()) await openPage(userPage);
  } catch {
    dispatch({ type: 'begin-failed', notice: refused('lost') });
    dispatch({ type: 'stop' });
  } finally {
    if (runId) await send(T.MOVE_END, { runId });
    active = null;
    $moveRunning.set(false);
    if (runId) await checkRecord();
  }
}

/** FR-5.8: settles a record first, then a new plan of what is left, which needs a new approval. */
export async function continueMove() {
  await makePlan();
}

const readRecord = () => ask(T.READ_DS, { part: 'record' });

/** What the record asks for, from what the plugin reads now (FR-5.16). */
async function judge(read) {
  const state = read.unit ? await readHomeNow() : null;
  const { unit } = read;
  const home = !!unit && inHome({ top: { id: unit.top ?? unit.pageId, pageId: unit.pageId } }, state.home);
  return recordAction(read.record, { unit, copy: !!read.copy }, { session: read.session, now: Date.now(), inHome: home });
}

const noticed = (notice) => patch({ notice });
const dropRecordNotice = () => {
  if (['interrupted', 'other'].includes($dsMove.get().notice?.kind)) noticed(null);
};

/**
 * FR-5.16: at the start, after a run and for another file. A record that needs nothing is cleared without a word.
 * @returns {Promise<boolean>} true when a message waits, and no new plan may start
 */
export async function checkRecord() {
  try {
    const read = await readRecord();
    const action = read.record ? await judge(read) : 'none';
    if (action === 'other') noticed({ kind: 'other', text: MOVE_TEXTS.someoneElse });
    else if (action === 'ask') {
      const name = full(read.unit);
      const screen = read.unit.topName ?? '';
      noticed({ kind: 'interrupted', name, screen, text: MOVE_TEXTS.interrupted(screen, name) });
    } else {
      // no copy is named, so nothing but the record is written
      if (action === 'clear') await send(T.MOVE_BACK, { unitId: read.unit?.id });
      dropRecordNotice();
    }
    return action === 'other' || action === 'ask';
  } catch {
    return false;
  }
}

/** FR-5.16: a click that approves that one unit as it is now; a version is saved first. */
export async function finishMove() {
  if ($dsMove.get().notice?.kind !== 'interrupted') return;
  const read = await readRecord();
  if (!read.record || await judge(read) !== 'ask') {
    await checkRecord();
    return;
  }
  const plan = await readPlan(read.unit.id);
  const unit = plan?.units[0];
  if (!unit) {
    await checkRecord();
    return;
  }
  // the copy is read from Penpot; one that is gone or elsewhere is placed again
  if (read.copy?.pageId === unit.from.pageId) unit.copyId = read.copy.id;
  approve();
  await startRun({ finish: read.record.c });
}

/** FR-5.16: the main stays in its screen and the copy goes. */
export async function removeCopy() {
  if ($dsMove.get().notice?.kind !== 'interrupted') return;
  try {
    const read = await readRecord();
    if (read.record && read.unit && read.copy) {
      const { openPageId } = await readHomeNow({ force: true });
      const elsewhere = read.copy.pageId !== openPageId;
      if (elsewhere) await ask(T.OPEN_PAGE, { pageId: read.copy.pageId });
      await send(T.MOVE_BACK, { unitId: read.unit.id, copyId: read.copy.id });
      if (elsewhere) await send(T.OPEN_PAGE, { pageId: openPageId });
    }
  } catch {
    // the record stays, and checkRecord says so again
  }
  await checkRecord();
}

/** The record stays in the file and the message returns the next time. */
export const closeNotice = () => noticed(null);

/** FR-5.9: the dialog asks first. */
export async function restoreVersion() {
  const { version } = $dsMove.get();
  if (!version || stateIs('running')) return;
  const res = await send(T.RESTORE_VERSION, { createdAt: version.createdAt, label: version.label });
  if (res.success) dispatch({ type: 'new-plan' });
}

// FR-5.7, last sentence: Penpot undid a change after the plugin had read it back
async function onRollback() {
  const unit = last;
  if (!unit || (!active && Date.now() - unit.at >= ROLLBACK_MS)) return;
  const res = await send(T.MOVE_BACK, { unitId: unit.unitId, copyId: unit.copyId, homeId: unit.homeId });
  if (res.success && !res.payload.inHome) {
    last = null;
    dispatch({ type: 'rollback', name: unit.name });
  }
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
  if (!isFromPluginHost(event)) return; // PYA VULN-010
  const { type, payload } = event.data ?? {};
  if (type === PluginMessageType.PAGE_CHANGE) onPageChange(payload?.pageId);
  else if (type !== PluginMessageType.FILE_CHANGE) return;
  else if (payload?.event === 'contentrollback') onRollback();
  else if (payload?.event === 'filechange') {
    // another file: nothing planned, approved or running is about this one
    reading += 1;
    last = null;
    held = [];
    dispatch({ type: 'reload' });
    checkRecord();
  }
}

if (typeof window !== 'undefined') window.addEventListener('message', onMessage);

$isStreaming.listen((streaming) => {
  if (streaming) dispatch({ type: 'turn' });
});

export function __setDsMoveTransport(fn) {
  transport = fn;
}

export function resetDsMoveStoreForTests() {
  transport = null;
  reading += 1;
  held = [];
  active = null;
  last = null;
  $moveRunning.set(false);
  $dsMove.set(INITIAL_MOVE);
}
