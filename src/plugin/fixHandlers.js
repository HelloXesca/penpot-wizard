// SRS-26 FR-3.5 to FR-3.9: CHECK_FIX reads, APPLY_FIX writes. Only the panel sends them. The reply holds ids and codes;
// every sentence is in the panel.
import { ClientQueryType } from '../types/types';
import { fileThreads } from './api10/comments';
import { fail, ok, pp } from './api10/common';
import { runCheckedWrites } from './checkedWrite';
import { FIX_KINDS } from './fixKinds';
import { waitForLayout } from './layoutWait';

const MAX_TARGETS = 100;
let running = false;
let moveProbe = () => false; // SRS-25: a design system move

export const setMoveProbe = (fn) => {
  moveProbe = fn;
};
export const fixRunning = () => running;

const refuse = (reason) => fail(reason, { reason });

/** The first reason this payload may not be run, or null. The order is that of FR-3.7 and FR-3.6. */
function refusal(payload, ctx, penpot) {
  if (ctx.turn().active) return 'turn';
  if (running) return 'busy';
  if (moveProbe()) return 'move';
  const { kind, pageId, targets, expects } = payload;
  if (pageId !== null && pageId !== penpot.currentPage.id) return 'page';
  const k = FIX_KINDS[kind];
  const sane = k && Array.isArray(targets) && Array.isArray(expects) && expects.length === targets.length && targets.length <= (k.max ?? MAX_TARGETS)
    && targets.every((t) => t?.type === k.target && typeof t.id === 'string') && new Set(targets.map((t) => t.id)).size === targets.length;
  if (!sane) return 'bad';
  if (targets.some((t) => t.type === 'asset' && t.libraryId !== penpot.library.local.id)) return 'foreign';
  return null;
}

/** How many comment threads belong to this board, or null when they cannot be read. */
async function commentsOn(penpot, boardId) {
  try {
    return (await fileThreads({ page: penpot.currentPage })).filter((t) => t.board?.id === boardId).length;
  } catch {
    return null;
  }
}

async function handleFix(payload, ctx, dryRun) {
  const penpot = pp();
  const why = refusal(payload, ctx, penpot);
  if (why) return refuse(why);
  const kind = FIX_KINDS[payload.kind];
  const checked = kind.check(penpot, payload);
  if (checked.reason) return refuse(checked.reason);
  running = !dryRun;
  // taken before any wait: the page must be the same after it
  const pageId = penpot.currentPage.id;
  /** FR-3.6: what is checked again after a wait, before anything is removed. */
  const guard = () => {
    if (ctx.turn().active) return 'turn';
    if (moveProbe()) return 'move';
    if (penpot.currentPage.id !== pageId) return 'page';
    const again = kind.check(penpot, payload);
    // what the check read now is what a kind finishes with
    Object.assign(checked.args ?? {}, again.args);
    return again.reason ?? null;
  };
  try {
    const wait = () => waitForLayout(2000);
    // Penpot selects each instance it places: the user's selection comes back, without what was replaced
    const chosen = kind.settle && !dryRun ? Array.from(penpot.selection ?? [], (s) => s.id) : null;
    const result = await runCheckedWrites(penpot, kind, { ...payload, args: checked.args }, { dryRun, wait, guard });
    try {
      if (chosen && penpot.currentPage.id === pageId) penpot.selection = chosen.map((id) => penpot.currentPage.getShapeById(id)).filter(Boolean);
    } catch {
      // the fix is done; only the selection is another
    }
    // FR-3.4: what a kind reads now for its preview; ids and values only
    if (dryRun && kind.preview) result.preview = kind.preview(penpot, { ...payload, args: checked.args });
    // inside the gate's undo block, so the layout is part of the same step (U-3)
    // D-4.4-2: a comment on a part that is a top board loses its board with it
    for (const [i, seen] of (result.seen ?? []).entries()) {
      if (seen?.topBoard) seen.comments = await commentsOn(penpot, payload.targets[i].id);
    }
    if (kind.hold && !kind.settle && !dryRun) await wait();
    return ok('Fix', result);
  } finally {
    running = false;
  }
}

export const fixHandlers = {
  [ClientQueryType.CHECK_FIX]: { run: (p, ctx) => handleFix(p, ctx, true), gate: {} },
  [ClientQueryType.APPLY_FIX]: { run: (p, ctx) => handleFix(p, ctx, false), gate: { undo: true } },
};
