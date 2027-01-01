// SRS-15 AC-6, AC-20: the beauty check row and its list (FR-5, FR-7.1, FR-22.2, NFR-6).
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { atom } from 'nanostores'
import { ClientQueryType } from '@/types/types'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

vi.mock('@/stores/conversationActionsStore', () => ({ sendUserMessage: vi.fn() }))
vi.mock('@/stores/activeConversationStore', () => ({
  $activeConversationFull: atom({ id: 'conv' }), getActiveConversationId: () => 'conv', $activeConversationId: atom('conv'),
  $activeConversationMessages: atom([]), setReviewClaimer: () => {}, patchMessageReviews: () => {},
}))

const store = await import('@/stores/beautyLintStore')
const settings = await import('@/stores/settingsStore')
const { setOld, setAll, setType, setSwitch } = await import('@/stores/__tests__/guardrailsTestKit')
const { breakerRow, pairRow, runOf, judged } = await import('@/utils/__tests__/judgeBlockFixtures')
const { emptyGuardrailsV2, withLevelSwitch, withTypeOn } = await import('@/utils/guardrailSettings')
const { $streamingMessage } = await import('@/stores/streamingMessageStore')
const { sendUserMessage } = await import('@/stores/conversationActionsStore')
const { $draftRequest } = await import('@/stores/messageDraftStore')
const { $activeConversationMessages } = await import('@/stores/activeConversationStore')
const R = await import('@/stores/aiReviewStore')
const { default: BeautyRow } = await import('../BeautyRow')
const { default: Footer } = await import('../Footer')

const F = (key, over = {}) => ({
  key, rule: 'B-1', level: 'warning', shapes: [{ id: `s-${key}`, name: 'Buy' }], container: { id: `c-${key}`, name: 'Button' },
  owner: { id: 'u1', name: 'Pricing', role: 'section', path: ['Home', 'Pricing', 'Button'] }, measured: {}, excess: 1,
  message: '"Buy" is 4 px right of centre in "Button"', fix: { text: 'Move it 4 px left' }, ...over,
})
const U = (over = {}) => ({ id: 'u1', name: 'Pricing', role: 'section', path: ['Home', 'Pricing'], pathIds: ['p', 'u1'], parentId: null, depth: 1, inScope: true, scores: {}, ...over })
const result = (findings, over = {}) => ({
  requestId: 'r', at: 1, signature: String(Math.random()), scope: { kind: 'page', pageId: 'p', pageName: 'Home', shapeIds: [] }, checked: 10, findings,
  units: [U()], truncated: false, dropped: 0, rules: ['B-1'], ...over,
})
const setLint = (findings, over = {}, lintOver = {}) => act(() => {
  store.$beautyLint.set({ status: 'idle', result: result(findings, over), old: false, notice: null, ...lintOver })
})

let container
let root
const render = (ui = <BeautyRow />) => act(() => root.render(ui))
const row = () => container.querySelector('[data-testid="beauty-row"]')
const q = (sel) => container.querySelector(sel)
const byText = (text, tag = 'button') => [...container.querySelectorAll(tag)].find((b) => b.textContent.trim() === text)
const click = (el) => act(() => { el.click() })

beforeEach(() => {
  store.__resetBeautyLint()
  R.__resetAiReviews()
  $activeConversationMessages.set([])
  setOld(settings)
  $streamingMessage.set(null)
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})
// nanostores unmounts a persistent store 1 s after its last read; let that happen before jsdom is torn down
afterAll(() => new Promise((r) => setTimeout(r, 1100)))
afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

describe('SRS-15 AC-6 the row (FR-5.1, FR-5.5, FR-6.6)', () => {
  it('SRS-15 AC-6 FR-5.1, SRS-24 AC-41: each row state', () => {
    const lintState = (over) => act(() => store.$beautyLint.set({ status: 'idle', result: null, old: false, notice: null, scope: 'page', ...over }))
    render()
    expect(row().textContent).toBe('Page check: checking this page\u2026') // no result yet, and no page name
    act(() => store.$beautyPage.set({ pageId: 'p', name: 'Home' }))
    lintState({ status: 'checking' })
    expect(row().textContent).toBe('Page check: checking Home\u2026')
    lintState({ status: 'checking', scope: 'selection' })
    expect(row().textContent).toBe('Page check: checking your selection\u2026')
    lintState({ status: 'waiting' })
    expect(row().textContent).toBe('Page check: starts when the agent finishes')
    lintState({ status: 'failed' })
    expect(row().textContent).toBe('Page check did not finish on HomeTry again')
    lintState({ status: 'failed', scope: 'selection' })
    expect(row().textContent).toBe('Page check did not finish on your selectionTry again')
    setLint([])
    expect(row().textContent).toBe('Page check: no findings on Home. Missing parts are not checked.Check again')
    setLint([], { scope: { kind: 'selection', pageId: 'p', pageName: 'Home', shapeIds: ['a'] } })
    expect(row().textContent).toBe('Page check: no findings in your selection. Missing parts are not checked.Check again')
    setLint([F('k1'), F('k2'), F('k3', { level: 'hint', rule: 'B-6' })])
    expect(byText('Page check: 2 warnings, 1 hint on Home')).toBeTruthy()
    setLint([F('k1')])
    expect(byText('Page check: 1 warning on Home')).toBeTruthy() // the parts that are zero are left out
    setLint([F('k1')], { scope: { kind: 'selection', pageId: 'p', pageName: 'Home', shapeIds: ['a'] } })
    expect(byText('Page check: 1 warning in your selection only')).toBeTruthy()
    setLint([F('k1')], {}, { status: 'failed', old: true })
    expect(row().textContent).toContain('Page check did not finish on Home')
    expect(byText('Try again')).toBeTruthy()
    expect(byText('Page check: 1 warning on Home')).toBeTruthy()
  })

  it('SRS-15 AC-6 FR-5.5: when a turn starts with the list open, the row button stays as a focus target; "<n> ignored" is shown before Show ignored', () => {
    setLint([F('k1')])
    render()
    click(q('button[aria-controls="beauty-list"]'))
    act(() => store.$beautyLint.set({ ...store.$beautyLint.get(), status: 'waiting' }))
    expect(row().textContent).toContain('Page check: starts when the agent finishes')
    expect(q('button[aria-controls="beauty-list"]')).not.toBeNull()
    expect(q('#beauty-list')).not.toBeNull()
    act(() => store.$beautyFile.set({ fileId: null, ignored: { k1: { rule: 'B-1', level: 'warning', reason: 'hide', at: 1 } }, dismissed: {}, saveFailed: false }))
    expect(container.textContent).toContain('1 ignored')
    expect(byText('Show ignored')).toBeTruthy()
  })

  it('SRS-15 AC-6 FR-5.5: no aria-live, accessible name, aria-expanded; aria-busy during a lint over a result', () => {
    setLint([F('k1'), F('k2'), F('k3', { level: 'hint', rule: 'B-6' })])
    render()
    expect(row().getAttribute('aria-live')).toBeNull()
    const b = q('button[aria-controls="beauty-list"]')
    expect(b.getAttribute('aria-label')).toBe('Page check: 2 warnings, 1 hint on Home, open the list')
    expect(b.getAttribute('aria-expanded')).toBe('false')
    setLint([F('k1')], {}, { status: 'checking' })
    expect(row().getAttribute('aria-busy')).toBe('true')
  })

  it('SRS-15 AC-6 FR-10.1: nothing is rendered with the setting off', () => {
    setLint([F('k1')])
    setAll(settings, 'show', false)
    render()
    expect(row()).toBeNull()
  })
})

