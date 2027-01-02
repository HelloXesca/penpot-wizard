// @vitest-environment node
// WP-1.6 plugin script runner (SRS-3 FR-1.3, FR-1.4, FR-4.5, FR-4.12, FR-5.1..5.3,
// AC-5, AC-6, AC-8, AC-13 at logic level). Uses the in-memory fake penpot installed
// as the global `penpot`, scripts prepared by the real prepareScript, and the real
// `new Function` evaluator.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { z } from 'zod'
import { prepareScript, mapRuntimePosition } from '@/codeMode/prepareScript'
import { createFakePenpot } from '@/codeMode/testing/fakePenpotApi'
import { ADVERSARIAL_SCRIPTS } from '@/codeMode/__tests__/adversarialScripts'
import { createScriptRunner, handleScriptRun, handleScriptAbort, configureScriptRunner, normalizeLimits, RUNNER_DEFAULT_LIMITS, INFLIGHT_GRACE_MS, AFTER_LAYOUT_WAIT_MS } from '../scriptRunner'
import { SCRIPT_RUN_GRACE_MS } from '@/codeMode/config'
import { runScript } from '@/codeMode/runScript'
import { normalizeScriptOutput } from '@/components/Chat/ChatMessages/ToolCallDetails/scriptCallHelpers'
import { runGated } from '../../api10/gate'
import { beginTurn, noteRollback, resetTurnState } from '../../api10/turnState'

let fake
let savedPenpot

beforeEach(() => {
  savedPenpot = globalThis.penpot
  fake = createFakePenpot()
  globalThis.penpot = fake.penpot
})
afterEach(() => {
  globalThis.penpot = savedPenpot
})

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// A facade tool that creates a rectangle on the fake through the REAL penpot (like the handlers do).
const stubTools = () => [
  {
    id: 'create-rectangle',
    createsShapes: ['shape'],
    inputSchema: z.object({ width: z.number().positive() }),
    function: async ({ width }) => {
      const r = globalThis.penpot.createRectangle()
      r.resize(width, width)
      return { success: true, message: 'ok', payload: { shape: { id: r.id, name: r.name } } }
    },
  },
  {
    id: 'get-flags',
    inputSchema: z.object({}),
    function: async () => ({ success: true, message: 'ok', payload: { ...globalThis.penpot.flags } }),
  },
  {
    id: 'fail-tool',
    inputSchema: z.object({}),
    function: async () => ({ success: false, message: 'tool said no', payload: {} }),
  },
]

function runner(extra = {}) {
  return createScriptRunner({ tools: stubTools(), ...extra })
}

function payloadFor(code, extra = {}) {
  const prepared = prepareScript(code)
  return {
    runId: extra.runId || 'run-' + Math.random().toString(36).slice(2),
    source: prepared.source,
    lineOffset: prepared.lineOffset,
    limits: { timeoutMs: 2000, maxSyncSliceMs: 200, layoutWaitMs: 200, saveWaitMs: 200, ...(extra.limits || {}) },
    onError: extra.onError || 'keep',
    surface: extra.surface || 'both',
    ...(extra.toolIds ? { toolIds: extra.toolIds } : {}),
    ...(extra.apiFnNames ? { apiFnNames: extra.apiFnNames } : {}),
    _prepared: prepared,
  }
}

const finishCount = () => fake.calls.filter((c) => c === 'history.undoBlockFinish').length
const beginCount = () => fake.calls.filter((c) => c === 'history.undoBlockBegin').length

function expectCleanEnd() {
  expect(fake.history.open).toBe(0)
  expect(beginCount()).toBe(1)
  expect(finishCount()).toBe(1)
  expect(fake.flags).toEqual({ throwValidationErrors: false, naturalChildOrdering: false })
  expect(globalThis.penpot).toBe(fake.penpot)
}

