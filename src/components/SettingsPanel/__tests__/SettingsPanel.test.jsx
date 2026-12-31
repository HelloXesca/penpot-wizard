// SRS-24 FR-12: the tabs of Settings.
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, vi, afterEach, afterAll } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

vi.mock('@/components/LeftSidebar/SettingsForm/SettingsForm', () => ({ default: () => null }))
vi.mock('@/components/LeftSidebar/AgentsList/AgentsList', () => ({ default: () => null }))
vi.mock('@/components/LeftSidebar/Tools/Tools', () => ({ default: () => null }))
vi.mock('@/components/LeftSidebar/Skills/Skills', () => ({
  default: () => <><div role="alertdialog"><button type="button">Cancel</button></div><div data-testid="draft-slot" /></>,
}))
vi.mock('../Guardrails/Guardrails', () => ({ default: () => null }))
vi.mock('@/stores/settingsStore', async () => {
  const { atom } = await import('nanostores')
  return { $isConnected: atom(true) }
})

const { $isConnected } = await import('@/stores/settingsStore')
const { $isSettingsPanelClosing, closeSettingsPanel } = await import('@/stores/settingsPanelStore')
const { $skillsTabRequest } = await import('@/stores/fileSkillsStore')
const { default: SettingsPanel } = await import('../SettingsPanel')

let container
let root
const tabs = () => [...document.body.querySelectorAll('[role="tab"]')]
const render = (ui) => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  act(() => root.render(ui))
}
afterEach(() => {
  act(() => root.unmount())
  container.remove()
})
afterAll(() => new Promise((r) => setTimeout(r, 1100)))

describe('SRS-24 FR-12 Settings tabs', () => {
  it('SRS-24 FR-12: Settings tabs have the tab role and say which is selected', () => {
    render(<SettingsPanel isOpen onClose={() => {}} />)
    expect(document.body.querySelector('[role="tablist"]')).not.toBeNull()
    expect(tabs().map((t) => t.textContent)).toEqual(['Models', 'Agents', 'Tools', 'Skills', 'Guardrails'])
    expect(tabs().map((t) => t.getAttribute('title'))).toEqual(['Models', 'Agents', 'Tools', 'Skills', 'Guardrails'])
    const selected = () => tabs().filter((t) => t.getAttribute('aria-selected') === 'true').map((t) => t.textContent)
    expect(selected()).toEqual(['Models'])
    act(() => tabs()[3].click())
    expect(selected()).toEqual(['Skills'])
    for (const tab of tabs()) {
      const panel = document.getElementById(tab.getAttribute('aria-controls'))
      expect(panel.getAttribute('role')).toBe('tabpanel')
      expect(panel.getAttribute('aria-labelledby')).toBe(tab.id)
    }
  })

  it('SRS-8 FR-3: "Review" in the chat opens the Skills tab and focuses it', () => {
    render(<SettingsPanel isOpen onClose={() => {}} />)
    act(() => $skillsTabRequest.set($skillsTabRequest.get() + 1))
    expect(document.activeElement.textContent).toBe('Skills')
  })
})

describe('SRS-29 Escape in Settings', () => {
  const escape = (el) => act(() => { el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })) })
  let header
  const open = () => {
    closeSettingsPanel()
    header = document.createElement('button')
    header.setAttribute('aria-label', 'Close settings')
    document.body.appendChild(header)
    render(<SettingsPanel isOpen onClose={() => {}} />)
  }
  afterEach(() => { header.remove(); $isConnected.set(true); closeSettingsPanel() })

  it('SRS-29: Escape closes Settings and returns the focus', () => {
    open()
    escape(tabs()[0])
    expect($isSettingsPanelClosing.get()).toBe(true)
    expect(document.activeElement).toBe(header)
  })

  it('SRS-29: Escape inside the delete question closes only the question', () => {
    open()
    escape(document.body.querySelector('[role="alertdialog"] button'))
    expect($isSettingsPanelClosing.get()).toBe(false)
  })

  it('SRS-29: Escape keeps Settings while a draft is open, from its buttons and from anywhere else', () => {
    open()
    const slot = document.body.querySelector('[data-testid="draft-slot"]')
    slot.innerHTML = '<section data-keeps-escape=""><button type="button">Back</button><input type="checkbox"></section>'
    for (const el of [...slot.querySelectorAll('button, input'), tabs()[0]]) escape(el)
    expect($isSettingsPanelClosing.get()).toBe(false)
  })

  it('SRS-29: Escape does nothing while the setup is incomplete', () => {
    $isConnected.set(false)
    open()
    escape(tabs()[0])
    expect($isSettingsPanelClosing.get()).toBe(false)
  })
})
