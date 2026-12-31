// SRS-23 FR-5.1 to FR-5.4, AC-12, AC-13: the privacy text, the progress line, the notices and Settings.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

const store = await vi.hoisted(async () => {
  const { atom } = await import('nanostores')
  const $projectPrivacy = atom('')
  const $projectIndex = atom({ sources: [], lists: {} })
  return { $projectPrivacy, $projectIndex }
})
vi.mock('@/stores/projectIndexStore', () => ({
  ...store,
  markPrivacyShown: vi.fn(),
  closePrivacyNotice: vi.fn(() => store.$projectPrivacy.set('closed-1')),
  retryIndex: vi.fn(),
  warmProjectIndex: vi.fn(),
}))

const actions = await import('@/stores/projectIndexStore')
const { default: ProjectSearchBar, PROGRESS_DELAY_MS } = await import('../ProjectSearchBar')
const { default: SearchNotices } = await import('../SearchNotices')
const { setProjectSearchOn } = await import('@/projectSearch/switch')
const { PRIVACY_TEXT, PRIVACY_TEXTS } = await import('@/projectSearch/uiTexts')
const { default: SettingsForm } = await import('@/components/LeftSidebar/SettingsForm/SettingsForm')
const { readFileSync } = await import('node:fs')

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let container
let root
let box
const $ = (selector) => container.querySelector(selector)
const text = () => container.textContent
const render = (node) => act(() => root.render(node))
/** The frame and the task after it. */
const painted = () => act(() => new Promise((r) => setTimeout(r, 60)))
const source = (more) => ({ key: 'project', kind: 'file', name: '', phase: 'indexing', indexed: false, ...more })
const index = (...sources) => act(() => store.$projectIndex.set({ sources, lists: {} }))

beforeEach(() => {
  setProjectSearchOn(true)
  vi.clearAllMocks()
  store.$projectPrivacy.set('')
  store.$projectIndex.set({ sources: [], lists: {} })
  container = document.createElement('div')
  box = document.createElement('textarea')
  document.body.append(container, box)
  root = createRoot(container)
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
  box.remove()
  vi.useRealTimers()
})

describe('SRS-23 FR-5.4: the privacy text', () => {
  it('SRS-23 AC-12: a named region with the decided text, counted as shown once painted', async () => {
    render(<ProjectSearchBar />)
    expect(actions.markPrivacyShown).not.toHaveBeenCalled()
    await painted()
    const region = $('[role="region"]')
    expect(document.getElementById(region.getAttribute('aria-labelledby')).textContent).toBe('Project search')
    expect(region.textContent).toContain(PRIVACY_TEXT)
    expect(actions.markPrivacyShown).toHaveBeenCalled()
    expect(actions.warmProjectIndex).toHaveBeenCalled()
  })

  it('SRS-23 AC-12: not counted while a panel covers it or the page is hidden', async () => {
    render(<ProjectSearchBar />)
    render(<ProjectSearchBar covered />) // covered before the paint
    await painted()
    expect(actions.markPrivacyShown).not.toHaveBeenCalled()
    const spy = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    render(<ProjectSearchBar />)
    await painted()
    expect(actions.markPrivacyShown).not.toHaveBeenCalled()
    spy.mockReturnValue('visible')
    act(() => document.dispatchEvent(new Event('visibilitychange')))
    await painted()
    expect(actions.markPrivacyShown).toHaveBeenCalled()
    spy.mockRestore()
  })

  it('SRS-23 AC-12: "Got it" closes it for good and moves the focus to the message box', () => {
    render(<ProjectSearchBar />)
    act(() => $('button').click())
    expect($('[role="region"]')).toBeNull()
    expect(document.activeElement).toBe(box)
  })

  it('SRS-23 step 3: nothing at all while project search is off', () => {
    setProjectSearchOn(false)
    render(<ProjectSearchBar />)
    expect(container.innerHTML).toBe('')
    expect(actions.markPrivacyShown).not.toHaveBeenCalled()
  })
})

