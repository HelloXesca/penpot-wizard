// Engine B: runs prepared scripts inside the Penpot plugin realm
// (SRS-3 FR-1.3, FR-1.4, FR-4.5, FR-7.3; plan v2 sections 4.4 and 4.5).
//
// Talks to src/plugin/script/scriptRunner.js (WP-1.6) through sendMessageToPlugin:
//   SCRIPT_CAPS  {}                                         -> { evaluator, fetchRemoved, ... }
//   SCRIPT_RUN   { runId, source, lineOffset, guardParams, limits, onError, surface, apiFnNames?, toolIds?, dropEmpty? }
//                                                           -> { success, message, payload: EngineOutcome }
//   SCRIPT_ABORT { runId }                                  -> { known }
//
// PUBLIC API
//   createPluginEngine({ send?, setTimer?, clearTimer?, now? }) -> engine { id: 'plugin', prepareMode, probe(), run(opts) }
//   pluginEngine                 default instance (real sendMessageToPlugin)
//   normalizeOutcome(response, ctx) -> EngineOutcome   ALL field mapping from the plugin reply lives here
//
// run() never throws. On signal abort it sends exactly one SCRIPT_ABORT. If no
// reply arrives (tab frozen, plugin closed) it returns a Timeout outcome with
// undo.grouped false; after an abort it waits at most maxSyncSliceMs + ABORT_GRACE_MS.

import { sendMessageToPlugin } from '@/utils/pluginUtils';
import { ClientQueryType } from '@/types/types';
import { ABORT_GRACE_MS, PROBE_TIMEOUT_MS, SCRIPT_RUN_GRACE_MS } from '../config.js';

export const PLUGIN_ENGINE_ID = 'plugin';

const num = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function emptyOutcome(name, message, extra = {}) {
  return {
    ok: false,
    error: { name, message },
    logs: [],
    ops: 0,
    opsSucceeded: 0,
    createdShapeIds: [],
    undo: { grouped: false, rolledBack: false },
    durationMs: 0,
    ...extra,
  };
}

/**
 * Map a SCRIPT_RUN reply (`{ success, message, payload }`) to an EngineOutcome.
 * Aligned with scriptRunner.js (WP-1.6): payload is the outcome itself with
 * error { name, message, code?, originalName?, line?, column?, rawPosition?, stack?, call? },
 * createdShapeIds (ledger + untracked), createdShapeIdsTruncated?, undo { grouped, rolledBack,
 * rollbackFailures?, ungrouped? }, saved, iterations, durationMs.
 * A reply without an outcome (plugin not wired, standalone mock, handler crash)
 * becomes EngineUnavailable.
 */
export function normalizeOutcome(response, { durationMs = 0 } = {}) {
  const payload = isObj(response) && isObj(response.payload) ? response.payload : null;
  if (!payload || typeof payload.ok !== 'boolean') {
    const why = (payload && typeof payload.error === 'string' && payload.error)
      || (isObj(response) && typeof response.message === 'string' && response.message)
      || 'no reply';
    return emptyOutcome('EngineUnavailable', `The plugin could not run the script (${why}).`, { durationMs });
  }
  const p = payload;
  const out = {
    ok: p.ok === true && !p.error,
    logs: Array.isArray(p.logs) ? p.logs : [],
    ops: num(p.ops),
    opsSucceeded: num(p.opsSucceeded),
    createdShapeIds: Array.isArray(p.createdShapeIds) ? p.createdShapeIds.filter((id) => typeof id === 'string') : [],
    undo: {
      grouped: p.undo?.grouped === true,
      rolledBack: p.undo?.rolledBack === true,
    },
    durationMs: Number.isFinite(p.durationMs) ? p.durationMs : durationMs,
  };
  if (Number.isFinite(p.createdShapeIdsTruncated)) out.createdCount = p.createdShapeIdsTruncated;
  if (Array.isArray(p.createdComponentIds)) out.createdComponentIds = p.createdComponentIds;
  if (p.openedPage) out.openedPage = p.openedPage;
  if (Array.isArray(p.looseRemoved)) out.looseRemoved = p.looseRemoved.map(String); // SRS-34 FR-8.13
  if (p.notice) out.notice = p.notice; // SRS-10 FR-12.3
  if (p.refusedDeletions) out.refusedDeletions = p.refusedDeletions; // SRS-38 FR-2.2
  if (p.textFit) Object.assign(out, { textFit: p.textFit, textFitNote: p.textFitNote, textFitMore: p.textFitMore }); // SRS-40 FR-2
  if (p.loose) Object.assign(out, { loose: p.loose, looseMore: p.looseMore }); // SRS-42 FR-1.1
  if (p.place) out.place = p.place; // SRS-43 FR-1.1
  if (Array.isArray(p.undo?.rollbackFailures)) out.undo.rollbackFailures = p.undo.rollbackFailures.map(String);
  if (Array.isArray(p.undo?.ungrouped) && p.undo.ungrouped.length) out.undo.ungrouped = p.undo.ungrouped.map(String);
  if (Number.isFinite(p.iterations)) out.iterations = p.iterations;
  if (p.saved !== undefined) out.saved = p.saved;
  if ('result' in p && p.result !== undefined) out.result = p.result;
  if (!out.ok) {
    const e = isObj(p.error) ? p.error : { name: 'ScriptError', message: typeof p.error === 'string' ? p.error : 'The script failed.' };
    const error = { name: typeof e.name === 'string' ? e.name : 'ScriptError', message: typeof e.message === 'string' ? e.message : '' };
    for (const k of ['code', 'originalName', 'rule']) if (typeof e[k] === 'string') error[k] = e[k];
    if (Number.isInteger(e.line)) error.line = e.line;
    if (Number.isInteger(e.column)) error.column = e.column;
    if (isObj(e.rawPosition) && Number.isInteger(e.rawPosition.line)) error.rawPosition = { line: e.rawPosition.line, column: e.rawPosition.column };
    if (isObj(e.call)) error.call = e.call;
    if (Array.isArray(e.issues)) error.issues = e.issues;
    if (typeof e.stack === 'string') error.stack = e.stack; // used for position mapping only, never shown
    out.error = error;
  }
  return out;
}

