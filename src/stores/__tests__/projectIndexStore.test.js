// SRS-23 step 3: the live index of the panel (FR-2.4, FR-5.4; AC-3, AC-12). The plugin is played here.
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest'
import { setProjectSearchOn } from '@/projectSearch/switch'
import { MessageSourceName } from '@/types/types'
import {
  $projectIndex, $projectPrivacy, closePrivacyNotice, markPrivacyShown, privacyShown, projectIndex, projectSearchGate, beginProjectTurn,
} from '../projectIndexStore'
import { lastSearch, turnConversationId, noteSearch } from '@/projectSearch/turn'

const asked = []
let post

const reply = (type) =>
  type === 'GET_AVAILABLE_LIBRARIES'
    ? { success: true, payload: { libraries: [{ id: 'l1', name: 'Acme', connected: true }, { id: 'l2', name: 'Kit', connected: false }] } }
    : { success: true, payload: { file: { id: 'f', name: 'Checkout', revn: 1 }, parts: { components: { items: [] }, colors: { items: [] }, typographies: { items: [] }, tokens: { items: [] } } } }

const fromPlugin = (type, payload = {}, source) => window.dispatchEvent(new MessageEvent('message', { data: { type, payload }, source }))
const file = () => projectIndex.view().state.sources.project
const clean = () => vi.waitFor(() => expect(file().phase).toBe('clean'))

beforeAll(() => {
  $projectPrivacy.set('')
  setProjectSearchOn(true)
  post = vi.spyOn(window, 'postMessage').mockImplementation(({ messageId, type, payload }) => {
    asked.push({ type, payload })
    const data = { source: MessageSourceName.Plugin, messageId, ...reply(type) }
    queueMicrotask(() => window.dispatchEvent(new MessageEvent('message', { data })))
  })
})
afterAll(() => {
  post.mockRestore()
  setProjectSearchOn(false)
})

describe('SRS-23 FR-5.4, FR-2.4: the live index', () => {
  it('SRS-23 AC-12 asks the plugin for nothing before the privacy text was shown', async () => {
    expect(privacyShown()).toBe(false)
    expect(projectSearchGate()).toContain('privacy notice')
    beginProjectTurn({ conversationId: 'c1' })
    fromPlugin('CONTENT_SAVE')
    await projectIndex.load()
    await new Promise((r) => setTimeout(r, 250))
    expect(asked).toEqual([])
    expect(turnConversationId()).toBe('c1')
  })

  it('SRS-23 FR-5.4 builds the index and reads the lists once it is shown', async () => {
    markPrivacyShown()
    expect([privacyShown(), projectSearchGate(), $projectPrivacy.get()]).toEqual([true, null, 'shown-1'])
    await clean()
    expect($projectIndex.get().sources[0]).toMatchObject({ key: 'project', name: 'Checkout' })
    expect(projectIndex.view().state.lists).toEqual({ phase: 'done', connected: [{ id: 'l1', name: 'Acme' }], notConnected: [{ id: 'l2', name: 'Kit' }] })
    expect(asked.every((m) => m.payload.fromPanel === true)).toBe(true)
    closePrivacyNotice()
    markPrivacyShown()
    expect($projectPrivacy.get()).toBe('closed-1')
  })

  it.each([
    ['a save', 'CONTENT_SAVE', {}],
    ['a write', 'PROJECT_WRITE', { lists: false }],
    ['undone changes', 'FILE_CHANGE', { event: 'contentrollback' }],
    ['a restored version', 'FILE_CHANGE', { event: 'restore' }],
  ])('SRS-23 AC-3 %s marks the file dirty', async (_name, type, payload) => {
    await clean()
    fromPlugin(type, payload)
    expect(file()).toMatchObject({ dirty: true, indexed: true })
    await clean()
  })

  it('SRS-23 FR-2.4 a connected library reads the lists again', async () => {
    const before = asked.filter((m) => m.type === 'GET_AVAILABLE_LIBRARIES').length
    fromPlugin('PROJECT_WRITE', { lists: true })
    expect(projectIndex.view().state.lists.phase).toBe('reading')
    await clean()
    expect(asked.filter((m) => m.type === 'GET_AVAILABLE_LIBRARIES').length).toBe(before + 1)
  })

  it('SRS-23 FR-2.4 another file drops the index', async () => {
    await clean()
    fromPlugin('FILE_CHANGE', { event: 'filechange' })
    expect(file()).toMatchObject({ indexed: false, dirty: true })
    await clean()
  })

  it('SRS-23 AC-12 ignores messages that are not from the plugin host', async () => {
    await clean()
    const other = document.createElement('iframe')
    document.body.appendChild(other)
    fromPlugin('CONTENT_SAVE', {}, other.contentWindow)
    expect(file().dirty).toBe(false)
    other.remove()
  })

  it('SRS-23 FR-2.12 a new turn forgets the last search', () => {
    noteSearch({ status: 'partial' })
    beginProjectTurn({ conversationId: 'c2' })
    expect(lastSearch()).toBeNull()
  })
})
