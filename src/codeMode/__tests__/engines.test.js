// WP-1.7 engine selection and plugin engine (SRS-3 FR-4.5, FR-7.3, AC-8, AC-9).
// Quint mapping (specs/quint/srs3_code_mode.qnt):
//   - fallbackIsClean  : "selection matrix" tests: when no engine is usable the result is
//                        EngineUnavailable and the plugin never receives SCRIPT_RUN (hostCalls == 0).
//   - failureReportsOps: "abort" / "no reply" tests: aborted and timed-out runs still report
//                        ops (0 when unknown) and undo.grouped false when the plugin never answered.
//   - runningHasUndo   : abort sends exactly one SCRIPT_ABORT (one run, one close request).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createEngineRegistry } from '../engines/selectEngine'
import { createPluginEngine, normalizeOutcome } from '../engines/pluginEngine'
import { $codeModeStatus, resetCodeModeStatus } from '../status'
import { prepareScript } from '../prepareScript'
import { resolveLimits } from '../config'

const fakeEngine = (id, probe = { ok: true }) => ({
  id,
  probe: vi.fn(async () => (probe instanceof Error ? Promise.reject(probe) : probe)),
  run: vi.fn(async () => ({ ok: true, logs: [], ops: 0, opsSucceeded: 0, createdShapeIds: [], undo: { grouped: true, rolledBack: false }, durationMs: 1 })),
})

beforeEach(() => resetCodeModeStatus())

describe('selectEngine: selection matrix (Quint fallbackIsClean)', () => {
  const cases = [
    // pref, plugin probe, quickjs (undefined = not registered), expected engine | null, fallback?
    ['auto', true, undefined, 'plugin', false],
    ['auto', true, true, 'plugin', false],
    ['auto', false, true, 'quickjs', true],
    ['auto', false, false, null, false],
    ['auto', false, undefined, null, false],
    ['plugin', true, true, 'plugin', false],
    ['plugin', false, true, null, false],
    ['quickjs', true, true, 'quickjs', false],
    ['quickjs', true, undefined, null, false],
    ['quickjs', true, false, null, false],
    ['nonsense', true, undefined, 'plugin', false],
  ]
  it.each(cases)('pref=%s plugin=%s quickjs=%s -> %s', async (pref, pluginOk, quickjsOk, expected, fallback) => {
    const reg = createEngineRegistry()
    reg.register(fakeEngine('plugin', pluginOk ? { ok: true } : { ok: false, reason: 'no evaluator' }))
    if (quickjsOk !== undefined) reg.register(fakeEngine('quickjs', quickjsOk ? { ok: true } : { ok: false, reason: 'wasm blocked' }))
    const sel = await reg.select(pref)
    if (expected === null) {
      expect(sel.ok).toBe(false)
      expect(sel.error.type).toBe('EngineUnavailable')
    } else {
      expect(sel.ok).toBe(true)
      expect(sel.engine.id).toBe(expected)
      if (fallback) expect(sel.fallback).toEqual({ from: 'plugin', to: 'quickjs', reason: 'no evaluator' })
      else expect(sel.fallback).toBeUndefined()
    }
  })

  it('records probes and fallbacks in $codeModeStatus (FR-7.3 notice)', async () => {
    const reg = createEngineRegistry()
    reg.register(fakeEngine('plugin', { ok: false, reason: 'no evaluator' }))
    await reg.select('auto')
    const s = $codeModeStatus.get()
    expect(s.available).toBe(false)
    expect(s.engines.plugin).toMatchObject({ ok: false, reason: 'no evaluator' })
    expect(s.lastFallback).toMatchObject({ from: 'plugin', to: 'classic' })
  })

  it('caches ok probes; retries failed probes after PROBE_RETRY_MS; a throwing probe is a failure', async () => {
    let t = 0
    const reg = createEngineRegistry({ now: () => t, retryMs: 1000 })
    const ok = fakeEngine('plugin')
    reg.register(ok)
    await reg.select('plugin')
    await reg.select('plugin')
    expect(ok.probe).toHaveBeenCalledTimes(1)
    reg.invalidate('plugin')
    await reg.select('plugin')
    expect(ok.probe).toHaveBeenCalledTimes(2)

    const reg2 = createEngineRegistry({ now: () => t, retryMs: 1000 })
    const bad = fakeEngine('plugin', new Error('boom'))
    reg2.register(bad)
    expect((await reg2.select('plugin')).error.message).toContain('boom')
    await reg2.select('plugin')
    expect(bad.probe).toHaveBeenCalledTimes(1)
    t = 1001
    await reg2.select('plugin')
    expect(bad.probe).toHaveBeenCalledTimes(2)
  })

  it('registerEngine validates the engine shape and returns an unregister function', () => {
    const reg = createEngineRegistry()
    expect(() => reg.register({ id: 'x' })).toThrow(TypeError)
    const off = reg.register(fakeEngine('quickjs'))
    expect(reg.ids()).toEqual(['quickjs'])
    off()
    expect(reg.ids()).toEqual([])
  })
})

