// @covers SRS-26 AC-15, AC-11 (FR-4.3): the line under a reply and its way into Page check.
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { atom } from 'nanostores'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

vi.mock('@/stores/conversationActionsStore', () => ({ sendUserMessage: vi.fn() }))
vi.mock('@/stores/activeConversationStore', () => ({
  $activeConversationFull: atom({ id: 'conv' }), getActiveConversationId: () => 'conv', $activeConversationId: atom('conv'),
  $activeConversationMessages: atom([]), setReviewClaimer: () => {}, patchMessageReviews: () => {}, getActiveMessages: () => [],
}))

const store = await import('@/stores/beautyLintStore')
const settings = await import('@/stores/settingsStore')
const { setOld } = await import('@/stores/__tests__/guardrailsTestKit')
const { $reuseLines, $pageCheckRequest } = await import('@/stores/reuseLineStore')
const { default: ReuseLine } = await import('../ReuseLine')
const { default: BeautyRow } = await import('@/components/Chat/Footer/BeautyRow')

const F = (key, rule, level, extra = {}) => ({
  key, rule, level, message: `message ${key}`, shapes: [{ id: `s-${key}`, name: key }], owner: { id: 'u', name: 'Home', path: ['Home'] }, ...extra,
})

let container
let root
const click = (el) => act(() => { el.click() })
const byText = (text) => [...container.querySelectorAll('button')].find((b) => b.textContent.trim() === text)
const setLint = (findings) => act(() => {
  store.$beautyLint.set({ status: 'idle', old: false, notice: null, result: { signature: String(Math.random()), scope: { kind: 'page', pageId: 'p', pageName: 'Home', shapeIds: [] }, findings, units: [], truncated: false, dropped: 0 } })
})
const show = (line) => act(() => root.render(<><ReuseLine messageId="a" line={line} /><BeautyRow /></>))
const inList = () => document.activeElement.closest('[data-keys]')?.dataset.keys

beforeEach(() => {
  store.__resetBeautyLint()
  setOld(settings)
  $pageCheckRequest.set(null)
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})
afterAll(() => new Promise((r) => setTimeout(r, 1100)))
afterEach(() => { act(() => root.unmount()); container.remove() })

describe('SRS-26 the line under a reply', () => {
  it('AC-15: the line reads "This reply left 3 parts that do not use your library." with the button "Open Page check"', () => {
    show({ count: 3, keys: ['k1'], closed: false })
    expect(container.querySelector('[role="note"]').textContent).toBe('This reply left 3 parts that do not use your library.Open Page check')
    show({ count: 1, keys: ['k1'], closed: false })
    expect(container.textContent).toContain('This reply left 1 part that does not use your library.')
    show({ count: 3, keys: ['k1'], closed: true })
    expect(container.querySelector('[role="note"]')).toBeNull()
  })

  it('AC-15: the button opens Page check and the focus is on the first of those findings', () => {
    setLint([F('k0', 'B-4', 'warning'), F('k1', 'R-1', 'warning'), F('k2', 'R-1', 'warning', { rule: 'B-1' })])
    show({ count: 1, keys: ['k1'], closed: false })
    click(byText('Open Page check'))
    expect(container.querySelector('#beauty-list')).not.toBeNull()
    expect(inList()).toContain('k1')
    // the card itself, so that a second Enter changes nothing
    expect(document.activeElement.tagName).toBe('LI')
    // a second click, with the list open, goes to the finding again
    act(() => document.activeElement.blur())
    click(byText('Open Page check'))
    expect(inList()).toContain('k1')
  })

  it('AC-15: with only a hint left, the hints are open', () => {
    setLint([F('k0', 'B-4', 'warning'), F('h1', 'B-6', 'hint')])
    show({ count: 1, keys: ['h1'], closed: false })
    click(byText('Open Page check'))
    expect(inList()).toBe('h1')
  })

  it('AC-15: the focus goes to the finding when the check that lists it arrives later', async () => {
    setLint([F('k0', 'B-4', 'warning')])
    show({ count: 1, keys: ['k1'], closed: false })
    click(byText('Open Page check'))
    expect(inList()).toBeUndefined()
    setLint([F('k0', 'B-4', 'warning'), F('k1', 'R-1', 'warning')])
    await act(async () => {})
    expect(inList()).toBe('k1')
    expect(document.activeElement.tagName).toBe('LI')
  })

  it('AC-15: it also waits while there is no result yet', async () => {
    act(() => store.$beautyLint.set({ status: 'checking', old: false, notice: null, result: null }))
    show({ count: 1, keys: ['h1'], closed: false })
    click(byText('Open Page check'))
    setLint([F('h1', 'B-6', 'hint')])
    await act(async () => {})
    expect(inList()).toBe('h1')
  })

  it('AC-15: once the user moved the focus, a later check does not take it', async () => {
    setLint([F('k0', 'B-4', 'warning')])
    show({ count: 1, keys: ['k1'], closed: false })
    click(byText('Open Page check'))
    act(() => byText('Show').focus())
    setLint([F('k0', 'B-4', 'warning'), F('k1', 'R-1', 'warning')])
    await act(async () => {})
    expect(inList()).toBe('k0')
  })

  it('AC-15: a finding past the 20 rows of its section is drawn and gets the focus', () => {
    // one asset each, so each is a row of its own
    const asset = (i) => ({ type: 'colour', id: `a${i}`, libraryId: 'l', libraryName: 'Acme DS', name: `Red ${i}` })
    setLint(Array.from({ length: 25 }, (_, i) => F(`k${i}`, 'R-1', 'warning', { asset: asset(i) })))
    show({ count: 1, keys: ['k23'], closed: false })
    click(byText('Open Page check'))
    expect(inList()).toBe('k23')
    expect(container.textContent).toContain('and 4 more')
  })

  it('AC-11 (FR-4.8): Dismiss gives the focus to the message box, or to the reply while the box is off', () => {
    const box = document.createElement('textarea')
    box.setAttribute('data-message-box', '')
    document.body.appendChild(box)
    $reuseLines.set({ a: { count: 1, keys: ['k1'], closed: false } })
    show($reuseLines.get().a)
    click(container.querySelector('[aria-label="Dismiss"]'))
    expect(document.activeElement).toBe(box)
    box.disabled = true
    box.blur()
    show({ count: 1, keys: ['k1'], closed: false })
    const reply = container.querySelector('[role="note"]').parentElement
    click(container.querySelector('[aria-label="Dismiss"]'))
    expect(document.activeElement).toBe(reply)
    box.remove()
  })

  it('AC-11: the line and both its buttons work with the keyboard', () => {
    $reuseLines.set({ a: { count: 1, keys: ['k1'], closed: false } })
    show($reuseLines.get().a)
    const buttons = [...container.querySelectorAll('[role="note"] button')]
    expect(buttons.map((b) => [b.tagName, b.getAttribute('aria-label') ?? b.textContent])).toEqual([['BUTTON', 'Open Page check'], ['BUTTON', 'Dismiss']])
    expect(buttons.every((b) => !b.disabled && b.tabIndex === 0)).toBe(true)
    click(buttons[1])
    expect($reuseLines.get().a.closed).toBe(true)
  })
})
