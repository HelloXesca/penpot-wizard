// Engine A: runs scripts in a QuickJS WebAssembly sandbox on the UI side
// (SRS-3 FR-4.1, FR-4.2, FR-4.3, FR-4.4, FR-4.5, FR-5 (engine A), NFR-1, NFR-3, AC-3, AC-4;
// plan v2 sections 3.2, 4.4-4.6, WP-2.1; spike facts S8-S10).
//
// UI-ONLY. Never import this module from code bundled into plugin.js: it loads
// quickjs-emscripten with a dynamic import (rejected by SES). A test checks that the
// plugin bundle has no 'quickjs' strings.
//
// PUBLIC API
//   createQuickjsEngine(deps?) -> engine { id: 'quickjs', prepareMode: 'lint', probe(), run(opts) }
//     deps (all optional, for tests):
//       send(type, payload, opts)  plugin bridge (default sendMessageToPlugin) for SCRIPT_BEGIN/END
//       loadModule()               -> Promise<QuickJSWASMModule> (default: lazy import of
//                                  quickjs-emscripten + @jitl/quickjs-singlefile-mjs-release-sync)
//       getTools()                 -> Promise<tool[]> | tool[] (default: lazy scriptableTools)
//       now, setTimer, clearTimer  clock and timers
//       maxStackBytes              QuickJS stack limit (default 64 KiB, see MAX_STACK_BYTES)
//       onTeardown(info)           called after every run: { disposed, error?, poisoned }
//   quickjsEngine                  default instance
//   registerQuickjsEngine(registry?) -> unregister   adds quickjsEngine to the default registry
//   resetQuickjsModuleCache()      drop the cached default module (tests)
//
// run({ runId, prepared, code?, limits, onError, apiFnNames?, toolIds?, boardId?, signal }) -> EngineOutcome
//   never throws. EngineOutcome = { ok, result?, error?: { name, message, line?, column?, call?, code?,
//   originalName? }, logs, ops, opsSucceeded, createdShapeIds, undo: { grouped, rolledBack,
//   rollbackFailures? }, durationMs, loadMs }
//
// DESIGN (spike S8-S10)
// - Sync single-file build (the asyncify build crashes when a host call is awaited, S9).
// - A fresh runtime + context per run: setMemoryLimit(limits.memoryBytes), setMaxStackSize,
//   interrupt handler = wall-clock deadline (timeoutMs) + sync-slice budget (maxSyncSliceMs,
//   reset every time the host re-enters the VM) + abort flag. Interrupts are uncatchable.
// - The script runs as `(async () => {\n<source>\n})()` with file name script.js, so model
//   line = stack line - 1 (WRAPPER_LINE_OFFSET); columns are unchanged.
// - One native __host(fn, argsJson) returns a QuickJS promise (vm.newPromise); it is settled
//   from the host, then runtime.executePendingJobs() runs the continuations. The prelude
//   (quickjsPrelude.js) builds api/console/utils/penpot and deletes the natives.
// - Host calls: the UI-side tool functions with Zod validation, op counting, created-id
//   ledger and the same ApiError rules as the plugin facade (src/codeMode/facadeCore.js);
//   maxOps / maxCreatedShapes give LimitExceeded as in scriptRunner.
// - Undo: SCRIPT_BEGIN { runId, watchdogMs } before, SCRIPT_END { runId, deleteShapeIds? }
//   after (plugin undoSession.js). deleteShapeIds are in CREATION order. If either message
//   fails the run still completes with undo.grouped false.
// - Every handle is disposed on every path, including deferreds still pending at teardown.
//   A host-level exception inside the VM (native stack overflow) poisons the module: the
//   runtime is not disposed (it would abort) and the module is reloaded on the next run.

import { sendMessageToPlugin } from '@/utils/pluginUtils';
import { ClientQueryType } from '@/types/types';
import { resolveLimits, PROBE_TIMEOUT_MS } from '../config.js';
import { buildFunctionNames } from '../naming.js';
import { ApiError, apiError, parseToolArgs, invokeTool, collectCreatedIds, notePage } from '../facadeCore.js';
import { createLedger } from '@/plugin/script/guardedPenpot';
import { buildPreludeSource, PRELUDE_FILENAME, SCRIPT_FILENAME, SLEEP_FN } from './quickjsPrelude.js';
import { registerEngine } from './selectEngine.js';

