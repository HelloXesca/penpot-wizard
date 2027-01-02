// WP-1.7 run-script orchestrator (SRS-3 FR-1.3, FR-1.4, FR-4.5, FR-6.1, FR-7.3, NFR-4, NFR-6,
// AC-6, AC-8, AC-9).
// Quint mapping (specs/quint/srs3_code_mode.qnt):
//   - runningHasUndo / oneUndoPerScript : "mutex" tests: engine.run calls never overlap, so at
//                                         most one undo block is open; a waiter waits its turn (SRS-34 FR-8.4).
//   - fallbackIsClean                   : "rejected scripts never reach the plugin" and
//                                         "EngineUnavailable" tests: hostCalls == 0, no undo block.
//   - failureReportsOps                 : "failure reports ops and created IDs" tests: every failed,
//                                         aborted or timed-out result carries stats.ops and createdShapeIds.
//   - ledgerComplete                    : created IDs are passed through (deduplicated, capped at 200
//                                         for the model) and stats.createdCount keeps the full count.
//   - capRespected                      : limits sent to the engine are the clamped ones.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { z } from 'zod'
import { runScript, createMutex, withScriptQueue, shapeLogs, shapeResultValue } from '../runScript'
import { ERROR_TYPES } from '../errorFormat'
import { DEFAULT_LIMITS, LIMIT_BOUNDS } from '../config'
import { createFakePenpot } from '../testing/fakePenpotApi'
import { createScriptRunner } from '@/plugin/script/scriptRunner'
import { allowTurnWrites, beginCutWait, stopHeldWrites } from '@/stores/fileChangeStore'
import {
  normalizeScriptOutput, formatStats, getFallbackNotice, isAborted, truncateResult, truncateLogs, buildCodeFrame,
} from '@/components/Chat/ChatMessages/ToolCallDetails/scriptCallHelpers'

const okOutcome = (extra = {}) => ({
  ok: true, result: { n: 1 }, logs: ['[log] hi'], ops: 1, opsSucceeded: 1, createdShapeIds: ['s1'],
  undo: { grouped: true, rolledBack: false }, saved: true, durationMs: 7, ...extra,
})

function fakeEngine(id = 'plugin', run = async () => okOutcome(), probe = async () => ({ ok: true })) {
  return { id, prepareMode: id === 'quickjs' ? 'lint' : 'instrument', probe: vi.fn(probe), run: vi.fn(run) }
}

const deps = (extra = {}) => ({ mutex: createMutex(), debug: () => {}, ...extra })

/** Assert the result matches the UI contract (scriptCallHelpers) and plan 4.3. */
function expectConforms(r) {
  expect(typeof r.success).toBe('boolean')
  expect(['plugin', 'quickjs']).toContain(r.engine)
  expect(Array.isArray(r.logs)).toBe(true)
  r.logs.forEach((l) => expect(typeof l).toBe('string'))
  expect(Array.isArray(r.createdShapeIds)).toBe(true)
  expect(r.createdShapeIds.length).toBeLessThanOrEqual(200)
  expect(r.stats).toEqual(expect.objectContaining({ durationMs: expect.any(Number), ops: expect.any(Number), createdCount: expect.any(Number) }))
  expect(r.undo).toEqual(expect.objectContaining({ grouped: expect.any(Boolean), rolledBack: expect.any(Boolean) }))
  if (!r.success) {
    expect(ERROR_TYPES).toContain(r.error.type)
    expect(typeof r.error.message).toBe('string')
    expect(typeof r.error.hint).toBe('string')
    expect(r.error).not.toHaveProperty('stack')
    expect(r.error).not.toHaveProperty('rawPosition')
  }
  expect(() => JSON.stringify(r)).not.toThrow()
  // the UI helpers render it without exceptions
  const out = normalizeScriptOutput(r)
  expect(out).not.toBeNull()
  expect(out.success).toBe(r.success)
  expect(() => {
    formatStats(out)
    getFallbackNotice(out)
    isAborted(out)
    truncateResult(out.result)
    truncateLogs(out.logs)
    buildCodeFrame('a\nb', out.error?.line, out.error?.column)
  }).not.toThrow()
  // the generic { success, message, payload } wrapper and a JSON string are accepted too
  expect(normalizeScriptOutput(JSON.stringify(r)).success).toBe(r.success)
  return out
}

