// SRS-15 AC-18, AC-23 (FR-21.4, FR-21.5, FR-21.9, FR-21.10): the turn code around the review round.
// Real: conversationActionsStore, turnBudget, settingsStore. Mocked as in srs12.turn.test.js, and
// beautyReview (its decisions are tested in beautyReview.test.js; here only the wiring).
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, vi, beforeEach } from 'vitest'

const streams = []
const meta = vi.hoisted(() => ({ messageCount: 1 }))
const titles = vi.hoisted(() => vi.fn(async () => ({ text: 'Title: T\nSummary: S', usage: {} })))
vi.mock('ai', async (original) => ({ ...(await original()), generateText: titles }))
let onStream = () => {}
let canDismiss = true
const agent = {
  toolIds: ['dismiss-suggestion'],
  instance: {
    stream: vi.fn(async ({ experimental_context, messages }) => {
      streams.push({ ctx: experimental_context, messages: [...messages] })
      await onStream(streams.length)
      return { fullStream: (async function* () {})() }
    }),
  },
}
const activeAgent = { value: null }

vi.mock('@/stores/agentsStore', async () => {
  const { atom } = await import('nanostores')
  const $activeAgent = atom('a')
  activeAgent.value = $activeAgent
  return { getAgentById: () => ({ ...agent, toolIds: canDismiss ? agent.toolIds : [] }), $activeAgent, setActiveAgent: vi.fn(), $combinedAgents: atom([{ id: 'a' }]) }
})
vi.mock('@/stores/skillsStore', () => ({ captureTurnSkills: async () => null }))
vi.mock('@/stores/conversationsMetadataStore', () => ({
  createConversationMetadata: vi.fn(), getMetadataById: () => ({ ...meta }), incrementMessageCount: () => { meta.messageCount += 1 },
  updateTitleAndSummary: vi.fn(), getMetadataByAgent: vi.fn(), mergeStickySkills: vi.fn(), getStickySkills: () => [],
}))
const added = []
const conv = { id: 'conv' }
vi.mock('@/stores/activeConversationStore', async () => {
  const { atom } = await import('nanostores')
  const $activeConversationId = atom('conv')
  conv.atom = $activeConversationId
  return {
    $activeConversationId, $activeConversationFull: atom({ id: 'conv' }),
    loadActiveConversation: vi.fn(), clearActiveConversation: vi.fn(),
    addMessageToActive: (m) => { added.push(m); return `id${added.length}` }, getActiveMessages: () => meta.history ?? [],
  }
})
let aborting = []
let finalMsg = null
let streaming = false
let userStop = false
let handoffs = []
vi.mock('@/stores/streamingMessageStore', () => ({
  $streamingMessage: { get: () => null }, startStreaming: vi.fn(), finalizeStreaming: () => finalMsg, isStreaming: () => streaming,
  setPendingAction: vi.fn(), clearPendingAction: vi.fn(), getPendingAction: vi.fn(), cancelStreamingWithMessage: vi.fn(),
  setStreamingError: vi.fn(), createAbortController: () => new AbortController(), clearAbortController: vi.fn(),
  isStreamAborting: () => aborting.shift() || false, resetAbortFlag: vi.fn(),
  getPendingHandoff: () => handoffs[0] ?? null, clearPendingHandoff: () => { handoffs.shift() },
  setTurnHolders: vi.fn(), setTurnModelId: vi.fn(),
  setTurnSkills: vi.fn(), getTurnSkillUses: () => [], clearTurnSkills: vi.fn(), recordSkillUse: vi.fn(),
  requestUserStop: vi.fn(), resetUserStop: vi.fn(), isUserStopRequested: () => userStop, abortCurrentStream: vi.fn(),
}))
vi.mock('@/utils/messagesStorageUtils', () => ({ deleteConversationData: vi.fn(), saveMessagesToStorage: vi.fn(), loadMessagesFromStorage: () => [] }))
vi.mock('@/utils/messagesForAgentUtils', () => ({ convertMessagesForAgent: (m) => m }))
vi.mock('@/utils/streamingMessageUtils', () => ({ StreamHandler: class { async handleStream() { return '' } } }))
vi.mock('@/utils/modelUtils', () => ({ createModelInstance: vi.fn() }))
vi.mock('openai', () => ({ default: class { get models() { return { list: async () => ({ data: [] }) } } } }))
const plugin = vi.fn(async () => ({ success: true }))
vi.mock('@/utils/pluginUtils', () => ({ sendMessageToPlugin: (...a) => plugin(...a) }))

