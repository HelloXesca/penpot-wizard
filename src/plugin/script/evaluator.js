// Script evaluator for engine B (SRS-3 FR-4.8, plan v2 section 3.1, WP-1.6).
//
// THE ONLY FILE allowed to construct functions from source text (eslint
// `no-new-func` is switched off for this file alone). Bundled into plugin.js,
// which runs inside Penpot's SES compartment: it must never contain the token
// classes SES rejects (direct-eval call, dynamic-import call, HTML comment
// open/close), not even in comments or strings.
//
// The Function constructor is captured HERE, at module evaluation time, which
// happens before plugin.js runs hardenRealm() and deletes the global
// (FR-4.7, Quint guard G_ORDER). plugin.js also passes its own private
// reference through `caps.Function`; either works.
//
// PUBLIC API
//   createEvaluator(caps?) -> { kind: 'function' | 'none', evaluate(source, endowments) : Promise<any> }
//     caps.evaluator  'function' | 'none' (from SCRIPT_CAPS); 'none' forces kind 'none'
//     caps.Function   optional private Function reference
//   evaluate(source, endowments)
//     source       prepared (instrumented) script body from prepareScript().source
//     endowments   { name: value } bound as parameters (penpot, api, utils,
//                  console, __pwChk, __pwAwait, ...). Every name in
//                  SHADOWED_GLOBALS that is not an endowment is bound to
//                  undefined, so the script cannot reach those realm globals
//                  by free identifier even if hardening left them in place.
//     Returns the promise of the async IIFE. Compile errors (SyntaxError) and
//     synchronous throws become rejections.
//   WRAPPER_PREFIX / WRAPPER_SUFFIX: identical to src/codeMode/prepareScript.js
//     (a test asserts it), so the UI can map stack positions back with
//     mapRuntimeError(prepared, error) (model line = stack line - 2, S22).

import { hostError, registerHostError } from './hostErrors';

const CAPTURED_FUNCTION = typeof Function === 'function' ? Function : null;

export const WRAPPER_PREFIX = '"use strict"; return (async () => {';
export const SCRIPT_SOURCE_URL = 'pwscript';
export const WRAPPER_SUFFIX = '\n})()\n//# sourceURL=' + SCRIPT_SOURCE_URL;

const EV = 'ev' + 'al';

// Realm globals that a script must not see. `eval` cannot be a parameter name
// in strict code; it is deleted by hardenRealm() and rejected by the pre-scan.
export const SHADOWED_GLOBALS = Object.freeze([
  'globalThis', 'self', 'window', 'document', 'Function', 'Compartment', 'lockdown', 'harden',
  'fetch', 'XMLHttpRequest', 'WebSocket', 'Worker', 'importScripts', 'WebAssembly',
  'setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'setImmediate', 'queueMicrotask',
  'requestAnimationFrame', 'structuredClone', 'atob', 'btoa', 'Reflect', 'Proxy',
  'localStorage', 'sessionStorage', 'indexedDB', 'navigator', 'location', 'postMessage',
  '__zod_globalConfig', '__zod_globalRegistry',
]);

const IDENT = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
const RESERVED_PARAMS = new Set([EV, 'arguments']);

function engineUnavailable(message) {
  return hostError('EngineUnavailable', message);
}

export function createEvaluator(caps = {}) {
  const Ctor = (caps && typeof caps.Function === 'function' && caps.Function) || CAPTURED_FUNCTION;
  if ((caps && caps.evaluator === 'none') || typeof Ctor !== 'function') {
    return Object.freeze({
      kind: 'none',
      evaluate: () => Promise.reject(engineUnavailable('no evaluator is available in this plugin realm')),
    });
  }

  async function evaluate(source, endowments = {}) {
    if (typeof source !== 'string') throw new TypeError('evaluate: source must be a string');
    const names = Object.keys(endowments);
    for (const name of names) {
      if (!IDENT.test(name) || RESERVED_PARAMS.has(name)) throw new TypeError('evaluate: invalid endowment name ' + name);
    }
    const taken = new Set(names);
    const shadow = SHADOWED_GLOBALS.filter((n) => !taken.has(n));
    const params = names.concat(shadow);
    const values = names.map((n) => endowments[n]).concat(shadow.map(() => undefined));
    let fn;
    try {
      fn = new Ctor(...params, WRAPPER_PREFIX + source + WRAPPER_SUFFIX);
    } catch (err) {
      // compile-time failure: tag it so the runner reports SyntaxError, not a runtime error
      // registered (identity) as a compile-phase SyntaxError: a script's own SyntaxError is a ScriptError
      const out = new SyntaxError(err && err.message ? String(err.message) : 'the script could not be compiled');
      Object.defineProperty(out, 'pwPhase', { value: 'compile', writable: true, enumerable: true, configurable: true });
      throw registerHostError(out, { name: 'SyntaxError', phase: 'compile' });
    }
    return fn(...values);
  }

  return Object.freeze({ kind: 'function', evaluate });
}