describe('runScript: success and result shaping (FR-1.3)', () => {
  it('returns the plan 4.3 shape and conforms to the UI contract', async () => {
    const engine = fakeEngine()
    const r = await runScript({ code: 'return 1', toolCallId: 'tc1', deps: deps({ engines: [engine] }) })
    expect(r).toEqual({
      success: true, engine: 'plugin', result: { n: 1 }, logs: ['[log] hi'], createdShapeIds: ['s1'],
      stats: { durationMs: 7, ops: 1, opsSucceeded: 1, createdCount: 1 },
      undo: { grouped: true, rolledBack: false }, saved: true,
    })
    expectConforms(r)
    const args = engine.run.mock.calls[0][0]
    expect(args.runId).toBe('tc1')
    expect(args.prepared.guardParams).toEqual(['__pwChk'])
    expect(args.onError).toBe('keep')
  })

  it('truncates a big result to { truncated, bytes, preview } (maxResultBytes 16K)', async () => {
    const big = { items: Array.from({ length: 5000 }, (_, i) => `item-${i}`) }
    const r = await runScript({ code: 'return 1', deps: deps({ engines: [fakeEngine('plugin', async () => okOutcome({ result: big }))] }) })
    expect(r.result.truncated).toBe(true)
    expect(r.result.bytes).toBe(JSON.stringify(big).length)
    expect(r.result.preview.length).toBeLessThanOrEqual(2048)
    expect(truncateResult(r.result).truncated).toBe(true)
    expectConforms(r)
    expect(shapeResultValue('x'.repeat(300), 256)).toMatchObject({ truncated: true, bytes: 302 })
    expect(shapeResultValue({ a: 1 }, 256)).toEqual({ a: 1 })
  })

  it('caps logs by lines and bytes with a final note', async () => {
    const many = Array.from({ length: 500 }, (_, i) => `[log] line ${i}`)
    const r = await runScript({ code: 'return 1', deps: deps({ engines: [fakeEngine('plugin', async () => okOutcome({ logs: many }))] }) })
    expect(r.logs).toHaveLength(201)
    expect(r.logs.at(-1)).toBe('[truncated] 300 more log line(s) omitted')
    const byBytes = shapeLogs(['x'.repeat(600), 'y'.repeat(600)], { maxLogLines: 200, maxLogBytes: 1000 })
    expect(byBytes).toEqual(['x'.repeat(600), '[truncated] 1 more log line(s) omitted'])
    expect(shapeLogs(['z'.repeat(5000)], { maxLogLines: 5, maxLogBytes: 8192 })[0]).toHaveLength(1006)
    expectConforms(r)
  })

  it('dedupes and caps createdShapeIds at 200, createdCount keeps the total (Quint ledgerComplete)', async () => {
    const ids = Array.from({ length: 250 }, (_, i) => `id-${i}`)
    const r = await runScript({ code: 'return 1', deps: deps({ engines: [fakeEngine('plugin', async () => okOutcome({ createdShapeIds: [...ids, 'id-0'], createdCount: 260 }))] }) })
    expect(r.createdShapeIds).toHaveLength(200)
    expect(r.stats.createdCount).toBe(260)
  })

  it('passes clamped limits to the engine (Quint capRespected) and forces surface api on quickjs', async () => {
    const engine = fakeEngine('quickjs')
    await runScript({ code: 'return await api.x()', agentCodeMode: { engine: 'quickjs', surface: 'both', limits: { maxOps: 1e9 } }, deps: deps({ engines: [engine] }) })
    const args = engine.run.mock.calls[0][0]
    expect(args.limits.maxOps).toBe(LIMIT_BOUNDS.maxOps[1])
    expect(args.surface).toBe('api')
    expect(args.prepared.mode).toBe('lint')
  })

  it('logs stats to the dev sink (NFR-4)', async () => {
    const debug = vi.fn()
    await runScript({ code: 'return 1', toolCallId: 't', deps: deps({ engines: [fakeEngine()], debug }) })
    expect(debug).toHaveBeenCalledTimes(1)
    expect(debug.mock.calls[0][0]).toMatchObject({ toolCallId: 't', engine: 'plugin', success: true, ops: 1, durationMs: 7, tokensSavedEstimate: expect.any(Number) })
  })
})