// the review module: only the wiring is under test
const R = {
  begin: vi.fn(), commit: vi.fn(), end: vi.fn(), endReview: vi.fn(), cancel: vi.fn(), picture: vi.fn(),
}
vi.mock('@/stores/beautyReview', () => ({
  beginSuggestionTurn: (...a) => R.begin(...a), endSuggestionTurn: (...a) => R.end(...a),
  rootTurnIdFor: (id) => `s:${id}`, commitReview: (...a) => R.commit(...a), endReviewTurn: (...a) => R.endReview(...a), cancelReview: (...a) => R.cancel(...a), makeReviewPicture: (...a) => R.picture(...a),
}))
const health = vi.fn(async () => null)
vi.mock('@/stores/dsAuditStore', () => ({ healthAfterTurn: (...a) => health(...a) }))
const noted = vi.fn(async () => 'line1')
const closed = vi.fn()
vi.mock('@/stores/reuseLineStore', () => ({ noteReuseLeft: (...a) => noted(...a), closeReuseLine: (...a) => closed(...a) }))
const lint = { triggerLint: vi.fn() }
vi.mock('@/stores/beautyLintStore', () => lint)
let reads = true
vi.mock('@/assets/tools/previewTools', () => ({ chatModelReadsImages: () => reads }))

const { sendUserMessage, sendSystemMessage } = await import('@/stores/conversationActionsStore')
const settings = await import('@/stores/settingsStore')
const { setOld } = await import('./guardrailsTestKit')
const budget = await import('@/stores/turnBudget')
const { setFastEditsBuilt } = await import('@/utils/fastEditSwitch')
// about the agent's turn, without the fast edit before it (srs34.fastEdit.turn.test.js has that)
setFastEditsBuilt(false)

const TEXT = ['gpt-6-luna', 'gpt-6.3-sol'].map((id) => ({ id, name: id, provider: 'openai' }))
const REVIEW = { text: 'REVIEW TEXT', count: 2, keys: ['k1', 'k2'], shapeIds: ['s1', 's2'] }
const T = () => R.begin.mock.calls[0][0].turnId // the turn counter is module state: ids are not 1 after earlier tests
const begins = () => plugin.mock.calls.filter((c) => c[0] === 'TURN_BEGIN').map((c) => c[1])

beforeEach(() => {
  streams.length = 0; added.length = 0; aborting = []; finalMsg = null; streaming = false; userStop = false; handoffs = []; canDismiss = true; reads = true
  onStream = () => {}
  plugin.mockClear()
  health.mockClear()
  noted.mockClear()
  closed.mockClear()
  for (const f of [...Object.values(R), lint.triggerLint]) f.mockReset()
  R.end.mockResolvedValue(null)
  R.picture.mockResolvedValue({ ok: true, base64: 'B64', mediaType: 'image/png', text: 'PIC TEXT' })
  conv.atom.set('conv'); activeAgent.value.set('a')
  settings.$primaryProvider.set('openai'); settings.$openaiApiKey.set('k'); settings.$isValidatedOpenai.set(true)
  settings.$modelCatalog.set({ openai: { text: TEXT, image: [] } })
  settings.$levelModels.set({})
  setOld(settings, { reviewAfterTurn: true })
  settings.resetIntelligenceLevel()
  budget.resetTurnBudget()
})