// ---------------------------------------------------------------------------

function stubSend(handlers = {}) {
  const calls = []
  const send = vi.fn((type, payload, opts) => {
    calls.push({ type, payload, opts })
    if (handlers[type]) return handlers[type](payload, opts)
    if (type === 'SCRIPT_CAPS') return Promise.resolve({ success: true, message: 'caps', payload: { evaluator: 'function', fetchRemoved: true } })
    if (type === 'SCRIPT_ABORT') return Promise.resolve({ success: true, payload: { known: true } })
    return Promise.resolve({ success: false, message: 'unhandled', payload: {} })
  })
  return { send, calls, count: (type) => calls.filter((c) => c.type === type).length }
}

const limits = resolveLimits({ timeoutMs: 2000, maxSyncSliceMs: 500 })
const prepared = prepareScript('return 1')

describe('pluginEngine.probe', () => {
  it('ok when evaluator != none; reasons otherwise', async () => {
    expect((await createPluginEngine({ send: stubSend().send }).probe()).ok).toBe(true)
    const none = stubSend({ SCRIPT_CAPS: async () => ({ success: true, payload: { evaluator: 'none' } }) })
    expect(await createPluginEngine({ send: none.send }).probe()).toMatchObject({ ok: false, reason: 'the plugin has no script evaluator' })
    const standalone = stubSend({ SCRIPT_CAPS: async () => ({ success: true, payload: { pluginUnavailable: true } }) })
    expect((await createPluginEngine({ send: standalone.send }).probe()).ok).toBe(false)
    const thrown = stubSend({ SCRIPT_CAPS: async () => { throw new Error('closed') } })
    expect(await createPluginEngine({ send: thrown.send }).probe()).toEqual({ ok: false, reason: 'closed' })
  })

  it('refuses the plugin engine when the realm does not tame the evaluation constructor (PYA VULN-018)', async () => {
    const untamed = stubSend({ SCRIPT_CAPS: async () => ({ success: true, payload: { evaluator: 'function', ctorTamed: false } }) })
    expect(await createPluginEngine({ send: untamed.send }).probe()).toMatchObject({ ok: false, reason: 'the plugin realm does not tame the evaluation constructor' })
    const tamed = stubSend({ SCRIPT_CAPS: async () => ({ success: true, payload: { evaluator: 'function', ctorTamed: true } }) })
    expect((await createPluginEngine({ send: tamed.send }).probe()).ok).toBe(true)
  })
})

