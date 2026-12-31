// @covers SRS-19 AC-1, AC-6, AC-7, AC-8, AC-9, AC-10 (FR-2.2, FR-4, FR-5, FR-6, FR-7, NFR-3).
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import FileTreePanel from '../FileTreePanel'
import { __setFileTreeTransport, resetFileTreeStoreForTests, $fileTree, $fileTreeExpanded } from '@/stores/fileTreeStore'
import { $isFileTreePanelClosing, requestCloseFileTreePanel, closeFileTreePanel } from '@/stores/fileTreePanelStore'
import { ClientQueryType as T } from '@/types/types'
import { makeTransport } from './geoFixture'
import { resetFileTreeThumbsForTests } from '@/stores/fileTreeThumbsStore'
import { $beautyLint, $beautyFile, ignoreFinding, __resetBeautyLint } from '@/stores/beautyLintStore'
import { $guardrailsV2 } from '@/stores/settingsStore'
import { setOld } from '@/stores/__tests__/guardrailsTestKit'
import * as settings from '@/stores/settingsStore'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const fixture = (over = {}) => ({
  currentPageId: 'p2',
  pages: [
    { id: 'p1', name: 'Home', isCurrent: false, children: [{ id: 'h1', name: 'Landing', type: 'board', children: [] }] },
    {
      id: 'p2', name: 'Work', isCurrent: true,
      children: [
        { id: 'card', name: 'Card 1', type: 'board', component: { name: 'Card' }, children: [{ id: 'cardT', name: 'Label', type: 'text' }] },
        { id: 'hero', name: 'Hero with a very long name that must be shown in full in the title', type: 'board', children: [
          { id: 'grp', name: 'Cards', type: 'group', children: [{ id: 'txt', name: 'Title', type: 'text' }] },
          { id: 'sec', name: 'Secret', type: 'rectangle', hidden: true },
        ] },
      ],
    },
    { id: 'p3', name: 'Empty', isCurrent: false, children: [] },
  ],
  nodeCount: 7, truncated: false, caps: { maxNodes: 2000, maxDepth: 12, readBudgetMs: 4000 },
  ...over,
})

let container
let root
let calls
let reply
const flush = () => act(async () => { await Promise.resolve() })
const q = (sel) => document.body.querySelector(sel)
const qa = (sel) => [...document.body.querySelectorAll(sel)]
const item = (id) => q(`[data-node-id="${id}"]`)
const rowOf = (id) => item(id).querySelector(':scope > div')
const click = (el) => act(() => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
const key = (el, k) => act(() => { el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })) })
const render = async (isOpen = true, onClose = () => {}) => {
  await act(async () => root.render(<FileTreePanel isOpen={isOpen} onClose={onClose} />))
  await flush()
}
const treeCalls = () => calls.filter((c) => c.type === T.GET_FILE_TREE)

beforeEach(() => {
  resetFileTreeStoreForTests()
  resetFileTreeThumbsForTests()
  closeFileTreePanel()
  calls = []
  reply = () => ({ success: true, message: 'ok', payload: fixture() })
  __setFileTreeTransport(makeTransport(calls, () => reply)) // LOOK_AT stays pending (D-17)
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
  resetFileTreeStoreForTests()
})

describe('SRS-19 AC-1 the panel shell', () => {
  it('SRS-19 AC-1 renders a dialog named "Diagnosis" in document.body with the theme wrapper; nothing when closed; closing class then onClose on animationend', async () => {
    await render(false)
    expect(q('[role="dialog"]')).toBeNull()
    expect(calls).toEqual([])
    let closed = 0
    await render(true, () => { closed += 1 })
    const dialog = q('[role="dialog"]')
    expect(dialog.getAttribute('aria-label')).toBe('Diagnosis')
    expect(dialog.parentElement.hasAttribute('data-theme')).toBe(true)
    expect(container.contains(dialog)).toBe(false)
    act(() => requestCloseFileTreePanel())
    expect($isFileTreePanelClosing.get()).toBe(true)
    expect(q('[role="dialog"]').className).toMatch(/closing/)
    expect(closed).toBe(0)
    act(() => { q('[role="dialog"]').dispatchEvent(new Event('animationend', { bubbles: true })) })
    expect(closed).toBe(1)
  })
})

