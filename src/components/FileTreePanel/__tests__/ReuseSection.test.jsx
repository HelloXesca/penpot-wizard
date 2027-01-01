// @covers SRS-26 AC-10, AC-11 (FR-4.1, FR-4.2, FR-4.5 to FR-4.9, D-1, D-7): the Reuse section of the Diagnosis panel.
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
vi.mock('@/stores/reuseSource', async (original) => ({ ...(await original()), indexForReuse: vi.fn(() => null) }))
vi.mock('@/stores/projectIndexStore', async (original) => ({ ...(await original()), retryIndex: vi.fn() }))

const store = await import('@/stores/beautyLintStore')
const settings = await import('@/stores/settingsStore')
const { setOld } = await import('@/stores/__tests__/guardrailsTestKit')
const { $streamingMessage } = await import('@/stores/streamingMessageStore')
const fix = await import('@/stores/fixStore')
const { indexForReuse } = await import('@/stores/reuseSource')
const { retryIndex } = await import('@/stores/projectIndexStore')
const { actionFor } = await import('@/utils/fixActions')
const { WORDS } = await import('@/projectSearch/status')
const { ClientQueryType: T } = await import('@/types/types')
const { default: BeautyList } = await import('@/components/Chat/Footer/BeautyList')
const { $reuseSectionOpen } = await import('@/stores/fileTreeStore')
const { default: ReuseSection } = await import('../ReuseSection')

const asset = { type: 'colour', id: 'c', libraryId: 'acme', libraryName: 'Acme DS', name: 'Danger / Red', value: { color: '#d92d20', opacity: 1 } }
const paint = { property: 'fill', index: 0, color: '#d92d20', opacity: 1 }
const action = (id, over = {}) => actionFor('link-colour', { targets: [{ type: 'layer', id: `s-${id}` }], expects: [[paint]], pageId: 'p', asset, lossless: true, ...over })
const F = (key, over = {}) => ({
  key, rule: 'R-1', level: 'warning', shapes: [{ id: `s-${key}`, name: `Box ${key}` }],
  owner: { id: 'u1', name: 'Home', role: 'screen', path: ['Home'] }, measured: { kind: 'colour' }, excess: 0,
  message: '#D92D20 is the same as Danger / Red (Acme DS) but is not linked to it', fix: { text: 'Link it to Danger / Red (Acme DS)' }, asset, action: action(key), ...over,
})
const single = (key) => { const a = { ...asset, id: `a-${key}`, name: `Red ${key}` }; return F(key, { asset: a, action: action(key, { asset: a }) }) }
const comparison = (over = {}) => ({ complete: true, pagePartial: false, compared: ['this file', 'Acme DS'], notCompared: [], assets: 3, ...over })
const result = (findings, over = {}) => ({
  requestId: 'r', at: 1, signature: String(Math.random()), scope: { kind: 'page', pageId: 'p', pageName: 'Checkout', shapeIds: [] }, checked: 10, findings,
  units: [], truncated: false, dropped: 0, rules: ['R-1'], reuse: comparison(), ...over,
})
const setLint = (findings, over, state = {}) => act(() => {
  store.$beautyLint.set({ status: 'idle', result: result(findings, over), old: false, notice: null, ...state })
})

let panel
let list
let roots
let sent
let next
const mount = () => {
  const el = document.createElement('div')
  document.body.appendChild(el)
  const root = createRoot(el)
  roots.push({ el, root })
  return { el, root }
}
const render = () => {
  const m = mount()
  m.el.setAttribute('role', 'dialog')
  act(() => m.root.render(<ReuseSection />))
  panel = m.el
}
const renderList = () => {
  const m = mount()
  act(() => m.root.render(<BeautyList />))
  list = m.el
}
const click = (el) => act(() => { el.click() })
const frame = () => act(() => new Promise((r) => requestAnimationFrame(() => r())))
const settle = async () => { await act(() => new Promise((r) => setTimeout(r, 0))); await frame() }
const button = (el, text) => [...el.querySelectorAll('button')].find((b) => b.textContent.trim() === text)
const heading = () => panel.querySelector('h3 button')
const cards = (el = panel) => [...el.querySelectorAll('[data-testid="beauty-finding"]')]
const items = (el) => [...el.querySelectorAll('[data-testid="beauty-finding"], [data-testid="beauty-group"]')].map((n) => n.textContent)

beforeEach(() => {
  store.__resetBeautyLint()
  setOld(settings)
  $streamingMessage.set(null)
  $reuseSectionOpen.set(null)
  fix.$fix.set({ running: null, preview: null, result: null })
  roots = []
  sent = []
  next = []
  vi.mocked(indexForReuse).mockReturnValue(null)
  vi.mocked(retryIndex).mockClear()
  store.__setBeautyTransport(async (type, payload) => { sent.push({ type, payload }); return { success: true, payload: { fixed: payload.targets.map((t) => t.id), skipped: [], failed: [] } } })
  store.setLintRunner(async (req) => ({ requestId: req.requestId, scope: { kind: 'page', pageId: 'p', pageName: 'Checkout' }, checked: 1, skipped: {}, findings: next, units: [], truncated: false, dropped: 0, rules: req.rules, reuse: comparison() }))
})
afterEach(() => { for (const { el, root } of roots) { act(() => root.unmount()); el.remove() } })
afterAll(() => new Promise((r) => setTimeout(r, 1100)))

