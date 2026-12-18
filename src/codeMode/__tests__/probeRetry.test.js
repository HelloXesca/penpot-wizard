import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createProbeRetry, PROBE_RETRY_DELAYS_MS } from '../probeRetry.js'
import { createEngineRegistry } from '../engines/selectEngine.js'
import { $codeModeStatus, recordProbe, resetCodeModeStatus } from '../status.js'
import { resolveAgentToolset, FALLBACK_NOTICE } from '../agentMode.js'

const flush = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve()
}

describe('createProbeRetry', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('stops after a first success', async () => {
    const probe = vi.fn().mockResolvedValue({ ok: true })
    const r = createProbeRetry({ probe })
    r.start()
    await flush()
    expect(probe).toHaveBeenCalledTimes(1)
    expect(r.isRunning()).toBe(false)
    await vi.advanceTimersByTimeAsync(10 * 60_000)
    expect(probe).toHaveBeenCalledTimes(1)
  })

  it('retries a failure after 5 s, 15 s, then every 30 s until it succeeds', async () => {
    const results = [{ ok: false }, { ok: false }, { ok: false }, { ok: false }, { ok: true }]
    const probe = vi.fn(async () => results.shift())
    const r = createProbeRetry({ probe })
    r.start()
    await flush()
    expect(probe).toHaveBeenCalledTimes(1)
    expect(PROBE_RETRY_DELAYS_MS).toEqual([5_000, 15_000, 30_000])

    await vi.advanceTimersByTimeAsync(4_999)
    expect(probe).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(probe).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(15_000)
    expect(probe).toHaveBeenCalledTimes(3)
    await vi.advanceTimersByTimeAsync(30_000)
    expect(probe).toHaveBeenCalledTimes(4)
    await vi.advanceTimersByTimeAsync(30_000)
    expect(probe).toHaveBeenCalledTimes(5)
    expect(r.isRunning()).toBe(false)
    await vi.advanceTimersByTimeAsync(5 * 60_000)
    expect(probe).toHaveBeenCalledTimes(5)
  })

  it('a probe that throws or returns nothing counts as a failure and is retried', async () => {
    const probe = vi.fn()
      .mockRejectedValueOnce(new Error('import failed'))
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce({ ok: true })
    const r = createProbeRetry({ probe })
    r.start()
    await flush()
    await vi.advanceTimersByTimeAsync(5_000)
    await vi.advanceTimersByTimeAsync(15_000)
    expect(probe).toHaveBeenCalledTimes(3)
    expect(r.isRunning()).toBe(false)
  })

  it('start() while a loop runs does not start a second loop', async () => {
    const probe = vi.fn().mockResolvedValue({ ok: false })
    const r = createProbeRetry({ probe })
    r.start()
    r.start()
    await flush()
    r.start()
    expect(probe).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(5_000)
    expect(probe).toHaveBeenCalledTimes(2)
    r.stop()
  })

  it('stop() cancels the scheduled retry, also when called while a probe is in flight', async () => {
    let release
    const probe = vi.fn(() => new Promise((res) => { release = res }))
    const r = createProbeRetry({ probe })
    r.start()
    r.stop()
    release({ ok: false })
    await flush()
    await vi.advanceTimersByTimeAsync(5 * 60_000)
    expect(probe).toHaveBeenCalledTimes(1)
    expect(r.isRunning()).toBe(false)
  })

  it('rejects a missing probe function', () => {
    expect(() => createProbeRetry({})).toThrow(TypeError)
  })
})

describe('a failed first probe no longer leaves the fallback notice for good', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    resetCodeModeStatus()
  })
  afterEach(() => {
    vi.useRealTimers()
    resetCodeModeStatus()
  })

  it('plugin slow on the first probe, ready later: the agent gets the code tools and loses the notice', async () => {
    const answers = [{ ok: false, reason: 'timeout' }, { ok: true, caps: { evaluator: 'function' } }]
    const registry = createEngineRegistry({ onProbe: recordProbe })
    registry.register({ id: 'plugin', probe: async () => answers.shift(), run: async () => ({}) })
    const retry = createProbeRetry({
      probe: () => {
        registry.invalidate('plugin')
        return registry.probe('plugin')
      },
    })
    const agent = { id: 'a', executionMode: 'hybrid', toolIds: ['get-current-page'] }

    retry.start()
    await flush()
    let toolset = resolveAgentToolset(agent, { engineAvailable: $codeModeStatus.get().available })
    expect(toolset.notice).toBe(FALLBACK_NOTICE)
    expect(toolset.toolIds).not.toContain('run-script')

    await vi.advanceTimersByTimeAsync(5_000)
    expect($codeModeStatus.get().available).toBe(true)
    toolset = resolveAgentToolset(agent, { engineAvailable: $codeModeStatus.get().available })
    expect(toolset.notice).toBeUndefined()
    expect(toolset.toolIds).toContain('run-script')
    expect(retry.isRunning()).toBe(false)
  })
})
