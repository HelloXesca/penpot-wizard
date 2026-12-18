// Host-error registry (SRS-3 FR-1.4, NFR-1; security suite finding SPOOF, section 16.6).
//
// Dependency-free and bundled into plugin.js (SES compartment): no SES-rejected token
// classes in this file (direct-eval call, dynamic-import call, HTML comment open/close),
// not even in comments or strings. Also imported by the UI-side QuickJS engine.
//
// Why: a script can set `name`, `code`, `issues`, ... on any error it throws, so the
// reported error type must never be read from those properties. Every error the HOST
// creates (guard trips, permission and limit errors, ApiError, runner and evaluator
// errors) is registered here at creation, together with the facts that decide its type.
// The runner classifies an error by IDENTITY: registered -> the recorded facts; anything
// else -> ScriptError (with originalName for the model). A script that catches a host
// error and rethrows it keeps the recorded type (it is a genuine host error); renaming it
// changes nothing.
//
// The WeakMap methods are captured as bound "uncurried" functions at module evaluation,
// which happens before any script runs, so a script that later replaces
// WeakMap.prototype.get/set or Function.prototype.call cannot change the lookup.
//
// PUBLIC API
//   hostError(name, message, { code?, Ctor? }?) -> Error   creates AND registers
//   registerHostError(err, info) -> err                    info: { name, code?, fn?, toolId?, issues?, payload? }
//   hostErrorInfo(value) -> frozen recorded info | null    (never throws)
//   isHostError(value) -> boolean

const WeakMapCtor = WeakMap;
const uncurry = (fn) => Function.prototype.call.bind(fn);
const wmGet = uncurry(WeakMapCtor.prototype.get);
const wmSet = uncurry(WeakMapCtor.prototype.set);
const wmHas = uncurry(WeakMapCtor.prototype.has);
const defineProperty = Object.defineProperty;
const freeze = Object.freeze;
const ErrorCtor = Error;

const REGISTRY = new WeakMapCtor();

function isObjectLike(v) {
  return v !== null && (typeof v === 'object' || typeof v === 'function');
}

/** Register `err` (created by host code) with the facts that decide its reported type. */
export function registerHostError(err, info) {
  if (!isObjectLike(err) || !info || typeof info.name !== 'string') return err;
  const rec = { name: info.name };
  if (typeof info.code === 'string') rec.code = info.code;
  if (typeof info.fn === 'string') rec.fn = info.fn;
  if (typeof info.toolId === 'string') rec.toolId = info.toolId;
  if (info.issues !== undefined) rec.issues = info.issues;
  if (info.phase !== undefined) rec.phase = info.phase;
  wmSet(REGISTRY, err, freeze(rec));
  return err;
}

/**
 * Create a host error. `name` and `code` are defined as own properties (no assignment, so
 * a frozen Error.prototype cannot turn this into a TypeError, override mistake).
 */
export function hostError(name, message, { code, Ctor } = {}) {
  const C = typeof Ctor === 'function' ? Ctor : ErrorCtor;
  const err = new C(message);
  defineProperty(err, 'name', { value: name, writable: true, enumerable: false, configurable: true });
  if (code) defineProperty(err, 'code', { value: code, writable: true, enumerable: true, configurable: true });
  return registerHostError(err, { name, code });
}

export function hostErrorInfo(value) {
  try {
    if (!isObjectLike(value)) return null;
    return wmHas(REGISTRY, value) ? wmGet(REGISTRY, value) : null;
  } catch {
    return null;
  }
}

export function isHostError(value) {
  return hostErrorInfo(value) !== null;
}