describe('SRS-26 the Reuse section', () => {
  it('AC-10 (FR-4.1): the section and Page check show the same findings', () => {
    render()
    renderList()
    setLint([F('k1'), F('k2'), single('k3')])
    expect(heading().textContent).toContain('Reuse on page Checkout (the open page)')
    expect(heading().textContent).toContain('3 warnings')
    expect(items(panel)).toHaveLength(2)
    expect(items(panel)).toEqual(items(list))
  })

  it('AC-10: ignoring a group in the panel removes it from Page check, and restoring it in Page check brings it back in the panel', async () => {
    render()
    renderList()
    setLint([F('k1'), F('k2')])
    click(button(panel, 'Ignore on this page'))
    click(button(panel, 'Not a problem'))
    await frame()
    expect(items(panel)).toEqual([])
    expect(items(list)).toEqual([])
    click(button(list, 'Show ignored'))
    click(button(list, 'Restore on this page'))
    await frame()
    expect(items(panel)).toHaveLength(1)
  })

  it('AC-10: a fix run from the panel is one APPLY_FIX, and after the check both places are without the finding', async () => {
    render()
    renderList()
    setLint([single('k1')])
    click(cards()[0].querySelector('button'))
    await settle()
    expect(sent.map((m) => m.type)).toEqual([T.APPLY_FIX])
    expect(cards()).toHaveLength(0)
    expect(cards(list)).toHaveLength(0)
  })

  it('AC-10 (FR-4.6): the section says what was compared, and each empty text in its situation', () => {
    render()
    $reuseSectionOpen.set(true)
    const cases = [
      [comparison(), 'No missed reuse found on this page.'],
      [comparison({ complete: false, notCompared: [{ name: 'Marketing Kit', why: 'not connected' }] }), 'Not compared: Marketing Kit (not connected). Connect it in Assets > Libraries to include it.'],
      [comparison({ complete: false, pagePartial: true }), 'The page is too large to check completely.'],
      [comparison({ complete: false, notCompared: [{ name: 'Acme DS', why: WORDS.indexing }] }), 'Acme DS is still being indexed. Findings may be added.'],
      [comparison({ complete: false, notCompared: [{ name: 'Acme DS', why: WORDS.stale }] }), 'No reuse findings in what was checked. Acme DS may be out of date.'],
      [comparison({ complete: false, compared: ['this file'], assets: 0 }), 'This file has no library yet, so there is nothing to compare with.'],
    ]
    for (const [reuse, text] of cases) {
      setLint([], { reuse })
      expect(panel.textContent).toContain(text)
    }
    setLint([], {})
    expect(panel.textContent).toContain('Compared with this file and Acme DS.')
  })

  it('AC-10: "No missed reuse found on this page." is not shown after a partial comparison', () => {
    render()
    $reuseSectionOpen.set(true)
    setLint([], { reuse: comparison({ complete: false }) })
    expect(panel.textContent).not.toContain('No missed reuse found')
    expect(panel.textContent).toContain('No reuse findings in what was checked.')
  })

  it('AC-10: a library the index calls out of date is named so, with Try again', async () => {
    vi.mocked(indexForReuse).mockReturnValue({ usable: true, notConnected: [], sources: [{ id: 'l1', name: 'Acme DS', state: WORDS.stale, colours: [] }] })
    render()
    $reuseSectionOpen.set(true)
    setLint([], { reuse: comparison({ complete: false, notCompared: [{ name: 'Acme DS', why: WORDS.stale }] }) })
    expect(panel.textContent).toContain('Acme DS may be out of date.')
    click(button(panel, 'Try again'))
    await settle()
    expect(retryIndex).toHaveBeenCalledWith('lib:l1')
    expect(panel.textContent).toContain('No missed reuse found on this page.')
  })

  it('AC-10 (FR-4.9): with Show me off for every Reuse rule there is no section; with it off for R-1 only, R-1 is in neither place', () => {
    render()
    renderList()
    setLint([single('k1')])
    const v2 = settings.$guardrailsV2.get()
    act(() => { settings.$guardrailsV2.set({ ...v2, rules: { ...v2.rules, 'R-1': { warning: { show: false } }, 'R-2': { hint: { show: false } }, 'R-3': { warning: { show: false }, hint: { show: false } }, 'R-4': { hint: { show: false } }, 'R-5': { hint: { show: false } }, 'R-6': { hint: { show: false } } } }) })
    expect(panel.querySelector('section')).toBeNull()
    expect(cards(list)).toHaveLength(0)
  })

  it('AC-10 (FR-4.7): an old result keeps its tag and its fix button', () => {
    render()
    setLint([single('k1')], {}, { old: true })
    expect(panel.textContent).toContain('Old result')
    expect(cards()[0].querySelector('button').textContent).toBe('Link to Red k1')
  })

  it('AC-10 (D-7): the section says "Reuse is checked on the open page only."', () => {
    render()
    setLint([single('k1')])
    expect(panel.textContent).toContain('Reuse is checked on the open page only.')
    expect(panel.textContent).not.toContain('Covers your selection only.')
    setLint([single('k1')], { scope: { kind: 'selection', pageId: 'p', pageName: 'Checkout', shapeIds: ['s-k1'] } })
    expect(panel.textContent).toContain('Covers your selection only.')
  })

  it('AC-10: with no result it says so, and offers Check again', async () => {
    render()
    $reuseSectionOpen.set(true)
    act(() => store.$beautyLint.set({ status: 'idle', result: null, old: false, notice: null }))
    expect(panel.textContent).toContain('Not checked yet.')
    act(() => store.$beautyLint.set({ status: 'checking', result: null, old: false, notice: null }))
    expect(panel.textContent).toContain('Checking…')
  })
})

