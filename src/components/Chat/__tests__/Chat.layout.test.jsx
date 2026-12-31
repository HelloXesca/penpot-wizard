// Small panels (320x480): the notices scroll on their own and the message box stays outside of them.
// jsdom has no layout, so this checks the structure and the rule; the sizes are checked by hand.
import { describe, it, expect, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import '@/stores/__tests__/beautyMemoryStorage'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

vi.mock('@/utils/pluginUtils', () => ({ sendMessageToPlugin: vi.fn(async () => ({ success: true, payload: {} })) }))
vi.mock('@/stores/conversationActionsStore', () => ({ handleContinueStreaming: vi.fn(), handleCancelStreaming: vi.fn() }))
vi.mock('../ChatMessages/ChatMessages', () => ({ default: () => null }))
vi.mock('../Footer/Footer', () => ({ default: () => <textarea /> }))
vi.mock('../StartPage/StartPage', () => ({ default: () => null }))
vi.mock('../CodeModeNotice/CodeModeNotice', () => ({ default: () => <p>code notice</p> }))
vi.mock('../StorageNotice/StorageNotice', () => ({ default: () => <p>storage notice</p> }))
vi.mock('../ToolApproval/ToolApproval', () => ({ default: () => <p>card</p> }))
vi.mock('../ProjectSearch/ProjectSearchBar', () => ({ default: () => <p>privacy</p> }))
vi.mock('@/components/SettingsPanel/SettingsPanel', () => ({ default: () => null }))
vi.mock('@/components/ConversationHistoryPanel/ConversationHistoryPanel', () => ({ default: () => null }))
vi.mock('@/components/FileTreePanel/FileTreePanel', () => ({ default: () => null }))

const { default: Chat } = await import('../Chat')

describe('the chat in a small panel', () => {
  it('keeps every notice in one scrolling area, and the message box outside it', async () => {
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    await act(async () => root.render(<Chat />))
    const notices = container.querySelector('[data-testid="chat-notices"]')
    for (const text of ['code notice', 'storage notice', 'card', 'privacy']) expect(notices.textContent).toContain(text)
    expect(notices.contains(container.querySelector('textarea'))).toBe(false)
    const css = readFileSync(resolve('src/components/Chat/Chat.module.css'), 'utf8')
    const rule = css.slice(css.indexOf('.notices {'))
    expect(rule).toMatch(/flex: 0 1 auto;\s+min-height: 0;\s+overflow-y: auto;/)
    act(() => root.unmount())
    container.remove()
  })
})
