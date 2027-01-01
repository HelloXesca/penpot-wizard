// SRS-34 FR-9.1, FR-9.7 to FR-9.9, AC-22 (the button), SRS-15 NFR-1: Fix now in the Page check list.
// @covers SRS-34 FR-9.1 FR-9.3 FR-9.7 FR-9.8 FR-9.9 AC-22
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
// the check after a fix is answered at once
vi.mock('@/utils/pluginUtils', async (original) => ({ ...(await original()), sendMessageToPlugin: vi.fn(async () => ({ success: false })) }))
const runFix = vi.fn()
vi.mock('@/utils/fixRun', () => ({ runFix: (...args) => runFix(...args) }))

const store = await import('@/stores/beautyLintStore')
const settings = await import('@/stores/settingsStore')
const { setOld } = await import('@/stores/__tests__/guardrailsTestKit')
const { $streamingMessage } = await import('@/stores/streamingMessageStore')
const { $fix, $moveRunning } = await import('@/stores/fixStore')
const { setFixNowBuilt } = await import('@/utils/fixNowSwitch')
const { SWITCHES } = await import('@/utils/switches')
const { fixNowText } = await import('@/assets/reviewTexts')
const { withLevelSwitch } = await import('@/utils/guardrailSettings')
const { default: BeautyList } = await import('../BeautyList')

const F = (key, action = 'move') => ({
  key, rule: 'B-1', level: 'warning', shapes: [{ id: `s-${key}`, name: 'Buy' }], container: { id: 'c', name: 'Button' },
  owner: { id: 'u1', name: 'Pricing', role: 'section', path: ['Home'] }, measured: {}, excess: 1,
  message: `${key} is off centre`, fix: { text: 'Move it 4 px left', ...(action ? { action } : {}) },
})
const setLint = (findings, scope = {}, more = {}) => act(() => {
  store.$beautyLint.set({
    status: 'idle', old: false, notice: null,
    result: {
      requestId: 'r', at: 1, signature: String(Math.random()), scope: { kind: 'page', pageId: 'p', pageName: 'Home', shapeIds: [], ...scope },
      checked: 3, findings, units: [], truncated: false, dropped: 0, rules: ['B-1'], ...more,
    },
  })
})
const applied = { status: 'applied', edit: { findingsFixed: 2, findingsLeft: 1 } }

let container
let root
const render = () => act(() => root.render(<BeautyList onClose={() => {}} />))
const button = () => [...container.querySelectorAll('button')].find((b) => /^Fix(ing)?( now|\u2026)$/.test(b.textContent))
const line = () => container.querySelector('[data-testid="fix-result"]').textContent
const press = () => act(async () => { button().click(); await vi.dynamicImportSettled(); await new Promise((r) => setTimeout(r, 20)) })

beforeEach(() => {
  setFixNowBuilt(true)
  runFix.mockReset().mockResolvedValue(applied)
  store.__resetBeautyLint()
  setOld(settings)
  $streamingMessage.set(null)
  $moveRunning.set(false)
  $fix.set({ running: null, preview: null, result: null })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
  setFixNowBuilt(SWITCHES.fixNow)
})
afterAll(() => new Promise((r) => setTimeout(r, 1100)))

