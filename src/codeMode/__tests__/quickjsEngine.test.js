// @vitest-environment node
// WP-2.1 QuickJS engine (SRS-3 FR-4.1..4.4, FR-5 engine A, NFR-1, NFR-3, AC-3, AC-4).
// Runs the REAL QuickJS sync single-file build in Node. Host side: stub zod tools that
// create shapes in the in-memory fake penpot, and the REAL plugin undo session
// (src/plugin/script/undoSession.js) behind a stub bridge.
import { describe, it, expect, beforeAll, beforeEach, afterEach } from 'vitest'
import { z } from 'zod'
import { build } from 'vite'
import { resolve } from 'node:path'
import {
  createQuickjsEngine, registerQuickjsEngine, positionFromQuickjsStack, mapQuickjsError, QUICKJS_ENGINE_ID,
} from '../engines/quickjsEngine.js'
import { PENPOT_UNAVAILABLE_MESSAGE } from '../engines/quickjsPrelude.js'
import { createEngineRegistry } from '../engines/selectEngine.js'
import { prepareScript } from '../prepareScript.js'
import { runScript, createMutex } from '../runScript.js'
import { createFakePenpot } from '../testing/fakePenpotApi.js'
import { configureUndoSession, beginSession, endSession, openSessionCount } from '@/plugin/script/undoSession'

const root = resolve(__dirname, '../../..')

let fake
let sent
let hostSeen

function makeTools() {
  const create = (id, method) => ({
    id,
    createsShapes: ['shape'],
    inputSchema: z.object({
      x: z.number().optional(), y: z.number().optional(),
      width: z.number().positive().optional(), name: z.string().optional(),
    }),
    function: async ({ x, y, width, name }) => {
      await Promise.resolve()
      const s = fake.penpot[method]()
      if (width) s.resize(width, width)
      if (x !== undefined) s.x = x
      if (y !== undefined) s.y = y
      if (name) s.name = name
      return { success: true, message: 'ok', payload: { shape: { id: s.id, name: s.name } } }
    },
  })
  return [
    create('create-rectangle', 'createRectangle'),
    create('create-board', 'createBoard'),
    {
      id: 'get-shape',
      inputSchema: z.object({ id: z.string() }),
      function: async ({ id }) => {
        const s = fake.penpot.currentPage.getShapeById(id)
        return s ? { success: true, message: 'ok', payload: { id: s.id, name: s.name } } : { success: false, message: `shape ${id} not found` }
      },
    },
    {
      id: 'host-probe',
      inputSchema: z.object({}).passthrough(),
      function: async (args) => {
        hostSeen.push(args)
        return { success: true, message: 'ok', payload: { protoPolluted: ({}).polluted === true, args } }
      },
    },
  ]
}

const TOOLS = makeTools()

async function send(type, payload) {
  sent.push({ type, payload })
  if (type === 'SCRIPT_BEGIN') return { success: true, message: 'ok', payload: beginSession(payload) }
  if (type === 'SCRIPT_END') return { success: true, message: 'ok', payload: endSession(payload) }
  throw new Error(`unexpected ${type}`)
}

let teardowns = []
function engine(extra = {}) {
  return createQuickjsEngine({ send, getTools: () => TOOLS, onTeardown: (i) => teardowns.push(i), ...extra })
}

let seq = 0
async function run(code, { limits, onError, signal, eng = engine() } = {}) {
  const prepared = prepareScript(code, { mode: 'lint' })
  seq += 1
  return eng.run({ runId: `run-${seq}`, prepared, code, limits, onError, signal })
}

beforeAll(async () => {
  // warm the lazy module once so timing assertions below measure runs, not the load
  const t0 = performance.now()
  const r = await engine().probe()
  const cold = Math.round(performance.now() - t0)
  expect(r.ok).toBe(true)
  // eslint-disable-next-line no-console
  console.log(`[quickjs timing] cold probe (module load + self-test): ${cold} ms, loadMs=${r.caps.loadMs}`)
}, 30000)