export const QUICKJS_ENGINE_ID = 'quickjs';
/** Model line = QuickJS stack line - WRAPPER_LINE_OFFSET (wrapper is `(async () => {\n`). */
export const WRAPPER_LINE_OFFSET = 1;
/**
 * QuickJS stack limit. It must be reached before the host (wasm) stack runs out: a host overflow
 * poisons the module and leaks a runtime. 512 KiB overflowed in Node, and so did 128 and 96 KiB
 * with JSON.stringify of a deeply nested value; at 64 KiB QuickJS reports its own stack overflow.
 */
export const MAX_STACK_BYTES = 64 * 1024;
/** How long teardown waits for host calls still in flight before SCRIPT_END. */
export const INFLIGHT_GRACE_MS = 2_000;
/** SCRIPT_BEGIN watchdog = timeoutMs + this. */
export const WATCHDOG_EXTRA_MS = 30_000;
const PREVIEW_BYTES = 1024;
const SELF_NAMED = new Set(['PermissionError', 'LimitExceeded', 'Aborted', 'Timeout', 'SyncSliceExceeded', 'MemoryLimit']);

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const errText = (err) => (err instanceof Error ? err.message : String(err));

function utf8Bytes(text) {
  try {
    return new TextEncoder().encode(text).length;
  } catch {
    return text.length;
  }
}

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

// ---------------------------------------------------------------------------
// module loading (NFR-3: lazy, cached)

let defaultModulePromise = null;

async function importQuickjsModule() {
  const [core, variantMod] = await Promise.all([
    import('quickjs-emscripten-core'), // transitive dep of quickjs-emscripten; avoids bundling its 4 unused wasm variants
    import('@jitl/quickjs-singlefile-mjs-release-sync'),
  ]);
  return core.newQuickJSWASMModuleFromVariant(variantMod.default || variantMod);
}

export function resetQuickjsModuleCache() {
  defaultModulePromise = null;
}

async function defaultGetTools() {
  const mod = await import('@/assets/tools/scriptableTools');
  return mod.scriptableTools;
}

// ---------------------------------------------------------------------------
// log capture (same line format and caps as the plugin runner: '[level] text')

function createLogCapture({ maxLogLines, maxLogBytes }) {
  const lines = [];
  const notes = [];
  let bytes = 0;
  let dropped = 0;
  let full = false;
  return {
    push(level, text) {
      if (full) {
        dropped += 1;
        return;
      }
      let line = `[${level}] ${text}`;
      if (line.length > maxLogBytes) line = line.slice(0, Math.max(0, maxLogBytes - 6)) + ' [cut]';
      const b = utf8Bytes(line);
      if (lines.length < maxLogLines && bytes + b <= maxLogBytes) {
        lines.push(line);
        bytes += b;
        return;
      }
      full = true;
      dropped += 1;
    },
    note: (level, text) => notes.push(`[${level}] ${text}`),
    lines() {
      const out = lines.slice();
      if (full) out.push(`[pw] log truncated: ${dropped} more call(s) dropped (limits ${maxLogLines} lines, ${maxLogBytes} bytes)`);
      return out.concat(notes);
    },
  };
}

// ---------------------------------------------------------------------------
// error mapping

const STACK_RE = new RegExp(`${SCRIPT_FILENAME.replace('.', '\\.')}:(\\d+)(?::(\\d+))?`);

/** Model position of the first script.js frame of a QuickJS stack, or null. */
export function positionFromQuickjsStack(stack, modelLineCount = Infinity) {
  if (typeof stack !== 'string') return null;
  const m = STACK_RE.exec(stack);
  if (!m) return null;
  const line = Number(m[1]) - WRAPPER_LINE_OFFSET;
  if (!(line >= 1) || line > modelLineCount) return null;
  const out = { line };
  if (m[2] !== undefined) out.column = Math.max(1, Number(m[2]));
  return out;
}

function describeValue(v) {
  try {
    const t = JSON.stringify(v);
    return t === undefined ? String(v) : t;
  } catch {
    return String(v);
  }
}

/**
 * Map a dumped QuickJS error to an engine error { name, message, ... }.
 * ctx: { reason: null|'timeout'|'slice'|'abort', phase: 'compile'|'run', limits, modelLines, dumpFailed,
 *        host: the prelude's record for a host-created error (classify), or null }
 * The type of a run-phase error comes from `host` (identity, recorded by the prelude), never from the
 * dumped `name`/`code`/`issues`, which the script controls: an unregistered error is a ScriptError.
 */
