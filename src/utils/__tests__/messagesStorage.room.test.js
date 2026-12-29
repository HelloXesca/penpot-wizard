// SRS-33: which chats a write may remove. The AC-1 case fails on the code before SRS-33.
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

const { saveMessagesToStorage, loadMessagesFromStorage } = await import('@/utils/messagesStorageUtils')
const { $conversationsMetadata } = await import('@/stores/conversationsMetadataStore')
const { $storageNotice, dismissStorageNotice, STORAGE_NOTICE } = await import('@/stores/storageNoticeStore')

const message = (i) => ({ id: `m${i}`, role: i % 2 ? 'assistant' : 'user', content: `message ${i}`, timestamp: new Date(1000 + i) })

describe('SRS-33 AC-1 a write that fits removes nothing', () => {
  let setItem
  beforeEach(() => {
    localStorage.clear()
    // the machine of the report: the origin quota is 10.7 GB, known only after the first save
    vi.stubGlobal('navigator', { storage: { estimate: () => Promise.resolve({ quota: 10.7e9, usage: 0 }) } })
    $conversationsMetadata.set([
      { id: 'old', agentId: 'a', title: 'Landing page', summary: null, createdAt: new Date(1), messageCount: 22 },
      { id: 'recent', agentId: 'a', title: null, summary: null, createdAt: new Date(2), messageCount: 1 },
    ])
    // written straight to storage, as after a reload: the save under test is the first one of the session
    const raw = (list) => JSON.stringify(list.map((m) => ({ ...m, timestamp: m.timestamp.toISOString() })))
    localStorage.setItem('messages_v2_old', raw(Array.from({ length: 22 }, (_, i) => message(i))))
    localStorage.setItem('messages_v2_recent', raw([message(0)]))
    localStorage.setItem('usage_v1_old', JSON.stringify({ entries: [{ cost: 1 }] }))
    // other data of the plugin: 2.2 million characters, which the old rule counts as 4.4 MB of a guessed 5 MB
    localStorage.setItem('filler', 'x'.repeat(2_200_000))
    setItem = vi.spyOn(localStorage, 'setItem') // the storage takes every write
  })
  afterEach(() => { setItem.mockRestore(); vi.unstubAllGlobals(); $conversationsMetadata.set([]) })

  it('SRS-33 AC-1: starting a new chat keeps the 22 messages, the list entry and the usage ledger of the oldest chat', () => {
    $conversationsMetadata.set([{ id: 'fresh', agentId: 'a', title: null, summary: null, createdAt: new Date(3), messageCount: 0 }, ...$conversationsMetadata.get()])
    saveMessagesToStorage('fresh', []) // what createNewConversation does
    expect(setItem.mock.results.every((r) => r.type === 'return')).toBe(true) // no write was refused
    expect(loadMessagesFromStorage('old')).toHaveLength(22)
    expect($conversationsMetadata.get().map((c) => c.id)).toEqual(['fresh', 'old', 'recent'])
    expect(localStorage.getItem('usage_v1_old')).not.toBeNull()
  })
})

const KEY = (id) => `messages_v2_${id}`
const USAGE = (id) => `usage_v1_${id}`

