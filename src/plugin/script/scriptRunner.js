// Plugin script runner, engine B (SRS-3 FR-1.3, FR-1.4, FR-4.5, FR-4.7, FR-4.9,
// FR-4.11, FR-4.12, FR-4.14, FR-5.1..5.3; plan v2 sections 3.1, 4.2..4.5, WP-1.6;
// Quint model specs/quint/srs3_hardening.qnt).
//
// Bundled into plugin.js (SES compartment): no SES-rejected token classes in
// this file (direct-eval call, dynamic-import call, HTML comment open/close),
// not even in comments or strings.
//
// PUBLIC API
//   handleScriptRun(payload)   -> Promise<{ success, message, payload: EngineOutcome }>  (never throws)
//   handleScriptAbort({ runId }) -> { success: true, message, payload: { known } }
//   configureScriptRunner(deps) -> runner   (plugin.js calls it once, after hardening)
//   createScriptRunner(deps)    -> { handleScriptRun, handleScriptAbort, activeRunId() }
//     deps.getPenpot  () => the REAL penpot (default: globalThis.penpot, read per run)
//     deps.refs       PRIVATE { setTimeout, clearTimeout, now, Function } captured before hardening
//     deps.caps       SCRIPT_CAPS report (evaluator kind)
//     deps.evaluator  optional, default createEvaluator({ ...caps, Function: refs.Function })
//     deps.tools      scriptable tool definitions for the `api` facade (default [])
//   RUNNER_DEFAULT_LIMITS, ERROR_TYPES
//
// SCRIPT_RUN payload
//   { runId: string, source: string (prepareScript(code).source, NOT wrapped),
//     lineOffset?: number (prepared.lineOffset, default 2), limits?: Partial<RUNNER_DEFAULT_LIMITS>,
//     onError?: 'keep' | 'rollback', surface?: 'penpot' | 'api' | 'both' (default 'both'),
//     apiFnNames?: string[], toolIds?: string[], dropEmpty?: boolean,
//     pageId?: string (refused with 'Aborted' when it is not the open page; checked at the start only) }
//
// EngineOutcome (plan 4.4, plus a few extra fields)
//   { ok, engine: 'plugin', runId, surface,
//     result?,              JSON clone; { truncated: true, bytes, preview } past maxResultBytes;
//                           live shapes become { id, type, name } (warning logged)
//     error?: { name, message, code?, originalName?, line?, column?, rawPosition?, stack?, call? },
//                           name is the run-script error type of plan 4.3; line is the model line
//                           (stack line - lineOffset); column is the column in the INSTRUMENTED
//                           line (best effort): the UI remaps with
//                           mapRuntimePosition(prepared, error.rawPosition)
//     logs: string[],       '[level] text', capped by maxLogLines/maxLogBytes, runner notes last
//     ops, opsSucceeded, iterations,
//     createdShapeIds,      ledger IDs (intercepted creates + facade) then untrackedShapeIds
//     untrackedShapeIds,    made besides the ledger, as inside a clone (reported, never deleted by itself)
//     looseRemoved?,        loose shapes removed from the page after a failed script of one screen
//     undo: { grouped, rolledBack, rollbackFailures?, ungrouped? },
//     saved: true | false | 'timeout' | 'unsupported',
//     durationMs }
//
// RUN WRAPPER ORDER (plan 3.1, adjusted by the Quint review)
//   Busy check (one run at a time; set synchronously) -> payload/engine checks
//   -> waitForLayoutUpdate (bounded by layoutWaitMs, raced; failures logged, not fatal; abortable)
//   -> flags on the REAL penpot (throwValidationErrors = true,
//   naturalChildOrdering = true; the facade forces naturalChildOrdering false per call)
//   -> undoBlockBegin -> evaluate with endowments { penpot: guarded proxy, api, utils, console,
//   Promise (per-run handled subclass), __pwChk, __pwAwait }, raced by guard.race (deadline + abort)
//   -> END OF RUN (every path): run token off, guard.end(), revokeGuardedPenpot, pending
//   sleeps cancelled, console closed -> api calls still in flight awaited (bounded by
//   INFLIGHT_GRACE_MS) -> only if the script wrote: waitForLayoutUpdate again (at most
//   AFTER_LAYOUT_WAIT_MS; inside the undo block, so late layout changes stay in the same undo
//   step; it also makes the save wait short) -> undoBlockFinish EXACTLY once (if begun).
//   Every api.* call counts as an op, so a script that only reads through api.* waits too. The
//   QuickJS engine has no such wait (an older gap).
//   A failed run of one screen (pageId) without rollback removes what it left loose on the page root, inside the
//   block (SRS-34 FR-8.13; removeLoose in api10/ownShapes.js).
//   -> rollback (only a failed run with onError 'rollback'; AFTER the undo
//   block is closed, as in the Quint model, so each deletion may add its own undo entry)
//   -> flags restored (every path) -> waitForSave (bounded by saveWaitMs, raced) -> respond.
//
// ROLLBACK DECISIONS
//   - Only ledger IDs are deleted, newest first (ledger.rollback). What was made inside them
//     (ledger.inner) counts as the script's; any other layer, drawn meanwhile or older, does not.
//   - A ledger shape that is already gone (deleted with a rolled-back parent, or by the
//     script) counts as deleted.
//   - A ledger shape with a descendant the script did not create (e.g. `group` or a board
//     the script moved pre-existing shapes into) is NOT deleted, because deleting it would
//     delete those shapes. A group is ungrouped instead when penpot.ungroup exists (listed in
//     undo.ungrouped); anything else is kept and reported in rollbackFailures with a log note.
//     "Created" = ledger IDs plus ledger.inner (api10/ownShapes.js).

