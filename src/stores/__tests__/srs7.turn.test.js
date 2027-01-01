// SRS-7 AC-3 (handoff part), FR-1.3, FR-4: one user message = one model for the whole turn.
// Real: conversationActionsStore (sendUserMessage, the handoff continuation) and settingsStore.
// Mocked: the agent instance, the chat stores and the stream handler.
import { describe, it, expect, vi, beforeEach } from 'vitest'

const calls = []
let onFirstStream = () => {}
const agent = {
  instance: {
    stream: vi.fn(async ({ experimental_context }) => {
      calls.push(experimental_context)
      if (calls.length === 1) onFirstStream()
      return { fullStream: (async function* () {})() }
    }),
  },
}

vi.mock('@/stores/agentsStore', async () => {
  const { atom } = await import('nanostores')
  return { getAgentById: () => agent, $activeAgent: atom('a'), setActiveAgent: vi.fn(), $combinedAgents: atom([{ id: 'a' }]) }
})
// SRS-8: the turn captures a skills snapshot; none here.
vi.mock('@/stores/skillsStore', () => ({ captureTurnSkills: async () => null }))
vi.mock('@/stores/conversationsMetadataStore', () => ({
  createConversationMetadata: vi.fn(), getMetadataById: () => ({ messageCount: 1 }), incrementMessageCount: vi.fn(),
  updateTitleAndSummary: vi.fn(), getMetadataByAgent: vi.fn(),
  mergeStickySkills: vi.fn(), getStickySkills: () => [],
}))
const added = []
vi.mock('@/stores/activeConversationStore', async () => {
  const { atom } = await import('nanostores')
  return {
    $activeConversationId: atom('conv'), $activeConversationFull: atom({ id: 'conv' }),
    $activeConversationMessages: atom([]), setReviewClaimer: () => {}, patchMessageReviews: () => {}, // SRS-24 FR-10
    loadActiveConversation: vi.fn(), clearActiveConversation: vi.fn(),
    addMessageToActive: (m) => { added.push(m); return `id${added.length}` }, getActiveMessages: () => [],
  }
})
const turnModels = []
let aborting = []
let handoff = null
vi.mock('@/stores/streamingMessageStore', () => ({
  $streamingMessage: { get: () => null }, startStreaming: vi.fn(), finalizeStreaming: () => null, isStreaming: () => false,
  setPendingAction: vi.fn(), clearPendingAction: vi.fn(), getPendingAction: vi.fn(), cancelStreamingWithMessage: vi.fn(),
  setStreamingError: vi.fn(), createAbortController: () => new AbortController(), clearAbortController: vi.fn(),
  isStreamAborting: () => aborting.shift() || false, resetAbortFlag: vi.fn(),
  getPendingHandoff: () => handoff, clearPendingHandoff: () => { handoff = null },
  setTurnHolders: vi.fn(), setTurnModelId: (id) => turnModels.push(id),
  setTurnSkills: vi.fn(), getTurnSkillUses: () => [], clearTurnSkills: vi.fn(), recordSkillUse: vi.fn(),
  requestUserStop: vi.fn(), resetUserStop: vi.fn(), isUserStopRequested: () => false, abortCurrentStream: vi.fn(),
}))
vi.mock('@/utils/messagesStorageUtils', () => ({ deleteConversationData: vi.fn(), saveMessagesToStorage: vi.fn(), loadMessagesFromStorage: () => [] }))
vi.mock('@/utils/messagesForAgentUtils', () => ({ convertMessagesForAgent: (m) => m }))
vi.mock('@/utils/streamingMessageUtils', () => ({ StreamHandler: class { async handleStream() { return '' } } }))
vi.mock('@/utils/modelUtils', () => ({ createModelInstance: vi.fn() }))
// The key check behind diagnoseTextModelFailure: key "k" is rejected, anything else lists models.
vi.mock('openai', () => ({
  default: class {
    constructor({ apiKey }) { this.apiKey = apiKey }
    get models() {
      return { list: async () => {
        if (this.apiKey === 'k') { const e = new Error('401'); e.status = 401; throw e }
        return { data: [{ id: 'gpt-6-luna', created: 1 }] }
      } }
    }
  },
}))

const { sendUserMessage } = await import('@/stores/conversationActionsStore')
const settings = await import('@/stores/settingsStore')
const { setFastEditsBuilt } = await import('@/utils/fastEditSwitch')
// about the agent's turn, without the fast edit before it (srs34.fastEdit.turn.test.js has that)
setFastEditsBuilt(false)

const TEXT = ['gpt-6-luna', 'gpt-6.1-terra', 'gpt-6.3-sol', 'gpt-6.3-astra', 'gpt-5.5']
  .map((id) => ({ id, name: id, provider: 'openai' }))