describe('SRS-33 a write that does not fit', () => {
  const ids = ['older1', 'older2', 'older3', 'open', 'mine']
  let spy
  const list = () => $conversationsMetadata.get().map((c) => c.id)
  const snapshot = () => ids.flatMap((id) => [localStorage.getItem(KEY(id)), localStorage.getItem(USAGE(id))])
  const gone = (id) => localStorage.getItem(KEY(id)) === null
  /** The key of `mine` takes no write while `full()` says so. `refuse` may throw for any other write. */
  const fill = (full, refuse) => {
    const real = localStorage.setItem.bind(localStorage)
    spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key, value) => {
      if (key === KEY('mine') && full()) throw new DOMException('full', 'QuotaExceededError')
      refuse?.(key)
      real(key, value)
    })
    return spy
  }
  const writes = () => spy.mock.calls.filter(([key]) => key === KEY('mine')).length
  const save = (options) => saveMessagesToStorage('mine', [message(1)], options)

  beforeEach(() => {
    localStorage.clear()
    dismissStorageNotice()
    for (const id of ids) {
      localStorage.setItem(KEY(id), `[{"id":"${id}","timestamp":"1970-01-01T00:00:00.000Z"}]`)
      localStorage.setItem(USAGE(id), `{"entries":["${id}"]}`)
    }
    // newest first in the list, as the store keeps it
    $conversationsMetadata.set(ids.map((id, i) => ({ id, title: id === 'older1' ? 'Landing page' : null, summary: null, createdAt: new Date(i) })).reverse())
  })
  afterEach(() => { spy?.mockRestore(); spy = undefined; $conversationsMetadata.set([]) })

  it('SRS-33 AC-2, AC-5: removes the oldest chats one at a time until the write fits, with their usage', () => {
    fill(() => !gone('older1') || !gone('older2'))
    expect(save({ keep: ['open'] })).toBe(true)
    expect(list()).toEqual(['mine', 'open', 'older3'])
    expect(writes()).toBe(3)
    for (const id of ['older1', 'older2']) {
      expect(localStorage.getItem(KEY(id))).toBeNull()
      expect(localStorage.getItem(USAGE(id))).toBeNull()
    }
    expect(localStorage.getItem(KEY('older3'))).not.toBeNull()
    expect(localStorage.getItem(USAGE('older3'))).not.toBeNull()
  })

  it('SRS-33 AC-3: the written chat and the open chat stay, although they are the oldest', () => {
    $conversationsMetadata.set(['open', 'mine', 'older1', 'older2'].map((id, i) => ({ id, createdAt: new Date(i) })))
    fill(() => !gone('older1'))
    expect(save({ keep: ['open'] })).toBe(true)
    expect(list()).toEqual(['open', 'mine', 'older2'])
  })

  it('SRS-33 AC-4, AC-5: a write that never fits removes nothing and says the messages were not saved', () => {
    const before = snapshot()
    const listBefore = list()
    fill(() => true)
    expect(save({ keep: ['open'] })).toBe(false)
    expect(writes()).toBe(4) // the write, and one per chat taken out
    snapshot().forEach((value, i) => expect(value).toBe(before[i]))
    expect(list()).toEqual(listBefore)
    expect($storageNotice.get()).toEqual({ removed: [], notSaved: true, notStarted: false })
  })

  it('SRS-33 AC-4: an error other than a full storage, on a retry, puts everything back', () => {
    const before = snapshot()
    const listBefore = list()
    let calls = 0
    fill(() => {
      calls += 1
      if (calls === 3) throw new TypeError('broken')
      return true
    })
    expect(save({ keep: ['open'] })).toBe(false)
    expect(writes()).toBe(3)
    expect(snapshot()).toEqual(before)
    expect(list()).toEqual(listBefore)
    expect($storageNotice.get()).toEqual({ removed: [], notSaved: false, notStarted: false })
  })

  it('SRS-33 FR-2.4: a chat with nothing stored is not taken out and keeps its list entry', () => {
    localStorage.removeItem(KEY('older1'))
    localStorage.removeItem(USAGE('older1'))
    fill(() => !gone('older2'))
    expect(save({ keep: ['open'] })).toBe(true)
    expect(list()).toEqual(['mine', 'open', 'older3', 'older1'])
    expect(writes()).toBe(2)
  })

  it('SRS-33 AC-10: a chat that cannot be put back is removed whole and named in the notice', () => {
    fill(() => true, (key) => { if (key === KEY('older2')) throw new DOMException('full', 'QuotaExceededError') })
    expect(save({ keep: ['open'] })).toBe(false)
    expect(list()).toEqual(['mine', 'open', 'older3', 'older1'])
    expect(localStorage.getItem(KEY('older2'))).toBeNull()
    expect(localStorage.getItem(USAGE('older2'))).toBeNull()
    expect(localStorage.getItem(KEY('older1'))).not.toBeNull()
    expect(localStorage.getItem(KEY('older3'))).not.toBeNull()
    expect($storageNotice.get().removed).toEqual(['New conversation'])
  })

  it('SRS-33 AC-10: with room left for only one, the newest chat is the one put back', () => {
    let back = 0
    fill(() => true, (key) => {
      if (key.startsWith('messages_v2_older') && ++back > 1) throw new DOMException('full', 'QuotaExceededError')
    })
    expect(save({ keep: ['open'] })).toBe(false)
    expect(list()).toEqual(['mine', 'open', 'older3'])
    expect(localStorage.getItem(KEY('older3'))).not.toBeNull()
    expect($storageNotice.get().removed).toEqual(['Landing page', 'New conversation'])
  })

  it('SRS-33 AC-10: a chat whose usage cannot be put back stays', () => {
    fill(() => true, (key) => { if (key === USAGE('older2')) throw new DOMException('full', 'QuotaExceededError') })
    expect(save({ keep: ['open'] })).toBe(false)
    expect(list()).toEqual(['mine', 'open', 'older3', 'older2', 'older1'])
    expect(localStorage.getItem(KEY('older2'))).not.toBeNull()
    expect($storageNotice.get().removed).toEqual([])
  })

  it('SRS-33 AC-8: the notice names the removed chats by title, or "New conversation"', () => {
    fill(() => !gone('older2'))
    save({ keep: ['open'] })
    expect($storageNotice.get().removed).toEqual(['Landing page', 'New conversation'])
    expect(STORAGE_NOTICE.removed($storageNotice.get().removed)).toContain('"Landing page" and "New conversation"')
  })
})