describe('SRS-19 AC-9 loading and Refresh', () => {
  it('SRS-19 AC-9 opening the panel sends one GET_FILE_TREE; Refresh sends another and keeps the tree visible with the button busy', async () => {
    await render()
    expect(treeCalls()).toHaveLength(1)
    expect(treeCalls()[0].payload).toEqual({ fromPanel: true, geometry: true })
    let resolve
    reply = () => new Promise((r) => { resolve = r })
    const refresh = q('button[aria-label="Refresh"]')
    expect(refresh.getAttribute('aria-busy')).toBe('false')
    click(refresh)
    expect(treeCalls()).toHaveLength(2)
    expect(q('button[aria-label="Refresh"]').getAttribute('aria-busy')).toBe('true')
    expect(q('button[aria-label="Refresh"]').disabled).toBe(true)
    expect(q('[role="tree"]')).not.toBeNull() // old tree stays
    await act(async () => resolve({ success: true, payload: fixture() }))
    expect(q('button[aria-label="Refresh"]').getAttribute('aria-busy')).toBe('false')
  })
})

describe('SRS-19 AC-6 the tree', () => {
  it('SRS-19 AC-6 tree roles: tree, treeitem with aria-level, aria-expanded only on expandable nodes, children in role group', async () => {
    await render()
    const tree = q('[role="tree"]')
    expect(tree.getAttribute('aria-label')).toBe('Pages and layers')
    expect(item('p1').getAttribute('aria-level')).toBe('1')
    expect(item('hero').getAttribute('aria-level')).toBe('2')
    expect(item('p2').getAttribute('aria-expanded')).toBe('true')
    expect(item('p1').getAttribute('aria-expanded')).toBe('false')
    expect(item('hero').getAttribute('aria-expanded')).toBe('false')
    expect(item('card').hasAttribute('aria-expanded')).toBe(true)
    click(rowOf('hero').querySelector('span[title]'))
    expect(item('sec').hasAttribute('aria-expanded')).toBe(false)
    expect(item('grp').parentElement.getAttribute('role')).toBe('group')
    expect(item('grp').getAttribute('aria-level')).toBe('3')
  })

  it('SRS-19 AC-6 the current page is expanded and the others collapsed; the chevron and the name toggle; a leaf has no toggle', async () => {
    await render()
    expect([...$fileTreeExpanded.get()]).toEqual(['p2'])
    expect(item('hero')).not.toBeNull()
    expect(item('h1')).toBeNull()
    click(rowOf('p1').querySelector('span[title]'))
    expect(item('h1')).not.toBeNull()
    click(rowOf('p1').firstElementChild) // the chevron slot
    expect(item('h1')).toBeNull()
    expect(rowOf('hero').firstElementChild.querySelector('svg')).not.toBeNull()
    click(rowOf('hero').firstElementChild)
    expect(item('hero').getAttribute('aria-expanded')).toBe('true')
    expect(rowOf('card').firstElementChild.querySelector('svg')).not.toBeNull()
    // a leaf (text inside the card) shows no chevron
    click(rowOf('card').firstElementChild)
    expect(rowOf('cardT').firstElementChild.querySelector('svg')).toBeNull()
  })

  it('SRS-19 AC-6 Refresh keeps expanded nodes that still exist and drops the rest', async () => {
    await render()
    click(rowOf('hero').firstElementChild)
    click(rowOf('grp').firstElementChild)
    expect(item('txt')).not.toBeNull()
    const next = fixture()
    next.pages[1].children[1].children = [] // group Cards is gone
    reply = () => ({ success: true, payload: next })
    click(q('button[aria-label="Refresh"]'))
    await flush()
    expect(item('hero')).not.toBeNull()
    expect(item('grp')).toBeNull()
    expect($fileTreeExpanded.get().has('grp')).toBe(false)
    expect($fileTreeExpanded.get().has('p2')).toBe(true)
  })

  it('SRS-19 AC-6 a treeitem is named by its kind and name only, not by its go-to button or children', async () => {
    await render()
    const labelled = (id) => item(id).getAttribute('aria-labelledby').split(' ').map((i) => document.getElementById(i).textContent).join(' ')
    expect(labelled('p2')).toBe('Page Work')
    expect(labelled('card')).toBe('Component Card 1')
  })

  it('SRS-19 AC-6 shows the full name in title and the component name when it differs', async () => {
    await render()
    const hero = item('hero').querySelector('span[title]')
    expect(hero.getAttribute('title')).toBe('Hero with a very long name that must be shown in full in the title')
    expect(rowOf('card').textContent).toContain('Card 1')
    expect(rowOf('card').textContent).toContain('Card')
    expect(rowOf('p2').textContent).toContain('current')
    click(rowOf('hero').firstElementChild)
    expect(rowOf('sec').textContent).toContain('hidden')
  })
})

