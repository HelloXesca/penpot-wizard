// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { PURE_UTILS as u, createScriptUtils, MAX_UTIL_ITEMS } from '../scriptUtils'

describe('PURE_UTILS', () => {
  it('range', () => {
    expect(u.range(3)).toEqual([0, 1, 2])
    expect(u.range(2, 5)).toEqual([2, 3, 4])
    expect(u.range(0, 10, 4)).toEqual([0, 4, 8])
    expect(u.range(3, 0, -1)).toEqual([3, 2, 1])
    expect(u.range(5, 2)).toEqual([])
    expect(() => u.range(0, 1, 0)).toThrow(/step/)
    expect(() => u.range(MAX_UTIL_ITEMS + 1)).toThrow(/at most/)
    expect(() => u.range('x')).toThrow(TypeError)
  })
  it('chunk, clamp, lerp', () => {
    expect(u.chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]])
    expect(() => u.chunk([1], 0)).toThrow()
    expect(u.clamp(5, 0, 3)).toBe(3)
    expect(u.clamp(-1, 0, 3)).toBe(0)
    expect(u.lerp(0, 10, 0.25)).toBe(2.5)
  })
  it('colours', () => {
    expect(u.hexToRgb('#ff8000')).toEqual({ r: 255, g: 128, b: 0 })
    expect(u.hexToRgb('#f80')).toEqual({ r: 255, g: 136, b: 0 })
    expect(() => u.hexToRgb('red')).toThrow(/invalid hex/)
    expect(u.rgbToHex(255, 128, 0)).toBe('#ff8000')
    expect(u.rgbToHex({ r: 300, g: -5, b: 15.6 })).toBe('#ff0010')
    expect(u.lighten('#000000', 0.5)).toBe('#808080')
    expect(u.darken('#ffffff', 1)).toBe('#000000')
    expect(u.lighten('#123456', 0)).toBe('#123456')
  })
  it('grid', () => {
    const g = u.grid({ count: 5, columns: 2, cellWidth: 10, cellHeight: 20, gap: 5, x: 100, y: 50 })
    expect(g).toHaveLength(5)
    expect(g[3]).toEqual({ index: 3, row: 1, col: 1, x: 115, y: 75, width: 10, height: 20 })
    expect(u.grid({ rows: 2, columns: 3, cellWidth: 1, cellHeight: 1 })).toHaveLength(6)
    expect(() => u.grid({ columns: 2, cellWidth: 1, cellHeight: 1 })).toThrow(/count or rows/)
  })
})

describe('createScriptUtils', () => {
  const timers = () => {
    const pending = new Map()
    let id = 0
    return {
      pending,
      schedule: (fn, ms) => { id += 1; pending.set(id, { fn, ms }); return id },
      cancel: (h) => pending.delete(h),
      fire: () => { for (const [k, t] of [...pending]) { pending.delete(k); t.fn() } },
    }
  }

  it('sleep clamps to maxSleepMs and resolves through the private timer', async () => {
    const t = timers()
    const { utils } = createScriptUtils({ maxSleepMs: 100, schedule: t.schedule, cancel: t.cancel })
    const p = utils.sleep(1e9)
    expect([...t.pending.values()][0].ms).toBe(100)
    t.fire()
    await expect(p).resolves.toBeUndefined()
    utils.yield()
    expect([...t.pending.values()][0].ms).toBe(0)
  })

  it('no timer after the run ended; a late timer never resumes; dispose cancels', async () => {
    const t = timers()
    let live = true
    const ctl = createScriptUtils({ schedule: t.schedule, cancel: t.cancel, isLive: () => live })
    let resumed = false
    ctl.utils.sleep(10).then(() => { resumed = true })
    live = false
    t.fire()
    await new Promise((r) => setTimeout(r, 5))
    expect(resumed).toBe(false)
    await expect(ctl.utils.sleep(1)).rejects.toMatchObject({ name: 'Aborted', code: 'PW_RUN_ENDED' })
    expect(t.pending.size).toBe(0)

    live = true
    const ctl2 = createScriptUtils({ schedule: t.schedule, cancel: t.cancel, isLive: () => live })
    ctl2.utils.sleep(10)
    expect(ctl2.pendingCount()).toBe(1)
    ctl2.dispose()
    expect(t.pending.size).toBe(0)
    await expect(ctl2.utils.sleep(1)).rejects.toThrow(/ended/)
  })

  it('tick is called while generating many items', () => {
    let ticks = 0
    const { utils } = createScriptUtils({ schedule: () => 0, tick: () => { ticks += 1 } })
    utils.range(5000)
    expect(ticks).toBe(4)
  })

  it('requires a private schedule reference', () => {
    expect(() => createScriptUtils({})).toThrow(/schedule/)
  })
})
