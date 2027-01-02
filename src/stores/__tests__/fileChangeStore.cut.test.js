// SRS-37 FR-5.3, AC-6: writes wait after a cut run. FR-5.5, AC-14: "not saved yet".
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

let store
const load = async () => {
  vi.resetModules()
  store = await import('../fileChangeStore')
}
const pass = (ms) => vi.advanceTimersByTimeAsync(ms)

beforeEach(async () => {
  vi.useFakeTimers()
  await load()
})
afterEach(() => {
  vi.useRealTimers()
  window.history.replaceState(null, '', '/')
})

describe('SRS-37 FR-5.3: the wait after a cut run', () => {
  it('holds writes for the time given and names a multiple of 5 seconds', async () => {
    store.beginCutWait(12000)
    expect(store.$cutWait.get()).toBe(15)
    expect(store.writesHeld()).toBe(true)
    let went
    store.holdWrite().then((go) => { went = go })
    await pass(11999)
    expect(went).toBeUndefined()
    await pass(1)
    expect(went).toBe(true)
    expect(store.$cutWait.get()).toBe(0)
    expect(store.writesHeld()).toBe(false)
    expect(await store.holdWrite()).toBe(true)
  })

  it('Stop and an aborted signal drop what waits, and the wait goes on', async () => {
    store.beginCutWait(12000)
    const controller = new AbortController()
    const aborted = store.holdWrite(controller.signal)
    controller.abort()
    expect(await aborted).toBe(false)
    expect(await store.holdWrite(controller.signal)).toBe(false)
    const stopped = store.holdWrite()
    store.stopHeldWrites()
    expect(await stopped).toBe(false)
    expect(store.writesHeld()).toBe(true)
  })

  it('after a Stop a write of the turn that starts late is refused, a write of the panel waits', async () => {
    const { requestUserStop, resetUserStop } = await import('../streamingMessageStore')
    store.beginCutWait(12000)
    requestUserStop()
    expect(await store.holdWrite()).toBe(false)
    const panel = store.holdWrite(undefined, true)
    await pass(12000)
    expect(await panel).toBe(true)
    // the wait is over: nothing is refused
    expect(await store.holdWrite()).toBe(true)
    await load()
    store.beginCutWait(12000)
    const streaming = await import('../streamingMessageStore')
    streaming.requestUserStop()
    streaming.resetUserStop() // a new message
    const next = store.holdWrite()
    await pass(12000)
    expect(await next).toBe(true)
    resetUserStop()
  })

  it('a Stop of the user drops a held write', async () => {
    const { requestUserStop } = await import('../streamingMessageStore')
    store.beginCutWait(12000)
    const held = store.holdWrite()
    requestUserStop()
    expect(await held).toBe(false)
  })

  it.each([[-5, 0], [NaN, 0], ['x', 0], [null, 0], [99999, 25]])('%s is read as a wait of %i s at most', async (ms, seconds) => {
    store.beginCutWait(ms)
    expect(store.$cutWait.get()).toBe(seconds)
    await pass(25000)
    expect(store.writesHeld()).toBe(false)
  })

  it('a panel opened with ?cut= starts held', async () => {
    window.history.replaceState(null, '', '/?theme=dark&cut=8000')
    await load()
    expect(store.$cutWait.get()).toBe(10)
    await pass(8000)
    expect(store.writesHeld()).toBe(false)
  })
})

describe('SRS-37 FR-5.5: "not saved yet"', () => {
  const write = async (ms) => {
    const end = store.beginFileChange()
    await pass(ms)
    end()
  }
  const unsaved = () => store.$unsaved.get()

  it('a run of 9 s never shows', async () => {
    await write(9000)
    await pass(30000)
    expect(unsaved()).toBe(false)
  })

  it('a run of 11 s shows at 10 s and goes 4 s after its end', async () => {
    const end = store.beginFileChange()
    await pass(9999)
    expect(unsaved()).toBe(false)
    await pass(1)
    expect(unsaved()).toBe(true)
    await pass(1000)
    end()
    await pass(3999)
    expect(unsaved()).toBe(true)
    await pass(1)
    expect(unsaved()).toBe(false)
  })

  it('runs with gaps of 2 s count as one, from the first start', async () => {
    await write(4000)
    await pass(2000)
    const end = store.beginFileChange()
    await pass(3999)
    expect(unsaved()).toBe(false)
    await pass(1)
    expect(unsaved()).toBe(true)
    end()
  })

  it('10 s that end inside a short gap show with the next write, not before', async () => {
    await write(8500)
    await pass(2500) // 11 s
    expect(unsaved()).toBe(false)
    const end = store.beginFileChange()
    expect(unsaved()).toBe(true)
    end()
    await pass(4000)
    expect(unsaved()).toBe(false)
  })

  it('five runs of 4 s with pauses of 3.5 s never show', async () => {
    for (let i = 0; i < 5; i += 1) {
      await write(4000)
      await pass(3500)
      expect(unsaved()).toBe(false)
    }
  })

  it('a new run after a gap of 3.5 s takes the old line away, and shows again after 10 s', async () => {
    await write(11000)
    await pass(3500)
    expect(unsaved()).toBe(true)
    const end = store.beginFileChange()
    expect(unsaved()).toBe(false)
    await pass(10000)
    expect(unsaved()).toBe(true)
    end()
    await pass(4000)
    expect(unsaved()).toBe(false)
  })

  it('the undo block of the plugin counts as writing too', async () => {
    const say = (held) => window.dispatchEvent(new MessageEvent('message', { data: { type: 'UNDO_HELD', payload: { held } } }))
    say(true)
    await pass(10000)
    expect(unsaved()).toBe(true)
    say(false)
    await pass(4000)
    expect(unsaved()).toBe(false)
  })
})