describe('SRS-20 AC-5 the list follows Show me (FR-5.2)', () => {
  const open = () => click(q('button[aria-controls="beauty-list"]'))
  const keysShown = () => [...container.querySelectorAll('[data-testid="beauty-finding"]')].length

  it('SRS-20 AC-5 FR-5.2: a finding is listed iff Lint is on and its (rule, level) Show me is on', () => {
    setLint([F('k1'), F('k2', { rule: 'B-2' })])
    render(); open()
    expect(keysShown()).toBe(2)
    act(() => setSwitch(settings, 'B-2', 'warning', 'show', false))
    expect(keysShown()).toBe(1)
    // the row goes because setOld leaves Opinion off (SRS-24 FR-6.8)
    act(() => setType(settings, 'lint', false))
    expect(row()).toBeNull()
    expect(store.$beautyView.get().visible).toEqual([])
    act(() => setType(settings, 'lint', true))
    act(() => setSwitch(settings, 'B-1', 'warning', 'show', false))
    expect(store.$beautyView.get().visible.map((f) => f.key)).toEqual([])
  })

  it('SRS-20 AC-5 FR-5.2: a level section with no finding is not rendered, and there is no Issues heading without issues', () => {
    setLint([F('k1'), F('k3', { level: 'hint', rule: 'B-6' })])
    render(); open()
    expect([...container.querySelectorAll('h3')].map((h) => h.textContent)).toEqual(['Warnings (1)'])
    expect(container.textContent).not.toContain('Issues')
    setLint([F('k3', { level: 'hint', rule: 'B-6' })])
    expect(container.querySelectorAll('h3')).toHaveLength(0)
    expect(container.textContent).toContain('Show 1 hint')
  })

  it('SRS-20 AC-5 FR-5.2: the row is hidden when no lint rule has Show me on', () => {
    setLint([F('k1')])
    render()
    expect(row()).not.toBeNull()
    act(() => setAll(settings, 'show', false, { type: 'lint' }))
    expect(row()).toBeNull()
    act(() => setSwitch(settings, 'B-1', 'warning', 'show', true))
    expect(row()).not.toBeNull()
  })
})

