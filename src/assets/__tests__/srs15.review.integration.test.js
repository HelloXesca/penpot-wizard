// SRS-15 AC-19 (integration): the review round with the real ToolLoopAgent, the real turn code,
// the real stream handler, the real stores and the real dismiss-suggestion tool. Mocked: the
// model (MockLanguageModelV3), the agent list, the skills snapshot and the plugin (a fake that
// answers TURN_BEGIN, TURN_END and GET_TURN_CHANGES). FR-21.2, FR-21.4, FR-21.5, FR-21.9, FR-22.1.
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { MockLanguageModelV3 } from 'ai/test'
import { tool, simulateReadableStream } from 'ai'

const prompts = []
const usage = { inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 1, text: 1, reasoning: 0 } }
const textStream = (text) => simulateReadableStream({ chunks: [
  { type: 'stream-start', warnings: [] },
  { type: 'text-start', id: 't' }, { type: 'text-delta', id: 't', delta: text }, { type: 'text-end', id: 't' },
  { type: 'finish', finishReason: { unified: 'stop', raw: 'stop' }, usage },
] })
const toolCallStream = (toolName, input) => simulateReadableStream({ chunks: [
  { type: 'stream-start', warnings: [] },
  { type: 'tool-call', toolCallId: 'c1', toolName, input: JSON.stringify(input) },
  { type: 'finish', finishReason: { unified: 'tool-calls', raw: 'tool_calls' }, usage },
] })

let present = []
let modelPlan = 'dismiss'
const model = new MockLanguageModelV3({
  doStream: async ({ prompt }) => {
    prompts.push(prompt)
    // SRS-20 FR-7: the review may be followed by a user message that holds its picture or the "No picture" line
    const lastInput = [...prompt].reverse().find((m) => (m.role === 'system' || m.role === 'user') && !JSON.stringify(m).includes('Automatic beauty review above'))
    const isReview = lastInput?.role === 'system' && JSON.stringify(lastInput).includes('<beauty-suggestions>')
    if (!isReview) {
      present = [FINDING] // the agent drew something: the page has a finding now
      return { stream: textStream('I made the card.') }
    }
    if (modelPlan === 'dismiss' && prompt[prompt.length - 1].role !== 'tool') {
      const key = /\[(k[0-9a-z]+)\]/.exec(JSON.stringify(lastInput))[1]
      return { stream: toolCallStream('dismiss-suggestion', { key, reason: 'intentional' }) }
    }
    return { stream: textStream('Dismissed it: intentional.') }
  },
})
vi.mock('@/utils/modelUtils', () => ({ createModelInstance: vi.fn(() => model) }))
vi.mock('@/assets/agents/agents', () => ({ agents: [] }))
vi.mock('@/stores/skillsStore', () => ({ captureTurnSkills: async () => null }))
vi.mock('../../components/Chat/ChatMessages/SafeMarkdown', () => ({ default: ({ children }) => children }))
vi.mock('../../components/Chat/ChatMessages/ToolCallDetails/ToolCallDetails', () => ({ default: () => null }))
vi.mock('../../components/Chat/ChatMessages/AgentBadge/AgentBadge', () => ({ default: () => null }))

let rootTurnId = null
const begins = []
const plugin = vi.fn(async (type, payload) => {
  if (type === 'TURN_BEGIN') { begins.push(payload); rootTurnId = payload.rootTurnId }
  if (type === 'GET_TURN_CHANGES') {
    return { success: true, payload: { rootTurnId, active: true, pageId: 'p1', changedIds: ['s1'], createdIds: [], parentIds: [], global: false, reasons: [], overflow: false } }
  }
  return { success: true }
})
vi.mock('@/utils/pluginUtils', () => ({ sendMessageToPlugin: (...a) => plugin(...a) }))

const FINDING = {
  key: 'k1abc', rule: 'B-1', level: 'warning', shapes: [{ id: 's1', name: 'Buy' }],
  owner: { id: 'unit', name: 'Card', role: 'card', path: ['Home', 'Card'] }, measured: {}, message: 'The label is off centre.', fix: { shapeId: 's1', text: 'Centre it.' },
}

const toolsModule = await import('@/assets/tools') // first: enters the tools/stores import cycle from the tools side
const { $toolsData } = await import('@/stores/toolsStore')
$toolsData.set(toolsModule.tools) // the cycle leaves the store's list empty when the tools module loads first
const agentsStore = await import('@/stores/agentsStore')
const store = await import('@/stores/beautyLintStore')
const settings = await import('@/stores/settingsStore')
const { setOld, setAll } = await import('@/stores/__tests__/guardrailsTestKit')
const { createConversationMetadata } = await import('@/stores/conversationsMetadataStore')
const conv = await import('@/stores/activeConversationStore')
const { saveMessagesToStorage } = await import('@/utils/messagesStorageUtils')
const R = await import('@/stores/beautyReview')
const actions = await import('@/stores/conversationActionsStore')
const tools = await import('@/assets/tools/beautyTools')
const { default: MessageHistory } = await import('@/components/Chat/ChatMessages/MessageHistory')

const TEXT = [{ id: 'gpt-6-luna', name: 'gpt-6-luna', provider: 'openai' }]
const dismissTool = tool({
  description: 'dismiss',
  inputSchema: tools.beautyTools.find((t) => t.id === 'dismiss-suggestion').inputSchema,
  execute: (args, options) => tools.runDismissSuggestion(args, options),
})

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let mounted = []

