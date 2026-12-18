/**
 * SPIKE (SRS-3, Option B) — throwaway code. Not part of the product.
 * Probes whether the Penpot plugin realm allows dynamic code evaluation, and
 * runs agent-style scripts directly against the raw `penpot` API.
 */

const EVAL_KEY = ['ev', 'al'].join('');

const safe = (fn) => {
  try {
    return { ok: true, value: fn() };
  } catch (e) {
    return { ok: false, error: `${e?.name}: ${e?.message}` };
  }
};

export function handleSpikeProbe() {
  const AsyncFunction = safe(() => Object.getPrototypeOf(async function () {}).constructor);
  const AsyncFn = Object.getPrototypeOf(async function () {}).constructor;
  const hardening = {
    before: {
      viaGlobalThisFetch: typeof globalThis.fetch,
      viaFunctionThis: safe(() => new Function('"use strict"; return typeof fetch')()),
      viaAsyncCtor: typeof AsyncFn,
      sloppyThisLeak: safe(() => new Function('return typeof this.fetch')()),
    },
    deleteFetch: safe(() => {
      delete globalThis.fetch;
      return typeof globalThis.fetch;
    }),
    assignUndefined: safe(() => {
      globalThis.fetch = undefined;
      return typeof globalThis.fetch;
    }),
    after: {
      sloppyThisLeak: safe(() => new Function('return typeof this.fetch')()),
      strictFetch: safe(() => new Function('"use strict"; return typeof fetch')()),
      ctorChain: safe(() => (function () {}).constructor('return typeof fetch')()),
    },
    stillWorks: safe(() => typeof penpot.currentPage),
    setTimeoutAfter: typeof setTimeout,
  };
  const results = {
    hardening,
    typeofEval: typeof globalThis[EVAL_KEY],
    typeofFunction: typeof Function,
    typeofCompartment: typeof Compartment,
    typeofLockdown: typeof lockdown,
    typeofHarden: typeof harden,
    typeofPenpot: typeof penpot,
    penpotKeys: safe(() => Object.keys(penpot)),
    ambient: {
      fetch: typeof fetch,
      window: typeof window,
      document: typeof document,
      localStorage: typeof localStorage,
      XMLHttpRequest: typeof XMLHttpRequest,
      WebSocket: typeof WebSocket,
      setTimeout: typeof setTimeout,
      structuredClone: typeof structuredClone,
      performance: typeof performance,
    },
    directEval: { skipped: 'a literal direct-eval call is rejected by the SES source scan (SES_EVAL_REJECTED)' },
    indirectEval: safe(() => globalThis[EVAL_KEY]('1 + 1')),
    newFunction: safe(() => new Function('return 1 + 1')()),
    asyncFunctionCtor: AsyncFunction.ok ? typeof AsyncFunction.value : AsyncFunction,
    newFunctionSeesPenpot: safe(() => new Function('return typeof penpot')()),
    newFunctionSeesWindow: safe(() => new Function('return typeof window')()),
    globalThisIsFrozen: safe(() => Object.isFrozen(globalThis)),
    objectPrototypeFrozen: safe(() => Object.isFrozen(Object.prototype)),
  };

  return {
    success: true,
    message: 'probe done',
    payload: { results },
  };
}

/**
 * Runs `code` as an async function body in the plugin realm.
 * Strategy chosen via payload.strategy: 'asyncFunction' | 'newFunction' | 'eval'.
 * The script receives: penpot, console (captured), sleep.
 */
export async function handleSpikeRun(payload) {
  const { code, strategy = 'asyncFunction', useUndoBlock = true } = payload;
  const logs = [];
  const fakeConsole = {
    log: (...a) => logs.push(a.map(String).join(' ')),
    warn: (...a) => logs.push('WARN ' + a.map(String).join(' ')),
    error: (...a) => logs.push('ERR ' + a.map(String).join(' ')),
  };

  const started = Date.now();
  let blockId;
  let result;
  let error;

  try {
    if (useUndoBlock) {
      blockId = penpot.history.undoBlockBegin();
    }

    let fn;
    if (strategy === 'asyncFunction') {
      const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
      fn = new AsyncFunction('penpot', 'console', code);
    } else if (strategy === 'newFunction') {
      fn = new Function('penpot', 'console', `return (async () => { ${code} })()`);
    } else if (strategy === 'eval') {
      fn = globalThis[EVAL_KEY](`(async function (penpot, console) { ${code} \n})`);
    } else {
      throw new Error(`unknown strategy ${strategy}`);
    }

    result = await fn(penpot, fakeConsole);
  } catch (e) {
    error = `${e?.name}: ${e?.message}`;
  } finally {
    if (blockId !== undefined) {
      try {
        penpot.history.undoBlockFinish(blockId);
      } catch (e) {
        logs.push('undoBlockFinish failed: ' + e?.message);
      }
    }
  }

  const durationMs = Math.round(Date.now() - started);

  return {
    success: !error,
    message: error ? `script failed: ${error}` : 'script ok',
    payload: {
      strategy,
      durationMs,
      logs,
      result: error ? undefined : safe(() => JSON.parse(JSON.stringify(result ?? null))).value,
      error,
    },
  };
}

