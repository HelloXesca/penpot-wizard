import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { handleSrs34Probe, isSrs34Probe, SRS34_PROBE } from '../e2eSrs34Probe'

function fakePage(name = 'E2E-speed-1') {
  const page = { name, root: { children: [] } }
  page.add = (n = 'secret layer name', type = 'board') => {
    const shape = { name: n, type, remove() { page.root.children = page.root.children.filter((s) => s !== shape) } }
    page.root.children = [...page.root.children, shape]
  }
  return page
}
const timers = { setTimeout: (f, ms) => setTimeout(f, ms), clearTimeout: (id) => clearTimeout(id) }
const call = (type, page, payload) => handleSrs34Probe(type, payload, { currentPage: page }, Date.now, timers)

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('SRS-34 speed probe', () => {
  it('SRS-34 AC-1: the probe reports when the first shape appears', async () => {
    const page = fakePage()
    await call(SRS34_PROBE.WATCH, page)
    await vi.advanceTimersByTimeAsync(1000)
    page.add()
    await vi.advanceTimersByTimeAsync(5000)
    expect((await call(SRS34_PROBE.READ, page)).payload).toEqual({ count: 1, firstShapeAfterMs: 1050, watching: false, pageName: 'E2E-speed-1' })
  })

  it('SRS-34 AC-1: the probe reports null when nothing is drawn', async () => {
    const page = fakePage()
    page.add()
    await call(SRS34_PROBE.WATCH, page, { everyMs: 50, maxMs: 200 })
    await call(SRS34_PROBE.WATCH, page) // a new watch replaces the old one
    expect(vi.getTimerCount()).toBe(1)
    await vi.advanceTimersByTimeAsync(300)
    expect((await call(SRS34_PROBE.READ, page)).payload).toMatchObject({ count: 1, firstShapeAfterMs: null, watching: true })
    expect(vi.getTimerCount()).toBe(0)
    await call(SRS34_PROBE.WATCH, page, { everyMs: 50, maxMs: 200 })
    await vi.advanceTimersByTimeAsync(300)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('SRS-34 AC-1: the probe never clears a page that is not a speed page', async () => {
    const page = fakePage('Home')
    page.add()
    const refused = await call(SRS34_PROBE.CLEAR, page)
    expect(refused.success).toBe(false)
    expect(page.root.children).toHaveLength(1)
    const speed = fakePage('E2E-speed-2')
    speed.add()
    speed.add()
    expect((await call(SRS34_PROBE.CLEAR, speed)).payload).toEqual({ removed: 2 })
    expect(speed.root.children).toHaveLength(0)
  })

  it('SRS-34 AC-1: the probe says whether the board of A is on the page', async () => {
    const page = fakePage()
    page.add('1 Dashboard', 'rectangle')
    expect((await call(SRS34_PROBE.WATCH, page)).payload.hasBoardOfA).toBe(false)
    page.add('1 Dashboard', 'board')
    expect((await call(SRS34_PROBE.WATCH, page)).payload.hasBoardOfA).toBe(true)
    await call(SRS34_PROBE.READ, page)
  })

  it('SRS-34 AC-1: the probe replies with counts and a page name only', async () => {
    const page = fakePage()
    page.add()
    const replies = [await call(SRS34_PROBE.WATCH, page), await call(SRS34_PROBE.READ, page)]
    expect(JSON.stringify(replies)).not.toContain('secret layer name')
    expect(isSrs34Probe(SRS34_PROBE.READ)).toBe(true)
    expect(isSrs34Probe('E2E_SRS23_READ')).toBe(false)
    await expect(handleSrs34Probe(SRS34_PROBE.READ, {}, {}, Date.now, timers)).resolves.toMatchObject({ success: false })
  })
})