describe('pluginEngine.run', () => {
  afterEach(() => vi.useRealTimers())

  it('sends SCRIPT_RUN with the plan 4.5 payload and timeoutMs = limits.timeoutMs + 45 s', async () => {
    const s = stubSend({ SCRIPT_RUN: async () => ({ success: true, payload: { ok: true, result: 1, logs: [], ops: 0, opsSucceeded: 0, createdShapeIds: [], undo: { grouped: true, rolledBack: false }, durationMs: 3 } }) })
    const out = await createPluginEngine({ send: s.send }).run({ runId: 'r1', prepared, limits, onError: 'rollback', surface: 'both', toolIds: ['a'] })
    expect(out).toMatchObject({ ok: true, result: 1, undo: { grouped: true } })
    const call = s.calls.find((c) => c.type === 'SCRIPT_RUN')
    expect(call.opts).toEqual({ timeoutMs: 2000 + 45000 })
    expect(call.payload).toMatchObject({ runId: 'r1', source: prepared.source, lineOffset: 2, guardParams: ['__pwChk'], onError: 'rollback', surface: 'both', toolIds: ['a'], limits })
  })

  it('abort sends exactly one SCRIPT_ABORT even when the signal fires twice (Quint runningHasUndo)', async () => {
    let finish
    const s = stubSend({
      SCRIPT_RUN: () => new Promise((r) => { finish = r }),
      SCRIPT_ABORT: async () => {
        finish({ success: false, payload: { ok: false, error: { name: 'Aborted', message: 'PW_ABORTED: aborted' }, logs: [], ops: 2, opsSucceeded: 2, createdShapeIds: ['a', 'b'], undo: { grouped: true, rolledBack: false }, durationMs: 5 } })
        return { success: true, payload: { known: true } }
      },
    })
    // a signal that ignores { once: true } and fires twice
    const listeners = []
    const signal = { aborted: false, addEventListener: (_t, fn) => listeners.push(fn), removeEventListener: () => {} }
    const p = createPluginEngine({ send: s.send }).run({ runId: 'r2', prepared, limits, surface: 'both', signal })
    await Promise.resolve()
    signal.aborted = true
    listeners.forEach((fn) => fn())
    listeners.forEach((fn) => fn())
    const out = await p
    expect(s.count('SCRIPT_ABORT')).toBe(1)
    expect(s.calls.find((c) => c.type === 'SCRIPT_ABORT').payload).toEqual({ runId: 'r2' })
    expect(out).toMatchObject({ ok: false, error: { name: 'Aborted' }, ops: 2, createdShapeIds: ['a', 'b'] })
  })

  it('already-aborted signal: no SCRIPT_RUN is sent', async () => {
    const s = stubSend()
    const ac = new AbortController()
    ac.abort()
    const out = await createPluginEngine({ send: s.send }).run({ runId: 'r', prepared, limits, signal: ac.signal })
    expect(out.error.name).toBe('Aborted')
    expect(s.count('SCRIPT_RUN')).toBe(0)
    expect(s.count('SCRIPT_ABORT')).toBe(0)
  })

  it('abort with a frozen plugin resolves Aborted after maxSyncSliceMs + grace (FR-4.5 promptly)', async () => {
    vi.useFakeTimers()
    const s = stubSend({ SCRIPT_RUN: () => new Promise(() => {}) })
    const ac = new AbortController()
    const p = createPluginEngine({ send: s.send }).run({ runId: 'r3', prepared, limits, signal: ac.signal })
    await vi.advanceTimersByTimeAsync(10)
    ac.abort()
    let settled = false
    p.then(() => { settled = true })
    await vi.advanceTimersByTimeAsync(limits.maxSyncSliceMs + 4000)
    expect(settled).toBe(false)
    await vi.advanceTimersByTimeAsync(1001)
    const out = await p
    expect(out).toMatchObject({ ok: false, error: { name: 'Aborted' }, undo: { grouped: false, rolledBack: false }, ops: 0 })
    expect(s.count('SCRIPT_ABORT')).toBe(1)
  })

  it('no reply (send rejects on timeout) -> Timeout with undo.grouped false (Quint failureReportsOps)', async () => {
    const s = stubSend({ SCRIPT_RUN: async () => { throw new Error('Plugin did not respond to SCRIPT_RUN within 47000 ms') } })
    const out = await createPluginEngine({ send: s.send }).run({ runId: 'r4', prepared, limits })
    expect(out).toMatchObject({ ok: false, error: { name: 'Timeout' }, undo: { grouped: false, rolledBack: false }, ops: 0, createdShapeIds: [] })
  })

  it('a reply without an outcome (plugin not wired, standalone mock) -> EngineUnavailable', () => {
    expect(normalizeOutcome({ success: false, message: 'Standalone mode', payload: { error: 'Script execution unavailable' } }).error)
      .toEqual({ name: 'EngineUnavailable', message: 'The plugin could not run the script (Script execution unavailable).' })
    expect(normalizeOutcome(undefined).error.name).toBe('EngineUnavailable')
  })
})
