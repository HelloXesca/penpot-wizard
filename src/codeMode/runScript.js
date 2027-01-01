// run-script orchestrator (SRS-3 FR-1.3, FR-1.4, FR-4.5, FR-6.1, FR-7.3, NFR-4, NFR-6;
// plan v2 sections 4.3 and WP-1.7; Quint model specs/quint/srs3_code_mode.qnt).
//
// PUBLIC API
//   runScript({ code, onError?, agentCodeMode?, ui?, signal?, toolCallId?, pageId?, deps? }) -> Promise<RunScriptResult>
//     ui: the script gets the `ui` drawing helpers (SRS-34 FR-5)
//     dropEmpty: empty fields of the fills, strokes and shadows a modify call writes are left out
//       (SRS-34 FR-6.1, facadeCore.js)
//     NEVER throws (also when injected deps throw).
//     deps (all optional, for tests and WP-1.8):
//       sendMessageToPlugin  stub for the plugin bridge (builds a private plugin engine)
//       engines              engine list -> private registry (isolated probe cache)
//       registry             an engine registry (createEngineRegistry)
//       mutex                a createMutex() instance (default: module-wide UI mutex)
//       prepareScript        replacement for ./prepareScript.js
//       now                  clock (ms)
//       apiFnNames           names for "did you mean" hints and the plugin's api filter
//       debug                (stats) => void, dev-only log sink (default console.debug in DEV)
//   createMutex({ waitMs? }) -> { acquire(signal?) -> Promise<release | 'busy' | 'aborted'>, pending(), locked() }
//       without waitMs a waiter never gets 'busy': it leaves the queue by its turn or its signal
//   withScriptQueue(fn, signal?) -> fn() in the same queue as the scripts, or { aborted: true }
//   RunScriptResult: plan 4.3 plus `fallback?: { from, to, reason? }` (SRS-3 16.2).
//
// Steps: size check -> UI mutex (FIFO, no time limit on the wait; SRS-34 FR-8.4) -> selectEngine
// (cached probe) -> prepareScript in the engine's mode (rejections never reach the
// engine) -> engine.run -> shape the result (truncate result/logs, code frame, hints,
// stats, ID cap) -> dev console.debug of stats (NFR-4).

import {
  resolveCodeModeConfig, MAX_CREATED_IDS, RESULT_PREVIEW_CHARS, MAX_LOG_LINE_CHARS,
} from './config.js';
import { addUi, UI_TOOL_IDS } from './uiHelpers.js';
import { buildFunctionNames } from './naming.js';
import { prepareScript as defaultPrepareScript, mapRuntimePosition } from './prepareScript.js';
import { formatError } from './errorFormat.js';
import { createEngineRegistry, defaultRegistry } from './engines/selectEngine.js';
import { createPluginEngine, pluginEngine } from './engines/pluginEngine.js';
import { registerQuickjsEngine } from './engines/quickjsEngine.js';
import { timeScriptRun } from '../e2e/scriptTimings.js';
import { beginFileChange } from '../stores/fileChangeStore.js';

// The plugin engine is always part of the default registry.
try {
  if (!defaultRegistry.get(pluginEngine.id)) defaultRegistry.register(pluginEngine);
  if (!defaultRegistry.get('quickjs')) registerQuickjsEngine();
} catch {
  // never block module load
}

// ---------------------------------------------------------------------------
// UI mutex: one script at a time (Quint runningHasUndo / oneUndoPerScript: at most
// one undo block open). FIFO queue. SRS-34 FR-8.4: the
// product's queue has no time limit, as each script ahead has its own; with a finite waitMs a waiter gives
// up with 'busy'.

