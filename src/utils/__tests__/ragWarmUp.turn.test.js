// SRS-34 FR-7.4: the background load over real turns. Real: conversationActionsStore,
// streamingMessageStore and ragWarmUp. The agents, the model stream and storage are made up.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// what each call of an agent does, in order
const script = []
vi.mock('@/stores/agentsStore', async () => {
  const { atom } = await import('nanostores')
  const agents = ['a', 'b'].map((id) => ({ id, toolIds: ['penpot-user-guide-rag'] }))
  const $activeAgent = atom('a')
  const instance = {
    stream: async () => {
      await script.shift()?.()
      return { fullStream: (async function* () {})() }
    },
  }
  return { getAgentById: () => ({ instance }), $activeAgent, setActiveAgent: (id) => $activeAgent.set(id), $combinedAgents: atom(agents) }
})
vi.mock('@/stores/skillsStore', () => ({ captureTurnSkills: async () => null }))
vi.mock('@/stores/conversationsMetadataStore', () => ({
  createConversationMetadata: vi.fn(), getMetadataById: () => ({ messageCount: 1 }), incrementMessageCount: vi.fn(),
  updateTitleAndSummary: vi.fn(), getMetadataByAgent: vi.fn(), mergeStickySkills: vi.fn(), getStickySkills: () => [],
}))
vi.mock('@/stores/activeConversationStore', async () => {
  const { atom } = await import('nanostores')
  const $activeConversationMessages = atom([])
  return {
    $activeConversationId: atom('conv'), $activeConversationFull: atom({ id: 'conv' }), $activeConversationMessages,
    setReviewClaimer: () => {}, patchMessageReviews: () => {}, loadActiveConversation: vi.fn(), clearActiveConversation: vi.fn(),
    addMessageToActive: (m) => { $activeConversationMessages.set([...$activeConversationMessages.get(), m]); return 'id' },
    getActiveMessages: () => [],
  }
})
vi.mock('@/utils/messagesStorageUtils', () => ({ deleteConversationData: vi.fn(), saveMessagesToStorage: vi.fn(), loadMessagesFromStorage: () => [] }))
vi.mock('@/utils/messagesForAgentUtils', () => ({ convertMessagesForAgent: (m) => m }))
vi.mock('@/utils/streamingMessageUtils', () => ({ StreamHandler: class { async handleStream() { return '' } } }))
vi.mock('@/utils/modelUtils', () => ({ createModelInstance: vi.fn() }))
vi.mock('@/utils/pluginUtils', () => ({ sendMessageToPlugin: vi.fn(async () => ({ success: true })) }))
vi.mock('@/assets/tools/ragTools', () => ({ RAG_TOOL_IDS: ['penpot-user-guide-rag'] }))

const { sendUserMessage } = await import('@/stores/conversationActionsStore')
const { setPendingHandoff, abortCurrentStream, requestUserStop, $isStreaming } = await import('@/stores/streamingMessageStore')
const { $activeAgent } = await import('@/stores/agentsStore')
const settings = await import('@/stores/settingsStore')
const { initRagWarmUp } = await import('../ragWarmUp')

const waiting = []
const becomeIdle = async () => {
  waiting.splice(0).forEach((fn) => fn())
  await new Promise((r) => setTimeout(r, 0))
}
let load
let stop

beforeEach(() => {
  script.length = 0
  waiting.length = 0
  $activeAgent.set('a')
  settings.$primaryProvider.set('openai'); settings.$openaiApiKey.set('k'); settings.$isValidatedOpenai.set(true)
  settings.$modelCatalog.set({ openai: { text: [{ id: 'gpt-6-luna', name: 'gpt-6-luna', provider: 'openai' }], image: [] } })
  settings.$levelModels.set({})
  load = vi.fn(async () => true)
  stop = initRagWarmUp({ load: () => load(), idle: (fn) => waiting.push(fn) })
})
afterEach(() => stop())

describe('SRS-34 AC-12: the background load waits for the turn to end (FR-7.4)', () => {
  it('SRS-34 AC-12: not between the two agents of a handoff; after the last answer', async () => {
    let during
    script.push(
      () => {
        setPendingHandoff({ agentId: 'b', handoffContent: 'take over' })
        abortCurrentStream()
      },
      async () => {
        during = $isStreaming.get()
        await becomeIdle() // the callback of the first agent's end runs while the second answers
        expect(load).not.toHaveBeenCalled()
      },
    )
    await sendUserMessage('how do I add a board?')
    expect(during).toBe(true)
    expect($activeAgent.get()).toBe('b')
    await becomeIdle()
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('SRS-34 AC-12: not after Stop; after the next answer', async () => {
    script.push(() => requestUserStop())
    await sendUserMessage('how do I add a board?')
    expect(waiting).toHaveLength(1)
    await becomeIdle()
    expect(load).not.toHaveBeenCalled()
    await sendUserMessage('and a text?')
    await becomeIdle()
    expect(load).toHaveBeenCalledTimes(1)
  })
})