export function mapQuickjsError(dumped, { reason = null, phase = 'run', limits = {}, modelLines = Infinity, dumpFailed = false, host = null } = {}) {
  const d = isObj(dumped) ? dumped : null;
  const name = d && typeof d.name === 'string' ? d.name : undefined;
  const message = d && typeof d.message === 'string' ? d.message : '';
  const h = isObj(host) && typeof host.name === 'string' ? host : null;
  let out;
  if (reason === 'timeout') {
    out = { name: 'Timeout', message: `The script ran longer than ${limits.timeoutMs} ms and was stopped.` };
  } else if (reason === 'slice') {
    out = { name: 'SyncSliceExceeded', message: `The script ran ${limits.maxSyncSliceMs} ms without awaiting anything (endless loop?) and was stopped.` };
  } else if (reason === 'abort') {
    out = { name: 'Aborted', message: 'The script was cancelled.' };
  } else if (dumpFailed || (name === 'InternalError' && /out of memory|string too long|invalid array buffer length/i.test(message))) {
    out = { name: 'MemoryLimit', message: `The script exceeded the memory limit of ${Math.round((limits.memoryBytes || 0) / (1024 * 1024))} MB (${message || 'out of memory'}).` };
  } else if (!d) {
    out = { name: 'ScriptError', message: `the script threw a non-error value: ${describeValue(dumped)}` };
  } else if (h && h.name === 'ApiError') {
    const issues = Array.isArray(h.issues) ? h.issues : undefined;
    out = { name: issues ? 'ApiValidationError' : 'ApiCallError', message: typeof h.message === 'string' ? h.message : message, call: { fn: h.fn, toolId: h.toolId } };
    if (issues) out.call.issues = issues;
  } else if (name === 'SyntaxError' && phase === 'compile') {
    out = { name: 'SyntaxError', message };
  } else if (h && SELF_NAMED.has(h.name)) {
    out = { name: h.name, message: typeof h.message === 'string' ? h.message : message };
  } else {
    out = { name: 'ScriptError', message };
    if (name && name !== 'Error') out.originalName = name;
    if (name === 'InternalError' && /stack overflow/i.test(message)) {
      out.message = 'stack overflow (too much recursion)';
    }
  }
  if (h && typeof h.code === 'string') out.code = h.code;
  const pos = d ? positionFromQuickjsStack(d.stack, modelLines) : null;
  if (pos) {
    out.line = pos.line;
    if (pos.column !== undefined) out.column = pos.column;
  }
  return out;
}

function apiErrorInfo(err) {
  if (err instanceof ApiError) {
    const info = { name: 'ApiError', message: err.message, fn: err.fn, toolId: err.toolId };
    if (Array.isArray(err.issues)) info.issues = err.issues;
    if (err.payload !== undefined) info.payload = err.payload;
    return info;
  }
  if (err && typeof err === 'object' && typeof err.name === 'string' && SELF_NAMED.has(err.name)) {
    const info = { name: err.name, message: String(err.message || '') };
    if (typeof err.code === 'string') info.code = err.code;
    return info;
  }
  return { name: 'Error', message: errText(err) };
}

function namedError(name, message, code) {
  const err = new Error(message);
  err.name = name;
  if (code) err.code = code;
  return err;
}

// ---------------------------------------------------------------------------
// engine