describe('SRS-15 AC-18 the review turn (FR-21.4, FR-21.9)', () => {
  it('SRS-15 AC-18: after a normal turn the baseline starts, the decision runs and the review is one hidden system message', async () => {
    R.end.mockResolvedValueOnce(REVIEW)
    finalMsg = { content: 'done', agentId: 'a', toolCalls: [] }
    await sendUserMessage('make a card')
    expect(R.begin).toHaveBeenCalledWith({ turnId: T(), conversationId: 'conv' })
    expect(R.end).toHaveBeenCalledWith({ turnId: T(), outcome: 'done', userStopped: false, directorId: 'a', directorCanDismiss: true, health: [] })
    expect(added.map((m) => m.role)).toEqual(['user', 'assistant', 'system', 'assistant'])
    expect(added[2]).toMatchObject({ role: 'system', content: 'REVIEW TEXT', hidden: true, beautyReview: true, reviewCount: 2 })
    expect(added[0].beautyReview).toBeUndefined()
    expect(added[1].beautyReview).toBeUndefined()
    expect(added[3].beautyReview).toBe(true) // the review's answer is marked (SRS-14)
    expect(streams).toHaveLength(2)
    expect(streams[1].ctx.beautyReview).toBe(true)
    expect(streams[0].ctx.beautyReview).toBeUndefined()
    expect(R.endReview).toHaveBeenCalledWith({ turnId: T() })
    expect(R.commit).toHaveBeenCalledWith({ turnId: T() })
    expect(R.begin).toHaveBeenCalledTimes(1) // the review turn takes no baseline
    expect(R.end).toHaveBeenCalledTimes(1) // and never decides again (G_NO_CHAIN by structure)
  })

  it('SRS-25 AC-11 (D-5.3-11): the turn counts as open in the gap before the review and through the review round', async () => {
    const { $openUserTurns } = await import('@/stores/userTurnStore')
    const open = []
    R.end.mockImplementationOnce(async () => { open.push($openUserTurns.get()); return REVIEW })
    R.endReview.mockImplementationOnce(() => open.push($openUserTurns.get()))
    await sendUserMessage('make a card')
    expect(open).toEqual([1, 1])
    expect($openUserTurns.get()).toBe(0)
  })

  it('SRS-25 AC-15 (FR-6.5): the new health findings are asked for before the review is decided, and once more after it', async () => {
    health.mockResolvedValueOnce({ send: ['H'] })
    R.end.mockResolvedValueOnce(REVIEW)
    await sendUserMessage('make a card')
    expect(health.mock.calls.map(([a]) => a.turnId)).toEqual([T(), T()])
    expect(R.end.mock.calls[0][0].health).toEqual(['H'])
    expect(health.mock.invocationCallOrder[0]).toBeLessThan(R.end.mock.invocationCallOrder[0])
  })

  it('SRS-15 AC-18: TURN_BEGIN carries the same rootTurnId for both turns', async () => {
    R.end.mockResolvedValueOnce(REVIEW)
    await sendUserMessage('make a card')
    expect(begins()).toMatchObject([{ turnId: T(), rootTurnId: `s:${T()}` }, { turnId: T() + 1, rootTurnId: `s:${T()}`, review: true }])
    expect(begins()[0].review).toBeUndefined()
    expect(begins()[0].health).toBe(true) // SRS-25 AC-15 (FR-6.7)
  })

  it('SRS-15 AC-18: the review runs on the level and model of the user message, although the picker went back to Low', async () => {
    settings.setIntelligenceLevel('high')
    R.end.mockResolvedValueOnce(REVIEW)
    await sendUserMessage('plan')
    expect(settings.$intelligenceLevel.get()).toBe('low')
    expect(streams.map((s) => s.ctx.modelId)).toEqual(['gpt-6.3-sol', 'gpt-6.3-sol'])
    expect(added[1]).toMatchObject({ role: 'system' })
  })

  it('SRS-15 AC-23 NFR-7: the 8 look-ats span the user message: 8 taken in the first turn, the review turn gets none', async () => {
    R.end.mockResolvedValueOnce(REVIEW)
    let refusal = 'unset'
    onStream = (n) => {
      if (n === 1) for (let i = 0; i < 8; i += 1) expect(budget.takeTurnBudget('lookAts')).toBeNull()
      if (n === 2) refusal = budget.takeTurnBudget('lookAts')
    }
    await sendUserMessage('x')
    expect(refusal).toMatch(/look-at limit reached/)
  })

  it('SRS-15 AC-18: a new user message resets the look-ats', async () => {
    onStream = (n) => { if (n === 1) for (let i = 0; i < 8; i += 1) budget.takeTurnBudget('lookAts') }
    await sendUserMessage('x')
    onStream = () => {}
    await sendUserMessage('y')
    expect(budget.getTurnBudgetUse().lookAts).toBe(0)
  })

  it('SRS-15 AC-18: no review, no extra turn and a lint for the row when the decision says none', async () => {
    await sendUserMessage('x')
    expect(streams).toHaveLength(1)
    expect(R.endReview).not.toHaveBeenCalled()
    expect(lint.triggerLint).toHaveBeenCalled()
  })

  it('SRS-15 AC-18: system messages (greeting, handoff) take no baseline and no review', async () => {
    await sendSystemMessage('Start the conversation', true)
    expect(R.begin).not.toHaveBeenCalled()
    expect(R.end).not.toHaveBeenCalled()
  })

  it('SRS-15 AC-18 FR-21.9: the decision goes to the active agent and knows whether it can dismiss', async () => {
    canDismiss = false
    await sendUserMessage('x')
    expect(R.end).toHaveBeenCalledWith(expect.objectContaining({ directorId: 'a', directorCanDismiss: false }))
  })

  it.each([
    ['Stop (the stream was aborted)', () => { aborting = [true] }, 'stopped'],
    ['an error in the stream', () => { finalMsg = { content: '', error: 'boom', agentId: 'a' } }, 'error'],
    ['an exception', () => { agent.instance.stream.mockImplementationOnce(async () => { throw new TypeError('bad') }); vi.spyOn(console, 'error').mockImplementation(() => {}) }, 'error'],
  ])('SRS-15 AC-18 FR-21.5: %s gives the outcome %s to the decision', async (_n, setup, outcome) => {
    setup()
    await sendUserMessage('x')
    expect(R.end).toHaveBeenCalledWith(expect.objectContaining({ outcome }))
  })

  it('SRS-15 AC-18 FR-21.5: the Stop flag is passed on', async () => {
    userStop = true
    await sendUserMessage('x')
    expect(R.end).toHaveBeenCalledWith(expect.objectContaining({ userStopped: true }))
  })

  it('SRS-15 AC-18 FR-21.5: a message sent in the gap cancels the review', async () => {
    R.end.mockImplementationOnce(async () => { streaming = true; return REVIEW })
    await sendUserMessage('x')
    expect(streams).toHaveLength(1)
    expect(R.cancel).toHaveBeenCalledWith({ turnId: T() })
    expect(R.commit).not.toHaveBeenCalled() // a cancelled review is never committed
  })

  it.each([
    ['the conversation changed', () => conv.atom.set('other')],
    ['the agent changed', () => activeAgent.value.set('b')],
  ])('SRS-15 AC-18 FR-21.5: %s in the gap cancels the review', async (_n, change) => {
    R.end.mockImplementationOnce(async () => { change(); return REVIEW })
    await sendUserMessage('x')
    expect(streams).toHaveLength(1)
    expect(R.cancel).toHaveBeenCalled()
  })

  it('SRS-15 AC-18 FR-21.5: Stop during the review ends it with the cancel message and starts no further review', async () => {
    R.end.mockResolvedValueOnce(REVIEW)
    finalMsg = { content: 'half', agentId: 'a', toolCalls: [] }
    onStream = (n) => { if (n === 2) aborting = [true] }
    await sendUserMessage('x')
    const last = added[added.length - 1]
    expect(last).toMatchObject({ role: 'assistant', beautyReview: true })
    expect(last.content).toMatch(/_Stopped by you\._$/)
    expect(R.end).toHaveBeenCalledTimes(1)
    expect(R.endReview).toHaveBeenCalledWith({ turnId: T() })
    expect(plugin.mock.calls.filter((c) => c[0] === 'TURN_END')).toHaveLength(2)
  })
})

