// SRS-6 AC-1, AC-2: reproduces the reported loop with the real ToolLoopAgent and a mock model.
// PenpotWizard -> web-projects-director, whose model keeps sending the job to itself.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { MockLanguageModelV3 } from 'ai/test'
import { ToolLoopAgent, tool, simulateReadableStream, stepCountIs } from 'ai'

const registry = new Map()

vi.mock('@/stores/agentsStore', async () => {
  const { atom } = await import('nanostores')
  return {
    getAgentById: (id) => registry.get(id) || null,
    initializeAgents: () => {},
    setActiveAgent: () => {},
    $activeAgent: atom('penpot-wizard'),
    $agentsData: atom([
      { id: 'penpot-wizard' }, { id: 'web-projects-director' }, { id: 'planner' }, { id: 'drawer', delegates: false },
    ]),
  }
})
vi.mock('@/stores/streamingMessageStore', () => ({
  getAbortSignal: () => undefined, setPendingHandoff: vi.fn(), abortCurrentStream: vi.fn(), isUserStopRequested: () => false,
  getTurnHolders: () => [], setTurnHolders: vi.fn(),
}))
vi.mock('@/stores/activeConversationStore', async () => {
  const { atom } = await import('nanostores')
  return {
    getActiveConversationId: () => 'conv',
    $activeConversationId: atom('conv'), $activeConversationMessages: atom([]), // SRS-24 FR-10: read by aiReviewStore
    setReviewClaimer: () => {}, patchMessageReviews: () => {},
  }
})
vi.mock('@/utils/streamingMessageUtils', () => ({
  StreamHandler: class {
    constructor(stream) { this.stream = stream }
    async handleStream() {
      let text = ''
      for await (const c of this.stream) if (c.type === 'text-delta') text += c.text
      return text
    }
  },
}))
vi.mock('@/assets/agents/agents', () => ({ agents: [] }))

import { sendQueryToAgentTool, passConversationToAgentTool } from '../tools/agentsTools.js'
import { setPendingHandoff, setTurnHolders } from '@/stores/streamingMessageStore'

const usage = { inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 1, text: 1, reasoning: 0 } }
const toolCallStream = (id, input) => simulateReadableStream({ chunks: [
  { type: 'stream-start', warnings: [] },
  { type: 'tool-call', toolCallId: id, toolName: 'send-query-to-agent', input: JSON.stringify(input) },
  { type: 'finish', finishReason: { unified: 'tool-calls', raw: 'tool_calls' }, usage },
] })
const textStream = (text) => simulateReadableStream({ chunks: [
  { type: 'stream-start', warnings: [] },
  { type: 'text-start', id: 't' }, { type: 'text-delta', id: 't', delta: text }, { type: 'text-end', id: 't' },
  { type: 'finish', finishReason: { unified: 'stop', raw: 'stop' }, usage },
] })
const lastToolResult = (prompt) => {
  const msg = [...prompt].reverse().find((m) => m.role === 'tool')
  const out = msg?.content?.find((p) => p.type === 'tool-result')?.output
  return out?.type === 'json' ? out.value : out?.value
}

/** A model that delegates `target` once per agent call, then answers with text. */
function delegatingModel(target, log) {
  let n = 0
  return new MockLanguageModelV3({
    doStream: async ({ prompt }) => {
      const result = lastToolResult(prompt)
      if (result !== undefined) {
        log.results.push(result)
        return { stream: textStream('done') }
      }
      n += 1
      log.calls += 1
      return { stream: toolCallStream(`c${n}`, { agentId: target, query: 'Build the hotel details page' }) }
    },
  })
}

function agent(id, model, contexts) {
  const send = tool({
    description: 'send',
    inputSchema: sendQueryToAgentTool.inputSchema,
    execute: (args, options) => {
      contexts.push({ agent: id, context: options.experimental_context })
      return sendQueryToAgentTool.function(args, options)
    },
  })
  const instance = new ToolLoopAgent({ model, instructions: id, tools: { 'send-query-to-agent': send }, stopWhen: stepCountIs(5) })
  return { id, instance }
}

const run = async (a) => {
  const stream = await a.instance.stream({
    messages: [{ role: 'user', content: 'add a hotel details page' }],
    experimental_context: { delegationChain: [a.id] }, // as conversationActionsStore does
  })
  let text = ''
  for await (const c of stream.fullStream) if (c.type === 'text-delta') text += c.text
  return text
}

beforeEach(() => registry.clear())

