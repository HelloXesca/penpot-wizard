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
//   4. every `__zod_*` global object is frozen and its binding made read-only;
//   5. the shared intrinsics are frozen (freezeIntrinsics, below).
//
// INTRINSIC FREEZE (security suite finding INTRINSICS; real Penpot 2.20.1: a script
// could change shared intrinsics and global bindings persistently, and every later run
// failed until the page was reloaded). After the private refs are captured and the
// dangerous globals are gone, hardenRealm freezes, with Object.freeze (SES `harden` may be
// absent; deleted above anyway), a BOUNDED EXPLICIT list read from the target realm:
//   - constructors AND prototypes of Object, Function (reached through
//     Object.getPrototypeOf(Object), the global is deleted), Array, String, Number, Boolean,
//     Symbol, BigInt, Promise, Map, Set, WeakMap, WeakSet, WeakRef, FinalizationRegistry,
//     Error and every native error subclass (incl. AggregateError), Date, RegExp,
//     ArrayBuffer, SharedArrayBuffer, DataView, Iterator, every typed array and
//     %TypedArray%; the namespaces JSON, Math, Reflect, Atomics, Intl (and the constructors
//     and prototypes directly under Intl);
//   - the iterator prototypes reachable from them (%IteratorPrototype%, array, map, set,
//     string, regexp-string iterators) and, when the target is this module's own realm,
//     the AsyncFunction, GeneratorFunction, AsyncGeneratorFunction constructors and their
//     prototypes;
//   - one level deep: every function-valued own property (and accessor function) of the
//     objects above, so e.g. Array.prototype.map cannot get new properties either.
// Override mistake: freezing a prototype makes `obj.toString = f` (or `err.name = x`)
// throw in strict code for every object that inherits it. Before freezing, the own
// writable data properties that code commonly overrides on instances are converted to
// accessor pairs whose setter defines an own property on the receiver (the SES
// "moderate" override taming): ALL of Object.prototype, Array.prototype and
// %TypedArray%.prototype; constructor/name/message/toString on every Error prototype;
// constructor/bind/call/apply/toString on Function.prototype; constructor/toString/
// valueOf/toLocaleString on every other prototype. Assigning on the prototype itself
// still throws.
// Global bindings: the global names above (Object, Array, Promise, JSON, Math, ...) are
// made non-writable on the target global, so `Promise = ...` or `JSON = ...` fails instead of
// replacing the binding for the plugin's own code. They stay configurable (SRS-45 FR-1.1): when
// the plugin is closed Penpot deletes every name it gave, and one it cannot delete ends that with
// an error the user sees. Defining a name anew needs the global object, which no script gets.
// Each item is handled on its own; failures are reported in getHardeningReport().intrinsics
// (an item that is already frozen, e.g. by a Penpot SES lockdown, is not a failure).
// `penpot` and every other non-intrinsic global are never touched.
//
// RESIDUAL RISK (documented in SRS-3 16.6): intrinsics OUTSIDE this list stay mutable,
// e.g. host objects of the Penpot realm (console, structuredClone, atob/btoa, timers
// endowed by Penpot, the `penpot` object graph), Proxy (a constructor without a
// prototype; frozen anyway), any intrinsic only reachable through syntax in a foreign
// realm, and the global object itself (new globals can still be added; they are not
// visible to the plugin's code, which only reads the names above). If the plugin realm
// shares its intrinsics with Penpot's own application code (no lockdown, same realm),
// this freeze also applies to Penpot's code: verified only in the real-Penpot manual run.
//
// What the plugin's own code relies on at runtime, checked for WP-1.6:
// - zod's object JIT reads the global Function constructor LAZILY, at the
//   first safeParse, so deleting Function breaks every tool schema. plugin.js
//   therefore imports ./realmPrelude.js FIRST, which sets
//   `__zod_globalConfig.jitless = true` before zod is evaluated.
// - setTimeout/clearTimeout/Date.now: only used by the script runner, through
//   the private refs returned here.
// - The handlers and dispatch.js use no Function and no fetch, and no global timer: the ones that
//   wait (comments.js, layoutWait.js) get the private refs from plugin.js.
//
// PUBLIC API
//   hardenRealm(refs?, { target = globalThis, freezeZod = true, freezeIntrinsics = true }?) -> refs
//     freezeZod: false only in tests that harden the real test-runner global
//     (a frozen __zod_globalConfig breaks zod's own z.config() in later test files).
//     freezeIntrinsics: false only in tests that harden the real test-runner global
//     (the test runner itself patches intrinsics); tests of the freeze use a node:vm realm.
//     Returns the private refs object (the one passed in, or a new one with
//     setTimeout, clearTimeout, now, Function captured from `target`).
//   getHardeningReport() -> { removed, failed, xhrUndefined, webSocketUndefined, frozen,
//                             intrinsics: { frozen: number, bindings: string[], overrides: number, failed: string[] } } | null
//   freezeIntrinsics(target?) -> the intrinsics part of the report (also called by hardenRealm)
//   HARDENED_GLOBALS, FROZEN_GLOBALS