describe('SRS-15 AC-23, SRS-20 AC-8 the review picture (FR-21.10, FR-7)', () => {
  const imageParts = (messages) => messages.flatMap((m) => (Array.isArray(m.content) ? m.content.filter((p) => p.type === 'image') : []))
  const lastText = (messages) => {
    const m = messages[messages.length - 1]
    return typeof m.content === 'string' ? m.content : m.content[0].text
  }
  const review = async () => {
    R.end.mockResolvedValueOnce(REVIEW)
    await sendUserMessage('x')
  }

  it('SRS-20 AC-8: attachPicture false (the default) still makes the picture; one guardrail picture, no look-at, nothing stored', async () => {
    await review()
    expect(R.picture).toHaveBeenCalledWith(expect.objectContaining({ shapeIds: ['s1', 's2'], keys: ['k1', 'k2'] }), { deadline: expect.any(Number), signal: expect.any(AbortSignal) })
    expect(imageParts(streams[1].messages)).toEqual([{ type: 'image', image: 'B64', mediaType: 'image/png' }])
    const last = streams[1].messages[streams[1].messages.length - 1]
    expect(last.role).toBe('user')
    expect(last.content[0].text).toContain('tool output, not from the user')
    expect(last.content[0].text).toContain('PIC TEXT')
    expect(JSON.stringify(added)).not.toContain('B64')
    expect(budget.getTurnBudgetUse()).toMatchObject({ guardrailPictures: 1, lookAts: 0 })
  })

  it('SRS-20 AC-19: a picture with parts left out for time names them in the review message (FR-7.6)', async () => {
    R.picture.mockResolvedValue({ ok: true, base64: 'B64', mediaType: 'image/png', text: 'PIC TEXT', missing: ['Card', 'Button'] })
    await review()
    expect(imageParts(streams[1].messages)).toHaveLength(1)
    expect(lastText(streams[1].messages)).toContain('PIC TEXT\nNot in the picture (no time): "Card", "Button".')
  })

  it('SRS-20 AC-8: the model does not read images: text with the reason, no picture, no budget', async () => {
    reads = false
    await review()
    expect(R.picture).not.toHaveBeenCalled()
    expect(imageParts(streams[1].messages)).toHaveLength(0)
    expect(lastText(streams[1].messages)).toContain('No picture: the chat model does not read images.')
    expect(budget.getTurnBudgetUse().guardrailPictures).toBe(0)
  })

  it('SRS-20 AC-8: a picture that fails or throws gives text with the reason and the budget back', async () => {
    R.picture.mockResolvedValue(null)
    await review()
    expect(imageParts(streams[1].messages)).toHaveLength(0)
    expect(lastText(streams[1].messages)).toContain('No picture: the export failed.')
    expect(budget.getTurnBudgetUse().guardrailPictures).toBe(0)
    expect(streams).toHaveLength(2)
    streams.length = 0
    R.picture.mockRejectedValue(new Error('no canvas'))
    await review()
    expect(lastText(streams[1].messages)).toContain('No picture: the export failed.')
    expect(streams).toHaveLength(2)
  })

  it('SRS-20 AC-8: a picture that takes longer than 12 s gives the timeout reason', async () => {
    vi.useFakeTimers()
    try {
      R.picture.mockReturnValue(new Promise(() => {}))
      R.end.mockResolvedValueOnce(REVIEW)
      const p = sendUserMessage('x')
      await vi.advanceTimersByTimeAsync(13000)
      await p
      expect(lastText(streams[1].messages)).toContain('No picture: it took too long.')
      expect(budget.getTurnBudgetUse().guardrailPictures).toBe(0)
    } finally { vi.useRealTimers() }
  })

  it('SRS-20 AC-8: 8 look-ats used: the picture is still made (separate budget)', async () => {
    onStream = (n) => { if (n === 1) for (let i = 0; i < 8; i += 1) budget.takeTurnBudget('lookAts') }
    await review()
    expect(imageParts(streams[1].messages)).toHaveLength(1)
  })

  it('SRS-20 AC-8: 3 turn pictures used in the user turn: the review still gets its picture', async () => {
    onStream = (n) => { if (n === 1) for (let i = 0; i < 3; i += 1) budget.takeGuardrailPicture('turn') }
    await review()
    expect(imageParts(streams[1].messages)).toHaveLength(1)
    expect(budget.getTurnBudgetUse().guardrailPictures).toBe(4)
  })

  it('SRS-20 AC-8: a review with no shapes pushes nothing', async () => {
    R.end.mockResolvedValueOnce({ ...REVIEW, shapeIds: [] })
    await sendUserMessage('x')
    expect(R.picture).not.toHaveBeenCalled()
    expect(JSON.stringify(streams[1].messages)).not.toContain('No picture')
  })

  it('SRS-20 AC-8 FR-7.1: conversationActionsStore.js no longer reads attachPicture', async () => {
    const { readFileSync } = await import('node:fs')
    expect(readFileSync(`${process.cwd()}/src/stores/conversationActionsStore.js`, 'utf8')).not.toContain('attachPicture')
  })
})