describe('SRS-6: the reported self-delegation loop', () => {
  it('the Director cannot send the job to itself: one nested call, then a refusal, then it stops', async () => {
    const contexts = []
    const wizardLog = { calls: 0, results: [] }
    const directorLog = { calls: 0, results: [] }
    registry.set('penpot-wizard', agent('penpot-wizard', delegatingModel('web-projects-director', wizardLog), contexts))
    registry.set('web-projects-director', agent('web-projects-director', delegatingModel('web-projects-director', directorLog), contexts))

    await run(registry.get('penpot-wizard'))

    expect(directorLog.calls).toBe(1) // the Director ran once; no second, third... nested Director
    expect(directorLog.results).toEqual([expect.objectContaining({ success: false, payload: expect.objectContaining({ error: 'self' }) })])
    expect(directorLog.results[0].message).toMatch(/planner/) // told whom to use instead
    expect(wizardLog.results[0]).toMatchObject({ success: true })
    // the chain reached each tool through experimental_context (ToolLoopAgent -> streamText -> execute)
    expect(contexts).toEqual([
      { agent: 'penpot-wizard', context: { delegationChain: ['penpot-wizard'] } },
      { agent: 'web-projects-director', context: { delegationChain: ['penpot-wizard', 'web-projects-director'] } },
    ])
  })

  it('a back-up-the-chain call (Director -> Wizard) is refused as a cycle', async () => {
    const contexts = []
    const wizardLog = { calls: 0, results: [] }
    const directorLog = { calls: 0, results: [] }
    registry.set('penpot-wizard', agent('penpot-wizard', delegatingModel('web-projects-director', wizardLog), contexts))
    registry.set('web-projects-director', agent('web-projects-director', delegatingModel('penpot-wizard', directorLog), contexts))

    await run(registry.get('penpot-wizard'))

    expect(wizardLog.calls).toBe(1)
    expect(directorLog.results[0]).toMatchObject({ success: false, payload: { error: 'cycle' } })
  })

  it('the sub-agent is told who called it', async () => {
    const seen = []
    registry.set('planner', { id: 'planner', instance: { stream: async (args) => { seen.push(args); return { fullStream: (async function* () {})() } } } })
    await sendQueryToAgentTool.function({ agentId: 'planner', query: 'plan it' }, { toolCallId: 't', experimental_context: { delegationChain: ['penpot-wizard', 'web-projects-director'] } })
    expect(JSON.parse(seen[0].messages[0].content)).toEqual({ query: 'plan it', calledBy: 'web-projects-director', delegationChain: ['penpot-wizard', 'web-projects-director', 'planner'] })
    expect(seen[0].experimental_context).toEqual({ delegationChain: ['penpot-wizard', 'web-projects-director', 'planner'] })
  })

  it('pass-conversation-to-agent: refused from a nested call and to itself; accepted from the top updates the turn', async () => {
    registry.set('planner', { id: 'planner', name: 'Planner' })
    registry.set('penpot-wizard', { id: 'penpot-wizard', name: 'PenpotWizard' })
    setPendingHandoff.mockClear(); setTurnHolders.mockClear()

    const nested = await passConversationToAgentTool.function({ agentId: 'planner' }, { experimental_context: { delegationChain: ['penpot-wizard', 'web-projects-director'] } })
    expect(nested).toMatchObject({ success: false, payload: { error: 'nested' } })
    const self = await passConversationToAgentTool.function({ agentId: 'penpot-wizard' }, { experimental_context: { delegationChain: ['penpot-wizard'] } })
    expect(self).toMatchObject({ success: false, payload: { error: 'self' } })
    expect(setPendingHandoff).not.toHaveBeenCalled()

    const ok = await passConversationToAgentTool.function({ agentId: 'planner' }, { experimental_context: { delegationChain: ['penpot-wizard'] } })
    expect(ok.success).toBe(true)
    expect(setTurnHolders).toHaveBeenCalledWith(['penpot-wizard', 'planner'])
    expect(setPendingHandoff).toHaveBeenCalledWith(expect.objectContaining({ agentId: 'planner' }))
  })
})

describe('SRS-25 AC-5: an agent that is cut off', () => {
  // it is called by the penpot-wizard; its model only ever calls a tool, so it meets its step limit
  const run = (stream) => {
    const model = new MockLanguageModelV3({ doStream: async () => ({ stream: stream() }) })
    const work = tool({ inputSchema: sendQueryToAgentTool.inputSchema, execute: async () => 'ok' })
    registry.set('planner', { id: 'planner', instance: new ToolLoopAgent({ model, tools: { 'send-query-to-agent': work }, stopWhen: stepCountIs(2) }) })
    return sendQueryToAgentTool.function({ agentId: 'planner', query: 'build' }, { toolCallId: 'p', experimental_context: { delegationChain: ['penpot-wizard'] } })
  }

  const call = { type: 'tool-call', toolCallId: 'x', toolName: 'send-query-to-agent', input: JSON.stringify({ agentId: 'planner', query: 'q' }) }
  const callStream = (before = []) => simulateReadableStream({ chunks: [
    { type: 'stream-start', warnings: [] }, ...before, call, { type: 'finish', finishReason: { unified: 'tool-calls', raw: 'tool_calls' }, usage },
  ] })

  it('its caller is told that the work may be unfinished', async () => {
    const out = await run(() => callStream())
    expect(out.success).toBe(false)
    expect(out.message).toContain('Do not report the work as complete')
  })

  it('so is the caller of one that talks between its tool calls, with what it said', async () => {
    const said = [{ type: 'text-start', id: 't' }, { type: 'text-delta', id: 't', delta: 'Now the next part.' }, { type: 'text-end', id: 't' }]
    const out = await run(() => callStream(said))
    expect(out.success).toBe(false)
    expect(out.message).toContain('It said: Now the next part.')
  })

  it('an answer is passed on as before', async () => {
    expect(await run(() => textStream('done'))).toMatchObject({ success: true, payload: 'done' })
  })
})
