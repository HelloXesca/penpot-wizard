// SRS-36 FR-1.1, FR-1.5: the lock in the browser (AC-2).
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { clearBrowserLock, endedRuns, holdTab, pushEnded, readBrowserLock, tabLive, writeBrowserLock } from '../moveLockStorage.js'

const lock = { v: 5, run: 'move-1', units: [] }
beforeEach(() => { localStorage.clear(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('SRS-36 the lock in the browser', () => {
  it('is stored per file and removed', () => {
    expect(writeBrowserLock('f1', lock, { s: { g: null, kids: [] } })).toBe(true)
    expect(readBrowserLock('f1')).toMatchObject({ run: 'move-1', rest: { s: { g: null, kids: [] } } })
    expect(readBrowserLock('f2')).toBeNull()
    clearBrowserLock('f1')
    expect(readBrowserLock('f1')).toBeNull()
  })

  it('AC-2: on a full storage it is stored without the places, and a second failure throws nothing', () => {
    const real = localStorage.setItem.bind(localStorage)
    const set = vi.spyOn(localStorage, 'setItem').mockImplementationOnce(() => { throw new Error('quota') }).mockImplementation(real)
    expect(writeBrowserLock('f1', lock, { s: {} })).toBe(true)
    expect(readBrowserLock('f1').rest).toBeUndefined()
    set.mockImplementation(() => { throw new Error('quota') })
    expect(writeBrowserLock('f1', lock, {})).toBe(false)
    expect(() => pushEnded('move-2')).not.toThrow()
  })

  it('AC-2: an entry that cannot be read is no lock', () => {
    localStorage.setItem('ds_move_lock_f1', '{')
    localStorage.setItem('ds_move_ended', '{')
    expect([readBrowserLock('f1'), endedRuns()]).toEqual([null, []])
  })

  it('FR-1.5: the last 20 runs that ended are kept', () => {
    for (let i = 1; i <= 21; i += 1) pushEnded(`move-${i}`)
    expect(endedRuns()).toHaveLength(20)
    expect(endedRuns()[0]).toBe('move-2')
  })

  it('without Web Locks a tab counts as maybe running; with them only while it holds the lock', async () => {
    vi.stubGlobal('navigator', {})
    holdTab('f1')()
    expect(await tabLive('f1')).toBe(true)
    const held = new Set()
    vi.stubGlobal('navigator', {
      locks: {
        request: async (name, run) => { held.add(name); await run(); held.delete(name) },
        query: async () => ({ held: [...held].map((name) => ({ name })) }),
      },
    })
    const release = holdTab('f1')
    expect(await tabLive('f1')).toBe(true)
    release()
    await new Promise((r) => setTimeout(r, 0))
    expect(await tabLive('f1')).toBe(false)
  })
})
