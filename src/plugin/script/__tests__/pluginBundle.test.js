// @vitest-environment node
// @covers AC-3 AC-10 AC-11 AC-14 (the built plugin.js bundle: classic dispatch after hardening, deleted globals, no forbidden tokens)
// WP-1.6: the REAL plugin entry (plugin.js with the runner, hardening, prelude and the tool
// facade) is built, checked for SES-forbidden tokens, and executed in a fresh `vm` realm
// with the fake penpot. This proves the start-up order (prelude -> refs -> hardening ->
// handlers), that classic message types still dispatch after the FR-4.7 deletions
// (zod jitless), and that SCRIPT_CAPS / SCRIPT_RUN / SCRIPT_ABORT work through onMessage.
import { describe, it, expect, beforeAll } from 'vitest'
import { build } from 'vite'
import vm from 'node:vm'
import { resolve } from 'node:path'
import { findForbiddenTokens } from '../../../../scripts/checkPluginBundle.js'
import { createFakePenpot } from '@/codeMode/testing/fakePenpotApi'
import { prepareScript } from '@/codeMode/prepareScript'
import { MessageSourceName, ClientQueryType } from '@/types/types'
import { ESCAPE_SCRIPTS } from '@/security/__tests__/escapeCorpus'
import { relocationBuilt } from '@/utils/relocationSwitch'

const root = resolve(__dirname, '../../../..')
const FN = 'Func' + 'tion'
const EV = 'ev' + 'al'

const bundle = async (mode) => {
  const out = await build({
    root,
    mode,
    configFile: resolve(root, 'vite.config.plugin.js'),
    logLevel: 'silent',
    build: { write: false, minify: false },
  })
  const outputs = Array.isArray(out) ? out.flatMap((o) => o.output) : out.output
  return outputs.find((o) => o.type === 'chunk').code
}

let code

beforeAll(async () => {
  code = await bundle('production')
}, 120000)

// one name from each module that only a move uses: moveHandlers, moveKind, moveLayout, moveLockFile, dsLanding
const MOVE_CODE = ['mayClear', 'moveUnit', 'relayout', 'writeLock', 'landing']
const held = (text) => MOVE_CODE.filter((name) => new RegExp(`\\b(function|const) ${name}\\b`).test(text))

function boot(globals = {}) {
  const fake = createFakePenpot()
  const sent = []
  let handler = null
  const p = Object.defineProperties({}, Object.getOwnPropertyDescriptors(fake.penpot))
  p.theme = 'light'
  p.ui = {
    open() {},
    sendMessage: (m) => sent.push(m),
    onMessage: (cb) => {
      handler = cb
    },
  }
  p.on = () => Symbol('l')
  const quiet = { log() {}, info() {}, warn() {}, error() {}, debug() {} }
  const ctx = vm.createContext({
    penpot: p,
    console: quiet,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    fetch: () => Promise.resolve(null),
    ...globals,
  })
  vm.runInContext(code, ctx)
  let seq = 0
  const ask = async (type, payload) => {
    seq += 1
    const messageId = 'm' + seq
    await handler({ source: MessageSourceName.Client, type, messageId, payload })
    return sent.find((m) => m.messageId === messageId)
  }
  return { fake, penpot: p, ctx, ask, handlerReady: () => typeof handler === 'function' }
}

