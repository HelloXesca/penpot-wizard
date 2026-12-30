// SRS-23 FR-1.4: a sub-agent gets the turn's summary with its query, and passes it on.
import { describe, it, expect, vi } from 'vitest'

const stream = vi.fn(async () => ({ fullStream: (async function* () {})() }))
vi.mock('@/stores/agentsStore', () => ({ getAgentById: () => ({ instance: { stream } }), initializeAgents: vi.fn() }))
vi.mock('@/stores/streamingMessageStore', () => ({ getAbortSignal: () => null }))
vi.mock('@/utils/streamingMessageUtils', () => ({ StreamHandler: class {} }))

const { queryAgent } = await import('../agentUtils.js')

describe('SRS-23 FR-1.4: the summary of a sub-agent call', () => {
  it('SRS-23 FR-1.4: is on the query message and in the context of its tools', async () => {
    await queryAgent({ id: 'b', query: { query: 'q' }, delegationChain: ['a', 'b'], turnContext: ['<project-assets>x</project-assets>'] })
    const [{ messages, experimental_context }] = stream.mock.calls[0]
    expect(messages).toHaveLength(1)
    expect(messages[0]).toMatchObject({ role: 'user', content: expect.stringMatching(/"query":"q"[\s\S]*\n\n<project-assets>x<\/project-assets>$/) })
    expect(experimental_context.turnContext).toEqual(['<project-assets>x</project-assets>'])
  })

  it('SRS-23 AC-12: without a summary the query message is as before', async () => {
    stream.mockClear()
    await queryAgent({ id: 'b', query: { query: 'q' }, delegationChain: ['a', 'b'] })
    const [{ messages, experimental_context }] = stream.mock.calls[0]
    expect(messages[0].content).not.toContain('<project-assets')
    expect(experimental_context).not.toHaveProperty('turnContext')
  })
})