describe('SRS-23 FR-5.1: progress and failure', () => {
  beforeEach(() => store.$projectPrivacy.set('closed-1'))

  it('SRS-23 AC-13: a first build shows after 300 ms and goes when it ends', () => {
    vi.useFakeTimers()
    render(<ProjectSearchBar />)
    index(source())
    expect($('[role="status"]').textContent).toBe('')
    act(() => vi.advanceTimersByTime(PROGRESS_DELAY_MS))
    expect($('[role="status"]').textContent).toBe('Indexing this file. You can keep working.')
    index(source({ progress: { done: 10, total: 20 } }))
    expect(text()).toContain('Indexing this file: 10 of 20 items.')
    index(source({ phase: 'clean', indexed: true }))
    expect(text()).toBe('')
  })

  it('SRS-23 AC-13: no failure line while a retry is pending', () => {
    render(<ProjectSearchBar />)
    index(source({ phase: 'failed', retrying: true }))
    expect(text()).toBe('')
    expect($('button')).toBeNull()
  })

  it('SRS-23 AC-13: after "Try again" the focus is on the message box, or on the status while it is off', () => {
    render(<ProjectSearchBar />)
    index(source({ phase: 'failed' }))
    act(() => $('button').click())
    expect(document.activeElement).toBe(box)
    box.disabled = true
    act(() => $('button').click())
    expect(document.activeElement).toBe(document.getElementById('project-search-status'))
  })

  it('SRS-23 AC-13: a catch-up after an edit shows nothing', () => {
    vi.useFakeTimers()
    render(<ProjectSearchBar />)
    index(source({ indexed: true }))
    act(() => vi.advanceTimersByTime(PROGRESS_DELAY_MS * 2))
    expect(text()).toBe('')
  })

  it('SRS-23 AC-13: a failure names the file and offers "Try again"', () => {
    render(<ProjectSearchBar />)
    index(source({ phase: 'failed' }))
    expect($('[role="status"]').textContent).toBe('This file could not be indexed, so searches of it are incomplete.')
    expect($('button').getAttribute('aria-label')).toBe('Try again: this file')
    act(() => $('button').click())
    expect(actions.retryIndex).toHaveBeenCalledWith('project')
    index(source({ phase: 'failed', indexed: true }))
    expect(text()).toContain('could not be indexed again')
  })
})

describe('SRS-23 FR-5.2, FR-5.3: the notices', () => {
  it('SRS-23 AC-13: seven libraries give five, the total and a button for the full list', () => {
    const names = Array.from({ length: 7 }, (_, i) => `K${i}`)
    render(<SearchNotices notice={{ partial: ['this file'], unconnected: { names, total: 7 } }} />)
    expect([...container.querySelectorAll('[role="note"]')]).toHaveLength(2)
    expect(text()).toContain('This search may have missed recent changes in: this file.')
    expect(text()).toContain('Not searched: K0, K1, K2, K3, K4 and 2 more (7 libraries).')
    const button = $('button')
    expect([button.textContent, button.getAttribute('aria-expanded')]).toEqual(['Show all 7', 'false'])
    act(() => button.click())
    expect(text()).toContain('K5, K6. Connect these libraries to make them searchable.')
    expect(button.getAttribute('aria-expanded')).toBe('true')
  })

  it('SRS-23 AC-13: more libraries than the search names: the button does not say "all", the count stays', () => {
    const names = Array.from({ length: 20 }, (_, i) => `K${i}`)
    render(<SearchNotices notice={{ unconnected: { names, total: 30 }, unreadLibraries: ['DS'], unreadMore: 7 }} />)
    expect($('button').textContent).toBe('Show 20 names')
    act(() => $('button').click())
    expect(text()).toContain('and 10 more (30 libraries)')
    expect(text()).toContain('Connected libraries are not searched yet: DS and 7 more.')
  })

  it('SRS-23 AC-13: one library, unread lists and connected libraries', () => {
    render(<SearchNotices notice={{ unconnected: { names: ['Marketing Kit'], total: 1 }, listsUnreadable: true, unreadLibraries: ['DS'] }} />)
    expect(text()).toContain('Not searched: Marketing Kit. Connect this library to make it searchable.')
    expect(text()).toContain('The list of libraries could not be read')
    expect(text()).toContain('Connected libraries are not searched yet: DS. Agents can still use them with the library tools.')
    expect($('button')).toBeNull()
  })

  it('SRS-23 FR-5.2: the age of a library check, and a library that could not be read', () => {
    render(<SearchNotices notice={{ partial: ['Acme DS'], checked: [{ name: 'Acme DS', minutes: 12 }], failed: ['Kit'] }} />)
    expect(text()).toContain('This search may have missed recent changes in: Acme DS. Acme DS was last checked 12 minutes ago.')
    expect(text()).toContain('Could not be read, so not searched: Kit.')
    render(<SearchNotices notice={{ unreadYet: ['Icons'] }} />)
    expect(text()).toContain('Not searched yet, still being indexed: Icons.')
    render(<SearchNotices notice={{ partial: ['Acme DS'], checked: [{ name: 'Acme DS', minutes: 0 }] }} />)
    expect(text()).toContain('Acme DS was last checked less than a minute ago.')
  })
})

