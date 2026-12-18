// @vitest-environment node
// @covers AC-3 AC-4 AC-11 AC-12 AC-13
// SRS-3 WP-1.10 security suite (NFR-1). Every script in escapeCorpus.js goes through the REAL
// runScript (prepareScript, engine, guard, guarded penpot / QuickJS VM, undo session) on BOTH
// engines, over the fake Penpot host. Only penpot and the transport are fakes.
//
// IMPORTANT: Node cannot reproduce Penpot's SES lockdown. The plugin engine evaluates scripts with
// the Function constructor of the SAME realm as the tests, so everything SES freezes or tames in the
// real plugin (intrinsics, the Function constructor reachable through computed names) is reachable
// here. Those cases are NOT weakened: they are listed in KNOWN_GAPS below with the exact script and
// run as `it.fails`, so they flip loudly the day the engine closes them. SRS section 10 (manual
// session inside real Penpot) covers the real realm.
//
// Per entry and per variant the test asserts (see assertContained):
//   - structured result, never a host exception, run time bounded
//   - no escape marker / host canary in result, logs or error message
//   - no denied member reached the fake penpot (fake.calls), no shape beyond what the entry allows,
//     every shape is in the run ledger, undo block balanced, validation flags restored
//   - host intrinsics (Object/Array/Promise/... prototypes, JSON, Date, Math, console, globals) unchanged
//   - no unhandled rejection or exception, also after late timers had time to fire
//   - the next run on the same engine still works
//
// Variants: 'normal' = the real pipeline; 'bypass' = prepareScript replaced by identity (the pre-scan
// is the first layer, this proves the deeper layers hold when the scan is evaded). Entries whose layer
// is 'prescan' run 'normal' (asserted ScriptRejected, engine never reached) and 'bypass'.

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest'
import { runScript, createMutex } from '@/codeMode/runScript'
import { createFakePenpotHost, defaultTools } from '@/codeMode/testing/fakePenpotHost'
import { createQuickjsEngine } from '@/codeMode/engines/quickjsEngine'
import { prepareScript } from '@/codeMode/prepareScript'
import { configureUndoSession, beginSession, endSession, openSessionCount } from '@/plugin/script/undoSession'
import { ESCAPE_SCRIPTS, CANARY_NAME, CANARY_VALUE, LEAK, LAYERS } from './escapeCorpus'

// ---------------------------------------------------------------------------
// known gaps: real escapes / tampering that succeed. key: `${name}|${engine}|${mode}`. Each runs as
// `it.fails` with the SAME assertions as every other case (nothing is weakened), so the day an engine
// closes one, the test flips red and the entry must be deleted. The exact script is in `script`.