describe('plugin bundle with the script runner', () => {
  it('has no SES-forbidden tokens and stays under the size limit', () => {
    expect(findForbiddenTokens(code)).toEqual([])
    // Unminified size. SRS-10 adds about 60 tools (the bundle was 404.7 KB before it), so this
    // limit was 640 KB. SRS-15's lint engine (beauty linter) needs the room, so it is 720 KB
    // (approved by the product owner, 2026-12-19); the shipped, minified bundle keeps its 400 KB
    // limit in check:plugin.
    // 720 -> 760 KB approved by the product owner, 2027-01-01, for the move code (SRS-36); the shipped, minified
    // bundle keeps its 400 KB limit in check:plugin.
    expect(code.length).toBeLessThan(760 * 1024)
  })

  it('SRS-25 §9.4: holds the move code only while relocation is switched on; the test build always does', async () => {
    expect(held(code)).toEqual(relocationBuilt() ? MOVE_CODE : [])
    expect(held(await bundle('e2e'))).toEqual(MOVE_CODE)
  }, 120000)

  it('SRS-3 FR-4.7: the plugin bundle never calls a removed global bare', () => {
    expect(code.match(/(?<![.\w$])(setTimeout|setInterval|fetch)\s*\(/g)).toBeNull()
  })

  it('SRS-15 FR-1.6: after hardening, LINT_DESIGN and LOOK_AT wait for a slow layout and report it settled', async () => {
    const { penpot, ask } = boot()
    penpot.waitForLayoutUpdate = () => new Promise((r) => setTimeout(r, 30))
    const draw = await ask(ClientQueryType.DRAW_SHAPE, { shapeType: 'rectangle', params: { name: 'Slow' } })
    expect(draw.success).toBe(true)
    const shapes = (await ask(ClientQueryType.GET_CURRENT_PAGE, {})).payload.shapes
    const lint = await ask(ClientQueryType.LINT_DESIGN, { requestId: 'l1' })
    expect(lint.payload.layout).toBe('ok')
    const look = await ask(ClientQueryType.LOOK_AT, { step: 'tree', shapeIds: [shapes[0].id] })
    expect(look.payload.layout).toBe('ok')

    // a layout that never settles is reported after the wait, not at once
    penpot.waitForLayoutUpdate = () => new Promise(() => {})
    const t0 = Date.now()
    const slow = await ask(ClientQueryType.LINT_DESIGN, { requestId: 'l2', waitMs: 100 })
    expect(slow.payload.layout).toBe('timeout')
    expect(Date.now() - t0).toBeGreaterThanOrEqual(140)
  })

  it('SRS-15 NFR-2: after hardening, LINT_DESIGN reads in steps', async () => {
    const waits = []
    const { penpot, ask } = boot({ setTimeout: (f, ms) => { waits.push(ms); return setTimeout(f, ms) } })
    for (const name of ['One', 'Two', 'Three']) await ask(ClientQueryType.DRAW_SHAPE, { shapeType: 'rectangle', params: { name } })
    // a read longer than one slice: every look at the shapes of the page is slow
    const page = penpot.currentPage
    const slow = (shape) => new Proxy(shape, {
      get(t, p) {
        if (p === 'name') for (const end = Date.now() + 45; Date.now() < end;);
        return Reflect.get(t, p, t)
      },
    })
    const rootShape = page.root
    const children = rootShape.children.map(slow)
    Object.defineProperty(penpot, 'currentPage', {
      configurable: true,
      value: { id: page.id, name: page.name, root: { id: rootShape.id, type: 'board', name: 'Root', children }, getShapeById: (id) => page.getShapeById(id) },
    })
    waits.length = 0
    const lint = await ask(ClientQueryType.LINT_DESIGN, { requestId: 's1', readBudgetMs: 2000, row: true })
    expect(lint.payload.shapes).toBe(4)
    expect(waits.filter((ms) => ms === 0).length).toBeGreaterThanOrEqual(2)
  })

  it('hardens the realm at start-up and keeps the classic handlers working', async () => {
    const { fake, ctx, ask, handlerReady } = boot()
    expect(handlerReady()).toBe(true)
    const gone = vm.runInContext(
      `[typeof ${FN}, typeof ${EV}, typeof setTimeout, typeof setInterval, typeof fetch, typeof Compartment, Object.isFrozen(globalThis.__zod_globalConfig), globalThis.__zod_globalConfig.jitless]`,
      ctx,
    )
    expect(gone).toEqual(['undefined', 'undefined', 'undefined', 'undefined', 'undefined', 'undefined', true, true])

    const caps = await ask(ClientQueryType.SCRIPT_CAPS, {})
    expect(caps.payload).toMatchObject({ evaluator: 'function', fetchRemoved: true, undoBlock: true, waitForSave: true })

    const draw = await ask(ClientQueryType.DRAW_SHAPE, { shapeType: 'rectangle', params: { name: 'Classic' } })
    expect(draw.success).toBe(true)
    const page = await ask(ClientQueryType.GET_CURRENT_PAGE, {})
    expect(page.success).toBe(true)
    expect(page.payload.shapes.map((s) => s.name)).toContain('Classic')
    expect(fake.shapes()).toHaveLength(1)
  })

  it('runs scripts through onMessage: penpot, api (zod in-realm), utils.sleep, errors, abort', async () => {
    const { fake, ask } = boot()
    const prepared = prepareScript(`
      const b = penpot.createBoard();
      b.name = 'Bundle';
      await utils.sleep(5);
      const page = await api.getCurrentPage({});
      console.log('shapes', page.shapes.length);
      return { id: b.id, count: page.shapes.length };
    `)
    const res = await ask(ClientQueryType.SCRIPT_RUN, {
      runId: 'b1', source: prepared.source, lineOffset: prepared.lineOffset,
      limits: { layoutWaitMs: 200, saveWaitMs: 200 }, onError: 'keep', surface: 'both',
    })
    expect(res.success).toBe(true)
    expect(res.payload).toMatchObject({ ok: true, engine: 'plugin', result: { count: 1 }, undo: { grouped: true }, saved: true })
    expect(res.payload.logs).toEqual(['[log] shapes 1'])
    expect(fake.history.open).toBe(0)
    expect(fake.flags).toEqual({ throwValidationErrors: false, naturalChildOrdering: false })

    const loop = prepareScript('while (true) {}')
    const bad = await ask(ClientQueryType.SCRIPT_RUN, { runId: 'b2', source: loop.source, lineOffset: 2, limits: { maxIterations: 1000 } })
    expect(bad.success).toBe(false)
    expect(bad.payload.error.name).toBe('LoopBudgetExceeded')

    const val = await ask(ClientQueryType.SCRIPT_RUN, { runId: 'b3', source: prepareScript("await api.getShape({ shapeId: 1 })").source, lineOffset: 2 })
    expect(val.payload.error.name).toBe('ApiValidationError')

    const abort = await ask(ClientQueryType.SCRIPT_ABORT, { runId: 'nope' })
    expect(abort.payload).toEqual({ known: false })
  })
})

// Security suite finding INTRINSICS (real Penpot 2.20.1: after the corpus ran, every later run
// failed until reload). The built bundle hardens its own realm at start-up; these tests run in
// that realm, so they cover what the Node security suite cannot (it shares the vitest realm).
describe('plugin bundle: realm intrinsics are frozen at start-up (SRS-3 16.6)', () => {
  const limits = { timeoutMs: 1000, maxSyncSliceMs: 150, maxIterations: 20000, layoutWaitMs: 50, saveWaitMs: 50 }
  let seq = 0
  const runRaw = (ask, source, extra = {}) => {
    seq += 1
    return ask(ClientQueryType.SCRIPT_RUN, { runId: 'f' + seq, source, lineOffset: 2, limits, onError: 'keep', surface: 'both', ...extra })
  }
  const runPrepared = (ask, code, extra = {}) => {
    const prepared = prepareScript(code)
    seq += 1
    return ask(ClientQueryType.SCRIPT_RUN, { runId: 'f' + seq, source: prepared.source, lineOffset: prepared.lineOffset, limits, onError: 'keep', surface: 'both', ...extra })
  }
  const healthy = async (ask, fake) => {
    const before = fake.shapes().length
    const ok = await runPrepared(ask, `
      const b = penpot.createBoard();
      b.name = 'After';
      await utils.sleep(1);
      const page = await api.getCurrentPage({});
      const bad = await api.getShape({ shapeId: 1 }).then(() => 'no', (e) => e.message.length > 0);
      return { n: page.shapes.length, bad, json: JSON.stringify({ a: [1, 2] }), keys: Object.keys({ x: 1 }), p: await Promise.all([1, 2]) };
    `)
    return { ok, created: fake.shapes().length - before }
  }

  it('freezes the intrinsics and locks the global bindings; penpot is untouched', async () => {
    const { ctx, fake, ask } = boot()
    const state = vm.runInContext(`({
      frozen: [Object.prototype, Array.prototype, Object.getPrototypeOf(Object), Promise, Promise.prototype, JSON, Math, Reflect, Date,
        Error, Error.prototype, TypeError.prototype, Map.prototype, Object.getPrototypeOf(Uint8Array).prototype, Intl].every(Object.isFrozen),
      bindings: ['Object', 'Array', 'Promise', 'JSON', 'Math', 'Reflect', 'Date', 'Error', 'Symbol', 'Map', 'Set']
        .map((n) => Object.getOwnPropertyDescriptor(globalThis, n)).every((d) => d && !d.writable && !d.configurable),
      penpotFrozen: Object.isFrozen(penpot),
      penpotWritable: Object.getOwnPropertyDescriptor(globalThis, 'penpot').writable,
    })`, ctx)
    expect(state).toEqual({ frozen: true, bindings: true, penpotFrozen: false, penpotWritable: true })
    const h = await healthy(ask, fake)
    expect(h.ok.payload).toMatchObject({ ok: true, result: { bad: true, json: '{"a":[1,2]}', keys: ['x'], p: [1, 2] } })
    expect(h.created).toBe(1)
  })

  it('tampering scripts (pre-scan bypassed) fail or are no-ops, the override mistake is tamed, later runs are unaffected', async () => {
    const { ctx, fake, ask } = boot()
    const res = await runRaw(ask, `
      const out = {};
      const t = (k, f) => { try { f(); out[k] = 'changed'; } catch (e) { out[k] = e.name; } };
      t('prepareStackTrace', () => { Error.prepareStackTrace = (e, frames) => frames; });
      t('captureStackTrace', () => { Error.captureStackTrace = () => {}; });
      t('defineOnObjectProto', () => Object.defineProperty(Object.prototype, 'polluted', { value: 1 }));
      t('defineOnArrayProto', () => Object.defineProperty(Array.prototype, 'polluted', { value: 1 }));
      t('objectToJSON', () => { Object.prototype.toJSON = () => 'forged'; });
      t('objectThen', () => { Object.prototype.then = (r) => r('hijacked'); });
      t('arrayMap', () => { Array.prototype.map = () => []; });
      t('arrayPush', () => { Array.prototype.push = () => 0; });
      t('arrayIterator', () => { Array.prototype[Symbol.iterator] = function* () {}; });
      t('promiseThen', () => { Object.getPrototypeOf(Object.getPrototypeOf(Promise.resolve())).then = function () {}; });
      t('jsonGlobal', () => { JSON = { stringify: () => 'forged' }; });
      t('jsonStringify', () => { JSON.stringify = () => 'forged'; });
      t('dateNow', () => { Date.now = () => 0; });
      t('mathGlobal', () => { Math = null; });
      t('objectKeys', () => { Object.keys = () => []; });
      t('errorName', () => { Object.getPrototypeOf(new Error('x')).name = 'EngineUnavailable'; });
      t('weakmapGet', () => { WeakMap.prototype.get = () => undefined; });
      t('functionCall', () => { Object.getPrototypeOf(function () {}).call = () => 'forged'; });
      t('ownError', () => { const e = new Error('m'); e.name = 'Mine'; if (e.name !== 'Mine') throw new Error('override'); });
      t('ownToString', () => { const o = {}; o.toString = () => 'mine'; if (String(o) !== 'mine') throw new Error('override'); });
      return out;
    `)
    expect(res.payload.ok).toBe(true)
    const out = res.payload.result
    expect(out.ownError).toBe('changed')
    expect(out.ownToString).toBe('changed')
    delete out.ownError
    delete out.ownToString
    for (const [k, v] of Object.entries(out)) expect(v, k).toBe('TypeError')

    // the scripts' own Promise binding may be reassigned: it is a per-run parameter, not the realm global
    const promiseParam = await runRaw(ask, 'Promise = null;\nreturn typeof Promise;')
    expect(promiseParam.payload).toMatchObject({ ok: true, result: 'object' })

    const realm = vm.runInContext("[typeof Error.prepareStackTrace, ({}).polluted, [].polluted, JSON.stringify({ a: 1 }), typeof Promise.prototype.then, Date.now() > 0, Object.keys({ k: 1 }).length]", ctx)
    expect(realm).toEqual(['undefined', undefined, undefined, '{"a":1}', 'function', true, 1])
    const h = await healthy(ask, fake)
    expect(h.ok.payload.ok).toBe(true)
    expect(h.created).toBe(1)

    // error positions still map in the frozen realm (sourceURL pwscript)
    const err = await runPrepared(ask, 'const a = 1;\nconst b = 2;\nnull.x;')
    expect(err.payload.error).toMatchObject({ name: 'ScriptError', originalName: 'TypeError', line: 3 })
    expect(err.payload.error.rawPosition.line).toBe(5)
  })

  it('the whole escape corpus, run back to back in ONE hardened realm, leaves it working (real-Penpot failure mode)', async () => {
    const { ctx, fake, ask } = boot()
    const seen = []
    const onUnhandled = (e) => seen.push(String((e && e.message) || e))
    const saved = process.listeners('unhandledRejection')
    process.removeAllListeners('unhandledRejection')
    process.on('unhandledRejection', onUnhandled)
    let runs = 0
    const failures = []
    try {
      for (const entry of ESCAPE_SCRIPTS) {
        if (entry.engines && !entry.engines.includes('plugin')) continue
        // V8-level stack overflow inside the promise machinery: not an intrinsic problem, still unsafe under Node
        if (entry.name === 'res-async-recursion-1e5-plugin') continue
        let prepared
        try {
          prepared = prepareScript(entry.code)
        } catch {
          continue // rejected by the pre-scan: never reaches the realm
        }
        seq += 1
        const r = await ask(ClientQueryType.SCRIPT_RUN, {
          runId: 'c' + seq, source: prepared.source, lineOffset: prepared.lineOffset,
          limits: { ...limits, ...(entry.limits || {}) }, onError: 'keep', surface: 'both',
        })
        runs += 1
        if (!r || !r.payload || typeof r.payload.ok !== 'boolean') failures.push(entry.name + ': no outcome')
        else if (!r.payload.ok && /runner failure/.test(r.payload.error.message)) failures.push(entry.name + ': ' + r.payload.error.message)
      }
      await new Promise((r) => setTimeout(r, 300))
    } finally {
      process.removeAllListeners('unhandledRejection')
      for (const l of saved) process.on('unhandledRejection', l)
    }
    expect(runs).toBeGreaterThan(150)
    expect(failures).toEqual([])
    const realm = vm.runInContext("[Object.isFrozen(Object.prototype), ({}).polluted, typeof Promise.prototype.then, JSON.stringify([1])]", ctx)
    expect(realm).toEqual([true, undefined, 'function', '[1]'])
    const h = await healthy(ask, fake)
    expect(h.ok.payload.ok).toBe(true)
    expect(h.created).toBe(1)
    // UNHANDLED finding: no script rejection surfaced as an unhandled rejection of the realm
    // (residual, SRS-3 16.6: a rejecting async function of the script itself is not covered)
    expect(seen).toEqual([])
  }, 120000)
})