describe('runScript: rejected scripts never reach the plugin (Quint fallbackIsClean)', () => {
  const sendStub = () => vi.fn(async (type) => (type === 'SCRIPT_CAPS'
    ? { success: true, payload: { evaluator: 'function' } }
    : { success: true, payload: okOutcome() }))

  it.each([
    ['syntax error', 'const = 1', 'SyntaxError', undefined],
    ['forbidden identifier', 'const x = 1\nreturn fetch("x")', 'ScriptRejected', 'no-forbidden-identifier'],
    ['import', 'import x from "y"', 'ScriptRejected', 'no-import'],
    ['constructor access', '({}).constructor', 'ScriptRejected', 'no-constructor-access'],
  ])('%s', async (_name, code, type, rule) => {
    const send = sendStub()
    const r = await runScript({ code, deps: deps({ sendMessageToPlugin: send }) })
    expect(r.success).toBe(false)
    expect(r.error.type).toBe(type)
    if (rule) expect(r.error.rule).toBe(rule)
    expect(r.error.line).toBeGreaterThanOrEqual(1)
    expect(r.error.codeFrame).toContain('>')
    expect(r.stats.ops).toBe(0)
    expect(r.undo).toEqual({ grouped: false, rolledBack: false })
    expect(send.mock.calls.map((c) => c[0])).not.toContain('SCRIPT_RUN')
    expectConforms(r)
  })

  it('oversized code is rejected before the mutex and the probe', async () => {
    const send = sendStub()
    const r = await runScript({ code: 'x'.repeat(2000), agentCodeMode: { limits: { maxCodeBytes: 1024 } }, deps: deps({ sendMessageToPlugin: send }) })
    expect(r.error).toMatchObject({ type: 'ScriptRejected', rule: 'code-too-large' })
    expect(send).not.toHaveBeenCalled()
  })

  it('surface mismatch is rejected before the engine', async () => {
    const engine = fakeEngine()
    const r = await runScript({ code: 'penpot.createRectangle()', agentCodeMode: { surface: 'api' }, deps: deps({ engines: [engine] }) })
    expect(r.error).toMatchObject({ type: 'ScriptRejected', rule: 'surface-no-penpot' })
    const r2 = await runScript({ code: 'await api.x()', agentCodeMode: { surface: 'penpot' }, deps: deps({ engines: [engine] }) })
    expect(r2.error.rule).toBe('surface-no-api')
    expect(engine.run).not.toHaveBeenCalled()
  })

  it('no engine available -> EngineUnavailable with classic-tools hint and no SCRIPT_RUN (AC-9)', async () => {
    const send = vi.fn(async () => ({ success: true, payload: { evaluator: 'none' } }))
    const r = await runScript({ code: 'return 1', deps: deps({ sendMessageToPlugin: send }) })
    expect(r.error.type).toBe('EngineUnavailable')
    expect(r.error.hint).toMatch(/classic tools/)
    expect(send.mock.calls.map((c) => c[0])).toEqual(['SCRIPT_CAPS'])
    expectConforms(r)
  })

  it('auto falls back to quickjs and reports fallback {from,to,reason}', async () => {
    const plugin = fakeEngine('plugin', undefined, async () => ({ ok: false, reason: 'no evaluator' }))
    const quickjs = fakeEngine('quickjs')
    const r = await runScript({ code: 'return 1', deps: deps({ engines: [plugin, quickjs] }) })
    expect(r.engine).toBe('quickjs')
    expect(r.fallback).toEqual({ from: 'plugin', to: 'quickjs', reason: 'no evaluator' })
    expect(plugin.run).not.toHaveBeenCalled()
    expect(getFallbackNotice(expectConforms(r))).toContain('plugin to quickjs')
  })
})

