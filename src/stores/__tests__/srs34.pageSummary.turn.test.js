// SRS-34 FR-3.1, FR-3.5, FR-3.6: where the <penpot-page> block is in the requests of real turns and of
// sub-agents. Real: conversationActionsStore, queryAgent, the streaming store. Fake: agents, the plugin.
// @covers SRS-34 FR-3.1 FR-3.5 FR-3.6
import { describe, it, expect, vi, beforeEach } from 'vitest'
import './beautyMemoryStorage'

const sent = [] // { agent, messages, context }
let during = null
const agentOf = (id) => ({
  id,
  instance: {
    stream: vi.fn(async ({ messages, experimental_context }) => {
      sent.push({ agent: id, messages, context: experimental_context })
      const run = during
      during = null
      return { fullStream: (async function* () { if (run) yield* run(); yield { type: 'text-delta', text: 'ok' } })() }
    }),
  },
})
const agents = { drawer: agentOf('drawer'), modifier: agentOf('modifier'), planner: agentOf('planner') }

// the automatic review after a turn (SRS-15): only when a test asks for one
let reviewDue = null
vi.mock('@/stores/beautyReview', () => ({
  beginSuggestionTurn: vi.fn(), endReviewTurn: vi.fn(), cancelReview: vi.fn(), commitReview: vi.fn(), makeReviewPicture: vi.fn(),
  rootTurnIdFor: (id) => id,
  endSuggestionTurn: async () => { const r = reviewDue; reviewDue = null; return r },
}))
vi.mock('@/utils/guardrailPicture', async (original) => ({ ...(await original()), guardrailPictureFor: async () => ({}) }))

vi.mock('@/stores/agentsStore', async () => {
  const { atom } = await import('nanostores')
  const $activeAgent = atom('drawer')
  return {
    getAgentById: (id) => agents[id], initializeAgents: () => {}, $activeAgent,
    setActiveAgent: (id) => $activeAgent.set(id), $combinedAgents: atom([{ id: 'drawer' }, { id: 'modifier' }, { id: 'planner' }]),
  }
})

// the library check of SRS-23: at once unless a test holds it
let libraries = null
vi.mock('@/stores/projectIndexStore', async (original) => {
  const real = await original()
  return { ...real, beginProjectTurn: (turn) => libraries?.() ?? real.beginProjectTurn(turn) }
})

let boards = []
let answers = true
let onRead = null
const reads = []
vi.mock('@/utils/pluginUtils', () => ({
  sendMessageToPlugin: vi.fn(async (type, payload, options) => {
    if (type !== 'PAGE_SUMMARY') return { success: true, payload: {} }
    reads.push(options)
    onRead?.()
    if (!answers) return new Promise((resolve, reject) => setTimeout(() => reject(new Error('no answer')), options.timeoutMs))
    return { success: true, payload: { pageId: 'p', pageName: 'Home', boards: [...boards], free: { x: 0, y: 0 }, tokenSets: [] } }
  }),
}))

const { sendUserMessage, sendSystemMessage } = await import('@/stores/conversationActionsStore')
const { $activeAgent } = await import('@/stores/agentsStore')
const A = await import('@/stores/activeConversationStore')
const { createConversationMetadata } = await import('@/stores/conversationsMetadataStore')
const {
  setPendingHandoff, abortCurrentStream, requestUserStop, createAbortController, getAbortSignal, resetUserStop,
} = await import('@/stores/streamingMessageStore')
const { queryAgent, streamAgentWithMessages } = await import('@/utils/agentUtils')

const text = (m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))
const withBlock = (messages) => messages.filter((m) => text(m).includes('<penpot-page '))

beforeEach(() => {
  A.loadActiveConversation(createConversationMetadata('drawer'))
  $activeAgent.set('drawer')
  libraries = null
  sent.length = 0; reads.length = 0; boards = []; answers = true; during = null; reviewDue = null; onRead = null
  resetUserStop()
})

