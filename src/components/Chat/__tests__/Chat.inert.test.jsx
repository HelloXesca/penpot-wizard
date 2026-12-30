// SRS-29 FR-3.1: while a header panel is open, the page behind it is inert.
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

vi.mock('@/stores/conversationActionsStore', () => ({ handleContinueStreaming: vi.fn(), handleCancelStreaming: vi.fn() }))
vi.mock('../ChatMessages/ChatMessages', () => ({ default: () => <div data-testid="messages" /> }))
vi.mock('../Footer/Footer', () => ({ default: () => <textarea data-testid="box" /> }))
vi.mock('../CodeModeNotice/CodeModeNotice', () => ({ default: () => null }))
vi.mock('../ToolApproval/ToolApproval', () => ({ default: () => null }))
vi.mock('../StartPage/StartPage', () => ({ default: () => <div data-testid="start-page" /> }))
vi.mock('@/components/SettingsPanel/SettingsPanel', () => ({ default: () => null }))
vi.mock('@/components/ConversationHistoryPanel/ConversationHistoryPanel', () => ({ default: () => null }))
vi.mock('@/components/FileTreePanel/FileTreePanel', () => ({ default: () => null }))
vi.mock('@/components/StreamingCancelDialog/StreamingCancelDialog', () => ({ default: () => <div data-testid="cancel-dialog" /> }))

const { openSettingsPanel, closeSettingsPanel } = await import('@/stores/settingsPanelStore')
const { openConversationHistoryPanel, closeConversationHistoryPanel } = await import('@/stores/conversationHistoryPanelStore')
const { openFileTreePanel, closeFileTreePanel } = await import('@/stores/fileTreePanelStore')
const { $showCancelDialog, $streamingMessage } = await import('@/stores/streamingMessageStore')
const { $isConnected, $primaryProvider } = await import('@/stores/settingsStore')
const { default: Chat } = await import('../Chat')

let container
let root
const q = (id) => container.querySelector(`[data-testid="${id}"]`)
const closeAll = () => {
  closeSettingsPanel()
  closeConversationHistoryPanel()
  closeFileTreePanel()
}

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  act(() => root.render(<Chat />))
  act(closeAll) // Chat opens Settings by itself with no connection
})
afterEach(() => {
  act(closeAll)
  act(() => { $showCancelDialog.set(false); $streamingMessage.set(null) })
  act(() => root.unmount())
  container.remove()
})
// nanostores unmounts a persistent store 1 s after its last read; let that happen before jsdom is torn down
afterAll(() => new Promise((r) => setTimeout(r, 1100)))

describe('SRS-29 FR-3.1 the page behind a header panel', () => {
  it('SRS-29 FR-3.1: the page behind Settings, History or Diagnosis is inert, and not when all are closed', () => {
    const inert = () => !!q('box').closest('[inert]')
    expect($isConnected.get()).toBe(false)
    expect($primaryProvider.get()).toBeFalsy()
    expect(inert()).toBe(false)
    for (const open of [openSettingsPanel, openConversationHistoryPanel, openFileTreePanel]) {
      act(() => open())
      expect(inert()).toBe(true)
      expect(q('start-page').closest('[inert]')).not.toBeNull()
      act(closeAll)
      expect(inert()).toBe(false)
    }
  })

  it('SRS-29 FR-3.1: the streaming dialog is outside the inert part', () => {
    act(() => { openConversationHistoryPanel(); $streamingMessage.set({ id: 'm' }); $showCancelDialog.set(true) })
    expect(q('box').closest('[inert]')).not.toBeNull()
    expect(q('cancel-dialog')).not.toBeNull()
    expect(q('cancel-dialog').closest('[inert]')).toBeNull()
  })
})