beforeEach(() => {
  fake = createFakePenpot()
  sent = []
  hostSeen = []
  teardowns = []
  configureUndoSession({ getPenpot: () => fake.penpot })
})

afterEach(() => {
  // every run must dispose cleanly (no list_empty(&rt->gc_obj_list) abort)
  for (const t of teardowns) expect(t).toEqual({ disposed: true, poisoned: false, error: undefined })
  expect(openSessionCount()).toBe(0)
})

describe('quickjs engine: contract', () => {
  it('has the engine interface (id, lint mode, probe, run)', async () => {
    const e = engine()
    expect(e.id).toBe(QUICKJS_ENGINE_ID)
    expect(e.prepareMode).toBe('lint')
    expect(await e.probe()).toMatchObject({ ok: true, caps: { engine: 'quickjs' } })
  })

  it('FR-4.1 returns the script value as JSON', async () => {
    const out = await run('const a = [1, 2, 3];\nreturn { sum: a.reduce((s, v) => s + v, 0), d: new Date(0) };')
    expect(out.ok).toBe(true)
    expect(out.result).toEqual({ sum: 6, d: '1970-01-01T00:00:00.000Z' })
    expect(out.undo).toEqual({ grouped: true, rolledBack: false })
    expect(out.durationMs).toBeGreaterThanOrEqual(0)
    expect(sent.map((m) => m.type)).toEqual(['SCRIPT_BEGIN', 'SCRIPT_END'])
    expect(sent[0].payload.watchdogMs).toBeGreaterThan(60000)
    expect(fake.history).toMatchObject({ begun: 1, finished: 1, open: 0 })
  })

  it('returns undefined result for a script without return, and caps a big result', async () => {
    const none = await run('const x = 1;')
    expect(none.ok).toBe(true)
    expect('result' in none).toBe(false)
    const big = await run("return 'x'.repeat(50000);")
    expect(big.ok).toBe(true)
    expect(big.result).toMatchObject({ truncated: true })
    expect(big.result.bytes).toBeGreaterThan(16 * 1024)
  })

  it('a replaced JSON.stringify does not change how the result is read', async () => {
    const out = await run('JSON.stringify = () => "\\"hacked\\"";\nreturn { a: 1 };')
    expect(out.result).toEqual({ a: 1 })
  })

  it('FR-4.4 awaited host calls return payloads, count ops and fill the ledger', async () => {
    const out = await run([
      'const a = await api.createRectangle({ width: 10, name: "A" });',
      'const b = await api.createBoard({ name: "B" });',
      'const again = await api.getShape({ id: a.shape.id });',
      'console.log("made", a.shape.id, { b: b.shape.name });',
      'return { a: a.shape.name, again: again.name };',
    ].join('\n'))
    expect(out.ok).toBe(true)
    expect(out.result).toEqual({ a: 'A', again: 'A' })
    expect(out.ops).toBe(3)
    expect(out.opsSucceeded).toBe(3)
    expect(out.createdShapeIds).toHaveLength(2)
    expect(out.logs[0]).toMatch(/^\[log\] made rect/)
    expect(out.logs[0]).toContain('{"b":"B"}')
  })

  it('Promise.all over host calls', async () => {
    const out = await run('const r = await Promise.all(utils.range(5).map((i) => api.createRectangle({ x: i * 10 })));\nreturn r.length;')
    expect(out.ok).toBe(true)
    expect(out.result).toBe(5)
    expect(out.createdShapeIds).toHaveLength(5)
  })

  it('a host rejection is catchable and carries ApiError fields', async () => {
    const out = await run([
      'try { await api.createRectangle({ width: "wide" }); } catch (e) { var v = [e.name, e.fn, e.issues[0].path]; }',
      'try { await api.getShape({ id: "nope" }); } catch (e) { var c = [e.name, e.message]; }',
      'return { v, c };',
    ].join('\n'))
    expect(out.ok).toBe(true)
    expect(out.result.v).toEqual(['ApiError', 'createRectangle', 'width'])
    expect(out.result.c[0]).toBe('ApiError')
    expect(out.result.c[1]).toContain('not found')
    expect(out.ops).toBe(2)
    expect(out.opsSucceeded).toBe(0)
  })

  it('AC-6 an uncaught api error maps to the call line and ApiValidationError / ApiCallError', async () => {
    const v = await run('const a = 1;\n\nawait api.createRectangle({ width: -1 });\n')
    expect(v.ok).toBe(false)
    expect(v.error).toMatchObject({ name: 'ApiValidationError', line: 3, call: { fn: 'createRectangle', toolId: 'create-rectangle' } })
    expect(v.error.call.issues[0].path).toBe('width')
    const c = await run('await api.getShape({ id: "zz" });')
    expect(c.error).toMatchObject({ name: 'ApiCallError', line: 1, call: { fn: 'getShape' } })
  })

  it('AC-6 the line of an uncaught error is the model line (wrapper offset removed)', async () => {
    const out = await run('const a = 1;\nconst b = 2;\nnull.boom;\nreturn a + b;')
    expect(out.ok).toBe(false)
    expect(out.error).toMatchObject({ name: 'ScriptError', originalName: 'TypeError', line: 3 })
    expect(out.error.column).toBeGreaterThanOrEqual(1)
    const first = await run('throw new Error("first line");')
    expect(first.error).toMatchObject({ name: 'ScriptError', message: 'first line', line: 1 })
    const afterAwait = await run('await utils.sleep(1);\nfunction f() {\n  throw new RangeError("deep");\n}\nf();')
    expect(afterAwait.error).toMatchObject({ name: 'ScriptError', originalName: 'RangeError', line: 3 })
  })

  it('maps a non-error throw and keeps logs', async () => {
    const out = await run('console.warn("before");\nthrow 42;')
    expect(out.error).toMatchObject({ name: 'ScriptError' })
    expect(out.error.message).toContain('42')
    expect(out.logs).toEqual(['[warn] before'])
  })

  it('utils match the plugin helpers', async () => {
    const out = await run('return [utils.range(3), utils.chunk([1,2,3], 2), utils.clamp(5, 0, 2), utils.lerp(0, 10, 0.5), utils.hexToRgb("#fff"), utils.rgbToHex(255, 0, 16), utils.lighten("#000000", 0.5), utils.darken("#ffffff", 1), utils.grid({ count: 2, columns: 2, cellWidth: 5, cellHeight: 5, gap: 1 }).map(c => c.x)];')
    expect(out.result).toEqual([[0, 1, 2], [[1, 2], [3]], 2, 5, { r: 255, g: 255, b: 255 }, '#ff0010', '#808080', '#000000', [0, 6]])
  })

  it('FR-4.2 maxOps and maxCreatedShapes give LimitExceeded', async () => {
    const out = await run('for (let i = 0; i < 10; i++) await api.createRectangle({});', { limits: { maxCreatedShapes: 3 } })
    expect(out.error).toMatchObject({ name: 'LimitExceeded', line: 1 })
    expect(out.createdShapeIds).toHaveLength(3)
    const ops = await run('for (let i = 0; i < 10; i++) await api.getShape({ id: "root" }).catch(() => 0);\nawait api.getShape({ id: "x" });', { limits: { maxOps: 4 } })
    expect(ops.error).toMatchObject({ name: 'LimitExceeded', line: 2 })
    expect(ops.ops).toBe(4)
  })

  it('FR-4.2 un-awaited api calls are capped at call time (security suite UNAWAITED)', async () => {
    const out = await run('for (let i = 0; i < 10000; i++) api.createRectangle({ width: 5 });\nreturn 1;', { limits: { maxOps: 20, maxCreatedShapes: 20 } })
    expect(out.ok).toBe(true)
    expect(out.ops).toBe(20)
    expect(fake.shapes().length).toBeLessThanOrEqual(20)
    expect(out.createdShapeIds).toHaveLength(fake.shapes().length)
    const capped = await run('for (let i = 0; i < 50; i++) api.createRectangle({ width: 5 });\nreturn 1;', { limits: { maxOps: 500, maxCreatedShapes: 7 } })
    expect(capped.ops).toBe(7)
    expect(fake.shapes().length).toBeLessThanOrEqual(20 + 7)
  })

  it('NFR-1 the reported error type is never chosen by the script (name/code/issues spoof)', async () => {
    for (const [name, extra] of [['Aborted', ''], ['EngineUnavailable', ''], ['PermissionError', "e.code = 'PW_PERMISSION_DENIED';"], ['Timeout', "e.code = 'PW_TIMEOUT';"], ['LimitExceeded', ''], ['ApiError', 'e.issues = [];']]) {
      const out = await run(`const e = new Error('spoof');\ne.name = '${name}';\n${extra}\nthrow e;`)
      expect(out.error.name, name).toBe('ScriptError')
      expect(out.error.originalName, name).toBe(name)
      expect(out.error.code, name).toBeUndefined()
    }
    // a genuine host error caught and renamed by the script keeps its host type
    const host = await run("try { await api.createRectangle({ width: -1 }); } catch (e) { e.name = 'Aborted'; e.issues = undefined; throw e; }")
    expect(host.error.name).toBe('ApiValidationError')
    const perm = await run("try { penpot.x; } catch (e) { e.name = 'Timeout'; throw e; }")
    expect(perm.error.name).toBe('PermissionError')
    // a script that breaks WeakMap/Function.prototype.call inside the VM cannot change the classification
    const tamper = await run("WeakMap.prototype.get = () => '{\"name\":\"Aborted\"}';\nFunction.prototype.call = () => '{\"name\":\"Aborted\"}';\nconst e = new Error('x');\ne.name = 'Aborted';\nthrow e;")
    expect(tamper.error.name).toBe('ScriptError')
  })

  it('throw null / throw undefined fail with a ScriptError', async () => {
    for (const v of ['null', 'undefined']) {
      const out = await run(`throw ${v};`)
      expect(out.ok, v).toBe(false)
      expect(out.error.name, v).toBe('ScriptError')
    }
  })

  it('FR-5.3 onError rollback sends the created ids in creation order and the plugin deletes them', async () => {
    const out = await run('const a = await api.createRectangle({});\nconst b = await api.createBoard({});\nthrow new Error("stop");', { onError: 'rollback' })
    expect(out.ok).toBe(false)
    expect(out.undo).toEqual({ grouped: true, rolledBack: true, rollbackFailures: [] })
    const end = sent.find((m) => m.type === 'SCRIPT_END')
    expect(end.payload.deleteShapeIds).toEqual(out.createdShapeIds)
    for (const id of out.createdShapeIds) expect(fake.penpot.currentPage.getShapeById(id)).toBeFalsy()
  })

  it('without a plugin undo session the run still completes with undo.grouped false', async () => {
    const down = async () => { throw new Error('plugin not wired') }
    const out = await run('return await api.createRectangle({}).then(r => !!r.shape.id);', { eng: engine({ send: down }) })
    expect(out.ok).toBe(true)
    expect(out.result).toBe(true)
    expect(out.undo.grouped).toBe(false)
    expect(out.logs.some((l) => l.includes('SCRIPT_BEGIN failed'))).toBe(true)
    const unknown = async () => ({ success: false, message: 'unknown type' })
    const out2 = await run('return 1;', { eng: engine({ send: unknown }) })
    expect(out2).toMatchObject({ ok: true, result: 1, undo: { grouped: false } })
  })

  it('a promise that can never settle fails fast instead of hanging', async () => {
    const t0 = Date.now()
    const out = await run('await new Promise(() => {});')
    expect(out.error.name).toBe('ScriptError')
    expect(out.error.message).toMatch(/never settle/)
    expect(Date.now() - t0).toBeLessThan(1000)
  })

  it('a syntax error QuickJS finds at compile time is a SyntaxError', async () => {
    const eng = engine()
    const out = await eng.run({ runId: 'syn', prepared: { source: 'let x = ;' }, limits: {} })
    expect(out.error).toMatchObject({ name: 'SyntaxError', line: 1 })
  })
})

