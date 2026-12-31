import '@/stores/__tests__/beautyMemoryStorage'
import { beforeEach, describe, expect, it } from 'vitest'
import { $conversationsMetadata } from '@/stores/conversationsMetadataStore.js'
import '@/assets/tools' // first: enters the tools/stores import cycle from the tools side
import { conversationTools } from '../conversationTools.js'

const conv = (id) => ({ id, agentId: 'drawer', title: 'Secret', createdAt: new Date(0), messageCount: 1 })

describe('a test tidies up its own conversations', () => {
  beforeEach(() => {
    for (const id of ['a', 'b', 'c']) localStorage.removeItem(`messages_v2_${id}`)
    for (const id of ['a', 'b']) localStorage.setItem(`messages_v2_${id}`, '[]')
    $conversationsMetadata.set([conv('a'), conv('b')])
  })

  it('lists ids and sizes, without titles', () => {
    const r = conversationTools({ step: 'list' })
    expect(r.conversations.map((c) => c.id)).toEqual(['a', 'b'])
    expect(r.used).toBeGreaterThan(0)
    expect(JSON.stringify(r)).not.toContain('Secret')
  })

  it('deletes one conversation and leaves the others', () => {
    expect(conversationTools({ step: 'delete', id: 'a' }).conversations.map((c) => c.id)).toEqual(['b'])
    expect(localStorage.getItem('messages_v2_a')).toBeNull()
    expect(localStorage.getItem('messages_v2_b')).toBe('[]')
  })

  it('deletes nothing without an exact id', () => {
    for (const id of [undefined, '', 'c', '*', ['a']]) expect(conversationTools({ step: 'delete', id }).error, String(id)).toBeTruthy()
    expect($conversationsMetadata.get()).toHaveLength(2)
  })
})