export function createQuickjsEngine(deps = {}) {
  const send = deps.send || sendMessageToPlugin;
  const now = deps.now || (() => Date.now());
  const setTimer = deps.setTimer || ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = deps.clearTimer || ((t) => clearTimeout(t));
  const getTools = deps.getTools || defaultGetTools;
  const maxStackBytes = Number.isFinite(deps.maxStackBytes) ? deps.maxStackBytes : MAX_STACK_BYTES;
  const onTeardown = typeof deps.onTeardown === 'function' ? deps.onTeardown : null;
  const custom = typeof deps.loadModule === 'function';
  let customPromise = null;

  function getModule() {
    if (custom) {
      if (!customPromise) {
        customPromise = Promise.resolve().then(deps.loadModule);
        customPromise.catch(() => {
          customPromise = null;
        });
      }
      return customPromise;
    }
    if (!defaultModulePromise) {
      const p = importQuickjsModule();
      defaultModulePromise = p;
      p.catch(() => {
        if (defaultModulePromise === p) defaultModulePromise = null;
      });
    }
    return defaultModulePromise;
  }

  function discardModule() {
    if (custom) customPromise = null;
    else defaultModulePromise = null;
  }

  async function probe() {
    const t0 = now();
    try {
      if (typeof WebAssembly !== 'object') return { ok: false, reason: 'WebAssembly is not available' };
      const mod = await getModule();
      const loadMs = Math.max(0, now() - t0);
      const runtime = mod.newRuntime();
      try {
        const vm = runtime.newContext();
        try {
          const r = vm.evalCode('1 + 1');
          const v = r.error ? null : vm.getNumber(r.value);
          (r.error || r.value).dispose();
          if (v !== 2) return { ok: false, reason: 'the QuickJS self-test failed' };
        } finally {
          vm.dispose();
        }
      } finally {
        runtime.dispose();
      }
      return { ok: true, caps: { engine: QUICKJS_ENGINE_ID, variant: 'singlefile-release-sync', loadMs } };
    } catch (err) {
      discardModule();
      return { ok: false, reason: `QuickJS could not be loaded: ${errText(err)}` };
    }
  }

  function selectTools(tools, { toolIds, apiFnNames }) {
    let list = Array.isArray(tools) ? tools.filter((t) => t && typeof t.id === 'string') : [];
    const allNames = buildFunctionNames(list.map((t) => t.id));
    if (Array.isArray(toolIds)) {
      const ids = new Set(toolIds);
      list = list.filter((t) => ids.has(t.id));
    }
    if (Array.isArray(apiFnNames)) {
      const names = new Set(apiFnNames);
      list = list.filter((t) => names.has(allNames.get(t.id)));
    }
    const names = buildFunctionNames(list.map((t) => t.id));
    const byName = new Map();
    for (const t of list) byName.set(names.get(t.id), t);
    return byName;
  }

  async function sendQuiet(type, payload) {
    try {
      const res = await send(type, payload, { timeoutMs: PROBE_TIMEOUT_MS });
      return { ok: res?.success === true && isObj(res?.payload), res };
    } catch (err) {
      return { ok: false, err };
    }
  }

  async function run({ runId, prepared, code, limits: rawLimits, onError, apiFnNames, toolIds, boardId, signal, dropEmpty } = {}) {
    const t0 = now();
    const elapsed = () => Math.max(0, now() - t0);
    try {
      if (signal?.aborted) return emptyOutcome('Aborted', 'The script was cancelled before it started.');
      const limits = resolveLimits(rawLimits);
      const source = typeof prepared?.source === 'string' ? prepared.source : code;
      if (typeof source !== 'string') return emptyOutcome('ScriptError', 'No script source was given.');

      const tLoad = now();
      let mod;
      try {
        mod = await getModule();
      } catch (err) {
        return emptyOutcome('EngineUnavailable', `QuickJS could not be loaded: ${errText(err)}`, { durationMs: elapsed() });
      }
      const loadMs = Math.max(0, now() - tLoad);

      let tools;
      try {
        tools = await getTools();
      } catch (err) {
        return emptyOutcome('EngineUnavailable', `The api tools could not be loaded: ${errText(err)}`, { durationMs: elapsed(), loadMs });
      }
      const byName = selectTools(tools, { toolIds, apiFnNames });

      return await execute({ mod, source, limits, byName, runId, boardId, onError, signal, t0, loadMs, dropEmpty });
    } catch (err) {
      return emptyOutcome('EngineUnavailable', `The quickjs engine failed: ${errText(err)}`, { durationMs: elapsed() });
    }
  }

  async function execute({ mod, source, limits, byName, runId, boardId, onError, signal, t0, loadMs, dropEmpty }) {
    const logs = createLogCapture(limits);
    const ledger = createLedger();
    const modelLines = source.split('\n').length;
    const deferreds = new Set();
    const sleeps = new Set();
    const inflight = new Set();
    const state = { reason: null, aborted: false, finished: false, sliceStart: now(), deadline: t0 + limits.timeoutMs };
    let wake = null;
    let kicked = false;
    const kick = () => {
      kicked = true;
      if (wake) {
        const w = wake;
        wake = null;
        w();
      }
    };
    const nextEvent = () => {
      if (kicked) {
        kicked = false;
        return Promise.resolve();
      }
      return new Promise((resolve) => {
        wake = () => {
          kicked = false;
          resolve();
        };
      });
    };

    let runtime = null;
    let vm = null;
    let mainH = null;
    let stringifyH = null;
    let classifyH = null;
    let poisoned = false;
    let deadlineTimer = null;
    let error = null;
    let result;
    let begun = false;
    let grouped = false;

    const onAbort = () => {
      state.aborted = true;
      kick();
    };
    signal?.addEventListener?.('abort', onAbort, { once: true });

    // --- host side of __host -------------------------------------------------

    function hostWork(name, argsText) {
      if (state.finished) return Promise.reject(namedError('Aborted', 'the script run has already ended', 'PW_RUN_ENDED'));
      if (name === SLEEP_FN) {
        let ms = 0;
        try {
          ms = Number(JSON.parse(argsText));
        } catch {
          ms = 0;
        }
        const d = Math.min(limits.maxSleepMs, Math.max(0, Number.isFinite(ms) ? ms : 0));
        return new Promise((resolve) => {
          const entry = { timer: null };
          entry.timer = setTimer(() => {
            sleeps.delete(entry);
            if (!state.finished) resolve('');
          }, d);
          sleeps.add(entry);
        });
      }
      const tool = byName.get(name);
      if (!tool) return Promise.reject(namedError('TypeError', `api.${name} is not a function`));
      if (ledger.ops >= limits.maxOps) {
        return Promise.reject(namedError('LimitExceeded', `more than ${limits.maxOps} operations in one script`, 'PW_LIMIT_EXCEEDED'));
      }
      if (tool.createsShapes && ledger.createdCount + ledger.pendingCreates >= limits.maxCreatedShapes) {
        return Promise.reject(namedError('LimitExceeded', `more than ${limits.maxCreatedShapes} shapes created in one script (api.${name})`, 'PW_LIMIT_EXCEEDED'));
      }
      // reserved NOW (call time), settled when the tool returns: 10 000 un-awaited calls
      // with maxOps 20 start at most 20 tool calls
      const done = ledger.beginOp({ creates: !!tool.createsShapes });
      return (async () => {
        let ok = false;
        try {
          let args;
          try {
            args = argsText === '' ? undefined : JSON.parse(argsText);
          } catch {
            throw apiError(`api.${name}: arguments are not valid JSON`, { fn: name, toolId: tool.id, issues: [] });
          }
          const data = parseToolArgs(tool, name, args, { dropEmpty });
          // what this call made, for the plugin's record of this run: no other request counts as the script's
          const tell = async (made) => {
            if (!begun || !made || !['madeIds', 'shape', 'instanceId', 'containerId', 'mainInstanceId', 'board', 'groupId', 'pathIds'].some((k) => made[k])) return;
            await sendQuiet(ClientQueryType.SCRIPT_MADE, { runId, type: tool.id.toUpperCase().replace(/-/g, '_'), input: data, payload: made });
          };
          const note = notePage(ledger);
          let answered;
          let payload;
          try {
            payload = await invokeTool(tool, name, data, (p) => {
              answered = p;
              note?.(p);
            });
          } catch (err) {
            if (answered?.madeIds) await tell({ madeIds: answered.madeIds }); // SRS-38: what it left behind
            throw err;
          }
          await tell(answered);
          for (const id of collectCreatedIds(tool, payload)) ledger.add(id);
          ok = true;
          const text = payload === undefined ? '' : JSON.stringify(payload);
          return text === undefined ? '' : text;
        } finally {
          done(ok);
        }
      })();
    }

    function settle(d, ok, text) {
      deferreds.delete(d);
      if (state.finished || !vm || !d.alive) return;
      // settling calls into the VM: a fresh slice, so a long host wait is not taken for a busy loop
      state.sliceStart = now();
      try {
        const h = vm.newString(text);
        try {
          if (ok) d.resolve(h);
          else d.reject(h);
        } finally {
          h.dispose();
        }
      } catch (err) {
        logs.note('pw', `could not settle a host promise: ${errText(err)}`);
      } finally {
        if (d.alive) d.dispose();
      }
      kick();
    }

    function hostFn(fnH, argsH) {
      const name = vm.getString(fnH);
      const argsText = argsH === undefined ? '' : vm.getString(argsH);
      const d = vm.newPromise();
      deferreds.add(d);
      let p;
      try {
        p = hostWork(name, argsText);
      } catch (err) {
        p = Promise.reject(err);
      }
      if (name !== SLEEP_FN) inflight.add(p);
      p.then(
        (text) => settle(d, true, typeof text === 'string' ? text : ''),
        (err) => settle(d, false, JSON.stringify(apiErrorInfo(err))),
      ).finally(() => inflight.delete(p));
      return d.handle;
    }

    // --- VM helpers ---------------------------------------------------------

    function dumpError(h) {
      try {
        return { value: vm.dump(h), failed: false };
      } catch {
        return { value: null, failed: true };
      }
    }

    // the prelude's record for an error it created (host rejection, penpot getter), else null
    function hostInfo(h) {
      if (!classifyH || state.reason) return null;
      const r = enter(() => vm.callFunction(classifyH, vm.undefined, h));
      if (r.error) {
        r.error.dispose();
        return null;
      }
      const text = vm.typeof(r.value) === 'string' ? vm.getString(r.value) : '';
      r.value.dispose();
      if (!text) return null;
      try {
        const info = JSON.parse(text);
        return isObj(info) ? info : null;
      } catch {
        return null;
      }
    }

    function errorFrom(h, phase) {
      const { value, failed } = dumpError(h);
      const host = phase === 'run' ? hostInfo(h) : null;
      return mapQuickjsError(value, { reason: state.reason, phase, limits, modelLines, dumpFailed: failed, host });
    }

    function enter(fn) {
      state.sliceStart = now();
      try {
        return fn();
      } catch (err) {
        // A host-level exception (e.g. RangeError: Maximum call stack size exceeded from the
        // wasm stack) leaves the runtime unusable: never dispose it, reload the module.
        poisoned = true;
        throw err;
      }
    }

    function readResult(valueH) {
      const r = enter(() => vm.callFunction(stringifyH, vm.undefined, valueH));
      if (r.error) {
        const e = errorFrom(r.error, 'run');
        r.error.dispose();
        if (e.name === 'Timeout' || e.name === 'SyncSliceExceeded' || e.name === 'Aborted' || e.name === 'MemoryLimit') throw e;
        logs.note('warn', `the result is not JSON-serialisable: ${e.message}`);
        return { unserializable: true, message: e.message };
      }
      const text = vm.typeof(r.value) === 'string' ? vm.getString(r.value) : undefined;
      r.value.dispose();
      if (text === undefined) return undefined;
      const bytes = utf8Bytes(text);
      if (bytes > limits.maxResultBytes) {
        logs.note('warn', `the result is ${bytes} bytes, over the ${limits.maxResultBytes} byte limit; truncated`);
        return { truncated: true, bytes, preview: text.slice(0, Math.min(PREVIEW_BYTES, limits.maxResultBytes)) };
      }
      return JSON.parse(text);
    }

    // --- run ----------------------------------------------------------------

    try {
      runtime = mod.newRuntime();
      runtime.setMemoryLimit(limits.memoryBytes);
      runtime.setMaxStackSize(maxStackBytes);
      runtime.setInterruptHandler(() => {
        if (state.reason) return true;
        if (state.aborted) {
          state.reason = 'abort';
          return true;
        }
        const n = now();
        if (n > state.deadline) {
          state.reason = 'timeout';
          return true;
        }
        if (n - state.sliceStart > limits.maxSyncSliceMs) {
          state.reason = 'slice';
          return true;
        }
        return false;
      });
      vm = runtime.newContext();

      // natives, then the prelude (which deletes them)
      const hostH = vm.newFunction('__host', hostFn);
      vm.setProp(vm.global, '__host', hostH);
      hostH.dispose();
      const consoleH = vm.newFunction('__console', (levelH, textH) => {
        if (state.finished) return;
        logs.push(vm.getString(levelH), textH === undefined ? '' : vm.getString(textH));
      });
      vm.setProp(vm.global, '__console', consoleH);
      consoleH.dispose();

      const preludeR = enter(() => vm.evalCode(buildPreludeSource([...byName.keys()], { dropEmpty }), PRELUDE_FILENAME));
      if (preludeR.error) {
        const e = errorFrom(preludeR.error, 'run');
        preludeR.error.dispose();
        throw Object.assign(new Error(`prelude failed: ${e.message}`), { engineUnavailable: true });
      }
      // the prelude evaluates to its classify function (host errors by identity)
      if (vm.typeof(preludeR.value) === 'function') classifyH = preludeR.value;
      else preludeR.value.dispose();
      // the intrinsic JSON.stringify, captured before the script can replace it
      const jsonH = vm.getProp(vm.global, 'JSON');
      stringifyH = vm.getProp(jsonH, 'stringify');
      jsonH.dispose();

      // undo session (engine A): the block lives in the plugin
      if (!state.aborted) {
        begun = true;
        const b = await sendQuiet(ClientQueryType.SCRIPT_BEGIN, { runId, watchdogMs: limits.timeoutMs + WATCHDOG_EXTRA_MS });
        grouped = b.ok && b.res.payload.undoGrouped === true;
        if (!b.ok) logs.note('pw', `SCRIPT_BEGIN failed (${b.err ? errText(b.err) : b.res?.message || 'no reply'}); the changes are not grouped into one undo step`);
        // SRS-10 FR-13.3: no checkpoint version, no run (FR-9.4)
        if (b.res?.payload?.checkpointFailed) error = { name: 'CheckpointFailed', message: b.res.message };
      }

      const remaining = state.deadline - now();
      deadlineTimer = setTimer(kick, Math.max(0, remaining) + 1);

      if (error) {
        // refused before the script started (checkpoint)
      } else if (state.aborted) {
        state.reason = 'abort';
        error = mapQuickjsError(null, { reason: 'abort', limits });
      } else {
        const wrapped = `(async () => {\n${source}\n})()`;
        const r = enter(() => vm.evalCode(wrapped, SCRIPT_FILENAME));
        if (r.error) {
          error = errorFrom(r.error, 'compile');
          r.error.dispose();
        } else {
          mainH = r.value;
        }
      }

      while (!error && mainH) {
        const jobs = enter(() => runtime.executePendingJobs());
        if (jobs.error) {
          error = errorFrom(jobs.error, 'run');
          jobs.error.dispose();
          break;
        }
        const st = vm.getPromiseState(mainH);
        if (st.type === 'pending' && state.reason) {
          error = mapQuickjsError(null, { reason: state.reason, limits });
          break;
        }
        if (st.type === 'fulfilled') {
          try {
            result = readResult(st.value);
          } catch (e) {
            if (poisoned) throw e;
            error = e;
          } finally {
            if (st.value !== mainH && st.value.alive) st.value.dispose();
          }
          break;
        }
        if (st.type === 'rejected') {
          error = errorFrom(st.error, 'run');
          st.error.dispose();
          break;
        }
        if (state.aborted) {
          error = mapQuickjsError(null, { reason: 'abort', limits });
          break;
        }
        if (now() > state.deadline) {
          error = mapQuickjsError(null, { reason: 'timeout', limits });
          break;
        }
        if (deferreds.size === 0 && sleeps.size === 0 && !runtime.hasPendingJob()) {
          error = {
            name: 'ScriptError',
            message: 'The script is waiting for a promise that can never settle (nothing is pending on the host). Await only api.* calls, utils.sleep or promises built from them.',
          };
          break;
        }
        await nextEvent();
      }
    } catch (err) {
      if (poisoned) {
        const msg = errText(err);
        error = /call stack/i.test(msg)
          ? { name: 'ScriptError', originalName: 'InternalError', message: 'stack overflow (too much recursion)' }
          : { name: 'ScriptError', originalName: 'InternalError', message: `the QuickJS runtime failed: ${msg}` };
      } else if (err && err.engineUnavailable) {
        error = { name: 'EngineUnavailable', message: errText(err) };
      } else if (err && typeof err.name === 'string' && !(err instanceof Error)) {
        error = err; // a mapped engine error
      } else {
        error = { name: 'EngineUnavailable', message: `The quickjs engine failed: ${errText(err)}` };
      }
    }

    // --- end of run: nothing may enter the VM from here on ------------------
    state.finished = true;
    signal?.removeEventListener?.('abort', onAbort);
    if (deadlineTimer !== null) clearTimer(deadlineTimer);
    for (const s of sleeps) clearTimer(s.timer);
    sleeps.clear();

    let disposed = false;
    let teardownError;
    if (!poisoned) {
      try {
        for (const d of deferreds) if (d.alive) d.dispose();
        deferreds.clear();
        if (mainH?.alive) mainH.dispose();
        if (stringifyH?.alive) stringifyH.dispose();
        if (classifyH?.alive) classifyH.dispose();
        if (vm) vm.dispose();
        if (runtime) runtime.dispose();
        disposed = true;
      } catch (err) {
        teardownError = errText(err);
        discardModule();
        logs.note('pw', `quickjs teardown failed: ${teardownError}`);
      }
    } else {
      discardModule();
    }
    try {
      onTeardown?.({ disposed, poisoned, error: teardownError });
    } catch {
      // test hook only
    }

    // host calls still running (tool functions cannot be cancelled): wait a little so
    // their shapes are in the ledger and inside the undo block
    if (inflight.size) {
      let timer = null;
      await Promise.race([
        Promise.allSettled([...inflight]),
        new Promise((resolve) => {
          timer = setTimer(resolve, INFLIGHT_GRACE_MS);
        }),
      ]);
      if (timer !== null) clearTimer(timer);
      if (inflight.size) logs.note('pw', `${inflight.size} api call(s) were still running when the script ended`);
    }

    // undo session end (+ rollback, deleted by the plugin newest first)
    const rollback = !!error && onError === 'rollback';
    const created = ledger.ids();
    let rolledBack = false;
    let rollbackFailures;
    let fit = {};
    let ungrouped;
    if (begun || rollback) {
      const payload = { runId, ...(boardId && { boardId }) };
      if (created.length) payload.madeIds = created; // SRS-40 FR-2.1: also the texts it made
      if (rollback) payload.deleteShapeIds = created; // also when empty: the plugin names what it leaves
      const e = await sendQuiet(ClientQueryType.SCRIPT_END, payload);
      if (e.ok) {
        const p = e.res.payload;
        if (p.undoGrouped === false) grouped = false;
        if (p.textFit) fit = { textFit: p.textFit, textFitNote: p.textFitNote, textFitMore: p.textFitMore };
        if (p.refusedDeletions) fit.refusedDeletions = p.refusedDeletions;
        if (p.loose) fit = { ...fit, loose: p.loose, looseMore: p.looseMore }; // SRS-42 FR-1.1
        if (p.place) fit.place = p.place; // SRS-43 FR-1.1
        if (rollback) {
          rolledBack = true;
          for (const id of p.ungrouped ?? []) logs.note('pw', `rollback ungrouped ${id}: it holds layers the script did not create`);
          if (p.ungrouped) ungrouped = p.ungrouped;
          // a rollback that keeps something says what and why
          for (const f of p.deleteFailures ?? []) if (f?.error) logs.note('pw', `${f.id}: ${f.error}`);
          rollbackFailures = Array.isArray(p.deleteFailures)
            ? p.deleteFailures.map((f) => (isObj(f) ? String(f.id) : String(f)))
            : [];
        }
      } else {
        grouped = false;
        logs.note('pw', `SCRIPT_END failed (${e.err ? errText(e.err) : e.res?.message || 'no reply'}); the undo step may not be closed${rollback ? ' and nothing was rolled back' : ''}`);
        if (rollback) rollbackFailures = created.slice();
      }
    }

    const outcome = {
      ok: !error,
      logs: logs.lines(),
      ops: ledger.ops,
      opsSucceeded: ledger.opsSucceeded,
      createdShapeIds: created,
      undo: { grouped, rolledBack },
      ...fit,
      durationMs: Math.max(0, now() - t0),
      loadMs,
    };
    if (rollbackFailures && (rolledBack || rollback)) outcome.undo.rollbackFailures = rollbackFailures;
    if (ungrouped) outcome.undo.ungrouped = ungrouped;
    if (ledger.openedPage) outcome.openedPage = ledger.openedPage;
    if (error) outcome.error = error;
    else if (result !== undefined) outcome.result = result;
    return outcome;
  }

  return Object.freeze({ id: QUICKJS_ENGINE_ID, prepareMode: 'lint', probe, run });
}

export const quickjsEngine = createQuickjsEngine();

/** Plug the QuickJS engine into a registry (default: selectEngine's default registry). */
export function registerQuickjsEngine(registry) {
  if (registry && typeof registry.register === 'function') return registry.register(quickjsEngine);
  return registerEngine(quickjsEngine);
}
