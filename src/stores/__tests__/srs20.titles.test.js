// @covers SRS-20 AC-9
// SRS-20 FR-8.5: titles and summaries use the start level's model (Low, or the lowest level that is on).
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('ai', () => ({ generateText: vi.fn(async () => ({ text: 'Title: T\nSummary: S', usage: {}, providerMetadata: {}, response: {} })) }))
vi.mock('@/stores/agentsStore', async () => {
  const { atom } = await import('nanostores')
  return { getAgentById: () => null, $activeAgent: atom('a'), setActiveAgent: vi.fn(), $combinedAgents: atom([]) }
})
vi.mock('@/stores/skillsStore', () => ({ captureTurnSkills: async () => null }))
vi.mock('@/stores/conversationsMetadataStore', () => ({
  createConversationMetadata: vi.fn(), getMetadataById: () => ({ messageCount: 2 }), incrementMessageCount: vi.fn(),
  updateTitleAndSummary: vi.fn(), getMetadataByAgent: vi.fn(), mergeStickySkills: vi.fn(), getStickySkills: () => [],
}))
vi.mock('@/stores/activeConversationStore', async () => {
  const { atom } = await import('nanostores')
  return {
    $activeConversationId: atom('conv'), $activeConversationFull: atom({ id: 'conv' }),
    $activeConversationMessages: atom([]), setReviewClaimer: () => {}, patchMessageReviews: () => {}, // SRS-24 FR-10
    loadActiveConversation: vi.fn(), clearActiveConversation: vi.fn(), addMessageToActive: vi.fn(),
    getActiveMessages: () => [{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }],
  }
})
vi.mock('@/stores/streamingMessageStore', () => ({
  $streamingMessage: { get: () => null }, setTurnModelId: vi.fn(), getTurnModelId: () => '',
  startStreaming: vi.fn(), finalizeStreaming: () => null, isStreaming: () => false,
}))
vi.mock('@/utils/messagesStorageUtils', () => ({ deleteConversationData: vi.fn(), saveMessagesToStorage: vi.fn(), loadMessagesFromStorage: () => [] }))
vi.mock('@/utils/messagesForAgentUtils', () => ({ convertMessagesForAgent: (m) => m }))
vi.mock('@/utils/streamingMessageUtils', () => ({ StreamHandler: class {} }))
vi.mock('@/utils/modelUtils', () => ({ createModelInstance: vi.fn(() => ({})) }))

const { generateConversationSummary } = await import('@/stores/conversationActionsStore')
const settings = await import('@/stores/settingsStore')
const { createModelInstance } = await import('@/utils/modelUtils')

const TEXT = ['gpt-6-luna', 'gpt-6.1-terra', 'gpt-6.3-sol', 'gpt-6.3-astra'].map((id) => ({ id, name: id, provider: 'openai' }))

beforeEach(() => {
  vi.clearAllMocks()
  settings.$primaryProvider.set('openai'); settings.$isValidatedOpenai.set(true)
  settings.$modelCatalog.set({ openai: { text: TEXT, image: [] } })
  settings.$levelModels.set({})
  settings.$levelEnabled.set({ ultra: true, high: true, medium: true, low: true })
})

describe('SRS-20 AC-9 FR-8.5: titles and summaries', () => {
  it('SRS-20 AC-9 FR-8.5: all levels on uses the Low model', async () => {
    await generateConversationSummary('conv')
    expect(createModelInstance).toHaveBeenCalledWith('gpt-6-luna')
  })

  it('SRS-20 AC-9 FR-8.5: with Low off the start level (Medium) model is used', async () => {
    settings.setLevelEnabled('low', false)
    await generateConversationSummary('conv')
    expect(createModelInstance).toHaveBeenCalledWith('gpt-6.1-terra')
  })
})
