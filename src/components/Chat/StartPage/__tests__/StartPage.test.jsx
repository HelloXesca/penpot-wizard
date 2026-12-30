// SRS-29 FR-3.2, FR-3.3: recent conversations on the start page.
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

vi.mock('@/stores/conversationActionsStore', () => ({
  tryCreateNewConversation: vi.fn(), trySetActiveConversation: vi.fn(), deleteConversation: vi.fn(),
}))
vi.mock('@/stores/agentsStore', async () => {
  const { atom } = await import('nanostores')
  return { $activeAgent: atom('designer'), $combinedAgents: atom([{ id: 'designer', name: 'Designer', description: 'd' }]) }
})
vi.mock('@/stores/streamingMessageStore', () => ({ isStreaming: vi.fn(() => false), setPendingAction: vi.fn() }))

const actions = await import('@/stores/conversationActionsStore')
const streaming = await import('@/stores/streamingMessageStore')
const { $conversationsMetadata } = await import('@/stores/conversationsMetadataStore')
const { default: StartPage } = await import('../StartPage')

let container
let root
const byLabel = (label) => container.querySelector(`button[aria-label="${label}"]`)
const byText = (text) => [...container.querySelectorAll('button')].find((b) => b.textContent.trim() === text)
const click = (el) => act(() => { el.click() })
const ask = () => container.querySelector('[role="alertdialog"]')

beforeEach(() => {
  vi.clearAllMocks()
  streaming.isStreaming.mockReturnValue(false)
  $conversationsMetadata.set([{ id: 'c1', agentId: 'designer', title: 'Landing page', summary: '', createdAt: new Date(2026, 0, 2), messageCount: 3 }])
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  act(() => root.render(<StartPage />))
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
})
afterAll(() => new Promise((r) => setTimeout(r, 1100)))

describe('SRS-29 FR-3 recent conversations on the start page', () => {
  it('SRS-29 FR-3.2: Delete conversation asks first; Cancel keeps it, Delete removes it', () => {
    const trash = byLabel('Delete conversation')
    click(trash)
    expect(ask().textContent).toContain('Delete this conversation? It cannot be undone.')
    expect(document.activeElement).toBe(byText('Cancel'))
    click(byText('Cancel'))
    expect(ask()).toBeNull()
    expect(document.activeElement).toBe(trash)
    click(trash)
    act(() => { byText('Cancel').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
    expect(ask()).toBeNull()
    expect(document.activeElement).toBe(trash)
    expect(actions.deleteConversation).not.toHaveBeenCalled()
    click(trash)
    click(byText('Delete'))
    expect(actions.deleteConversation).toHaveBeenCalledWith('c1')
    expect(actions.trySetActiveConversation).not.toHaveBeenCalled()
  })

  it('SRS-29 FR-3.2: during streaming the confirmed delete goes to the pending action', () => {
    streaming.isStreaming.mockReturnValue(true)
    click(byLabel('Delete conversation'))
    expect(streaming.setPendingAction).not.toHaveBeenCalled()
    click(byText('Delete'))
    expect(streaming.setPendingAction).toHaveBeenCalledWith({ type: 'delete_conversation', data: { conversationId: 'c1' } })
    expect(actions.deleteConversation).not.toHaveBeenCalled()
  })

  it('SRS-29 FR-3.3: a recent conversation is a button and opens with a click', () => {
    const open = [...container.querySelectorAll('button')].find((b) => b.textContent.includes('Landing page'))
    expect(open).toBeTruthy()
    expect(open.getAttribute('type')).toBe('button')
    expect(open.textContent).toContain('3 messages')
    expect(open.querySelector('button')).toBeNull()
    click(open)
    expect(actions.trySetActiveConversation).toHaveBeenCalledWith('c1')
  })
})
