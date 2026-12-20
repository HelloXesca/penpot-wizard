// @covers SRS-14 AC-2: queryAgent and streamAgentWithMessages record the sub-agent's calls under
// the sub-agent (FR-5.1), with the answer's cost key (D-2).
import { installStorage } from '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, beforeEach, vi } from 'vitest'

const registry = new Map()
vi.mock('@/stores/agentsStore', () => ({
  getAgentById: (id) => registry.get(id) || null,
  initializeAgents: () => {},
}))

import { queryAgent, streamAgentWithMessages } from '@/utils/agentUtils'
import { $usageSummary, $usageLedger, loadUsage, resetUsageStoreForTests, setCostContext } from '@/stores/usageStore'
import { $activeConversationId } from '@/stores/activeConversationStore'

async function* steps(costs) {
  for (const cost of costs) {
    yield { type: 'start-step' }
    yield { type: 'text-delta', text: 'ok ' }
    yield {
      type: 'finish-step', response: { id: `gen-${cost}` },
      usage: { inputTokens: 10, outputTokens: 5, inputTokenDetails: {}, outputTokenDetails: {} },
      providerMetadata: { openrouter: { usage: { cost } } },
    }
  }
  yield { type: 'finish' }
}

const fakeAgent = (costs) => ({ instance: { stream: async () => ({ fullStream: steps(costs) }) } })

beforeEach(() => {
  installStorage()
  resetUsageStoreForTests()
  $activeConversationId.set('conv-d')
  loadUsage('conv-d')
  registry.clear()
})

describe('SRS-14 AC-2: sub-agent calls count for the sub-agent', () => {
  it('queryAgent, shown under a parent tool call and not', async () => {
    registry.set('drawer', fakeAgent([0.2, 0.3]))
    registry.set('planner', fakeAgent([0.05]))
    setCostContext({ costKey: 'cost_turn', tag: null })
    await queryAgent({ id: 'drawer', query: { query: 'x' }, delegationChain: ['director', 'drawer'], modelId: 'm' })
    await queryAgent({ id: 'planner', query: { query: 'y' }, parentToolCallId: 'tc1', modelId: 'm' })
    const s = $usageSummary.get()
    expect(s.agents.map((a) => [a.agentId, a.calls])).toEqual([['drawer', 2], ['planner', 1]])
    expect(s.cost).toBeCloseTo(0.55, 10)
    expect($usageLedger.get().entries.every((e) => e.costKey === 'cost_turn')).toBe(true)
  })

  it('streamAgentWithMessages', async () => {
    registry.set('modifier', fakeAgent([0.1]))
    await streamAgentWithMessages({ id: 'modifier', messages: [{ role: 'user', content: 'z' }], modelId: 'm' })
    expect($usageSummary.get().agents[0]).toMatchObject({ agentId: 'modifier', calls: 1 })
  })
})