describe('SRS-20 FR-8.5: how often the title is made, and the Stop note', () => {
  // A turn adds two messages: the one sent and the answer.
  async function turns(n) {
    for (let i = 0; i < n; i += 1) {
      await sendUserMessage('x')
      await vi.advanceTimersByTimeAsync(1000)
    }
  }
  it('SRS-20 FR-8.5: a title is made once per 5 messages, also with 2 messages a turn', async () => {
    vi.useFakeTimers()
    meta.messageCount = 0
    meta.history = [{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }]
    titles.mockClear()
    finalMsg = { content: 'ok', agentId: 'a', toolCalls: [] }
    const at = []
    for (let i = 1; i <= 10; i += 1) {
      const before = titles.mock.calls.length
      await turns(1)
      if (titles.mock.calls.length > before) at.push(meta.messageCount)
    }
    vi.useRealTimers()
    expect(at).toEqual([6, 10, 16, 20])
  })
  it('SRS-20 FR-8.5: a turn that fails with an abort says it was stopped, in English', async () => {
    meta.messageCount = 1
    finalMsg = { content: 'half', agentId: 'a', toolCalls: [] }
    onStream = () => { throw Object.assign(new Error('aborted'), { name: 'AbortError' }) }
    await sendUserMessage('x')
    expect(added[added.length - 1].content).toBe('half\n\n⚠️ _Stopped by you._')
  })
})

