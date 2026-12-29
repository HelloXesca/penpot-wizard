// SRS-12 AC-6: a sub-agent gets the turn's selection block before its query (FR-5.4, FR-6.1), also
// when the selection changes during the turn. Real: ToolLoopAgent, createAgentInstance,
// send-query-to-agent, queryAgent, the selection store. Mocked: the models and the agent list.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { MockLanguageModelV3 } from 'ai/test'
import { tool, simulateReadableStream } from 'ai'

const prompts = []
const usage = { inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 1, text: 1, reasoning: 0 } }
const textStream = (text) => simulateReadableStream({ chunks: [
  { type: 'stream-start', warnings: [] },
  { type: 'text-start', id: 't' }, { type: 'text-delta', id: 't', delta: text }, { type: 'text-end', id: 't' },
  { type: 'finish', finishReason: { unified: 'stop', raw: 'stop' }, usage },
] })
const toolCallStream = (input) => simulateReadableStream({ chunks: [
  { type: 'stream-start', warnings: [] },
  { type: 'tool-call', toolCallId: 'c1', toolName: 'send-query-to-agent', input: JSON.stringify(input) },
  { type: 'finish', finishReason: { unified: 'tool-calls', raw: 'tool_calls' }, usage },
] })
const model = new MockLanguageModelV3({
  doStream: async ({ prompt }) => {
    prompts.push(prompt)
    const delegated = prompt.some((m) => m.role === 'tool')
    const caller = JSON.stringify(prompt).includes('delegate-to')
    if (caller && !delegated) return { stream: toolCallStream({ agentId: 'b', query: 'recolour it' }) }
    return { stream: textStream('ok') }
  },
})
vi.mock('@/utils/modelUtils', () => ({ createModelInstance: vi.fn(() => model) }))
vi.mock('@/assets/agents/agents', () => ({ agents: [] }))
vi.mock('@/utils/streamingMessageUtils', () => ({ StreamHandler: class {} }))
vi.mock('@/stores/activeConversationStore', async () => {
  const { atom } = await import('nanostores')
  return {
    getActiveConversationId: () => 'conv',
    $activeConversationId: atom('conv'), $activeConversationMessages: atom([]), // SRS-24 FR-10: read by aiReviewStore
    setReviewClaimer: () => {}, patchMessageReviews: () => {},
  }
})
vi.mock('@/utils/pluginUtils', () => ({ sendMessageToPlugin: vi.fn() }))

const { createAgentInstance, $agentsData, setActiveAgent } = await import('@/stores/agentsStore')
const { sendQueryToAgentTool } = await import('@/assets/tools/agentsTools')
const sel = await import('@/stores/canvasSelectionStore')

const collect = async (stream) => { for await (const c of stream.fullStream) void c }
const userText = (prompt) => prompt.filter((m) => m.role === 'user').flatMap((m) => m.content).map((p) => p.text).join('\n')

beforeEach(() => {
  prompts.length = 0
  sel.resetCanvasSelection()
})

describe('SRS-12 AC-6: sub-agents get the turn\'s selection', () => {
  it('FR-5.4, FR-6.1: the query starts with the block captured at send, not the selection now', async () => {
    sel.applySelectionMessage({ seq: 1, pageId: 'p', pageName: 'Home', total: 1, shapes: [{ id: 'shape-a', name: 'Card A', type: 'board' }] })
    const turnSelection = sel.selectionForMessage()
    const send = tool({
      description: 'send',
      inputSchema: sendQueryToAgentTool.inputSchema,
      execute: (args, options) => {
        // the user clicks another object while the turn runs
        sel.applySelectionMessage({ seq: 2, pageId: 'p', pageName: 'Home', total: 1, shapes: [{ id: 'shape-b', name: 'Card B', type: 'board' }] })
        return sendQueryToAgentTool.function(args, options)
      },
    })
    const a = createAgentInstance({ instructions: 'delegate-to b', tools: { 'send-query-to-agent': send } })
    const b = createAgentInstance({ instructions: 'leaf', tools: {} })
    $agentsData.set([{ id: 'a', instance: a }, { id: 'b', instance: b, delegates: false }])
    setActiveAgent('a')

    await collect(await a.stream({
      messages: [{ role: 'user', content: 'delegate-to b' }],
      experimental_context: { delegationChain: ['a'], selection: turnSelection },
    }))

    // prompts: a (tool call), b (sub-agent), a (final answer)
    const sub = userText(prompts[1])
    expect(sub).toMatch(/^<penpot-selection page="Home">\n/)
    expect(sub).toContain('- "Card A" (board, id shape-a)')
    expect(sub).not.toContain('Card B')
    expect(sub).toMatch(/<\/penpot-selection>\n\n\{"query":"recolour it"/)
  })

  it('without a selection the query is sent as before', async () => {
    const a = createAgentInstance({ instructions: 'delegate-to b', tools: { 'send-query-to-agent': tool({
      description: 'send', inputSchema: sendQueryToAgentTool.inputSchema, execute: sendQueryToAgentTool.function,
    }) } })
    const b = createAgentInstance({ instructions: 'leaf', tools: {} })
    $agentsData.set([{ id: 'a', instance: a }, { id: 'b', instance: b, delegates: false }])
    setActiveAgent('a')
    await collect(await a.stream({ messages: [{ role: 'user', content: 'delegate-to b' }], experimental_context: { delegationChain: ['a'] } }))
    expect(userText(prompts[1])).toMatch(/^\{"query":"recolour it"/)
  })
})