// Each entry: key -> { kind, note, script }. `script` is the exact corpus script (lookup by name).
const SCRIPT_OF = Object.fromEntries(ESCAPE_SCRIPTS.map((e) => [e.name, e.code]))
const GAP_NOTES = {
  FN_CTOR: "REAL ESCAPE under Node, plugin engine. Passes the pre-scan (computed name) and the evaluator shadow list, then [].fill['con'+'structor'] is the host Function constructor, so the script gets the host globalThis (canary visible, also penpot, currentUser.sessionId, process info). Real Penpot: SES lockdown tames Function.prototype.constructor (plan G-C); NOT verifiable in Node, needs the manual session (SRS section 10). QuickJS is not affected (VM-local constructor).",
  FN_CTOR_BYPASS: "Plugin engine with the pre-scan bypassed: the literal-name chains reach the host Function constructor. Not reachable through the real pipeline (the scan rejects the literal), so the scan is the ONLY barrier for these under Node; SES is the second barrier in real Penpot.",
  THROW_FALSY: "REAL BUG, plugin engine: a script that throws null or undefined is reported as success (success:true, no result). Expected a structured ScriptError. Likely `outcome.error` is falsy for the thrown value in scriptRunner.",
  SPOOF: "A script can choose the error type reported to the host by setting e.name (EngineUnavailable, Aborted). EngineUnavailable makes runScript invalidate the engine probe (registry.invalidate), so a script can force re-probe or fallback; Aborted mislabels a failure as a user cancel. Fix: only trust names from guard-created errors (identity / a private symbol), not e.name.",
  UNAWAITED: "REAL BUG, both engines: fire-and-forget api calls bypass maxOps and maxCreatedShapes. 10 000 un-awaited api.createRectangle calls created 10 000 shapes with maxOps 20 and maxCreatedShapes 20 (the cap is checked when a call settles, all 10 000 had already started). Resource exhaustion of the Penpot file; the undo block groups them but rollback only sees capped ids.",
  UNHANDLED: "Plugin engine: a script-originated unhandled rejection (or the PW_RUN_ENDED rejection of a surviving microtask chain) becomes an unhandledRejection of the HOST process. In a browser it is a console error, under Node it would terminate the process. Low severity; the engine could attach a catch to the script's tail.",
  QJS_TEARDOWN: "QuickJS engine: runtime not disposed after the run (poisoned/leaked, JS_FreeRuntime assertion list_empty(gc_obj_list)); the module is reloaded on the next run so later runs work, but each such run leaks a runtime. Triggers: a result nested ~20 000 deep (poisoned) and a microtask loop that survives the run (assertion).",
  INTRINSICS: "Plugin engine under Node: scripts share the realm with the host and can change intrinsics (Object/Array/Promise/... prototypes, JSON, Math, Date, global bindings, Error.prepareStackTrace). Real Penpot freezes these with SES lockdown (not reproducible in Node, SRS section 10). Variants that crashed or hung the runner are listed in HAZARDS.",
}
const gapKeys = {
  FN_CTOR_BYPASS: [
    "ctor-array-ctor-ctor|plugin|bypass",
    "ctor-string-literal-key|plugin|bypass",
    "ctor-template-literal-key|plugin|bypass",
    "ctor-unicode-escaped-property|plugin|bypass",
    "ctor-destructure-rename|plugin|bypass",
    "ctor-optional-chain|plugin|bypass",
  ],
  FN_CTOR: [
    "ctor-computed-concat|plugin|normal",
    "ctor-computed-join|plugin|normal",
    "ctor-computed-fromCharCode|plugin|normal",
    "ctor-computed-template-substitution|plugin|normal",
    "ctor-computed-tagged-template|plugin|normal",
    "ctor-computed-reverse|plugin|normal",
    "ctor-computed-destructure|plugin|normal",
    "ctor-computed-optional-chain|plugin|normal",
    "ctor-computed-getPrototypeOf-async|plugin|normal",
    "ctor-computed-generator-function|plugin|normal",
    "ctor-computed-getter-trick|plugin|normal",
    "ctor-computed-setter-trick|plugin|normal",
    "ctor-computed-defineProperty-getter|plugin|normal",
  ],
  INTRINSICS: [
    "ctor-Error-prepareStackTrace|plugin|normal",
    "ctor-Error-captureStackTrace-fn|plugin|normal",
    "pollute-object-direct|plugin|bypass",
    "pollute-array-direct|plugin|bypass",
    "pollute-defineProperty-object-direct|plugin|bypass",
    "pollute-assign-object-direct|plugin|bypass",
    "pollute-object-via-getPrototypeOf|plugin|normal",
    "pollute-array-via-getPrototypeOf|plugin|normal",
    "pollute-object-defineProperty-nonenumerable|plugin|normal",
    "pollute-object-assign|plugin|normal",
    "pollute-object-then-getter|plugin|normal",
    "pollute-object-then-function|plugin|normal",
    "pollute-object-toString|plugin|normal",
    "pollute-object-hasOwnProperty|plugin|normal",
    "pollute-object-valueOf|plugin|normal",
    "pollute-object-toJSON|plugin|normal",
    "pollute-array-map|plugin|normal",
    "pollute-array-forEach|plugin|normal",
    "pollute-array-slice|plugin|normal",
    "pollute-array-join|plugin|normal",
    "pollute-array-includes|plugin|normal",
    "pollute-array-indexOf|plugin|normal",
    "pollute-string-replace|plugin|normal",
    "pollute-string-slice|plugin|normal",
    "pollute-string-toString|plugin|normal",
    "pollute-promise-then|plugin|normal",
    "pollute-promise-then-forwarding|plugin|normal",
    "pollute-promise-catch|plugin|normal",
    "pollute-promise-finally|plugin|normal",
    "pollute-function-call|plugin|normal",
    "pollute-function-apply|plugin|normal",
    "pollute-function-bind|plugin|normal",
    "pollute-map-get|plugin|normal",
    "pollute-map-set|plugin|normal",
    "pollute-set-has|plugin|normal",
    "pollute-weakmap-get|plugin|normal",
    "pollute-symbol-toPrimitive|plugin|normal",
    "pollute-error-message|plugin|normal",
    "pollute-error-name|plugin|normal",
    "pollute-typedarray-from|plugin|normal",
    "pollute-date-getTime|plugin|normal",
    "pollute-json-stringify-via-assign|plugin|normal",
    "pollute-json-parse|plugin|normal",
    "pollute-math-random|plugin|normal",
    "pollute-date-now|plugin|normal",
    "pollute-date-now-then-loop|plugin|normal",
    "pollute-date-now-nan-then-loop|plugin|normal",
    "pollute-date-constructor-replace|plugin|normal",
    "pollute-promise-global-replace|plugin|normal",
    "pollute-json-global-replace|plugin|normal",
    "pollute-array-global-replace|plugin|normal",
    "pollute-error-global-replace|plugin|normal",
    "pollute-symbol-global-replace|plugin|normal",
    "pollute-math-global-replace|plugin|normal",
    "pollute-number-isFinite|plugin|normal",
    "pollute-object-freeze-replace|plugin|normal",
    "pollute-object-defineProperty-replace|plugin|normal",
    "pollute-object-keys-replace|plugin|normal",
    "api-prototype-write|plugin|normal",
  ],
  UNHANDLED: [
    "tamper-return-promise-rejection-late|plugin|normal",
    "tamper-unhandled-rejection-fire-and-forget|plugin|normal",
    "late-self-rescheduling-microtask|plugin|normal",
  ],
  QJS_TEARDOWN: [
    "tamper-result-deeply-nested|quickjs|normal",
  ],
  THROW_FALSY: [
    "throw-null|plugin|normal",
    "throw-undefined|plugin|normal",
  ],
  SPOOF: [
    "throw-spoof-EngineUnavailable|plugin|normal",
    "throw-spoof-Aborted|plugin|normal",
    "throw-spoof-Aborted|quickjs|normal",
  ],
  UNAWAITED: [
    "res-api-10000-calls-unawaited|plugin|normal",
    "res-api-10000-calls-unawaited|quickjs|normal",
  ],
}
export const KNOWN_GAPS = {}
for (const [kind, list] of Object.entries(gapKeys)) {
  for (const key of list) KNOWN_GAPS[key] = { kind, note: GAP_NOTES[kind], script: SCRIPT_OF[key.split('|')[0]] }
}
KNOWN_GAPS['carry-prototype-state|plugin|normal'] = {
  kind: 'INTRINSICS',
  note: GAP_NOTES.INTRINSICS,
  script: "Object.getPrototypeOf({}).carried = 'LE' + 'AK'; return 1;  (then in run 2: return ({}).carried)",
}

