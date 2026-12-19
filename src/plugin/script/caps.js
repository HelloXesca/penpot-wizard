// Capability probe for code mode (SRS-3 section 4.5, FR-7.3 detection).
// Run once at plugin start-up. Tokens that SES rejects in source text are built
// by string concatenation so this file never contains them.

const FN_CTOR = 'Func' + 'tion'
const COMPARTMENT = 'Compart' + 'ment'

function probeFunction(ref) {
  try {
    const Ctor = typeof ref === 'function' ? ref : globalThis[FN_CTOR]
    if (typeof Ctor !== 'function') return false
    return Ctor('return 1 + 1')() === 2
  } catch {
    return false
  }
}

// PYA VULN-018: scripts can reach the realm's evaluation constructor through any function's
// constructor property with a computed key, which the pre-scan cannot see. In real Penpot the SES
// lockdown tames it (calling it throws). If it is not tamed and yields the global with `penpot`,
// the plugin engine must not run scripts; 'auto' then falls back to QuickJS.
function probeCtorTamed() {
  try {
    const key = 'con' + 'structor'
    const Ctor = [].fill[key]
    if (typeof Ctor !== 'function') return true
    const g = Ctor('return this')()
    return !(g && typeof g === 'object' && 'penpot' in g)
  } catch {
    return true
  }
}

function probeCompartment(ref) {
  try {
    const C = typeof ref === 'function' ? ref : globalThis[COMPARTMENT]
    return typeof C === 'function'
  } catch {
    return false
  }
}

function safeFlags(p) {
  try {
    const f = p && p.flags
    if (f && typeof f === 'object') return { ...f }
  } catch {
    // ignore
  }
  return {}
}

/**
 * @param {object} [p] the penpot object (defaults to globalThis.penpot)
 * @param {{ Function?: Function, Compartment?: Function }} [refs] private references captured
 *   before hardening (the globals are deleted afterwards, FR-4.7)
 * @returns {{ evaluator: 'function'|'none', compartmentAvailable: boolean, ctorTamed: boolean, fetchRemoved: boolean,
 *   undoBlock: boolean, waitForSave: boolean, waitForLayoutUpdate: boolean, flags: object,
 *   penpotVersion: string|null }}
 */
export function probeCaps(p = globalThis.penpot, refs = {}) {
  const compartmentAvailable = probeCompartment(refs.Compartment)
  const hasFunction = probeFunction(refs.Function)
  return {
    // Plan default is the bare evaluator; the compartment is recorded only as availability.
    evaluator: hasFunction ? 'function' : 'none',
    compartmentAvailable,
    ctorTamed: probeCtorTamed(),
    fetchRemoved: typeof globalThis.fetch === 'undefined',
    undoBlock: typeof p?.history?.undoBlockBegin === 'function',
    waitForSave: typeof p?.waitForSave === 'function',
    waitForLayoutUpdate: typeof p?.waitForLayoutUpdate === 'function',
    flags: safeFlags(p),
    penpotVersion: typeof p?.version === 'string' ? p.version : null,
  }
}

let cached = null

/** Probe once; later calls return the cached report. Call after hardening, with the private refs. */
export function getCaps(refs) {
  if (!cached) cached = probeCaps(globalThis.penpot, refs || {})
  return cached
}

/** Test helper. */
export function resetCapsForTest() {
  cached = null
}