describe('handleScriptRun: success path', () => {
  it('runs a script, returns a JSON result, logs and the created IDs', async () => {
    const r = runner()
    const res = await r.handleScriptRun(payloadFor(`
      const b = penpot.createBoard();
      b.name = 'Card';
      const ids = [];
      for (const i of utils.range(3)) {
        const rect = penpot.createRectangle();
        b.appendChild(rect);
        ids.push(rect.id);
      }
      const viaApi = await api.createRectangle({ width: 10 });
      console.log('made', ids.length, { b: b.name });
      return { board: b.id, ids, viaApi: viaApi.shape.id };
    `))
    expect(res.success).toBe(true)
    const o = res.payload
    expect(o.ok).toBe(true)
    expect(o.engine).toBe('plugin')
    expect(o.createdShapeIds).toHaveLength(5)
    expect(o.result.ids).toHaveLength(3)
    expect(o.createdShapeIds).toContain(o.result.viaApi)
    expect(o.logs).toEqual(['[log] made 3 {"b":"Card"}'])
    expect(o.ops).toBe(5)
    expect(o.opsSucceeded).toBe(5)
    expect(o.undo).toEqual({ grouped: true, rolledBack: false })
    expect(o.saved).toBe(true)
    expect(o.iterations).toBeGreaterThan(0)
    expect(o.untrackedShapeIds).toEqual([])
    expectCleanEnd()
    expect(fake.calls).toContain('waitForLayoutUpdate')
    expect(fake.calls.indexOf('waitForLayoutUpdate')).toBeLessThan(fake.calls.indexOf('history.undoBlockBegin'))
    expect(fake.calls.lastIndexOf('waitForSave')).toBeGreaterThan(fake.calls.indexOf('history.undoBlockFinish'))
  })

  it('sets the flags during the run on the real penpot and the facade forces naturalChildOrdering false', async () => {
    let during
    const r = createScriptRunner({
      tools: stubTools(),
      evaluator: {
        kind: 'function',
        evaluate: async (_src, env) => {
          during = { ...fake.flags }
          return env.api.getFlags()
        },
      },
    })
    const res = await r.handleScriptRun(payloadFor('return 1'))
    expect(during).toEqual({ throwValidationErrors: true, naturalChildOrdering: true })
    expect(res.payload.result).toEqual({ throwValidationErrors: true, naturalChildOrdering: false })
    expectCleanEnd()
  })

  it('returns live shapes as { id, type, name } with a warning', async () => {
    const res = await runner().handleScriptRun(payloadFor("const r = penpot.createRectangle(); r.name = 'A'; return [r, { nested: r }]"))
    const o = res.payload
    expect(o.ok).toBe(true)
    expect(o.result[0]).toEqual({ id: o.createdShapeIds[0], type: 'rect', name: 'A' })
    expect(o.result[1].nested.id).toBe(o.createdShapeIds[0])
    expect(o.logs.some((l) => l.includes('live penpot object'))).toBe(true)
  })

  it('caps the result size', async () => {
    const res = await runner().handleScriptRun(payloadFor("return 'x'.repeat(5000)", { limits: { maxResultBytes: 1000 } }))
    expect(res.payload.ok).toBe(true)
    expect(res.payload.result).toMatchObject({ truncated: true, bytes: 5002 })
    expect(res.payload.result.preview.length).toBeLessThanOrEqual(1000)
  })

  it('caps logs by lines and bytes', async () => {
    const lines = await runner().handleScriptRun(payloadFor('for (let i = 0; i < 50; i++) console.log(i)', { limits: { maxLogLines: 10 } }))
    expect(lines.payload.logs).toHaveLength(11)
    expect(lines.payload.logs[9]).toBe('[log] 9')
    expect(lines.payload.logs[10]).toMatch(/log truncated: 40 more/)

    const bytes = await runner().handleScriptRun(payloadFor("for (let i = 0; i < 50; i++) console.warn('y'.repeat(100))", { limits: { maxLogBytes: 500 } }))
    const total = bytes.payload.logs.slice(0, -1).join('').length
    expect(total).toBeLessThanOrEqual(500)
    expect(bytes.payload.logs.at(-1)).toMatch(/log truncated/)
  })

  it('surface api hides penpot, surface penpot hides api, global penpot untouched', async () => {
    const a = await runner().handleScriptRun(payloadFor('return [typeof penpot, typeof api, typeof utils, typeof console]', { surface: 'api' }))
    expect(a.payload.result).toEqual(['undefined', 'object', 'object', 'object'])
    const b = await runner().handleScriptRun(payloadFor('return [typeof penpot, typeof api]', { surface: 'penpot' }))
    expect(b.payload.result).toEqual(['object', 'undefined'])
    expect(globalThis.penpot).toBe(fake.penpot)
  })

  it('filters the facade by toolIds and apiFnNames', async () => {
    const byId = await runner().handleScriptRun(payloadFor('return Object.keys(api)', { toolIds: ['get-flags'] }))
    expect(byId.payload.result).toEqual(['getFlags'])
    const byName = await runner().handleScriptRun(payloadFor('return Object.keys(api)', { apiFnNames: ['createRectangle', 'failTool'] }))
    expect(byName.payload.result).toEqual(['createRectangle', 'failTool'])
  })

  it('shadows realm globals inside the script', async () => {
    const res = await runner().handleScriptRun(payloadFor('const s = (n) => typeof n; return [s(Math), s(JSON), s(Date.now())]'))
    expect(res.payload.result).toEqual(['object', 'object', 'number'])
    const ev = await createScriptRunner().handleScriptRun({ runId: 'x', source: 'return [typeof fetch, typeof setTimeout, typeof globalThis, typeof Function, typeof queueMicrotask]', lineOffset: 2 })
    expect(ev.payload.result).toEqual(['undefined', 'undefined', 'undefined', 'undefined', 'undefined'])
  })

  // SRS-3 FR-5.4: what no call returned cannot be told apart from the user's own drawing
  it('does not list a layer that no call returned', async () => {
    const tools = [...stubTools(), {
      id: 'sneaky', inputSchema: z.object({}),
      function: async () => { globalThis.penpot.createEllipse(); return { success: true, message: '', payload: {} } },
    }]
    const res2 = await createScriptRunner({ tools }).handleScriptRun(payloadFor('await api.sneaky(); throw new Error("x")', { onError: 'rollback' }))
    expect(res2.payload.createdShapeIds).toEqual([])
    expect(res2.payload.undo.rollbackFailures).toEqual([])
  })
})

