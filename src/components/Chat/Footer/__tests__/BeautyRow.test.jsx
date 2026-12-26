// SRS-15 AC-6, AC-20: the beauty check row and its list (FR-5, FR-7.1, FR-22.2, NFR-6).
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { atom } from 'nanostores'
import { ClientQueryType } from '@/types/types'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

vi.mock('@/stores/conversationActionsStore', () => ({ sendUserMessage: vi.fn() }))
vi.mock('@/stores/activeConversationStore', () => ({ $activeConversationFull: atom({ id: 'conv' }), getActiveConversationId: () => 'conv' }))

const store = await import('@/stores/beautyLintStore')
const settings = await import('@/stores/settingsStore')
const { setOld, setAll, setType, setSwitch } = await import('@/stores/__tests__/guardrailsTestKit')
const { $streamingMessage } = await import('@/stores/streamingMessageStore')
const { sendUserMessage } = await import('@/stores/conversationActionsStore')
const { $draftRequest } = await import('@/stores/messageDraftStore')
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
  setOld(settings)
  $streamingMessage.set(null)
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

describe('SRS-15 AC-6 the row (FR-5.1, FR-5.5, FR-6.6)', () => {
  it('SRS-15 AC-6 FR-5.1: each row state', () => {
    render()
    expect(row().textContent).toBe('Checking…') // no result yet, before the first lint
    act(() => store.$beautyLint.set({ status: 'checking', result: null, old: false, notice: null }))
    expect(row().textContent).toBe('Checking…')
    act(() => store.$beautyLint.set({ status: 'waiting', result: null, old: false, notice: null }))
    expect(row().textContent).toBe('Checking after the agent finishes')
    setLint([])
    expect(row().textContent).toContain('Beauty check: no findings')
    expect(byText('Check again')).toBeTruthy()
    setLint([F('k1'), F('k2'), F('k3', { level: 'hint', rule: 'B-6' })])
    expect(byText('Beauty check: 2 warnings, 1 hint')).toBeTruthy()
    setLint([F('k1')])
    expect(byText('Beauty check: 1 warning, 0 hints')).toBeTruthy()
    setLint([F('k1')], {}, { status: 'failed', old: true })
    expect(row().textContent).toContain('Beauty check failed')
    expect(byText('Check again')).toBeTruthy()
    expect(byText('Beauty check: 1 warning, 0 hints')).toBeTruthy()
  })

  it('SRS-15 AC-6 FR-5.5: when a turn starts with the list open, the row button stays as a focus target; "<n> ignored" is shown before Show ignored', () => {
    setLint([F('k1')])
    render()
    click(q('button[aria-controls="beauty-list"]'))
    act(() => store.$beautyLint.set({ ...store.$beautyLint.get(), status: 'waiting' }))
    expect(row().textContent).toContain('Checking after the agent finishes')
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
    expect(b.getAttribute('aria-label')).toBe('Beauty check, 2 warnings, 1 hint, open the list')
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
    expect(container.querySelector('[role="dialog"]').getAttribute('aria-label')).toBe('Beauty check findings')
    expect(container.textContent).toContain('Warning')
    click(byText('Show 1 hint'))
    expect([...container.querySelectorAll('h3')].map((h) => h.textContent)).toEqual(['Warnings (1)', 'Hints (1)'])
    expect(container.textContent).toContain('Colour harmony')
    expect(container.textContent).toContain('On page Home: 1 unit, 10 shapes')
  })

  it('SRS-15 AC-6 FR-5.4: 23 warnings show 20 and "and 3 more"; the 4,000-shape note', () => {
    setLint(Array.from({ length: 23 }, (_, i) => F(`k${i}`)), { truncated: true, truncatedReason: 'cap' })
    render(); open()
    expect(container.querySelectorAll('[data-testid="beauty-finding"]')).toHaveLength(20)
    expect(container.textContent).toContain('and 3 more')
    expect(container.textContent).toContain('Checked the first 4,000 shapes only. Select a board to check the rest.')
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
    setLint([F('k1'), F('k2')])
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
    expect(byText('Beauty check: no findings')).toBeTruthy()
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
    click(byText('Ask the agent to fix these'))
    expect(ta.value.startsWith('hello\n\nFix these beauty check warnings:')).toBe(true)
    expect(ta.value).toContain('"Buy" (id s-k1), "Button" (id c-k1)')
    expect(ta.value).not.toContain('Colour harmony')
    expect(sendUserMessage).not.toHaveBeenCalled()
    expect($draftRequest.get()).toBeNull()
    expect(q('#beauty-list')).toBeNull()
  })

  it('SRS-15 AC-6 FR-5.6: the button is aria-disabled during a turn and does nothing', async () => {
    setLint([F('k1')])
    await footerWithDraft()
    click(q('button[aria-controls="beauty-list"]'))
    act(() => $streamingMessage.set({ isStreaming: true }))
    const b = byText('Ask the agent to fix these')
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

  it('SRS-24 AC-14 FR-6.1 NFR-6: the parts are text in this order: level, name, path, what, why it matters, try, source', () => {
    const parts = [...card(F('k1')).children].map((el) => el.textContent)
    expect(parts).toEqual([
      'WarningOff centre',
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
