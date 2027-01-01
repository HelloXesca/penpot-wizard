// SRS-25 §9.4: relocation is built and switched off.
import { describe, it, expect, afterEach, beforeAll, afterAll, vi } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

// the import cycle agentsStore, agentsTools, streaming, tools store does not resolve in a test
vi.mock('@/utils/streamingMessageUtils', () => ({}))
vi.mock('@/utils/agentUtils', () => ({ queryAgent: vi.fn() }))

const { relocationBuilt, setRelocationBuilt } = await import('../relocationSwitch')
const { probe } = await import('./relocationProbe')
const { SWITCHES } = await import('../switches')
const { BUILD_SCREENS_AGENT_IDS } = await import('../screenBuild')
const { CODE_MODE_AGENTS } = await import('@/codeMode/agentMode')
const { UI_HELPER_AGENT_IDS } = await import('@/codeMode/uiHelpers')
const { loadBuiltinSkill } = await import('@/skills/builtinSkills')
const { getToolById } = await import('@/stores/toolsStore')

afterEach(() => setRelocationBuilt(SWITCHES.relocation))

const SRC = join(process.cwd(), 'src')
const sources = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (name === '__tests__' || relative(SRC, path) === 'e2e') return []
    if (statSync(path).isDirectory()) return sources(path)
    return /\.(js|jsx|ts|tsx)$/.test(name) ? [path] : []
  })

const PLANNERS = ['penpot-wizard', 'web-projects-director', 'component-builder']
const BY_HAND = 'Move it into the home by hand.'
const words = (list) => list.split(' ')

describe('SRS-25 AC-11 the build switch of relocation', () => {
  it('AC-11: as shipped it is built as its switch says', () => {
    expect(relocationBuilt()).toBe(SWITCHES.relocation)
  })

  it('AC-11: it is on only for true', () => {
    setRelocationBuilt(false)
    for (const value of ['true', 1, {}, undefined]) {
      setRelocationBuilt(value)
      expect(relocationBuilt()).toBe(false)
    }
    setRelocationBuilt(true)
    expect(relocationBuilt()).toBe(true)
  })

  it('AC-11: nothing outside the tests and the E2E checks sets it', () => {
    const callers = sources(SRC).filter((f) => readFileSync(f, 'utf8').includes('setRelocationBuilt'))
    expect(callers.map((f) => relative(SRC, f))).toEqual(['utils/relocationSwitch.js'])
  })
})

describe('SRS-25 AC-11 what a user and an agent meet', () => {
  let off
  // the file is also that of the version without build-screens, scripts for the two agents and the
  // drawing helpers, which part 6.16 switches on
  const others = [BUILD_SCREENS_AGENT_IDS, CODE_MODE_AGENTS, UI_HELPER_AGENT_IDS]
  let listed
  beforeAll(async () => {
    setRelocationBuilt(false)
    listed = others.map((list) => list.splice(0))
    off = await probe()
  })
  afterAll(() => { others.forEach((list, i) => list.push(...listed[i])) })

  // The file holds what relocationProbe.js gives on origin/develop before SRS-25 parts 3 and 4: it was made there, not
  // on this code. A change of a prompt, a tool or a skill made on purpose updates it (vitest -u) while the switch exists.
  it('AC-11: with the switch off, tool ids, request texts, skills and the report are those of the version without relocation', async () => {
    await expect(`${JSON.stringify(off, null, 2)}\n`).toMatchFileSnapshot('./relocationOff.develop.json')
  })

  it('AC-11: with the switch on everything is there, and off again it is gone', async () => {
    setRelocationBuilt(true)
    const on = await probe()
    for (const [id, agent] of Object.entries(on.requests)) {
      expect(words(agent.tools).includes('plan-relocation'), id).toBe(PLANNERS.includes(id))
      expect(words(on.listed[id]).includes('plan-relocation'), id).toBe(PLANNERS.includes(id))
    }
    expect(getToolById('plan-relocation')).not.toBeNull()
    expect(on.toolsList).not.toBe(off.toolsList)
    expect(on.skills.some((s) => s.startsWith('design-system-relocation '))).toBe(true)
    expect((await loadBuiltinSkill('builtin:design-system-audit')).body).toContain('`plan-relocation`')
    expect(on.health.outside).toContain('Plan the move')
    expect(on.health.many).toContain('Plan the move')
    expect(on.health.fixes).not.toContain(BY_HAND)
    expect(on.health.mixed).toBe(true)

    setRelocationBuilt(false)
    expect(await probe()).toEqual(off)
    expect(getToolById('plan-relocation')).toBeNull()
    expect((await loadBuiltinSkill('builtin:design-system-audit')).body).not.toContain('Plan the move')
    await expect(loadBuiltinSkill('builtin:design-system-relocation')).rejects.toThrow()
  })
})