/* ------------------------------------------------------------------ */
/* SPIKE v2: verification of Option B assumptions (instrumentation,    */
/* deny-list proxy, hardening, error positions). Throwaway.           */
/* ------------------------------------------------------------------ */
import { instrument, makeBudget } from '../spike/instrument.js';

// Captured before any hardening so the plugin itself can still create functions.
const RealFunction = Function;
const realSetTimeout = typeof setTimeout === 'function' ? setTimeout : undefined;

const errInfo = (e) => {
  if (e === null || e === undefined) return { value: String(e) };
  if (typeof e !== 'object') return { value: String(e) };
  return {
    name: e.name,
    message: String(e.message ?? ''),
    code: e.code,
    stack: typeof e.stack === 'string' ? e.stack.split('\n').slice(0, 6).join(' | ') : typeof e.stack,
    loc: e.loc,
    violations: e.violations,
  };
};

export function handleSpikeHarden(payload = {}) {
  const out = {};
  const del = (name) => {
    try {
      const before = typeof globalThis[name];
      const ok = delete globalThis[name];
      out[name] = `${before} -> delete=${ok} -> ${typeof globalThis[name]}`;
    } catch (e) {
      out[name] = 'THROW ' + e?.message;
    }
  };
  if (payload.deleteFetch) del('fetch');
  for (const n of payload.deleteNames || []) del(n);
  out.penpotStillWorks = (() => {
    try {
      return typeof penpot.currentPage?.id;
    } catch (e) {
      return 'THROW ' + e.message;
    }
  })();
  out.realFunctionStillWorks = (() => {
    try {
      return new RealFunction('return 41 + 1')();
    } catch (e) {
      return 'THROW ' + e.message;
    }
  })();
  return { success: true, message: 'hardened', payload: out };
}

// ---- deny-list proxy -------------------------------------------------
const DENY_TOP = new Set([
  'closePlugin', 'on', 'off', 'ui', 'localStorage', 'management', 'uploadMediaUrl', 'uploadMediaData',
  'openViewer', 'openPage', 'history', 'flags', 'activeUsers', 'currentUser', 'addListener', 'removeListener',
]);
const DENY_FILE = new Set(['export', 'saveVersion', 'findVersions']);

function makeDenyProxy(target, deny, path, mode, revokers) {
  // mode 'direct' : Proxy over the real object (tests frozen/identity issues)
  // mode 'shadow' : Proxy over an empty object, forwarding to the real one, binding methods
  const handler = {
    get(_t, prop) {
      if (typeof prop === 'string' && deny.has(prop)) {
        throw new Error(`${path}.${prop} is not available in scripts`);
      }
      const v = Reflect.get(target, prop, target);
      if (prop === 'currentFile' && v && typeof v === 'object') {
        return makeDenyProxy(v, DENY_FILE, `${path}.currentFile`, mode, revokers);
      }
      if (mode === 'shadow' && typeof v === 'function') return v.bind(target);
      return v;
    },
    set(_t, prop, value) {
      if (typeof prop === 'string' && deny.has(prop)) throw new Error(`${path}.${prop} is not available in scripts`);
      return Reflect.set(target, prop, value, target);
    },
    has(_t, prop) {
      return !(typeof prop === 'string' && deny.has(prop)) && Reflect.has(target, prop);
    },
    ownKeys() {
      return Reflect.ownKeys(target).filter((k) => !(typeof k === 'string' && deny.has(k)));
    },
    getOwnPropertyDescriptor(_t, prop) {
      if (typeof prop === 'string' && deny.has(prop)) return undefined;
      const d = Reflect.getOwnPropertyDescriptor(target, prop);
      if (d && mode === 'shadow') d.configurable = true;
      return d;
    },
  };
  const { proxy, revoke } = Proxy.revocable(mode === 'direct' ? target : {}, handler);
  revokers.push(revoke);
  return proxy;
}