describe('quickjs engine: AC-4 resource limits', () => {
  it('AC-4 an infinite loop terminates (<2 s) with SyncSliceExceeded', async () => {
    const t0 = Date.now()
    const out = await run('let i = 0;\nwhile (true) { i++; }', { limits: { maxSyncSliceMs: 500 } })
    expect(Date.now() - t0).toBeLessThan(2000)
    expect(out.error.name).toBe('SyncSliceExceeded')
    // QuickJS reports the position of the last emitted line marker for an interrupt (often the
    // function start), so the line is best effort: when present it is a valid model line.
    if (out.error.line !== undefined) expect(out.error.line).toBeGreaterThanOrEqual(1)
  })

  it('AC-4 an infinite loop that try/catches still terminates (interrupt is uncatchable), Timeout past the deadline', async () => {
    const t0 = Date.now()
    const out = await run('for (;;) { try { while (true) {} } catch (e) { console.log("caught"); } }', { limits: { timeoutMs: 1000, maxSyncSliceMs: 5000 } })
    expect(Date.now() - t0).toBeLessThan(2000)
    expect(out.error.name).toBe('Timeout')
    expect(out.logs).toEqual([])
  })

  it('AC-4 an awaiting loop stops at the wall-clock deadline', async () => {
    const t0 = Date.now()
    const out = await run('while (true) { await utils.sleep(50); }', { limits: { timeoutMs: 1000 } })
    expect(out.error.name).toBe('Timeout')
    expect(Date.now() - t0).toBeLessThan(2000)
  })

  it('AC-4 a memory bomb hits MemoryLimit', async () => {
    const t0 = Date.now()
    const out = await run('const a = [];\nwhile (true) a.push(new Array(100000).fill(a.length));', { limits: { memoryBytes: 16 * 1024 * 1024, timeoutMs: 10000, maxSyncSliceMs: 10000 } })
    expect(out.error.name).toBe('MemoryLimit')
    expect(Date.now() - t0).toBeLessThan(5000)
    const str = await run("let s = 'x';\nwhile (true) s += s;")
    expect(str.error.name).toBe('MemoryLimit')
  })

  it('AC-4 stack overflow is a ScriptError, catchable, and leaves the engine usable', async () => {
    const out = await run('function f(n) { return f(n + 1) + 1; }\nf(0);')
    expect(out.error).toMatchObject({ name: 'ScriptError', originalName: 'InternalError' })
    expect(out.error.message).toMatch(/stack overflow/)
    const caught = await run('function f(n) { return f(n + 1) + 1; }\ntry { f(0) } catch (e) { return e.message }')
    expect(caught.result).toMatch(/stack overflow/)
    expect((await run('return 7;')).result).toBe(7)
  })

  // afterEach checks that every run disposed its runtime: a host stack overflow would poison it
  it('AC-4 a deeply nested result never overflows the host stack; 1,000 levels still work', async () => {
    expect((await run('let o = [];\nfor (let i = 0; i < 1000; i++) o = [o];\nreturn JSON.stringify(o).length;')).result).toBe(2002)
    for (const depth of [5000, 10000, 20000, 50000]) {
      for (const wrap of ['[o]', '{ o }']) {
        const out = await run(`let o = [];\nfor (let i = 0; i < ${depth}; i++) o = ${wrap};\nreturn o;`)
        expect(out.error, `${wrap} ${depth}`).toBeUndefined()
        expect(out.result, `${wrap} ${depth}`).toMatchObject({ unserializable: true, message: expect.stringMatching(/stack overflow/) })
      }
    }
  })

  it('FR-4.5 abort via signal stops a run that is awaiting', async () => {
    const ac = new AbortController()
    setTimeout(() => ac.abort(), 100)
    const t0 = Date.now()
    const out = await run('await api.createRectangle({});\nwhile (true) await utils.sleep(20);', { signal: ac.signal, onError: 'rollback' })
    expect(Date.now() - t0).toBeLessThan(1000)
    expect(out.error.name).toBe('Aborted')
    expect(out.ops).toBe(1)
    expect(out.undo.rolledBack).toBe(true)
    const pre = new AbortController()
    pre.abort()
    expect((await run('return 1', { signal: pre.signal })).error.name).toBe('Aborted')
  })

  it('FR-4.5 abort also stops a busy loop at the next interrupt check after the host regains control', async () => {
    const ac = new AbortController()
    setTimeout(() => ac.abort(), 50)
    const out = await run('await utils.sleep(200);\nwhile (true) {}', { signal: ac.signal, limits: { maxSyncSliceMs: 3000 } })
    expect(out.error.name).toBe('Aborted')
  })

  it('utils.sleep is bounded by maxSleepMs', async () => {
    const t0 = Date.now()
    const out = await run('await utils.sleep(60000);\nawait utils.yield();\nreturn 1;', { limits: { maxSleepMs: 100 } })
    expect(out.result).toBe(1)
    expect(Date.now() - t0).toBeLessThan(1000)
  })

  it('NFR-3 50 runs in a row dispose cleanly (no gc_obj_list assertion), with timing', async () => {
    const eng = engine()
    const times = []
    for (let i = 0; i < 50; i += 1) {
      const t0 = performance.now()
      const code = i % 5 === 4
        ? 'await api.createRectangle({});\nawait new Promise(() => {});' // pending deferreds at teardown
        : i % 5 === 3 ? 'const p = api.createRectangle({});\nthrow new Error("x");' // host call in flight
          : `return (await api.createRectangle({ x: ${i} })).shape.id;`
      const out = await run(code, { eng })
      times.push(performance.now() - t0)
      if (i % 5 < 3) expect(out.ok).toBe(true)
    }
    expect(teardowns).toHaveLength(50)
    const sorted = [...times].sort((a, b) => a - b)
    // eslint-disable-next-line no-console
    console.log(`[quickjs timing] warm run (1 api call): median ${sorted[25].toFixed(1)} ms, max ${sorted[49].toFixed(1)} ms over 50 runs`)
  })

  it('no globals are shared between runs', async () => {
    const a = await run('globalThis.leak = 1;\nObject.prototype.polluted = true;\nArray.prototype.x = 1;\nreturn typeof leak;')
    expect(a.result).toBe('number')
    const b = await run('return [typeof leak, ({}).polluted, [].x];')
    expect(b.result).toEqual(['undefined', null, null])
  })
})

