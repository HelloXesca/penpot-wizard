// @covers SRS-29 AC-1 to AC-6
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

vi.mock('@/stores/agentsStore', () => ({ getAgentById: () => null }))

const { closeFileTreePanel, openFileTreePanel } = await import('@/stores/fileTreePanelStore')
const { $isSettingsPanelOpen, $isSettingsPanelClosing, closeSettingsPanel, openSettingsPanel } = await import('@/stores/settingsPanelStore')
const { closeConversationHistoryPanel, openConversationHistoryPanel } = await import('@/stores/conversationHistoryPanelStore')
const { __setFileTreeTransport, resetFileTreeStoreForTests } = await import('@/stores/fileTreeStore')
const { $activeConversationId } = await import('@/stores/activeConversationStore')
const { $isConnected, $primaryProvider } = await import('@/stores/settingsStore')
const { default: Header } = await import('../Header')

const ALL = ['Open diagnosis', 'Open settings', 'Open conversation history', 'New conversation']

let container
let root
const title = () => container.querySelector('h1').textContent
const buttonByLabel = (label) => container.querySelector(`button[aria-label="${label}"]`)
const labels = () => [...container.querySelectorAll('header button')].map((b) => b.getAttribute('aria-label'))
const fire = (el, type) => act(() => { el.dispatchEvent(new MouseEvent(type, { bubbles: true })) })
const click = (el) => fire(el, 'click')

beforeEach(() => {
  closeFileTreePanel()
  closeSettingsPanel()
  closeConversationHistoryPanel()
  resetFileTreeStoreForTests()
  __setFileTreeTransport(() => new Promise(() => {}))
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  act(() => root.render(<Header />))
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
  act(() => $activeConversationId.set(null))
  resetFileTreeStoreForTests()
})

describe('SRS-29 the header while Settings is open', () => {
  it('SRS-29 AC-1 "Close settings" is the only button in the header', () => {
    click(buttonByLabel('Open settings'))
    expect(labels()).toEqual(['Close settings'])
  })

  it('SRS-29 AC-2 the buttons stay hidden while closing and come back in order afterwards', () => {
    click(buttonByLabel('Open settings'))
    click(buttonByLabel('Close settings'))
    expect($isSettingsPanelClosing.get()).toBe(true)
    expect($isSettingsPanelOpen.get()).toBe(true)
    expect(labels()).toEqual(['Close settings'])
    act(() => closeSettingsPanel()) // what SettingsPanel does when the animation ends
    expect(labels()).toEqual(ALL)
  })

  it('SRS-29 AC-3 also when Settings is opened through the store', () => {
    act(() => openSettingsPanel())
    expect(labels()).toEqual(['Close settings'])
  })

  it('SRS-29 AC-3 also with no AI connection', () => {
    act(() => $primaryProvider.set(''))
    expect($isConnected.get()).toBe(false)
    act(() => openSettingsPanel())
    expect(labels()).toEqual(['Close settings'])
  })
})

describe('SRS-29 AC-4 the hover title', () => {
  const HIDEABLE = [
    ['New conversation', 'New conversation', () => {}],
    ['Open diagnosis', 'Diagnosis', () => {}],
    ['Open conversation history', 'Conversation history', () => {}],
    ['Close diagnosis', 'Close diagnosis', openFileTreePanel],
    ['Close history', 'Close history', openConversationHistoryPanel],
  ]

  it.each(HIDEABLE)('SRS-29 AC-4 forgets the hover on "%s" when Settings opens by itself', (label, hoverTitle, setup) => {
    act(() => { $activeConversationId.set('conv-x'); setup() })
    fire(buttonByLabel(label), 'mouseover')
    expect(title()).toBe(hoverTitle)
    act(() => openSettingsPanel())
    expect(title()).toBe('Settings')
    act(() => closeSettingsPanel())
    expect(title()).toBe('Conversation')
  })

  it('SRS-29 AC-4 after a hover on the gear the title is right and hover still works', () => {
    act(() => $activeConversationId.set('conv-x'))
    fire(buttonByLabel('Open settings'), 'mouseover')
    click(buttonByLabel('Open settings'))
    fire(buttonByLabel('Close settings'), 'mouseout')
    expect(title()).toBe('Settings')
    act(() => closeSettingsPanel())
    expect(title()).toBe('Conversation')
    fire(buttonByLabel('New conversation'), 'mouseover')
    expect(title()).toBe('New conversation')
    fire(buttonByLabel('New conversation'), 'mouseout')
    expect(title()).toBe('Conversation')
  })
})

describe('SRS-29 AC-5 focus', () => {
  it('SRS-29 AC-5 stays on the same button, now "Close settings"', () => {
    const gear = buttonByLabel('Open settings')
    act(() => gear.focus())
    click(gear)
    expect(document.activeElement).toBe(gear)
    expect(document.activeElement.getAttribute('aria-label')).toBe('Close settings')
  })
})

describe('SRS-29 AC-6 the other panels', () => {
  it('SRS-29 AC-6 Diagnosis open shows the same four buttons', () => {
    act(() => openFileTreePanel())
    expect(labels()).toEqual(['Close diagnosis', 'Open settings', 'Open conversation history', 'New conversation'])
  })

  it('SRS-29 AC-6 Conversation history open shows the same four buttons', () => {
    act(() => openConversationHistoryPanel())
    expect(labels()).toEqual(['Open diagnosis', 'Open settings', 'Close history', 'New conversation'])
  })
})

describe('SRS-29 FR-2.1 the title after a close button with a still pointer', () => {
  const PANELS = [
    ['settings', 'Open settings', 'Close settings', 'Settings', closeSettingsPanel],
    ['Diagnosis', 'Open diagnosis', 'Close diagnosis', 'Diagnosis', closeFileTreePanel],
    ['history', 'Open conversation history', 'Close history', 'Conversation history', closeConversationHistoryPanel],
  ]

  it.each(PANELS)('SRS-29 FR-2.1: after a click on the close button of %s with a still pointer the title reads the open name', (_name, openLabel, closeLabel, name, finishClosing) => {
    click(buttonByLabel(openLabel))
    fire(buttonByLabel(closeLabel), 'mouseover')
    expect(title()).toBe(closeLabel)
    click(buttonByLabel(closeLabel))
    act(() => finishClosing()) // what the panel does when the animation ends
    expect(title()).toBe(name)
  })
})