describe('SRS-34 AC-4: the block in a turn', () => {
  it('is on the newest user message only, after its text; not stored, not on older messages', async () => {
    await sendUserMessage('first')
    await sendUserMessage('second')
    const { messages } = sent.at(-1)
    expect(withBlock(messages)).toEqual([messages.at(-1)])
    expect(messages.at(-1)).toMatchObject({ role: 'user', content: expect.stringMatching(/^second\n\n<penpot-page [\s\S]*<\/penpot-page>$/) })
    expect(messages[0]).toEqual({ role: 'user', content: 'first' })
    expect(JSON.stringify(A.getActiveMessages())).not.toContain('penpot-page')
    expect(sent.at(-1).context.turnContext).toBeUndefined() // sub-agents read their own
    expect(reads).toEqual([{ timeoutMs: 300 }, { timeoutMs: 300 }])
  })

  it('never goes into a system message: it comes as a user message of its own', async () => {
    await sendSystemMessage('note', true)
    const { messages } = sent.at(-1)
    expect(messages.filter((m) => m.role === 'system').map(text)).toEqual(['note'])
    expect(messages.at(-1)).toMatchObject({ role: 'user', content: expect.stringMatching(/^<penpot-page /) })
  })

  it('is read again after a handoff, and only for an agent on the list', async () => {
    during = async function* () {
      boards = [{ id: 'new', name: 'Drawn meanwhile' }]
      setPendingHandoff({ agentId: 'planner', handoffContent: 'plan this' })
      abortCurrentStream()
      yield { type: 'text-delta', text: '' }
    }
    await sendUserMessage('draw and hand over')
    expect(sent.map((s) => s.agent)).toEqual(['drawer', 'planner'])
    expect(withBlock(sent[1].messages)).toEqual([])
    expect(reads).toHaveLength(1)
  })

  it('is on the request of the Drawer after a handoff, and on that of the automatic review it answers', async () => {
    $activeAgent.set('modifier')
    during = async function* () {
      boards = [{ id: 'new', name: 'Drawn meanwhile' }]
      setPendingHandoff({ agentId: 'drawer', handoffContent: 'draw this' })
      abortCurrentStream()
      yield { type: 'text-delta', text: '' }
    }
    await sendUserMessage('draw and hand over')
    expect(sent.map((s) => s.agent)).toEqual(['modifier', 'drawer'])
    expect(withBlock(sent[0].messages)).toEqual([])
    expect(text(sent[1].messages.at(-1))).toMatch(/^<penpot-page [\s\S]*Drawn meanwhile/)

    sent.length = 0
    reviewDue = { text: 'review this', shapeIds: [], keys: [], count: 1 }
    await sendUserMessage('draw again')
    expect(sent).toHaveLength(2)
    const review = sent[1].messages
    expect(review.filter((m) => m.role === 'system').map(text)).toContain('review this')
    expect(text(review.at(-1))).toMatch(/^<penpot-page /)
  })

  it('is read while the library check of the turn is still under way, and both are waited for', async () => {
    let done
    libraries = () => new Promise((resolve) => { done = resolve })
    const turn = sendUserMessage('hello')
    await vi.waitFor(() => expect(reads).toHaveLength(1))
    expect(sent).toEqual([])
    done()
    await turn
    expect(withBlock(sent[0].messages)).toHaveLength(1)
  })

  it('is not read when the user talks to an agent that is not on the list', async () => {
    $activeAgent.set('modifier')
    await sendUserMessage('change it')
    expect(sent[0].messages).toEqual([{ role: 'user', content: 'change it' }])
    expect(reads).toEqual([])
  })

  it('is left out after 300 ms without an answer (FR-3.5)', async () => {
    answers = false
    const started = Date.now()
    await sendUserMessage('hello')
    expect(Date.now() - started).toBeGreaterThanOrEqual(290)
    expect(sent.at(-1).messages).toEqual([{ role: 'user', content: 'hello' }])
  })

  it('Stop while the page is read ends the turn as stopped, with no model call', async () => {
    answers = false
    const turn = sendUserMessage('hello')
    await vi.waitFor(() => expect(reads).toHaveLength(1))
    requestUserStop()
    expect((await turn).outcome).toBe('stopped')
    expect(sent).toEqual([])
    expect(A.getActiveMessages().at(-1).content).toContain('Stopped by you')
  })
})

const calls = {
  queryAgent: () => queryAgent({ id: 'drawer', query: { query: 'x' } }),
  streamAgentWithMessages: () => streamAgentWithMessages({ id: 'drawer', messages: [{ role: 'user', content: 'x' }] }),
}

describe.each(Object.entries(calls))('SRS-34 AC-4: Stop while %s reads the page', (name, call) => {
  it('does not call the model', async () => {
    createAbortController()
    onRead = () => requestUserStop()
    await expect(call()).rejects.toMatchObject({ name: 'AbortError' })
    expect(sent).toEqual([])
  })

  it('does not take the signal of a turn started meanwhile', async () => {
    createAbortController()
    let next
    onRead = () => { next = createAbortController().signal }
    await expect(call()).rejects.toMatchObject({ name: 'AbortError' })
    expect(sent).toEqual([])
    expect(getAbortSignal()).toBe(next)
    expect(next.aborted).toBe(false)
  })
})

describe('SRS-34 AC-4: the block for a sub-agent (FR-3.1)', () => {
  it('is added to a conversation passed to the Drawer', async () => {
    const messages = [{ role: 'user', content: 'earlier' }, { role: 'assistant', content: 'ok' }, { role: 'user', content: 'go' }]
    await streamAgentWithMessages({ id: 'drawer', messages })
    expect(withBlock(sent[0].messages)).toEqual([sent[0].messages.at(-1)])
    expect(sent[0].messages.at(-1).content).toMatch(/^go\n\n<penpot-page /)
    expect(messages.at(-1).content).toBe('go') // the caller's list is not changed
  })

  it('is read anew for each call, and is not handed down with the turn context', async () => {
    await queryAgent({ id: 'drawer', query: { query: 'one' }, turnContext: ['<summary/>'] })
    boards = [{ id: 'new', name: 'Second board' }]
    await queryAgent({ id: 'drawer', query: { query: 'two' }, turnContext: ['<summary/>'] })
    const [one, two] = sent.map((s) => s.messages[0].content)
    expect(one).toMatch(/"query":"one"\}\n\n<summary\/>\n\n<penpot-page [\s\S]*No boards\./)
    expect(two).toContain('Second board')
    expect(sent[1].context.turnContext).toEqual(['<summary/>'])
    expect(reads).toHaveLength(2)
  })

  it('is not read for a sub-agent that is not on the list', async () => {
    await queryAgent({ id: 'planner', query: { query: 'plan' } })
    await queryAgent({ id: 'modifier', query: { query: 'change' } })
    expect(sent.map((s) => s.messages[0].content).join()).not.toContain('penpot-page')
    expect(reads).toEqual([])
  })
})