describe('SRS-26 the Reuse section with the keyboard', () => {
  it('AC-11: Check again keeps the focus, also from "Not checked yet."', () => {
    render()
    $reuseSectionOpen.set(true)
    act(() => store.$beautyLint.set({ status: 'idle', result: null, old: false, notice: null }))
    const check = button(panel, 'Check again')
    act(() => check.focus())
    act(() => store.$beautyLint.set({ status: 'checking', result: null, old: false, notice: null }))
    expect(document.activeElement).toBe(check)
    setLint([])
    expect(document.activeElement).toBe(check)
  })

  it('AC-11: Try again leaves the focus on Check again, not on the page body', async () => {
    render()
    $reuseSectionOpen.set(true)
    setLint([], { reuse: comparison({ complete: false, notCompared: [{ name: 'Acme DS', why: WORDS.stale }] }) })
    act(() => button(panel, 'Try again').focus())
    click(button(panel, 'Try again'))
    await settle()
    expect(button(panel, 'Try again')).toBeUndefined()
    expect(document.activeElement).toBe(button(panel, 'Check again'))
  })

  it('AC-10: the heading without a page name', () => {
    render()
    act(() => store.$beautyLint.set({ status: 'idle', result: null, old: false, notice: null }))
    expect(heading().textContent).toBe('Reuse on the open page')
  })

  it('AC-11 (FR-4.8): the section opens and closes with the keyboard; it is open at first only with Warnings', () => {
    render()
    setLint([])
    expect(heading().tagName).toBe('BUTTON')
    expect(heading().getAttribute('aria-expanded')).toBe('false')
    setLint([single('k1')])
    expect(heading().getAttribute('aria-expanded')).toBe('true')
    click(heading())
    expect(heading().getAttribute('aria-expanded')).toBe('false')
    expect(cards()).toHaveLength(0)
    click(heading())
    expect(cards()).toHaveLength(1)
  })

  it('AC-11: after a fix the focus is on the next finding, and on the heading when none is left', async () => {
    render()
    const [a, b] = [single('k1'), single('k2')]
    setLint([a, b])
    next = [b]
    act(() => cards()[0].querySelector('button').focus())
    click(cards()[0].querySelector('button'))
    await settle()
    expect(cards()).toHaveLength(1)
    expect(cards()[0].contains(document.activeElement)).toBe(true)
    next = []
    click(cards()[0].querySelector('button'))
    await settle()
    expect(cards()).toHaveLength(0)
    expect(document.activeElement).toBe(heading())
  })

  it('AC-11: opening a preview moves the focus to its heading, Escape returns it to the button and the panel stays open', async () => {
    render()
    setLint([F('k1', { action: action('k1', { asset: { ...asset, choices: [{ ...asset, id: 'd', libraryName: 'Zeta' }] } }) })])
    const fixButton = cards()[0].querySelector('button')
    click(fixButton)
    await settle()
    expect(document.activeElement.tagName).toBe('H4')
    act(() => { document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
    await frame()
    expect(panel.querySelector('[data-testid="fix-preview"]')).toBeNull()
    expect(document.activeElement).toBe(fixButton)
    expect(panel.querySelector('section')).not.toBeNull()
  })

  it('AC-11: the result of a fix is in a status region of the panel', async () => {
    render()
    setLint([single('k1')])
    click(cards()[0].querySelector('button'))
    await settle()
    expect(panel.querySelector('[role="status"]').textContent).toContain('Linked 1 layer.')
  })

  it('AC-11 (FR-3.13): the fix buttons of the section have the accessible names of Page check', () => {
    render()
    renderList()
    setLint([F('k1'), F('k2'), single('k3')])
    const names = (el) => [...el.querySelectorAll('li button[aria-label]')].map((b) => b.getAttribute('aria-label'))
    expect(names(panel).length).toBeGreaterThan(0)
    expect(names(panel)).toEqual(names(list))
  })
})
