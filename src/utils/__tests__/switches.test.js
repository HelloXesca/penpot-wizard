// Part 6.16: one list of build switches, and each reader follows its line.
// @covers SRS-25 AC-11, SRS-34 FR-8.1
import { describe, it, expect, vi, afterEach } from 'vitest'
import { SWITCHES } from '../switches'

const all = (on) => Object.fromEntries(Object.keys(SWITCHES).map((key) => [key, on]))
const readers = async (switches) => {
  vi.resetModules()
  vi.doMock('../switches.js', () => ({ SWITCHES: switches }))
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
    expect(await readers(all(on))).toEqual({ relocation: on, buildScreens: on, fastEdits: on })
  })

  // FR-1.3: one line, one feature
  it.each(['relocation', 'buildScreens', 'fastEdits'])('SRS-37 FR-1.3: %s off alone leaves the others on', async (key) => {
    expect(await readers({ ...all(true), [key]: false })).toEqual({ relocation: true, buildScreens: true, fastEdits: true, [key]: false })
  })
})