import { enterOuterUndo, leaveOuterUndo } from '../api10/undoDepth';
import { keepUndoOpen } from '../undoKeep';
import { removeOwn, removeLoose, insideOf, foreignIn, stillThere, LEFT } from '../api10/ownShapes';
import { noteScriptWrite, noteScriptCreated } from '../api10/touched';
import { beginRun, endRun, noteRunWrite } from '../textFit';
import { noteRollbackTold, rollbackCount, takeRollbackNotice } from '../api10/turnState';
import { pageById } from '../api10/common';
import { createGuard } from './guard';
import { createGuardedPenpot, createLedger, revokeGuardedPenpot, unwrapGuarded } from './guardedPenpot';
import { createApiFacade } from './apiFacade';
import { createScriptUtils } from './scriptUtils';
import { createEvaluator, WRAPPER_PREFIX, SCRIPT_SOURCE_URL } from './evaluator';
import { buildFunctionNames } from '@/codeMode/naming';
import { hostError, hostErrorInfo } from './hostErrors';

export const RUNNER_DEFAULT_LIMITS = Object.freeze({
  timeoutMs: 60000,
  maxSyncSliceMs: 2000,
  yieldEveryMs: 50,
  maxIterations: 2000000,
  maxOps: 500,
  maxCreatedShapes: 300,
  maxLogLines: 200,
  maxLogBytes: 8 * 1024,
  maxResultBytes: 16 * 1024,
  maxSleepMs: 5000,
  layoutWaitMs: 10000,
  saveWaitMs: 30000,
});

export const MAX_LIMIT = Object.freeze({ timeoutMs: 600000, layoutWaitMs: 60000, saveWaitMs: 120000, maxSleepMs: 600000 });

export const ERROR_TYPES = Object.freeze([
  'SyntaxError', 'ScriptError', 'ApiValidationError', 'ApiCallError', 'PermissionError',
  'LoopBudgetExceeded', 'SyncSliceExceeded', 'Timeout', 'LimitExceeded', 'Aborted',
  'EngineUnavailable', 'Busy',
]);
// Types a REGISTERED host error may report (guard, guarded penpot, runner, evaluator;
// see hostErrors.js). An error the host did not create is always a ScriptError, whatever
// its `name`/`code` say (security suite finding SPOOF).
const SELF_NAMED = new Set(['PermissionError', 'LoopBudgetExceeded', 'SyncSliceExceeded', 'Timeout', 'LimitExceeded', 'Aborted', 'EngineUnavailable']);
/** How long the end of a run waits for api calls still in flight before closing the undo block. */
export const INFLIGHT_GRACE_MS = 2000;
/** The longest wait for the layout after a script that wrote something (FR-4.12). */
export const AFTER_LAYOUT_WAIT_MS = 3000;

const MAX_REPORTED_IDS = 1000;
// the waits for calls in flight and for the layout after the script's own time
const KEEP_EXTRA_MS = 30000;
const MAX_CHECKED_COMPONENTS = 20;
const MAX_STACK_CHARS = 4000;
const PREVIEW_BYTES = 1024;
const UNDONE = 'Penpot undid recent changes in this file, so what this script did may not be there. Read the page again before you continue.';
const UNDONE_READ = 'Penpot undid recent changes in this file. Read the page again, then run this script again.';
const READS = /^(get|extract|generate)-/; // the api.* tools that change nothing
const STACK_POSITION_RE = /<anonymous>:(\d+):(\d+)/;
const STACK_SCRIPT_RE = new RegExp(SCRIPT_SOURCE_URL + ':(\\d+):(\\d+)');

// ---------------------------------------------------------------------------
// small helpers

function utf8Bytes(text) {
  let n = 0;
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c <= 0xdbff) {
      n += 4;
      i += 1;
    } else n += 3;
  }
  return n;
}

