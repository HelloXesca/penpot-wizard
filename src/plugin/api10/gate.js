// The gate every plugin query passes through (SRS-10 FR-1.3, FR-2.6, FR-2.7, FR-9.4, FR-12.3).
// Tools called from chat and from scripts (api.* dispatches here too) get the same checks.
//
// meta = {
//   pageWrite?: true        wrong-page guard (FR-2.6) and the other-page shape check (FR-2.7);
//                           a `pageId` in the payload is only used for the guard and removed
//   undo?: true             one undo block per call, unless a script run's block is open (FR-1.3)
//   destructive?: true | (payload) => boolean   checkpoint first (FR-9.4)
//   projectComments?: true  the comments changed: the project search index is told (SRS-23 FR-2.10)
//   pageRead?: true | (payload, result) => boolean   counts as a page read (FR-2.6)
// }
// Handlers get (payload, ctx) with ctx.ensureCheckpoint(op) for operations whose destructiveness
// is only known inside the handler (FR-4.3, FR-4.4: more than 50 shapes changed).
import { errorText, fail, pp, shapeOnCurrentPage } from './common';
import { outerUndoOpen } from './undoDepth';
import { keepUndoOpen } from '../undoKeep';
import { beforeRequest, afterRequest } from './touched';
import { afterTool, beforeTool } from '../textFit';
import { afterWrite, beforeWrite } from '../offScreen';
import { deletionRefusal } from '../script/protected';
import { beginProjectWrite, endProjectWrite, noteCommentWrite } from '../projectAssets';
import {
  checkPageWrite,
  ensureCheckpoint,
  getTurnState,
  notePageRead,
  takeRollbackNotice,
} from './turnState';

const ID_KEYS = ['shapeId', 'parentId', 'boardId', 'groupId'];
const ID_LIST_KEYS = ['shapeIds'];

/** Shape ids a write payload targets (top level and `params`, as DRAW_SHAPE nests them). */
export function targetIds(payload) {
  const ids = [];
  for (const src of [payload, payload?.params]) {
    if (!src || typeof src !== 'object') continue;
    for (const k of ID_KEYS) if (typeof src[k] === 'string' && src[k]) ids.push(src[k]);
    for (const k of ID_LIST_KEYS) if (Array.isArray(src[k])) ids.push(...src[k].filter((x) => typeof x === 'string'));
  }
  return [...new Set(ids)];
}

function stripPageId(payload) {
  if (!payload || typeof payload !== 'object') return payload;
  const { pageId: _top, ...rest } = payload;
  if (rest.params && typeof rest.params === 'object' && 'pageId' in rest.params) {
    const { pageId: _inner, ...params } = rest.params;
    rest.params = params;
  }
  return rest;
}

const pageIdOf = (payload) => payload?.pageId ?? payload?.params?.pageId ?? null;

const truthy = (v, ...args) => (typeof v === 'function' ? !!v(...args) : !!v);

export async function runGated(type, payload, handler, meta = {}) {
  let input = payload;
  // SRS-15 R-1: a request the panel sends for its own UI (Show on a finding) must not take the
  // rollback notice that belongs to the agent's next tool result (FR-12.3). Nor does a call inside a script, whose
  // reply the agent may never see. `keepNotice`: a tool's request whose reply the tool does not give to the agent.
  const withNotice = payload?.fromPanel === true || payload?.keepNotice === true || outerUndoOpen() ? (r) => r : takeNotice;

  if (meta.pageWrite) {
    const refusal = checkPageWrite(pageIdOf(payload));
    if (refusal) return withNotice(fail(refusal, { pageGuard: true }));
    for (const id of targetIds(payload)) {
      const r = shapeOnCurrentPage(id);
      // Only refuse shapes found on another page; unknown ids are the handler's to report.
      if (r.elsewhere) return withNotice(fail(r.error, { pageGuard: true }));
    }
    input = stripPageId(payload);
  }

  const kept = deletionRefusal(type, input); // SRS-38 FR-3.1
  if (kept) return withNotice(fail(kept));

  if (meta.destructive && truthy(meta.destructive, payload)) {
    const ck = await ensureCheckpoint(meta.operation ?? type.toLowerCase().replace(/_/g, '-'));
    if (!ck.ok) return withNotice(fail(ck.message, { checkpointFailed: true }));
  }

  // SRS-15 FR-21.2: remember what the agent touched (reads parents before the handler runs).
  const pre = beforeRequest(type, payload, meta);
  const ctx = { ensureCheckpoint, turn: getTurnState };
  const texts = beforeTool(type, input); // SRS-40 FR-2.1
  const moves = beforeWrite(type, input); // SRS-43 FR-1.1
  const history = pp()?.history;
  const grouping = !!meta.undo && !outerUndoOpen() && typeof history?.undoBlockBegin === 'function';
  // SRS-23 FR-2.4: every write marks the project index, and counts as running until its handler ends.
  const writes = !!(meta.undo || meta.pageWrite || meta.destructive);
  const write = writes ? beginProjectWrite() : null;
  let blockId;
  let release;
  let result;
  try {
    if (grouping) {
      blockId = history.undoBlockBegin();
      release = keepUndoOpen(history, blockId);
    }
    result = await handler(input, ctx);
  } catch (err) {
    result = fail(errorText(err));
  } finally {
    if (writes) endProjectWrite(write, meta.projectLists);
    // Also after a failure: the comment may have been written.
    if (meta.projectComments) noteCommentWrite();
    release?.();
    if (grouping) {
      try {
        history.undoBlockFinish(blockId);
      } catch (err) {
        console.warn('[gate] undoBlockFinish failed: ' + errorText(err));
      }
    }
  }

  if (texts && result?.success) result = await afterTool(texts, result);
  if (pre) afterRequest(type, payload, result, pre);
  if (moves && result?.success) result = afterWrite(moves, type, input, result);
  if (result?.success && meta.pageRead && truthy(meta.pageRead, payload, result)) notePageRead();
  return withNotice(result);
}

function takeNotice(result) {
  const notice = takeRollbackNotice();
  if (!notice || !result || typeof result !== 'object') return result;
  return {
    ...result,
    message: `${result.message ?? ''} ${notice}`.trim(),
    payload: { ...(result.payload ?? {}), notice },
  };
}