describe('runScript: failures report ops, IDs and position (Quint failureReportsOps, AC-6)', () => {
  it('maps a runtime error to the model line with frame, hint and created IDs', async () => {
    const code = 'const a = 1\nconst b = penpot.createRectangle()\nb.nope()\nreturn a'
    const engine = fakeEngine('plugin', async () => ({
      ok: false, logs: [], ops: 3, opsSucceeded: 3, createdShapeIds: ['a', 'b', 'c'],
      undo: { grouped: true, rolledBack: false }, durationMs: 4,
      error: { name: 'ScriptError', originalName: 'TypeError', message: 'b.nope is not a function', line: 3, column: 99, stack: 'TypeError: secret\n at <anonymous>:5:3', code: 'X' },
    }))
    const r = await runScript({ code, deps: deps({ engines: [engine] }) })
    expect(r.success).toBe(false)
    expect(r.error).toMatchObject({ type: 'ScriptError', message: 'TypeError: b.nope is not a function', line: 3 })
    expect(r.error.codeFrame).toContain('> 3 | b.nope()')
    expect(r.stats.ops).toBe(3)
    expect(r.createdShapeIds).toEqual(['a', 'b', 'c'])
    expectConforms(r)
  })

  it('remaps rawPosition through prepareScript edits for an exact column', async () => {
    const code = 'for (let i = 0; i < 2; i++) { x.y() }'
    const engine = fakeEngine('plugin', async ({ prepared }) => {
      const col = prepared.source.indexOf('x.y') + 1 + '"use strict"; return (async () => {'.length
      return { ok: false, logs: [], ops: 0, opsSucceeded: 0, createdShapeIds: [], undo: { grouped: true, rolledBack: false }, durationMs: 1,
        error: { name: 'ScriptError', originalName: 'ReferenceError', message: 'x is not defined', line: 1, column: 999, rawPosition: { line: 3, column: col } } }
    })
    const r = await runScript({ code, deps: deps({ engines: [engine] }) })
    expect(r.error).toMatchObject({ line: 1, column: code.indexOf('x.y') + 1 })
  })

  it('timeout without reply: Timeout, undo.grouped false, ops reported', async () => {
    const send = vi.fn(async (type) => {
      if (type === 'SCRIPT_CAPS') return { success: true, payload: { evaluator: 'function' } }
      throw new Error('Plugin did not respond')
    })
    const r = await runScript({ code: 'return 1', deps: deps({ sendMessageToPlugin: send }) })
    expect(r.error.type).toBe('Timeout')
    expect(r.undo.grouped).toBe(false)
    expect(r.stats.ops).toBe(0)
    expectConforms(r)
  })

  it('every engine error type is formatted with a hint', async () => {
    for (const name of ['ApiValidationError', 'ApiCallError', 'PermissionError', 'LoopBudgetExceeded', 'SyncSliceExceeded', 'Timeout', 'MemoryLimit', 'LimitExceeded', 'Aborted', 'Busy']) {
      const engine = fakeEngine('plugin', async () => ({ ok: false, error: { name, message: `PW_X: ${name}` }, logs: [], ops: 2, opsSucceeded: 1, createdShapeIds: ['q'], undo: { grouped: true, rolledBack: false }, durationMs: 1 }))
      const r = await runScript({ code: 'return 1', deps: deps({ engines: [engine] }) })
      expect(r.error.type).toBe(name)
      expect(r.error.message).toBe(name)
      expect(r.stats).toMatchObject({ ops: 2, opsSucceeded: 1 })
      expectConforms(r)
    }
  })
})