const EV = 'ev' + 'al';
const FN = 'Func' + 'tion';

export const HARDENED_GLOBALS = Object.freeze([
  'fetch', FN, EV, 'Compartment', 'lockdown', 'harden', 'setTimeout', 'setInterval',
]);

// Global names whose value (constructor or namespace) is frozen and whose binding is locked.
export const FROZEN_GLOBALS = Object.freeze([
  'Object', 'Array', 'String', 'Number', 'Boolean', 'Symbol', 'BigInt', 'Promise',
  'Map', 'Set', 'WeakMap', 'WeakSet', 'WeakRef', 'FinalizationRegistry',
  'Error', 'EvalError', 'RangeError', 'ReferenceError', 'SyntaxError', 'TypeError', 'URIError', 'AggregateError',
  'Date', 'RegExp', 'ArrayBuffer', 'SharedArrayBuffer', 'DataView', 'Iterator',
  'Int8Array', 'Uint8Array', 'Uint8ClampedArray', 'Int16Array', 'Uint16Array', 'Int32Array', 'Uint32Array',
  'Float16Array', 'Float32Array', 'Float64Array', 'BigInt64Array', 'BigUint64Array',
  'JSON', 'Math', 'Reflect', 'Atomics', 'Intl', 'Proxy',
]);

const ERROR_NAMES = new Set(['Error', 'EvalError', 'RangeError', 'ReferenceError', 'SyntaxError', 'TypeError', 'URIError', 'AggregateError']);
const OVERRIDE_DEFAULT = ['constructor', 'toString', 'valueOf', 'toLocaleString'];
const OVERRIDE_ERROR = ['constructor', 'name', 'message', 'toString'];
const OVERRIDE_FUNCTION = ['constructor', 'bind', 'call', 'apply', 'toString'];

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

// Captured at module evaluation (before any script): the freeze must not depend on
// intrinsics a script could have replaced (there is no script yet; belt and braces).
const gopd = Object.getOwnPropertyDescriptor;
const defineProperty = Object.defineProperty;
const getPrototypeOf = Object.getPrototypeOf;
const ownKeys = Reflect.ownKeys;
const objectFreeze = Object.freeze;
const isFrozen = Object.isFrozen;
const hasOwn = (o, k) => gopd(o, k) !== undefined;
const TypeErrorCtor = TypeError;

const isObj = (v) => v !== null && (typeof v === 'object' || typeof v === 'function');

// Replace a writable data property by an accessor pair that keeps assignment working on
// objects inheriting it (override mistake), and throws for the prototype itself.
function enableOverride(obj, key) {
  const desc = gopd(obj, key);
  if (!desc || !('value' in desc) || !desc.writable || !desc.configurable) return false;
  const value = desc.value;
  const name = typeof key === 'symbol' ? key.toString() : key;
  const getter = {
    get [name]() {
      return value;
    },
  };
  const get = gopd(getter, name).get;
  const set = function (newValue) {
    if (this === obj) throw new TypeErrorCtor('Cannot assign to read only property ' + String(name) + ' of a frozen intrinsic');
    if (hasOwn(this, key)) this[key] = newValue;
    else defineProperty(this, key, { value: newValue, writable: true, enumerable: true, configurable: true });
  };
  defineProperty(obj, key, { get, set, enumerable: desc.enumerable, configurable: false });
  objectFreeze(get);
  objectFreeze(set);
  return true;
}

/**
 * Freeze the target realm's intrinsics (see the header). Returns
 * { frozen, bindings, overrides, failed }. Never throws.
 */