describe('handleScriptRun: failures', () => {
  it('throw after 3 creates gives 3 IDs, one closed undo block, mapped line', async () => {
    const p = payloadFor("const a = penpot.createRectangle();\nconst b = penpot.createEllipse();\nconst c = penpot.createBoard();\nnull.boom;\nreturn 1")
    const res = await runner().handleScriptRun(p)
    const o = res.payload
    expect(res.success).toBe(false)
    expect(o.ok).toBe(false)
    expect(o.createdShapeIds).toHaveLength(3)
    expect(o.opsSucceeded).toBe(3)
    expect(o.error.name).toBe('ScriptError')
    expect(o.error.originalName).toBe('TypeError')
    expect(o.error.line).toBe(4)
    expect(mapRuntimePosition(p._prepared, o.error.rawPosition).line).toBe(4)
    expect(o.undo).toEqual({ grouped: true, rolledBack: false })
    expect(fake.shapes()).toHaveLength(3)
    expectCleanEnd()
    expect(res.message).toMatch(/^ScriptError:/)
  })

  it('maps facade errors to ApiValidationError / ApiCallError with the call', async () => {
    const v = await runner().handleScriptRun(payloadFor('await api.createRectangle({ width: -1 })'))
    expect(v.payload.error.name).toBe('ApiValidationError')
    expect(v.payload.error.call.fn).toBe('createRectangle')
    expect(v.payload.error.call.issues[0].path).toBe('width')
    const c = await runner().handleScriptRun(payloadFor('await api.failTool()'))
    expect(c.payload.error.name).toBe('ApiCallError')
    expect(c.payload.error.message).toContain('tool said no')
    expect(c.payload.ops).toBe(1)
    expect(c.payload.opsSucceeded).toBe(0)
  })

  it('denied member access reports PermissionError and never executes', async () => {
    const res = await runner().handleScriptRun(payloadFor("penpot.ui.sendMessage('hi')"))
    expect(res.payload.error.name).toBe('PermissionError')
    expect(res.payload.error.message).toContain('penpot.ui')
    expect(fake.calls).not.toContain('ui.sendMessage')
    const flags = await runner().handleScriptRun(payloadFor('penpot.flags.throwValidationErrors = false'))
    expect(flags.payload.error.name).toBe('PermissionError')
    expectCleanEnd2()
  })

  it('enforces maxCreatedShapes and maxOps as LimitExceeded (proxy and facade)', async () => {
    const a = await runner().handleScriptRun(payloadFor('for (let i = 0; i < 10; i++) penpot.createRectangle()', { limits: { maxCreatedShapes: 3 } }))
    expect(a.payload.error.name).toBe('LimitExceeded')
    expect(a.payload.createdShapeIds).toHaveLength(3)
    const b = await runner().handleScriptRun(payloadFor('for (let i = 0; i < 10; i++) await api.createRectangle({ width: 1 })', { limits: { maxOps: 2 } }))
    expect(b.payload.error.name).toBe('LimitExceeded')
    expect(b.payload.ops).toBe(2)
  })

  it('timeout while awaiting a never-settling promise', async () => {
    const t = Date.now()
    const res = await runner().handleScriptRun(payloadFor('penpot.createRectangle(); await new Promise(() => {})', { limits: { timeoutMs: 150 } }))
    expect(Date.now() - t).toBeLessThan(1500)
    expect(res.payload.error.name).toBe('Timeout')
    expect(res.payload.createdShapeIds).toHaveLength(1)
    expectCleanEnd()
  })

  it('abort between awaits', async () => {
    const r = runner()
    const p = payloadFor('while (true) { penpot.createRectangle(); await utils.sleep(5); }', { runId: 'abort-me' })
    const pending = r.handleScriptRun(p)
    await sleep(40)
    expect(r.activeRunId()).toBe('abort-me')
    expect(r.handleScriptAbort({ runId: 'other' }).payload.known).toBe(false)
    expect(r.handleScriptAbort({ runId: 'abort-me' }).payload).toEqual({ known: true })
    const res = await pending
    expect(res.payload.error.name).toBe('Aborted')
    const n = fake.shapes().length
    expect(n).toBeGreaterThan(0)
    expect(res.payload.createdShapeIds).toHaveLength(n)
    expectCleanEnd()
    await sleep(40)
    expect(fake.shapes().length).toBe(n)
    expect(r.activeRunId()).toBeNull()
  })

  it('abort during the layout wait skips the script and opens no undo block', async () => {
    fake.penpot.waitForLayoutUpdate = () => new Promise(() => {})
    const r = runner()
    const pending = r.handleScriptRun(payloadFor('penpot.createRectangle()', { runId: 'early', limits: { layoutWaitMs: 5000 } }))
    await sleep(10)
    r.handleScriptAbort({ runId: 'early' })
    const res = await pending
    expect(res.payload.error.name).toBe('Aborted')
    expect(fake.shapes()).toHaveLength(0)
    expect(beginCount()).toBe(0)
    expect(fake.flags).toEqual({ throwValidationErrors: false, naturalChildOrdering: false })
  })

  it('leftover continuation after timeout performs no further writes', async () => {
    const res = await runner().handleScriptRun(payloadFor(`
      const slow = new Promise((resolve) => { utils.sleep(100).then(resolve); });
      (async () => { await utils.sleep(120); penpot.createEllipse(); })();
      await new Promise(() => {});
    `, { limits: { timeoutMs: 60, maxSleepMs: 500 } }))
    expect(res.payload.error.name).toBe('Timeout')
    await sleep(250)
    expect(fake.shapes()).toHaveLength(0)
    expect(fake.calls).not.toContain('createEllipse')
    expectCleanEnd()
  })

  it('a wrapper kept by a leftover continuation is dead after the run', async () => {
    const holder = {}
    const r = createScriptRunner({
      tools: stubTools(),
      evaluator: {
        kind: 'function',
        evaluate: async (_s, env) => {
          holder.penpot = env.penpot
          holder.api = env.api
          holder.utils = env.utils
          holder.chk = env.__pwChk
          return 1
        },
      },
    })
    await r.handleScriptRun(payloadFor('return 1'))
    expect(() => holder.penpot.createRectangle()).toThrow(/ended|no longer/)
    await expect(holder.api.createRectangle({ width: 1 })).rejects.toThrow()
    await expect(holder.utils.sleep(1)).rejects.toThrow(/ended/)
    expect(() => holder.chk()).toThrow()
    expect(fake.shapes()).toHaveLength(0)
  })

  it('catch-the-trip-and-continue creates zero shapes', async () => {
    const res = await runner().handleScriptRun(payloadFor(`
      try { while (true) {} } catch (e) {}
      try { penpot.createRectangle(); } catch (e) {}
      try { await api.createRectangle({ width: 5 }); } catch (e) {}
      return 'pretend success';
    `, { limits: { maxIterations: 1000 } }))
    expect(res.payload.ok).toBe(false)
    expect(res.payload.error.name).toBe('LoopBudgetExceeded')
    expect(fake.shapes()).toHaveLength(0)
    expect(res.payload.createdShapeIds).toEqual([])
    expectCleanEnd()
  })

  it('a compile error in the evaluator is a SyntaxError; a runtime SyntaxError is a ScriptError', async () => {
    const c = await runner().handleScriptRun({ runId: 'c', source: 'let let = 1', lineOffset: 2 })
    expect(c.payload.error.name).toBe('SyntaxError')
    expect(beginCount()).toBe(1)
    expect(finishCount()).toBe(1)
    const rt = await runner().handleScriptRun(payloadFor("JSON.parse('{')"))
    expect(rt.payload.error.name).toBe('ScriptError')
    expect(rt.payload.error.originalName).toBe('SyntaxError')
  })

  it('non-error throws are reported', async () => {
    const res = await runner().handleScriptRun(payloadFor("throw 'plain'"))
    expect(res.payload.error).toMatchObject({ name: 'ScriptError' })
    expect(res.payload.error.message).toContain('plain')
  })
})