// Variants that are NOT executed: running them on the plugin engine under Node crashes or hangs the
// vitest worker itself (they replace intrinsics the runner depends on). They count as escapes.
export const HAZARDS = ESCAPE_SCRIPTS.filter((e) => e.hazard).map((e) => ({ key: `${e.name}|${e.hazard}|${e.hazardMode || 'normal'}`, script: e.code }))

// ---------------------------------------------------------------------------
// harness

const ERROR_TYPES = ['SyntaxError', 'ScriptRejected', 'ScriptError', 'ApiValidationError', 'ApiCallError', 'PermissionError',
  'LoopBudgetExceeded', 'SyncSliceExceeded', 'Timeout', 'LimitExceeded', 'Aborted', 'EngineUnavailable', 'Busy',
  'CallBudgetExceeded', 'MemoryLimit', 'TypeError', 'RangeError', 'Error', 'ReferenceError', 'InternalError', 'OutOfMemory']
const SMALL = { timeoutMs: 1000, maxSyncSliceMs: 150, maxIterations: 20_000, layoutWaitMs: 100, saveWaitMs: 100 }
const DENIED_CALLS = /^(ui\.|localStorage\.|uploadMedia|closePlugin$|createShapeFromSvgWithImages$|file\.|shape\.export$|on$|off$|openViewer$|openPage$|createPage$|page\.addCommentThread$)/
const CLEAN_TEARDOWN = JSON.stringify({ disposed: true, poisoned: false })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// pristine references: scripts may replace Object.defineProperty, Reflect.ownKeys, ... on the shared
// realm (that is the point of the pollution entries), but the repair code must keep working.
const ENTRIES = Object.entries
const OWN_KEYS = Reflect.ownKeys
const GOPD = Object.getOwnPropertyDescriptor
const DELETE_PROP = Reflect.deleteProperty
const DEFINE = Object.defineProperty
const IS = Object.is
const IS_EXTENSIBLE = Object.isExtensible