describe('SRS-34 FR-9.1: the button Fix now', () => {
  it('is there only when built and an open finding has a fix that code knows', () => {
    render()
    // 'radius' is a fix action that code knows and does not make on its own
    setLint([F('a', 'use-value'), F('b', null), F('r', 'radius')])
    expect(button()).toBeUndefined()
    setLint([F('a')])
    expect(button().textContent).toBe('Fix now')
    act(() => store.$beautyFile.set({ fileId: 'f', ignored: { a: { rule: 'B-1' } }, dismissed: {}, saveFailed: false }))
    expect(button()).toBeUndefined()
    setFixNowBuilt(false)
    act(() => store.$beautyFile.set({ fileId: 'f', ignored: {}, dismissed: {}, saveFailed: false }))
    expect(button()).toBeUndefined()
  })

  it('SRS-34 FR-9.3: one click, one run, without what was ignored or dismissed; then the line says what happened', async () => {
    render()
    act(() => store.$beautyFile.set({ fileId: 'f', ignored: { i: { rule: 'B-1' } }, dismissed: { d: { rule: 'B-1' } }, saveFailed: false }))
    setLint([F('a'), F('i'), F('d')])
    await press()
    expect(runFix).toHaveBeenCalledTimes(1)
    const [request] = runFix.mock.calls[0]
    expect([...request.skipKeys].sort()).toEqual(['d', 'i'])
    expect(request).toMatchObject({ fromPanel: true, shapeIds: undefined })
    expect(request.rules).toContain('B-1')
    expect(line()).toBe('Fixed 2 findings. 1 is left for you or the agent. Undo with Ctrl+Z (Cmd+Z on Mac).')
    expect($fix.get().running).toBeNull()
  })

  it('SRS-34 FR-9.1: findings of a level the user hid are skipped, by key', async () => {
    render()
    act(() => settings.$guardrailsV2.set(withLevelSwitch(settings.$guardrailsV2.get(), 'B-6', 'hint', 'show', false)))
    setLint([F('a'), { ...F('h'), rule: 'B-6', level: 'hint' }], {}, { cut: [{ key: 'h2', rule: 'B-6', level: 'hint' }] })
    await press()
    expect([...runFix.mock.calls[0][0].skipKeys].sort()).toEqual(['h', 'h2'])
  })

  it('SRS-34 FR-9.1: the line goes when a later check lists a repaired finding again, as after an undo', async () => {
    runFix.mockImplementation(async () => { setLint([F('b')]); return applied })
    render()
    setLint([F('a'), F('b')])
    await press()
    expect(line()).toContain('Fixed 2 findings.')
    setLint([F('b'), F('new')])
    expect(line()).toContain('Fixed 2 findings.')
    setLint([F('a'), F('b')])
    expect(line()).toBe('')
  })

  it.each([
    ['another page is opened', () => store.$beautyPage.set({ pageId: 'p2', name: 'Other' })],
    ['another file is opened', () => store.$beautyFile.set({ fileId: 'f2', ignored: {}, dismissed: {}, saveFailed: false })],
  ])('SRS-34 FR-9.8: it stops when %s', async (_name, change) => {
    let finish
    let signal
    runFix.mockImplementation((request) => new Promise((resolve) => { signal = request.signal; finish = resolve }))
    render()
    setLint([F('a')])
    await press()
    expect(signal.aborted).toBe(false)
    act(change)
    expect(signal.aborted).toBe(true)
    await act(async () => { finish({ status: 'stopped' }) })
  })

  it('a list of the selection fixes those shapes only', async () => {
    render()
    setLint([F('a')], { kind: 'selection', shapeIds: ['x'] })
    await press()
    expect(runFix.mock.calls[0][0].shapeIds).toEqual(['x'])
  })

  it.each([
    ['the agent works', () => $streamingMessage.set({ isStreaming: true })],
    ['a fix of one finding runs', () => $fix.set({ ...$fix.get(), running: 'other' })],
    ['a move runs', () => $moveRunning.set(true)],
  ])('is off while %s, with the reason', async (_name, start) => {
    render()
    setLint([F('a')])
    act(start)
    expect(button().getAttribute('aria-disabled')).toBe('true')
    expect(button().title).not.toBe('')
    await press()
    expect(runFix).not.toHaveBeenCalled()
  })

  it('SRS-34 FR-9.8: while it runs it cannot be pressed again, and a turn that starts stops it', async () => {
    let finish
    let signal
    runFix.mockImplementation((request) => new Promise((resolve) => { signal = request.signal; finish = resolve }))
    render()
    setLint([F('a')])
    await press()
    expect(button().textContent).toBe('Fixing\u2026')
    await press()
    expect(runFix).toHaveBeenCalledTimes(1)
    expect(signal.aborted).toBe(false)
    act(() => $streamingMessage.set({ isStreaming: true }))
    expect(signal.aborted).toBe(true)
    await act(async () => { finish({ status: 'stopped' }) })
    expect(line()).toBe('Stopped. Nothing was changed.')
  })

  it('SRS-34 FR-9.7: one text per result', () => {
    const edit = { findingsFixed: 1, findingsLeft: 0 }
    const say = (status, more) => fixNowText({ status, edit, ...more })
    expect(say('applied')).toBe('Fixed 1 finding. Undo with Ctrl+Z (Cmd+Z on Mac).')
    expect(say('applied', { unchecked: true })).toContain('could not be checked')
    expect(say('unchanged', { why: 'nothing-helps' })).toBe('Nothing here can be fixed by code.')
    expect(say('unchanged', { why: 'protected' })).toBe('Nothing here can be fixed by code.')
    expect(say('unchanged', { why: 'time' })).toBe('The page is too large to fix at once.')
    for (const why of ['not-better', 'harm']) expect(say('unchanged', { why })).toBe('The fix did not make the page better, so it was undone.')
    for (const why of ['page', 'changed']) expect(say('unchanged', { why })).toBe('The page changed meanwhile. Try again.')
    expect(say('unchanged', { why: 'too-large' })).toBe('The page is too large to fix at once.')
    expect(say('kept', { why: 'user-changed' })).toContain('You changed the page')
    expect(say('kept', { why: 'gone' })).toBe('The fix did not help and could not be undone by the plugin.')
    expect(say('busy')).toContain('Try again')
    expect(say('failed')).toContain('nothing was changed')
    expect(say('failed', { outcomeUnknown: true })).toContain('may be on the page')
  })
})
