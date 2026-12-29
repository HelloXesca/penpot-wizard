// SRS-24 FR-12.4: Chat shows the note with an open chat only. The start page has no message box and no Page check row.
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, afterEach, afterAll, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

vi.mock('@/stores/conversationActionsStore', () => ({ handleContinueStreaming: vi.fn(), handleCancelStreaming: vi.fn() }))
vi.mock('../ChatMessages/ChatMessages', () => ({ default: () => <div data-testid="messages" /> }))
vi.mock('../Footer/Footer', () => ({ default: () => null }))
vi.mock('../CodeModeNotice/CodeModeNotice', () => ({ default: () => null }))
vi.mock('../ToolApproval/ToolApproval', () => ({ default: () => null }))
vi.mock('../StartPage/StartPage', () => ({ default: () => <div data-testid="start-page" /> }))
vi.mock('@/components/SettingsPanel/SettingsPanel', () => ({ default: () => null }))
vi.mock('@/components/ConversationHistoryPanel/ConversationHistoryPanel', () => ({ default: () => null }))
vi.mock('@/components/FileTreePanel/FileTreePanel', () => ({ default: () => null }))
vi.mock('@/components/StreamingCancelDialog/StreamingCancelDialog', () => ({ default: () => null }))
vi.mock('@/stores/checksNoteStore', async () => {
  const { atom } = await import('nanostores')
  return { $checksNoteShown: atom(true), closeChecksNote: vi.fn() }
})

const A = await import('@/stores/activeConversationStore')
const S = await import('@/stores/storageNoticeStore')
const { default: Chat } = await import('../Chat')

let container
let root
const q = (id) => container.querySelector(`[data-testid="${id}"]`)

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})
// nanostores unmounts a persistent store 1 s after its last read; let that happen before jsdom is torn down
afterAll(() => new Promise((r) => setTimeout(r, 1100)))

describe('SRS-24 FR-12.4 where the note is', () => {
  it('SRS-24 FR-12.4: with an open chat, not on the start page', () => {
    A.$activeConversationId.set(null)
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    act(() => root.render(<Chat />))
    expect(q('start-page')).not.toBeNull()
    expect(q('checks-note')).toBeNull()
    act(() => A.$activeConversationId.set('conv'))
    expect(q('messages')).not.toBeNull()
    expect(q('checks-note')).not.toBeNull()
  })
})

describe('SRS-33 AC-8 where the storage notice is', () => {
  it('SRS-33 AC-8: it shows on the start page too', () => {
    A.$activeConversationId.set(undefined)
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    act(() => root.render(<Chat />))
    act(() => S.noteRemoved(['Landing page']))
    expect(q('start-page')).not.toBeNull()
    expect(q('storage-notice')).not.toBeNull()
    act(() => S.dismissStorageNotice())
  })
})
