// SRS-37 FR-6, AC-7: an answer that comes after Stop gave up waiting. FR-12, AC-13: an agent that was cut off.
// FR-7, AC-8: when the turn takes the user back. Real: conversationActionsStore, the conversation and streaming stores and StreamHandler. Fake: the agent.
import '../__tests__/beautyMemoryStorage'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const runs = vi.hoisted(() => [])
vi.mock('@/stores/agentsStore', async () => {
  const { atom } = await import('nanostores')
  const $activeAgent = atom('designer')
  const instance = {
    // each stream is driven by the test; it ignores the abort signal, like a tool that cannot be stopped
    stream: async ({ abortSignal }) => {
      const queue = []
      let wake = null
      const put = (item) => { queue.push(item); wake?.() }
      runs.push({ abortSignal, put, text: (text) => put({ type: 'text-delta', text }), end: (finishReason = 'stop') => { put({ type: 'finish', finishReason }); put(null) } })
      return {
        fullStream: (async function* () {
          for (;;) {
            while (!queue.length) await new Promise((r) => { wake = r })
            const item = queue.shift()
            if (!item) return
            if (item instanceof Error) throw item
            yield item
          }
        })(),
      }
    },
  }
  return {
    getAgentById: (id) => ({ id, name: id, toolIds: [], instance }),
    initializeAgents: () => {},
    $activeAgent,
    setActiveAgent: (id) => $activeAgent.set(id),
    $combinedAgents: atom([{ id: 'designer' }]),
    $agentsData: atom([]),
  }
})
vi.mock('@/utils/pluginUtils', () => ({ sendMessageToPlugin: async () => ({ success: true }) }))
vi.mock('@/utils/modelUtils', () => ({ createModelInstance: vi.fn() }))
const back = vi.hoisted(() => vi.fn())
vi.mock('@/stores/dsToolHooks', async (original) => ({ ...(await original()), returnToUserPage: back }))
const review = vi.hoisted(() => ({ next: null }))
vi.mock('@/stores/beautyReview', async (original) => ({
  ...(await original()), endSuggestionTurn: async () => review.next, commitReview: () => {}, endReviewTurn: () => {},
}))

const { sendUserMessage, handleCancelStreaming, createNewConversation, deleteConversation, setActiveConversation } =
  await import('@/stores/conversationActionsStore')
const { $streamingMessage, setPendingAction, isStreaming, requestUserStop, setPendingHandoff, abortCurrentStream } = await import('@/stores/streamingMessageStore')
const { setActiveAgent } = await import('@/stores/agentsStore')
const { $activeConversationId } = await import('@/stores/activeConversationStore')
const { getMetadataById } = await import('@/stores/conversationsMetadataStore')
const { loadMessagesFromStorage } = await import('@/utils/messagesStorageUtils')
const { CUT_TEXT } = await import('@/assets/turnTexts')
const { sendQueryToAgentTool } = await import('@/assets/tools/agentsTools')

const answers = (id) => loadMessagesFromStorage(id).filter((m) => m.role === 'assistant' && !m.greeting)
const texts = (id) => answers(id).map((m) => m.content).join('\n')
vi.setConfig({ testTimeout: 30000 })
// 10 s: on a busy computer the turn can take longer than the default second to start.
const started = (n) => vi.waitFor(() => expect(runs).toHaveLength(n), { timeout: 10000 })
const STOPPED = 'Stopped by you'

/** A turn the user stopped: the dialog waited its 5 s and closed the bubble; the stream is still open. */
async function stuckTurn(action) {
  const conversation = await createNewConversation('designer')
  const turn = sendUserMessage('draw it')
  await started(1)
  runs[0].put({ type: 'tool-call', toolCallId: 'c1', toolName: 'create-rectangle', input: {} })
  runs[0].text('half')
  await vi.waitFor(() => expect($streamingMessage.get()?.content).toBe('half'), { timeout: 10000 })
  vi.useFakeTimers()
  setPendingAction(action)
  const done = handleCancelStreaming()
  await vi.advanceTimersByTimeAsync(5000)
  await done
  vi.useRealTimers()
  expect(isStreaming()).toBe(false)
  return { conversation, turn }
}

beforeEach(() => { localStorage.clear(); runs.length = 0; back.mockClear(); review.next = null; setActiveAgent('designer') })
afterEach(() => vi.useRealTimers())