beforeEach(() => {
  calls.length = 0; added.length = 0; turnModels.length = 0; aborting = []; handoff = null
  onFirstStream = () => {}
  settings.$primaryProvider.set('openai'); settings.$openaiApiKey.set('k'); settings.$isValidatedOpenai.set(true)
  settings.$modelCatalog.set({ openai: { text: TEXT, image: [] } })
  settings.$levelModels.set({})
  settings.$levelEnabled.set({ ultra: true, high: true, medium: true, low: true })
  settings.resetIntelligenceLevel()
})

describe('SRS-7: a turn runs on the model of the level it was sent with', () => {
  it('FR-1.3: a message sent without touching the picker runs on Low', async () => {
    await sendUserMessage('hello')
    expect(calls[0].modelId).toBe('gpt-6-luna')
    expect(added[0]).toMatchObject({ role: 'user', level: 'low', modelId: 'gpt-6-luna' })
  })

  it('AC-3: the handoff target runs on the same model, despite changes during the turn (FR-4.2, FR-4.3)', async () => {
    settings.setIntelligenceLevel('high')
    onFirstStream = () => {
      settings.setLevelModel('high', 'gpt-5.5')  // Settings changed while the turn runs
      settings.setIntelligenceLevel('ultra')      // and the level
      aborting = [true]                           // the agent handed the conversation over
      handoff = { agentId: 'b', handoffContent: 'over to b' }
    }
    await sendUserMessage('plan the whole site')
    expect(calls.map((c) => c.modelId)).toEqual(['gpt-6.3-sol', 'gpt-6.3-sol'])
    expect(added[0]).toMatchObject({ role: 'user', level: 'high', modelId: 'gpt-6.3-sol' }) // FR-4.4
    expect(added[1]).toMatchObject({ role: 'system', content: 'over to b' })
    expect(added[1].level).toBeUndefined()
  })

  it('FR-1.3, FR-4.1: the turn model is set at the start, cleared at the end, and the picker returns to Low', async () => {
    settings.setIntelligenceLevel('ultra')
    await sendUserMessage('hard job')
    expect(calls[0].modelId).toBe('gpt-6.3-astra')
    expect(turnModels).toEqual(['gpt-6.3-astra', ''])
    expect(settings.$intelligenceLevel.get()).toBe('low')
  })

  it('a "Failed to fetch" with a rejected key tells the user to fix the key', async () => {
    agent.instance.stream.mockImplementationOnce(async () => { throw new TypeError('Failed to fetch') })
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await sendUserMessage('hi')
    const reply = added.find((m) => m.role === 'assistant')
    expect(reply.content).toMatch(/OpenAI rejected this key/)
    expect(reply.content).not.toMatch(/could not reach/)
    expect(reply.errorType).toBe('AuthError')
    expect(reply).toMatchObject({ level: 'low', modelId: 'gpt-6-luna' }) // shown in the agent badge
  })

  it('a "Failed to fetch" with a working key and a missing model names the model', async () => {
    settings.$openaiApiKey.set('good')
    settings.setIntelligenceLevel('ultra')
    agent.instance.stream.mockImplementationOnce(async () => { throw new TypeError('Failed to fetch') })
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await sendUserMessage('hi')
    expect(added.find((m) => m.role === 'assistant').content).toMatch(/gpt-6.3-astra is not available with this key/)
  })

  it('FR-1.3: the picker returns to Low even when the turn fails', async () => {
    settings.setIntelligenceLevel('high')
    agent.instance.stream.mockImplementationOnce(async () => { throw new Error('provider down') })
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await sendUserMessage('x')
    expect(settings.$intelligenceLevel.get()).toBe('low')
    expect(turnModels.at(-1)).toBe('')
  })
})

describe('SRS-20 AC-9: a turn with levels switched off (FR-8.3, FR-8.6)', () => {
  it('SRS-20 AC-9 FR-8.3: with Low off, a message sent without touching the picker runs on Medium and the picker returns to Medium', async () => {
    settings.setLevelEnabled('low', false)
    expect(settings.$intelligenceLevel.get()).toBe('medium')
    await sendUserMessage('hello')
    expect(calls[0].modelId).toBe('gpt-6.1-terra')
    expect(added[0]).toMatchObject({ role: 'user', level: 'medium', modelId: 'gpt-6.1-terra' })
    expect(settings.$intelligenceLevel.get()).toBe('medium')
  })

  it('SRS-20 AC-9 FR-8.6: turning off the level of the running turn changes nothing for that turn; after it the picker is on the start level', async () => {
    settings.setIntelligenceLevel('high')
    onFirstStream = () => {
      settings.setLevelEnabled('high', false) // during the turn
      aborting = [true]
      handoff = { agentId: 'b', handoffContent: 'over to b' }
    }
    await sendUserMessage('plan')
    expect(calls.map((c) => c.modelId)).toEqual(['gpt-6.3-sol', 'gpt-6.3-sol'])
    expect(turnModels.at(-1)).toBe('')
    expect(settings.$intelligenceLevel.get()).toBe('low')
  })
})
