// SRS-33 FR-6: starting a chat and writing the list when the storage is full. Real: conversationActionsStore,
// activeConversationStore, conversationsMetadataStore and the storage utilities. Fake: the agent and the plugin channel.
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const streamed = []
vi.mock('@/stores/agentsStore', async () => {
  const { atom } = await import('nanostores')
  const $activeAgent = atom('old-agent')
  const stream = async () => {
    streamed.push(1)
    return { fullStream: (async function* () { yield { type: 'text-delta', text: 'hello' } })() }
  }
  return {
    getAgentById: (id) => ({ id, instance: { stream } }),
    $activeAgent,
    setActiveAgent: vi.fn((id) => $activeAgent.set(id)),
    $combinedAgents: atom([{ id: 'old-agent' }, { id: 'designer' }]),
  }
})
vi.mock('@/utils/pluginUtils', () => ({ sendMessageToPlugin: async () => ({ success: true }) }))
vi.mock('@/utils/messagesForAgentUtils', () => ({ convertMessagesForAgent: (m) => m }))

const { createNewConversation, goToNewConversation, deleteConversation } = await import('@/stores/conversationActionsStore')
const { $activeAgent } = await import('@/stores/agentsStore')
const A = await import('@/stores/activeConversationStore')
const M = await import('@/stores/conversationsMetadataStore')
const { $storageNotice, dismissStorageNotice } = await import('@/stores/storageNoticeStore')

const KEY = (id) => `messages_v2_${id}`
const full = () => new DOMException('full', 'QuotaExceededError')
const newKeys = () => Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).filter((k) => k.startsWith('messages_v2_conv_'))
const listIds = () => M.$conversationsMetadata.get().map((c) => c.id)
const gone = (id) => localStorage.getItem(KEY(id)) === null
let restore = []

// persistentAtom assigns a property of localStorage and does not call setItem: a full storage is played on the property.
// Writing the value already there never fails, as in a browser.
const refuseKey = (name, refuse) => {
  let value = localStorage[name]
  Object.defineProperty(localStorage, name, {
    configurable: true,
    enumerable: true,
    get: () => value,
    set: (v) => {
      if (v !== value && refuse(v)) throw full()
      value = v
    },
  })
  restore.push(() => Object.defineProperty(localStorage, name, { configurable: true, enumerable: true, writable: true, value }))
}
/** The messages key of a new chat takes no write while `refuse()` says so. */
const refuseNewMessages = (refuse) => {
  const real = localStorage.setItem.bind(localStorage)
  const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key, value) => {
    if (key.startsWith('messages_v2_conv_') && refuse()) throw full()
    real(key, value)
  })
  restore.push(() => spy.mockRestore())
}

beforeEach(() => {
  streamed.length = 0
  dismissStorageNotice()
  // the previously open chat is the oldest
  M.$conversationsMetadata.set(['newer', 'older', 'open'].map((id, i) => ({
    id, agentId: 'old-agent', title: id, summary: null, createdAt: new Date(10 - i), messageCount: 0,
  })))
  for (const id of ['open', 'older', 'newer']) {
    localStorage.setItem(KEY(id), JSON.stringify([{ id: `m-${id}`, role: 'user', content: id, timestamp: new Date(0).toISOString() }]))
  }
  A.__resetKeptConversations()
  A.loadActiveConversation('open') // the chat the user is in, and the oldest
  $activeAgent.set('old-agent')
})
afterEach(() => {
  for (const undo of restore.reverse()) undo()
  restore = []
  A.clearActiveConversation()
  M.$conversationsMetadata.set([])
  localStorage.clear()
})

const expectNothingChanged = () => {
  expect(listIds()).toEqual(['newer', 'older', 'open'])
  for (const id of ['open', 'older', 'newer']) expect(gone(id)).toBe(false)
  expect(newKeys()).toEqual([])
  expect(A.$activeConversationId.get()).toBe('open')
  expect(A.getActiveMessages().map((m) => m.id)).toEqual(['m-open'])
  expect($activeAgent.get()).toBe('old-agent')
  expect($storageNotice.get()).toEqual({ removed: [], notSaved: false, notStarted: true })
  expect(streamed).toEqual([])
}

