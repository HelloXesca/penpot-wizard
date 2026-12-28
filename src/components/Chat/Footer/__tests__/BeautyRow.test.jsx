// SRS-15 AC-6, AC-20: the beauty check row and its list (FR-5, FR-7.1, FR-22.2, NFR-6).
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest'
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
const { breakerRow, pairRow, runOf, judged } = await import('@/utils/__tests__/judgeBlockFixtures')
const { emptyGuardrailsV2, withLevelSwitch, withTypeOn } = await import('@/utils/guardrailSettings')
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
// nanostores unmounts a persistent store 1 s after its last read; let that happen before jsdom is torn down
afterAll(() => new Promise((r) => setTimeout(r, 1100)))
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

describe('SRS-24 AC-26, AC-32 the lines of the first look', () => {
  const lines = ['Judged as: a form.', 'No button is seen.']
  const setInfo = () => act(() => store.$opinionList.set({
    pageId: 'p', items: {}, confirmed: {}, impacts: {},
    info: { u1: { screenId: 'u1', screenName: 'Sign up', pageId: 'p', lines, at: 1 } },
  }))

  it('SRS-24 AC-32: with no finding the lines still open the list; they stand above the sections and have no button', () => {
    act(() => settings.$guardrailsV2.set(emptyGuardrailsV2()))
    setLint([])
    setInfo()
    render()
    click(q('button[aria-controls="beauty-list"]'))
    const list = q('#beauty-list')
    const shown = [...list.querySelectorAll('p')].filter((p) => p.textContent.startsWith('Sign up: '))
    expect(shown.map((p) => p.textContent)).toEqual(lines.map((l) => `Sign up: ${l}`))
    expect(shown.every((p) => !p.querySelector('button, a'))).toBe(true)
    setLint([F('k1')])
    const order = [...list.ownerDocument.querySelectorAll('#beauty-list p, #beauty-list h3')].map((e) => e.textContent)
    expect(order.indexOf('Sign up: Judged as: a form.')).toBeLessThan(order.indexOf('Warnings (1)'))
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

describe('SRS-24 AC-14 to AC-16 Opinion findings in the list (FR-6.1 to FR-6.9)', () => {
  const open = () => click(q('button[aria-controls="beauty-list"]'))
  const cards = () => [...container.querySelectorAll('[data-testid="beauty-finding"]')]
  const headings = () => [...container.querySelectorAll('h3')].map((h) => h.textContent)
  const run = (over = {}) => runOf({ pairs: [pairRow('structure', 0.2, 0.9)], ...over })
  const record = (r = run()) => act(() => {
    store.recordOpinionRun({ run: r, screen: { id: 'u1', name: 'Pricing' }, pageId: 'p', fingerprint: 'fp1', startedAt: Date.now() })
  })
  const set = (fn) => act(() => settings.$guardrailsV2.set(fn(settings.$guardrailsV2.get())))

  beforeEach(() => {
    store.__reloadBeautyFile('f24row')
    act(() => settings.$guardrailsV2.set(emptyGuardrailsV2()))
  })

  it('SRS-24 AC-14 AC-37: an Opinion Warning shows name, screen, What, Why it matters, the general Try and its source, and no number', () => {
    setLint([])
    record()
    render(); open()
    const card = cards()[0]
    expect([...card.children].map((c) => c.textContent)).toEqual([
      'WarningUnclear structure',
      'Pricing',
      'What: The layout has no clear, orderly structure, or looks too dense.',
      'Why it matters: People cannot see how the content is organised.',
      'Try: Group related parts and line the groups up.',
      'Source: Opinion, can be wrong',
      'ShowIgnore',
    ])
    expect(card.textContent).not.toMatch(/\d|J:|structure_twin/)
  })

  it('SRS-24 AC-14: an Issue has the hidden word Issue; a Hint reads "Not sure" and sits in the collapsed hints', () => {
    setLint([])
    record(runOf({ breakers: [breakerRow('clash', 0.9)], pairs: [pairRow('structure', 0.5, 0.5, 'unsureItem')] }))
    set((v2) => withLevelSwitch(v2, 'J:structure', 'hint', 'show', true))
    render()
    expect(byText('Beauty check: 1 issue, 0 warnings, 1 hint')).toBeTruthy()
    open()
    expect(headings()).toEqual(['Issues (1)'])
    expect(cards()[0].querySelector('span').textContent).toBe('Issue')
    click(byText('Show 1 hint'))
    expect(cards()[1].textContent).toContain('What: Not sure: the layout has no clear')
  })

  it('SRS-24 AC-15: Show selects the screen; Ignore moves the card to Ignored and Restore brings it back', async () => {
    const send = vi.fn(async () => ({ success: true }))
    store.__setBeautyTransport(send)
    setLint([])
    record()
    render(); open()
    await act(async () => { byText('Show').click() })
    expect(send).toHaveBeenCalledWith(ClientQueryType.FOCUS_SHAPES, expect.objectContaining({ shapeIds: ['u1'] }))
    click(byText('Ignore'))
    click(byText('Not a problem'))
    expect(cards()).toHaveLength(0)
    expect(container.textContent).toContain('1 ignored')
    click(byText('Show ignored'))
    expect(cards()[0].textContent).toContain('Unclear structure')
    click(byText('Restore'))
    expect(headings()).toEqual(['Warnings (1)'])
  })

  it('SRS-24 AC-15: an out of date tag; the button asks the agent about an Issue alone', () => {
    setLint([])
    act(() => store.recordOpinionRun({
      run: runOf({ breakers: [breakerRow('clash', 0.9)] }), screen: { id: 'u1', name: 'Pricing' }, pageId: 'p', fingerprint: 'fp1', startedAt: 0,
    }))
    render(); open()
    expect(cards()[0].textContent).toContain('May be out of date')
    click(byText('Ask the agent to fix these'))
    expect($draftRequest.get().text).toContain('- Colours clash (opinion, can be wrong), Pricing: Some colours clash with each other. Try: Use fewer strong colours next to each other. Screen: "Pricing" (id u1)')
  })

  it('SRS-24 AC-34: a finding the latest review did not confirm has its tag, also with the out of date one', () => {
    setLint([])
    const screen = { id: 'u1', name: 'Pricing' }
    const record = (run) => act(() => store.recordOpinionRun({ run, screen, pageId: 'p', fingerprint: 'fp1', startedAt: 0 }))
    record(runOf({ breakers: [breakerRow('clash', 0.9)] }))
    record(runOf({ breakers: [{ ...breakerRow('clash', 0.5, 'nothing'), judge: 'unsure' }], requestLog: [{ ok: true, names: ['clash'] }] }))
    render(); open()
    expect(cards()[0].textContent).toContain('Not confirmed by the latest review')
    expect(cards()[0].textContent).toContain('May be out of date')
  })

  it('SRS-24 AC-15: with only not-confirmed findings there is no button; a current one brings it back without them', () => {
    setLint([])
    const screen = { id: 'u1', name: 'Pricing' }
    const rec = (run, startedAt = Date.now()) => act(() => store.recordOpinionRun({ run, screen, pageId: 'p', fingerprint: 'fp1', startedAt }))
    rec(runOf({ breakers: [breakerRow('clash', 0.9)] }))
    rec(runOf({ breakers: [{ ...breakerRow('clash', 0.5, 'nothing'), judge: 'unsure' }], requestLog: [{ ok: true, names: ['clash'] }] }))
    render(); open()
    expect(cards()[0].textContent).toContain('Not confirmed by the latest review')
    expect(byText('Ask the agent to fix these')).toBeUndefined()
    setLint([F('k1')])
    click(byText('Ask the agent to fix these'))
    const { text } = $draftRequest.get()
    expect(text).toContain('"Buy" (id s-k1)')
    expect(text).not.toContain('Colours clash')
    expect(text.split('\n')).toHaveLength(2)
  })

  it('SRS-24 AC-15: an Opinion finding that may be out of date is in the request', () => {
    setLint([])
    act(() => store.recordOpinionRun({
      run: runOf({ breakers: [breakerRow('clash', 0.9)] }), screen: { id: 'u1', name: 'Pricing' }, pageId: 'p', fingerprint: 'fp1', startedAt: 0,
    }))
    setLint([F('k1')])
    render(); open()
    expect(container.textContent).toContain('May be out of date')
    click(byText('Ask the agent to fix these'))
    expect($draftRequest.get().text).toContain('Colours clash')
    expect($draftRequest.get().text).toContain('"Buy" (id s-k1)')
  })

  it('SRS-24 AC-15: a confirmed hint is one card under Warnings; Check again only lints', async () => {
    const runner = vi.fn(async (req) => ({ ...result([]), requestId: req.requestId }))
    store.setLintRunner(runner)
    const yes = judged({ rule: 'B-7', level: 'hint', over: { key: 'k9' } })
    setLint([F('k9', { rule: 'B-7', level: 'hint' })])
    record(runOf({ entries: [yes] }))
    render(); open()
    expect(headings()).toEqual(['Warnings (1)'])
    expect(cards()).toHaveLength(1)
    expect(cards()[0].textContent).toContain('Source: Measured, and visible to the decision model')
    await act(async () => { byText('Check again').click() })
    expect(runner).toHaveBeenCalledTimes(1)
  })

  it('SRS-24 AC-15: By unit puts the card under its screen, or under Opinion when the screen is no unit', () => {
    setLint([])
    record()
    render(); open()
    click(q('input[role="switch"]'))
    expect(q('[role="tree"]').textContent).toContain('Pricing: 1 warning')
    setLint([], { units: [] })
    expect(headings()).toEqual(['Opinion (1)'])
  })

  it('SRS-24 AC-16: with Lint off the row holds the Opinion findings, with no Check again and no lint state', () => {
    set((v2) => withTypeOn(v2, 'lint', false))
    render()
    expect(row().textContent).toBe('Beauty check: no findings')
    record()
    expect(row().textContent).toBe('Beauty check: 1 warning, 0 hints')
    open()
    expect(cards()).toHaveLength(1)
    expect(byText('Check again')).toBeFalsy()
    expect(q('input[role="switch"]')).toBeNull()
    set((v2) => withLevelSwitch(v2, 'J:structure', 'warning', 'show', false))
    expect(cards()).toHaveLength(0)
  })

  it('SRS-24 AC-16: with every Show me of Opinion off and Lint off there is no row', () => {
    render()
    act(() => setAll(settings, 'show', false, { type: 'opinion' }))
    set((v2) => withTypeOn(v2, 'lint', false))
    expect(row()).toBeNull()
  })

  it.each(['failed', 'waiting', 'checking'])('SRS-24 AC-14: with Lint on and no lint result (%s), the Opinion cards can be opened', (status) => {
    act(() => store.$beautyLint.set({ ...store.$beautyLint.get(), result: null, status }))
    record()
    render(); open()
    expect(cards().map((c) => c.textContent).join()).toContain('Unclear structure')
  })

  it('SRS-24 AC-15 FR-6.7: the card of a confirmed hint has the word and the icon of a Warning', () => {
    setLint([['k1', 'B-7', 'hint'], ['k2', 'B-4', 'warning'], ['k3', 'B-7', 'hint']].map(([k, rule, level]) => F(k, { rule, level, message: `message ${k}` })))
    set((v2) => withLevelSwitch(v2, 'B-7', 'hint', 'show', true))
    record(runOf({ entries: [judged({ rule: 'B-7', level: 'hint', over: { key: 'k1' } })] }))
    render(); open()
    click(byText('Show 1 hint'))
    const [confirmedCard, warningCard, hintCard] = ['k1', 'k2', 'k3'].map((k) => cards().find((c) => c.textContent.includes(`message ${k}`)))
    const icon = (c) => c.querySelector('svg').innerHTML
    expect(confirmedCard.querySelector('span').textContent).toBe('Warning')
    expect(icon(confirmedCard)).toBe(icon(warningCard))
    expect(icon(confirmedCard)).not.toBe(icon(hintCard))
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
      'WarningOff centre',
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
    click(byText('Ask the agent to fix these'))
    expect($draftRequest.get().text).toContain(' Impact: Low. Shapes:')
  })
})

describe('SRS-24 AC-14, AC-15, NFR-6 an Opinion card with what the follow-up found', () => {
  const open = () => click(q('button[aria-controls="beauty-list"]'))
  const detail = { cause: 'no_groups', place: { id: 'p1', name: 'Pro', path: ['Plans', 'Pro'] }, whole: false, impact: 'high', sharper: false }
  const record = () => act(() => {
    store.recordOpinionRun({
      run: runOf({ pairs: [{ ...pairRow('structure', 0.2, 0.9), detail }] }), screen: { id: 'u1', name: 'Pricing' }, pageId: 'p', fingerprint: 'fp1', startedAt: Date.now(),
    })
  })

  beforeEach(() => {
    store.__reloadBeautyFile('f24detail')
    act(() => settings.$guardrailsV2.set(emptyGuardrailsV2()))
  })

  it('SRS-24 AC-14 NFR-6: the parts of the card in reading order; Show goes to the place', async () => {
    const send = vi.fn(async () => ({ success: true }))
    store.__setBeautyTransport(send)
    setLint([])
    record()
    render(); open()
    const card = container.querySelector('[data-testid="beauty-finding"]')
    expect([...card.children].map((c) => c.textContent)).toEqual([
      'WarningUnclear structure',
      'Pricing \u203a Plans \u203a Pro',
      'What: It is not clear what belongs together.',
      'Why it matters: People cannot see how the content is organised.',
      'Impact: High, one of the first things you see.',
      'Try: Group related parts and separate the groups.',
      'Source: Opinion, can be wrong',
      'ShowIgnore',
    ])
    await act(async () => { byText('Show').click() })
    expect(send).toHaveBeenCalledWith(ClientQueryType.FOCUS_SHAPES, expect.objectContaining({ shapeIds: ['p1'] }))
  })

  it('SRS-24 AC-27: uneven and a placeholder at its place are one card that says both', () => {
    const look = (id) => ({ id, type: 'noul', judge0: 'flags', judge: 'flags', answered: true, outcome: 'perceptual', answer: { type: 'noul', p: 0.9 }, detail })
    setLint([])
    act(() => { store.recordOpinionRun({ run: runOf({ findingQuestions: [look('uneven'), look('placeholder')] }), screen: { id: 'u1', name: 'Pricing' }, pageId: 'p', fingerprint: 'fp1', startedAt: Date.now() }) })
    render(); open()
    const what = [...container.querySelectorAll('[data-testid="beauty-finding"] p')].find((p) => p.textContent.startsWith('What:'))
    expect(container.querySelectorAll('[data-testid="beauty-finding"]')).toHaveLength(1)
    expect(what.textContent.match(/\./g)).toHaveLength(2)
  })

  it('SRS-24 AC-15: the draft of "Ask the agent to fix these" holds the cause, the place and the impact', () => {
    setLint([])
    record()
    render(); open()
    click(byText('Ask the agent to fix these'))
    expect($draftRequest.get().text).toContain('- Unclear structure (opinion, can be wrong), Pricing \u203a Plans \u203a Pro: It is not clear what belongs together. Impact: High. Try: Group related parts and separate the groups. Place: "Pro" (id p1)')
  })
})