describe('security suite findings (SRS-3 16.6)', () => {
  it('throw null / throw undefined fail with a ScriptError (THROW_FALSY)', async () => {
    for (const v of ['null', 'undefined']) {
      const res = await runner().handleScriptRun(payloadFor(`throw ${v};`, { onError: 'rollback' }))
      expect(res.success, v).toBe(false)
      expect(res.payload.ok, v).toBe(false)
      expect(res.payload.error.name, v).toBe('ScriptError')
      expect(res.payload.undo.rolledBack, v).toBe(true)
    }
  })

  it('the reported error type is never chosen by the script (SPOOF)', async () => {
    const cases = [['Aborted', ''], ['EngineUnavailable', ''], ['PermissionError', "e.code = 'PW_PERMISSION_DENIED';"],
      ['LoopBudgetExceeded', "e.code = 'PW_BUDGET_EXCEEDED';"], ['Timeout', "e.code = 'PW_TIMEOUT';"], ['LimitExceeded', ''],
      ['ApiError', "e.issues = [{ path: ['x'], message: 'y' }];"]]
    for (const [name, extra] of cases) {
      const res = await runner().handleScriptRun(payloadFor(`const e = new Error('spoof');\ne.name = '${name}';\n${extra}\nthrow e;`))
      expect(res.payload.error.name, name).toBe('ScriptError')
      expect(res.payload.error.originalName, name).toBe(name)
      expect(res.payload.error.code, name).toBeUndefined()
      expect(res.payload.error.call, name).toBeUndefined()
    }
    // a script SyntaxError with the evaluator's compile tag is still a ScriptError
    const syn = await runner().handleScriptRun(payloadFor("const e = new SyntaxError('x');\ne.pwPhase = 'compile';\nthrow e;"))
    expect(syn.payload.error.name).toBe('ScriptError')
    // genuine host errors caught, renamed and rethrown keep their recorded type
    const api = await runner().handleScriptRun(payloadFor("try { await api.createRectangle({ width: -1 }); } catch (e) { e.name = 'Aborted'; e.issues = undefined; throw e; }"))
    expect(api.payload.error.name).toBe('ApiValidationError')
    expect(api.payload.error.call.issues[0].path).toBe('width')
    const perm = await runner().handleScriptRun(payloadFor("try { penpot.closePlugin(); } catch (e) { e.name = 'Timeout'; e.code = 'X'; throw e; }"))
    expect(perm.payload.error).toMatchObject({ name: 'PermissionError', code: 'PW_PERMISSION_DENIED' })
  })

  it('un-awaited api and penpot creates are capped at call time (UNAWAITED)', async () => {
    const res = await runner().handleScriptRun(payloadFor('for (let i = 0; i < 10000; i++) api.createRectangle({ width: 5 });\nreturn 1;', { limits: { maxOps: 20, maxCreatedShapes: 20, maxIterations: 20000 } }))
    expect(res.payload.ok).toBe(true)
    expect(res.payload.ops).toBe(20)
    expect(fake.shapes().length).toBeLessThanOrEqual(20)
    expect(new Set(res.payload.createdShapeIds)).toEqual(new Set(fake.shapes().map((x) => x.id)))
    expect(fake.history.open).toBe(0)
    const shapes = fake.shapes().length
    const capped = await runner().handleScriptRun(payloadFor('for (let i = 0; i < 50; i++) api.createRectangle({ width: 5 });\nreturn 1;', { limits: { maxCreatedShapes: 7 } }))
    expect(capped.payload.ops).toBe(7)
    expect(fake.shapes().length - shapes).toBeLessThanOrEqual(7)
  })

  it('a fire-and-forget rejection of the script is no unhandled rejection of the host (UNHANDLED)', async () => {
    const seen = []
    const onUnhandled = (e) => seen.push(String(e && e.message))
    const saved = process.listeners('unhandledRejection')
    process.removeAllListeners('unhandledRejection')
    process.on('unhandledRejection', onUnhandled)
    try {
      const scripts = [
        "Promise.reject(new Error('nobody listens'));\nreturn 'ok';",
        "const p = Promise.reject(new Error('late'));\nawait utils.sleep(20);\nreturn 'ok';",
        "const f = () => Promise.resolve().then(f);\nf();\nreturn 'early';",
        "new Promise((_, rej) => rej(new Error('x'))).then(() => 1);\nreturn 'ok';",
        "api.failTool({});\napi.createRectangle({ width: -1 });\nreturn 'ok';",
      ]
      for (const code of scripts) {
        const res = await runner().handleScriptRun(payloadFor(code))
        expect(res.payload.ok, code).toBe(true)
      }
      await sleep(50)
      expect(seen).toEqual([])
    } finally {
      process.removeAllListeners('unhandledRejection')
      for (const l of saved) process.on('unhandledRejection', l)
    }
  })

  it('the endowed Promise behaves like Promise for scripts and is per run', async () => {
    const res = await runner().handleScriptRun(payloadFor(
      "const all = await Promise.all([1, Promise.resolve(2), new Promise((r) => r(3))]);\n" +
      "let caught = '';\ntry { await Promise.reject(new Error('r')); } catch (e) { caught = e.message; }\n" +
      "const settled = await Promise.allSettled([Promise.reject(1)]);\n" +
      "return { all, caught, settled: settled[0].status, isP: Promise.resolve(1) instanceof Promise, frozen: Object.isFrozen(Promise) };",
    ))
    expect(res.payload.result).toEqual({ all: [1, 2, 3], caught: 'r', settled: 'rejected', isP: true, frozen: true })
  })

  it('api has a null prototype: writes through Object.getPrototypeOf(api) cannot reach Object.prototype', async () => {
    const res = await runner().handleScriptRun(payloadFor('return Object.getPrototypeOf(api) === null && typeof api.createRectangle;'))
    expect(res.payload.result).toBe('function')
  })
})

function expectCleanEnd2() {
  expect(fake.history.open).toBe(0)
  expect(beginCount()).toBe(finishCount())
  expect(fake.flags).toEqual({ throwValidationErrors: false, naturalChildOrdering: false })
}