describe('SRS-37 FR-6, AC-7: late answers', () => {
  it('AC-7: with another conversation open, the late answer is stored in its own', async () => {
    const other = await createNewConversation('designer')
    const { conversation, turn } = await stuckTurn({ type: 'switch_conversation', data: { conversationId: other } })
    expect($activeConversationId.get()).toBe(other)
    runs[0].text(' and done')
    runs[0].end()
    await turn
    expect(answers(other)).toEqual([])
    const own = answers(conversation)
    expect(own).toHaveLength(2)
    expect(own[0].content).toContain(STOPPED)
    expect(own[1].content).toBe('half and done')
    expect(own[1].toolCalls.map((c) => c.toolName)).toEqual(['create-rectangle'])
    expect(getMetadataById(conversation).messageCount).toBe(loadMessagesFromStorage(conversation).length)
  })

  it('AC-7: a newer turn keeps its bubble, its Stop and its answer', async () => {
    const other = await createNewConversation('designer')
    const { conversation, turn } = await stuckTurn({ type: 'switch_conversation', data: { conversationId: other } })
    const newer = sendUserMessage('second')
    await started(2)
    runs[1].text('new ')
    await vi.waitFor(() => expect($streamingMessage.get()?.content).toBe('new '), { timeout: 10000 })
    const bubble = $streamingMessage.get()
    // what the old stream sends now reaches no bubble
    runs[0].put({ type: 'tool-call', toolCallId: 'c2', toolName: 'create-text', input: {} })
    runs[0].put({ type: 'tool-result', toolCallId: 'c1', output: { success: true } })
    runs[0].put({ type: 'error', error: new Error('old failure') })
    runs[0].text(' late')
    runs[0].end()
    await turn
    expect($streamingMessage.get()).toEqual(bubble)
    expect(runs[1].abortSignal.aborted).toBe(false)
    runs[1].text('answer')
    runs[1].end()
    await newer
    expect(texts(other)).toBe('new answer')
    expect(answers(conversation).at(-1).content).toBe('half late')
    expect(answers(conversation).at(-1).toolCalls.map((c) => [c.toolName, c.state])).toEqual([['create-rectangle', 'success'], ['create-text', 'error']])
  })

  it('AC-7: a late abort of the old stream does not stop the newer turn', async () => {
    const other = await createNewConversation('designer')
    const { conversation, turn } = await stuckTurn({ type: 'switch_conversation', data: { conversationId: other } })
    const newer = sendUserMessage('second')
    await started(2)
    requestUserStop() // the newer turn is being stopped: that flag is its own
    runs[0].put(Object.assign(new Error('aborted'), { name: 'AbortError' }))
    await turn
    expect(isStreaming()).toBe(true)
    runs[1].end()
    await newer
    expect(answers(conversation).at(-1).content).toBe('half')
    expect(texts(other)).toContain(STOPPED)
  })

  it('AC-7: with its conversation deleted, the late answer is dropped', async () => {
    const other = await createNewConversation('designer')
    const { conversation, turn } = await stuckTurn({ type: 'switch_conversation', data: { conversationId: other } })
    deleteConversation(conversation)
    runs[0].end()
    await turn
    expect(loadMessagesFromStorage(conversation)).toEqual([])
    expect(getMetadataById(conversation)).toBeUndefined()
    expect(answers(other)).toEqual([])
    setActiveConversation(other)
  })
})

describe('SRS-37 FR-12, AC-13: an agent that is cut off', () => {
  const answer = async (steps) => {
    const conversation = await createNewConversation('designer')
    const turn = sendUserMessage('a large task')
    await started(1)
    steps(runs[0])
    await turn
    return texts(conversation)
  }

  it('AC-13: at its limit of steps the chat says so', async () => {
    const text = await answer((run) => { run.text('Working on it.'); run.end('tool-calls') })
    expect(text).toContain('Working on it.')
    expect(text).toContain(CUT_TEXT)
  })

  it('AC-13: without a word the chat says so', async () => {
    expect(await answer((run) => run.end('stop'))).toContain(CUT_TEXT)
  })

  it('AC-13: so does the agent the conversation was passed to', async () => {
    const conversation = await createNewConversation('designer')
    const turn = sendUserMessage('a large task')
    await started(1)
    setPendingHandoff({ agentId: 'drawer', handoffContent: 'passed' })
    abortCurrentStream()
    runs[0].end()
    await started(2)
    runs[1].end('tool-calls')
    await turn
    expect(texts(conversation)).toContain(CUT_TEXT)
  })

  it('AC-13: a called agent that is cut off is not taken for done', async () => {
    const call = sendQueryToAgentTool.function({ agentId: 'drawer', query: 'draw' }, { toolCallId: 't1' })
    await started(1)
    runs[0].end('tool-calls')
    expect(await call).toMatchObject({ success: false, message: expect.stringContaining('stopped before it was finished') })
  })

  it('AC-13: an answer that ended well carries no such line', async () => {
    expect(await answer((run) => { run.text('Done.'); run.end('stop') })).toBe('Done.')
  })
})

describe('SRS-37 FR-7.1, AC-8: when the user is taken back', () => {
  const start = async () => {
    await createNewConversation('designer')
    const turn = sendUserMessage('draw')
    await started(1)
    expect(back).not.toHaveBeenCalled()
    return { turn } // not the promise itself: that would be awaited
  }

  it.each([
    ['ends well', () => { runs[0].text('Done.'); runs[0].end() }],
    ['is stopped', () => { requestUserStop(); runs[0].end() }],
    ['fails', () => runs[0].put(new Error('boom'))],
  ])('AC-8: once, when the turn %s', async (_, finish) => {
    const { turn } = await start()
    finish()
    await turn
    expect(back).toHaveBeenCalledTimes(1)
  })

  it('AC-8: after the review round, which reads the page the agent drew on', async () => {
    review.next = { text: 'review', count: 1, keys: [], shapeIds: [] }
    const { turn } = await start()
    runs[0].text('Done.')
    runs[0].end()
    await started(2)
    expect(back).not.toHaveBeenCalled()
    review.next = null
    runs[1].text('Fixed.')
    runs[1].end()
    await turn
    expect(back).toHaveBeenCalledTimes(1)
  })

  it('AC-7: a late turn does not move the user once a newer one has started (FR-6.2)', async () => {
    const other = await createNewConversation('designer')
    const { turn } = await stuckTurn({ type: 'switch_conversation', data: { conversationId: other } })
    const newer = sendUserMessage('second')
    await started(2)
    runs[0].end()
    await turn
    expect(back).not.toHaveBeenCalled()
    runs[1].text('answer')
    runs[1].end()
    await newer
    expect(back).toHaveBeenCalledTimes(1)
  })
})
