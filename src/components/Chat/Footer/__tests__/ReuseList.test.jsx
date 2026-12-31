// SRS-26 FR-4: the Reuse groups and fix buttons in Page check.
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { atom } from 'nanostores'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

vi.mock('@/stores/conversationActionsStore', () => ({ sendUserMessage: vi.fn() }))
vi.mock('@/stores/activeConversationStore', () => ({
  $activeConversationFull: atom({ id: 'conv' }), getActiveConversationId: () => 'conv', $activeConversationId: atom('conv'),
  $activeConversationMessages: atom([]), setReviewClaimer: () => {}, patchMessageReviews: () => {},
}))

const store = await import('@/stores/beautyLintStore')
const settings = await import('@/stores/settingsStore')
const { setOld } = await import('@/stores/__tests__/guardrailsTestKit')
const { $streamingMessage } = await import('@/stores/streamingMessageStore')
const { default: BeautyList } = await import('../BeautyList')

const asset = { type: 'colour', id: 'c', libraryId: 'acme', libraryName: 'Acme DS', name: 'Danger / Red', value: { color: '#d92d20', opacity: 1 } }
const F = (key, over = {}) => ({
  key, rule: 'R-1', level: 'warning', shapes: [{ id: `s-${key}`, name: `Box ${key}` }],
  owner: { id: 'u1', name: 'Home', role: 'screen', path: ['Home'] }, measured: { kind: 'colour' }, excess: 0,
  message: '#D92D20 is the same as Danger / Red (Acme DS) but is not linked to it', fix: { text: 'Link it to Danger / Red (Acme DS)' }, asset, ...over,
})
const result = (findings, over = {}) => ({
  requestId: 'r', at: 1, signature: String(Math.random()), scope: { kind: 'page', pageId: 'p', pageName: 'Home', shapeIds: [] }, checked: 10, findings,
  units: [], truncated: false, dropped: 0, rules: ['R-1'], ...over,
})
const setLint = (findings, over) => act(() => {
  store.$beautyLint.set({ status: 'idle', result: result(findings, over), old: false, notice: null })
})

let container
let root
const render = () => act(() => root.render(<BeautyList />))
const byText = (text) => [...container.querySelectorAll('button')].find((b) => b.textContent.trim() === text)
const click = (el) => act(() => { el.click() })
const frame = () => act(() => new Promise((r) => requestAnimationFrame(() => r())))

beforeEach(() => {
  store.__resetBeautyLint()
  setOld(settings)
  $streamingMessage.set(null)
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})
afterAll(() => new Promise((r) => setTimeout(r, 1100)))
afterEach(() => { act(() => root.unmount()); container.remove() })

describe('SRS-26 FR-4.2, FR-4.5 Reuse groups in the list', () => {
  it('AC-10: Ignore on this page asks its question, hides the group, and Restore on this page brings it back with the focus kept', async () => {
    render()
    setLint([F('k1'), F('k2')])
    expect(container.textContent).toContain('2 layers use #D92D20 but are not linked to Danger / Red (Acme DS).')
    expect(byText('Ignore')).toBeUndefined()
    click(byText('Ignore on this page'))
    expect(container.textContent).toContain('Why ignore these on this page? New ones will be hidden too.')
    click(byText('Not a problem'))
    await frame()
    expect(container.querySelector('[data-testid="beauty-group"]')).toBeNull()
    click(byText('Show ignored'))
    expect(container.textContent).toContain('Danger / Red (Acme DS) on this page, 2 places')
    expect(container.textContent).toContain('1 ignored')
    click(byText('Restore on this page'))
    await frame()
    expect(container.querySelector('[data-testid="beauty-group"]')).not.toBeNull()
    expect(container.contains(document.activeElement)).toBe(true)
  })
})
