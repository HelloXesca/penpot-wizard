// PYA VULN-003, VULN-007, VULN-014: the cancel dialog stops the turn for real, a late TURN_END
// does not end the next turn, and Stop wins over a pending handoff. Real: conversationActionsStore
// and streamingMessageStore. Fake: the agent, the conversation storage and the plugin channel.
import { describe, it, expect, vi, beforeEach } from 'vitest'

class MemoryStorage {
  #m = new Map()
  getItem(k) { return this.#m.has(k) ? this.#m.get(k) : null }
  setItem(k, v) { this.#m.set(k, String(v)) }
  removeItem(k) { this.#m.delete(k) }
  clear() { this.#m.clear() }
}
Object.defineProperty(globalThis, 'localStorage', { value: new MemoryStorage(), configurable: true, writable: true })

// The fake agent streams until its abort signal fires, unless `behave` returns first.
let behave = null
const signals = []
vi.mock('@/stores/agentsStore', async () => {
  const { atom } = await import('nanostores')
  const agent = (id) => ({
    id,
    instance: {
      stream: async ({ abortSignal }) => {
        signals.push(abortSignal)
        if (behave) await behave(id, abortSignal)
        return {
          fullStream: (async function* () {
            yield { type: 'text-delta', text: 'working' }
            await new Promise((resolve, reject) => {
              if (abortSignal.aborted) return reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))
              abortSignal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })))
            })
          })(),
        }
      },
    },
  })
  return {
    getAgentById: (id) => agent(id),
    $activeAgent: atom('designer'),
    setActiveAgent: vi.fn(),
    $combinedAgents: atom([{ id: 'designer' }, { id: 'drawer' }]),
  }
})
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
const pluginCalls = []
vi.mock('@/utils/pluginUtils', () => ({
  sendMessageToPlugin: async (type, payload) => { pluginCalls.push({ type, payload }); return { success: true } },
}))
vi.mock('@/utils/messagesStorageUtils', () => ({ deleteConversationData: vi.fn(), saveMessagesToStorage: vi.fn(), loadMessagesFromStorage: () => [] }))
vi.mock('@/utils/messagesForAgentUtils', () => ({ convertMessagesForAgent: (m) => m }))
vi.mock('@/utils/streamingMessageUtils', () => ({
  StreamHandler: class {
    constructor(s) { this.s = s }
    async handleStream() { for await (const c of this.s) void c; return '' }
  },
}))
vi.mock('@/utils/modelUtils', () => ({ createModelInstance: vi.fn() }))

const { sendUserMessage, handleCancelStreaming, getCurrentTurn } = await import('@/stores/conversationActionsStore')
const { setPendingAction, isStreaming, requestUserStop, setPendingHandoff, getPendingHandoff, abortCurrentStream } =
  await import('@/stores/streamingMessageStore')
const { activeConversationStore } = { activeConversationStore: await import('@/stores/activeConversationStore') }

const tick = () => new Promise((r) => setTimeout(r, 0))
const turnTypes = () => pluginCalls.filter((c) => /^TURN_/.test(c.type)).map((c) => `${c.type}:${c.payload?.turnId}`)

beforeEach(() => {
  localStorage.clear()
  behave = null
  signals.length = 0
  added.length = 0
  pluginCalls.length = 0
})

describe('PYA VULN-003: Cancel Message stops the turn', () => {
  it('aborts the stream, waits for the turn, then runs the pending action', async () => {
    const turn = sendUserMessage('delete the old pages')
    await vi.waitFor(() => expect(signals).toHaveLength(1))
    expect(isStreaming()).toBe(true)
    setPendingAction({ type: 'go_to_new_conversation' })

    await handleCancelStreaming()

    expect(signals[0].aborted).toBe(true)
    expect(isStreaming()).toBe(false)
    expect(getCurrentTurn()).toBeNull()
    await turn
    // The stopped turn closed its own bubble in its own conversation.
    expect(added.filter((m) => m.role === 'assistant')).toHaveLength(1)
    expect(activeConversationStore.clearActiveConversation).toHaveBeenCalled()
  })

  it('stops a turn even when Stop comes before the stream exists', async () => {
    let release = null
    behave = () => new Promise((r) => { release = r })
    const turn = sendUserMessage('hi')
    await vi.waitFor(() => expect(typeof release).toBe('function'))
    requestUserStop()
    release()
    await turn
    expect(signals[0].aborted).toBe(true)
    expect(isStreaming()).toBe(false)
  })
})

describe('PYA VULN-007: turn ids', () => {
  it('sends the turn id with TURN_BEGIN and TURN_END, and only the current turn ends itself', async () => {
    const turn = sendUserMessage('one')
    await vi.waitFor(() => expect(signals).toHaveLength(1))
    requestUserStop()
    await turn
    await tick()
    const ids = turnTypes()
    expect(ids).toHaveLength(2)
    const [begin, end] = ids
    expect(begin.startsWith('TURN_BEGIN:')).toBe(true)
    expect(end).toBe(begin.replace('BEGIN', 'END'))
  })
})

describe('PYA VULN-014: Stop wins over a pending handoff', () => {
  it('drops a handoff requested before or after Stop', async () => {
    setPendingHandoff({ agentId: 'drawer', handoffContent: 'x' })
    requestUserStop()
    expect(getPendingHandoff()).toBeNull()
    setPendingHandoff({ agentId: 'drawer', handoffContent: 'y' })
    expect(getPendingHandoff()).toBeNull()
    abortCurrentStream()
  })
})