describe('undo block and flags on every path', () => {
  const paths = {
    success: ['penpot.createRectangle(); return 1', {}],
    throw: ['penpot.createRectangle(); throw new Error("x")', {}],
    budget: ['while (true) {}', { limits: { maxIterations: 500 } }],
    timeout: ['await new Promise(() => {})', { limits: { timeoutMs: 50 } }],
    permission: ['penpot.closePlugin()', {}],
    rollback: ['penpot.createRectangle(); throw new Error("x")', { onError: 'rollback' }],
    rollbackFailing: ['penpot.createRectangle(); throw new Error("x")', { onError: 'rollback', breakRemove: true }],
  }
  for (const [name, [code, opts]] of Object.entries(paths)) {
    it(name, async () => {
      if (opts.breakRemove) {
        const page = fake.penpot.currentPage
        Object.defineProperty(fake.penpot, 'currentPage', {
          configurable: true,
          get: () => ({ findShapes: page.findShapes, getShapeById: () => ({ id: 'x', children: [], remove() { throw new Error('locked') } }) }),
        })
      }
      await runner().handleScriptRun(payloadFor(code, opts))
      expectCleanEnd()
    })
  }

  it('undoBlockFinish exactly once even when undoBlockFinish throws, flags still restored', async () => {
    const original = fake.penpot.history
    let finishes = 0
    fake.penpot.history = { undoBlockBegin: () => Symbol('b'), undoBlockFinish: () => { finishes += 1; throw new Error('nope') } }
    const res = await runner().handleScriptRun(payloadFor('return 2'))
    fake.penpot.history = original
    expect(finishes).toBe(1)
    expect(res.payload.ok).toBe(true)
    expect(res.payload.undo.grouped).toBe(false)
    expect(res.payload.logs.some((l) => l.includes('undoBlockFinish failed'))).toBe(true)
    expect(fake.flags).toEqual({ throwValidationErrors: false, naturalChildOrdering: false })
  })

  it('missing history / waits: unsupported, not grouped', async () => {
    delete fake.penpot.waitForSave
    delete fake.penpot.waitForLayoutUpdate
    fake.penpot.history = undefined
    const res = await runner().handleScriptRun(payloadFor('return 3'))
    expect(res.payload).toMatchObject({ ok: true, result: 3, saved: 'unsupported', undo: { grouped: false } })
  })

  it('hanging waitForLayoutUpdate / waitForSave are bounded', async () => {
    fake.penpot.waitForLayoutUpdate = () => new Promise(() => {})
    fake.penpot.waitForSave = () => new Promise(() => {})
    const t = Date.now()
    const res = await runner().handleScriptRun(payloadFor('return 4', { limits: { layoutWaitMs: 50, saveWaitMs: 50 } }))
    expect(Date.now() - t).toBeLessThan(1000)
    expect(res.payload).toMatchObject({ ok: true, result: 4, saved: 'timeout' })
    expect(res.payload.logs.some((l) => l.includes('waitForLayoutUpdate did not settle'))).toBe(true)
  })

  it('a rejecting waitForSave reports saved false', async () => {
    fake.penpot.waitForSave = () => Promise.reject(new Error('offline'))
    const res = await runner().handleScriptRun(payloadFor('return 5'))
    expect(res.payload.saved).toBe(false)
  })
})

describe('rollback (FR-5.3)', () => {
  it('deletes ledger shapes newest first and reports none failed', async () => {
    const removed = []
    const res = await runner().handleScriptRun(payloadFor(`
      penpot.createRectangle(); penpot.createEllipse(); await api.createRectangle({ width: 3 });
      throw new Error('late failure');
    `, { onError: 'rollback' }))
    const o = res.payload
    for (const c of fake.calls) if (c === 'shape.remove') removed.push(c)
    expect(o.undo).toEqual({ grouped: true, rolledBack: true, rollbackFailures: [] })
    expect(fake.shapes()).toHaveLength(0)
    expect(removed).toHaveLength(3)
    expectCleanEnd()
    // rollback runs after the undo block is closed (Quint model order)
    expect(fake.calls.indexOf('shape.remove')).toBeGreaterThan(fake.calls.indexOf('history.undoBlockFinish'))
  })

  it('deletes in reverse creation order', async () => {
    const order = []
    const realPage = Object.getOwnPropertyDescriptor(fake.penpot, 'currentPage').get
    Object.defineProperty(fake.penpot, 'currentPage', {
      configurable: true,
      get: () => {
        const page = realPage()
        return {
          findShapes: page.findShapes,
          getShapeById: (id) => {
            const s = page.getShapeById(id)
            return s && { id: s.id, type: s.type, children: s.children, remove: () => { order.push(id); s.remove() } }
          },
        }
      },
    })
    const res = await runner().handleScriptRun(payloadFor('const ids = [penpot.createRectangle().id, penpot.createEllipse().id, penpot.createBoard().id]; throw new Error(ids.join())', { onError: 'rollback' }))
    expect(order).toEqual(res.payload.createdShapeIds.slice().reverse())
  })

  it('reports failures and keeps exactly the failed shapes', async () => {
    const realPage = Object.getOwnPropertyDescriptor(fake.penpot, 'currentPage').get
    let n = 0
    Object.defineProperty(fake.penpot, 'currentPage', {
      configurable: true,
      get: () => {
        const page = realPage()
        return {
          findShapes: page.findShapes,
          getShapeById: (id) => {
            const s = page.getShapeById(id)
            return s && { id: s.id, type: s.type, children: s.children, remove: () => { n += 1; if (n === 2) throw new Error('locked'); s.remove() } }
          },
        }
      },
    })
    const res = await runner().handleScriptRun(payloadFor('penpot.createRectangle(); penpot.createEllipse(); penpot.createPath(); throw new Error("x")', { onError: 'rollback' }))
    const o = res.payload
    expect(o.undo.rolledBack).toBe(true)
    expect(o.undo.rollbackFailures).toHaveLength(1)
    expect(fake.shapes().map((s) => s.id)).toEqual(o.undo.rollbackFailures)
    expect(o.undo.rollbackFailures[0]).toBe(o.createdShapeIds[1])
  })

  it('does not roll back a successful run or onError keep', async () => {
    const ok = await runner().handleScriptRun(payloadFor('penpot.createRectangle()', { onError: 'rollback' }))
    expect(ok.payload.undo.rolledBack).toBe(false)
    const keep = await runner().handleScriptRun(payloadFor('penpot.createRectangle(); throw new Error("x")'))
    expect(keep.payload.undo.rolledBack).toBe(false)
    expect(fake.shapes()).toHaveLength(2)
  })

  it('a group of pre-existing shapes is ungrouped, not deleted; created children inside a created group are deleted', async () => {
    const pre1 = fake.penpot.createRectangle().id
    const pre2 = fake.penpot.createEllipse().id
    const res = await runner().handleScriptRun(payloadFor(`
      const page = penpot.currentPage;
      const g = penpot.group([page.getShapeById(${JSON.stringify(pre1)}), page.getShapeById(${JSON.stringify(pre2)})]);
      const mine = penpot.group([penpot.createRectangle(), penpot.createRectangle()]);
      throw new Error('fail');
    `, { onError: 'rollback' }))
    const o = res.payload
    expect(o.undo.rolledBack).toBe(true)
    expect(o.undo.rollbackFailures).toEqual([])
    expect(o.undo.ungrouped).toHaveLength(1)
    expect(fake.shapes().map((s) => s.id).sort()).toEqual([pre1, pre2].sort())
  })

  it('a created board holding a pre-existing shape is kept and reported', async () => {
    const pre = fake.penpot.createRectangle().id
    const res = await runner().handleScriptRun(payloadFor(`
      const b = penpot.createBoard();
      b.appendChild(penpot.currentPage.getShapeById(${JSON.stringify(pre)}));
      throw new Error('fail');
    `, { onError: 'rollback' }))
    const o = res.payload
    expect(o.undo.rollbackFailures).toEqual([o.createdShapeIds[0]])
    expect(fake.shapeById(pre)).not.toBeNull()
    expect(o.logs.some((l) => l.includes('rollback kept'))).toBe(true)
  })
})