describe('SRS-23 FR-5.4: Settings', () => {
  it('SRS-23 AC-12: Settings shows the decided text, word for word as in the SRS', () => {
    expect(readFileSync('.gluecharm/docs/srs/srs-23.md', 'utf8')).toContain(`"${PRIVACY_TEXT}"`)
    render(<SettingsForm />)
    const section = $('[aria-labelledby="project-search-title"]')
    expect(section.textContent).toContain(PRIVACY_TEXT)
    expect(section.textContent).toContain(PRIVACY_TEXTS.covered)
    expect(readFileSync('.gluecharm/docs/srs/srs-23.md', 'utf8')).toContain(`| Settings | ${PRIVACY_TEXTS.covered} |`)
    // NFR-3: what the decided text does not say
  })

  it('SRS-23 step 3: Settings has no section while project search is off', () => {
    setProjectSearchOn(false)
    render(<SettingsForm />)
    expect($('[aria-labelledby="project-search-title"]')).toBeNull()
  })
})

describe('SRS-23 FR-5.1: the count of pages (package B of step 4)', () => {
  it('SRS-23 AC-13: one line for the file, counting pages up; a retry retries all its records', () => {
    vi.useFakeTimers()
    render(<ProjectSearchBar />)
    const screens = (done) => source({ key: 'project#screens', part: 'screens', progress: { done, total: 8 } })
    index(screens(2))
    act(() => vi.advanceTimersByTime(PROGRESS_DELAY_MS))
    expect(text()).toContain('Indexing this file: page 3 of 8. You can keep working.')
    index(source(), screens(2))
    expect(container.querySelectorAll('[role="status"] p')).toHaveLength(1)
    expect(text()).not.toContain('page 3 of 8')
    index(source({ phase: 'failed' }), source({ key: 'project#screens', part: 'screens', phase: 'failed' }))
    expect(container.querySelectorAll('[role="status"] p')).toHaveLength(1)
    const retry = [...container.querySelectorAll('button')].filter((b) => b.textContent === 'Try again')
    expect(retry).toHaveLength(1)
    act(() => retry[0].click())
    expect(actions.retryIndex.mock.calls.map(([key]) => key)).toEqual(['project', 'project#screens'])
  })

  it('SRS-23 FR-5.1: when only the screens failed, the text names them', () => {
    render(<ProjectSearchBar />)
    index(source({ key: 'project#screens', part: 'screens', phase: 'failed' }))
    expect(text()).toContain('The screens of this file could not be indexed')
  })
})
