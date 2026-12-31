// SRS-34 FR-4.1, FR-4.2, FR-4.5: the draw gate with hand-driven clocks.
// @covers SRS-34 FR-4.1 FR-4.2 FR-4.5
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createDrawGate, drawInterval } from '../streamUpdates.js'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

/** A gate whose draws take `cost.ms` of the fake clock. */
function gate({ canDraw } = {}) {
  const cost = { ms: 0 }
  const drawn = []
  let extra = 0
  const g = createDrawGate({
    draw: (text) => { drawn.push({ text, at: Date.now() + extra }); extra += cost.ms },
    ...(canDraw ? { canDraw } : {}),
    now: () => Date.now() + extra,
  })
  return { g, cost, drawn, texts: () => drawn.map((d) => d.text) }
}

describe('SRS-34 AC-6: drawInterval (FR-4.1)', () => {
  it.each([[0, 50], [10, 50], [25, 50], [40, 80], [250, 500], [300, 500], [NaN, 50], [undefined, 50], [-5, 50]])(
    'last draw %s ms -> %s ms', (last, want) => { expect(drawInterval(last)).toBe(want) },
  )
})

describe('SRS-34 AC-6: createDrawGate', () => {
  it('draws the first piece at once and the newest of the next ones after the interval (FR-4.1, FR-4.2)', () => {
    const { g, texts } = gate()
    for (let i = 1; i <= 10; i += 1) g.push('x'.repeat(i))
    expect(texts()).toEqual(['x'])
    vi.advanceTimersByTime(49)
    expect(texts()).toEqual(['x'])
    vi.advanceTimersByTime(1)
    expect(texts()).toEqual(['x', 'x'.repeat(10)])
  })

  it('stops the timer when idle, and draws at once after a pause', () => {
    const { g, texts } = gate()
    g.push('a')
    vi.advanceTimersByTime(200)
    expect(vi.getTimerCount()).toBe(0)
    g.push('ab')
    expect(texts()).toEqual(['a', 'ab'])
  })

  it.each([[120, 240], [400, 500]])('a draw of %s ms makes the interval %s ms', (ms, interval) => {
    const { g, cost, texts } = gate()
    cost.ms = ms
    g.push('a')
    vi.advanceTimersByTime(0) // the draw is measured in the next task
    g.push('ab')
    vi.advanceTimersByTime(interval - 1)
    expect(texts()).toEqual(['a'])
    vi.advanceTimersByTime(1)
    expect(texts()).toEqual(['a', 'ab'])
  })

  it('flush draws what waits once, and never the same text twice', () => {
    const { g, texts } = gate()
    g.push('a')
    g.flush()
    g.push('ab')
    g.flush()
    g.flush()
    vi.runAllTimers()
    expect(texts()).toEqual(['a', 'ab'])
  })

  it('a flush starts the interval again, so the next draw is a whole interval later', () => {
    const { g, texts } = gate()
    g.push('a')
    vi.advanceTimersByTime(40)
    g.push('ab')
    g.flush()
    g.push('abc')
    vi.advanceTimersByTime(49)
    expect(texts()).toEqual(['a', 'ab'])
    vi.advanceTimersByTime(1)
    expect(texts()).toEqual(['a', 'ab', 'abc'])
  })

  it('close draws what waits, and nothing is drawn after it (FR-4.5)', () => {
    const callbacks = []
    const drawn = []
    const g = createDrawGate({
      draw: (t) => drawn.push(t),
      setTimer: (fn) => callbacks.push(fn),
      clearTimer: () => {},
      afterDraw: (fn) => callbacks.push(fn),
      now: () => 0,
    })
    g.push('a')
    g.push('ab')
    g.close()
    expect(drawn).toEqual(['a', 'ab'])
    callbacks.forEach((fn) => fn()) // stray timer and a late measurement
    g.push('abc')
    g.flush()
    g.close()
    expect(drawn).toEqual(['a', 'ab'])
  })

  it('canDraw false draws nothing and does not throw', () => {
    const { g, texts } = gate({ canDraw: () => false })
    g.push('a')
    g.push('ab')
    vi.runAllTimers()
    g.close()
    expect(texts()).toEqual([])
  })
})