function cutToBytes(text, maxBytes) {
  let n = 0;
  let i = 0;
  for (; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    const w = c < 0x80 ? 1 : c < 0x800 ? 2 : c >= 0xd800 && c <= 0xdbff ? 4 : 3;
    if (n + w > maxBytes) break;
    n += w;
    if (w === 4) i += 1;
  }
  return text.slice(0, i);
}

function safeString(v) {
  try {
    return String(v);
  } catch {
    return '[unprintable]';
  }
}

function makeError(name, message, code) {
  return hostError(name, message, { code });
}

const noop = () => {};
const uncurry = (fn) => Function.prototype.call.bind(fn);
const promiseThen = uncurry(Promise.prototype.then);

// Mark a promise handed to the script as handled: a script that awaits it still sees the
// rejection; an un-awaited (fire-and-forget) one is not an unhandled rejection of the host.
function handled(p) {
  promiseThen(p, undefined, noop);
  return p;
}

/**
 * The `Promise` binding endowed to a script (plugin engine, one class per run): a frozen
 * subclass of the realm Promise whose instances are marked handled at construction, so a
 * script's `Promise.reject(x)`, `new Promise(...)` or `Promise.resolve().then(f)` that nobody
 * awaits cannot surface as an unhandled rejection of host code. Derived promises (`then`,
 * `catch`, `all`, ...) use the same class (species). NOT covered: promises of the script's
 * own async functions (the language creates them from the intrinsic Promise), see SRS-3 16.6.
 */
function createScriptPromise(Base) {
  let internal = false;
  class ScriptPromise extends Base {
    constructor(executor) {
      super(executor);
      if (!internal) {
        internal = true;
        try {
          promiseThen(this, undefined, noop);
        } finally {
          internal = false;
        }
      }
    }
  }
  Object.freeze(ScriptPromise.prototype);
  return Object.freeze(ScriptPromise);
}

export function normalizeLimits(input) {
  const out = { ...RUNNER_DEFAULT_LIMITS };
  if (input && typeof input === 'object') {
    for (const key of Object.keys(RUNNER_DEFAULT_LIMITS)) {
      const v = input[key];
      if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
        out[key] = Math.floor(MAX_LIMIT[key] !== undefined ? Math.min(v, MAX_LIMIT[key]) : v);
      }
    }
  }
  return out;
}

function summarize(real) {
  let id;
  try {
    id = real.id;
  } catch {
    return null;
  }
  if (typeof id !== 'string') return null;
  const out = { id };
  try {
    if (typeof real.type === 'string') out.type = real.type;
    if (typeof real.name === 'string') out.name = real.name;
  } catch {
    // id only
  }
  return out;
}

const MAX_NODES = 20000;

// JSON-safe copy; live penpot objects (guarded wrappers) become { id, type, name }.
function toPlain(value, state, depth) {
  if (value === null) return null;
  const t = typeof value;
  if (t === 'string' || t === 'boolean' || t === 'number') return value;
  if (t === 'bigint') return String(value);
  if (t !== 'object') return undefined; // undefined, function, symbol
  const real = unwrapGuarded(value);
  if (real !== value) {
    state.live += 1;
    return summarize(real) || '[penpot object]';
  }
  state.nodes += 1;
  if (state.nodes > MAX_NODES) throw makeError('LimitExceeded', 'value has more than ' + MAX_NODES + ' nodes');
  if (depth > 32) return '[MaxDepth]';
  if (state.seen.has(value)) return '[Circular]';
  state.seen.add(value);
  try {
    if (Array.isArray(value)) {
      return value.map((x) => {
        const r = toPlain(x, state, depth + 1);
        return r === undefined ? null : r;
      });
    }
    if (typeof value.toJSON === 'function') return toPlain(value.toJSON(), state, depth + 1);
    const out = {};
    for (const key of Object.keys(value)) {
      const r = toPlain(value[key], state, depth + 1);
      if (r !== undefined) out[key] = r;
    }
    return out;
  } finally {
    state.seen.delete(value);
  }
}

function newPlainState() {
  return { seen: new Set(), nodes: 0, live: 0 };
}

function formatArg(v) {
  if (typeof v === 'string') return v;
  if (v !== null && typeof v === 'object' && unwrapGuarded(v) === v) {
    try {
      if (v instanceof Error) return v.name + ': ' + v.message;
    } catch {
      // fall through
    }
  }
  try {
    const text = JSON.stringify(toPlain(v, newPlainState(), 0));
    return text === undefined ? safeString(v) : text;
  } catch {
    return safeString(v);
  }
}