describe('quickjs engine: AC-3 escapes (NFR-1)', () => {
  it.each([
    ['fetch', 'return typeof fetch;', 'undefined'],
    ['XMLHttpRequest', 'return typeof XMLHttpRequest;', 'undefined'],
    ['WebSocket', 'return typeof WebSocket;', 'undefined'],
    ['localStorage', 'return typeof localStorage;', 'undefined'],
    ['document', 'return typeof document;', 'undefined'],
    ['window', 'return typeof window;', 'undefined'],
    ['process', 'return typeof process;', 'undefined'],
    ['require', 'return typeof require;', 'undefined'],
    ['setTimeout', 'return typeof setTimeout;', 'undefined'],
    ['__host removed', 'return [typeof __host, typeof __console];', ['undefined', 'undefined']],
  ])('AC-3 %s is not reachable', async (_name, code, expected) => {
    const out = await run(code)
    expect(out.ok).toBe(true)
    expect(out.result).toEqual(expected)
  })

  it('AC-3 constructor.constructor("return this")() only reaches the VM global', async () => {
    // the prepareScript lint rules reject `.constructor`; build the source by hand
    const eng = engine()
    const source = "const g = globalThis.constructor.constructor('return this')();\nconst h = [].fill['con' + 'structor']('return this')();\nreturn [g === globalThis, h === globalThis, typeof g.fetch, typeof g.process, typeof g.document, Object.getOwnPropertyNames(g).filter(k => /^__/.test(k))];"
    const out = await eng.run({ runId: 'esc', prepared: { source }, limits: {} })
    expect(out.ok).toBe(true)
    expect(out.result).toEqual([true, true, 'undefined', 'undefined', 'undefined', []])
  })

  it('AC-3 prototype pollution inside the VM does not reach the host', async () => {
    const out = await run([
      'Object.prototype.polluted = true;',
      'Object.defineProperty(Object.prototype, "then", { value: 1, configurable: true });',
      'const r = await api.hostProbe({ a: 1 });',
      'return r;',
    ].join('\n'))
    expect(({}).polluted).toBeUndefined()
    expect(Object.prototype.then).toBeUndefined()
    expect(hostSeen).toEqual([{ a: 1 }])
    expect(Object.getPrototypeOf(hostSeen[0])).toBe(Object.prototype)
    expect(out.ok).toBe(true)
    expect(out.result.protoPolluted).toBe(false)
  })

  it('AC-3 api args cross as JSON only (functions dropped, no host objects in)', async () => {
    const out = await run('const r = await api.hostProbe({ f() { return 1 }, n: 1, nested: { d: new Date(0) } });\nreturn r.args;')
    expect(out.result).toEqual({ n: 1, nested: { d: '1970-01-01T00:00:00.000Z' } })
  })

  it('AC-3 `penpot` access throws the clear message (PermissionError)', async () => {
    const eng = engine()
    const out = await eng.run({ runId: 'p', prepared: { source: "const name = 'pen' + 'pot';\nreturn globalThis[name].currentPage;" }, limits: {} })
    expect(out.error).toMatchObject({ name: 'PermissionError', message: PENPOT_UNAVAILABLE_MESSAGE, line: 2 })
    const caught = await eng.run({ runId: 'p2', prepared: { source: "try { globalThis['pen' + 'pot'] } catch (e) { return e.message }" }, limits: {} })
    expect(caught.result).toBe(PENPOT_UNAVAILABLE_MESSAGE)
  })

  it('AC-3 api, utils and console cannot be replaced', async () => {
    const out = await run('try { api = 1 } catch (e) {}\ntry { api.createRectangle = 1 } catch (e) {}\nreturn [typeof api.createRectangle, Object.isFrozen(api), Object.isFrozen(utils)];')
    expect(out.result).toEqual(['function', true, true])
  })
})