describe('SRS-19 AC-7 keyboard and bulk expand', () => {
  it('SRS-19 AC-7 one tab stop; Down/Up move; Right expands then moves to the first child; Left collapses then moves to the parent; Enter goes to the focused node', async () => {
    await render()
    expect(qa('[role="treeitem"][tabindex="0"]').map((e) => e.getAttribute('data-node-id'))).toEqual(['p2'])
    const p2 = item('p2')
    act(() => p2.focus())
    key(p2, 'ArrowDown')
    expect(document.activeElement).toBe(item('card'))
    expect(qa('[role="treeitem"][tabindex="0"]')).toHaveLength(1)
    key(item('card'), 'ArrowDown')
    expect(document.activeElement).toBe(item('hero'))
    key(item('hero'), 'ArrowUp')
    expect(document.activeElement).toBe(item('card'))
    key(item('hero'), 'ArrowUp') // handler is per focused item; keep going from card
    key(item('card'), 'ArrowRight') // expand
    expect(item('card').getAttribute('aria-expanded')).toBe('true')
    expect(document.activeElement).toBe(item('card'))
    key(item('card'), 'ArrowRight') // first child
    expect(document.activeElement).toBe(item('cardT'))
    key(item('cardT'), 'ArrowLeft') // leaf: to the parent
    expect(document.activeElement).toBe(item('card'))
    key(item('card'), 'ArrowLeft') // collapse
    expect(item('card').getAttribute('aria-expanded')).toBe('false')
    key(item('card'), 'ArrowLeft') // to the page
    expect(document.activeElement).toBe(item('p2'))
    calls.length = 0
    key(item('p2'), 'Enter')
    await flush()
    expect(calls).toEqual([{ type: T.OPEN_PAGE, payload: { pageId: 'p2', fromPanel: true } }])
  })

  it('SRS-19 AC-7 keys pressed on the go-to button are left alone', async () => {
    await render()
    const btn = item('card').querySelector('button')
    calls.length = 0
    key(btn, 'Enter')
    key(btn, 'ArrowDown')
    expect(calls).toEqual([])
  })

  it('SRS-19 AC-7 Expand all / Collapse all', async () => {
    await render()
    const byText = (t) => qa('button').find((b) => b.textContent === t)
    click(byText('Expand all'))
    expect(item('txt')).not.toBeNull()
    expect(item('h1')).not.toBeNull()
    click(byText('Collapse all'))
    expect(qa('[role="treeitem"]').map((e) => e.getAttribute('data-node-id'))).toEqual(['p1', 'p2', 'p3'])
  })
})

describe('SRS-19 AC-8 go to', () => {
  it('SRS-19 AC-8 every row has a "Go to <name>" button; clicking sends the payload; the panel stays open; a failed go-to shows the notice and the tree is unchanged', async () => {
    await render()
    expect(qa('button[aria-label^="Go to "]')).toHaveLength(qa('[role="treeitem"]').length)
    reply = () => ({ success: true, payload: { shapeIds: ['card'] } })
    calls.length = 0
    click(q('button[aria-label="Go to Card 1"]'))
    await flush()
    expect(calls).toEqual([{ type: T.FOCUS_SHAPES, payload: { shapeIds: ['card'], select: true, zoom: true, fromPanel: true } }])
    expect(q('[role="dialog"]')).not.toBeNull()
    const tree = $fileTree.get().tree
    reply = () => ({ success: false, message: 'Shapes not found: card.', payload: { error: 'x' } })
    click(q('button[aria-label="Go to Card 1"]'))
    await flush()
    expect(q('[role="status"]').textContent).toContain('Couldn\'t go to "Card 1". It may have been deleted or moved. Refresh to update the tree.')
    expect($fileTree.get().tree).toBe(tree)
    expect(item('card')).not.toBeNull()
    click(q('button[aria-label="Dismiss"]'))
    expect(q('[role="status"]')).toBeNull()
  })
})

