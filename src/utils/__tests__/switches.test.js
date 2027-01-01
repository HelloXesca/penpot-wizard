// Part 6.16: one list of build switches, and each reader follows its line.
// @covers SRS-25 AC-11, SRS-34 FR-8.1
import { describe, it, expect, vi, afterEach } from 'vitest'
import { SWITCHES } from '../switches'

const readers = async (on) => {
  vi.resetModules()
  vi.doMock('../switches.js', () => ({
    SWITCHES: Object.fromEntries(Object.keys(SWITCHES).map((key) => [key, on])),
  }))
  return {
    relocation: (await import('../relocationSwitch')).relocationBuilt(),
    buildScreens: (await import('../screenBuild')).BUILD_SCREENS_AGENT_IDS.length > 0,
    fastEdits: (await import('../fastEditSwitch')).fastEditsBuilt(),
  }
}

afterEach(() => vi.doUnmock('../switches.js'))

describe('SRS-25 AC-11 the list of switches', () => {
  it('holds only true or false', () => {
    for (const [key, value] of Object.entries(SWITCHES)) expect(typeof value, key).toBe('boolean')
  })

  it.each([false, true])('every reader follows its line: %s', async (on) => {
    expect(await readers(on)).toEqual({ relocation: on, buildScreens: on, fastEdits: on })
  })
})