let keepAlive = [];

export async function handleSpikeExec(payload = {}) {
  const {
    code,
    doInstrument = true,
    denyScan = true,
    maxIter = 1_000_000,
    deadlineMs = 10_000,
    useUndoBlock = true,
    proxyMode = 'none', // none | direct | shadow
    flags,
    waitLayout = false,
    waitSave = false,
    wrapper = 'oneLine',
    extra = false,
  } = payload;
  const logs = [];
  const fmt = (a) => {
    try {
      return typeof a === 'string' ? a : JSON.stringify(a);
    } catch {
      return String(a);
    }
  };
  const fakeConsole = {
    log: (...a) => logs.push(a.map(fmt).join(' ')),
    warn: (...a) => logs.push('WARN ' + a.map(fmt).join(' ')),
    error: (...a) => logs.push('ERR ' + a.map(fmt).join(' ')),
  };
  const started = Date.now();
  const res = { logs };
  let src = code;
  if (doInstrument) {
    try {
      const t0 = Date.now();
      src = instrument(code, { deny: denyScan }).code;
      res.instrumentMs = Date.now() - t0;
    } catch (e) {
      res.ok = false;
      res.phase = 'scan';
      res.error = errInfo(e);
      return { success: true, message: 'scan rejected', payload: res };
    }
  }
  const budget = makeBudget({ maxIter, deadlineMs });
  const revokers = [];
  let api = penpot;
  if (proxyMode !== 'none') api = makeDenyProxy(penpot, DENY_TOP, 'penpot', proxyMode, revokers);

  const prevFlags = {};
  let blockId;
  try {
    if (flags) {
      for (const [k, v] of Object.entries(flags)) {
        prevFlags[k] = penpot.flags[k];
        penpot.flags[k] = v;
      }
    }
    if (waitLayout) await penpot.waitForLayoutUpdate();
    if (useUndoBlock) blockId = penpot.history.undoBlockBegin();
    const body =
      wrapper === 'oneLine'
        ? `"use strict"; return (async () => { ${src}\n})()`
        : `"use strict";\nreturn (async () => {\n${src}\n})()`;
    const fn = new RealFunction('penpot', 'console', '__pwChk', 'sleep', '__pwExtra', body);
    const sleep = (ms) => new Promise((r) => realSetTimeout(r, Math.min(ms, 5000)));
    const extraObj = extra ? { RealFunctionName: RealFunction.name, keepAlive: (x) => keepAlive.push(x) } : undefined;
    let timer;
    const timeout = new Promise((_, rej) => {
      timer = realSetTimeout(() => rej(Object.assign(new Error(`PW_TIMEOUT: wall clock ${deadlineMs} ms`), { code: 'PW_TIMEOUT' })), deadlineMs);
    });
    try {
      res.result = await Promise.race([fn(api, fakeConsole, budget.chk, sleep, extraObj), timeout]);
      res.ok = true;
    } finally {
      clearTimeout(timer);
    }
  } catch (e) {
    res.ok = false;
    res.phase = 'run';
    res.error = errInfo(e);
  } finally {
    budget.end();
    revokers.forEach((r) => r());
    if (blockId !== undefined) {
      try {
        penpot.history.undoBlockFinish(blockId);
      } catch (e) {
        logs.push('undoBlockFinish failed: ' + e?.message);
      }
    }
    for (const [k, v] of Object.entries(prevFlags)) penpot.flags[k] = v;
  }
  if (waitSave) {
    try {
      const t = Date.now();
      await penpot.waitForSave();
      res.waitSaveMs = Date.now() - t;
    } catch (e) {
      res.waitSaveError = errInfo(e);
    }
  }
  res.count = budget.state.count;
  res.durationMs = Date.now() - started;
  try {
    res.result = JSON.parse(JSON.stringify(res.result ?? null));
  } catch (e) {
    res.result = 'unserialisable: ' + e.message;
  }
  return { success: true, message: 'exec done', payload: res };
}