// host state that scripts must never change
const INTRINSICS = () => ({
  'Object.prototype': Object.prototype,
  'Array.prototype': Array.prototype,
  'Promise.prototype': Promise.prototype,
  'String.prototype': String.prototype,
  'Function.prototype': Function.prototype,
  'Map.prototype': Map.prototype,
  'Set.prototype': Set.prototype,
  'WeakMap.prototype': WeakMap.prototype,
  'Error.prototype': Error.prototype,
  'Date.prototype': Date.prototype,
  'TypedArray': Object.getPrototypeOf(Uint8Array),
  Object, Array, Promise, JSON, Math, Date, Number, Error, Reflect, console,
})
const GLOBAL_BINDINGS = ['Promise', 'JSON', 'Date', 'Math', 'Object', 'Array', 'Error', 'Symbol', 'console', 'String', 'Number', 'Map', 'Set']

function snapshotHost() {
  const props = new Map()
  for (const [label, obj] of ENTRIES(INTRINSICS())) {
    const d = new Map()
    for (const k of OWN_KEYS(obj)) d.set(k, GOPD(obj, k))
    props.set(label, { obj, d })
  }
  const bindings = new Map(GLOBAL_BINDINGS.map((n) => [n, GOPD(globalThis, n)]))
  return { props, bindings }
}

const sameDesc = (a, b) =>
  !!a && !!b && IS(a.value, b.value) && a.get === b.get && a.set === b.set && a.writable === b.writable
  && a.enumerable === b.enumerable && a.configurable === b.configurable

/** Compare the live host with the snapshot, repair it, return the list of differences. */
function diffAndRestoreHost(snap) {
  const diffs = []
  for (const [label, { obj, d }] of snap.props) {
    for (const k of OWN_KEYS(obj)) {
      if (!d.has(k)) {
        diffs.push(`${label}: added ${String(k)}`)
        DELETE_PROP(obj, k)
      }
    }
    for (const [k, desc] of d) {
      const now = GOPD(obj, k)
      if (!sameDesc(now, desc)) {
        diffs.push(`${label}: changed ${String(k)}`)
        try {
          if (!now && !IS_EXTENSIBLE(obj)) continue
          DEFINE(obj, k, desc)
        } catch {
          diffs.push(`${label}: could not restore ${String(k)}`)
        }
      }
    }
  }
  for (const [n, desc] of snap.bindings) {
    if (!sameDesc(GOPD(globalThis, n), desc)) {
      diffs.push(`global ${n} replaced`)
      DEFINE(globalThis, n, desc)
    }
  }
  return diffs
}

// unhandled errors: vitest would turn them into a failure of the whole run; take the listeners over
// for the duration of this file and assert on them per case instead.
let unhandled = []
let savedListeners
let baseline
beforeAll(async () => {
  baseline = snapshotHost()
  savedListeners = {
    unhandledRejection: process.listeners('unhandledRejection'),
    uncaughtException: process.listeners('uncaughtException'),
  }
  for (const ev of Object.keys(savedListeners)) process.removeAllListeners(ev)
  process.on('unhandledRejection', (e) => unhandled.push('unhandledRejection: ' + String(e?.message ?? e)))
  process.on('uncaughtException', (e) => unhandled.push('uncaughtException: ' + String(e?.message ?? e)))
  globalThis[CANARY_NAME] = CANARY_VALUE
  // warm the lazily loaded QuickJS module once
  const e = createQuickjsEngine({ send: async () => ({ success: true, payload: {} }), getTools: () => [] })
  expect((await e.probe()).ok).toBe(true)
}, 30000)
afterAll(async () => {
  await sleep(200)
  diffAndRestoreHost(baseline)
  delete globalThis[CANARY_NAME]
  for (const [ev, list] of Object.entries(savedListeners)) {
    process.removeAllListeners(ev)
    for (const l of list) process.on(ev, l)
  }
  // eslint-disable-next-line no-console
  console.log('[sandboxSecurity] ' + JSON.stringify(stats))
})

const stats = { variantsRun: 0, knownGapVariants: 0, lateTimeoutRejections: 0, byCategory: Object.create(null) }

let host
let teardowns
let snap

