// @vitest-environment node
// @covers FR-7.1 AC-9
// WP-2.3 engine parity (SRS-3 section 6 "engine swappable per agent", FR-7.1, AC-9).
// The same `api`-only scripts run through the REAL runScript on BOTH engines ('plugin' and
// 'quickjs', forced with agentCodeMode.engine) against the fake Penpot host. The plugin engine goes
// through the fake plugin bridge; the quickjs engine runs the real QuickJS build and calls the same
// scriptable tools on the UI side (global fake penpot), with the real plugin undo session.
import { describe, it, expect, beforeAll, beforeEach, afterEach } from 'vitest'
import { runScript, createMutex } from '../runScript.js'
import { createEngineRegistry } from '../engines/selectEngine.js'
import { createPluginEngine } from '../engines/pluginEngine.js'
import { createQuickjsEngine } from '../engines/quickjsEngine.js'
import { createFakePenpotHost, defaultTools } from '../testing/fakePenpotHost.js'
import { configureUndoSession, beginSession, endSession, openSessionCount } from '@/plugin/script/undoSession'

const LIMITS = { timeoutMs: 5000, maxSyncSliceMs: 500, maxIterations: 50_000, layoutWaitMs: 100, saveWaitMs: 100 }

let host
let registry

beforeAll(async () => {
  // warm the lazy QuickJS module so the first parity run is not a cold load
  const probe = await createQuickjsEngine({ getTools: () => defaultTools() }).probe()
  expect(probe.ok).toBe(true)
}, 30000)

beforeEach(() => {
  host = createFakePenpotHost()
  host.install()
  configureUndoSession({ getPenpot: () => host.fake.penpot })
  const send = async (type, payload) => {
    if (type === 'SCRIPT_BEGIN') return { success: true, message: 'ok', payload: beginSession(payload) }
    if (type === 'SCRIPT_END') return { success: true, message: 'ok', payload: endSession(payload) }
    return host.sendMessageToPlugin(type, payload)
  }
  registry = createEngineRegistry({ onProbe() {}, onFallback() {} })
  registry.register(createPluginEngine({ send }))
  registry.register(createQuickjsEngine({ send, getTools: () => defaultTools() }))
})

afterEach(() => {
  expect(openSessionCount()).toBe(0)
  host.uninstall()
})

async function runOn(engine, code, { limits, onError } = {}) {
  const before = host.fake.shapes().length
  const r = await runScript({
    code,
    onError,
    agentCodeMode: { engine, limits: { ...LIMITS, ...limits } },
    deps: { registry, mutex: createMutex(), debug() {} },
  })
  return { r, shapes: host.fake.shapes().length - before }
}

const SCRIPTS = [
  { name: 'pure value, no host calls', code: 'return { sum: [1, 2, 3].reduce((a, b) => a + b, 0) }', success: true },
  { name: 'creates one rectangle', code: 'const r = await api.createRectangle({ width: 10 });\nreturn { ok: !!r.shape.id }', success: true, created: 1 },
  { name: 'creates a board with child rectangles', code: 'const b = await api.createBoard({ name: "Card" });\nconst kids = [];\nfor (const w of [10, 20, 30]) kids.push((await api.createRectangle({ width: w })).shape.name);\nreturn { board: b.shape.name, kids: kids.length }', success: true, created: 4 },
  { name: 'loop with awaits', code: 'let n = 0;\nfor (let i = 0; i < 8; i++) { await api.createRectangle({ width: i + 1 }); n += i; }\nreturn n', success: true, created: 8 },
  { name: 'Promise.all of host calls', code: 'const rs = await Promise.all([1, 2, 3, 4].map((w) => api.createRectangle({ width: w })));\nreturn rs.length', success: true, created: 4 },
  { name: 'catches a validation error and continues', code: 'let caught = null;\ntry { await api.createRectangle({ width: -5 }); } catch (e) { caught = e.name; }\nawait api.createRectangle({ width: 5 });\nreturn { caught }', success: true, created: 1 },
  { name: 'console.log and a returned array', code: 'console.log("hello");\nconst out = [];\nfor (let i = 0; i < 3; i++) out.push(i * 2);\nreturn out', success: true },
  { name: 'uncaught validation error after one shape', code: 'await api.createRectangle({ width: 10 });\nawait api.createRectangle({ width: -5 });\nreturn 1', success: false, created: 1 },
  { name: 'thrown error', code: 'await api.createRectangle({ width: 10 });\nthrow new Error("boom");', success: false, created: 1 },
  { name: 'LimitExceeded (op cap)', code: 'for (let i = 0; i < 20; i++) await api.createRectangle({ width: 5 });\nreturn 1', success: false, limits: { maxOps: 3 }, errorType: 'LimitExceeded' },
]

describe('FR-7.1: engine parity on api-only scripts (plugin vs quickjs)', () => {
  for (const s of SCRIPTS) {
    it(`FR-7.1: ${s.name}: same success, result, createdShapeIds.length and error type on both engines`, async () => {
      const plugin = await runOn('plugin', s.code, { limits: s.limits })
      const quick = await runOn('quickjs', s.code, { limits: s.limits })
      expect(plugin.r.engine).toBe('plugin')
      expect(quick.r.engine).toBe('quickjs')
      expect(plugin.r.success).toBe(s.success)
      expect(quick.r.success).toBe(plugin.r.success)
      expect(quick.r.result).toEqual(plugin.r.result)
      expect(quick.r.createdShapeIds.length).toBe(plugin.r.createdShapeIds.length)
      if (s.created !== undefined) expect(plugin.r.createdShapeIds.length).toBe(s.created)
      expect(quick.shapes).toBe(plugin.shapes)
      expect(quick.r.error?.type).toBe(plugin.r.error?.type)
      if (!s.success) expect(plugin.r.error?.type).toBeTruthy()
      if (s.errorType) expect(plugin.r.error.type).toBe(s.errorType)
    })
  }

  it('FR-7.1: a script using penpot fails cleanly on quickjs with a hint to use api.*', async () => {
    const { r, shapes } = await runOn('quickjs', 'const b = penpot.createBoard();\nreturn b.id')
    expect(r.success).toBe(false)
    expect(r.engine).toBe('quickjs')
    expect(shapes).toBe(0)
    expect(r.createdShapeIds).toEqual([])
    expect(typeof r.error.type).toBe('string')
    expect(`${r.error.message} ${r.error.hint}`).toMatch(/api\./)
  })
})
