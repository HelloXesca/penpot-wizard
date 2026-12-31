// SRS-23 FR-1.4: a sub-agent gets the turn's summary with its query, and passes it on.
import { describe, it, expect, vi } from 'vitest'

const stream = vi.fn(async () => ({ fullStream: (async function* () {})() }))
vi.mock('@/stores/agentsStore', () => ({ getAgentById: () => ({ instance: { stream } }), initializeAgents: vi.fn() }))
vi.mock('@/stores/streamingMessageStore', () => ({ getAbortSignal: () => null }))
const failing = vi.hoisted(() => ({ error: undefined }))
vi.mock('@/utils/streamingMessageUtils', () => ({
  StreamHandler: class {
    async handleStream() { this.streamError = failing.error; return 'report' }
  },
}))
const pageBlockFor = vi.hoisted(() => vi.fn(async () => ''))
vi.mock('@/utils/pageSummary', () => ({ pageBlockFor }))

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
    expect(experimental_context).not.toHaveProperty('screenPage')
  })
})

describe('SRS-34 FR-8.3: what a caller can hand to a sub-agent call', () => {
  it('a given page block is used and the plugin is not asked', async () => {
    stream.mockClear()
    pageBlockFor.mockClear()
    await queryAgent({ id: 'b', query: { query: 'q' }, page: '<penpot-page>mine</penpot-page>' })
    expect(stream.mock.calls[0][0].messages[0].content).toContain('<penpot-page>mine</penpot-page>')
    expect(pageBlockFor).not.toHaveBeenCalled()
  })

  it('a given signal is the one the stream gets', async () => {
    stream.mockClear()
    const own = new AbortController()
    await queryAgent({ id: 'b', query: { query: 'q' }, abortSignal: own.signal })
    expect(stream.mock.calls[0][0].abortSignal).toBe(own.signal)
  })

  it('a stream that reported an error throws only when asked to', async () => {
    failing.error = 'rate limit'
    await expect(queryAgent({ id: 'b', query: {}, parentToolCallId: 'p', failOnStreamError: true })).rejects.toThrow('rate limit')
    await expect(queryAgent({ id: 'b', query: {}, parentToolCallId: 'p' })).resolves.toBe('report')
    failing.error = undefined
  })

  it('SRS-34 FR-8: a Drawer of build-screens gets the page of its boards in its tool context', async () => {
    stream.mockClear()
    const screenPage = { id: 'p1' }
    await queryAgent({ id: 'b', query: { query: 'q' }, screenPage })
    expect(stream.mock.calls[0][0].experimental_context.screenPage).toBe(screenPage)
  })
})
