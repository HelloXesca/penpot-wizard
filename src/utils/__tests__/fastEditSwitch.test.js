// SRS-34 FR-11: the build switch of fast edits.
import { describe, it, expect, afterEach, vi } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fastEditsBuilt, setFastEditsBuilt } from '../fastEditSwitch'
import { SWITCHES } from '../switches'
import { BACKGROUND_AGENT_ID } from '../usageLedger'
import { agentLabel } from '../usageLabels'

vi.mock('@/stores/agentsStore', () => ({ getAgentById: () => undefined }))

afterEach(() => setFastEditsBuilt(SWITCHES.fastEdits))

const SRC = join(process.cwd(), 'src')
const sources = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (name === '__tests__' || relative(SRC, path) === 'e2e') return []
    if (statSync(path).isDirectory()) return sources(path)
    return /\.(js|jsx|ts|tsx)$/.test(name) ? [path] : []
  })

describe('SRS-34 AC-24 the build switch of fast edits', () => {
  it('SRS-34 AC-24: as shipped they are built as their switch says', () => {
    expect(fastEditsBuilt()).toBe(SWITCHES.fastEdits)
  })

  it('SRS-34 AC-24: it is on only for true', () => {
    setFastEditsBuilt(false)
    for (const value of ['true', 1, {}, undefined]) {
      setFastEditsBuilt(value)
      expect(fastEditsBuilt()).toBe(false)
    }
    setFastEditsBuilt(true)
    expect(fastEditsBuilt()).toBe(true)
  })

  it('SRS-34 AC-24: nothing outside the tests and the E2E checks sets it', () => {
    const callers = sources(SRC).filter((f) => readFileSync(f, 'utf8').includes('setFastEditsBuilt'))
    expect(callers.map((f) => relative(SRC, f))).toEqual(['utils/fastEditSwitch.js'])
  })
})

describe('SRS-34 AC-24 the cost list', () => {
  it('SRS-34 AC-24: Background names fast edits only when they are built', () => {
    setFastEditsBuilt(false)
    expect(agentLabel(BACKGROUND_AGENT_ID)).toBe('Background (titles, images, design judge)')
    setFastEditsBuilt(true)
    expect(agentLabel(BACKGROUND_AGENT_ID)).toBe('Background (titles, images, design judge, fast edits)')
  })
})
