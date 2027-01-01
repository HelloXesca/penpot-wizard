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
const fix = await import('@/stores/fixStore')
const { actionFor, registerKindTexts, UNAVAILABLE } = await import('@/utils/fixActions')
const { $draftRequest } = await import('@/stores/messageDraftStore')
const { ClientQueryType: T } = await import('@/types/types')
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
    // a second Enter must not answer a question that was not read
    expect(document.activeElement.textContent).toBe('Cancel')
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

const paint = { property: 'fill', index: 0, color: '#d92d20', opacity: 1 }
const action = (id, over = {}) => actionFor('link-colour', { targets: [{ type: 'layer', id: `s-${id}` }], expects: [[paint]], pageId: 'p', asset, lossless: true, ...over })
const Fx = (key, over = {}, act_ = {}) => F(key, { action: action(key, act_), ...over })
const key = (el, k) => act(() => { el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })) })
const settle = async () => { await act(() => new Promise((r) => setTimeout(r, 0))); await frame() }

describe('SRS-26 fix buttons in Page check', () => {
  let sent
  let next // the findings the check after a fix gives
  beforeEach(() => {
    sent = []
    next = []
    fix.$fix.set({ running: null, preview: null, result: null })
    store.__setBeautyTransport(async (type, payload) => { sent.push({ type, payload }); return { success: true, payload: { fixed: payload.targets.map((t) => t.id), skipped: [], failed: [] } } })
    store.setLintRunner(async (req) => ({ requestId: req.requestId, scope: { kind: 'page', pageId: 'p', pageName: 'Home' }, checked: 1, skipped: {}, findings: next, units: [], truncated: false, dropped: 0, rules: req.rules }))
  })
  const cards = () => [...container.querySelectorAll('[data-testid="beauty-finding"]')]
  const firstButton = (el) => el.querySelector('button')
  const two = () => [Fx('k1'), Fx('k2', { rule: 'R-1', asset: { ...asset, id: 'z' } }, { asset: { ...asset, id: 'z' } })]

  it('AC-2: the fix is the first button, one click sends one APPLY_FIX, and the result is in a status region', async () => {
    render()
    setLint([Fx('k1')])
    expect(firstButton(cards()[0]).textContent).toBe('Link to Danger / Red')
    expect(firstButton(cards()[0]).getAttribute('aria-label')).toBe('Link Box k1 to Danger / Red (Acme DS)')
    click(firstButton(cards()[0]))
    await settle()
    expect(sent.map((m) => m.type)).toEqual([T.APPLY_FIX])
    expect(container.querySelector('[data-testid="fix-result"]').getAttribute('role')).toBe('status')
    expect(container.querySelector('[data-testid="fix-result"]').textContent).toContain('Linked 1 layer.')
  })

  it('AC-11: after a fix the focus is on the next finding, or on the heading', async () => {
    render()
    const [a, b] = two()
    setLint([a, b])
    next = [b]
    act(() => firstButton(cards()[0]).focus())
    click(firstButton(cards()[0]))
    await settle()
    expect(cards()).toHaveLength(1)
    expect(cards()[0].contains(document.activeElement)).toBe(true)
  })

  it('AC-2: with choices the preview opens first, focuses its heading, Escape returns to the button and Cancel sends nothing', async () => {
    render()
    setLint([Fx('k1', {}, { asset: { ...asset, choices: [{ ...asset, id: 'd', libraryName: 'Zeta' }] } })])
    const button = firstButton(cards()[0])
    click(button)
    await settle()
    expect(sent.map((m) => m.type)).toEqual([T.CHECK_FIX])
    const preview = () => container.querySelector('[data-testid="fix-preview"]')
    expect(document.activeElement.tagName).toBe('H4')
    expect(preview().textContent).toContain('Nothing is lost')
    expect(preview().querySelectorAll('input[type="radio"]')).toHaveLength(2)
    key(document.activeElement, 'Escape')
    await frame()
    expect(preview()).toBeNull()
    expect(document.activeElement).toBe(button)
    expect(container.querySelector('#beauty-list')).not.toBeNull()
    click(button)
    await settle()
    click([...preview().querySelectorAll('button')].find((b) => b.textContent === 'Cancel'))
    expect(sent.every((m) => m.type === T.CHECK_FIX)).toBe(true)
  })

  it('AC-11: every button is a native button the keyboard reaches, and a button that cannot run says why', () => {
    render()
    setLint([Fx('k1')])
    act(() => $streamingMessage.set({ isStreaming: true }))
    const b = firstButton(cards()[0])
    expect(b.tagName).toBe('BUTTON')
    expect(b.disabled).toBe(false)
    expect(b.getAttribute('aria-disabled')).toBe('true')
    expect(document.getElementById(b.getAttribute('aria-describedby')).textContent).toBe('Wait for the agent to finish')
    click(b)
    expect(sent).toEqual([])
  })

  it('AC-10: an old result keeps its button and its tag', () => {
    render()
    act(() => store.$beautyLint.set({ status: 'idle', result: result([Fx('k1')]), old: true, notice: null }))
    expect(container.textContent).toContain('Old result')
    expect(firstButton(cards()[0]).textContent).toBe('Link to Danger / Red')
  })

  it('AC-10: Page check names the libraries that were not compared', () => {
    render()
    setLint([], { reuse: { complete: false, pagePartial: false, compared: ['this file'], notCompared: [{ name: 'Marketing Kit', why: 'not connected' }] } })
    expect(container.querySelector('[data-testid="reuse-compared"]').textContent).toBe('Not compared: Marketing Kit (not connected).')
  })

  it('AC-12: a token pick has no fix button, gives the reason and Ask the agent; "Use ... instead" links', async () => {
    render()
    const token = { ...asset, type: 'token', id: 't', name: 'color.danger' }
    setLint([F('k1', { asset: token, action: action('k1', { asset: token, unavailable: UNAVAILABLE.token, other: action('k1') }) })])
    expect(container.textContent).toContain('A token cannot be linked with one undo step yet.')
    expect(byText('Ask the agent')).toBeTruthy()
    click(byText('Ask the agent'))
    expect($draftRequest.get()?.text ?? JSON.stringify($draftRequest.get())).toContain('Box k1')
    expect(sent).toEqual([])
    click(byText('Use Danger / Red (Acme DS) instead'))
    await settle()
    expect(sent.map((m) => m.type)).toEqual([T.APPLY_FIX])
  })

  it('AC-2: a test kind with asset targets, no asset and no page works in the list and its preview', async () => {
    registerKindTexts('test-rename', {
      verb: 'Rename', to: 'to', progress: 'Renaming…', legend: 'Rename to', done: 'Renamed', noun: ['component', 'components'],
      one: () => 'Rename component', all: (n) => `Rename all ${n}`, first: (m, n) => `Rename ${m} of ${n}`, args: () => ({}),
      preview: () => ({ changes: 'Rename: Card', stays: 'The layers stay.', lost: 'The old name' }),
    })
    const rename = actionFor('test-rename', { targets: [{ type: 'asset', id: 'c', libraryId: 'me' }], lossless: false, expects: [[]] })
    const subject = { assetType: 'component', id: 'c', libraryId: 'me', libraryName: 'this file', name: 'Card', path: 'Cards' }
    let usable = ['c']
    store.__setBeautyTransport(async (type, payload) => { sent.push({ type, payload }); return { success: true, payload: { fixed: usable, skipped: [], failed: [] } } })
    render()
    setLint([F('k1', { asset: undefined, shapes: [], action: rename, subject })])
    expect(firstButton(cards()[0]).getAttribute('aria-label')).toBe('Rename 1 component')
    click(firstButton(cards()[0]))
    await settle()
    const preview = () => container.querySelector('[data-testid="fix-preview"]')
    expect(preview().textContent).toContain('The old name')
    expect([...preview().querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Rename component', 'Cancel'])
    click(byText('Cancel'))
    usable = []
    click(firstButton(cards()[0]))
    await settle()
    expect([...preview().querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Cancel'])
  })

  it('AC-5: a layer the user ignored is not among the targets of "Link all"', async () => {
    render()
    setLint([Fx('k1'), Fx('k2'), Fx('k3')])
    act(() => store.ignoreFinding(Fx('k2'), 'hide'))
    await frame()
    click(byText('Link all 2'))
    await settle()
    expect(sent[0].payload.targets.map((t) => t.id)).toEqual(['s-k1', 's-k3'])
  })

  it('AC-5: "Link the first 100 of 240" and the rest stay listed', async () => {
    render()
    const many = Array.from({ length: 240 }, (_, i) => Fx(`k${i}`))
    setLint(many)
    next = many.slice(100)
    expect(byText('Link the first 100 of 240')).toBeTruthy()
    click(byText('Link the first 100 of 240'))
    await settle()
    expect(sent[0].payload.targets).toHaveLength(100)
    expect(container.textContent).toContain('140 places')
  })

  it('AC-2: an asset finding shows library and folder, is ignored and restored, and has Show only for a component with a main on the open page', async () => {
    render()
    act(() => store.$beautyPage.set({ pageId: 'p', name: 'Home' }))
    const subject = { assetType: 'component', id: 'x', libraryId: 'me', libraryName: 'this file', name: 'Card', path: 'Cards / Product', mainId: 'm1', mainPageId: 'q', mainPageName: 'Components' }
    setLint([F('k1', { asset: undefined, shapes: [], owner: { id: 'u', path: [] }, subject }), F('k2', { asset: undefined, shapes: [], owner: { id: 'u', path: [] }, rule: 'B-1', subject: { ...subject, assetType: 'colour', mainId: null } })])
    expect(cards()[0].textContent).toContain('this file \u203a Cards \u203a Product')
    const show = [...cards()[0].querySelectorAll('button')].find((b) => b.textContent === 'Show')
    expect(show.getAttribute('aria-disabled')).toBe('true')
    expect(cards()[0].textContent).toContain('Open page Components to show this.')
    expect([...cards()[1].querySelectorAll('button')].map((b) => b.textContent)).not.toContain('Show')
    click([...cards()[0].querySelectorAll('button')].find((b) => b.textContent === 'Ignore'))
    click(byText('Not a problem'))
    await frame()
    expect(cards()).toHaveLength(1)
    click(byText('Show ignored'))
    click(byText('Restore'))
    await frame()
    expect(cards()).toHaveLength(2)
  })

  it('AC-11 (D2): after a fix or Ignore the focus is on the next finding itself, so a second Enter changes nothing', async () => {
    render()
    const [a, b] = two()
    setLint([a, b])
    next = [b]
    act(() => firstButton(cards()[0]).focus())
    click(firstButton(cards()[0]))
    await settle()
    expect(document.activeElement).toBe(cards()[0])
    expect(cards()[0].tabIndex).toBe(-1)
    setLint([a, b])
    click([...cards()[0].querySelectorAll('button')].find((x) => x.textContent === 'Ignore'))
    click(byText('Not a problem'))
    await frame()
    expect(document.activeElement).toBe(cards()[0])
  })

  it('AC-11 (D2): after a partial fix of a group the focus is on the group, not on its Link button', async () => {
    render()
    const many = Array.from({ length: 103 }, (_, i) => Fx(`k${i}`))
    setLint(many)
    next = many.slice(100)
    act(() => byText('Link the first 100 of 103').focus())
    click(byText('Link the first 100 of 103'))
    await settle()
    expect(document.activeElement).toBe(container.querySelector('[data-testid="beauty-group"]'))
  })

  it('AC-5 (D4): a cut count reads "300+" in the heading, the row and the buttons, and never "all"', () => {
    render()
    setLint(Array.from({ length: 301 }, (_, i) => Fx(`k${i}`)), { reuseCapped: true, dropped: 60 })
    expect(container.textContent).toContain('Warnings (300+)')
    expect(container.textContent).toContain(', 300+ places')
    expect(byText('Link the first 100 of 300+').getAttribute('aria-label')).toContain('the first 100 of 300+ layers')
    expect(byText('Show the 300+ places')).toBeTruthy()
    expect(byText('List the 300+ places')).toBeTruthy()
    expect(container.textContent).not.toContain('301')
  })

  it('AC-5 (D4): cut Hints do not make the count of the Warnings of the rule a cut one', () => {
    render()
    setLint([Fx('a', { rule: 'R-3' }), Fx('b', { rule: 'R-3' })], { reuseCapped: true, dropped: 1, cut: [F('c', { rule: 'R-3', level: 'hint' })] })
    expect(container.textContent).toContain('Warnings (2)')
    expect(container.textContent).not.toContain('2+')
  })

  it('AC-5 (D4): a small group of a cut check is not "all"', () => {
    render()
    setLint(Array.from({ length: 78 }, (_, i) => Fx(`k${i}`)), { reuseCapped: true, dropped: 60 })
    expect(byText('Link the first 78 of 78+')).toBeTruthy()
    expect(byText('Link all 78')).toBeUndefined()
    expect(container.textContent).toContain('Warnings (78+)')
  })

  const token = { ...asset, type: 'token', id: 't', name: 'color.danger' }
  const Ft = (k, over = {}) => F(k, { asset: token, action: action(k, { asset: token, unavailable: UNAVAILABLE.token, other: action(k) }), ...over })

  it('AC-12 (D6): a group of token findings has "Use ... instead" for all its layers', async () => {
    render()
    setLint([Ft('k1'), Ft('k2')])
    expect(byText('Ask the agent')).toBeTruthy()
    click(byText('Use Danger / Red (Acme DS) instead'))
    await settle()
    expect(sent.map((m) => m.type)).toEqual([T.APPLY_FIX])
    expect(sent[0].payload.targets.map((t) => t.id)).toEqual(['s-k1', 's-k2'])
  })

  it('AC-12 (D6): above the limit the button says how many it links', () => {
    render()
    setLint(Array.from({ length: 103 }, (_, i) => Ft(`k${i}`)))
    expect(byText('Use Danger / Red (Acme DS) instead for the first 100 of 103')).toBeTruthy()
  })

  const named = (el) => document.getElementById(el.getAttribute('aria-labelledby'))?.textContent
  /** Enter on what has the focus: it presses a button, and does nothing on a card or a heading. */
  const enter = () => { if (document.activeElement.tagName === 'BUTTON') click(document.activeElement) }
  const press = async (b) => { act(() => b.focus()); enter(); await settle() }
  const applied = () => sent.filter((m) => m.type === T.APPLY_FIX).length

  it('AC-11: a focused card, group and ignored group are named by their title', () => {
    render()
    setLint([Fx('k1'), Fx('k2', {}, {}), Fx('k3', { asset: { ...asset, id: 'z' } }, { asset: { ...asset, id: 'z' } })])
    expect(named(container.querySelector('[data-testid="beauty-group"]'))).toContain('2 places')
    expect(named(cards()[0])).toContain('Warning')
    click(byText('Ignore on this page'))
    click(byText('Not a problem'))
    click(byText('Show ignored'))
    expect(named(container.querySelector('[data-testid="ignored-group"]'))).toContain('on this page, 2 places')
  })

  it('AC-11: Enter twice on a fix, on Ignore, on Restore and on Check again changes the design once at most', async () => {
    render()
    const [a, b] = two()
    setLint([a, b])
    next = [b]
    await press(firstButton(cards()[0]))
    enter()
    await settle()
    expect(applied()).toBe(1)
    setLint([a, b])
    next = [a, b]
    await press([...cards()[0].querySelectorAll('button')].find((x) => x.textContent === 'Ignore'))
    enter() // the reason
    await settle()
    enter()
    await settle()
    expect(applied()).toBe(1)
    click(byText('Show ignored'))
    await press(byText('Restore'))
    enter()
    await settle()
    await press(byText('Check again'))
    enter()
    await settle()
    expect(applied()).toBe(1)
  })

  it('AC-11 (FR-4.8): a group of two, one place fixed: the focus is on the finding that is left', async () => {
    render()
    setLint([Fx('k1'), Fx('k2')])
    next = [Fx('k2')]
    click(byText('List the 2 places'))
    await press(firstButton(cards()[0]))
    expect(cards()).toHaveLength(1)
    expect(document.activeElement).toBe(cards()[0])
    enter()
    await settle()
    expect(applied()).toBe(1)
  })

  it('AC-5: "Show N hints" reads a cut count as the rest does', () => {
    render()
    setLint([Fx('k1', { rule: 'B-6', level: 'hint' }), Fx('k2', { rule: 'B-6', level: 'hint' })], { reuseCapped: true, dropped: 3 })
    expect(byText('Show 2+ hints')).toBeTruthy()
  })
})

describe('SRS-26 replace buttons in Page check', () => {
  const component = { type: 'component', id: 'k', libraryId: 'acme', libraryName: 'Acme DS', name: 'Card' }
  const R3 = (over = {}) => F('r3', {
    rule: 'R-3', asset: component, shapes: [{ id: 's', name: 'Card 3' }],
    action: actionFor('replace-with-component', { targets: [{ type: 'layer', id: 's' }], expects: [[]], pageId: 'p', asset: component, lossless: false, ...over }),
  })
  let answer
  beforeEach(() => {
    fix.$fix.set({ running: null, preview: null, result: null })
    store.__setBeautyTransport((type) => answer(type))
  })
  const card = () => container.querySelector('[data-testid="beauty-finding"]')

  for (const [rule, name, wording, what, button] of [
    ['R-3', 'a component copied twice', undefined, '2 parts look like the component Card (Acme DS) but are not linked to it.', 'Replace all 2'],
    ['R-5', 'two parts the agent detached', 'link-back', 'The agent detached 2 parts from Card (Acme DS). They no longer follow the component.', 'Link back all 2'],
  ]) {
    it(`FR-4.2: ${name} is one group with its text, one button and one Ignore on this page`, async () => {
      render()
      const part = (id) => ({ ...R3({ targets: [{ type: 'layer', id }], wording }), key: id, rule, level: rule === 'R-5' ? 'hint' : 'warning', shapes: [{ id, name: `Card ${id}` }] })
      setLint([part('s1'), part('s2')], { rules: [rule] })
      if (rule === 'R-5') click(byText('Show 2 hints'))
      expect(container.querySelector('[data-testid="beauty-group"]').textContent).toContain(what)
      expect(byText(button)).toBeDefined()
      click(byText('Ignore on this page'))
      click(byText('Not a problem'))
      await frame()
      expect(container.querySelector('[data-testid="beauty-group"]')).toBeNull()
    })
  }

  it('AC-12: a part with a reason has no replace button, shows the reason and offers Ask the agent', () => {
    render()
    setLint([R3({ unavailable: UNAVAILABLE.pointedAt })], { rules: ['R-3'] })
    expect(card().textContent).toContain(UNAVAILABLE.pointedAt)
    expect(byText('Replace with Card')).toBeUndefined()
    expect(byText('Ask the agent')).toBeDefined()
  })

  it('AC-12: a preview that finds the part blocked shows the reason and Ask the agent in place of the button', async () => {
    answer = async () => ({ success: true, payload: { fixed: ['s'], skipped: [], failed: [], seen: [{ name: 'Card 3', blocked: 'locked', mixed: [] }] } })
    render()
    setLint([R3()], { rules: ['R-3'] })
    click(byText('Replace with Card'))
    await settle()
    const preview = container.querySelector('[data-testid="fix-preview"]')
    expect(preview.textContent).toContain(UNAVAILABLE.locked)
    expect([...preview.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Ask the agent', 'Cancel'])
  })

  it('AC-11: after the preview button the card itself has the focus, so a second Enter changes nothing', async () => {
    const sent = []
    answer = async (type) => {
      sent.push(type)
      return type === T.CHECK_FIX
        ? { success: true, payload: { fixed: ['s'], skipped: [], failed: [], seen: [{ name: 'Card 3', expects: {}, mainHash: 'h', mixed: [] }] } }
        : { success: true, payload: { fixed: [], skipped: [], failed: ['s'] } }
    }
    store.setLintRunner(async (req) => ({ requestId: req.requestId, scope: { kind: 'page', pageId: 'p', pageName: 'Home' }, checked: 1, skipped: {}, findings: [R3()], units: [], truncated: false, dropped: 0, rules: req.rules }))
    render()
    setLint([R3()], { rules: ['R-3'] })
    click(byText('Replace with Card'))
    await settle()
    const confirm = [...container.querySelectorAll('[data-testid="fix-preview"] button')].find((b) => b.textContent === 'Replace with Card')
    confirm.focus()
    click(confirm)
    await settle()
    expect(document.activeElement).toBe(card())
    expect(sent.filter((t) => t === T.APPLY_FIX)).toHaveLength(1)
  })

  it('NFR-2: the button says "Replacing…" while it runs', async () => {
    answer = () => new Promise(() => {})
    render()
    setLint([R3()], { rules: ['R-3'] })
    act(() => { fix.$fix.set({ running: null, preview: null, result: null }) })
    fix.runFix(R3().action, { fromPreview: true })
    await settle()
    expect(card().textContent).toContain('Replacing…')
  })
})

describe('SRS-26 weak R-3 in the list', () => {
  beforeEach(() => fix.$fix.set({ running: null, preview: null, result: null }))
  it('AC-12: the Hint has the replace button, and it opens a preview before anything is written', async () => {
    const sent = []
    store.__setBeautyTransport(async (type, payload) => { sent.push({ type, payload }); return { success: true, payload: { fixed: ['s-w'], skipped: [], failed: [], seen: [] } } })
    const component = { type: 'component', id: 'k', libraryId: 'acme', libraryName: 'Acme DS', name: 'Card' }
    const replace = actionFor('replace-with-component', { targets: [{ type: 'layer', id: 's-w' }], expects: [[]], pageId: 'p', asset: component, lossless: false })
    render()
    setLint([F('w', { rule: 'R-3', level: 'hint', asset: component, action: replace, message: 'Box w is built like Card (Acme DS), but looks different' })])
    click(byText('Show 1 hint'))
    click(container.querySelector('[data-testid="beauty-finding"] button'))
    await settle()
    expect(sent.map((m) => m.type)).toEqual([T.CHECK_FIX])
  })
})

describe('SRS-26 the B-9 button in the list', () => {
  beforeEach(() => fix.$fix.set({ running: null, preview: null, result: null }))
  it('AC-2: nothing is written before the button of the preview', async () => {
    const sent = []
    store.__setBeautyTransport(async (type, payload) => { sent.push({ type, payload }); return { success: true, payload: { fixed: ['s-n'], skipped: [], failed: [] } } })
    store.setLintRunner(async (req) => ({ requestId: req.requestId, scope: { kind: 'page', pageId: 'p', pageName: 'Home' }, checked: 1, skipped: {}, findings: [], units: [], truncated: false, dropped: 0, rules: req.rules }))
    const near = action('n', { lossless: false, expects: [[{ ...paint, color: '#d92d21' }]] })
    render()
    setLint([F('n', { rule: 'B-9', asset: undefined, action: near, message: 'two colours', measured: { colours: ['#d92d20', '#d92d21'] } })])
    click(container.querySelector('[data-testid="beauty-finding"] button'))
    await settle()
    expect(sent.map((m) => m.type)).toEqual([T.CHECK_FIX])
    expect(container.textContent).toContain('The colour #D92D21.')
  })
})

describe('SRS-26 R-6 in the list', () => {
  beforeEach(() => fix.$fix.set({ running: null, preview: null, result: null }))
  const token = { type: 'token', id: 't', libraryId: 'me', libraryName: 'this file', name: 'radius.md', value: { type: 'borderRadius', value: 8 } }
  const use = (unavailable = null) => actionFor('use-token', { targets: [{ type: 'layer', id: 's-v' }], expects: [[{ property: 'radius', value: 8 }]], pageId: 'p', asset: token, lossless: true, unavailable })
  const finding = (action) => F('v', { rule: 'R-6', level: 'hint', asset: token, action, message: 'Corner radius 8 has a token: radius.md' })

  it('AC-2: one click sends one APPLY_FIX', async () => {
    const sent = []
    store.__setBeautyTransport(async (type, payload) => { sent.push({ type, payload }); return { success: true, payload: { fixed: ['s-v'], skipped: [], failed: [] } } })
    store.setLintRunner(async (req) => ({ requestId: req.requestId, scope: { kind: 'page', pageId: 'p', pageName: 'Home' }, checked: 1, skipped: {}, findings: [], units: [], truncated: false, dropped: 0, rules: req.rules }))
    render()
    setLint([finding(use())])
    click(byText('Show 1 hint'))
    click(byText('Use token radius.md'))
    await settle()
    expect(sent.map((m) => m.type)).toEqual([T.APPLY_FIX])
    expect(sent[0].payload.args).toEqual({ tokenId: 't' })
    expect(container.querySelector('[data-testid="fix-result"]').textContent).toContain('Linked 1 layer.')
  })

  it('AC-2 (FR-5.6): without a button it gives the reason and Ask the agent', () => {
    render()
    setLint([finding(use(UNAVAILABLE.tokenValue))])
    click(byText('Show 1 hint'))
    expect(container.textContent).toContain('Using a token here is not tested yet.')
    expect(byText('Ask the agent')).toBeDefined()
    expect(byText('Use token radius.md')).toBeUndefined()
  })
})

describe('SRS-26 R-2 in the list', () => {
  beforeEach(() => fix.$fix.set({ running: null, preview: null, result: null }))
  const style = { type: 'typography', id: 'y', libraryId: 'acme', libraryName: 'Acme DS', name: 'Body', value: { fontSize: '16' } }
  const act_ = actionFor('use-text-style', { targets: [{ type: 'layer', id: 's-v' }], expects: [[{ fontSize: 15 }]], pageId: 'p', asset: style, lossless: false, unavailable: UNAVAILABLE.textStyle })
  const finding = F('v', { rule: 'R-2', level: 'hint', asset: style, action: act_, message: '"Intro" is Inter 15' })

  it('without a button it gives the reason', () => {
    render()
    setLint([finding])
    click(byText('Show 1 hint'))
    expect(container.textContent).toContain(UNAVAILABLE.textStyle)
    expect(byText('Use Body')).toBeUndefined()
  })
})