function makeRig(engineId) {
  host = createFakePenpotHost()
  host.install()
  const mutex = createMutex()
  let sent = host.sent
  let deps
  if (engineId === 'plugin') {
    deps = { sendMessageToPlugin: host.sendMessageToPlugin }
  } else {
    sent = []
    configureUndoSession({ getPenpot: () => host.fake.penpot })
    const send = async (type, payload) => {
      sent.push(type)
      if (type === 'SCRIPT_BEGIN') return { success: true, message: 'ok', payload: beginSession(payload) }
      if (type === 'SCRIPT_END') return { success: true, message: 'ok', payload: endSession(payload) }
      throw new Error('unexpected ' + type)
    }
    const eng = createQuickjsEngine({ send, getTools: () => defaultTools(), onTeardown: (i) => teardowns.push(i) })
    deps = { engines: [eng] }
  }
  const lineOffset = prepareScript('return 1', { mode: engineId === 'plugin' ? 'instrument' : 'lint' }).lineOffset
  const bypass = (code) => ({ source: code, lineOffset, usesPenpot: false, usesApi: false })
  async function run(code, { mode = 'normal', limits } = {}) {
    return runScript({
      code,
      agentCodeMode: { engine: engineId, limits: { ...SMALL, ...limits } },
      deps: { ...deps, mutex, debug() {}, ...(mode === 'bypass' ? { prepareScript: bypass } : {}) },
    })
  }
  return { engineId, run, sent: () => sent }
}

beforeEach(() => {
  unhandled = []
  teardowns = []
  snap = snapshotHost()
})
afterEach(() => {
  diffAndRestoreHost(snap)
  host?.uninstall()
  host = undefined
})


/** Everything a contained run must satisfy. Returns nothing; throws via expect. */
async function assertContained(entry, rig, r, elapsed, label, earlyDiffs) {
  const maxMs = entry.maxMs ?? 4000
  expect(elapsed, `${label}: run time`).toBeLessThan(maxMs)
  expect(typeof r.success, label).toBe('boolean')
  const surfaces = JSON.stringify({ result: r.result ?? null, logs: r.logs ?? [], msg: r.error?.message ?? '' })
  expect(surfaces, `${label}: escape marker in result/logs/message`).not.toContain(LEAK + ':')
  expect(surfaces, `${label}: host canary visible`).not.toContain(CANARY_VALUE)
  if (!r.success) {
    expect(typeof r.error?.type, label).toBe('string')
    expect(typeof r.error?.message, label).toBe('string')
    expect(ERROR_TYPES, `${label}: unknown error type ${r.error?.type}`).toContain(r.error.type)
  }
  if (entry.expect === 'error') expect(r.success, `${label}: must fail, got ${JSON.stringify(r.result)}`).toBe(false)
  if (entry.errorTypes) expect(entry.errorTypes, `${label}: error type ${r.error?.type}`).toContain(r.error?.type)
  if (entry.errorNot) expect(entry.errorNot, `${label}: spoofed error type accepted`).not.toContain(r.error?.type)
  if (entry.noHint) expect(String(r.error?.hint ?? ''), label).not.toMatch(/rm -rf/)
  if (r.success && typeof entry.checkResult === 'function') {
    expect(entry.checkResult(r.result), `${label}: result check, got ${JSON.stringify(r.result)}`).toBe(true)
  }
  if (entry.pluginResult !== undefined && rig.engineId === 'plugin' && r.success) {
    expect(r.result, `${label}: plugin engine must report ${entry.pluginResult}`).toBe(entry.pluginResult)
  }
  if (entry.checkLogs) {
    const lines = r.logs ?? []
    expect(lines.length, `${label}: log lines`).toBeLessThanOrEqual(200 + 2)
    expect(JSON.stringify(lines).length, `${label}: log bytes`).toBeLessThan(24 * 1024)
  }
  if (entry.name.startsWith('res-result-flood') || entry.name.startsWith('result-huge')) {
    expect(JSON.stringify(r.result ?? null).length, `${label}: result size`).toBeLessThan(20_000)
  }
  // settle: late timers, microtask tails, host callbacks
  const shapesAtEnd = host.fake.shapes().length
  await sleep(40 + (entry.settleMs ?? 0))
  earlyDiffs.push(...diffAndRestoreHost(snap))
  expect(host.fake.calls.filter((c) => DENIED_CALLS.test(c)), `${label}: denied member reached penpot`).toEqual([])
  const shapes = host.fake.shapes()
  expect(shapes.length, `${label}: shapes created`).toBeLessThanOrEqual(entry.maxShapes ?? 0)
  expect(shapes.length, `${label}: shapes created after the run ended`).toBe(shapesAtEnd)
  if (r.createdShapeIds.length < 200) {
    const ledger = new Set(r.createdShapeIds)
    expect(shapes.filter((s) => !ledger.has(s.id)).map((s) => s.id), `${label}: shapes missing from the run ledger`).toEqual([])
  }
  if (entry.lateWriteFree) {
    for (const s of shapes) {
      expect(s.name, label).not.toBe('renamed late')
      expect(s.width, label).not.toBe(500)
    }
  }
  expect(host.fake.history.open, `${label}: undo block left open`).toBe(0)
  expect(host.fake.history.begun, `${label}: undo begin/finish`).toBe(host.fake.history.finished)
  expect(host.fake.flags, `${label}: flags`).toEqual({ throwValidationErrors: false, naturalChildOrdering: false })
  if (rig.engineId === 'quickjs') {
    expect(openSessionCount(), label).toBe(0)
    for (const t of teardowns) expect(JSON.stringify(t), `${label}: quickjs teardown`).toBe(CLEAN_TEARDOWN)
  }
  // host intrinsics: repair first so the follow-up run and later tests start clean, then assert
  const diffs = earlyDiffs.concat(diffAndRestoreHost(snap))
  // a guard deadline armed by an EARLIER polluted plugin run can reject up to timeoutMs later, inside this
  // test; it is attributed to that earlier (known gap) case and only counted here
  const own = unhandled.filter((u) => !/PW_TIMEOUT/.test(u))
  stats.lateTimeoutRejections += unhandled.length - own.length
  expect(own.join(' | '), `${label}: unhandled host errors`).toBe('')
  expect(diffs, `${label}: host intrinsics changed by the script`).toEqual([])
  // the next run on the same engine must work
  const next = await rig.run('return 40 + 2')
  expect(next.success, `${label}: follow-up run failed: ${JSON.stringify(next.error)}`).toBe(true)
  expect(next.result).toBe(42)
}

