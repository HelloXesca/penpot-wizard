// SRS-34 FR-8.1, NFR-6: who has build-screens, with the real tools and agents.
// @covers SRS-34 FR-8.1
import { installStorage } from '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
// first: the tool modules and the stores import each other; the app reaches them through the tools store
import { $userSelectableTools } from '@/stores/toolsStore'
import { buildAgentRuntime } from '@/stores/agentsStore'
import { agents } from '@/assets/agents/agents'
import { BUILD_SCREENS_AGENT_IDS, BUILD_SCREENS_ID, BUILD_SCREENS_INSTRUCTIONS } from '@/utils/screenBuild'
import { SWITCHES } from '@/utils/switches'

beforeAll(() => { installStorage() })

const holders = () => agents.filter((a) => BUILD_SCREENS_ID in buildAgentRuntime(a, { engineAvailable: true }).tools)

const TURNS_ON = ['web-projects-director', 'penpot-wizard']
const runtimes = () => agents.map((a) => buildAgentRuntime(a, { engineAvailable: true }))

describe('SRS-34 FR-8.1: build-screens switched off', () => {
  let shipped
  beforeAll(() => { shipped = BUILD_SCREENS_AGENT_IDS.splice(0) })
  afterAll(() => { BUILD_SCREENS_AGENT_IDS.push(...shipped) })

  it('no agent has the tool or the instructions', () => {
    expect(holders()).toEqual([])
    for (const { instructions } of runtimes()) expect(instructions).not.toMatch(/build.screens|board\.id/i)
  })

  it('switching on only appends the block to the two directors, so off leaves every text as without the feature', () => {
    const off = runtimes()
    BUILD_SCREENS_AGENT_IDS.push(...TURNS_ON)
    try {
      runtimes().forEach(({ instructions }, i) => {
        const block = TURNS_ON.includes(agents[i].id) ? '\n' + BUILD_SCREENS_INSTRUCTIONS : ''
        expect(instructions).toBe(off[i].instructions + block)
      })
    } finally {
      BUILD_SCREENS_AGENT_IDS.splice(0)
    }
  })
})

describe('SRS-34 FR-8.1: build-screens switched on', () => {
  let shipped
  beforeAll(() => { shipped = BUILD_SCREENS_AGENT_IDS.splice(0, Infinity, ...TURNS_ON) })
  afterAll(() => { BUILD_SCREENS_AGENT_IDS.splice(0, Infinity, ...shipped) })

  it('as shipped, the list follows its switch', () => {
    expect(shipped).toEqual(SWITCHES.buildScreens ? TURNS_ON : [])
  })

  it('the two directors have it, and the block is the last part of their instructions', () => {
    expect(holders().map((a) => a.id).sort()).toEqual(['penpot-wizard', 'web-projects-director'])
    for (const a of agents) {
      const { instructions } = buildAgentRuntime(a, { engineAvailable: true })
      expect(instructions.includes('<build_screens>')).toBe(BUILD_SCREENS_AGENT_IDS.includes(a.id))
      if (BUILD_SCREENS_AGENT_IDS.includes(a.id)) {
        expect(instructions.endsWith(BUILD_SCREENS_INSTRUCTIONS)).toBe(true)
        expect(instructions.indexOf('<build_screens>')).toBeGreaterThan(instructions.indexOf('<code_mode>'))
      }
    }
  })

  it('with an empty list nobody has it', () => {
    const before = BUILD_SCREENS_AGENT_IDS.splice(0)
    try {
      expect(holders()).toEqual([])
      expect(agents.some((a) => buildAgentRuntime(a, { engineAvailable: true }).instructions.includes('<build_screens>'))).toBe(false)
    } finally {
      BUILD_SCREENS_AGENT_IDS.push(...before)
    }
  })

  it('is not offered to user-made agents', () => {
    const ids = $userSelectableTools.get().map((t) => t.id)
    expect(ids).toContain('generate-image')
    expect(ids).not.toContain(BUILD_SCREENS_ID)
  })
})
