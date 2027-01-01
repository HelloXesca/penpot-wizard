// SRS-23 FR-1.4, FR-5.4, AC-12: the project summary of a turn. Real: conversationActionsStore,
// projectIndexStore. Mocked as in srs12.turn.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import './beautyMemoryStorage'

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
    loadActiveConversation: vi.fn(), clearActiveConversation: vi.fn(), getKeptConversationIds: () => [], forgetConversation: vi.fn(),
    addMessageToActive: (m) => { added.push(m); return `id${added.length}` }, getActiveMessages: () => added.map((x) => ({ ...x })),
  }
})
const turnModels = []
let aborting = []
let handoff = null
let finished = []
vi.mock('@/stores/streamingMessageStore', () => ({
  $streamingMessage: { get: () => null }, startStreaming: vi.fn(), finalizeStreaming: () => finished.shift() ?? null, isStreaming: () => false,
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
// the connected library of a test, and whether its check never answers (SRS-23 FR-2.8)
let connectedLibrary = null
let checkHangs = false
// the automatic review after a turn (SRS-15): only when a test asks for one
let reviewDue = null
vi.mock('@/stores/beautyReview', () => ({
  beginSuggestionTurn: vi.fn(), endReviewTurn: vi.fn(), cancelReview: vi.fn(), commitReview: vi.fn(), makeReviewPicture: vi.fn(),
  rootTurnIdFor: (id) => id,
  endSuggestionTurn: async () => { const r = reviewDue; reviewDue = null; return r },
}))
vi.mock('@/utils/guardrailPicture', () => ({ guardrailPictureFor: async () => ({}) }))
vi.mock('@/utils/pluginUtils', () => ({
  sendMessageToPlugin: vi.fn(async (type, payload) => {
    toPlugin.push(type)
    if (type === 'READ_PROJECT_ASSETS' && payload?.part === 'check') {
      if (checkHangs) return new Promise(() => {})
      const connected = connectedLibrary ? [connectedLibrary] : []
      const libraries = Object.fromEntries(connected.map((l) => [l.id, { source: { key: `lib:${l.id}`, kind: 'library', ...l, hash: 'h', parts: { components: { items: [] }, colors: { items: [] }, typographies: { items: [] }, tokens: { items: [] } } } }]))
      return { success: true, payload: { connected, libraries } }
    }
    if (type === 'READ_PROJECT_ASSETS') {
      return { success: true, payload: { file: { id: 'f', name: 'Checkout', revn: 1 }, parts: { components: { items: [] }, colors: { items: [{ id: 'c1', name: 'Accent', color: '#ff0000' }] }, typographies: { items: [] }, tokens: { items: [] } } } }
    }
    if (type === 'GET_AVAILABLE_LIBRARIES') {
      const connected = connectedLibrary ? [{ ...connectedLibrary, connected: true }] : []
      return { success: true, payload: { libraries: [...connected, { id: 'l', name: 'Marketing Kit', connected: false }] } }
    }
    return { success: true }
  }),
}))

const { sendUserMessage, sendSystemMessage, createNewConversation } = await import('@/stores/conversationActionsStore')
const turn = await import('@/projectSearch/turn')
const { noticesFor } = await import('@/projectSearch/notices')
const settings = await import('@/stores/settingsStore')
const hooks = await import('@/stores/dsToolHooks')
const project = await import('@/stores/projectIndexStore')
const { setProjectSearchOn } = await import('@/projectSearch/switch')
const { setFastEditsBuilt } = await import('@/utils/fastEditSwitch')
// about the agent's turn, without the fast edit before it (srs34.fastEdit.turn.test.js has that)
setFastEditsBuilt(false)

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

const staleStatus = { status: 'partial', dirty: [{ source: '/project', name: 'this file', state: 'may be out of date' }] }
const grepCall = { toolCallId: 't1', toolName: 'grep', input: { pattern: 'x' }, output: { success: true, payload: staleStatus } }
const inSystem = () => sent.at(-1).filter((m) => m.role === 'system').map((m) => m.content).join()

describe('SRS-23 FR-1.4: turns that do not end in the user message', () => {
  beforeEach(async () => {
    project.markPrivacyShown()
    await vi.waitFor(() => expect(project.$projectIndex.get().sources[0].phase).toBe('clean'))
    added.length = 0; sent.length = 0; calls.length = 0; finished = []; handoff = null; aborting = []
  })

  it('SRS-23 AC-10: a system message keeps its text, and the summary comes as a user message', async () => {
    await sendSystemMessage('note', true)
    expect(inSystem()).toBe('note')
    expect(sent.at(-1).at(-1)).toMatchObject({ role: 'user', content: expect.stringMatching(/^<project-assets/) })
  })

  it('SRS-23 FR-1.4: a new chat starts no turn and reads no summary', async () => {
    toPlugin.length = 0
    await createNewConversation('a')
    expect(sent).toHaveLength(0)
    expect(reads()).toEqual([])
  })

  it('SRS-23 AC-13: a handoff is one turn, keeps the searches, and its summary is in a user message', async () => {
    const begin = vi.spyOn(project.projectIndex, 'beginTurn')
    aborting = [true]
    handoff = { agentId: 'b', handoffContent: 'over to you' }
    finished = [{ toolCalls: [{ toolCallId: 'p', toolName: 'send-query-to-agent', toolCalls: [grepCall] }] }, { content: 'done' }]
    await sendUserMessage('hand over')
    expect(sent).toHaveLength(2)
    expect(begin).toHaveBeenCalledTimes(1)
    expect(inSystem()).toBe('over to you')
    expect(sent.at(-1).at(-1)).toMatchObject({ role: 'user', content: expect.stringMatching(/^<project-assets/) })
    const answer = added.at(-1)
    expect(answer.searchCalls).toEqual([grepCall])
    expect([...noticesFor([{ ...answer, id: 'm' }]).values()]).toEqual([{ partial: ['this file'] }])
    begin.mockRestore()
  })

  it('SRS-23 FR-2.12: the automatic review keeps what the user turn searched', async () => {
    let inReview
    onFirstStream = () => turn.noteSearch(staleStatus)
    agent.instance.stream.mockImplementationOnce(async ({ messages, experimental_context }) => {
      sent.push(messages); calls.push(experimental_context); turn.noteSearch(staleStatus)
      return { fullStream: (async function* () {})() }
    }).mockImplementationOnce(async ({ messages, experimental_context }) => {
      sent.push(messages); calls.push(experimental_context); inReview = turn.lastSearch()
      return { fullStream: (async function* () {})() }
    })
    reviewDue = { text: 'review this', shapeIds: [], keys: [], count: 1 }
    await sendUserMessage('draw')
    expect(sent).toHaveLength(2)
    expect(inReview?.dirty).toHaveLength(1)
    expect(inSystem()).toContain('review this')
    expect(inSystem()).not.toContain('<project-assets')
    await sendUserMessage('next')
    expect(turn.lastSearch()).toBeNull()
  })
})

describe('SRS-23 FR-2.8, D-11: the turn and the check of the libraries', () => {
  beforeEach(async () => {
    project.markPrivacyShown()
    await vi.waitFor(() => expect(project.$projectIndex.get().sources[0].phase).toBe('clean'))
    added.length = 0; sent.length = 0; calls.length = 0; finished = []; handoff = null; aborting = []
  })

  it('SRS-23 FR-2.8: the summary of the turn names the library that the check found', async () => {
    connectedLibrary = { id: 'acme', name: 'Acme DS' }
    await sendUserMessage('hello')
    expect(newest()).toContain('Connected libraries: Acme DS')
    connectedLibrary = null
  })

  it('SRS-23 AC-17(2): a check that never answers holds the turn for 1 s, then it starts', async () => {
    connectedLibrary = { id: 'acme', name: 'Acme DS' }
    checkHangs = true
    const from = Date.now()
    await sendUserMessage('slow')
    expect(sent).toHaveLength(1)
    expect(Date.now() - from).toBeGreaterThanOrEqual(900)
    expect(added[0].content).toBe('slow')
    expect(newest()).toContain('<project-assets status="partial">')
    checkHangs = false
    connectedLibrary = null
  })
})

describe('SRS-25 FR-1.6: the end of a turn and the page of the user', () => {
  const opened = []
  const open = hooks.withPageReturn('open-page', async ({ pageId }) => ({ success: true, payload: { pageId } }))
  let page = 'mine'
  const visit = async () => {
    hooks.__setDsHooksTransport(async (type, payload) => {
      if (type === 'OPEN_PAGE') opened.push(payload.pageId)
      return { success: true, payload: { openPageId: page, pageIds: ['mine', 'home'] } }
    })
    await open({ pageId: 'home' }, { experimental_context: { delegationChain: ['component-builder'] } })
    page = 'home'
  }
  const held = () => {
    let release
    const gate = new Promise((r) => { release = r })
    agent.instance.stream.mockImplementationOnce(async () => { await gate; return { fullStream: (async function* () {})() } })
    return release
  }
  beforeEach(() => {
    hooks.resetDsToolHooksForTests()
    opened.length = 0; page = 'mine'; added.length = 0; finished = []; handoff = null; aborting = []
  })

  it('AC-4: a turn that ends returns the user', async () => {
    await visit()
    await sendUserMessage('build')
    await vi.waitFor(() => expect(opened).toEqual(['mine']))
  })

  it('AC-4: a turn that ends after another one started does not', async () => {
    await visit()
    const [releaseFirst, releaseSecond] = [held(), held()]
    const streams = agent.instance.stream.mock.calls.length
    const first = sendUserMessage('one')
    await vi.waitFor(() => expect(agent.instance.stream.mock.calls.length).toBe(streams + 1))
    const second = sendUserMessage('two')
    await vi.waitFor(() => expect(agent.instance.stream.mock.calls.length).toBe(streams + 2))
    releaseFirst()
    await first
    await new Promise((r) => setTimeout(r, 20))
    expect(opened).toEqual([])
    releaseSecond()
    await second
    await vi.waitFor(() => expect(opened).toEqual(['mine']))
  })
})
