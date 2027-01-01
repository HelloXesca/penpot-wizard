import { describe, it, expect, afterEach, vi } from 'vitest'
import { configureLayoutWait, savedRaw, waitForLayout } from '../layoutWait'

afterEach(() => {
  configureLayoutWait({ refs: {} })
  vi.unstubAllGlobals()
})

describe('waitForLayout', () => {
  it('SRS-15 FR-1.6: waitForLayout uses the configured timer when the global one is gone', async () => {
    const hostSet = globalThis.setTimeout.bind(globalThis)
    const hostClear = globalThis.clearTimeout.bind(globalThis)
    const set = vi.fn(hostSet)
    const clear = vi.fn(hostClear)
    configureLayoutWait({ refs: { setTimeout: set, clearTimeout: clear } })
    vi.stubGlobal('setTimeout', undefined)
    vi.stubGlobal('clearTimeout', undefined)
    const slow = { waitForLayoutUpdate: () => new Promise((r) => hostSet(r, 10)) }
    expect(await waitForLayout(200, slow)).toBe('ok')
    expect(set).toHaveBeenCalledTimes(1)
    expect(clear).toHaveBeenCalledTimes(1)
    expect(await waitForLayout(10, { waitForLayoutUpdate: () => new Promise(() => {}) })).toBe('timeout')
  })
})

describe('savedRaw', () => {
  it.each([
    ['ok', () => Promise.resolve()],
    ['rolled', () => Promise.reject(new Error('Change rolled back'))],
    ['timeout', () => Promise.reject(new Error('Timeout'))],
    ['timeout', () => new Promise(() => {})],
    ['error', () => Promise.reject(new Error('no'))],
    ['missing', undefined],
  ])('SRS-36 FR-1.2: answers %s', async (said, waitForSave) => {
    expect(await savedRaw(10, { waitForSave })).toBe(said)
  })
})