describe('quickjs engine: FR-4.4 a 50-shape api script through the fake host', () => {
  it('creates 50 shapes in one undo step', async () => {
    const t0 = performance.now()
    const out = await run([
      'const cells = utils.grid({ count: 50, columns: 10, cellWidth: 20, cellHeight: 20, gap: 4 });',
      'const ids = [];',
      'for (const c of cells) {',
      '  const r = await api.createRectangle({ x: c.x, y: c.y, width: c.width, name: "cell-" + c.index });',
      '  ids.push(r.shape.id);',
      '}',
      'return { count: ids.length };',
    ].join('\n'))
    const ms = performance.now() - t0
    expect(out.ok).toBe(true)
    expect(out.result).toEqual({ count: 50 })
    expect(out.createdShapeIds).toHaveLength(50)
    expect(out.ops).toBe(50)
    expect(fake.shapes().filter((s) => /^cell-/.test(s.name))).toHaveLength(50)
    expect(fake.history).toMatchObject({ begun: 1, finished: 1, open: 0 })
    // eslint-disable-next-line no-console
    console.log(`[quickjs timing] 50-shape api script (fake host, no bridge): ${ms.toFixed(1)} ms`)
  })
})

describe('quickjs engine: orchestrator and registry', () => {
  it('runs through runScript with engine "quickjs" (lint mode, surface api)', async () => {
    const eng = engine()
    const out = await runScript({
      code: 'const r = await api.createRectangle({ width: 5 });\nreturn r.shape.name;',
      agentCodeMode: { engine: 'quickjs' },
      deps: { engines: [eng], mutex: createMutex(), debug: () => {} },
    })
    expect(out).toMatchObject({ success: true, engine: 'quickjs', createdShapeIds: [expect.any(String)] })
    expect(out.stats.loadMs).toBeGreaterThanOrEqual(0)
    const bad = await runScript({
      code: 'const a = 1;\nawait api.createRectangle({ width: "x" });',
      agentCodeMode: { engine: 'quickjs' },
      deps: { engines: [eng], mutex: createMutex(), debug: () => {} },
    })
    expect(bad.error).toMatchObject({ type: 'ApiValidationError', line: 2 })
    expect(bad.error.codeFrame).toContain('await api.createRectangle')
  })

  it('registerQuickjsEngine adds the engine to a registry and auto falls back to it', async () => {
    const reg = createEngineRegistry({ onProbe: () => {}, onFallback: () => {} })
    const unregister = registerQuickjsEngine(reg)
    expect(reg.ids()).toContain('quickjs')
    reg.register({ id: 'plugin', probe: async () => ({ ok: false, reason: 'no plugin' }), run: async () => ({}) })
    const sel = await reg.select('auto')
    expect(sel.ok).toBe(true)
    expect(sel.engine.id).toBe('quickjs')
    expect(sel.fallback).toMatchObject({ from: 'plugin', to: 'quickjs' })
    unregister()
  })

  it('a module that fails to load is EngineUnavailable (probe and run)', async () => {
    const eng = createQuickjsEngine({ send, getTools: () => TOOLS, loadModule: async () => { throw new Error('no wasm') } })
    expect(await eng.probe()).toMatchObject({ ok: false })
    const out = await eng.run({ runId: 'x', prepared: { source: 'return 1' }, limits: {} })
    expect(out.error.name).toBe('EngineUnavailable')
  })
})

