// @covers SRS-21 AC-12 (FR-8.3)
import { describe, it, expect, vi, afterEach } from 'vitest'
import { observeVisibleRows } from '../rowVisibility'

afterEach(() => vi.unstubAllGlobals())

describe('SRS-21 AC-12 row visibility', () => {
  it('SRS-21 AC-12 without IntersectionObserver every rendered row is visible', () => {
    vi.stubGlobal('IntersectionObserver', undefined)
    const onChange = vi.fn()
    observeVisibleRows({ root: null, elements: new Map([['a', {}], ['b', {}]]), onChange })
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith(['a', 'b'])
  })

  const setup = () => {
    const made = []
    class FakeIO {
      constructor(cb, opts) { this.cb = cb; this.opts = opts; this.observed = []; this.disconnected = false; made.push(this) }
      observe(el) { this.observed.push(el) }
      disconnect() { this.disconnected = true }
    }
    vi.stubGlobal('IntersectionObserver', FakeIO)
    return made
  }

  it('SRS-21 AC-12 with IntersectionObserver only intersecting rows are reported, in row order', () => {
    const made = setup()
    const a = {}, b = {}, c = {}
    const onChange = vi.fn()
    observeVisibleRows({ root: null, elements: new Map([['a', a], ['b', b], ['c', c]]), onChange })
    expect(onChange).toHaveBeenLastCalledWith([])
    const io = made[0]
    expect(io.opts).toMatchObject({ rootMargin: '24px 0px', threshold: 0 })
    expect(io.observed).toEqual([a, b, c])
    io.cb([{ target: c, isIntersecting: true }, { target: a, isIntersecting: true }])
    expect(onChange).toHaveBeenLastCalledWith(['a', 'c'])
    io.cb([{ target: a, isIntersecting: false }])
    expect(onChange).toHaveBeenLastCalledWith(['c'])
  })

  it('SRS-21 AC-12 stop disconnects and silences later callbacks', () => {
    const made = setup()
    const a = {}
    const onChange = vi.fn()
    const stop = observeVisibleRows({ root: null, elements: new Map([['a', a]]), onChange })
    stop()
    expect(made[0].disconnected).toBe(true)
    const n = onChange.mock.calls.length
    made[0].cb([{ target: a, isIntersecting: true }])
    expect(onChange).toHaveBeenCalledTimes(n)
  })
})