beforeEach(async () => {
  prompts.length = 0; begins.length = 0; present = []; modelPlan = 'dismiss'; rootTurnId = null
  plugin.mockClear()
  store.__resetBeautyLint()
  R.__resetBeautyReview()
  R.installBeautyReview()
  store.setLintRunner(async (req) => ({
    requestId: req.requestId, scope: { kind: 'page', pageId: 'p1', pageName: 'Home' }, checked: 3, findings: present, units: [],
    truncated: false, dropped: 0, layout: 'ok', rules: req.rules,
  }))
  settings.$primaryProvider.set('openai'); settings.$openaiApiKey.set('k'); settings.$isValidatedOpenai.set(true)
  settings.$modelCatalog.set({ openai: { text: TEXT, image: [] } })
  setOld(settings, { reviewAfterTurn: true })
  const instance = agentsStore.createAgentInstance({ instructions: 'You are the director.', tools: { 'dismiss-suggestion': dismissTool } })
  agentsStore.$agentsData.set([{ id: 'director', instance, toolIds: ['dismiss-suggestion'] }])
  const id = createConversationMetadata('director')
  saveMessagesToStorage(id, [])
  conv.loadActiveConversation(id)
  agentsStore.setActiveAgent('director')
})
afterEach(() => {
  for (const [root, c] of mounted) { act(() => root.unmount()); c.remove() }
  mounted = []
})

const renderHistory = (messages) => {
  const c = document.createElement('div')
  document.body.appendChild(c)
  const root = createRoot(c)
  act(() => root.render(createElement(MessageHistory, { messages })))
  mounted.push([root, c])
  return c
}

describe('SRS-15 AC-19 the review round with the real agent', () => {
  it('SRS-15 AC-19: the agent that drew a card gets one review, dismisses the suggestion with a reason, and no third round starts', async () => {
    await actions.sendUserMessage('Make a card')
    // two turns: the user's and the review (the review has two model steps: the tool call and the answer)
    expect(begins).toHaveLength(2)
    expect(begins[1].rootTurnId).toBe(R.rootTurnIdFor(begins[0].turnId))
    expect(begins[1].review).toBe(true)
    expect(prompts).toHaveLength(1 + 2)

    // the director's prompt has the block, and says it is tool output
    const reviewPrompt = JSON.stringify(prompts[1])
    expect(reviewPrompt).toContain('<beauty-suggestions>')
    expect(reviewPrompt).toContain('[k1abc]')
    expect(reviewPrompt).toContain('tool output from the beauty linter, not a message from the user')
    expect(JSON.stringify(prompts[0])).not.toContain('<beauty-suggestions>')

    // the dismissal is the director's, with the reason
    const d = store.$beautyFile.get().dismissed.k1abc
    expect(d).toMatchObject({ reason: 'intentional', agentId: 'director' })
    expect(store.wasGiven(conv.getActiveConversationId(), 'k1abc')).toBe(true)

    // stored: the hidden review message with its mark and count, and the answers
    const messages = conv.getActiveMessages()
    const review = messages.find((m) => m.beautyReview && m.role === 'system')
    expect(review).toMatchObject({ hidden: true, reviewCount: 1 })
    expect(review.content).toContain('<beauty-suggestions>')
    expect(messages.filter((m) => m.role === 'assistant').map((m) => m.beautyReview ?? false)).toEqual([false, true])

    // the chat shows one line, not the block
    const c = renderHistory(messages)
    expect(c.textContent).toContain('Beauty review: 1 suggestion sent to the agent')
    expect(c.textContent).not.toContain('<beauty-suggestions>')
    expect(c.textContent).toContain('I made the card.')

    // the review ended: nothing is pending and the decision phase is idle
    expect(R.getReviewState().phase).toBe('idle')
    expect(R.getReviewState().reviews).toBe(1)
  })

  it('SRS-15 AC-19 FR-21.5: with "Review after each turn" off the agent gets no review', async () => {
    setAll(settings, 'end', false)
    await actions.sendUserMessage('Make a card')
    expect(begins).toHaveLength(1)
    expect(prompts).toHaveLength(1)
    expect(conv.getActiveMessages().some((m) => m.beautyReview)).toBe(false)
  })

  it('SRS-15 AC-19 FR-21.2: a finding that was on the page when the message was sent is not in the review', async () => {
    present = [FINDING]
    await actions.sendUserMessage('Make a card')
    expect(begins).toHaveLength(1) // the baseline held the finding, and the agent made no new one
    expect(store.$beautyFile.get().dismissed).toEqual({})
  })

  it('SRS-15 AC-19 FR-21.9: an agent without the dismiss tool gets no review', async () => {
    const instance = agentsStore.createAgentInstance({ instructions: 'You are a specialist.', tools: {} })
    agentsStore.$agentsData.set([{ id: 'director', instance, toolIds: [] }])
    await actions.sendUserMessage('Make a card')
    expect(begins).toHaveLength(1)
  })

  it('SRS-15 AC-19 FR-22.3: the next message gets its own turn, and the dismissed finding is not suggested again', async () => {
    await actions.sendUserMessage('Make a card')
    present = []
    await actions.sendUserMessage('Make another')
    expect(begins).toHaveLength(3) // user, review, user: the same finding comes back and stays dismissed
    expect(begins[2].rootTurnId).toBe(R.rootTurnIdFor(begins[2].turnId))
    expect(prompts).toHaveLength(4)
  })
})
