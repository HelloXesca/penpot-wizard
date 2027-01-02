// @vitest-environment node
// FR-4.7 hardening (WP-1.6). The prelude MUST be imported before zod.
import '../realmPrelude'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { z } from 'zod'
import vm from 'node:vm'
import { hardenRealm, getHardeningReport, HARDENED_GLOBALS, FROZEN_GLOBALS, freezeIntrinsics } from '../hardening'
import { dispatchClientQuery } from '../../dispatch'
import { ClientQueryType } from '@/types/types'
import { createFakePenpot } from '@/codeMode/testing/fakePenpotApi'
import { createScriptRunner } from '../scriptRunner'
import { prepareScript } from '@/codeMode/prepareScript'

const FN = 'Func' + 'tion'
const EV = 'ev' + 'al'

describe('hardenRealm on a fake realm global', () => {
  it('deletes every FR-4.7 global, verifies XHR/WebSocket, freezes __zod_* globals', () => {
    const target = {
      fetch() {}, [FN]: function () {}, [EV]() {}, Compartment() {}, lockdown() {}, harden() {},
      setTimeout() {}, setInterval() {}, clearTimeout() {}, XMLHttpRequest() {},
      __zod_globalConfig: { jitless: true }, penpot: { keep: true },
    }
    Object.defineProperty(target, 'WebSocket', { value() {}, writable: true, configurable: false, enumerable: true })
    const refs = { setTimeout() {} }
    expect(hardenRealm(refs, { target })).toBe(refs)
    for (const name of HARDENED_GLOBALS) expect(target[name], name).toBeUndefined()
    expect(target.XMLHttpRequest).toBeUndefined()
    expect(target.WebSocket).toBeUndefined() // not configurable: overwritten with undefined
    expect(target.clearTimeout).toBeTypeOf('function') // not in the FR-4.7 list
    expect(target.penpot).toEqual({ keep: true })
    expect(Object.isFrozen(target.__zod_globalConfig)).toBe(true)
    expect(() => { 'use strict'; target.__zod_globalConfig = {} }).toThrow()
    const report = getHardeningReport()
    expect(report.removed.sort()).toEqual([...HARDENED_GLOBALS].sort())
    expect(report).toMatchObject({ failed: [], xhrUndefined: true, webSocketUndefined: true, frozen: ['__zod_globalConfig'] })
  })

  it('reports globals it cannot remove', () => {
    const target = {}
    Object.defineProperty(target, 'fetch', { value() {}, writable: false, configurable: false })
    hardenRealm({}, { target })
    expect(getHardeningReport().failed).toEqual(['fetch'])
  })
})

describe('the plugin keeps working after the real globals are deleted', () => {
  let saved
  let savedPenpot
  let fake

  beforeEach(() => {
    savedPenpot = globalThis.penpot
    fake = createFakePenpot()
    globalThis.penpot = fake.penpot
    saved = {}
    for (const name of [...HARDENED_GLOBALS, 'XMLHttpRequest', 'WebSocket']) saved[name] = Object.getOwnPropertyDescriptor(globalThis, name)
  })
  afterEach(() => {
    for (const [name, desc] of Object.entries(saved)) {
      if (desc) Object.defineProperty(globalThis, name, desc)
      else delete globalThis[name]
    }
    globalThis.penpot = savedPenpot
  })

  it('zod is jitless (prelude) and dispatches classic message types; scripts run with private refs', async () => {
    expect(globalThis.__zod_globalConfig.jitless).toBe(true)
    const schema = z.object({ a: z.number(), b: z.object({ c: z.string() }) })
    const refs = {
      setTimeout: globalThis.setTimeout.bind(globalThis),
      clearTimeout: globalThis.clearTimeout.bind(globalThis),
      now: Date.now.bind(Date),
      [FN]: globalThis[FN],
    }
    const runner = createScriptRunner({ refs })
    const prepared = prepareScript('await null; const r = penpot.createRectangle(); return r.id')

    hardenRealm(refs, { target: globalThis, freezeZod: false, freezeIntrinsics: false })
    let results
    try {
      // no expect() inside this window: the assertion library itself uses the deleted globals
      results = {
        gone: [typeof globalThis[FN], typeof globalThis[EV], typeof globalThis.setTimeout, typeof globalThis.fetch],
        parse: schema.safeParse({ a: 1, b: { c: 'x' } }).success,
        badParse: schema.safeParse({ a: 'x' }).success,
        draw: await dispatchClientQuery(ClientQueryType.DRAW_SHAPE, { shapeType: 'rectangle', params: { name: 'Classic' } }),
        page: await dispatchClientQuery(ClientQueryType.GET_CURRENT_PAGE, undefined),
        selection: await dispatchClientQuery(ClientQueryType.GET_SELECTED_SHAPES, undefined),
        unknown: await dispatchClientQuery('NOPE', {}),
        run: await runner.handleScriptRun({ runId: 'h', source: prepared.source, lineOffset: prepared.lineOffset, limits: { layoutWaitMs: 100, saveWaitMs: 100 } }),
      }
    } finally {
      for (const [name, desc] of Object.entries(saved)) if (desc) Object.defineProperty(globalThis, name, desc)
    }
    expect(results.gone).toEqual(['undefined', 'undefined', 'undefined', 'undefined'])
    expect(results.parse).toBe(true)
    expect(results.badParse).toBe(false)
    expect(results.draw.success).toBe(true)
    expect(results.page.success).toBe(true)
    expect(results.page.payload.shapes.map((s) => s.name)).toContain('Classic')
    expect(results.selection.success).toBe(true)
    expect(results.unknown.success).toBe(false)
    expect(results.run.payload.ok).toBe(true)
    expect(fake.shapes()).toHaveLength(2)
  })
})