describe('SRS-20 FR-8.5: every way a turn ends makes the title when it is due', () => {
  const fails = (name, message) => () => { throw Object.assign(new Error(message), { name }) }
  it.each([
    ['is stopped', 4, () => { onStream = () => { aborting = [true] } }],
    ['is stopped by an abort error', 4, () => { onStream = fails('AbortError', 'aborted') }],
    ['fails', 4, () => { onStream = fails('Error', 'boom') }],
    // three messages: the user's, the handoff and the answer
    ['hands over', 4, () => { handoffs = [{ agentId: 'a', handoffContent: 'go' }]; onStream = (n) => { if (n === 1) aborting = [true] } }],
    ['hands over after an abort error', 4, () => { handoffs = [{ agentId: 'a', handoffContent: 'go' }]; onStream = (n) => { if (n === 1) fails('AbortError', 'aborted')() } }],
    // the user's turn ends at 4; the review turn passes 5
    ['has a review turn', 2, () => { R.end.mockResolvedValueOnce(REVIEW) }],
  ])('SRS-20 FR-8.5: a turn that %s', async (_name, count, arrange) => {
    vi.useFakeTimers()
    meta.messageCount = count
    meta.history = [{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }]
    titles.mockClear()
    finalMsg = { content: 'half', agentId: 'a', toolCalls: [] }
    arrange()
    await sendUserMessage('x')
    await vi.advanceTimersByTimeAsync(1000)
    vi.useRealTimers()
    expect(titles).toHaveBeenCalledTimes(1)
  })
})

describe('SRS-25 repair: the turn and the design system check', () => {
  const never = () => new Promise(() => {})

  it.each([
    ['Stop', () => { userStop = true }],
    ['an error', () => { finalMsg = { content: '', error: 'boom', agentId: 'a' } }],
    ['an agent that cannot dismiss', () => { canDismiss = false }],
  ])('SRS-25 AC-15: after %s the turn does not wait for the check', async (_n, setup) => {
    setup()
    health.mockImplementationOnce(never)
    await sendUserMessage('x')
    expect(health).toHaveBeenCalledTimes(1)
    expect(R.end).toHaveBeenCalledWith(expect.objectContaining({ health: [] }))
  })

  it('SRS-25 AC-15: the Reuse line and the page lint come before the wait, once', async () => {
    let release
    health.mockImplementationOnce(({ onWait }) => { onWait(); return new Promise((r) => { release = r }) })
    const sent = sendUserMessage('x')
    await vi.waitFor(() => expect(noted).toHaveBeenCalledTimes(1))
    expect(lint.triggerLint).toHaveBeenCalled()
    expect(R.end).not.toHaveBeenCalled()
    release(null)
    await sent
    expect(noted).toHaveBeenCalledTimes(1)
  })

  it('SRS-25 AC-15: a review after the wait moves the line to its own reply', async () => {
    health.mockImplementationOnce(async ({ onWait }) => { onWait(); return { send: ['H'] } })
    R.end.mockResolvedValueOnce(REVIEW)
    await sendUserMessage('x')
    expect(noted).toHaveBeenCalledTimes(2)
    expect(closed).toHaveBeenCalledWith('line1')
  })
})