describe('SRS-19 AC-10 states', () => {
  it('SRS-19 AC-10 loading text on first load', async () => {
    reply = () => new Promise(() => {})
    await render()
    expect(q('[role="status"]').textContent).toContain('Reading the file…')
    expect(q('[role="tree"]')).toBeNull()
  })

  it('SRS-19 AC-10 "No layers on this page." for an expanded empty page; "Read just now" in the toolbar', async () => {
    await render()
    expect(q('[role="dialog"]').textContent).toContain('Read just now')
    click(rowOf('p3').firstElementChild)
    expect(item('p3').textContent).toContain('No layers on this page.')
  })

  it('SRS-19 AC-10 error with the reason and Retry; Retry reloads', async () => {
    reply = () => ({ success: false, message: 'No Penpot file is open.', payload: { error: 'x' } })
    await render()
    expect(q('[role="alert"]').textContent).toContain("Couldn't read the file. No Penpot file is open.")
    expect(q('[role="tree"]')).toBeNull()
    reply = () => ({ success: true, payload: fixture() })
    click(qa('button').find((b) => b.textContent === 'Retry'))
    await flush()
    expect(q('[role="alert"]')).toBeNull()
    expect(q('[role="tree"]')).not.toBeNull()
    expect(treeCalls()).toHaveLength(2)
  })

  it('SRS-19 AC-10 the truncated note for maxNodes, maxDepth and time', async () => {
    const cases = [
      [{ truncated: true, truncatedReason: 'maxNodes', nodeCount: 2000 }, 'Showing the first 2000 layers.'],
      [{ truncated: true, truncatedReason: 'maxDepth', nodeCount: 50 }, 'Showing layers up to 12 levels deep.'],
      [{ truncated: true, truncatedReason: 'time', nodeCount: 310 }, 'The file took too long to read. Showing the first 310 layers; Refresh to try again.'],
    ]
    for (const [extra, text] of cases) {
      reply = () => ({ success: true, payload: fixture(extra) })
      await render(false)
      await render(true)
      expect(q('[role="dialog"]').textContent).toContain(text)
    }
  })

  it('SRS-19 AC-10 an expanded node with cut-off children shows the "not shown" row', async () => {
    const t = fixture({ truncated: true, truncatedReason: 'maxNodes', nodeCount: 7 })
    t.pages[1].children[1].childrenTruncated = true
    t.pages[1].children[1].childCount = 5
    reply = () => ({ success: true, payload: t })
    await render()
    click(rowOf('hero').firstElementChild)
    expect(item('hero').textContent).toContain('3 more layers not shown')
  })
})

describe('SRS-26 Reuse flags on the rows', () => {
  const asset = { type: 'colour', id: 'c', libraryId: 'l', libraryName: 'Acme DS', name: 'Red', value: { color: '#d92d20', opacity: 1 } }
  const finding = (id) => ({ key: `k-${id}`, rule: 'R-1', level: 'warning', message: 'm', shapes: [{ id, name: id }], owner: { id: 'u', name: 'Work', path: [] }, asset })
  const lint = (ids, pageId = 'p2') => act(() => {
    $beautyLint.set({ status: 'idle', old: false, notice: null, result: { signature: String(Math.random()), scope: { kind: 'page', pageId, pageName: 'Work', shapeIds: [] }, findings: ids.map(finding), units: [], truncated: false, dropped: 0 } })
  })
  const flag = (id) => item(id)?.querySelector(':scope > div [data-flags]')?.getAttribute('aria-label') ?? null

  beforeEach(() => { __resetBeautyLint(); setOld(settings) })
  afterEach(() => { __resetBeautyLint() })

  it('AC-10: rows of other pages have no Reuse flags', async () => {
    await render()
    lint(['card'])
    expect(flag('card')).toBe('Not linked')
    lint(['card'], 'p1')
    expect(flag('card')).toBeNull()
  })

  it('AC-10: an ignored finding flags nothing', async () => {
    await render()
    lint(['card', 'hero'])
    act(() => { ignoreFinding(finding('card'), 'not-a-problem') })
    expect(Object.keys($beautyFile.get().ignored)).toEqual(['k-card'])
    expect(flag('card')).toBeNull()
    expect(flag('hero')).toBe('Not linked')
  })

  it('AC-10 (FR-4.9): with Show me off for R-1 the row has no "Not linked"', async () => {
    await render()
    lint(['card'])
    const v2 = $guardrailsV2.get()
    act(() => { $guardrailsV2.set({ ...v2, rules: { ...v2.rules, 'R-1': { ...v2.rules['R-1'], warning: { ...v2.rules['R-1']?.warning, show: false } } } }) })
    expect(flag('card')).toBeNull()
    act(() => { $guardrailsV2.set(v2) })
  })
})