// Intrinsic freeze (security suite INTRINSICS). The freeze must not run on the vitest realm
// itself, so it is applied to a fresh node:vm realm; the built bundle is covered end to end
// in pluginBundle.test.js.
describe('freezeIntrinsics on a fresh node:vm realm', () => {
  function realm() {
    const ctx = vm.createContext({})
    const g = vm.runInContext('globalThis', ctx)
    return { ctx, g, run: (code) => vm.runInContext(code, ctx) }
  }

  it('freezes the listed constructors, prototypes and namespaces and locks their global bindings', () => {
    const { g, run } = realm()
    const report = freezeIntrinsics(g)
    expect(report.failed).toEqual([])
    expect(report.frozen).toBeGreaterThan(60)
    expect(report.overrides).toBeGreaterThan(20)
    for (const name of ['Object', 'Array', 'Promise', 'JSON', 'Math', 'Reflect', 'Date', 'Error', 'TypeError', 'Map', 'Set', 'WeakMap', 'Symbol', 'RegExp', 'Intl']) {
      expect(report.bindings, name).toContain(name)
      const d = Object.getOwnPropertyDescriptor(g, name)
      expect(d.writable, name).toBe(false)
      expect(d.configurable, name).toBe(true) // SRS-45 FR-1.1: Penpot deletes it at the close
    }
    const frozen = run(`[
      Object.prototype, Array.prototype, Function.prototype, Object.getPrototypeOf(Object), String.prototype, Number.prototype,
      Boolean.prototype, Symbol.prototype, BigInt.prototype, Promise, Promise.prototype, Map.prototype, Set.prototype,
      WeakMap.prototype, WeakSet.prototype, Error, Error.prototype, TypeError.prototype, RangeError.prototype, Date, Date.prototype,
      RegExp.prototype, ArrayBuffer.prototype, Object.getPrototypeOf(Uint8Array), Object.getPrototypeOf(Uint8Array).prototype,
      Uint8Array.prototype, Float64Array, JSON, Math, Reflect, Intl, Intl.DateTimeFormat.prototype,
      Object.getPrototypeOf([][Symbol.iterator]()), Object.getPrototypeOf(Object.getPrototypeOf([][Symbol.iterator]())),
      Object.getPrototypeOf(new Map().entries()), Array.prototype.map, JSON.stringify, Date.now,
    ].map((o) => Object.isFrozen(o))`)
    expect(frozen.every(Boolean)).toBe(true)
    // FROZEN_GLOBALS lists names only; the deleted Function global is never re-created
    expect(FROZEN_GLOBALS).not.toContain('Func' + 'tion')
  })

  it('tampering with the frozen intrinsics fails; override assignment on instances still works', () => {
    const { g, run } = realm()
    freezeIntrinsics(g)
    const attempts = run(`'use strict'; const out = {};
      const t = (k, f) => { try { f(); out[k] = 'changed'; } catch (e) { out[k] = e.name; } };
      t('prepareStackTrace', () => { Error.prepareStackTrace = () => 'x'; });
      t('captureStackTrace', () => { Error.captureStackTrace = () => {}; });
      t('defineOnObjectProto', () => Object.defineProperty(Object.prototype, 'polluted', { value: 1 }));
      t('objectProtoWrite', () => { Object.prototype.toJSON = () => 'forged'; });
      t('arrayProtoWrite', () => { Array.prototype.map = () => []; });
      t('arrayProtoAdd', () => { Array.prototype.polluted = 1; });
      t('promiseThen', () => { Promise.prototype.then = function () {}; });
      t('promiseGlobal', () => { Promise = null; });
      t('jsonGlobal', () => { JSON = {}; });
      t('jsonStringify', () => { JSON.stringify = () => 'forged'; });
      t('dateNow', () => { Date.now = () => 0; });
      t('mathRandom', () => { Math.random = () => 4; });
      t('errorName', () => { Error.prototype.name = 'EngineUnavailable'; });
      t('functionCall', () => { Object.getPrototypeOf(Object).call = () => 'forged'; });
      t('fnProp', () => { Array.prototype.map.extra = 1; });
      t('typedArrayFrom', () => { Object.getPrototypeOf(Uint8Array).from = () => 'forged'; });
      out;`)
    for (const [k, v] of Object.entries(attempts)) expect(v, k).toBe('TypeError')
    expect(run("typeof Error.prepareStackTrace + ':' + (({}).polluted === undefined) + ':' + JSON.stringify({ a: 1 }) + ':' + typeof Promise")).toBe('undefined:true:{"a":1}:function')
    // SRS-45 FR-1.1: a locked name can be deleted (by who holds the global object, as Penpot does at the close)
    expect(run("'use strict'; delete globalThis.Promise; typeof Promise")).toBe('undefined')

    // the override mistake is tamed: instances can still shadow inherited members
    const own = run(`'use strict';
      const o = {}; o.toString = () => 'mine'; o.constructor = 'c'; o.hasOwnProperty = 1;
      const e = new Error('m'); e.name = 'Custom'; e.message = 'changed';
      const te = new TypeError('t'); te.name = 'X';
      const f = function () {}; f.toString = () => 'fn';
      class A {} A.prototype.toString = () => 'A!';
      function B() {} B.prototype = Object.create(A.prototype); B.prototype.constructor = B;
      const arr = [1]; arr.map = () => 'own';
      [String(o), o.constructor, o.hasOwnProperty, e.name, e.message, String(e), te.name, String(f), String(new A()), new B().constructor === B, arr.map(), [1, 2].map((x) => x * 2).join(), Object.prototype.toString.call([])]`)
    expect(own).toEqual(['mine', 'c', 1, 'Custom', 'changed', 'Custom: changed', 'X', 'fn', 'A!', true, 'own', '2,4', '[object Array]'])
    // stack traces still carry the source position (the run-script error mapping relies on it)
    const stack = run("new Function('\\n\\ntry { null.x; } catch (e) { return e.stack; }\\n//# sourceURL=pwscript')()")
    expect(stack).toMatch(/pwscript:\d+:\d+/)
  })

  it('is idempotent and never throws on an already frozen realm', () => {
    const { g } = realm()
    freezeIntrinsics(g)
    const again = freezeIntrinsics(g)
    expect(again.failed).toEqual([])
  })

  it('hardenRealm runs it by default and reports it; freezeIntrinsics: false skips it', () => {
    const a = realm()
    hardenRealm({}, { target: a.g })
    expect(getHardeningReport().intrinsics.failed).toEqual([])
    expect(a.run('Object.isFrozen(Object.prototype)')).toBe(true)
    const b = realm()
    hardenRealm({}, { target: b.g, freezeIntrinsics: false })
    expect(getHardeningReport().intrinsics).toBe(null)
    expect(b.run('Object.isFrozen(Object.prototype)')).toBe(false)
  })
})
