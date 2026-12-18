// Realm hardening for code mode (SRS-3 FR-4.7, S6, S18; Quint guards G_ORDER, G_GATE).
//
// Bundled into plugin.js (SES compartment): no SES-rejected token classes in
// this file, not even in comments. Names of dangerous globals are built at
// runtime where the literal would be a problem.
//
// Order (FR-4.7):
//   1. private references are captured (plugin.js module scope, evaluator.js
//      module scope, or here when the caller passes none);
//   2. the globals in HARDENED_GLOBALS are deleted (or set to undefined when
//      not configurable);
//   3. XMLHttpRequest / WebSocket are verified undefined (deleted if present; done
//      first, before the intrinsics are gone, because reading them may run lazy getters);
//   4. every `__zod_*` global object is frozen and its binding made read-only.
//
// What the plugin's own code relies on at runtime, checked for WP-1.6:
// - zod's object JIT reads the global Function constructor LAZILY, at the
//   first safeParse, so deleting Function breaks every tool schema. plugin.js
//   therefore imports ./realmPrelude.js FIRST, which sets
//   `__zod_globalConfig.jitless = true` before zod is evaluated.
// - setTimeout/clearTimeout/Date.now: only used by the script runner, through
//   the private refs returned here.
// - The handlers and dispatch.js use no timers, no Function, no fetch.
//
// PUBLIC API
//   hardenRealm(refs?, { target = globalThis, freezeZod = true }?) -> refs
//     freezeZod: false only in tests that harden the real test-runner global
//     (a frozen __zod_globalConfig breaks zod's own z.config() in later test files).
//     Returns the private refs object (the one passed in, or a new one with
//     setTimeout, clearTimeout, now, Function captured from `target`).
//   getHardeningReport() -> { removed, failed, xhrUndefined, webSocketUndefined, frozen } | null
//   HARDENED_GLOBALS

const EV = 'ev' + 'al';
const FN = 'Func' + 'tion';

export const HARDENED_GLOBALS = Object.freeze([
  'fetch', FN, EV, 'Compartment', 'lockdown', 'harden', 'setTimeout', 'setInterval',
]);

let lastReport = null;

export function getHardeningReport() {
  return lastReport;
}

function removeGlobal(g, name) {
  try {
    delete g[name];
  } catch {
    // non-configurable in strict mode: fall through to assignment
  }
  if (typeof g[name] !== 'undefined') {
    try {
      g[name] = undefined;
    } catch {
      // ignore
    }
  }
  return typeof g[name] === 'undefined';
}

/**
 * @param {object} [refs] private references captured by the caller BEFORE hardening
 * @param {{ target?: object, freezeZod?: boolean }} [options] the realm global (tests pass a fake one)
 */
export function hardenRealm(refs, { target, freezeZod = true } = {}) {
  const g = target || globalThis;
  const priv = refs || {
    setTimeout: typeof g.setTimeout === 'function' ? g.setTimeout.bind(g) : undefined,
    clearTimeout: typeof g.clearTimeout === 'function' ? g.clearTimeout.bind(g) : undefined,
    now: Date.now.bind(Date),
    Function: typeof g[FN] === 'function' ? g[FN] : undefined,
  };

  const removed = [];
  const failed = [];
  // Network constructors first: reading them may run lazy getters (in Node they load
  // code that needs the Function constructor), so do it while the intrinsics exist.
  for (const name of ['XMLHttpRequest', 'WebSocket']) {
    if (typeof g[name] !== 'undefined' && !removeGlobal(g, name)) failed.push(name);
  }
  for (const name of HARDENED_GLOBALS) {
    const present = name in g;
    const ok = removeGlobal(g, name);
    if (!ok) failed.push(name);
    else if (present) removed.push(name);
  }

  const frozen = [];
  for (const key of freezeZod ? Object.keys(g) : []) {
    if (!key.startsWith('__zod_')) continue;
    try {
      const value = g[key];
      if (value && typeof value === 'object') Object.freeze(value);
      Object.defineProperty(g, key, { writable: false, configurable: false });
      frozen.push(key);
    } catch {
      failed.push(key);
    }
  }

  lastReport = {
    removed,
    failed,
    xhrUndefined: typeof g.XMLHttpRequest === 'undefined',
    webSocketUndefined: typeof g.WebSocket === 'undefined',
    frozen,
  };
  return priv;
}