export function freezeIntrinsics(target) {
  const g = target || globalThis;
  const failed = [];
  const bindings = [];
  let overrides = 0;
  const work = []; // [label, object, overrideKeys | '*' | null]
  const seen = new Set();
  const add = (label, obj, keys) => {
    if (!isObj(obj) || seen.has(obj)) return;
    seen.add(obj);
    work.push([label, obj, keys]);
  };
  const tryGet = (fn) => {
    try {
      return fn();
    } catch {
      return undefined;
    }
  };

  const ObjectCtor = tryGet(() => g.Object);
  const FunctionProto = isObj(ObjectCtor) ? tryGet(() => getPrototypeOf(ObjectCtor)) : undefined;
  if (isObj(FunctionProto)) {
    add('Function.prototype', FunctionProto, OVERRIDE_FUNCTION);
    add('Function', tryGet(() => FunctionProto.constructor), null);
  }
  for (const name of FROZEN_GLOBALS) {
    const value = tryGet(() => g[name]);
    if (!isObj(value)) continue;
    const proto = typeof value === 'function' ? tryGet(() => value.prototype) : undefined;
    if (isObj(proto)) {
      let keys = OVERRIDE_DEFAULT;
      if (name === 'Object' || name === 'Array') keys = '*';
      else if (ERROR_NAMES.has(name)) keys = OVERRIDE_ERROR;
      add(name + '.prototype', proto, keys);
    }
    add(name, value, null);
  }
  // %TypedArray% and its prototype
  const TA = tryGet(() => getPrototypeOf(g.Uint8Array));
  if (isObj(TA)) {
    add('%TypedArray%.prototype', tryGet(() => TA.prototype), '*');
    add('%TypedArray%', TA, null);
  }
  // Intl: constructors and prototypes one level down
  const Intl = tryGet(() => g.Intl);
  if (isObj(Intl)) {
    for (const k of tryGet(() => ownKeys(Intl)) || []) {
      const v = tryGet(() => Intl[k]);
      if (typeof v === 'function') {
        add('Intl.' + String(k) + '.prototype', tryGet(() => v.prototype), OVERRIDE_DEFAULT);
        add('Intl.' + String(k), v, null);
      }
    }
  }
  // iterator prototypes
  const ArrayCtor = tryGet(() => g.Array);
  const arrayIter = tryGet(() => getPrototypeOf(new ArrayCtor()[Symbol.iterator]()));
  add('%ArrayIteratorPrototype%', arrayIter, OVERRIDE_DEFAULT);
  add('%IteratorPrototype%', tryGet(() => getPrototypeOf(arrayIter)), OVERRIDE_DEFAULT);
  add('%MapIteratorPrototype%', tryGet(() => getPrototypeOf(new g.Map().entries())), OVERRIDE_DEFAULT);
  add('%SetIteratorPrototype%', tryGet(() => getPrototypeOf(new g.Set().values())), OVERRIDE_DEFAULT);
  add('%StringIteratorPrototype%', tryGet(() => getPrototypeOf(g.String.prototype[Symbol.iterator].call(''))), OVERRIDE_DEFAULT);
  add('%RegExpStringIteratorPrototype%', tryGet(() => getPrototypeOf(g.RegExp.prototype[Symbol.matchAll].call(new g.RegExp('a', 'g'), ''))), OVERRIDE_DEFAULT);
  // syntax-only intrinsics: only reachable for this module's own realm
  if (g === globalThis) {
    const fnKinds = [
      ['AsyncFunction', async function () {}],
      ['GeneratorFunction', function* () {}],
      ['AsyncGeneratorFunction', async function* () {}],
    ];
    for (const [label, sample] of fnKinds) {
      const proto = tryGet(() => getPrototypeOf(sample));
      if (!isObj(proto)) continue;
      add('%' + label + '.prototype%', proto, OVERRIDE_DEFAULT);
      add('%' + label + '%', tryGet(() => proto.constructor), null);
      const inner = tryGet(() => proto.prototype); // %GeneratorPrototype% / %AsyncGeneratorPrototype%
      add('%' + label + '.prototype.prototype%', inner, OVERRIDE_DEFAULT);
      add('%' + label + '.prototype.prototype.__proto__%', tryGet(() => getPrototypeOf(inner)), OVERRIDE_DEFAULT);
    }
  }

  // 1. override taming, then 2. freeze each object and, one level deep, its function values
  let frozen = 0;
  for (const [label, obj, keys] of work) {
    if (isFrozen(obj)) {
      frozen += 1;
      continue;
    }
    try {
      // function values first (before override taming hides them behind accessors)
      for (const k of ownKeys(obj)) {
        const d = gopd(obj, k);
        if (!d) continue;
        for (const f of [d.value, d.get, d.set]) {
          if (typeof f === 'function' && !seen.has(f)) {
            try {
              objectFreeze(f);
            } catch {
              // a function that refuses (exotic host object): the object itself is still frozen
            }
          }
        }
      }
      if (keys) {
        // '*' = every own string key; symbol keys (Symbol.iterator, ...) stay data properties
        // so V8 keeps its array/iteration fast paths
        const list = keys === '*' ? ownKeys(obj).filter((k) => typeof k === 'string') : keys;
        for (const k of list) {
          try {
            if (enableOverride(obj, k)) overrides += 1;
          } catch {
            failed.push(label + '.' + String(k) + ' (override)');
          }
        }
      }
      objectFreeze(obj);
      frozen += 1;
    } catch {
      failed.push(label);
    }
  }

  // 3. lock the global bindings
  for (const name of FROZEN_GLOBALS) {
    try {
      const d = gopd(g, name);
      if (!d || !('value' in d)) continue;
      if (d.writable) defineProperty(g, name, { ...d, writable: false });
      bindings.push(name);
    } catch {
      failed.push('global ' + name);
    }
  }
  return { frozen, bindings, overrides, failed };
}

/**
 * @param {object} [refs] private references captured by the caller BEFORE hardening
 * @param {{ target?: object, freezeZod?: boolean, freezeIntrinsics?: boolean }} [options] the realm global (tests pass a fake one)
 */
export function hardenRealm(refs, { target, freezeZod = true, freezeIntrinsics: doFreeze = true } = {}) {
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

  // shared intrinsics last: the private refs and the deletions above are done (G_ORDER)
  const intrinsics = doFreeze ? freezeIntrinsics(g) : null;

  lastReport = {
    removed,
    failed,
    xhrUndefined: typeof g.XMLHttpRequest === 'undefined',
    webSocketUndefined: typeof g.WebSocket === 'undefined',
    frozen,
    intrinsics,
  };
  return priv;
}
