// SRS-24 FR-12.4: the note "Two kinds of checks", drawn from real stores.
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const mode = vi.hoisted(() => ({ standalone: false }))
vi.mock('@/utils/standaloneUtils', async (original) => ({
  ...(await original()),
  get isStandaloneMode() { return mode.standalone },
}))

const store = await import('@/stores/beautyLintStore')
const settings = await import('@/stores/settingsStore')
const R = await import('@/stores/aiReviewStore')
const A = await import('@/stores/activeConversationStore')
const N = await import('@/stores/checksNoteStore')
const { setOld, setAll } = await import('@/stores/__tests__/guardrailsTestKit')
const { default: ChecksNote } = await import('../ChecksNote')

const FINDING = {
  key: 'k1', rule: 'B-1', level: 'warning', shapes: [{ id: 's1', name: 'Buy' }], container: { id: 'c1', name: 'Button' },
  owner: { id: 'u1', name: 'Pricing', role: 'section', path: ['Home', 'Pricing'] }, measured: {}, excess: 1, message: 'm', fix: { text: 'f' },
}
const lint = (findings) => act(() => store.$beautyLint.set({
  status: 'idle', old: false, notice: null,
  result: {
    requestId: 'r', at: 1, signature: String(Math.random()), scope: { kind: 'page', pageId: 'p', pageName: 'Home', shapeIds: [] },
    checked: 1, findings, units: [], truncated: false, dropped: 0, rules: ['B-1'],
  },
}))
const review = () => ({
  v: 1, id: 'rv1', toolCallId: null, auto: false, conversationId: 'conv', session: R.REVIEW_SESSION, epoch: 0, fileId: 'f1',
  pageId: 'p', screenId: 'u1', screenName: 'Pricing', startedAt: 1, pictureAt: null, cut: false, status: 'running',
  failure: null, reason: null, provider: 'openai', notJudged: false, items: [],
})

let container
let root
const note = () => container.querySelector('[data-testid="checks-note"]')
const gotIt = () => act(() => { [...note().querySelectorAll('button')].find((b) => b.textContent === 'Got it').click() })
const draw = () => act(() => root.render(<><ChecksNote /><textarea aria-label="Message" /></>))
const chatKeys = () => Object.keys(localStorage).filter((k) => k.startsWith('messages_')).map((k) => [k, localStorage.getItem(k)])

beforeEach(() => {
  mode.standalone = false
  localStorage.clear()
  store.__resetBeautyLint()
  R.__resetAiReviews()
  N.__resetChecksNote()
  A.$activeConversationId.set('conv')
  A.$activeConversationMessages.set([])
  setOld(settings)
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
})
// nanostores unmounts a persistent store 1 s after its last read; let that happen before jsdom is torn down
afterAll(() => new Promise((r) => setTimeout(r, 1100)))

describe('SRS-24 FR-12.4 the first-time note', () => {
  it('SRS-24 FR-12.4: not shown with nothing to show', () => {
    draw()
    lint([])
    expect(note()).toBeNull()
  })

  it('SRS-24 FR-12.4: shown when a review starts in the open chat', () => {
    draw()
    act(() => R.$pendingReviews.set([review()]))
    expect(note().querySelector('h2').textContent).toBe('Two kinds of checks')
  })

  it('SRS-24 FR-12.4: a review of another chat does not show it', () => {
    draw()
    act(() => R.$pendingReviews.set([{ ...review(), conversationId: 'other' }]))
    expect(note()).toBeNull()
  })

  it('SRS-24 FR-12.4: shown when Page check has a finding and the chat has no message', () => {
    draw()
    lint([FINDING])
    expect(note()).not.toBeNull()
  })

  it('SRS-24 FR-12.4: hints alone are something to show', () => {
    draw()
    lint([{ ...FINDING, key: 'h1', rule: 'B-6', level: 'hint' }])
    expect(store.$beautyView.get().counts).toEqual({ issues: 0, warnings: 0, hints: 1 })
    expect(note()).not.toBeNull()
  })

  it('SRS-24 FR-12.4: one note, also when both places have something', () => {
    draw()
    lint([FINDING])
    act(() => R.$pendingReviews.set([review()]))
    expect(container.querySelectorAll('[data-testid="checks-note"]')).toHaveLength(1)
  })

  it('SRS-24 FR-12.4: "Got it" closes it for good', async () => {
    draw()
    lint([FINDING])
    gotIt()
    expect(note()).toBeNull()
    expect(localStorage.getItem('checksNote:closed')).toBe('1')
    act(() => R.$pendingReviews.set([review()]))
    lint([FINDING, { ...FINDING, key: 'k2' }])
    expect(note()).toBeNull()
    vi.resetModules() // a reload: the store reads the flag again
    const again = await import('@/stores/checksNoteStore')
    expect(again.$checksNoteClosed.get()).toBe(true)
  })

  it('SRS-24 FR-12.4: closed for the session when storage is full', () => {
    draw()
    lint([FINDING])
    const full = vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError') })
    gotIt()
    expect(note()).toBeNull()
    full.mockRestore()
  })

  it('SRS-24 FR-12.4: the note is not a chat message', () => {
    const messages = A.$activeConversationMessages.get()
    const before = chatKeys()
    draw()
    lint([FINDING])
    expect(note()).not.toBeNull()
    gotIt()
    expect(A.$activeConversationMessages.get()).toBe(messages)
    expect(chatKeys()).toEqual(before)
  })

  it('SRS-24 FR-12.4: no note in standalone mode, and it is not closed by that', () => {
    mode.standalone = true
    draw()
    lint([FINDING])
    expect(note()).toBeNull()
    expect(N.$checksNoteClosed.get()).toBe(false)
  })

  it('SRS-24 FR-12.4: no note while no lint rule has Show me on, and it is not closed by that', () => {
    setAll(settings, 'show', false, { type: 'lint' })
    draw()
    act(() => R.$pendingReviews.set([review()]))
    expect(note()).toBeNull()
    act(() => setOld(settings))
    expect(note()).not.toBeNull()
  })

  it('SRS-24 FR-12.5: the note names itself, and "Got it" moves the focus to the message box', () => {
    draw()
    lint([FINDING])
    expect(container.querySelector(`#${note().getAttribute('aria-labelledby')}`).textContent).toBe('Two kinds of checks')
    gotIt()
    expect(document.activeElement).toBe(container.querySelector('textarea'))
  })

  it('SRS-24 FR-12.5: while the message box is disabled, "Got it" moves the focus to the Page check row', () => {
    act(() => root.render(
      <><ChecksNote /><textarea aria-label="Message" disabled /><div data-testid="beauty-row"><button type="button">row</button></div></>,
    ))
    lint([FINDING])
    gotIt()
    expect(document.activeElement.textContent).toBe('row')
  })

  it('SRS-24 FR-12.5: with no message box and no Page check button to take it, the focus goes to Stop', () => {
    act(() => root.render(
      <><ChecksNote /><textarea aria-label="Message" disabled /><button type="button" aria-label="Stop generating">stop</button></>,
    ))
    act(() => R.$pendingReviews.set([review()]))
    gotIt()
    expect(document.activeElement.getAttribute('aria-label')).toBe('Stop generating')
  })

  it('SRS-24 AC-41: the note says "the current page, or your selection", never "everything"', () => {
    draw()
    lint([FINDING])
    expect(note().textContent).toContain('Page check measures the current page, or your selection.')
    expect(note().textContent).not.toMatch(/everything/i)
  })
})
