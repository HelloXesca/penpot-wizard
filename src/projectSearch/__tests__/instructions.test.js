// SRS-23 FR-2.7: the instructions of every predefined agent.
import { describe, it, expect, afterEach, vi } from 'vitest'

vi.mock('@/utils/modelUtils', () => ({ createModelInstance: vi.fn() }))
// as in srs8.skills.integration.test.js: this module closes an import cycle with the tool registry
vi.mock('@/utils/streamingMessageUtils', () => ({ StreamHandler: class {} }))

// the store first: the tools and the agents import each other
const { buildAgentRuntime } = await import('@/stores/agentsStore')
const { agents } = await import('@/assets/agents/agents')
const { setProjectSearchOn } = await import('../switch.js')
const { CREATE_AFTER_PARTIAL_RULE, PROJECT_SEARCH_RULES, projectSearchInstructions } = await import('../instructions.js')

const build = (agent, on) => {
  setProjectSearchOn(on)
  return buildAgentRuntime(agent, { engineAvailable: true }).instructions
}
afterEach(() => setProjectSearchOn(false))

describe('SRS-23 FR-2.7: what agents are told', () => {
  it('SRS-23 FR-2.7: every agent has the block when on and none when off, at most 850 characters more', () => {
    for (const agent of agents) {
      const off = build(agent, false)
      const on = build(agent, true)
      expect(off, agent.id).not.toContain('<project_search>')
      expect(on, agent.id).toContain(PROJECT_SEARCH_RULES)
      expect(on.length - off.length, agent.id).toBeLessThanOrEqual(850)
    }
    expect(PROJECT_SEARCH_RULES.length).toBeLessThanOrEqual(400)
    expect(CREATE_AFTER_PARTIAL_RULE.length).toBeLessThanOrEqual(450)
  })

  it.each(['component-builder', 'designer', 'penpot-wizard'])('SRS-23 FR-2.7: %s can create, so it has the second rule', (id) => {
    expect(build(agents.find((a) => a.id === id), true)).toContain(CREATE_AFTER_PARTIAL_RULE)
  })

  it('SRS-23 FR-2.7: an agent that cannot create, by itself or through another, has the first rule only', () => {
    const text = projectSearchInstructions({ delegates: false }, { toolIds: ['get-current-page'] })
    expect(text).not.toContain(CREATE_AFTER_PARTIAL_RULE)
    expect(text).toContain(PROJECT_SEARCH_RULES)
  })
})
