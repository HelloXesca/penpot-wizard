// @vitest-environment node
// SRS-40 FR-3.2, AC-3: the line under the reply. Real: conversationActionsStore, the plugin's turn state, gate and
// textFit. Fake: the agent, the conversation storage, the plugin channel and Penpot.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createFakePenpot10 } from '@/plugin/api10/testing/fakePenpot10'
import { ClientQueryType as T } from '@/types/types'

class MemoryStorage {
  #m = new Map()
  getItem(k) { return this.#m.has(k) ? this.#m.get(k) : null }
  setItem(k, v) { this.#m.set(k, String(v)) }
  removeItem(k) { this.#m.delete(k) }
  clear() { this.#m.clear() }
}
Object.defineProperty(globalThis, 'localStorage', { value: new MemoryStorage(), configurable: true, writable: true })

let work = async () => {} // what the agent does in its turn
vi.mock('@/stores/beautyReview', async (original) => ({
  ...(await original()),
  endSuggestionTurn: async () => null, commitReview: () => {}, endReviewTurn: () => {},
}))
vi.mock('@/stores/reuseLineStore', () => ({ noteReuseLeft: async () => null, closeReuseLine: () => {} }))
vi.mock('@/stores/agentsStore', async () => {
  const { atom } = await import('nanostores')
  const agent = (id) => ({
    id,
    instance: {
      stream: async () => {
        await work()
        return { fullStream: (async function* () { yield { type: 'text-delta', text: 'done' } })() }
      },
    },
  })
  return {
    getAgentById: agent, $activeAgent: atom('designer'), setActiveAgent: vi.fn(), $combinedAgents: atom([{ id: 'designer' }]),
  }
})
const messages = []
vi.mock('@/stores/activeConversationStore', async () => {
  const { atom } = await import('nanostores')
  return {
    $activeConversationId: atom('conv'), $activeConversationFull: atom({ id: 'conv' }),
    $activeConversationMessages: atom([]), setReviewClaimer: () => {}, patchMessageReviews: () => {},
    loadActiveConversation: vi.fn(), clearActiveConversation: vi.fn(),
    addMessageToActive: (m) => { const id = `m${messages.length}`; messages.push({ ...m, id }); return id },
    getActiveMessages: () => messages,
  }
})
vi.mock('@/utils/pluginUtils', () => ({
  sendMessageToPlugin: async (type, payload) => {
    const { dispatchClientQuery } = await import('@/plugin/dispatch')
    const { turnMisfits } = await import('@/plugin/textFit')
    if (type === 'TEXT_FIT') return { success: true, payload: turnMisfits() }
    return dispatchClientQuery(type, payload)
  },
}))
vi.mock('@/utils/messagesStorageUtils', () => ({ deleteConversationData: vi.fn(), saveMessagesToStorage: vi.fn(), loadMessagesFromStorage: () => [] }))
vi.mock('@/utils/messagesForAgentUtils', () => ({ convertMessagesForAgent: (m) => m }))
vi.mock('@/utils/streamingMessageUtils', () => ({
  StreamHandler: class {
    constructor(s) { this.s = s }
    async handleStream() { for await (const c of this.s) void c; return 'done' }
  },
}))
vi.mock('@/utils/modelUtils', () => ({ createModelInstance: vi.fn() }))

const { sendUserMessage } = await import('@/stores/conversationActionsStore')
const { $textFitLines } = await import('@/stores/textFitLineStore')

let fake
let id
beforeEach(() => {
  fake = createFakePenpot10()
  globalThis.penpot = fake.penpot
  const t = fake.penpot.createText('Own style text')
  id = t.id
  const rec = fake.record(id)
  Object.assign(rec, { name: 'Title', fontSize: '20', width: 150, height: 24, growType: 'fixed' })
  Object.defineProperty(rec, 'textBounds', {
    get: () => ({ x: rec.x, y: rec.y, width: rec.width, height: Math.ceil((rec.characters.length * rec.fontSize * 0.5) / rec.width) * rec.fontSize * 1.2 }),
  })
  messages.length = 0
  $textFitLines.set({})
})

const modify = async (props) => {
  const { sendMessageToPlugin } = await import('@/utils/pluginUtils')
  const reply = await sendMessageToPlugin(T.MODIFY_SHAPE, { shapeId: id, propertiesToModify: props })
  expect(reply.success, reply.message).toBe(true)
}

async function turn(doing) {
  work = doing
  await sendUserMessage('Make this text bigger.')
  await new Promise((r) => setTimeout(r, 20)) // the line is not awaited
  const reply = messages.filter((m) => m.role === 'assistant').pop()
  return $textFitLines.get()[reply?.id]
}

describe('SRS-40 AC-3 the line at the end of the turn', () => {
  it('a text that does not fit gives the line', async () => {
    expect(await turn(() => modify({ fontSize: '28' }))).toBe('"Title" does not fit its text box.')
  })

  it('a text repaired in the turn gives none', async () => {
    expect(await turn(async () => { await modify({ fontSize: '28' }); await modify({ height: 80 }) })).toBeUndefined()
  })

  it('a text that the user changed meanwhile gives none', async () => {
    expect(await turn(async () => {
      await modify({ fontSize: '28' })
      fake.record(id).characters = 'The user writes something else, which is long'
    })).toBeUndefined()
  })

  it('the next turn does not repeat it', async () => {
    await turn(() => modify({ fontSize: '28' }))
    expect(await turn(async () => {})).toBeUndefined()
  })
})
