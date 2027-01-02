// Per-turn state kept in the plugin realm (SRS-10 FR-2.6, FR-9.4, FR-12.3). The UI sends
// TURN_BEGIN when the user sends a message and TURN_END when the turn stops. Kept here, not in the
// UI, so the same checks apply to tools called from chat and from scripts (api.*).
//
// Quint model: specs/quint/srs10_design_system.qnt (G_PAGE_CHECK, G_PAGE_ACTIVE, G_CHECKPOINT).
import { errorText, pp } from './common';
import { beginTouched, endTouched, resetTouched } from './touched';
import { beginFitTurn, turnMisfits } from '../textFit';

export const CHECKPOINT_PREFIX = 'AI Wizard checkpoint: ';
export const CHECKPOINTS_KEPT = 10;

const fresh = () => ({
  active: false,
  turnId: null, // set by the UI; a TURN_END for another turn is ignored (PYA VULN-007)
  label: '',
  observedPageId: null, // the page the agent last read, or the page at turn start
  checkpoint: null, // { label, createdAt } once saved in this turn
  rollbackNotice: false, // FR-12.3: Penpot undid changes since the last tool result
  rollbackTold: false, // a script's answer said it before the event came
});

let state = fresh();
let rollbacks = 0; // for a script to tell whether one happened while it ran; never reset
export const rollbackCount = () => rollbacks;

export const getTurnState = () => ({ ...state });

/** Tests only. */
export const resetTurnState = () => {
  state = fresh();
  resetTouched();
};

const currentPageId = () => pp()?.currentPage?.id ?? null;
const fileId = () => pp()?.currentFile?.id ?? true;

export function beginTurn({ label, turnId, rootTurnId, review, health } = {}) {
  state = {
    ...fresh(),
    rollbackNotice: state.rollbackNotice, // FR-12.3: Penpot may undo the last change of a turn after it ended
    active: true,
    turnId: turnId ?? null,
    label: String(label ?? ''),
    observedPageId: currentPageId(),
  };
  beginFitTurn(rootTurnId ?? turnId); // SRS-40 FR-3.2
  // SRS-15 FR-21.2: the touched shapes of the user's turn outlive its review turn (same rootTurnId).
  beginTouched({ turnId: turnId ?? null, rootTurnId: rootTurnId ?? null, review: review === true, health: health === true });
  return { observedPageId: state.observedPageId };
}

/** Ends the turn. A late TURN_END from an earlier turn leaves the current turn alone. */
export function endTurn({ turnId } = {}) {
  if (turnId != null && state.turnId != null && turnId !== state.turnId) return { ignored: true };
  state = { ...fresh(), rollbackNotice: state.rollbackNotice };
  endTouched();
  return turnMisfits(); // SRS-40 FR-3.2: the chat names them
}

/** A page read (get-current-page, get-pages, get-page of the current page, open-page...). */
export function notePageRead(pageId = currentPageId()) {
  state.observedPageId = pageId;
  state.rollbackTold = false; // a rollback after this read is another one
}

/** After restore-version or a rollback the agent must read the page again (FR-9.3, FR-12.3). */
export function markPageContextChanged() {
  state.observedPageId = null;
}

export function noteRollback() {
  rollbacks += 1;
  state.rollbackNotice = !state.rollbackTold && fileId(); // the file it is about
  state.rollbackTold = false;
  markPageContextChanged();
}

/** FR-12.3: a script's own answer says it. `came`: the event is here already, else the notice it brings is dropped. */
export function noteRollbackTold(came) {
  takeRollbackNotice();
  state.rollbackTold = !came;
  markPageContextChanged();
}

/** FR-12.3: returns the notice once, then clears it. */
export function takeRollbackNotice() {
  const about = state.rollbackNotice;
  if (!about) return null;
  state.rollbackNotice = false;
  if (about !== fileId()) return null; // another file is open now
  return 'Penpot undid recent changes in this file. Read the page again before you continue.';
}

/**
 * FR-2.6 wrong-page guard. Returns null when the write may go ahead, otherwise the refusal.
 * - pageId given and not the current page: refuse (Penpot ignores writes to other pages, S-2).
 * - no pageId: refuse if the user is on another page than the one the agent last read.
 */
export function checkPageWrite(pageId) {
  const page = pp()?.currentPage;
  if (!page) return 'No page is open.';
  if (pageId && pageId !== page.id) {
    const target = Array.from(pp()?.currentFile?.pages ?? []).find((p) => p.id === pageId);
    if (!target) return `Page ${pageId} not found.`;
    return `Page "${target.name}" is not open. Call open-page first, or ask the user to open it.`;
  }
  if (!pageId && state.observedPageId === null && state.active) {
    return `The page may have changed since you last read it. Read page "${page.name}" again, then repeat the call.`;
  }
  if (!pageId && state.observedPageId && state.observedPageId !== page.id) {
    return `The user switched to page "${page.name}" since you last read the page. Read it again, then repeat the call.`;
  }
  return null;
}

/**
 * FR-9.4: save a version before the first destructive operation of a turn. Returns
 * { ok: true, saved } or { ok: false, message }. One checkpoint per turn.
 */
export async function ensureCheckpoint(operation) {
  if (state.checkpoint) return { ok: true, saved: false, checkpoint: state.checkpoint };
  const file = pp()?.currentFile;
  const label = (CHECKPOINT_PREFIX + (state.label || operation || 'agent change').slice(0, 60)).slice(0, 80);
  try {
    if (!file || typeof file.saveVersion !== 'function') throw new Error('versions are not available');
    const version = await file.saveVersion(label);
    state.checkpoint = { label, createdAt: toIso(version?.createdAt) };
  } catch (err) {
    return {
      ok: false,
      message: `Could not save a version before ${operation}, so nothing was changed. (${errorText(err)})`,
    };
  }
  pruneCheckpoints().catch(() => {});
  return { ok: true, saved: true, checkpoint: state.checkpoint };
}

const toIso = (d) => {
  if (!d) return null;
  const date = d instanceof Date ? d : new Date(d);
  return Number.isNaN(date.getTime()) ? String(d) : date.toISOString();
};

/** FR-9.5: keep the newest CHECKPOINTS_KEPT checkpoints this plugin saved for this user. */
export async function pruneCheckpoints() {
  const p = pp();
  const file = p?.currentFile;
  const me = p?.currentUser?.id;
  if (!file?.findVersions || !me) return { removed: 0 };
  const versions = Array.from((await file.findVersions()) ?? []);
  const mine = versions
    .filter((v) => String(v.label ?? '').startsWith(CHECKPOINT_PREFIX) && v.createdBy?.id === me && !v.isAutosave)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  let removed = 0;
  for (const v of mine.slice(CHECKPOINTS_KEPT)) {
    try {
      await v.remove();
      removed += 1;
    } catch {
      // keep going: pruning is best effort
    }
  }
  return { removed };
}
