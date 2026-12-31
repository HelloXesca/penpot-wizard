import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { timeScriptRun, takeScriptTimings, peekScriptTimings } from '../scriptTimings.js'
import { runScript, createMutex } from '@/codeMode/runScript'

const engine = (run) => ({
  id: 'plugin', prepareMode: 'instrument', probe: async () => ({ ok: true }),
  run: async () => { await run?.(); return { ok: true, result: { n: 1 }, logs: [], createdShapeIds: ['s1'] } },
})
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const args = (queue, run, extra = {}) => ({ code: 'return 1', deps: { mutex: queue, engines: [engine(run)], debug: () => {} }, ...extra })
const timed = (a, mutex = createMutex()) => timeScriptRun(runScript, mutex, a)

beforeEach(() => { vi.useFakeTimers(); takeScriptTimings() })
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs() })

describe('SRS-34 script times', () => {
  it('SRS-34 AC-1: a script that waits for another reports its waiting and its running time', async () => {
    const queue = createMutex()
    const first = timed(args(queue, () => sleep(1000), { toolCallId: 't1' }))
    const second = timed(args(queue, () => sleep(200), { toolCallId: 't2' }))
    await vi.advanceTimersByTimeAsync(1200)
    await Promise.all([first, second])
    expect(takeScriptTimings()).toEqual([
      { toolCallId: 't1', waitMs: 0, runMs: 1000, codeChars: 8, ok: true, errorType: null },
      { toolCallId: 't2', waitMs: 1000, runMs: 200, codeChars: 8, ok: true, errorType: null },
    ])
    expect(peekScriptTimings()).toEqual([])
  })

  it('SRS-34 AC-1: a refused script reports the wait and no running time', async () => {
    const queue = createMutex({ waitMs: 5000 })
    const first = timed(args(queue, () => sleep(9000)))
    const busy = timed(args(queue))
    const stop = new AbortController()
    const aborted = timed(args(queue, undefined, { signal: stop.signal }))
    await vi.advanceTimersByTimeAsync(100)
    stop.abort()
    await vi.advanceTimersByTimeAsync(9000)
    await Promise.all([first, busy, aborted])
    const byError = Object.fromEntries(takeScriptTimings().map((r) => [r.errorType, r]))
    expect(byError.Busy).toMatchObject({ toolCallId: null, waitMs: 5000, runMs: 0, ok: false })
    expect(byError.Aborted).toMatchObject({ waitMs: 100, runMs: 0 })
  })

  it('SRS-34 AC-1: a script record holds no code', async () => {
    await timed({ ...args(createMutex()), code: 'return "secret-words"' })
    await timed({ deps: { debug: () => {} } })
    const records = takeScriptTimings()
    expect(JSON.stringify(records)).not.toContain('secret-words')
    expect(records[1]).toMatchObject({ codeChars: 0, waitMs: 0, runMs: 0, errorType: 'SyntaxError' })
  })

  it('SRS-34 AC-1: timing never changes the result of the script', async () => {
    const plain = await runScript(args(createMutex()))
    const shared = createMutex()
    const measured = await timeScriptRun(runScript, shared, { code: 'return 1', deps: { engines: [engine()], debug: () => {} } })
    expect({ ...measured, stats: null }).toEqual({ ...plain, stats: null })
    expect(shared.locked()).toBe(false)
    const throwingClock = () => { throw new Error('no clock') }
    const core = vi.fn(async (a) => { await a.deps.mutex.acquire().catch(() => {}); return { success: true } })
    await expect(timeScriptRun(core, createMutex(), {}, throwingClock)).resolves.toEqual({ success: true })
    expect(core).toHaveBeenCalledTimes(1)
  })

  it('SRS-34 AC-1: only the e2e build times a script', async () => {
    await runScript(args(createMutex()))
    expect(peekScriptTimings()).toEqual([])
    vi.stubEnv('MODE', 'e2e')
    await runScript(args(createMutex()))
    expect(takeScriptTimings()).toHaveLength(1)
  })
})
