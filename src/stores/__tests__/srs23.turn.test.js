// SRS-23 FR-1.4, FR-5.4, AC-12: the project summary of a turn. Real: conversationActionsStore,
// projectIndexStore. Mocked as in srs12.turn.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest'

const calls = []
const sent = []
let onFirstStream = () => {}
const agent = {
  instance: {
    stream: vi.fn(async ({ experimental_context, messages }) => {
      sent.push(messages)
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
    addMessageToActive: (m) => { added.push(m); return `id${added.length}` }, getActiveMessages: () => added.map((x) => ({ ...x })),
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

const toPlugin = []
vi.mock('@/utils/pluginUtils', () => ({
  sendMessageToPlugin: vi.fn(async (type) => {
    toPlugin.push(type)
    if (type === 'READ_PROJECT_ASSETS') {
      return { success: true, payload: { file: { id: 'f', name: 'Checkout', revn: 1 }, parts: { components: { items: [] }, colors: { items: [{ id: 'c1', name: 'Accent', color: '#ff0000' }] }, typographies: { items: [] }, tokens: { items: [] } } } }
    }
    if (type === 'GET_AVAILABLE_LIBRARIES') return { success: true, payload: { libraries: [{ id: 'l', name: 'Marketing Kit', connected: false }] } }
    return { success: true }
  }),
}))

const { sendUserMessage } = await import('@/stores/conversationActionsStore')
const settings = await import('@/stores/settingsStore')
const project = await import('@/stores/projectIndexStore')
const { setProjectSearchOn } = await import('@/projectSearch/switch')

const newest = () => sent.at(-1).at(-1).content
const reads = () => toPlugin.filter((t) => t === 'READ_PROJECT_ASSETS' || t === 'GET_AVAILABLE_LIBRARIES')

beforeEach(() => {
  setProjectSearchOn(true)
  settings.$primaryProvider.set('openai'); settings.$openaiApiKey.set('k'); settings.$isValidatedOpenai.set(true)
  settings.$modelCatalog.set({ openai: { text: [{ id: 'gpt-6-luna', name: 'gpt-6-luna', provider: 'openai' }], image: [] } })
  settings.resetIntelligenceLevel()
})

describe('SRS-23 AC-12: nothing is sent or read before the privacy text', () => {
  it('SRS-23 AC-12: no summary and no read, then both once the text has been shown', async () => {
    await sendUserMessage('hello')
    expect(newest()).toBe('hello')
    expect(calls.at(-1)).not.toHaveProperty('turnContext')
    expect(reads()).toEqual([])

    project.markPrivacyShown()
    await vi.waitFor(() => expect(project.$projectIndex.get().lists.phase).toBe('done'))
    await vi.waitFor(() => expect(project.$projectIndex.get().sources[0].phase).toBe('clean'))

    await sendUserMessage('again')
    expect(newest()).toMatch(/^again\n\n<project-assets status="partial">[\s\S]*1 colour[\s\S]*Not connected: Marketing Kit[\s\S]*<\/project-assets>$/)
    expect(calls.at(-1).turnContext).toHaveLength(1)
    // neither stored nor added to an older message
    expect(added.map((m) => m.content)).toEqual(['hello', 'again'])
    expect(sent.at(-1)[0].content).toBe('hello')
  })
})