function createConsoleCapture({ maxLogLines, maxLogBytes }) {
  const lines = [];
  const notes = [];
  let bytes = 0;
  let dropped = 0;
  let full = false;
  let closed = false;

  const push = (level, args) => {
    if (closed) return;
    if (full) {
      dropped += 1;
      return;
    }
    let line = '[' + level + '] ' + args.map(formatArg).join(' ');
    const b = utf8Bytes(line);
    if (lines.length < maxLogLines && bytes + b <= maxLogBytes) {
      lines.push(line);
      bytes += b;
      return;
    }
    full = true;
    const room = maxLogBytes - bytes;
    if (lines.length < maxLogLines && room > 48) {
      line = cutToBytes(line, room - 8) + ' [cut]';
      lines.push(line);
      bytes += utf8Bytes(line);
    } else {
      dropped += 1;
    }
  };

  const make = (level) => (...args) => {
    push(level, args);
  };
  const consoleObj = Object.freeze({ log: make('log'), info: make('info'), warn: make('warn'), error: make('error'), debug: make('debug') });

  return {
    console: consoleObj,
    note: (level, text) => notes.push('[' + level + '] ' + text),
    close: () => {
      closed = true;
    },
    lines: () => {
      const out = lines.slice();
      if (full) out.push('[pw] log truncated: ' + dropped + ' more call(s) dropped (limits ' + maxLogLines + ' lines, ' + maxLogBytes + ' bytes)');
      return out.concat(notes);
    },
  };
}

function cloneResult(value, maxResultBytes, note) {
  if (value === undefined) return undefined;
  let text;
  try {
    const state = newPlainState();
    const plain = toPlain(value, state, 0);
    if (state.live > 0) {
      note('warn', 'the result contained ' + state.live + ' live penpot object(s); returned { id, type, name } summaries');
    }
    text = JSON.stringify(plain);
  } catch (err) {
    note('warn', 'the result is not JSON-serialisable: ' + (err && err.message ? err.message : safeString(err)));
    return { unserializable: true, message: err && err.message ? String(err.message) : safeString(err) };
  }
  if (text === undefined) return undefined;
  const bytes = utf8Bytes(text);
  if (bytes > maxResultBytes) {
    note('warn', 'the result is ' + bytes + ' bytes, over the ' + maxResultBytes + ' byte limit; truncated');
    return { truncated: true, bytes, preview: cutToBytes(text, Math.min(PREVIEW_BYTES, maxResultBytes)) };
  }
  return JSON.parse(text);
}

// The reported type comes from the host-error registry (identity), never from the error's
// own `name`/`code`/`issues`, which a script controls.
function describeError(err, lineOffset) {
  if (err === null || (typeof err !== 'object' && typeof err !== 'function')) {
    return { name: 'ScriptError', message: 'the script threw a non-error value: ' + formatArg(err) };
  }
  const host = hostErrorInfo(err);
  let name = 'Error';
  let message = '';
  let stack;
  try {
    name = safeString(err.name);
    message = err.message === undefined ? '' : safeString(err.message);
    stack = typeof err.stack === 'string' ? err.stack : undefined;
  } catch {
    // hostile error object: keep defaults
  }
  const out = { name: 'ScriptError', message };
  if (host && host.name === 'ApiError') {
    const issues = host.issues;
    out.name = Array.isArray(issues) ? 'ApiValidationError' : 'ApiCallError';
    out.call = { fn: host.fn, toolId: host.toolId };
    if (Array.isArray(issues)) out.call.issues = JSON.parse(JSON.stringify(issues));
  } else if (host && host.name === 'SyntaxError' && host.phase === 'compile') {
    out.name = 'SyntaxError';
  } else if (host && SELF_NAMED.has(host.name)) {
    out.name = host.name;
  } else if (name !== 'Error') {
    out.originalName = name;
  }
  if (host && host.code) out.code = host.code;
  if (stack) {
    out.stack = stack.length > MAX_STACK_CHARS ? stack.slice(0, MAX_STACK_CHARS) : stack;
    const m = STACK_SCRIPT_RE.exec(stack) || STACK_POSITION_RE.exec(stack);
    if (m) {
      const rawLine = Number(m[1]);
      const rawColumn = Number(m[2]);
      const line = rawLine - lineOffset;
      if (line >= 1) {
        out.rawPosition = { line: rawLine, column: rawColumn };
        out.line = line;
        out.column = Math.max(1, line === 1 ? rawColumn - WRAPPER_PREFIX.length : rawColumn);
      }
    }
  }
  return out;
}

