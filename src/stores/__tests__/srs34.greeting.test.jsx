// SRS-34 AC-3: a new chat shows a written greeting, with no model call, no hidden message and no cost entry;
// the user can write at once; old chats open and are sent as before. Real: conversationActionsStore, the
// conversation and message stores, Footer. Fake: the agent and the plugin channel.
// @covers SRS-34 FR-2.1 FR-2.2 FR-2.3 FR-2.4 FR-2.5
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

const sent = []
const toPlugin = []
const GREETING = "I'm Designer. Tell me what to design."

vi.mock('@/stores/agentsStore', async () => {
  const { atom } = await import('nanostores')
  const $activeAgent = atom('designer')
  const stream = vi.fn(async ({ messages }) => {
    sent.push(messages)
    return { fullStream: (async function* () { yield { type: 'text-delta', text: 'an answer' } })() }
  })
  return {
    getAgentById: (id) => ({ id, instance: { stream } }),
    $activeAgent,
    setActiveAgent: (id) => $activeAgent.set(id),
    $combinedAgents: atom([
      { id: 'designer', name: 'Designer', greeting: { en: GREETING } },
      { id: 'mine', name: 'My\nhelper', isUserCreated: true },
    ]),
  }
})
vi.mock('@/utils/pluginUtils', () => ({
  sendMessageToPlugin: vi.fn(async (type) => { toPlugin.push(type); return { success: true, payload: {} } }),
}))

const { createNewConversation, sendUserMessage } = await import('@/stores/conversationActionsStore')
const A = await import('@/stores/activeConversationStore')
const { getMetadataById } = await import('@/stores/conversationsMetadataStore')
const { $streamingMessage, isStreaming } = await import('@/stores/streamingMessageStore')
const { $intelligenceLevel } = await import('@/stores/settingsStore')
const { convertMessagesForAgent } = await import('@/utils/messagesForAgentUtils')
const { $usageLedger } = await import('@/stores/usageStore')
const { default: Footer } = await import('@/components/Chat/Footer/Footer')

globalThis.IS_REACT_ACT_ENVIRONMENT = true

beforeEach(() => { sent.length = 0; toPlugin.length = 0 })
afterEach(() => { A.clearActiveConversation(); localStorage.clear() })

describe('SRS-34 AC-3: a new chat', () => {
  it('SRS-34 AC-3: holds the written greeting and starts no turn', async () => {
    const streamed = []
    const unlisten = $streamingMessage.listen((m) => streamed.push(m))
    const level = $intelligenceLevel.get()
    const ledger = $usageLedger.get()
    const id = await createNewConversation('designer')
    unlisten()
    const messages = A.getActiveMessages()
    expect(messages).toHaveLength(1)
    expect(messages[0]).toMatchObject({ role: 'assistant', agentId: 'designer', content: GREETING, greeting: true })
    expect(messages[0].hidden).toBeUndefined()
    expect(getMetadataById(id).messageCount).toBe(1)
    expect(sent).toEqual([]) // no model call, so no cost entry
    expect(toPlugin).not.toContain('TURN_BEGIN')
    expect($usageLedger.get()).toBe(ledger)
    expect($intelligenceLevel.get()).toBe(level)
    expect(streamed).toEqual([])
    expect(isStreaming()).toBe(false)
  })

  it('SRS-34 AC-3: an agent with no written greeting gets one line with its name (FR-2.2)', async () => {
    await createNewConversation('mine')
    expect(A.getActiveMessages()[0].content).toBe("I'm My helper. What would you like to do?")
  })

  it('SRS-34 AC-3: the greeting is saved with the chat and comes back (FR-2.4)', async () => {
    const id = await createNewConversation('designer')
    A.clearActiveConversation()
    A.loadActiveConversation(id)
    expect(A.getActiveMessages()).toMatchObject([{ role: 'assistant', content: GREETING, greeting: true }])
  })

  it('SRS-34 AC-3: the text field is open at once, and the first request starts with the user message (FR-2.3)', async () => {
    await createNewConversation('designer')
    const container = document.createElement('div')
    const root = createRoot(container)
    await act(async () => root.render(<Footer />))
    const box = container.querySelector('textarea')
    expect(box.disabled).toBe(false)
    act(() => root.unmount())

    await sendUserMessage('hello')
    expect(sent).toHaveLength(1)
    expect(sent[0]).toEqual([{ role: 'user', content: 'hello' }])
  })

  it('SRS-34 AC-3: a chat made before this opens as it was and is sent as before (FR-2.5)', () => {
    const old = [
      { id: '1', role: 'system', content: 'Start the conversation by greeting the user and introducing yourself.', hidden: true },
      { id: '2', role: 'assistant', content: 'Hola, soy Designer.' },
      { id: '3', role: 'user', content: 'hi' },
      { id: '4', role: 'assistant', content: 'Hello.' },
    ]
    localStorage.setItem('messages_v2_old', JSON.stringify(old.map((m) => ({ ...m, timestamp: new Date(0).toISOString() }))))
    A.loadActiveConversation('old')
    expect(A.getActiveMessages().filter((m) => !m.hidden).map((m) => m.content)).toEqual(['Hola, soy Designer.', 'hi', 'Hello.'])
    expect(convertMessagesForAgent(A.getActiveMessages())).toEqual([
      { role: 'system', content: 'Start the conversation by greeting the user and introducing yourself.' },
      { role: 'assistant', content: 'Hola, soy Designer.' },
      { role: 'user', content: 'hi' },
      { role: 'assistant', content: 'Hello.' },
    ])
  })
})