describe('runScript: abort (FR-4.5, AC-8)', () => {
  it('abort during the run sends exactly one SCRIPT_ABORT and reports completed ops', async () => {
    let finish
    const types = []
    const send = vi.fn(async (type) => {
      types.push(type)
      if (type === 'SCRIPT_CAPS') return { success: true, payload: { evaluator: 'function' } }
      if (type === 'SCRIPT_RUN') return new Promise((r) => { finish = r })
      if (type === 'SCRIPT_ABORT') {
        finish({ success: false, payload: { ok: false, error: { name: 'Aborted', message: 'PW_ABORTED: aborted by the user' }, logs: [], ops: 4, opsSucceeded: 4, createdShapeIds: ['1', '2', '3', '4'], undo: { grouped: true, rolledBack: false }, durationMs: 9 } })
        return { success: true, payload: { known: true } }
      }
      return {}
    })
    const ac = new AbortController()
    const p = runScript({ code: 'return 1', signal: ac.signal, deps: deps({ sendMessageToPlugin: send }) })
    await vi.waitFor(() => expect(types).toContain('SCRIPT_RUN'))
    ac.abort()
    const r = await p
    expect(types.filter((t) => t === 'SCRIPT_ABORT')).toHaveLength(1)
    expect(r.error.type).toBe('Aborted')
    expect(r.stats.ops).toBe(4)
    expect(isAborted(expectConforms(r))).toBe(true)
  })

  it('already aborted: nothing is sent', async () => {
    const send = vi.fn()
    const ac = new AbortController()
    ac.abort()
    const r = await runScript({ code: 'return 1', signal: ac.signal, deps: deps({ sendMessageToPlugin: send }) })
    expect(r.error.type).toBe('Aborted')
    expect(send).not.toHaveBeenCalled()
  })
})

