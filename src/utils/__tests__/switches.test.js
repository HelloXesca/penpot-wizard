// Part 6.16: one list of build switches, and each reader follows its line.
// @covers SRS-25 AC-11, SRS-34 FR-5, FR-6.1, FR-8.1
import { describe, it, expect, vi, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { SWITCHES } from '../switches'
import { faultList } from '../../../scripts/checkRelease.js'

const all = (on) => Object.fromEntries(Object.keys(SWITCHES).map((key) => [key, on]))
const readers = async (switches) => {
  vi.resetModules()
  vi.doMock('../switches.js', () => ({ SWITCHES: switches }))
  return {
    relocation: (await import('../relocationSwitch')).relocationBuilt(),
    buildScreens: (await import('../screenBuild')).BUILD_SCREENS_AGENT_IDS.length > 0,
    fastEdits: (await import('../fastEditSwitch')).fastEditsBuilt(),
    fixNow: (await import('../fixNowSwitch')).fixNowBuilt(),
    scriptsComponentBuilder: (await import('../../codeMode/agentMode')).CODE_MODE_AGENTS.includes('component-builder'),
    scriptsModifier: (await import('../../codeMode/agentMode')).CODE_MODE_AGENTS.includes('modifier'),
    drawingHelpers: (await import('../../codeMode/uiHelpers')).UI_HELPER_AGENT_IDS.length > 0,
  }
}

afterEach(() => vi.doUnmock('../switches.js'))

describe('SRS-25 AC-11 the list of switches', () => {
  it('holds only true or false', () => {
    for (const [key, value] of Object.entries(SWITCHES)) expect(typeof value, key).toBe('boolean')
  })

  it.each([false, true])('every reader follows its line: %s', async (on) => {
    expect(await readers(all(on))).toEqual(all(on))
  })

  // FR-1.3: one line, one feature
  it.each(Object.keys(SWITCHES))('SRS-37 FR-1.3: %s off alone leaves the others on', async (key) => {
    expect(await readers({ ...all(true), [key]: false })).toEqual({ ...all(true), [key]: false })
  })
})

// the numbers of "SRS-37 faults: 1-13, 36." above each line of the switch file
const faultsOf = () => {
  const source = readFileSync('src/utils/switches.js', 'utf8')
  return Object.fromEntries(Array.from(source.matchAll(/\/\/ SRS-37 faults: ([\d, -]+)\.\n {2}(\w+):/g), ([, list, key]) => [
    key,
    list.split(', ').flatMap((part) => {
      const [from, to = from] = part.split('-').map(Number)
      return Array.from({ length: to - from + 1 }, (_, i) => from + i)
    }),
  ]))
}

describe('SRS-37 AC-1 the faults beside each switch', () => {
  it('SRS-37 AC-1, FR-1.2: every switch names faults, and each one is in SRS-37 §3', () => {
    const srs = readFileSync('.gluecharm/docs/srs/srs-37.md', 'utf8')
    const listed = Array.from(faultList(srs).matchAll(/^\| (\d+) \|/gm), (m) => Number(m[1]))
    const faults = faultsOf()
    expect(Object.keys(faults).sort()).toEqual(Object.keys(SWITCHES).sort())
    for (const [key, numbers] of Object.entries(faults)) {
      expect(numbers.length, key).toBeGreaterThan(0)
      for (const n of numbers) expect(listed, `${key}: ${n}`).toContain(n)
    }
  })
})
