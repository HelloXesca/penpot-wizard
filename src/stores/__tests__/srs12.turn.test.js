// SRS-12 AC-4, FR-6.1: a user message carries what the chip shows, for the whole turn, handoffs
// included. Real: conversationActionsStore, canvasSelectionStore. Mocked as in srs7.turn.test.js.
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

vi.mock('@/utils/pluginUtils', () => ({ sendMessageToPlugin: vi.fn(async () => ({ success: true })) }))

const { sendUserMessage, sendSystemMessage } = await import('@/stores/conversationActionsStore')
const settings = await import('@/stores/settingsStore')
const sel = await import('@/stores/canvasSelectionStore')
const { setFastEditsBuilt } = await import('@/utils/fastEditSwitch')
// about the agent's turn, without the fast edit before it (srs34.fastEdit.turn.test.js has that)
setFastEditsBuilt(false)

const TEXT = [{ id: 'gpt-6-luna', name: 'gpt-6-luna', provider: 'openai' }]
let seq = 0
const select = (...ids) => sel.applySelectionMessage({
  seq: ++seq, pageId: 'p1', pageName: 'Home', total: ids.length,
  shapes: ids.map((id) => ({ id, name: `N${id}`, type: 'rectangle' })),
})

beforeEach(() => {
  calls.length = 0; added.length = 0; turnModels.length = 0; aborting = []; handoff = null
  onFirstStream = () => {}
  settings.$primaryProvider.set('openai'); settings.$openaiApiKey.set('k'); settings.$isValidatedOpenai.set(true)
  settings.$modelCatalog.set({ openai: { text: TEXT, image: [] } })
  settings.$levelModels.set({})
  settings.resetIntelligenceLevel()
  sel.resetCanvasSelection()
  seq = 0
})

describe('SRS-12 AC-4: the selection goes with the message', () => {
  it('FR-4.1, FR-4.2, FR-5.4: the shown selection is stored on the message and given to the turn', async () => {
    select('a', 'b')
    await sendUserMessage('make these red')
    const expected = { pageId: 'p1', pageName: 'Home', total: 2, shapes: [
      { id: 'a', name: 'Na', type: 'rectangle' }, { id: 'b', name: 'Nb', type: 'rectangle' }] }
    expect(added[0]).toMatchObject({ role: 'user', content: 'make these red', selection: expected })
    expect(calls[0].selection).toEqual(expected)
  })

  it('no selection: nothing on the message or in the context', async () => {
    await sendUserMessage('hello')
    expect(added[0].selection).toBeUndefined()
    expect(calls[0].selection).toBeUndefined()
  })

  it('FR-3.5: after "Leave out" the message goes without it, and only that message', async () => {
    select('a')
    sel.leaveOutSelection()
    await sendUserMessage('what is on this page?')
    expect(added[0].selection).toBeUndefined()
    expect(sel.$selectionLeftOut.get()).toBe(false)
    await sendUserMessage('and this?')
    expect(added.filter((m) => m.role === 'user')[1].selection.shapes[0].id).toBe('a')
  })

  it('FR-4.4: system and hidden messages never carry a selection, and do not use up "Leave out"', async () => {
    select('a')
    sel.leaveOutSelection()
    await sendSystemMessage('greeting', true)
    await sendUserMessage('hidden user', true)
    expect(added.filter((m) => m.selection)).toEqual([])
    expect(calls.every((c) => !c.selection)).toBe(true)
    expect(sel.$selectionLeftOut.get()).toBe(true)
  })

  it('FR-6.1: a selection made during the turn does not change it; the handoff target gets the same', async () => {
    select('a')
    onFirstStream = () => {
      select('b')                     // the user clicks something else while the agent works
      aborting = [true]
      handoff = { agentId: 'b', handoffContent: 'over to b' }
    }
    await sendUserMessage('fix this')
    expect(calls.map((c) => c.selection.shapes[0].id)).toEqual(['a', 'a'])
    expect(added[0].selection.shapes[0].id).toBe('a')
    expect(added[1]).toMatchObject({ role: 'system', content: 'over to b' })
    expect(added[1].selection).toBeUndefined()
    expect(sel.selectionForMessage().shapes[0].id).toBe('b') // the next message gets b
  })
})

describe('SRS-44 FR-1.1: the selection at the end of a turn', () => {
  it('is asked for again, so a board filled by the turn has its number', async () => {
    const { sendMessageToPlugin } = await import('@/utils/pluginUtils')
    sendMessageToPlugin.mockClear()
    sel.applySelectionMessage({ seq: ++seq, pageId: 'p1', pageName: 'Home', total: 1, shapes: [{ id: 'a', name: 'Day', type: 'board' }] })
    await sendUserMessage('fill this screen')
    const asked = sendMessageToPlugin.mock.calls.map(([type]) => type)
    expect(asked).toContain('GET_SELECTION')
  })
})
