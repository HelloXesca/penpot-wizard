// SRS-29 FR-3.2, FR-3.3: the rows of the Conversation history panel.
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

vi.mock('@/stores/conversationActionsStore', () => ({ trySetActiveConversation: vi.fn(() => false), deleteConversation: vi.fn() }))
vi.mock('@/stores/agentsStore', () => ({ getAgentById: () => ({ name: 'Designer' }) }))
vi.mock('@/stores/streamingMessageStore', () => ({ isStreaming: vi.fn(() => false), setPendingAction: vi.fn() }))
vi.mock('@/stores/activeConversationStore', async () => {
  const { atom } = await import('nanostores')
  return { $activeConversationId: atom('c2') }
})

const actions = await import('@/stores/conversationActionsStore')
const streaming = await import('@/stores/streamingMessageStore')
const { $conversationsMetadata } = await import('@/stores/conversationsMetadataStore')
const { default: Panel } = await import('../ConversationHistoryPanel')
const { closeConversationHistoryPanel } = await import('@/stores/conversationHistoryPanelStore')

let container
let root
const body = () => document.body
const rows = () => [...body().querySelectorAll('button')].filter((b) => !b.getAttribute('aria-label') && b.textContent.includes('page'))
const trash = () => body().querySelectorAll('button[aria-label="Delete conversation"]')
const byText = (text) => [...body().querySelectorAll('button')].find((b) => b.textContent.trim() === text)
const click = (el) => act(() => { el.click() })

beforeEach(() => {
  vi.clearAllMocks()
  streaming.isStreaming.mockReturnValue(false)
  $conversationsMetadata.set([
    { id: 'c1', agentId: 'designer', title: 'Landing page', summary: '', createdAt: new Date(2026, 0, 2), messageCount: 3 },
    { id: 'c2', agentId: 'designer', title: 'Pricing page', summary: '', createdAt: new Date(2026, 0, 1), messageCount: 1 },
  ])
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  act(() => root.render(<Panel isOpen onClose={() => {}} />))
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
})
afterAll(() => new Promise((r) => setTimeout(r, 1100)))

describe('SRS-29 FR-3 the Conversation history panel', () => {
  it('SRS-29 FR-3.3: after opening a conversation the focus is in the message box', async () => {
    const box = document.createElement('textarea')
    box.setAttribute('data-message-box', '')
    document.body.appendChild(box)
    actions.trySetActiveConversation.mockReturnValueOnce(true)
    click(rows()[0])
    const dialog = body().querySelector('[role="dialog"]')
    act(() => {
      for (const type of ['animationend', 'webkitAnimationEnd']) dialog.dispatchEvent(new Event(type, { bubbles: true }))
    })
    // not in the same frame: the page behind the panel is still inert then
    expect(document.activeElement).not.toBe(box)
    await act(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
    expect(document.activeElement).toBe(box)
    box.remove()
    closeConversationHistoryPanel()
  })

  it('SRS-29 FR-3.2: Delete conversation asks first; Cancel keeps it, Delete removes it', () => {
    click(trash()[0])
    expect(body().querySelector('[role="alertdialog"]').textContent).toContain('Delete this conversation? It cannot be undone.')
    click(byText('Cancel'))
    expect(document.activeElement).toBe(trash()[0])
    expect(actions.deleteConversation).not.toHaveBeenCalled()
    click(trash()[0])
    click(byText('Delete'))
    expect(actions.deleteConversation).toHaveBeenCalledWith('c1')
  })

  it('SRS-29 FR-3.2: during streaming the confirmed delete goes to the pending action', () => {
    streaming.isStreaming.mockReturnValue(true)
    click(trash()[0])
    click(byText('Delete'))
    expect(streaming.setPendingAction).toHaveBeenCalledWith({ type: 'delete_conversation', data: { conversationId: 'c1' } })
    expect(actions.deleteConversation).not.toHaveBeenCalled()
  })

  it('SRS-29 FR-3.2: after a delete the focus goes to the next row, and to the list after the last one', async () => {
    actions.deleteConversation.mockImplementation((id) => $conversationsMetadata.set($conversationsMetadata.get().filter((c) => c.id !== id)))
    const frame = () => act(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
    const remove = async () => {
      act(() => trash()[0].focus())
      click(trash()[0])
      click(byText('Delete'))
      await frame()
    }
    await remove()
    expect(rows()).toHaveLength(1)
    expect(document.activeElement).toBe(rows()[0])
    await remove()
    expect(rows()).toHaveLength(0)
    expect(document.activeElement).toBe(body().querySelector('[data-list]'))
    actions.deleteConversation.mockReset()
  })

  it('SRS-29 FR-3.3: a recent conversation is a button and opens with a click', () => {
    expect(rows()).toHaveLength(2)
    expect(rows()[0].getAttribute('type')).toBe('button')
    expect(rows()[0].getAttribute('aria-current')).toBeNull()
    expect(rows()[1].getAttribute('aria-current')).toBe('true')
    click(rows()[0])
    expect(actions.trySetActiveConversation).toHaveBeenCalledWith('c1')
  })
})
