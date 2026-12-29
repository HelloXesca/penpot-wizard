// SRS-8 AC-10 (part), FR-6.6, NFR-6: the / menu in the message box, by keyboard.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

class MemoryStorage {
  #m = new Map()
  getItem(k) { return this.#m.has(k) ? this.#m.get(k) : null }
  setItem(k, v) { this.#m.set(k, String(v)) }
  removeItem(k) { this.#m.delete(k) }
  clear() { this.#m.clear() }
}
Object.defineProperty(globalThis, 'localStorage', { value: new MemoryStorage(), configurable: true, writable: true })

const sent = []
vi.mock('@/stores/conversationActionsStore', () => ({ sendUserMessage: async (t) => { sent.push(t) } }))
vi.mock('@/stores/activeConversationStore', async () => {
  const { atom } = await import('nanostores')
  return {
    $activeConversationFull: atom({ id: 'conv' }), $activeConversationId: atom('conv'), $activeConversationMessages: atom([]),
    setReviewClaimer: () => {}, patchMessageReviews: () => {},
  }
})
vi.mock('../LevelPicker', () => ({ default: () => null }))

const { default: Footer } = await import('../Footer')
const { slashQuery, setSkillOn, __reloadSkillsStores } = await import('@/stores/skillsStore')

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let container, root
beforeEach(() => {
  localStorage.clear()
  __reloadSkillsStores()
  sent.length = 0
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  act(() => root.render(<Footer />))
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

const box = () => container.querySelector('textarea')
const type = (value) => act(() => {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set
  setter.call(box(), value)
  box().dispatchEvent(new Event('input', { bubbles: true }))
})
const key = (k) => act(() => { box().dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })) })
const options = () => [...container.querySelectorAll('[role="option"]')]
const names = () => options().map((o) => o.querySelector('span').textContent)

describe('SRS-8 FR-6.6: / menu', () => {
  it('slashQuery opens only for a leading / and a name being typed', () => {
    expect(slashQuery('/')).toBe('')
    expect(slashQuery('/pen')).toBe('pen')
    expect(slashQuery('/penpot-naming ')).toBeNull()
    expect(slashQuery('hi /x')).toBeNull()
    expect(slashQuery('')).toBeNull()
  })

  it('lists winners with descriptions, filtered as you type', () => {
    expect(box().getAttribute('aria-expanded')).toBe('false')
    type('/')
    expect(box().getAttribute('aria-expanded')).toBe('true')
    // every built-in skill, in name order (the list grows with the built-ins, so no fixed count here)
    expect(names()).toEqual([...names()].sort())
    for (const n of ['/design-styles', '/icon-libraries', '/penpot-naming', '/accessible-contrast', '/ui-components', '/screen-types', '/design-system-setup', '/flex-grid-layouts']) expect(names()).toContain(n)
    expect(options()[names().indexOf('/icon-libraries')].textContent).toContain('free icon libraries')
    type('/pen')
    expect(names()).toEqual(['/penpot-naming'])
  })

  it('moves with the arrows, picks with Enter, and does not send', () => {
    type('/')
    expect(box().getAttribute('aria-activedescendant')).toBe('slash-menu-0')
    key('ArrowDown')
    expect(box().getAttribute('aria-activedescendant')).toBe('slash-menu-1')
    expect(options()[1].getAttribute('aria-selected')).toBe('true')
    const second = names()[1]
    key('Enter')
    expect(box().value).toBe(`${second} `)
    expect(sent).toEqual([])
    expect(container.querySelector('[role="listbox"]')).toBeNull()
  })

  it('closes with Escape', () => {
    type('/i')
    key('Escape')
    expect(container.querySelector('[role="listbox"]')).toBeNull()
    expect(box().getAttribute('aria-expanded')).toBe('false')
  })

  it('leaves out skills that are off', () => {
    setSkillOn('builtin:icon-libraries', false)
    type('/')
    expect(names()).not.toContain('/icon-libraries')
    expect(names()).toContain('/design-styles')
    expect(names()).toContain('/penpot-naming')
  })
})