export function createMutex({ waitMs } = {}) {
  let held = false;
  const queue = [];

  const release = () => {
    while (queue.length) {
      const next = queue.shift();
      if (next.grant()) return;
    }
    held = false;
  };

  function acquire(signal) {
    if (signal?.aborted) return Promise.resolve('aborted');
    if (!held) {
      held = true;
      return Promise.resolve(once(release));
    }
    return new Promise((resolve) => {
      let done = false;
      const finish = (v) => {
        if (done) return false;
        done = true;
        clearTimeout(timer);
        signal?.removeEventListener?.('abort', onAbort);
        const i = queue.indexOf(entry);
        if (i >= 0) queue.splice(i, 1);
        resolve(v);
        return true;
      };
      const entry = { grant: () => finish(once(release)) };
      const onAbort = () => finish('aborted');
      const timer = Number.isFinite(waitMs) ? setTimeout(() => finish('busy'), waitMs) : undefined;
      signal?.addEventListener?.('abort', onAbort, { once: true });
      queue.push(entry);
    });
  }

  return { acquire, pending: () => queue.length, locked: () => held };
}

function once(fn) {
  let called = false;
  return () => {
    if (called) return;
    called = true;
    fn();
  };
}

const uiMutex = createMutex();

/** Runs `fn` between two scripts (SRS-34 FR-8), so a plugin message never lands in the middle of one. */
export async function withScriptQueue(fn, signal) {
  const release = await uiMutex.acquire(signal);
  if (release === 'aborted') return { aborted: true };
  try {
    return await fn();
  } finally {
    release();
  }
}

// ---------------------------------------------------------------------------
// result shaping

const utf8Bytes = (s) => {
  try {
    return new TextEncoder().encode(s).length;
  } catch {
    return s.length;
  }
};

/** JSON result, or { truncated: true, bytes, preview } past maxResultBytes. */
export function shapeResultValue(value, maxResultBytes) {
  if (value === undefined) return undefined;
  if (value && typeof value === 'object' && value.truncated === true && typeof value.preview === 'string') {
    // already truncated by the engine
    return { truncated: true, bytes: Number.isFinite(value.bytes) ? value.bytes : undefined, preview: value.preview.slice(0, RESULT_PREVIEW_CHARS) };
  }
  let text;
  try {
    text = JSON.stringify(value);
  } catch {
    return { truncated: true, bytes: 0, preview: '[result is not JSON-serialisable]' };
  }
  if (text === undefined) return undefined;
  const bytes = utf8Bytes(text);
  if (bytes <= maxResultBytes) return JSON.parse(text);
  return { truncated: true, bytes, preview: text.slice(0, Math.min(RESULT_PREVIEW_CHARS, maxResultBytes)) };
}

/** Log lines capped by count and bytes; a final note says how many were dropped. */
export function shapeLogs(logs, { maxLogLines, maxLogBytes }) {
  const src = Array.isArray(logs) ? logs : [];
  const out = [];
  let bytes = 0;
  let i = 0;
  for (; i < src.length; i += 1) {
    let line;
    try {
      line = typeof src[i] === 'string' ? src[i] : JSON.stringify(src[i]) ?? String(src[i]);
    } catch {
      line = '[unprintable log line]';
    }
    if (line.length > MAX_LOG_LINE_CHARS) line = line.slice(0, MAX_LOG_LINE_CHARS) + ' [cut]';
    const b = utf8Bytes(line);
    if (out.length >= maxLogLines || bytes + b > maxLogBytes) break;
    out.push(line);
    bytes += b;
  }
  if (i < src.length) out.push(`[truncated] ${src.length - i} more log line(s) omitted`);
  return out;
}

function uniqueIds(ids) {
  const seen = new Set();
  for (const id of Array.isArray(ids) ? ids : []) if (typeof id === 'string') seen.add(id);
  return [...seen];
}

