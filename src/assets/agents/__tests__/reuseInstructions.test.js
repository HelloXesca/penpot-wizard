// SRS-26 FR-6.1, FR-6.5: the order of work of the agents that build.
import { describe, it, expect, afterEach, vi } from 'vitest'

vi.mock('@/utils/modelUtils', () => ({ createModelInstance: vi.fn() }))
// as in srs8.skills.integration.test.js: this module closes an import cycle with the tool registry
vi.mock('@/utils/streamingMessageUtils', () => ({ StreamHandler: class {} }))

// the store first: the tools and the agents import each other
const { buildAgentRuntime } = await import('@/stores/agentsStore')
const { agents } = await import('@/assets/agents/agents')
const { setProjectSearchOn } = await import('@/projectSearch/switch.js')
const { reuseInstructions } = await import('../reuseInstructions.js')

const BUILDERS = ['component-builder', 'drawer', 'modifier']
const build = (agent, on) => {
  setProjectSearchOn(on)
  return buildAgentRuntime(agent, { engineAvailable: true }).instructions
}
const on = reuseInstructions({ searchOn: true })
const off = reuseInstructions({ searchOn: false })
afterEach(() => setProjectSearchOn(false))

describe('SRS-26 AC-14: the order of work', () => {
  it('AC-14 (FR-6.1): Drawer, Modifier and Component Builder get the same order of work, no other agent does', () => {
    for (const searchOn of [true, false]) {
      const block = reuseInstructions({ searchOn })
      const holders = agents.filter((a) => build(a, searchOn).includes(block)).map((a) => a.id)
      expect(holders.sort()).toEqual(BUILDERS)
      for (const a of agents.filter((a) => !BUILDERS.includes(a.id))) {
        expect(build(a, searchOn), a.id).not.toContain('<reuse_first>')
      }
    }
  })

  it('AC-14 (FR-6.5): with project search the block points at <project_search> and does not name get-library', () => {
    expect(on).toContain('<project_search>')
    expect(on).not.toContain('get-library')
    for (const id of BUILDERS) expect(build(agents.find((a) => a.id === id), true)).toContain('<project_search>')
  })

  it('AC-14 (FR-6.5): without it the block says how to search with get-library and how to report a miss', () => {
    for (const part of ['get-library', 'matches only the start of a name or path', '200 items', 'main groups',
      'report "not found in what I could search", never "does not exist"']) expect(off).toContain(part)
    expect(off.match(/does not exist/g)).toHaveLength(1)
  })

  it('AC-14 (FR-6.1): the block says to place with place-component and to say what was searched before drawing', () => {
    for (const block of [on, off]) {
      expect(block).toContain('search, read, place, and only then draw')
      expect(block).toContain('Place the best match with place-component')
      expect(block).toContain('Draw or create only when nothing fits, and say so in your reply with what you searched.')
    }
  })

  it('AC-14: the block stays short', () => {
    expect(off.length).toBeLessThanOrEqual(850)
    expect(on.length).toBeLessThanOrEqual(450)
  })
})