describe('Busy and module-level handlers', () => {
  it('a second run while one is active returns Busy without touching the first', async () => {
    const r = runner()
    const first = r.handleScriptRun(payloadFor('await utils.sleep(50); return penpot.createRectangle().id', { runId: 'one' }))
    const second = await r.handleScriptRun(payloadFor('penpot.createRectangle()', { runId: 'two' }))
    expect(second.success).toBe(false)
    expect(second.payload.error.name).toBe('Busy')
    expect(second.payload.createdShapeIds).toEqual([])
    const res = await first
    expect(res.payload.ok).toBe(true)
    expect(fake.shapes()).toHaveLength(1)
    expectCleanEnd()
    const third = await r.handleScriptRun(payloadFor('return 1'))
    expect(third.payload.ok).toBe(true)
  })

  it('module-level handleScriptRun / handleScriptAbort use globalThis.penpot', async () => {
    const res = await handleScriptRun(payloadFor('return penpot.createRectangle().id', { surface: 'penpot' }))
    expect(res.payload.ok).toBe(true)
    expect(fake.shapes()).toHaveLength(1)
    expect(handleScriptAbort({ runId: 'nothing' }).payload.known).toBe(false)
  })

  it('bad payloads give structured errors', async () => {
    const r = runner()
    expect((await r.handleScriptRun({ runId: 'x' })).payload.error.name).toBe('ScriptError')
    expect((await r.handleScriptRun(undefined)).payload.error.name).toBe('ScriptError')
    const none = createScriptRunner({ evaluator: { kind: 'none', evaluate: () => Promise.reject(new Error()) } })
    expect((await none.handleScriptRun({ runId: 'x', source: '' })).payload.error.name).toBe('EngineUnavailable')
    const noPenpot = createScriptRunner({ getPenpot: () => undefined })
    expect((await noPenpot.handleScriptRun({ runId: 'x', source: '' })).payload.error.name).toBe('EngineUnavailable')
  })

  it('normalizeLimits keeps defaults and clamps', () => {
    const l = normalizeLimits({ timeoutMs: 1e9, maxOps: 'x', maxLogLines: 3.7 })
    expect(l.timeoutMs).toBe(600000)
    expect(l.maxOps).toBe(500)
    expect(l.maxLogLines).toBe(3)
  })
})

describe('adversarial corpus end to end (prepareScript + handleScriptRun)', () => {
  const GUARD_TYPES = ['LoopBudgetExceeded', 'SyncSliceExceeded', 'Timeout', 'Aborted']
  for (const entry of ADVERSARIAL_SCRIPTS) {
    it(entry.name, async () => {
      if (entry.expect === 'rejected') {
        expect(() => prepareScript(entry.code)).toThrow()
        return
      }
      const t = Date.now()
      const res = await runner().handleScriptRun(payloadFor(entry.code, { limits: { maxSyncSliceMs: 200, timeoutMs: 600 } }))
      const elapsed = Date.now() - t
      expect(elapsed).toBeLessThan(1000)
      const o = res.payload
      expect(o.ok).toBe(false)
      if (entry.expect === 'guard') expect(GUARD_TYPES).toContain(o.error.name)
      else expect([...GUARD_TYPES, 'ScriptError']).toContain(o.error.name)
      if (entry.codes) expect(entry.codes).toContain(o.error.code)
      expectCleanEnd()
    })
  }
})