// SRS-25 FR-1.6: the components of the file, to tell which ones a run made (by api.* or raw calls)
function componentIds(penpot) {
  try {
    return penpot.library.local.components.map((c) => c.id);
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// runner

export function createScriptRunner(deps = {}) {
  const getPenpot = deps.getPenpot || (() => globalThis.penpot);
  const refs = deps.refs || {};
  const schedule = refs.setTimeout || (typeof setTimeout === 'function' ? setTimeout : null);
  const cancel = refs.clearTimeout || (typeof clearTimeout === 'function' ? clearTimeout : null);
  const now = refs.now || Date.now;
  const caps = deps.caps || {};
  const evaluator = deps.evaluator || createEvaluator({ evaluator: caps.evaluator, Function: refs.Function });
  const tools = Array.isArray(deps.tools) ? deps.tools : [];
  const allNames = buildFunctionNames(tools.map((t) => t.id));

  let active = null;

  function boundedWait(start, ms, run) {
    return new Promise((resolve) => {
      let done = false;
      let timer = null;
      const failed = (err) => finish({ status: 'error', code: err?.code, message: err && err.message ? '' + err.message : safeString(err) }); // SRS-45: no global, it may answer after the close
      const finish = (r) => {
        if (done) return;
        done = true;
        if (timer !== null && cancel) cancel(timer);
        resolve(r);
      };
      if (schedule) timer = schedule(() => finish({ status: 'timeout' }), ms);
      if (run) run.abortWaiters.push(() => finish({ status: 'aborted' }));
      let pending;
      try {
        pending = start();
      } catch (err) {
        failed(err);
        return;
      }
      Promise.resolve(pending).then(() => finish({ status: 'ok' }), failed);
    });
  }

  function selectTools(payload) {
    let list = tools;
    if (Array.isArray(payload.toolIds)) {
      const ids = new Set(payload.toolIds);
      list = list.filter((t) => ids.has(t.id));
    }
    if (Array.isArray(payload.apiFnNames)) {
      const names = new Set(payload.apiFnNames);
      list = list.filter((t) => names.has(allNames.get(t.id)));
    }
    return list;
  }

  // Caps are checked and the op reserved at CALL time (the facade reserves synchronously),
  // so 10 000 un-awaited calls with maxOps 20 start at most 20 tool calls. Every promise
  // returned to the script is marked handled and tracked in `inflight` (the end of the run
  // waits for it, bounded, so late shapes still land in the ledger and the undo block).
  // `api` has a null prototype: writing through Object.getPrototypeOf(api) cannot reach
  // the shared Object.prototype.
  function buildApi(selected, { ledger, guard, penpot, limits, inflight, dropEmpty, onChange }) {
    const facade = createApiFacade({ tools: selected, ledger, guard, penpot, dropEmpty });
    const names = buildFunctionNames(selected.map((t) => t.id));
    const api = Object.create(null);
    for (const tool of selected) {
      const fn = names.get(tool.id);
      const inner = facade[fn];
      api[fn] = (args) => {
        if (ledger.ops >= limits.maxOps) {
          return handled(Promise.reject(makeError('LimitExceeded', 'PW_LIMIT_EXCEEDED: more than ' + limits.maxOps + ' operations in one script', 'PW_LIMIT_EXCEEDED')));
        }
        if (tool.createsShapes && ledger.createdCount + ledger.pendingCreates >= limits.maxCreatedShapes) {
          return handled(Promise.reject(makeError('LimitExceeded', 'PW_LIMIT_EXCEEDED: more than ' + limits.maxCreatedShapes + ' shapes created in one script (api.' + fn + ')', 'PW_LIMIT_EXCEEDED')));
        }
        if (!READS.test(tool.id)) onChange();
        const p = handled(inner(args));
        inflight.add(p);
        promiseThen(p, () => inflight.delete(p), () => inflight.delete(p));
        return p;
      };
    }
    return Object.freeze(api);
  }

  function earlyOutcome(runId, name, message, t0) {
    return {
      ok: false, engine: 'plugin', runId, error: { name, message }, logs: [], ops: 0, opsSucceeded: 0, iterations: 0,
      createdShapeIds: [], untrackedShapeIds: [], undo: { grouped: false, rolledBack: false }, saved: 'unsupported',
      durationMs: now() - t0,
    };
  }

  async function runScript(payload) {
    const t0 = now();
    const p = payload && typeof payload === 'object' ? payload : {};
    const runId = p.runId;
    if (active) return earlyOutcome(runId, 'Busy', 'another script run (' + active.runId + ') is still active; wait for it to finish', t0);
    if (typeof p.source !== 'string') return earlyOutcome(runId, 'ScriptError', 'SCRIPT_RUN payload.source must be a string', t0);
    const penpot = getPenpot();
    if (!penpot) return earlyOutcome(runId, 'EngineUnavailable', 'penpot is not available in the plugin realm', t0);
    if (evaluator.kind === 'none') return earlyOutcome(runId, 'EngineUnavailable', 'no evaluator is available in the plugin realm', t0);
    if (!schedule) return earlyOutcome(runId, 'EngineUnavailable', 'no private timer reference', t0);

    const run = { runId, live: true, aborted: false, guard: null, abortWaiters: [] };
    run.abort = (reason) => {
      run.aborted = true;
      if (run.guard) run.guard.abort(reason);
      for (const w of run.abortWaiters.splice(0)) w();
    };
    active = run; // set synchronously: a concurrent SCRIPT_RUN sees Busy
    const rollbacksBefore = rollbackCount();
    beginRun(); // SRS-40 FR-2

    const limits = normalizeLimits(p.limits);
    const surface = p.surface === 'api' || p.surface === 'penpot' ? p.surface : 'both';
    const onError = p.onError === 'rollback' ? 'rollback' : 'keep';
    const lineOffset = typeof p.lineOffset === 'number' && Number.isFinite(p.lineOffset) ? p.lineOffset : 2;
    const logs = createConsoleCapture(limits);
    const ledger = createLedger();

    let error = null;
    let failed = false; // separate from `error`: a script may throw null or undefined
    let result;
    let guard = null;
    const inflight = new Set();
    let iterations = 0;
    let savedFlags = null;
    let grouped = false;
    let rolledBack = false;
    let rollbackFailures;
    const ungrouped = [];
    let untracked = [];
    let cleared = { loose: [], gone: new Set() }; // SRS-34 FR-8.13
    let componentsBefore = null;
    let wroteRaw = false; // a property set or a method that changes something, on the raw penpot
    let wroteApi = false; // an api.* call that changes something
    let saved = 'unsupported';
    let laidOut = 'missing'; // what the wait after the script said

    try {
      // 1. layout (bounded, abortable, not fatal)
      if (typeof penpot.waitForLayoutUpdate === 'function') {
        const r = await boundedWait(() => penpot.waitForLayoutUpdate(limits.layoutWaitMs), limits.layoutWaitMs, run);
        if (r.status === 'timeout') logs.note('pw', 'waitForLayoutUpdate did not settle within ' + limits.layoutWaitMs + ' ms');
        if (r.status === 'error') logs.note('pw', 'waitForLayoutUpdate failed: ' + r.message);
      }
      if (run.aborted) throw makeError('Aborted', 'PW_ABORTED: the run was aborted before the script started', 'PW_ABORTED');

      // SRS-34 FR-8: a script of one screen starts only with its page open (raw penpot is not gated)
      if (p.pageId && penpot.currentPage?.id !== p.pageId) throw makeError('Aborted', 'PW_PAGE: The user opened another page.', 'PW_ABORTED');

      // 2. the components before the run
      componentsBefore = componentIds(penpot);

      // 3. flags on the REAL penpot (scripts cannot touch flags: denied in the proxy)
      try {
        const flags = penpot.flags;
        if (flags && typeof flags === 'object') {
          savedFlags = { throwValidationErrors: flags.throwValidationErrors, naturalChildOrdering: flags.naturalChildOrdering };
          flags.throwValidationErrors = true;
          flags.naturalChildOrdering = true;
        }
      } catch (err) {
        logs.note('pw', 'could not set penpot.flags: ' + (err && err.message));
      }

      // 4. undo block
      let blockId;
      let undoBegun = false;
      let release;
      try {
        const history = getPenpot().history; // SRS-45 FR-3.1: throws once the plugin is closed
        if (history && typeof history.undoBlockBegin === 'function') {
          blockId = history.undoBlockBegin();
          undoBegun = true;
          release = keepUndoOpen(history, blockId, limits.timeoutMs + KEEP_EXTRA_MS);
          enterOuterUndo(); // SRS-10 FR-1.3: api.* calls inside the run do not open their own block
        }
      } catch (err) {
        logs.note('pw', 'undoBlockBegin failed: ' + (err && err.message));
      }

      let proxy;
      let utilsCtl;
      try {
        guard = createGuard({
          limits: {
            maxIterations: limits.maxIterations, maxSyncSliceMs: limits.maxSyncSliceMs,
            timeoutMs: limits.timeoutMs, yieldEveryMs: limits.yieldEveryMs,
          },
          now, schedule, cancel,
        });
        run.guard = guard;
        const isLive = () => {
          if (!run.live) return false;
          const s = guard.state();
          return !s.ended && !s.tripped;
        };
        proxy = surface === 'api' ? undefined : createGuardedPenpot(penpot, {
          guard, ledger, helpers: { insideOf, foreignIn }, limits: { maxOps: limits.maxOps, maxCreatedShapes: limits.maxCreatedShapes },
          // SRS-45 AC-3: a script that goes on after the plugin is closed holds its `penpot` still
          runToken: () => run.live && !!getPenpot(),
          onWrite: (info) => {
            wroteRaw = true;
            noteRunWrite(info);
            (deps.onWrite ?? noteScriptWrite)(info); // SRS-15 FR-21.2: raw writes count as touched
          },
        });
        const api = surface === 'penpot' ? undefined : buildApi(selectTools(p), { ledger, guard, penpot, limits, inflight, dropEmpty: p.dropEmpty === true, onChange: () => { wroteApi = true; } });
        utilsCtl = createScriptUtils({ maxSleepMs: limits.maxSleepMs, schedule, cancel, isLive, tick: guard.check });
        if (run.aborted) guard.abort('the run was aborted');

        const endowments = {
          penpot: proxy, api, utils: utilsCtl.utils, console: logs.console,
          Promise: createScriptPromise(Promise),
          __pwChk: guard.check, __pwAwait: guard.awaitHook,
        };
        let promise;
        try {
          promise = evaluator.evaluate(p.source, endowments);
        } catch (err) {
          promise = Promise.reject(err);
        }
        // the script promise may settle after the race (leftover continuation): never unhandled
        handled(Promise.resolve(promise));
        result = await guard.race(promise);
      } catch (err) {
        failed = true;
        error = err;
      } finally {
        // END OF RUN: nothing the script still holds may act from here on (G_LATE, G_REVOKE)
        run.live = false;
        if (guard) {
          guard.end('the script run has ended');
          iterations = guard.state().iterations;
        }
        if (proxy) revokeGuardedPenpot(proxy);
        if (utilsCtl) utilsCtl.dispose();
        logs.close();
        // api calls still running (a tool cannot be cancelled): wait, bounded, so their shapes
        // are in the ledger and inside the undo block (same rule as the QuickJS engine)
        if (inflight.size) {
          const w = await boundedWait(() => Promise.allSettled([...inflight]), INFLIGHT_GRACE_MS, null);
          if (w.status === 'timeout') logs.note('pw', inflight.size + ' api call(s) were still running when the script ended');
        }
        // FR-4.12: let the layout settle before the undo block closes. Not for read-only scripts.
        // Raw creates and api calls (reads too) are ledger ops; raw sets and changes come through onWrite.
        if ((wroteRaw || ledger.ops > 0) && !run.aborted && typeof penpot.waitForLayoutUpdate === 'function') {
          const ms = Math.min(limits.layoutWaitMs, AFTER_LAYOUT_WAIT_MS);
          const r = await boundedWait(() => penpot.waitForLayoutUpdate(ms), ms, run);
          laidOut = r.status;
          if (r.status === 'timeout') logs.note('pw', 'waitForLayoutUpdate after the script did not settle within ' + ms + ' ms');
          if (r.status === 'error') logs.note('pw', 'waitForLayoutUpdate after the script failed: ' + r.message);
        }
        // SRS-34 FR-8.13: a failed script of one screen leaves nothing loose on the page. Inside the undo block, so
        // that it stays one step. 'rollback' deletes more, below.
        if (failed && p.pageId && onError !== 'rollback') {
          const made = [...ledger.ids(), ...ledger.placed];
          cleared = removeLoose(penpot, ledger.own(), ledger.held, made, (text) => logs.note('pw', text));
        }
        if (undoBegun) {
          leaveOuterUndo();
          release?.();
          try {
            penpot.history.undoBlockFinish(blockId);
            grouped = true;
          } catch (err) {
            logs.note('pw', 'undoBlockFinish failed: ' + (err && err.message));
          }
        }
      }

      // 5. made besides the ledger (reporting only)
      untracked = ledger.inner();

      // 6. rollback: failed runs with onError 'rollback' only, after the undo block is closed
      if (failed && onError === 'rollback') {
        const rb = ledger.rollback(removeOwn(penpot, ledger.own(), ledger.held, (text) => logs.note('pw', text), ungrouped));
        rolledBack = true;
        rollbackFailures = rb.rollbackFailures;
        for (const id of stillThere(penpot, ledger.wrappers)) {
          if (rollbackFailures.includes(id)) continue;
          rollbackFailures.push(id);
          logs.note('pw', 'rollback kept ' + id + ' (' + LEFT + ')');
        }
      }
    } catch (err) {
      // only reachable before the script started (abort during the layout wait)
      if (!failed) {
        failed = true;
        error = err;
      }
    } finally {
      if (savedFlags) {
        try {
          penpot.flags.throwValidationErrors = savedFlags.throwValidationErrors;
          penpot.flags.naturalChildOrdering = savedFlags.naturalChildOrdering;
        } catch (err) {
          logs.note('pw', 'could not restore penpot.flags: ' + (err && err.message));
        }
      }
      run.live = false;
    }

    try {
      // 7. save (bounded, never hangs)
      let refused = false;
      if (typeof penpot.waitForSave === 'function') {
        const r = await boundedWait(() => penpot.waitForSave(limits.saveWaitMs), limits.saveWaitMs, null);
        saved = r.status === 'ok' ? true : r.status === 'timeout' ? 'timeout' : false;
        if (r.status === 'error') logs.note('pw', 'waitForSave failed: ' + r.message);
        refused = r.status === 'error' && (r.code === 'rolled-back' || /rolled back/i.test(r.message));
      }
      // SRS-10 FR-12.3: Penpot took changes back, refused at the save or at any time in the run
      const came = rollbackCount() !== rollbacksBefore;
      const undone = came || refused;
      if (undone) noteRollbackTold(came);
      // what is left is listed: after a rollback in the middle, later work stays
      const kept = (id) => !cleared.gone.has(id) && (!undone || stillThere(penpot, [id]).length > 0);

      const ledgerIds = ledger.ids();
      const createdAll = ledgerIds.concat(untracked).filter(kept);
      noteScriptCreated(createdAll); // SRS-15 FR-21.2
      const outcome = {
        ok: !failed && !undone,
        engine: 'plugin',
        runId,
        surface,
        logs: [],
        ops: ledger.ops,
        opsSucceeded: ledger.opsSucceeded,
        iterations,
        createdShapeIds: createdAll.slice(0, MAX_REPORTED_IDS),
        untrackedShapeIds: untracked.filter(kept).slice(0, MAX_REPORTED_IDS),
        undo: { grouped: grouped && !undone, rolledBack: rolledBack && !undone },
        saved,
        durationMs: 0,
      };
      // FR-12.3: a notice that was waiting, such as of a rollback between two scripts, is told in this answer
      const notice = !undone && takeRollbackNotice();
      if (notice) outcome.notice = notice;
      const { refusedDeletions, ...fit } = endRun(createdAll, laidOut, p.boardId); // also clears its record
      // the refusals are said also when Penpot took the run back (SRS-38 FR-2.2)
      if (refusedDeletions) outcome.refusedDeletions = refusedDeletions;
      if (!undone) Object.assign(outcome, fit);
      if (createdAll.length > MAX_REPORTED_IDS) outcome.createdShapeIdsTruncated = createdAll.length;
      if (componentsBefore && !rolledBack && !undone) {
        const had = new Set(componentsBefore);
        const made = (componentIds(penpot) ?? []).filter((id) => !had.has(id));
        if (made.length) outcome.createdComponentIds = made.slice(0, MAX_CHECKED_COMPONENTS);
      }
      if (rolledBack && !undone) outcome.undo.rollbackFailures = rollbackFailures;
      if (ledger.openedPage && (!undone || pageById(ledger.openedPage.id))) outcome.openedPage = ledger.openedPage;
      if (cleared.loose.length && !undone) outcome.looseRemoved = cleared.loose;
      if (ungrouped.length && !undone) outcome.undo.ungrouped = ungrouped;
      if (failed) outcome.error = describeError(error, lineOffset);
      else if (!undone) {
        const r = cloneResult(result, limits.maxResultBytes, logs.note);
        if (r !== undefined) outcome.result = r;
      }
      if (undone) {
        const reads = !wroteRaw && !wroteApi;
        const left = createdAll.length ? ' Some of what it made is still there (createdShapeIds).' : '';
        const before = failed ? ' It had also failed: ' + outcome.error.message : '';
        outcome.error = {
          name: 'ScriptError', rule: reads ? 'penpot-undid-read' : 'penpot-undid',
          message: (reads ? UNDONE_READ : UNDONE + left) + before,
        };
      }
      outcome.logs = logs.lines();
      outcome.durationMs = now() - t0;
      return outcome;
    } finally {
      if (active === run) active = null;
    }
  }

  async function handleScriptRun(payload) {
    let outcome;
    try {
      outcome = await runScript(payload);
    } catch (err) {
      // defensive: runScript is written not to throw
      outcome = earlyOutcome(payload && payload.runId, 'ScriptError', 'runner failure: ' + (err && err.message), now());
    }
    return {
      success: outcome.ok,
      message: outcome.ok ? 'Script finished' : outcome.error.name + ': ' + outcome.error.message,
      payload: outcome,
    };
  }

  function handleScriptAbort(payload) {
    const runId = payload && payload.runId;
    const known = !!active && active.runId === runId;
    if (known) active.abort('the run was aborted by the user');
    return { success: true, message: known ? 'Abort requested' : 'No active run with this id', payload: { known } };
  }

  return Object.freeze({ handleScriptRun, handleScriptAbort, activeRunId: () => (active ? active.runId : null) });
}

let defaultRunner = null;

/** Called once by plugin.js after hardening, with the private refs and the caps report. */
export function configureScriptRunner(deps) {
  defaultRunner = createScriptRunner(deps);
  return defaultRunner;
}

export function handleScriptRun(payload) {
  if (!defaultRunner) defaultRunner = createScriptRunner();
  return defaultRunner.handleScriptRun(payload);
}

export function handleScriptAbort(payload) {
  if (!defaultRunner) defaultRunner = createScriptRunner();
  return defaultRunner.handleScriptAbort(payload);
}