describe('runScript: UI mutex (Quint runningHasUndo, oneUndoPerScript)', () => {
  afterEach(() => vi.useRealTimers())

  it('two concurrent calls are serialised: engine.run never overlaps', async () => {
    let active = 0
    let maxActive = 0
    const engine = fakeEngine('plugin', async () => {
      active += 1
      maxActive = Math.max(maxActive, active)
      await new Promise((r) => setTimeout(r, 20))
      active -= 1
      return okOutcome()
    })
    const d = deps({ engines: [engine] })
    const [a, b] = await Promise.all([runScript({ code: 'return 1', deps: d }), runScript({ code: 'return 2', deps: d })])
    expect(a.success && b.success).toBe(true)
    expect(engine.run).toHaveBeenCalledTimes(2)
    expect(maxActive).toBe(1)
  })

  it('queued calls run in FIFO order when the lock is released within 5 s', async () => {
    vi.useFakeTimers()
    let releaseFirst
    let call = 0
    const engine = fakeEngine('plugin', async () => {
      call += 1
      if (call === 1) await new Promise((r) => { releaseFirst = r })
      return okOutcome()
    })
    const d = deps({ engines: [engine] })
    const first = runScript({ code: 'return 1', deps: d })
    await vi.advanceTimersByTimeAsync(0)
    const second = runScript({ code: 'return 2', deps: d })
    await vi.advanceTimersByTimeAsync(1000)
    const third = runScript({ code: 'return 3', deps: d })
    await vi.advanceTimersByTimeAsync(3000) // second waited 4 s
    releaseFirst()
    await vi.advanceTimersByTimeAsync(0)
    expect((await first).success).toBe(true)
    expect((await second).success).toBe(true) // got the lock before its 5 s ran out
    await vi.advanceTimersByTimeAsync(0)
    expect((await third).success).toBe(true)
    expect(engine.run).toHaveBeenCalledTimes(3)
  })

  it('AC-15: a script that waits 60 s still runs, in the order it arrived', async () => {
    vi.useFakeTimers()
    let releaseFirst
    const codes = []
    const engine = fakeEngine('plugin', async (req) => {
      codes.push(req.code)
      if (codes.length === 1) await new Promise((r) => { releaseFirst = r })
      return okOutcome()
    })
    const d = deps({ engines: [engine] })
    const calls = ['return 1', 'return 2', 'return 3'].map((code) => runScript({ code, deps: d }))
    await vi.advanceTimersByTimeAsync(60_000)
    expect(engine.run).toHaveBeenCalledTimes(1)
    releaseFirst()
    await vi.advanceTimersByTimeAsync(0)
    const results = await Promise.all(calls)
    expect(results.map((r) => r.success)).toEqual([true, true, true])
    expect(codes).toEqual(['return 1', 'return 2', 'return 3'])
    expect(d.mutex.locked()).toBe(false)
  })

  it('AC-15: a waiting script leaves the queue on abort and the next one runs', async () => {
    vi.useFakeTimers()
    let releaseFirst
    const codes = []
    const engine = fakeEngine('plugin', async (req) => {
      codes.push(req.code)
      if (codes.length === 1) await new Promise((r) => { releaseFirst = r })
      return okOutcome()
    })
    const d = deps({ engines: [engine] })
    const first = runScript({ code: 'return 1', deps: d })
    await vi.advanceTimersByTimeAsync(0)
    const ac = new AbortController()
    const second = runScript({ code: 'return 2', signal: ac.signal, deps: d })
    const third = runScript({ code: 'return 3', deps: d })
    await vi.advanceTimersByTimeAsync(10_000)
    ac.abort()
    expect((await second).error.type).toBe('Aborted')
    releaseFirst()
    await vi.advanceTimersByTimeAsync(0)
    expect((await first).success).toBe(true)
    expect((await third).success).toBe(true)
    expect(codes).toEqual(['return 1', 'return 3'])
  })

  it('AC-15: each script ahead ends by its own time limit, so the wait ends', async () => {
    vi.useFakeTimers()
    const engine = fakeEngine('plugin', (req) => new Promise((r) => {
      setTimeout(() => r({ ok: false, error: { name: 'Timeout', message: 'too slow' } }), req.limits.timeoutMs)
    }))
    const d = deps({ engines: [engine] })
    const calls = [1, 2, 3].map(() => runScript({ code: 'return 1', deps: d }))
    await vi.advanceTimersByTimeAsync(3 * DEFAULT_LIMITS.timeoutMs)
    expect((await Promise.all(calls)).map((r) => r.error.type)).toEqual(['Timeout', 'Timeout', 'Timeout'])
    expect(d.mutex.locked()).toBe(false)
  })

  it('AC-16: a script stopped while the engine loads gives the queue back', async () => {
    const ac = new AbortController()
    const engine = fakeEngine('plugin', undefined, () => new Promise(() => {}))
    const d = deps({ engines: [engine] })
    const call = runScript({ code: 'return 1', signal: ac.signal, deps: d })
    await new Promise((r) => setTimeout(r))
    ac.abort()
    expect((await call).error.type).toBe('Aborted')
    expect(d.mutex.locked()).toBe(false)
    expect(engine.run).not.toHaveBeenCalled()
  })

  it('AC-16: a signal already aborted when the engine is picked gives the queue back', async () => {
    const ac = new AbortController()
    const engine = fakeEngine('plugin', undefined, () => new Promise(() => {}))
    const d = deps({ engines: [engine] })
    const mutex = { ...d.mutex, acquire: async (s) => { const release = await d.mutex.acquire(s); ac.abort(); return release } }
    const call = await runScript({ code: 'return 1', signal: ac.signal, deps: { ...d, mutex } })
    expect(call.error.type).toBe('Aborted')
    expect(d.mutex.locked()).toBe(false)
  })

  it('createMutex with waitMs still answers busy', async () => {
    vi.useFakeTimers()
    const m = createMutex({ waitMs: 5000 })
    const d = deps({ mutex: m, engines: [fakeEngine()] })
    const release = await m.acquire()
    const call = runScript({ code: 'return 1', deps: d })
    await vi.advanceTimersByTimeAsync(5000)
    const r = await call
    expect(r.error.type).toBe('Busy')
    expectConforms(r)
    release()
    expect(m.locked()).toBe(false)
  })

  it('withScriptQueue runs fn between two scripts and releases on throw', async () => {
    const order = []
    let releaseFirst
    const running = withScriptQueue(async () => {
      order.push('first starts')
      await new Promise((r) => { releaseFirst = r })
      order.push('first ends')
    })
    const failing = withScriptQueue(async () => { order.push('second'); throw new Error('boom') })
    const last = withScriptQueue(async () => { order.push('third'); return 3 })
    await Promise.resolve()
    await Promise.resolve()
    expect(order).toEqual(['first starts'])
    releaseFirst()
    await running
    await expect(failing).rejects.toThrow('boom')
    expect(await last).toBe(3)
    expect(order).toEqual(['first starts', 'first ends', 'second', 'third'])
    const ac = new AbortController()
    ac.abort()
    expect(await withScriptQueue(() => 'never', ac.signal)).toEqual({ aborted: true })
  })

  it('aborting a waiter removes it from the queue', async () => {
    const m = createMutex({ waitMs: 1000 })
    const rel = await m.acquire()
    const ac = new AbortController()
    const w = m.acquire(ac.signal)
    expect(m.pending()).toBe(1)
    ac.abort()
    expect(await w).toBe('aborted')
    expect(m.pending()).toBe(0)
    rel()
    rel() // idempotent
    expect(m.locked()).toBe(false)
  })
})