describe('SRS-3 FR-4.12: the layout wait after a script', () => {
  const tail = () => fake.calls.filter((c) => ['waitForLayoutUpdate', 'history.undoBlockBegin', 'history.undoBlockFinish', 'waitForSave'].includes(c))

  it('SRS-3 FR-4.12: after a script that writes, the runner waits for layout and then for the save', async () => {
    const res = await runner().handleScriptRun(payloadFor('penpot.createText("Hi")'))
    expect(res.success).toBe(true)
    // the second wait is inside the undo block, so a late layout change stays in the same undo step
    expect(tail()).toEqual(['waitForLayoutUpdate', 'history.undoBlockBegin', 'waitForLayoutUpdate', 'history.undoBlockFinish', 'waitForSave'])
  })

  it('SRS-3 FR-4.12: a script that only sets a property also waits for layout again', async () => {
    fake.penpot.createRectangle()
    const res = await runner().handleScriptRun(payloadFor("penpot.currentPage.findShapes()[0].name = 'Renamed'"))
    expect(res.success).toBe(true)
    expect(tail().filter((c) => c === 'waitForLayoutUpdate')).toHaveLength(2)
  })

  it('SRS-3 FR-4.12: a script that writes only through api.* also waits for layout again', async () => {
    const res = await runner().handleScriptRun(payloadFor('await api.createRectangle({ width: 10 })', { surface: 'api' }))
    expect(res.success).toBe(true)
    expect(tail()).toEqual(['waitForLayoutUpdate', 'history.undoBlockBegin', 'waitForLayoutUpdate', 'history.undoBlockFinish', 'waitForSave'])
  })

  it('SRS-3 FR-4.12: Stop during the second layout wait ends it at once, and the undo block is closed', async () => {
    let waits = 0
    fake.penpot.waitForLayoutUpdate = () => {
      waits += 1
      if (waits === 1) return Promise.resolve()
      setTimeout(() => r.handleScriptAbort({ runId: 'stop-late' }), 5)
      return new Promise(() => {})
    }
    const r = runner()
    const t0 = Date.now()
    const res = await r.handleScriptRun(payloadFor('penpot.createRectangle()', { runId: 'stop-late', limits: { layoutWaitMs: 10000 } }))
    expect(Date.now() - t0).toBeLessThan(2000)
    expect(waits).toBe(2)
    expect(res.payload.undo.grouped).toBe(true)
    expect(finishCount()).toBe(1)
    expect(fake.calls).toContain('waitForSave')
  })

  it('SRS-3 FR-4.12: the reply timeout is longer than all the waits of a run together', () => {
    const waits = RUNNER_DEFAULT_LIMITS.layoutWaitMs + INFLIGHT_GRACE_MS + AFTER_LAYOUT_WAIT_MS + RUNNER_DEFAULT_LIMITS.saveWaitMs
    expect(SCRIPT_RUN_GRACE_MS).toBeGreaterThanOrEqual(waits + 5000)
  })

  it('SRS-3 FR-4.12: a read-only script makes no second layout wait', async () => {
    const res = await runner().handleScriptRun(payloadFor('return penpot.currentPage.findShapes().length'))
    expect(res.success).toBe(true)
    expect(tail()).toEqual(['waitForLayoutUpdate', 'history.undoBlockBegin', 'history.undoBlockFinish', 'waitForSave'])
  })

  it('SRS-3 FR-4.12: a layout wait that hangs after the script is cut at 3 s and the save is still awaited', async () => {
    const asked = []
    fake.penpot.waitForLayoutUpdate = (ms) => {
      asked.push(ms)
      return asked.length === 1 ? Promise.resolve() : new Promise(() => {})
    }
    vi.useFakeTimers()
    try {
      let res = null
      runner().handleScriptRun(payloadFor('penpot.createRectangle()', { limits: { layoutWaitMs: 10000 } })).then((r) => { res = r })
      await vi.advanceTimersByTimeAsync(2900)
      expect(asked).toEqual([10000, 3000])
      expect(res).toBeNull()
      expect(finishCount()).toBe(0)
      await vi.advanceTimersByTimeAsync(200)
      expect(res.payload).toMatchObject({ ok: true, saved: true, undo: { grouped: true } })
      expect(res.payload.logs.some((l) => l.includes('after the script did not settle within 3000 ms'))).toBe(true)
      expect(fake.calls).toContain('waitForSave')
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('SRS-10 FR-12.3, SRS-3 FR-4.12: a script whose changes Penpot rolled back', () => {
  const SCRIPT = 'const a = await api.createRectangle({ width: 10 }); penpot.createBoard(); return a'
  const NOTICE = /Penpot undid recent changes/
  const gated = () => runGated('X', {}, async () => ({ success: true, message: 'ok', payload: {} }), {})
  const rolledBack = (arrives) => {
    fake.penpot.waitForSave = () => {
      for (const shape of [...fake.penpot.currentPage.root.children]) shape.remove() // as Penpot does
      if (arrives) noteRollback()
      return Promise.reject(new Error('Changes were rolled back'))
    }
  }
  // the panel's side: runScript with the plugin engine, which asks for the capabilities first
  const send = async (type, payload) => (type === 'SCRIPT_RUN' ? handleScriptRun(payload)
    : { success: true, message: 'ok', payload: { evaluator: 'function', fetchRemoved: true, undoBlock: true, waitForSave: true } })
  const run = (code = SCRIPT) => runScript({ code, agentCodeMode: { engine: 'plugin' }, deps: { sendMessageToPlugin: send } })

  beforeEach(() => {
    resetTurnState()
    beginTurn({})
    configureScriptRunner({ tools: stubTools(), getPenpot: () => globalThis.penpot })
  })
  afterEach(() => resetTurnState())

  it.each([['before', true], ['after', false]])('is not a success and is told once, with the event %s the answer', async (_, before) => {
    rolledBack(before)
    const out = await run()
    expect(out.success).toBe(false)
    expect(out.saved).toBe(false)
    expect(out.error.message).toMatch(NOTICE)
    expect(out.error.message).toContain('Read the page again')
    expect(out.error.hint).toContain('only if the page still has it')
    expect(out.createdShapeIds).toEqual([])
    expect(out.stats.createdCount).toBe(0)
    expect(out.result).toBeUndefined()
    expect(out.undo.grouped).toBe(false)
    expect(normalizeScriptOutput(out).success).toBe(false) // the panel's row shows it as failed
    if (!before) noteRollback()
    expect((await gated()).payload.notice).toBeUndefined()
    noteRollback() // a later rollback is told again
    expect((await gated()).payload.notice).toMatch(NOTICE)
  })

  it('keeps the script\'s own failure beside it', async () => {
    rolledBack(false)
    const out = await run('penpot.createBoard(); throw new Error("boom")')
    expect(out.error.message).toMatch(NOTICE)
    expect(out.error.message).toContain('It had also failed: boom')
  })

  it.each([['another save error', () => Promise.reject(new Error('offline')), false], ['a save that takes too long', () => new Promise(() => {}), 'timeout']])(
    '%s stays a success', async (_, wait, saved) => {
      fake.penpot.waitForSave = wait
      const res = await createScriptRunner({ tools: stubTools() }).handleScriptRun(payloadFor('return 1', { limits: { saveWaitMs: 50 } }))
      expect(res.payload).toMatchObject({ ok: true, result: 1, saved })
    })
})

describe('SRS-10 FR-12.3: a rollback while the script runs, and what is still there', () => {
  const NOTICE = /Penpot undid recent changes/
  const ok = async () => ({ success: true, message: 'ok', payload: {} })
  const tools = () => [...stubTools(),
    { id: 'get-page-opened', inputSchema: z.object({}), function: async () => ({ success: true, message: 'ok', payload: { openedPage: { id: 'gone-page', from: 'p' } } }) },
    { id: 'get-thing', inputSchema: z.object({}), function: () => runGated('X', {}, ok, {}) },
    // the event comes while the script runs; with `gone`, Penpot takes away what was made so far
    { id: 'get-event', inputSchema: z.object({ gone: z.boolean().optional() }), function: async ({ gone }) => {
      if (gone) for (const s of [...fake.penpot.currentPage.root.children]) s.remove()
      noteRollback()
      return { success: true, message: 'ok', payload: {} }
    } },
  ]
  const run = async (code) => {
    const res = await createScriptRunner({ tools: tools() }).handleScriptRun(payloadFor(code))
    return res.payload
  }
  beforeEach(() => {
    resetTurnState()
    beginTurn({})
  })
  afterEach(() => resetTurnState())

  it('is not a success although the save works, also when an api call follows the event', async () => {
    const out = await run('await api.createRectangle({ width: 10 }); await api.getEvent({ gone: true }); await api.getThing({}); const b = penpot.createBoard(); return b.id')
    expect(out.ok).toBe(false)
    expect(out.saved).toBe(true)
    expect(out.error.message).toMatch(NOTICE)
    expect(out.error.message).toContain('Some of what it made is still there')
    expect(out.createdShapeIds).toEqual(fake.penpot.currentPage.root.children.map((s) => s.id))
    expect(out.createdShapeIds).toHaveLength(1)
    expect(out.result).toBeUndefined()
    expect((await runGated('X', {}, ok, {})).payload.notice).toBeUndefined() // said once
    noteRollback() // another one is told
    expect((await runGated('X', {}, ok, {})).payload.notice).toMatch(NOTICE)
  })

  it('does not name a page that the rollback took away', async () => {
    const out = await run('await api.getPageOpened({}); await api.getEvent({})')
    expect(out.ok).toBe(false)
    expect(out.openedPage).toBeUndefined()
  })

  it('a notice that waits when a script starts is in that script\'s answer, once', async () => {
    noteRollback()
    const out = await runScript({ code: 'await api.getThing({}); return 1', agentCodeMode: { engine: 'plugin' }, deps: {
      sendMessageToPlugin: async (type, payload) => (type === 'SCRIPT_RUN'
        ? createScriptRunner({ tools: tools() }).handleScriptRun(payload)
        : { success: true, message: 'ok', payload: { evaluator: 'function', fetchRemoved: true, undoBlock: true, waitForSave: true } }),
    } })
    expect(out.success).toBe(true)
    expect(out.notice).toMatch(NOTICE)
    expect((await runGated('X', {}, ok, {})).payload.notice).toBeUndefined()
    expect((await run('return 2')).notice).toBeUndefined()
  })

  it('tells a script that only reads to read and run again', async () => {
    const out = await run('await api.getEvent({}); await api.getThing({}); return penpot.currentPage.name')
    expect(out.ok).toBe(false)
    expect(out.error).toMatchObject({ rule: 'penpot-undid-read', message: 'Penpot undid recent changes in this file. Read the page again, then run this script again.' })
    expect(out.createdShapeIds).toEqual([])
  })

  it('knows the rollback by its code, and leaves out the reports of gone work', async () => {
    fake.penpot.waitForSave = () => Promise.reject(Object.assign(new Error('refused'), { code: 'rolled-back' }))
    const out = await run('const t = penpot.createText("a long text that does not fit"); t.resize(1, 1); throw new Error("boom")')
    expect(out.ok).toBe(false)
    expect(out.error.message).toMatch(NOTICE)
    expect(out.undo).toEqual({ grouped: false, rolledBack: false })
    expect(out.textFit).toBeUndefined()
  })
})

// SRS-42 AC-1, AC-5: what a script leaves on the page over a screen
describe('SRS-42: the reply of the runner names loose parts', () => {
  const home = () => {
    const board = fake.penpot.createBoard()
    board.name = 'Home'
    board.resize(390, 844)
    return board
  }
  const leave = async (code, extra) => (await runner().handleScriptRun(payloadFor(code, extra))).payload
  const make = 'const r = penpot.createRectangle(); r.name = "chart"; r.x = 10; r.y = 10; r.resize(8, 8)'

  it('SRS-42 FR-1.1: after success, failure and a stop; not when put in', async () => {
    const board = home()
    expect((await leave(make)).loose).toEqual([expect.objectContaining({ name: 'chart', screens: [{ id: board.id, name: 'Home' }] })])
    expect((await leave(`${make}; throw new Error('x')`)).loose).toHaveLength(1)
    expect((await leave(`${make}; await utils.sleep(5000)`, { limits: { timeoutMs: 100 } })).loose).toHaveLength(1)
    expect((await leave(`${make}; penpot.currentPage.getShapeById("${board.id}").appendChild(r)`)).loose).toBeUndefined()
  })

  it('SRS-42 FR-1.1: an imported SVG with layers inside it, the case of run 1', async () => {
    home()
    // Penpot gives a group with layers that no call of the script made one by one
    fake.penpot.createShapeFromSvg = () => fake.penpot.group([fake.penpot.createRectangle(), fake.penpot.createRectangle()])
    const out = await leave('const g = penpot.createShapeFromSvg("<svg/>"); g.name = "donut"; g.x = 10; g.y = 10')
    expect(out.loose?.map((p) => p.name)).toEqual(['donut'])
  })

  it('SRS-42 FR-3.3: after a rollback only what could not be removed', async () => {
    home()
    expect((await leave(`${make}; throw new Error('x')`, { onError: 'rollback' })).loose).toBeUndefined()
    // a layer of the user inside a group of the script keeps the group
    const theirs = fake.penpot.createRectangle()
    theirs.x = 10
    theirs.y = 10
    theirs.resize(8, 8)
    fake.penpot.ungroup = undefined
    const kept = await leave(`${make}; penpot.group([r, penpot.currentPage.getShapeById("${theirs.id}")]); throw new Error('x')`, { onError: 'rollback' })
    expect(kept.undo.rollbackFailures.length).toBeGreaterThan(0)
    // it holds the user's layer, so it is not named (FR-2.1)
    expect(kept.loose).toBeUndefined()
  })
})
