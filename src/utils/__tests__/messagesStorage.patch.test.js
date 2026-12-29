// SRS-24 FR-10.13, "As built: Stored": which write of a stored message may remove old chats to make room.
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

const { patchMessageInStorage, loadMessagesFromStorage } = await import('@/utils/messagesStorageUtils')
const { $conversationsMetadata } = await import('@/stores/conversationsMetadataStore')

const KEY = (id) => `messages_v2_${id}`
const chat = (id, content = id) => localStorage.setItem(KEY(id), JSON.stringify([{ id: `m-${id}`, content, timestamp: new Date(0).toISOString() }]))
const patch = (msg) => ({ ...msg, content: 'patched' })
const content = (id) => loadMessagesFromStorage(id)[0]?.content
let spy

/** Chat `mine` takes no write while `full()` says so. */
const fill = (full) => {
  const real = localStorage.setItem.bind(localStorage)
  spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key, value) => {
    if (key === KEY('mine') && full()) throw new DOMException('full', 'QuotaExceededError')
    real(key, value)
  })
  return spy
}
const writes = () => spy.mock.calls.filter(([key]) => key === KEY('mine')).length

beforeEach(() => {
  localStorage.clear()
  for (const id of ['mine', 'open', 'older', 'newer']) chat(id)
  // the written and the open chat are the oldest
  $conversationsMetadata.set(['open', 'mine', 'older', 'newer'].map((id, i) => ({ id, createdAt: new Date(i) })))
})
afterEach(() => { spy?.mockRestore(); spy = undefined; $conversationsMetadata.set([]) })

describe('SRS-24 FR-10.13 a stored message and a full storage', () => {
  it('SRS-24 FR-10.13: a write that is not the last one removes no chat when storage is full', () => {
    fill(() => true)
    expect(patchMessageInStorage('mine', 'm-mine', patch)).toBe(false)
    expect($conversationsMetadata.get().map((c) => c.id)).toEqual(['open', 'mine', 'older', 'newer'])
    expect(localStorage.getItem(KEY('older'))).not.toBeNull()
    expect(writes()).toBe(1) // no second try
    expect(content('mine')).toBe('mine')
  })

  it('SRS-24 FR-10.13: the last write removes the oldest chats, never this one or the open one, and tries once more', () => {
    fill(() => localStorage.getItem(KEY('older')) !== null)
    expect(patchMessageInStorage('mine', 'm-mine', patch, { keep: ['open'], cleanup: true })).toBe(true)
    expect(content('mine')).toBe('patched')
    expect($conversationsMetadata.get().map((c) => c.id)).toEqual(['open', 'mine', 'newer'])
    expect(writes()).toBe(2)
  })

  it('SRS-33 AC-6, SRS-24 FR-10.13: the last write stops at the first chat that makes it fit', () => {
    fill(() => localStorage.getItem(KEY('older')) !== null)
    expect(patchMessageInStorage('mine', 'm-mine', patch, { keep: ['open'], cleanup: true })).toBe(true)
    expect(localStorage.getItem(KEY('older'))).toBeNull()
    expect(localStorage.getItem(KEY('newer'))).not.toBeNull()
  })

  it('SRS-24 FR-10.13: a message that is gone is never written, with or without clean-up', () => {
    fill(() => true)
    expect(patchMessageInStorage('mine', 'gone', patch)).toBe(false)
    expect(patchMessageInStorage('mine', 'gone', patch, { cleanup: true })).toBe(false)
    expect(writes()).toBe(0)
    expect($conversationsMetadata.get()).toHaveLength(4)
  })
})