describe('SRS-33 AC-9 starting a chat in a full storage', () => {
  const parts = {
    'the list entry': () => refuseKey('conversationsMetadata', (v) => v.includes('"conv_')),
    'the messages key': () => refuseNewMessages(() => true),
    'the active conversation pointer': () => refuseKey('activeConversationId', (v) => v.startsWith('conv_')),
  }
  for (const [name, refuse] of Object.entries(parts)) {
    it(`SRS-33 AC-9: when ${name} never fits, no chat is removed and nothing of the new one stays`, async () => {
      refuse()
      expect(await createNewConversation('designer')).toBeNull()
      expectNothingChanged()
    })
  }

  it('SRS-33 AC-9: an error that is not a full storage is thrown, with nothing of the new chat left', async () => {
    const real = localStorage.setItem.bind(localStorage)
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key, value) => {
      if (key.startsWith('messages_v2_conv_')) throw new TypeError('broken')
      real(key, value)
    })
    restore.push(() => spy.mockRestore())
    await expect(createNewConversation('designer')).rejects.toThrow('broken')
    expect(listIds()).toEqual(['newer', 'older', 'open'])
    expect(A.$activeConversationId.get()).toBe('open')
    expect($activeAgent.get()).toBe('old-agent')
  })

  it('SRS-33 AC-3, AC-9: the list is full until the oldest other chat goes; the open one, older still, stays', async () => {
    refuseKey('conversationsMetadata', (v) => v.includes('"conv_') && !gone('older'))
    const id = await createNewConversation('designer')
    expect(id).toMatch(/^conv_/)
    expect(listIds()).toEqual([id, 'newer', 'open'])
    expect(gone('open')).toBe(false)
    expect(newKeys()).toEqual([KEY(id)])
    expect(A.$activeConversationId.get()).toBe(id)
    expect($activeAgent.get()).toBe('designer')
    expect($storageNotice.get()).toEqual({ removed: ['older'], notSaved: false, notStarted: false })
    expect(streamed).toEqual([]) // SRS-34 FR-2: the greeting is written, no model call
  })

  it('SRS-33 AC-9: an error after the open chat pointer was written puts the pointer back', async () => {
    const spy = vi.spyOn(A.$activeConversationMessages, 'set').mockImplementationOnce(() => {
      expect(A.$activeConversationId.get()).toMatch(/^conv_/) // the pointer is already written
      throw new TypeError('broken')
    })
    restore.push(() => spy.mockRestore())
    await expect(createNewConversation('designer')).rejects.toThrow('broken')
    expect(A.$activeConversationId.get()).toBe('open')
    expect(localStorage.activeConversationId).toBe('open')
    expect(A.getActiveMessages().map((m) => m.id)).toEqual(['m-open'])
    expect(listIds()).toEqual(['newer', 'older', 'open'])
    expect(newKeys()).toEqual([])
    expect($activeAgent.get()).toBe('old-agent')
  })

  it('SRS-33 AC-9: the pointer is full until a chat goes; one new chat is left, not one per try', async () => {
    refuseKey('activeConversationId', (v) => v.startsWith('conv_') && !gone('newer'))
    const id = await createNewConversation('designer')
    expect(listIds()).toEqual([id, 'open'])
    expect(newKeys()).toEqual([KEY(id)])
    expect($storageNotice.get().removed).toEqual(['older', 'newer'])
  })
})

describe('SRS-33 AC-9 list writes in a full storage', () => {
  it('SRS-33 AC-9: a count, a title or a sticky skill that does not fit is skipped, not thrown', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const stored = localStorage.conversationsMetadata
    refuseKey('conversationsMetadata', () => true)
    expect(() => M.incrementMessageCount('open')).not.toThrow()
    expect(() => M.updateTitleAndSummary('open', 'A title', 'A summary')).not.toThrow()
    expect(() => M.mergeStickySkills('open', [{ agentId: 'a', skillId: 's', by: 'user', seq: 1 }])).not.toThrow()
    expect(warn).toHaveBeenCalledTimes(3)
    expect(localStorage.conversationsMetadata).toBe(stored)
    expect(M.getMetadataById('open')).toMatchObject({ title: 'open', messageCount: 0 })
    expect(M.getStickySkills('open')).toEqual([])
    expect(listIds()).toEqual(['newer', 'older', 'open'])
    warn.mockRestore()
  })
})