export function createPluginEngine({
  send = sendMessageToPlugin,
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (t) => clearTimeout(t),
  now = () => Date.now(),
} = {}) {
  async function probe() {
    try {
      const res = await send(ClientQueryType.SCRIPT_CAPS, {}, { timeoutMs: PROBE_TIMEOUT_MS });
      const caps = isObj(res?.payload) ? res.payload : {};
      if (caps.pluginUnavailable) return { ok: false, reason: 'the Penpot plugin is not connected' };
      if (res?.success !== true) return { ok: false, reason: res?.message || 'SCRIPT_CAPS failed', caps };
      if (!caps.evaluator || caps.evaluator === 'none') return { ok: false, reason: 'the plugin has no script evaluator', caps };
      // PYA VULN-018: without the host's constructor taming a script could reach the raw penpot.
      if (caps.ctorTamed === false) return { ok: false, reason: 'the plugin realm does not tame the evaluation constructor', caps };
      return { ok: true, caps };
    } catch (err) {
      return { ok: false, reason: err instanceof Error ? err.message : String(err) };
    }
  }

  async function run({ runId, prepared, limits, onError, surface, apiFnNames, toolIds, pageId, boardId, signal, dropEmpty } = {}) {
    const t0 = now();
    const elapsed = () => Math.max(0, now() - t0);
    try {
      if (signal?.aborted) {
        return emptyOutcome('Aborted', 'The script was cancelled before it started.');
      }
      const payload = {
        runId,
        source: prepared.source,
        lineOffset: prepared.lineOffset,
        guardParams: prepared.guardParams,
        limits,
        onError: onError === 'rollback' ? 'rollback' : 'keep',
        surface,
      };
      if (Array.isArray(apiFnNames)) payload.apiFnNames = apiFnNames;
      if (Array.isArray(toolIds)) payload.toolIds = toolIds;
      if (pageId) payload.pageId = pageId;
      if (boardId) payload.boardId = boardId;
      if (dropEmpty) payload.dropEmpty = true;
      const timeoutMs = limits.timeoutMs + SCRIPT_RUN_GRACE_MS;

      let abortTimer = null;
      let onAbort = null;
      let abortSent = false;
      const aborted = new Promise((resolve) => {
        onAbort = () => {
          if (abortSent) return;
          abortSent = true;
          Promise.resolve()
            .then(() => send(ClientQueryType.SCRIPT_ABORT, { runId }, { timeoutMs: PROBE_TIMEOUT_MS }))
            .catch(() => {});
          abortTimer = setTimer(() => resolve('abort-timeout'), (limits.maxSyncSliceMs || 0) + ABORT_GRACE_MS);
        };
        signal?.addEventListener?.('abort', onAbort, { once: true });
      });

      try {
        const reply = Promise.resolve()
          .then(() => send(ClientQueryType.SCRIPT_RUN, payload, { timeoutMs }))
          .then((response) => ({ response }), (err) => ({ err }));
        const first = await Promise.race([reply, aborted]);
        if (first === 'abort-timeout') {
          return emptyOutcome('Aborted',
            'The script was cancelled; the plugin did not confirm in time, so how much of it ran is unknown. Inspect the canvas before continuing.',
            { durationMs: elapsed() });
        }
        if (first.err) {
          return emptyOutcome(abortSent ? 'Aborted' : 'Timeout',
            abortSent
              ? 'The script was cancelled; the plugin did not reply.'
              : `The plugin did not reply within ${Math.round(timeoutMs / 1000)} s (tab frozen or plugin closed). Part of the script may have run; inspect the canvas before retrying.`,
            { durationMs: elapsed() });
        }
        return normalizeOutcome(first.response, { durationMs: elapsed() });
      } finally {
        signal?.removeEventListener?.('abort', onAbort);
        if (abortTimer !== null) clearTimer(abortTimer);
      }
    } catch (err) {
      return emptyOutcome('EngineUnavailable', `The plugin engine failed: ${err instanceof Error ? err.message : String(err)}`, { durationMs: elapsed() });
    }
  }

  return Object.freeze({ id: PLUGIN_ENGINE_ID, prepareMode: 'instrument', probe, run });
}

export const pluginEngine = createPluginEngine();
