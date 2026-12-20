// @covers SRS-19 AC-1, AC-2 (FR-1.1 to FR-1.3, FR-2.3).
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

vi.mock('@/stores/agentsStore', () => ({ getAgentById: () => null }))

const { $isFileTreePanelOpen, closeFileTreePanel, openFileTreePanel } = await import('@/stores/fileTreePanelStore')
const { $isSettingsPanelOpen, closeSettingsPanel, openSettingsPanel } = await import('@/stores/settingsPanelStore')
const { $isConversationHistoryPanelOpen, closeConversationHistoryPanel, openConversationHistoryPanel } = await import('@/stores/conversationHistoryPanelStore')
const { __setFileTreeTransport, resetFileTreeStoreForTests } = await import('@/stores/fileTreeStore')
const { $activeConversationId } = await import('@/stores/activeConversationStore')
const { recordUsage, loadUsage, resetUsageStoreForTests } = await import('@/stores/usageStore')
const { default: Header } = await import('../Header')

let container
let root
const q = (sel) => container.querySelector(sel)
const buttonByLabel = (label) => container.querySelector(`button[aria-label="${label}"]`)
const click = (el) => act(() => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })) })

beforeEach(() => {
  closeFileTreePanel()
  closeSettingsPanel()
  closeConversationHistoryPanel()
  resetFileTreeStoreForTests()
  resetUsageStoreForTests()
  __setFileTreeTransport(() => new Promise(() => {}))
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  act(() => root.render(<Header />))
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
  resetFileTreeStoreForTests()
})

describe('SRS-19 AC-1 the header button', () => {
  it('SRS-19 AC-1 the File hierarchy button is immediately left of Settings', () => {
    const buttons = [...container.querySelectorAll('button')]
    expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Open file hierarchy', 'Open settings', 'Open conversation history', 'New conversation',
    ])
    expect(buttons[0].title).toBe('File hierarchy')
  })

  it('SRS-19 AC-1 clicking it opens the panel store, the button becomes "Close file hierarchy", the title reads "File hierarchy" and the session cost is hidden', () => {
    act(() => {
      $activeConversationId.set('conv-x')
      loadUsage('conv-x')
      recordUsage('conv-x', { id: 'u1', agentId: 'director', inputTokens: 10, outputTokens: 1, cost: 0.5, costSource: 'provider' })
    })
    expect(q('h1').textContent).not.toBe('File hierarchy')
    const costShown = container.querySelectorAll('button').length
    click(buttonByLabel('Open file hierarchy'))
    expect($isFileTreePanelOpen.get()).toBe(true)
    expect(buttonByLabel('Close file hierarchy')).not.toBeNull()
    expect(buttonByLabel('Open file hierarchy')).toBeNull()
    expect(q('h1').textContent).toBe('File hierarchy')
    expect(container.querySelectorAll('button').length).toBe(costShown - 1) // cost button gone
    expect(buttonByLabel('Close file hierarchy').title).toBe('Close file hierarchy')
    act(() => $activeConversationId.set(null))
  })

  it('SRS-19 AC-1 the hover title shows "File hierarchy"', () => {
    const btn = buttonByLabel('Open file hierarchy')
    act(() => { btn.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })) })
    expect(q('h1').textContent).toBe('File hierarchy')
    act(() => { btn.dispatchEvent(new MouseEvent('mouseout', { bubbles: true })) })
    expect(q('h1').textContent).not.toBe('File hierarchy')
  })

  it('SRS-19 AC-1 New conversation keeps the accent class', () => {
    expect(buttonByLabel('New conversation').className).toMatch(/newBtn/)
    for (const label of ['Open file hierarchy', 'Open settings', 'Open conversation history']) {
      expect(buttonByLabel(label).className).not.toMatch(/newBtn/)
    }
  })
})

describe('SRS-19 AC-2 one panel at a time from the header', () => {
  it('SRS-19 AC-2 opening Settings or History from the header closes File hierarchy, and the reverse', () => {
    click(buttonByLabel('Open file hierarchy'))
    click(buttonByLabel('Open settings'))
    expect($isSettingsPanelOpen.get()).toBe(true)
    expect($isFileTreePanelOpen.get()).toBe(false)
    click(buttonByLabel('Open conversation history'))
    expect($isConversationHistoryPanelOpen.get()).toBe(true)
    expect($isSettingsPanelOpen.get()).toBe(false)
    click(buttonByLabel('Open file hierarchy'))
    expect($isFileTreePanelOpen.get()).toBe(true)
    expect($isConversationHistoryPanelOpen.get()).toBe(false)
    act(() => { openSettingsPanel(); openFileTreePanel(); openConversationHistoryPanel() })
    expect([$isSettingsPanelOpen.get(), $isFileTreePanelOpen.get(), $isConversationHistoryPanelOpen.get()]).toEqual([false, false, true])
  })
})