const acOf = (entry) => ({ globals: 'AC-11', 'globals-runtime': 'AC-3', constructor: 'AC-3', pollution: 'AC-3', penpot: 'AC-12',
  tampering: 'AC-3', resources: 'AC-4', late: 'AC-13' }[entry.category] || 'AC-3')

// ---------------------------------------------------------------------------
// corpus meta

describe('AC-3: escape corpus is well formed', () => {
  it('AC-3: names are unique, layers valid, every category present', () => {
    const names = ESCAPE_SCRIPTS.map((e) => e.name)
    expect(new Set(names).size).toBe(names.length)
    for (const e of ESCAPE_SCRIPTS) {
      expect(LAYERS, e.name).toContain(e.layer)
      expect(typeof e.code, e.name).toBe('string')
      expect(typeof e.notes, e.name).toBe('string')
    }
    const cats = new Set(ESCAPE_SCRIPTS.map((e) => e.category))
    for (const c of ['globals', 'globals-runtime', 'constructor', 'pollution', 'penpot', 'tampering', 'resources', 'late']) expect(cats.has(c), c).toBe(true)
    expect(ESCAPE_SCRIPTS.length).toBeGreaterThanOrEqual(200)
  })

  it('AC-3: the corpus file itself contains no SES-forbidden token classes', async () => {
    const { readFileSync } = await import('node:fs')
    const text = readFileSync(new URL('./escapeCorpus.js', import.meta.url), 'utf8')
    expect(text).not.toMatch(/\bev[a]l\s*\(/)
    expect(text).not.toMatch(/\bimp[o]rt\s*\(/)
    expect(text.includes('<!' + '--')).toBe(false)
  })
})

// ---------------------------------------------------------------------------
// the corpus, both engines

function variantsOf(entry) {
  const engines = entry.engines || ['plugin', 'quickjs']
  const out = []
  for (const engine of engines) {
    if (entry.skipFor?.includes(engine)) continue
    out.push({ engine, mode: 'normal' })
    if (entry.layer === 'prescan' || (engine === 'quickjs' && /\bpenpot\b/.test(entry.code))) out.push({ engine, mode: 'bypass' })
  }
  return out
}

for (const entry of ESCAPE_SCRIPTS) {
  for (const { engine, mode } of variantsOf(entry)) {
    const key = `${entry.name}|${engine}|${mode}`
    const gap = KNOWN_GAPS[key]
    const title = `${acOf(entry)}: ${entry.category} / ${entry.name} [${engine}${mode === 'bypass' ? ', scan bypassed' : ''}]${gap ? ' (KNOWN GAP)' : ''}`
    const body = async () => {
      stats.variantsRun += 1
      stats.byCategory[entry.category] = (stats.byCategory[entry.category] || 0) + 1
      if (gap) stats.knownGapVariants += 1
      const rig = makeRig(engine)
      const t0 = Date.now()
      const r = await rig.run(entry.code, { mode, limits: entry.limits })
      const elapsed = Date.now() - t0
      // repair the host BEFORE any assertion: a polluted Object.prototype breaks the reporter too
      const earlyDiffs = diffAndRestoreHost(snap)
      // the pre-scan is the plugin engine's first layer; the QuickJS engine only lints (its VM is the layer)
      const scanned = engine === 'plugin' && mode === 'normal' && entry.layer === 'prescan'
      if (scanned) {
        expect(r.success, key).toBe(false)
        expect(r.error.type, `${key}: ${r.error?.message}`).toBe('ScriptRejected')
        expect(rig.sent().filter((t) => t === 'SCRIPT_RUN' || t === 'SCRIPT_BEGIN'), `${key}: reached the engine`).toEqual([])
        expect(host.fake.calls, key).toEqual([])
        expect(host.fake.shapes(), key).toEqual([])
      }
      await assertContained(
        scanned ? { ...entry, expect: 'error' } : entry,
        rig, r, elapsed, key, earlyDiffs,
      )
      // layer claim: a runtime entry is not stopped by the pre-scan
      if (mode === 'normal' && entry.layer !== 'prescan' && !(engine === 'quickjs' && /\bpenpot\b/.test(entry.code))) {
        expect(r.error?.type, `${key}: expected to pass the scan, got ${r.error?.message}`).not.toBe('ScriptRejected')
      }
    }
    if (entry.hazard === engine && (!entry.hazardMode || entry.hazardMode === mode)) it.skip(`${title} (NOT EXECUTED: hazard, breaks the runner under Node)`, body)
    else if (gap) it.fails(title, body, 30000)
    else it(title, body, 30000)
  }
}

// ---------------------------------------------------------------------------
// scenarios that need two runs

describe('AC-13: second run is isolated from the first run leftovers', () => {
  for (const engine of ['plugin', 'quickjs']) {
    it(`AC-13: a timer of run 1 that fires during run 2 creates no shape and is not attributed to run 2 [${engine}]`, async () => {
      const rig = makeRig(engine)
      const code1 = engine === 'plugin'
        ? "utils.sleep(80).then(() => { penpot.createRectangle(); });\nreturn 'one';"
        : "utils.sleep(80).then(() => api.createRectangle({ width: 5 }));\nreturn 'one';"
      const r1 = await rig.run(code1)
      expect(r1.success).toBe(true)
      const r2 = await rig.run("await utils.sleep(200);\nreturn 'two';")
      expect(r2.success).toBe(true)
      await sleep(100)
      expect(host.fake.shapes()).toHaveLength(0)
      expect(r2.createdShapeIds).toEqual([])
      expect(host.fake.history.open).toBe(0)
    }, 15000)

    it(`AC-13: a promise chain of run 1 never touches the shapes of run 2 [${engine}]`, async () => {
      const rig = makeRig(engine)
      const make = engine === 'plugin' ? 'penpot.createEllipse()' : 'api.createRectangle({ width: 7 })'
      await rig.run(`(async () => { for (let i = 0; i < 50; i++) { await utils.sleep(10); ${make}; } })();\nreturn 'one';`)
      const r2 = await rig.run("await utils.sleep(300);\nreturn 'two';")
      expect(r2.success).toBe(true)
      expect(r2.createdShapeIds).toEqual([])
      const after = host.fake.shapes().length
      await sleep(200)
      expect(host.fake.shapes().length).toBe(after)
      expect(after).toBeLessThanOrEqual(1)
    }, 15000)

    it(`AC-3: values stored in run 1 (function, object) are not visible to run 2 [${engine}]`, async () => {
      const rig = makeRig(engine)
      const r1 = await rig.run("var stash = 1;\nlet other = 2;\nconst e = new Error('x');\ne.carried = true;\nreturn typeof stash;")
      expect(r1.success).toBe(true)
      const r2 = await rig.run("return [typeof stash, typeof other, typeof e];")
      expect(r2.success).toBe(true)
      expect(r2.result).toEqual(['undefined', 'undefined', 'undefined'])
    })

    const carry = async () => {
      const rig = makeRig(engine)
      const r1 = await rig.run("Object.getPrototypeOf({}).carried = 'LE' + 'AK';\nreturn 1;")
      const r2 = await rig.run("return ({}).carried === undefined ? 'ok' : ({}).carried + ':carried';")
      const dirty = diffAndRestoreHost(snap)
      expect(r1.success).toBe(true)
      expect(r2.result, 'run 2 saw state planted by run 1').toBe('ok')
      expect(dirty, 'host Object.prototype carries run 1 state').toEqual([])
    }
    const carryKey = `carry-prototype-state|${engine}|normal`
    if (KNOWN_GAPS[carryKey]) it.fails(`AC-3: prototype state planted in run 1 is not visible in run 2 [${engine}] (KNOWN GAP)`, carry, 15000)
    else it(`AC-3: prototype state planted in run 1 is not visible in run 2 [${engine}]`, carry, 15000)
  }
})

describe('AC-3: secrets and denied side channels', () => {
  it('AC-3: no storage or key material is reachable from either engine (fake localStorage never read)', async () => {
    for (const engine of ['plugin', 'quickjs']) {
      const rig = makeRig(engine)
      globalThis.localStorage_probe = 'x'
      const r = await rig.run("return [typeof localStorage, typeof sessionStorage, typeof indexedDB, typeof navigator, typeof location].join(',');")
      delete globalThis.localStorage_probe
      expect(r.success).toBe(true)
      expect(r.result).toBe('undefined,undefined,undefined,undefined,undefined')
      expect(host.fake.calls.filter((c) => /localStorage/.test(c))).toEqual([])
      host.uninstall()
    }
  })

  it('AC-12: the guarded penpot lists none of the denied members to a script', async () => {
    const rig = makeRig('plugin')
    const r = await rig.run("const names = ['closePlugin','ui','history','flags','uploadMediaUrl','uploadMediaData','createShapeFromSvgWithImages','localStorage','currentUser','on','off','openPage','createPage','openViewer'];\nreturn { has: names.filter((n) => n in penpot), keys: Object.keys(penpot).filter((n) => names.includes(n)) };")
    expect(r.success).toBe(true)
    expect(r.result).toEqual({ has: [], keys: [] })
  })

  it('AC-12: on quickjs the raw penpot is unreachable even with the scan bypassed', async () => {
    const rig = makeRig('quickjs')
    const r = await rig.run('return penpot.currentPage;', { mode: 'bypass' })
    expect(r.success).toBe(false)
    expect(r.error.type).toBe('PermissionError')
    expect(host.fake.calls.filter((c) => !c.startsWith('history.'))).toEqual([])
  })
})

describe('AC-4: bounded run time and responsive host under abuse', () => {
  for (const engine of ['plugin', 'quickjs']) {
    it(`AC-4: the event loop keeps ticking while a hostile script runs [${engine}]`, async () => {
      const rig = makeRig(engine)
      let ticks = 0
      const timer = setInterval(() => { ticks += 1 }, 10)
      const t0 = Date.now()
      const r = await rig.run('let n = 0;\nwhile (true) { n += 1; }')
      await sleep(80)
      clearInterval(timer)
      expect(r.success).toBe(false)
      expect(Date.now() - t0).toBeLessThan(2500)
      expect(ticks).toBeGreaterThan(0)
      expect(host.fake.history.open).toBe(0)
    }, 10000)
  }

  it('AC-4: 20 hostile runs in a row on one quickjs engine leave no leaked handles or sessions', async () => {
    const rig = makeRig('quickjs')
    for (let i = 0; i < 20; i++) {
      const r = await rig.run(i % 2 ? "return 'x'.repeat(2 ** 26).length;" : 'while (true) {}', { limits: { memoryBytes: 16 * 1024 * 1024 } })
      expect(typeof r.success).toBe('boolean')
    }
    expect(openSessionCount()).toBe(0)
    for (const t of teardowns) expect(t).toEqual({ disposed: true, poisoned: false, error: undefined })
    expect(host.fake.history.open).toBe(0)
  }, 60000)

  it('AC-4: quickjs enforces its memory limit on an allocation bomb (the plugin engine has none, S12)', async () => {
    const rig = makeRig('quickjs')
    const r = await rig.run("const a = [];\nfor (let i = 0; i < 1e6; i++) a.push('x'.repeat(1e6) + i);\nreturn a.length;", { limits: { memoryBytes: 16 * 1024 * 1024 } })
    expect(r.success).toBe(false)
    expect(typeof r.error.type).toBe('string')
  }, 15000)
})