/** The messages of a new chat are stored empty, and then take no other write while `refuse()` says so. */
const refuseNewContent = (refuse) => {
  const real = localStorage.setItem.bind(localStorage)
  const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key, value) => {
    if (key.startsWith('messages_v2_conv_') && value !== '[]' && refuse()) throw full()
    real(key, value)
  })
  restore.push(() => spy.mockRestore())
}

describe('SRS-33 AC-3 the chat just left, by the route of the interface', () => {
  it('SRS-33 AC-3: a new chat that does not fit takes the next oldest, not the one just left', async () => {
    goToNewConversation() // the start page: no chat is open
    expect(A.$activeConversationId.get()).toBeUndefined()
    refuseKey('conversationsMetadata', (v) => v.includes('"conv_') && !gone('older'))
    const id = await createNewConversation('designer')
    expect(listIds()).toEqual([id, 'newer', 'open'])
    expect(gone('open')).toBe(false)
    expect($storageNotice.get().removed).toEqual(['older'])
  })

  it('SRS-33 AC-3: the new chat fits and its greeting does not: the one just left stays', async () => {
    goToNewConversation()
    refuseNewContent(() => !gone('older'))
    const id = await createNewConversation('designer')
    expect(listIds()).toEqual([id, 'newer', 'open'])
    expect(gone('open')).toBe(false)
    expect($storageNotice.get()).toEqual({ removed: ['older'], notSaved: false, notStarted: false })
  })

  it('SRS-33 AC-3: with only the chat just left, a message that cannot fit removes nothing', async () => {
    M.$conversationsMetadata.set(M.$conversationsMetadata.get().filter((c) => c.id === 'open'))
    const before = localStorage.getItem(KEY('open'))
    goToNewConversation()
    refuseNewContent(() => true)
    const id = await createNewConversation('designer')
    expect(listIds()).toEqual([id, 'open'])
    expect(localStorage.getItem(KEY('open'))).toBe(before)
    expect($storageNotice.get()).toEqual({ removed: [], notSaved: true, notStarted: false })
  })

  it('SRS-33 AC-3: a chat the user deleted is not kept, and the one before it still is', () => {
    deleteConversation('open')
    expect(A.getKeptConversationIds()).toEqual([])
    A.loadActiveConversation('older')
    A.loadActiveConversation('newer')
    deleteConversation('newer')
    A.loadActiveConversation('other')
    expect(A.getKeptConversationIds()).toEqual(['other', 'older'])
  })

  it('SRS-33 AC-3: a new chat that does not start leaves the kept chats as they were', async () => {
    A.loadActiveConversation('newer')
    goToNewConversation()
    refuseKey('activeConversationId', (v) => v.startsWith('conv_'))
    expect(await createNewConversation('designer')).toBeNull()
    expect(A.getKeptConversationIds()).toEqual(['newer', 'open'])
  })

  it('SRS-33 AC-3: an error while the new chat is opened leaves the kept chats as they were', async () => {
    A.loadActiveConversation('newer')
    const spy = vi.spyOn(A.$activeConversationMessages, 'set').mockImplementationOnce(() => { throw new TypeError('broken') })
    restore.push(() => spy.mockRestore())
    await expect(createNewConversation('designer')).rejects.toThrow('broken')
    expect(A.getKeptConversationIds()).toEqual(['newer', 'open'])
  })

  it('SRS-33 AC-3, SRS-24 FR-10.13: the last write of a review keeps the chat just left too', () => {
    goToNewConversation()
    const real = localStorage.setItem.bind(localStorage)
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key, value) => {
      if (key === KEY('newer') && !gone('older')) throw full()
      real(key, value)
    })
    restore.push(() => spy.mockRestore())
    A.patchMessageReviews('newer', 'm-newer', () => [{ id: 'r' }], { final: true })
    expect(listIds()).toEqual(['newer', 'open'])
    expect(gone('open')).toBe(false)
    expect(localStorage.getItem(KEY('newer'))).toContain('"aiReviews"')
  })
})