describe('SRS-15 AC-6 the list (FR-5.2 to FR-5.4)', () => {
  const open = () => click(q('button[aria-controls="beauty-list"]'))

  it('SRS-15 AC-6 FR-5.3: warnings and hints under separate headings with hidden words; hints collapsed until opened', () => {
    setLint([F('k1'), F('k2', { level: 'hint', rule: 'B-8' })])
    render(); open()
    const headings = [...container.querySelectorAll('h3')].map((h) => h.textContent)
    expect(headings).toEqual(['Warnings (1)'])
    expect(container.querySelector('[role="dialog"]').getAttribute('aria-label')).toBe('Page check')
    expect(q('h2').textContent).toBe('Page check: Home')
    expect(container.textContent).toContain('Warning')
    click(byText('Show 1 hint'))
    expect([...container.querySelectorAll('h3')].map((h) => h.textContent)).toEqual(['Warnings (1)', 'Hints (1)'])
    expect(container.textContent).toContain('Colour harmony')
    expect(q('[data-testid="page-scope"]').textContent).toBe('Covers everything on this page. Measured by code, not AI, and updated after every change.')
  })

  it('SRS-15 AC-6 FR-5.4: 23 warnings show 20 and "and 3 more"; the 4,000-shape note', () => {
    setLint(Array.from({ length: 23 }, (_, i) => F(`k${i}`)), { truncated: true, truncatedReason: 'cap' })
    render(); open()
    // SRS-24 FR-11.4: 23 places of one rule are one row; the 20 limit is of rows, seen on a section that lists singles
    expect(container.querySelectorAll('[data-testid="beauty-group"]')).toHaveLength(1)
    expect(q('h3').textContent).toBe('Warnings (23)')
    act(() => store.$beautyFile.set({ fileId: null, ignored: {}, dismissed: Object.fromEntries(Array.from({ length: 23 }, (_, i) => [`k${i}`, { rule: 'B-1', level: 'warning', reason: 'x', agentId: 'drawer', at: 1 }])), saveFailed: false }))
    click(byText('Dismissed by the agent (23)'))
    expect(container.querySelectorAll('[data-testid="beauty-finding"]')).toHaveLength(20)
    expect(container.textContent).toContain('and 3 more')
    expect(q('[data-testid="page-scope"]').textContent).toBe('Covers the first 4,000 shapes on this page. Measured by code, not AI, and updated after every change.')
    expect(container.textContent).toContain('Select a board to check the rest.')
  })

  it('SRS-24 AC-41 FR-11.3: the scope line says what was covered, and never "everything" after a cut-off check', () => {
    const selection = { kind: 'selection', pageId: 'p', pageName: 'Home', shapeIds: ['a'] }
    setLint([F('k1')])
    render()
    click(q('button[aria-controls="beauty-list"]'))
    const line = (over) => {
      setLint([F('k1')], over)
      return q('[data-testid="page-scope"]').textContent.replace(' Measured by code, not AI, and updated after every change.', '')
    }
    expect(line({ truncated: true, truncatedReason: 'cap', scope: selection, selectionTotal: 1 })).toBe('Covers the first 4,000 shapes in your selection.')
    expect(line({ truncated: true, truncatedReason: 'time' })).toBe('Covers part of this page: the check stopped early to stay fast.')
    expect(container.textContent).toContain('Select a board to check the rest.')
    expect(line({ truncated: true, truncatedReason: 'time', scope: selection, selectionTotal: 1 })).toBe('Covers part of your selection: the check stopped early to stay fast.')
    expect(line({ scope: selection, selectionTotal: 51 })).toBe('Covers the first 50 items of your selection only.')
    expect(line({ scope: selection, selectionTotal: 3 })).toBe('Covers your selection only.')
    expect(line({ dropped: 4 })).toBe('Covers this page: 4 more findings are not listed.')
    expect(line({})).toBe('Covers everything on this page.')
  })

  it('SRS-15 AC-6 FR-5.3: Show sends FOCUS_SHAPES with the finding ids', async () => {
    const send = vi.fn(async () => ({ success: true }))
    store.__setBeautyTransport(send)
    setLint([F('k1')])
    render(); open()
    await act(async () => { q('button[aria-label="Show Off centre in Penpot"]').click() })
    expect(send).toHaveBeenCalledWith(ClientQueryType.FOCUS_SHAPES, expect.objectContaining({ shapeIds: ['s-k1', 'c-k1'], fromPanel: true }))
  })

  it('SRS-15 AC-7 FR-7.1: Ignore asks why; each reason hides the item; Show ignored and Restore bring it back; Escape in the group only cancels it', () => {
    setLint([F('k1'), F('k2', { rule: 'B-2' })]) // two rules: two single cards
    render(); open()
    click(container.querySelector('[data-testid="beauty-finding"] button:nth-of-type(2)'))
    const group = q('[role="group"][aria-label="Why ignore this finding?"]')
    expect(group).toBeTruthy()
    act(() => { group.querySelector('button').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
    expect(q('[role="group"][aria-label="Why ignore this finding?"]')).toBeNull()
    expect(q('[role="dialog"]')).not.toBeNull() // the list stays open
    click(container.querySelector('[data-testid="beauty-finding"] button:nth-of-type(2)'))
    click(byText('Not a problem'))
    expect(container.querySelectorAll('[data-testid="beauty-finding"]')).toHaveLength(1)
    expect(Object.values(store.$beautyFile.get().ignored)[0].reason).toBe('not-a-problem')
    click(byText('Show ignored'))
    expect(container.textContent).toContain('Not a problem')
    click(byText('Restore'))
    expect(container.querySelectorAll('[data-testid="beauty-finding"]')).toHaveLength(2)
  })

  it('SRS-15 AC-6 FR-6.6: the failure state keeps the old list marked "Old result"', () => {
    setLint([F('k1')], {}, { status: 'failed', old: true })
    render(); open()
    expect(container.textContent).toContain('Old result')
    expect(container.querySelectorAll('[data-testid="beauty-finding"]')).toHaveLength(1)
  })

  it('SRS-15 AC-6 FR-5.5: Escape closes the list and focus returns to the row button; a click outside closes it', () => {
    setLint([F('k1')])
    render(); open()
    expect(q('#beauty-list')).not.toBeNull()
    act(() => { q('#beauty-list').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
    expect(q('#beauty-list')).toBeNull()
    expect(document.activeElement).toBe(q('button[aria-controls="beauty-list"]'))
    open()
    act(() => { document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })) })
    expect(q('#beauty-list')).toBeNull()
  })

  it('SRS-15 AC-6 FR-5.2a: By unit is a switch; the tree shows own and inner counts, hides empty units, opens with ArrowRight', () => {
    const units = [U(), U({ id: 'u2', name: 'Card', parentId: 'u1', pathIds: ['p', 'u1', 'u2'] }), U({ id: 'u3', name: 'Empty', parentId: 'u1' })]
    setLint([F('k1'), F('k2', { owner: { id: 'u2', name: 'Card', path: ['Home', 'Card'] } })], { units })
    render(); open()
    const sw = byText('By unit', 'label').querySelector('input')
    expect(sw.getAttribute('role')).toBe('switch')
    click(sw)
    const items = [...container.querySelectorAll('[role="treeitem"]')]
    expect(items.map((i) => i.textContent)).toEqual(['Pricing: 1 warning, 1 more inside', 'Card: 1 warning'])
    expect(items[0].getAttribute('aria-expanded')).toBe('true')
    act(() => { items[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })) })
    expect(container.querySelectorAll('[role="treeitem"]')).toHaveLength(1)
    act(() => { container.querySelector('[role="treeitem"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })) })
    expect(container.querySelectorAll('[role="treeitem"]')).toHaveLength(2)
  })

  it('SRS-15 AC-6 FR-5.7: no Analyse button without an analyser; one per unit with it; a click renders the report', async () => {
    setLint([F('k1')])
    render(); open()
    click(byText('By unit', 'label').querySelector('input'))
    expect(byText('Analyse')).toBeUndefined()
    store.setBoardAnalyser(async () => ({ values: [{ id: 'c', label: 'Contrast', value: '2.1', range: '4.5 to 21', ok: false }] }))
    await act(async () => {})
    await act(async () => { byText('Analyse').click() })
    expect(q('[data-testid="beauty-report"]').textContent).toContain('Contrast: 2.1 (4.5 to 21) Outside the usual range')
  })

  it('SRS-15 AC-6 FR-5.7: the page unit has no Analyse button', async () => {
    setLint([F('k1', { owner: { id: 'pg', name: 'Home', role: 'page', path: ['Home'] } })], { units: [U({ id: 'pg', name: 'Home', role: 'page', path: ['Home'], pathIds: ['pg'] })] })
    store.setBoardAnalyser(async () => ({ values: [] }))
    render(); open()
    click(byText('By unit', 'label').querySelector('input'))
    expect(container.textContent).toContain('Home')
    expect(byText('Analyse')).toBeUndefined()
  })

  it('SRS-15 AC-20 FR-22.2: dismissed findings show with the reason and Restore puts them back under Warnings', () => {
    setLint([F('k1')])
    act(() => store.$beautyFile.set({ fileId: null, ignored: {}, dismissed: { k1: { rule: 'B-1', level: 'warning', reason: 'on purpose', agentId: 'drawer', at: 1 } }, saveFailed: false }))
    render()
    expect(byText('Page check: no findings on Home. Missing parts are not checked.')).toBeTruthy()
    open()
    click(byText('Dismissed by the agent (1)'))
    expect(container.textContent).toContain('Reason: on purpose')
    click(byText('Restore'))
    expect(container.querySelectorAll('h3')[0].textContent).toBe('Warnings (1)')
  })
})

describe('SRS-15 AC-6 FR-5.6 Ask the agent to fix these', () => {
  const footerWithDraft = async () => {
    await act(async () => root.render(<Footer />))
  }

  it('SRS-15 AC-6 FR-5.6: the message box gets the warnings with their ids, keeps existing text, and nothing is sent', async () => {
    setLint([F('k1'), F('k2', { level: 'hint', rule: 'B-8' })])
    await footerWithDraft()
    const ta = q('textarea')
    const setValue = (v) => {
      const d = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')
      d.set.call(ta, v)
      ta.dispatchEvent(new Event('input', { bubbles: true }))
    }
    act(() => setValue('hello'))
    click(q('button[aria-controls="beauty-list"]'))
    click(byText('Ask the agent to fix this one'))
    expect(ta.value.startsWith('hello\n\nFix these Page check warnings:')).toBe(true)
    expect(ta.value).toContain('"Buy" (id s-k1), "Button" (id c-k1)')
    expect(ta.value).not.toContain('Colour harmony')
    expect(sendUserMessage).not.toHaveBeenCalled()
    expect($draftRequest.get()).toBeNull()
    expect(q('#beauty-list')).toBeNull()
    expect(document.activeElement).toBe(ta)
  })

  it('SRS-24 AC-45 FR-11.7: the button names the number; over 20 it says the first 20', () => {
    setLint([F('k1'), F('k2')])
    render()
    click(q('button[aria-controls="beauty-list"]'))
    expect(byText('Ask the agent to fix these 2')).toBeTruthy()
    setLint(Array.from({ length: 23 }, (_, i) => F(`k${i}`)))
    click(byText('Ask the agent to fix the first 20'))
    expect($draftRequest.get().text.split('\n')).toHaveLength(21)
    $draftRequest.set(null)
  })

  it('SRS-15 AC-6 FR-5.6: the button is aria-disabled during a turn and does nothing', async () => {
    setLint([F('k1')])
    await footerWithDraft()
    click(q('button[aria-controls="beauty-list"]'))
    act(() => $streamingMessage.set({ isStreaming: true }))
    const b = byText('Ask the agent to fix this one')
    expect(b.getAttribute('aria-disabled')).toBe('true')
    click(b)
    expect($draftRequest.get()).toBeNull()
  })
})

describe('SRS-24 AC-14 the card of a lint finding without a run (FR-6.1 to FR-6.4)', () => {
  const card = (finding) => {
    setLint([finding])
    render()
    click(q('button[aria-controls="beauty-list"]'))
    if (finding.level === 'hint') click(byText('Show 1 hint'))
    return q('[data-testid="beauty-finding"]')
  }

  it('SRS-24 AC-14 FR-6.1 NFR-6: the parts are text in this order: name, level, path, what, why it matters, try, source', () => {
    const parts = [...card(F('k1')).children].map((el) => el.textContent)
    expect(parts).toEqual([
      'Off centreWarning',
      'Home \u203a Pricing \u203a Button',
      'What: "Buy" is 4 px right of centre in "Button".',
      'Why it matters: It looks like a mistake, most of all in buttons and icons.',
      'Try: Move it 4 px left.',
      'Source: Measured',
      'ShowIgnore',
    ])
  })

  it('SRS-24 AC-14 FR-6.3: why it matters is visible text, not a tooltip, and nothing is said about impact', () => {
    const c = card(F('k1'))
    const why = [...c.querySelectorAll('p')].find((p) => p.textContent.startsWith('Why it matters:'))
    expect(why.className).not.toContain('visuallyHidden')
    expect(why.querySelector('[class*="visuallyHidden"]')).toBeNull()
    expect(c.querySelectorAll('[title]')).toHaveLength(1) // the path only
    expect(c.textContent).not.toMatch(/impact|undefined/i)
  })

  it('SRS-24 AC-14 FR-6.1: the variant has its own effect and name; without a fix there is no Try', () => {
    const c = card(F('k1', { rule: 'B-5', level: 'hint', measured: { cpl: 92, lines: 4 }, fix: null }))
    expect(c.textContent).toContain('Line length')
    expect(c.textContent).toContain('The eye loses its place between lines that are too long or too short.')
    expect(c.textContent).not.toContain('Try:')
  })
})

describe('SRS-24 AC-47 the line and the list hold measured findings only', () => {
  const open = () => click(q('button[aria-controls="beauty-list"]'))
  const cards = () => [...container.querySelectorAll('[data-testid="beauty-finding"]')]
  const record = (over = {}) => act(() => {
    store.recordOpinionRun({
      run: runOf({ pairs: [pairRow('structure', 0.2, 0.9)], ...over }), screen: { id: 'u1', name: 'Pricing' }, pageId: 'p', fingerprint: 'fp1', startedAt: Date.now(),
    })
  })
  const set = (fn) => act(() => settings.$guardrailsV2.set(fn(settings.$guardrailsV2.get())))

  beforeEach(() => {
    store.__reloadBeautyFile('f24row')
    act(() => settings.$guardrailsV2.set(emptyGuardrailsV2()))
  })

  it('SRS-24 AC-47: with Opinion findings recorded, the line, the list, its counts and By unit hold none of them; a confirmed hint is one Warning', () => {
    setLint([F('k9', { rule: 'B-7', level: 'hint' })])
    record({ entries: [judged({ rule: 'B-7', level: 'hint', over: { key: 'k9' } })], breakers: [breakerRow('clash', 0.9)] })
    render()
    expect(byText('Page check: 1 warning on Home')).toBeTruthy()
    open()
    expect([...container.querySelectorAll('h3')].map((h) => h.textContent)).toEqual(['Warnings (1)'])
    expect(cards()).toHaveLength(1)
    expect(cards()[0].textContent).toContain('Source: Measured. An AI review noticed it too.')
    expect(container.textContent).not.toMatch(/Unclear structure|Colours clash/)
    click(q('input[role="switch"]'))
    expect(q('[role="tree"]')).not.toBeNull()
    expect(container.textContent).not.toMatch(/Unclear structure|Colours clash|Opinion/)
  })

  it('SRS-24 AC-15: Check again only lints', async () => {
    const runner = vi.fn(async (req) => ({ ...result([]), requestId: req.requestId }))
    store.setLintRunner(runner)
    setLint([F('k1')])
    record()
    const before = store.$opinionList.get().items
    render(); open()
    await act(async () => { byText('Check again').click() })
    expect(runner).toHaveBeenCalledTimes(1)
    expect(Object.keys(store.$opinionList.get().items)).toEqual(Object.keys(before))
  })

  it('SRS-24 AC-15 FR-6.7: the card of a confirmed hint has the word and the icon of a Warning', () => {
    setLint([['k1', 'B-7', 'hint'], ['k2', 'B-4', 'warning'], ['k3', 'B-7', 'hint']].map(([k, rule, level]) => F(k, { rule, level, message: `message ${k}` })))
    set((v2) => withLevelSwitch(v2, 'B-7', 'hint', 'show', true))
    record({ entries: [judged({ rule: 'B-7', level: 'hint', over: { key: 'k1' } })] })
    render(); open()
    click(byText('Show 1 hint'))
    const [confirmedCard, warningCard, hintCard] = ['k1', 'k2', 'k3'].map((k) => cards().find((c) => c.textContent.includes(`message ${k}`)))
    const icon = (c) => c.querySelector('svg').innerHTML
    expect(confirmedCard.querySelector('svg ~ span:last-of-type').textContent).toBe('Warning')
    expect(icon(confirmedCard)).toBe(icon(warningCard))
    expect(icon(confirmedCard)).not.toBe(icon(hintCard))
  })

  it('SRS-24 AC-47: with Lint off there is no row, also with Opinion findings', () => {
    set((v2) => withTypeOn(v2, 'lint', false))
    render()
    expect(row()).toBeNull()
    record()
    expect(row()).toBeNull()
  })

  it('SRS-24 AC-16: with every Show me of Opinion off and Lint off there is no row', () => {
    render()
    act(() => setAll(settings, 'show', false, { type: 'opinion' }))
    set((v2) => withTypeOn(v2, 'lint', false))
    expect(row()).toBeNull()
  })

  it('SRS-24 AC-47: the box lists the latest reviews with open findings; it makes the list openable with no result; Show in chat closes the list', () => {
    const item = (question, level = 'warning') => ({
      rule: `J:${question}`, question, outcome: 'perceptual', level, key: `j${question}`, ignoreKey: `J:${question}@u1`, at: 1,
    })
    const review = (id, items) => ({
      id, auto: false, session: R.REVIEW_SESSION, epoch: store.$designWatch.get().epoch, fileId: 'f24row', pageId: 'p', screenId: 'u1',
      screenName: 'B Competing buttons', startedAt: 1, pictureAt: Date.now(), cut: false, status: 'finished', failure: null, reason: null, notJudged: false, items,
    })
    render()
    expect(q('button[aria-controls="beauty-list"]')).toBeNull()
    act(() => $activeConversationMessages.set([{ id: 'm1', aiReviews: [review('old', [item('clash')]), review('new', [item('structure'), item('colour'), item('craft', 'hint')])] }]))
    open()
    expect(q('[data-testid="page-scope"]').textContent).toBe('Nothing is measured on this page yet.')
    const box = q('[data-testid="ai-box"]')
    expect(box.querySelector('h3').textContent).toBe('Not included here: AI reviews')
    expect(box.querySelector('p').textContent).toBe('Each AI review covers one screen and stays in the chat. 1 screen has 2 open findings.')
    expect(box.querySelectorAll('li')).toHaveLength(1)
    expect(box.querySelector('li span').textContent).toMatch(/^B Competing buttons, \d{1,2}:\d{2}\s[AP]M$/)
    const show = byText('Show in chat')
    expect(show.getAttribute('aria-label')).toBe('Show the AI review of B Competing buttons in the chat')
    click(show)
    expect(q('#beauty-list')).toBeNull()
    expect(R.$reviewFocus.get().id).toBe('new')
    expect(R.$reviewToggles.get().new).toBe(true)
    expect($draftRequest.get()).toBeNull()
    // findings that are ignored are no longer open
    act(() => {
      for (const id of ['structure', 'colour']) {
        store.ignoreFinding({ key: `j${id}`, ignoreKey: `J:${id}@u1`, rule: `J:${id}`, level: 'warning', opinion: true, owner: { name: 'B' } }, 'hide')
      }
    })
    expect(q('button[aria-controls="beauty-list"]')).toBeNull()
  })
})

describe('SRS-24 AC-14 the card of a lint finding with an impact (FR-6.1, FR-6.4)', () => {
  const kept = (level) => act(() => {
    store.recordOpinionRun({
      run: { status: 'done', breakers: [], pairs: [], findings: [], impacts: [{ unitId: 'u1', rule: 'B-1', subject: 'B-1', answered: true, level, keys: ['k1'] }] },
      screen: { id: 'u1', name: 'Pricing' }, pageId: 'p', fingerprint: 'fp1', startedAt: Date.now(),
    })
  })
  const show = () => {
    store.__reloadBeautyFile('f24impact')
    act(() => settings.$guardrailsV2.set(emptyGuardrailsV2()))
    setLint([F('k1')])
    render()
  }
  const card = () => {
    click(q('button[aria-controls="beauty-list"]'))
    return q('[data-testid="beauty-finding"]')
  }

  it('SRS-24 AC-14: the impact stands between why it matters and try, in words, with no number', () => {
    show()
    kept('high')
    expect([...card().children].map((el) => el.textContent)).toEqual([
      'Off centreWarning',
      'Home \u203a Pricing \u203a Button',
      'What: "Buy" is 4 px right of centre in "Button".',
      'Why it matters: It looks like a mistake, most of all in buttons and icons.',
      'Impact: High, one of the first things you see.',
      'Try: Move it 4 px left.',
      'Source: Measured',
      'ShowIgnore',
    ])
  })

  it('SRS-24 AC-14 FR-4.8: without a known impact nothing is said', () => {
    show()
    kept(null)
    expect(card().textContent).not.toContain('Impact')
  })

  it('SRS-24 AC-19: the draft of "Ask the agent to fix these" holds the impact', () => {
    show()
    kept('low')
    card()
    click(byText('Ask the agent to fix this one'))
    expect($draftRequest.get().text).toContain(' Impact: Low. Shapes:')
  })
})

describe('SRS-24 AC-48 groups of Page check in the list (FR-11.4, FR-11.7)', () => {
  const open = () => click(q('button[aria-controls="beauty-list"]'))
  const groups = () => [...container.querySelectorAll('[data-testid="beauty-group"]')]
  const cards = () => [...container.querySelectorAll('[data-testid="beauty-finding"]')]
  const many = (n, over = {}) => Array.from({ length: n }, (_, i) => F(`k${i}`, typeof over === 'function' ? over(i) : over))
  const headings = () => [...container.querySelectorAll('h3')].map((h) => h.textContent)
  const frame = () => act(() => new Promise((r) => requestAnimationFrame(() => r())))
  const inList = () => q('#beauty-list').contains(document.activeElement)
  const list = (findings) => { setLint(findings); render(); open() }
  const ignoreAll = (choice = 'Not a problem') => {
    click([...groups()[0].querySelectorAll('button')].find((b) => b.textContent === 'Ignore'))
    click(byText(choice))
  }

  it('SRS-24 AC-48: 12 findings of one rule are one group "Off centre, 12 places", and the row and the heading count 12', () => {
    list(many(12, (i) => ({ measured: { offset: 2 + (i % 5) } })))
    expect(byText('Page check: 12 warnings on Home')).toBeTruthy()
    expect(headings()).toEqual(['Warnings (12)'])
    expect(groups()).toHaveLength(1)
    expect(cards()).toHaveLength(0)
    expect([...groups()[0].querySelectorAll(':scope > div:first-child > span')].map((s) => s.textContent)).toEqual(['Off centre, 12 places', 'Warning'])
    expect([...groups()[0].querySelectorAll('p')].map((p) => p.textContent)).toEqual([
      'What: Content sits slightly off the centre of its box. Distance from the centre: from 2 px to 6 px.',
      'Why it matters: It looks like a mistake, most of all in buttons and icons.',
      'Try: Move it 4 px left.',
      'Source: Measured',
    ])
  })

  it('SRS-24 FR-11.4: a group of one is the card of today', () => {
    list([F('k1')])
    expect(groups()).toHaveLength(0)
    expect(cards()).toHaveLength(1)
  })

  it('SRS-24 FR-11.4: the group opens to its places with a button that has aria-expanded, each with Show and Ignore', () => {
    list(many(12))
    const toggle = byText('List the 12 places')
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    click(toggle)
    expect(byText('Hide the places').getAttribute('aria-expanded')).toBe('true')
    expect(document.getElementById(toggle.getAttribute('aria-controls')).children).toHaveLength(12)
    expect(cards()).toHaveLength(12)
    for (const c of cards()) expect([...c.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Show', 'Ignore'])
  })

  it('SRS-24 FR-11.4: "Show all 12 places" sends one request with every shape', async () => {
    const send = vi.fn(async () => ({ success: true }))
    store.__setBeautyTransport(send)
    list(many(12))
    const show = byText('Show all 12 places')
    expect(show.getAttribute('aria-label')).toBe('Show all 12 places of Off centre in Penpot')
    await act(async () => { show.click() })
    expect(send).toHaveBeenCalledTimes(1)
    expect(send.mock.calls[0][1].shapeIds).toHaveLength(24)
  })

  it('SRS-24 AC-48: Ignore on a group asks the two reasons, removes the group, and the focus stays in the list', async () => {
    list([...many(12), F('z1', { rule: 'B-2' })])
    click([...groups()[0].querySelectorAll('button')].find((b) => b.textContent === 'Ignore'))
    const choice = q('[role="group"][aria-label="Why ignore these places?"]')
    expect([...choice.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Not a problem', 'Hide for now', 'Cancel'])
    expect(document.activeElement).toBe(choice.querySelector('button'))
    act(() => { choice.querySelector('button').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
    expect(q('#beauty-list')).not.toBeNull()
    ignoreAll()
    await frame()
    expect(groups()).toHaveLength(0)
    expect(cards()).toHaveLength(1)
    expect(document.activeElement).toBe(cards()[0]) // the next item itself, not one of its buttons
    expect(Object.keys(store.$beautyFile.get().ignored)).toHaveLength(12)
  })

  it('SRS-24 AC-48: with nothing left after Ignore on a group the focus goes to "Check again"', async () => {
    list(many(3))
    ignoreAll('Hide for now')
    await frame()
    expect(inList()).toBe(true)
    expect(document.activeElement.textContent).toBe('Check again')
  })

  it('SRS-24 FR-11.4: the Ignored section shows the group with "Restore all 12 places"; "Dismissed by the agent" and By unit stay single', async () => {
    list(many(12))
    ignoreAll()
    click(byText('Show ignored'))
    expect(groups()).toHaveLength(1)
    expect(groups()[0].textContent).toContain('Not a problem')
    expect([...groups()[0].querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Restore all 12 places', 'List the 12 places'])
    click(byText('Restore all 12 places'))
    await frame()
    expect(headings()).toEqual(['Warnings (12)'])
    expect(inList()).toBe(true)
    act(() => store.$beautyFile.set({ fileId: null, ignored: {}, dismissed: Object.fromEntries(['k0', 'k1'].map((k) => [k, { rule: 'B-1', level: 'warning', reason: 'x', agentId: 'drawer', at: 1 }])), saveFailed: false }))
    click(byText('Dismissed by the agent (2)'))
    expect(groups()).toHaveLength(1) // the open ones only
    expect(cards()).toHaveLength(2)
    click(q('input[role="switch"]'))
    expect(groups()).toHaveLength(0)
  })

  it('SRS-24 FR-11.4: the limit of 20 limits rows: 25 places in 2 groups show 2 rows and no "more"; 21 rules show 20 rows and "and 1 more"', () => {
    list(many(25, (i) => (i % 2 ? { rule: 'B-2' } : {})))
    expect(groups()).toHaveLength(2)
    expect(container.textContent).not.toMatch(/and \d+ more/)
    // ignored findings are listed whatever their rule is, so 21 rows can be made
    const rules = Array.from({ length: 21 }, (_, i) => `X-${i}`)
    const found = [...rules, 'X-20'].map((rule, i) => F(`x${i}`, { rule }))
    setLint(found)
    act(() => store.$beautyFile.set({ fileId: null, ignored: Object.fromEntries(found.map((f) => [f.key, { rule: f.rule, level: 'warning', reason: 'hide', at: 1 }])), dismissed: {}, saveFailed: false }))
    click(byText('Show ignored'))
    expect(headings()).toContain('Ignored (22)')
    expect(cards()).toHaveLength(20)
    expect(container.textContent).toContain('and 2 more') // the places of the row not shown
  })

  it('SRS-24 FR-11.4: an open group stays open after a re-check', () => {
    list(many(3))
    click(byText('List the 3 places'))
    setLint(many(4))
    expect(byText('Hide the places')).toBeTruthy()
    expect(cards()).toHaveLength(4)
  })

  it('SRS-24 FR-11.7: the request holds the first 20 places in the order of the grouped list', () => {
    list(many(23, (i) => (i % 2 ? { rule: 'B-2', message: `second ${i};` } : { message: `first ${i};` })))
    click(byText('Ask the agent to fix the first 20'))
    const said = $draftRequest.get().text.split('\n').slice(1).map((l) => l.match(/(first|second) \d+/)[0])
    const even = Array.from({ length: 12 }, (_, i) => `first ${2 * i}`)
    const odd = Array.from({ length: 8 }, (_, i) => `second ${2 * i + 1}`)
    expect(said).toEqual([...even, ...odd])
    $draftRequest.set(null)
  })

  it('SRS-24 FR-11.4: ignoring one place of an open group keeps the focus in the list', async () => {
    list(many(3))
    click(byText('List the 3 places'))
    click([...cards()[1].querySelectorAll('button')].find((b) => b.textContent === 'Ignore'))
    click(byText('Not a problem'))
    await frame()
    expect(cards()).toHaveLength(2)
    expect(document.activeElement).toBe(cards()[1]) // the next place itself
  })
})

describe('SRS-15 a page read in part', () => {
  const PART = { truncated: true, truncatedReason: 'time' }

  it('SRS-15 FR-5.1, SRS-24 FR-11.3: a page read in part never says "no findings"; the row opens the list', () => {
    render()
    setLint([], PART)
    expect(row().textContent).toBe('Page check: only part of Home was readCheck again')
    click(q('button[aria-controls="beauty-list"]'))
    expect(q('[data-testid="page-scope"]').textContent).toContain('Covers part of this page')
    expect(q('#beauty-list').textContent).toContain('No findings in the part that was read.')
    expect(q('#beauty-list').textContent).not.toContain('No findings here.')
    setLint([F('k1')], PART)
    expect(byText('Page check: 1 warning in part of Home')).toBeTruthy()
    setLint([], { ...PART, scope: { kind: 'selection', pageId: 'p', pageName: 'Home', shapeIds: ['a'] } })
    expect(row().textContent).toContain('Page check: only part of your selection was read')
    expect(row().textContent).not.toContain('no findings')
  })

  it('SRS-15 FR-5.1: row texts carry the full text as title', () => {
    render()
    setLint([F('k1')])
    expect(q('button[aria-controls="beauty-list"]').getAttribute('title')).toBe('Page check: 1 warning on Home')
    setLint([])
    expect(byText('Page check: no findings on Home. Missing parts are not checked.', 'span').getAttribute('title')).toBe('Page check: no findings on Home. Missing parts are not checked.')
    setLint([F('k1')], {}, { status: 'waiting' })
    expect(byText('Page check: starts when the agent finishes', 'span').getAttribute('title')).toBe('Page check: starts when the agent finishes')
  })

  it('SRS-15 NFR-2: the row asks for the long read budget; lintNow keeps the short one', async () => {
    const sent = []
    store.__setBeautyTransport(async (_type, payload) => { sent.push(payload); return { success: false, message: 'no' } })
    await act(async () => { await store.checkAgain() })
    await act(async () => { await store.lintNow({ scope: 'page' }).catch(() => {}) })
    store.__setBeautyTransport()
    expect(sent[0]).toMatchObject({ row: true, readBudgetMs: 1600 })
    expect(sent[1].row).toBeUndefined()
    expect(sent[1].readBudgetMs).toBeUndefined()
  })
})

describe('SRS-24 FR-12 the Ignore buttons', () => {
  it('SRS-24 FR-12: each Ignore button names its finding', () => {
    setLint([F('k1'), F('k2', { message: '"Buy" is 2 px below centre in "Button"' }), F('k3', { rule: 'B-6', level: 'hint' })])
    render()
    click(q('button[aria-controls="beauty-list"]'))
    const ignores = () => [...container.querySelectorAll('button')].filter((b) => b.textContent === 'Ignore')
    const groupLabel = ignores().map((b) => b.getAttribute('aria-label')).find((l) => l?.startsWith('Ignore the 2 places of '))
    expect(groupLabel).toBeTruthy()
    click(byText('List the 2 places'))
    const labels = ignores().map((b) => b.getAttribute('aria-label'))
    expect(labels.length).toBeGreaterThan(1)
    expect(labels.every((l) => /^Ignore \S/.test(l ?? ''))).toBe(true)
  })
})

describe('SRS-15 FR-5.1: a list cut at the lint limit', () => {
  it('SRS-15 FR-5.1: the row and its accessible name say "N+", on the lowest kind listed', () => {
    render()
    setLint([F('k1'), F('k2')], { dropped: 5 })
    expect(byText('Page check: 2+ warnings on Home')).toBeTruthy()
    expect(row().querySelector('button[aria-controls="beauty-list"]').getAttribute('aria-label')).toBe('Page check: 2+ warnings on Home, open the list')
    setLint([F('k1'), F('k3', { level: 'hint', rule: 'B-6' })], { dropped: 5 })
    expect(byText('Page check: 1 warning, 1+ hints on Home')).toBeTruthy()
    setLint([F('k1')], { dropped: 0 })
    expect(byText('Page check: 1 warning on Home')).toBeTruthy()
  })
  it('SRS-29 FR-3.3: the message box can be found by the panel that returns the focus to it', () => {
    render(<Footer />)
    expect(container.querySelector('textarea[data-message-box]')).toBeTruthy()
  })
})

describe('SRS-15 FR-5.1: what was cut from the list', () => {
  const cut = (rule, level, n) => Array.from({ length: n }, (_, i) => ({ rule, level, key: `cut-${rule}-${i}` }))
  beforeEach(() => act(() => settings.$guardrailsV2.set(emptyGuardrailsV2())))

  it('SRS-15 FR-5.1: cut findings the list would not show give no "N+", and are not counted as not listed', () => {
    act(() => setSwitch(settings, 'B-6', 'hint', 'show', false))
    render()
    setLint([F('k1')], { dropped: 5, cut: cut('B-6', 'hint', 5) })
    expect(byText('Page check: 1 warning on Home')).toBeTruthy()
    click(q('button[aria-controls="beauty-list"]'))
    expect(q('[data-testid="page-scope"]').textContent).toContain('Covers everything on this page.')
  })

  it('SRS-15 FR-5.1: cut findings the list would show give "N+", also in a page read in part', () => {
    render()
    setLint([F('k1')], { dropped: 2, cut: cut('B-1', 'warning', 2) })
    expect(byText('Page check: 1+ warnings on Home')).toBeTruthy()
    setLint([F('k1')], { dropped: 2, cut: cut('B-1', 'warning', 2), truncated: true, truncatedReason: 'time' })
    expect(byText('Page check: 1+ warnings in part of Home')).toBeTruthy()
  })
})