describe('runScript: never throws', () => {
  const boom = () => { throw new Error('boom') }
  it.each([
    ['send throws synchronously', { sendMessageToPlugin: boom }],
    ['engine.run throws', { engines: [fakeEngine('plugin', boom)] }],
    ['engine.probe throws', { engines: [fakeEngine('plugin', undefined, boom)] }],
    ['engine returns garbage', { engines: [fakeEngine('plugin', async () => 'garbage')] }],
    ['prepareScript throws a non-error', { engines: [fakeEngine()], prepareScript: () => { throw 'nope' } }],
    ['mutex throws', { engines: [fakeEngine()], mutex: { acquire: boom } }],
    ['now throws', { engines: [fakeEngine()], now: boom }],
    ['debug throws', { engines: [fakeEngine()], debug: boom }],
    ['registry.select throws', { registry: { select: boom } }],
  ])('%s', async (_name, extra) => {
    const r = await runScript({ code: 'return 1', deps: { mutex: createMutex(), debug: () => {}, ...extra } })
    expectConforms(r)
  })

  it('handles missing arguments', async () => {
    expectConforms(await runScript())
    expectConforms(await runScript({ code: 42, deps: null }))
  })
})

// ---------------------------------------------------------------------------
// Integration with the real WP-1.6 plugin runner (fake penpot, real prepareScript,
// real `new Function` evaluator): proves normalizeOutcome matches scriptRunner.js.