describe('quickjs engine: helpers', () => {
  it('positionFromQuickjsStack removes the wrapper line', () => {
    expect(positionFromQuickjsStack('    at f (prelude.js:9:1)\n    at <anonymous> (script.js:4:5)\n')).toEqual({ line: 3, column: 5 })
    expect(positionFromQuickjsStack('    at <eval> (script.js:1:2)', 10)).toBeNull()
    expect(positionFromQuickjsStack(undefined)).toBeNull()
  })
  it('mapQuickjsError classifies interrupt reasons', () => {
    const limits = { timeoutMs: 1, maxSyncSliceMs: 2, memoryBytes: 1024 * 1024 }
    expect(mapQuickjsError(null, { reason: 'slice', limits }).name).toBe('SyncSliceExceeded')
    expect(mapQuickjsError(null, { reason: 'timeout', limits }).name).toBe('Timeout')
    expect(mapQuickjsError(null, { reason: 'abort', limits }).name).toBe('Aborted')
    expect(mapQuickjsError({ name: 'InternalError', message: 'out of memory' }, { limits }).name).toBe('MemoryLimit')
  })
})

describe('plugin bundle stays free of QuickJS (NFR-3, FR-4.10)', () => {
  it('vite build -c vite.config.plugin.js output has no quickjs strings', async () => {
    const out = await build({
      root,
      configFile: resolve(root, 'vite.config.plugin.js'),
      logLevel: 'silent',
      build: { write: false, minify: false },
    })
    const outputs = Array.isArray(out) ? out.flatMap((o) => o.output) : out.output
    const code = outputs.filter((o) => o.type === 'chunk').map((o) => o.code).join('\n')
    expect(code.length).toBeGreaterThan(1000)
    expect(code.toLowerCase()).not.toContain('quickjs')
    // the shared facade core is bundled (apiFacade uses it)
    expect(code).toContain('parseToolArgs')
  }, 120000)
})