const randomId = () => {
  try {
    return crypto.randomUUID();
  } catch {
    return `run-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  }
};

function baseResult(engineId, durationMs) {
  return {
    success: false,
    engine: engineId,
    logs: [],
    createdShapeIds: [],
    stats: { durationMs, ops: 0, opsSucceeded: 0, createdCount: 0 },
    undo: { grouped: false, rolledBack: false },
  };
}

/** Result for a run that never reached an engine (rejected, busy, unavailable, aborted). */
function earlyResult(engineId, error, { code, apiFnNames, durationMs, fallback }) {
  const out = baseResult(engineId, durationMs);
  out.error = formatError(error, { code, apiFnNames });
  if (fallback) out.fallback = fallback;
  return out;
}

// Map the engine's error position to the model's code: prefer the raw stack position
// remapped through prepareScript's edits (exact column), then the engine's line/column.
// `headLength`: characters put in front of the first line (SRS-34 FR-5), not part of the model's columns.
function errorPosition(error, prepared, headLength = 0) {
  if (!error) return {};
  try {
    if (error.rawPosition && prepared) {
      const { line, column } = error.rawPosition;
      const shift = line === prepared.lineOffset + 1 ? headLength : 0;
      const pos = mapRuntimePosition(prepared, { line, column: Math.max(1, column - shift) });
      if (pos) return pos;
    }
  } catch {
    // fall through
  }
  const shift = error.line === 1 && error.column ? headLength : 0;
  return { line: error.line, column: shift ? Math.max(1, error.column - shift) : error.column };
}

function shapeOutcome(outcome, { engineId, code, prepared, headLength, limits, apiFnNames, durationMs, fallback }) {
  const o = outcome && typeof outcome === 'object' ? outcome : {};
  const ids = uniqueIds(o.createdShapeIds);
  const out = {
    success: o.ok === true && !o.error,
    engine: engineId,
    logs: shapeLogs(o.logs, limits),
    createdShapeIds: ids.slice(0, MAX_CREATED_IDS),
    stats: {
      durationMs: Number.isFinite(o.durationMs) && o.durationMs > 0 ? o.durationMs : durationMs,
      ops: Number.isFinite(o.ops) ? o.ops : 0,
      opsSucceeded: Number.isFinite(o.opsSucceeded) ? o.opsSucceeded : 0,
      createdCount: Math.max(ids.length, Number.isFinite(o.createdCount) ? o.createdCount : 0),
    },
    undo: {
      grouped: o.undo?.grouped === true,
      rolledBack: o.undo?.rolledBack === true,
    },
  };
  if (o.createdComponentIds?.length) out.createdComponentIds = o.createdComponentIds;
  if (o.openedPage) out.openedPage = o.openedPage;
  // SRS-40 FR-2: texts that do not fit their box after the run
  if (o.textFit) Object.assign(out, { textFit: o.textFit, textFitNote: o.textFitNote, ...(o.textFitMore && { textFitMore: o.textFitMore }) });
  if (Number.isFinite(o.iterations)) out.stats.iterations = o.iterations;
  if (Number.isFinite(o.loadMs)) out.stats.loadMs = o.loadMs;
  if (Array.isArray(o.undo?.rollbackFailures)) out.undo.rollbackFailures = o.undo.rollbackFailures.slice(0, MAX_CREATED_IDS).map(String);
  if (Array.isArray(o.undo?.ungrouped)) out.undo.ungrouped = o.undo.ungrouped.slice(0, MAX_CREATED_IDS).map(String);
  if (o.saved === true || o.saved === false || o.saved === 'timeout' || o.saved === 'unsupported') out.saved = o.saved;
  if (out.success) {
    const r = shapeResultValue(o.result, limits.maxResultBytes);
    if (r !== undefined) out.result = r;
  } else {
    const e = o.error && typeof o.error === 'object' ? o.error : { name: 'ScriptError', message: 'The script failed.' };
    const { line, column } = errorPosition(e, prepared, headLength);
    // never forward stack, code, rawPosition (internals)
    out.error = formatError({
      name: e.name, originalName: e.originalName, message: e.message, line, column,
      rule: e.rule, call: e.call, issues: e.issues, code: e.code,
    }, { code, apiFnNames });
  }
  if (fallback) out.fallback = fallback;
  return out;
}

// ---------------------------------------------------------------------------
// dev observability (NFR-4)

const isDev = () => {
  try {
    return import.meta.env?.DEV === true && import.meta.env?.MODE !== 'test';
  } catch {
    return false;
  }
};

const defaultDebug = (stats) => {
  if (!isDev()) return;
  // eslint-disable-next-line no-console
  console.debug('[codeMode] run-script', stats);
};

// Rough estimate: each op would have been one classic tool call (~150 tokens of call
// plus result in context); the script costs its code and its shaped result. Dev logs only.
const TOKENS_PER_CLASSIC_CALL = 150;
function tokensSavedEstimate(code, result) {
  let resultChars = 0;
  try {
    resultChars = JSON.stringify(result).length;
  } catch {
    // ignore
  }
  const classic = (result.stats?.ops || 0) * TOKENS_PER_CLASSIC_CALL;
  const script = Math.ceil(((code?.length || 0) + resultChars) / 4);
  return classic - script;
}

// ---------------------------------------------------------------------------
// orchestrator

function resolveRegistry(deps) {
  if (deps.registry) return deps.registry;
  if (Array.isArray(deps.engines) || typeof deps.sendMessageToPlugin === 'function') {
    const reg = createEngineRegistry({ now: deps.now, onProbe: deps.onProbe, onFallback: deps.onFallback });
    const engines = Array.isArray(deps.engines)
      ? deps.engines
      : [createPluginEngine({ send: deps.sendMessageToPlugin, now: deps.now })];
    for (const e of engines) reg.register(e);
    return reg;
  }
  return defaultRegistry;
}

const UNEXPECTED = {
  type: 'EngineUnavailable',
  message: 'The script runner failed unexpectedly.',
};

// null when the signal aborts first: the queue is held, and the load of the fallback engine has no limit
const untilAborted = (promise, signal) => (signal ? new Promise((resolve, reject) => {
  if (signal.aborted) { resolve(null); return; }
  const abort = () => resolve(null);
  signal.addEventListener('abort', abort, { once: true });
  promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
}) : promise);

async function runScriptCore({ code, onError, agentCodeMode, ui, dropEmpty, signal, toolCallId, pageId, deps = {} } = {}) {
  let now = () => Date.now();
  let t0 = 0;
  let release = null;
  let engineId = 'plugin';
  let result;
  try {
    deps = deps && typeof deps === 'object' ? deps : {};
    if (typeof deps.now === 'function') now = deps.now;
    t0 = now();
    const elapsed = () => Math.max(0, now() - t0);
    const apiFnNames = Array.isArray(deps.apiFnNames) ? deps.apiFnNames : undefined;
    const config = resolveCodeModeConfig(agentCodeMode);
    const { limits } = config;
    if (config.engine === 'quickjs') engineId = 'quickjs';
    const early = (error, extra = {}) => earlyResult(engineId, error, { code, apiFnNames, durationMs: elapsed(), ...extra });

    // 1. size check (before waiting for anything)
    if (typeof code !== 'string') {
      result = early({ type: 'SyntaxError', message: 'The `code` argument must be a string with the script body.' });
      return result;
    }
    const bytes = utf8Bytes(code);
    if (bytes > limits.maxCodeBytes) {
      result = early({
        type: 'ScriptRejected', rule: 'code-too-large',
        message: `The script is ${bytes} bytes; the limit is ${limits.maxCodeBytes}.`,
      });
      return result;
    }
    if (signal?.aborted) {
      result = early({ type: 'Aborted', message: 'The script was cancelled before it started.' });
      return result;
    }

    // 2. UI mutex
    const mutex = deps.mutex || uiMutex;
    const got = await mutex.acquire(signal);
    if (got === 'busy') {
      result = early({ type: 'Busy', message: 'Another script is still running.' });
      return result;
    }
    if (got === 'aborted') {
      result = early({ type: 'Aborted', message: 'The script was cancelled before it started.' });
      return result;
    }
    release = got;

    // 3. engine selection (cached probe)
    const registry = resolveRegistry(deps);
    const selected = await untilAborted(registry.select(config.engine), signal);
    if (!selected) {
      result = early({ type: 'Aborted', message: 'The script was cancelled before it started.' });
      return result;
    }
    if (!selected.ok) {
      result = early(selected.error);
      return result;
    }
    const { engine, fallback } = selected;
    engineId = engine.id;
    const surface = engine.id === 'quickjs' ? 'api' : config.surface;

    // 4. prepare (rejections never reach the engine)
    const prepare = typeof deps.prepareScript === 'function' ? deps.prepareScript : defaultPrepareScript;
    const mode = engine.prepareMode === 'lint' || engine.prepareMode === 'instrument'
      ? engine.prepareMode
      : engine.id === 'quickjs' ? 'lint' : 'instrument';
    let prepared;
    try {
      prepared = prepare(code, { mode, maxCodeBytes: limits.maxCodeBytes });
    } catch (err) {
      const e = err && typeof err === 'object' ? err : { message: String(err) };
      result = early({
        type: e.type === 'SyntaxError' || e.type === 'ScriptRejected' ? e.type : 'SyntaxError',
        message: e.message, line: e.line, column: e.column, rule: e.rule, hint: e.hint,
      }, { fallback });
      return result;
    }
    if (surface === 'api' && prepared.usesPenpot) {
      result = early({
        type: 'ScriptRejected', rule: 'surface-no-penpot',
        message: `\`penpot\` is not available ${engine.id === 'quickjs' ? 'on the quickjs engine' : 'to this agent'}.`,
      }, { fallback });
      return result;
    }
    if (surface === 'penpot' && prepared.usesApi) {
      result = early({
        type: 'ScriptRejected', rule: 'surface-no-api',
        message: '`api` is not available to this agent.',
      }, { fallback });
      return result;
    }
    if (signal?.aborted) {
      result = early({ type: 'Aborted', message: 'The script was cancelled before it started.' }, { fallback });
      return result;
    }

    // SRS-34 FR-5: `ui` is added after the checks of the model's code, with the tools it is built on.
    const added = ui === true && surface !== 'penpot' && /\bui\b/.test(code) ? addUi(prepared.source, code) : null;
    const scope = (list, more) => (added && list ? [...new Set([...list, ...more])] : list);
    const toolIds = scope(config.apiToolIds, UI_TOOL_IDS);
    const names = scope(apiFnNames, [...buildFunctionNames(UI_TOOL_IDS).values()]);

    // 5. run
    let outcome;
    try {
      outcome = await engine.run({
        runId: typeof toolCallId === 'string' && toolCallId ? toolCallId : randomId(),
        code, prepared: added ? { ...prepared, source: added.source } : prepared, limits,
        onError: onError === 'rollback' ? 'rollback' : 'keep',
        surface, apiFnNames: names, toolIds, pageId, signal,
        ...(dropEmpty === true ? { dropEmpty: true } : {}),
      });
    } catch (err) {
      registry.invalidate?.(engine.id);
      outcome = { ok: false, error: { name: 'EngineUnavailable', message: `The ${engine.id} engine failed: ${err instanceof Error ? err.message : String(err)}` } };
    }
    if (outcome?.error?.name === 'EngineUnavailable') registry.invalidate?.(engine.id);

    // 6. shape
    result = shapeOutcome(outcome, { engineId, code, prepared, headLength: added?.headLength, limits, apiFnNames, durationMs: elapsed(), fallback });
    return result;
  } catch {
    const out = baseResult(engineId, 0);
    out.error = { ...UNEXPECTED, hint: 'Retry once; if it fails again, use the classic tools for this step.' };
    result = out;
    return result;
  } finally {
    try {
      release?.();
    } catch {
      // ignore
    }
    try {
      if (result) {
        const debug = typeof deps?.debug === 'function' ? deps.debug : defaultDebug;
        debug({
          toolCallId, engine: result.engine, success: result.success, errorType: result.error?.type,
          ...result.stats, tokensSavedEstimate: tokensSavedEstimate(code, result),
        });
      }
    } catch {
      // dev logging must never break a run
    }
  }
}

/** The public entry point (see the top of this file). */
export function runScript(args) {
  // E2E build only (SRS-34 FR-1.1): times each script. In every other build this branch and the import
  // are removed. It stays outside any try block: Rollup does not tree-shake inside try blocks.
  const done = beginFileChange(); // SRS-3 FR-5.6
  if (import.meta.env.MODE === 'e2e') return timeScriptRun(runScriptCore, uiMutex, args ?? {}).finally(done);
  return runScriptCore(args).finally(done);
}