describe('runScript + real scriptRunner (WP-1.6 alignment)', () => {
  let saved
  let fake
  beforeEach(() => {
    saved = globalThis.penpot
    fake = createFakePenpot()
    globalThis.penpot = fake.penpot
  })
  afterEach(() => { globalThis.penpot = saved })

  const tools = [{
    id: 'create-rectangle',
    createsShapes: ['shape'],
    inputSchema: z.object({ width: z.number().positive() }),
    function: async ({ width }) => {
      const r = globalThis.penpot.createRectangle()
      r.resize(width, width)
      return { success: true, message: 'ok', payload: { shape: { id: r.id } } }
    },
  }]

  function bridge() {
    const runner = createScriptRunner({ tools })
    const sent = []
    const send = async (type, payload) => {
      sent.push(type)
      if (type === 'SCRIPT_CAPS') return { success: true, payload: { evaluator: 'function' } }
      if (type === 'SCRIPT_RUN') return runner.handleScriptRun(payload)
      if (type === 'SCRIPT_ABORT') return runner.handleScriptAbort(payload)
      return { success: false, payload: {} }
    }
    return { send, sent }
  }
  const limits = { timeoutMs: 2000, maxSyncSliceMs: 300 }

  it('success: result, logs, IDs, one undo step', async () => {
    const { send } = bridge()
    const r = await runScript({
      code: 'const a = penpot.createRectangle()\nconst b = await api.createRectangle({ width: 5 })\nconsole.log("ok")\nreturn [a.id, b.shape.id]',
      agentCodeMode: { limits }, deps: deps({ sendMessageToPlugin: send }),
    })
    expect(r.success).toBe(true)
    expect(r.result).toEqual(r.createdShapeIds)
    expect(r.logs).toEqual(['[log] ok'])
    expect(r.stats).toMatchObject({ ops: 2, opsSucceeded: 2, createdCount: 2 })
    expect(r.undo).toEqual({ grouped: true, rolledBack: false })
    expect(formatStats(expectConforms(r))).toContain('one undo step')
  })

  it('runtime TypeError: model line, exact column, frame, did-you-mean, created IDs', async () => {
    const { send } = bridge()
    const code = 'const a = penpot.createRectangle()\n\nawait api.createRectangel({ width: 1 })'
    const r = await runScript({ code, agentCodeMode: { limits }, deps: deps({ sendMessageToPlugin: send, apiFnNames: ['createRectangle'] }) })
    expect(r.success).toBe(false)
    expect(r.error.type).toBe('ScriptError')
    expect(r.error.message).toMatch(/^TypeError: /)
    expect(r.error.line).toBe(3)
    expect(r.error.codeFrame).toContain('> 3 | await api.createRectangel')
    expect(r.error.hint).toMatch(/Did you mean api\.createRectangle\?/)
    expect(r.createdShapeIds).toHaveLength(1)
    expect(r.stats.ops).toBe(1)
    expectConforms(r)
  })

  it('api validation error carries call.issues', async () => {
    const { send } = bridge()
    const r = await runScript({ code: 'await api.createRectangle({ width: -1 })', agentCodeMode: { limits }, deps: deps({ sendMessageToPlugin: send }) })
    expect(r.error.type).toBe('ApiValidationError')
    expect(r.error.call.fn).toBe('createRectangle')
    expect(r.error.call.issues[0].path).toBe('width')
    expectConforms(r)
  })

  it('infinite loop: LoopBudgetExceeded or SyncSliceExceeded, message without PW_ code, rollback reported', async () => {
    const { send } = bridge()
    const r = await runScript({
      code: 'penpot.createRectangle()\nwhile (true) {}', onError: 'rollback',
      agentCodeMode: { limits: { ...limits, maxIterations: 10_000 } }, deps: deps({ sendMessageToPlugin: send }),
    })
    expect(['LoopBudgetExceeded', 'SyncSliceExceeded']).toContain(r.error.type)
    expect(r.error.message).not.toMatch(/PW_/)
    expect(r.undo.rolledBack).toBe(true)
    expectConforms(r)
  })

  it('abort between awaits: Aborted, exactly one SCRIPT_ABORT', async () => {
    const { send, sent } = bridge()
    const ac = new AbortController()
    const p = runScript({
      code: 'for (let i = 0; i < 100; i++) { penpot.createRectangle(); await utils.sleep(20) }',
      signal: ac.signal, agentCodeMode: { limits }, deps: deps({ sendMessageToPlugin: send }),
    })
    await new Promise((r) => setTimeout(r, 70))
    ac.abort()
    const r = await p
    expect(r.error.type).toBe('Aborted')
    expect(sent.filter((t) => t === 'SCRIPT_ABORT')).toHaveLength(1)
    expect(r.stats.ops).toBeGreaterThan(0)
    expect(r.stats.ops).toBeLessThan(100)
    expectConforms(r)
  })
})

describe('SRS-37 FR-5.3: a script after a cut run', () => {
  afterEach(() => {
    allowTurnWrites()
    vi.useRealTimers()
  })
  const start = (engine, extra = {}) => runScript({ code: 'return 1', deps: { engines: [engine], debug() {} }, ...extra })

  it('reaches the engine only when the wait is over, with its full limit', async () => {
    vi.useFakeTimers()
    const engine = fakeEngine()
    beginCutWait(10000)
    const done = start(engine, { agentCodeMode: { engine: 'plugin' } })
    await vi.advanceTimersByTimeAsync(9999)
    expect(engine.run).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect((await done).success).toBe(true)
    expect(engine.run.mock.calls[0][0].limits.timeoutMs).toBe(DEFAULT_LIMITS.timeoutMs)
  })

  it.each([['Stop', () => stopHeldWrites()], ['an abort', (c) => c.abort()]])('%s during the wait cancels it before it starts', async (_, stop) => {
    vi.useFakeTimers()
    const engine = fakeEngine()
    const controller = new AbortController()
    beginCutWait(10000)
    const done = start(engine, { signal: controller.signal })
    stop(controller)
    const result = await done
    expect(result.error).toMatchObject({ type: 'Aborted', message: 'The script was cancelled before it started.' })
    await vi.advanceTimersByTimeAsync(20000)
    expect(engine.run).not.toHaveBeenCalled()
  })
})
