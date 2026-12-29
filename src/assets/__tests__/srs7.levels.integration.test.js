// SRS-7 AC-2, AC-3: one agent instance serves every level (prepareCall picks the model), and a
// sub-agent runs on the caller's turn model even when the level or Settings change mid-turn.
// Real: ToolLoopAgent, createAgentInstance, send-query-to-agent, queryAgent, the turn model store.
// Mocked: the model factory (one MockLanguageModelV3 per model id) and the agent list.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { MockLanguageModelV3 } from 'ai/test'
import { tool, simulateReadableStream } from 'ai'

const models = new Map()
const built = []
vi.mock('@/utils/modelUtils', () => ({
  createModelInstance: vi.fn((id) => {
    const key = id || 'picker-default'
    built.push(key)
    if (!models.has(key)) throw new Error(`no mock model ${key}`)
    return models.get(key)
  }),
}))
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

const { createAgentInstance, $agentsData, setActiveAgent } = await import('@/stores/agentsStore')
const { sendQueryToAgentTool } = await import('@/assets/tools/agentsTools')
const { setTurnModelId, getTurnModelId } = await import('@/stores/streamingMessageStore')
const { setIntelligenceLevel, resetIntelligenceLevel } = await import('@/stores/settingsStore')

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

/** A model that answers with its own id, so the text says which model ran. */
function echoModel(id, log) {
  return new MockLanguageModelV3({
    doStream: async ({ prompt }) => {
      log.push(id)
      const delegated = prompt.some((m) => m.role === 'tool')
      const caller = JSON.stringify(prompt).includes('delegate-to')
      if (caller && !delegated) return { stream: toolCallStream({ agentId: 'b', query: 'sub job' }) }
      return { stream: textStream(id) }
    },
  })
}

const collect = async (stream) => {
  let text = ''
  for await (const c of stream.fullStream) if (c.type === 'text-delta') text += c.text
  return text
}

let log
beforeEach(() => {
  log = []
  built.length = 0
  models.clear()
  for (const id of ['picker-default', 'm-low', 'm-high', 'm-ultra']) models.set(id, echoModel(id, log))
  setTurnModelId('')
  resetIntelligenceLevel()
})

describe('SRS-7 AC-2: the model is chosen per call (FR-4.1, NFR-1)', () => {
  it('AC-2: one instance runs High, then Low, on the model named by the call', async () => {
    const agent = createAgentInstance({ instructions: 'sys', tools: {} })
    expect(await collect(await agent.stream({ prompt: 'hard job', experimental_context: { modelId: 'm-high' } }))).toBe('m-high')
    expect(await collect(await agent.stream({ prompt: 'quick job', experimental_context: { modelId: 'm-low' } }))).toBe('m-low')
    expect(log).toEqual(['m-high', 'm-low'])
  })

  it('AC-2: without a model in the call, the running turn\'s model is used, then the picker\'s', async () => {
    const agent = createAgentInstance({ instructions: 'sys', tools: {} })
    setTurnModelId('m-ultra')
    expect(await collect(await agent.stream({ prompt: 'x' }))).toBe('m-ultra')
    setTurnModelId('')
    expect(await collect(await agent.stream({ prompt: 'x' }))).toBe('picker-default')
  })
})

describe('SRS-7 AC-3: a sub-agent runs on the turn model (FR-4.2, FR-4.3)', () => {
  it('AC-3: delegation passes the model on, even after the level changes mid-turn', async () => {
    const send = tool({
      description: 'send',
      inputSchema: sendQueryToAgentTool.inputSchema,
      execute: (args, options) => {
        setIntelligenceLevel('ultra') // the user (or Settings) changes things while the turn runs
        return sendQueryToAgentTool.function(args, options)
      },
    })
    const a = createAgentInstance({ instructions: 'delegate-to b', tools: { 'send-query-to-agent': send } })
    const b = createAgentInstance({ instructions: 'leaf', tools: {} })
    $agentsData.set([{ id: 'a', instance: a }, { id: 'b', instance: b, delegates: false }])
    setActiveAgent('a')

    // No turn model in the store: only experimental_context can carry High down to b.
    const stream = await a.stream({
      messages: [{ role: 'user', content: 'delegate-to b' }],
      experimental_context: { delegationChain: ['a'], modelId: 'm-high' },
    })
    await collect(stream)
    expect(getTurnModelId()).toBe('')
    // a (tool call), b (sub-agent), a (final answer): all on High.
    expect(log).toEqual(['m-high', 'm-high', 'm-high'])
    expect(built).not.toContain('m-ultra')
  })
})
