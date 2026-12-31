// @covers SRS-21 AC-1, SRS-21 AC-7, SRS-21 AC-9, SRS-21 AC-11 (FR-1, FR-2.1, FR-2.4, FR-3.7, FR-3.9, FR-4, FR-5.6, FR-6.1, FR-6.6, NFR-5).
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createRoot } from 'react-dom/client'
import FileTreePanel from '../FileTreePanel'
import { __setFileTreeTransport, resetFileTreeStoreForTests } from '@/stores/fileTreeStore'
import { $fileTreeExpanded } from '@/stores/fileTreeStore'
import { closeFileTreePanel } from '@/stores/fileTreePanelStore'
import { ClientQueryType as T } from '@/types/types'
import { geoFixture, plainFixture, makeTransport } from './geoFixture'
import { resetFileTreeThumbsForTests } from '@/stores/fileTreeThumbsStore'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const css = readFileSync(resolve(process.cwd(), 'src/components/FileTreePanel/FileTreePanel.module.css'), 'utf8')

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
const render = async (isOpen = true) => {
  await act(async () => root.render(<FileTreePanel isOpen={isOpen} onClose={() => {}} />))
  await flush()
}
const treeCalls = () => calls.filter((c) => c.type === T.GET_FILE_TREE)
const radio = (v) => q(`[role="radio"][data-view="${v}"]`)
const button = (text) => qa('button').find((b) => b.textContent.trim() === text)
const ids = () => qa('[role="treeitem"]').map((el) => el.getAttribute('data-node-id'))
const nameOf = (el) => el.getAttribute('aria-labelledby').split(' ')
  .map((id) => { const n = document.getElementById(id); return n.getAttribute('aria-label') ?? n.textContent }).join(' ')
const surface = async () => { await click(radio('surface')); await flush() }
const expandAllBtn = async () => { await click(button('Expand all')); await flush() }

const defaultReply = (type, payload) => ({ success: true, message: 'ok', payload: payload?.geometry ? geoFixture() : plainFixture() })

beforeEach(() => {
  resetFileTreeStoreForTests()
  resetFileTreeThumbsForTests()
  closeFileTreePanel()
  calls = []
  reply = defaultReply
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

describe('SRS-21 AC-1 the view bar', () => {
  it('SRS-21 AC-1 the toolbar has a radiogroup named "View" with its radios; Layers is checked first', async () => {
    await render()
    const group = q('[role="radiogroup"]')
    expect(group.getAttribute('aria-label')).toBe('View')
    const radios = [...group.querySelectorAll('[role="radio"]')]
    expect(radios.map((r) => r.textContent)).toEqual(['Layers', 'By surface', 'Design system']) // SRS-25 FR-4.8
    expect(radios.map((r) => r.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false'])
    expect(radios.every((r) => r.tagName === 'BUTTON' && r.type === 'button')).toBe(true)
  })

  it('SRS-21 AC-1 clicking By surface checks it, reads nothing and shows the surface tree', async () => {
    await render()
    expect(treeCalls()[0].payload).toEqual({ fromPanel: true, geometry: true })
    await surface()
    expect(radio('surface').getAttribute('aria-checked')).toBe('true')
    expect(radio('layers').getAttribute('aria-checked')).toBe('false')
    expect(treeCalls()).toHaveLength(1) // D-17: the switch reads nothing
    await click(item('S').querySelector(':scope > div span[title]'))
    await click(item('card').querySelector(':scope > div span[title]'))
    await click(item('btn').querySelector(':scope > div span[title]'))
    expect(item('card').querySelector('[data-node-id="btn"]')).not.toBeNull()
    expect(item('btn').querySelector('[data-node-id="lbl"]')).not.toBeNull()
    await click(radio('layers'))
    expect(treeCalls()).toHaveLength(1)
  })

  it('SRS-21 AC-1 arrow keys move and select in the radiogroup; one tab stop', async () => {
    await render()
    const group = q('[role="radiogroup"]')
    radio('layers').focus()
    expect(radio('layers').tabIndex).toBe(0)
    expect(radio('surface').tabIndex).toBe(-1)
    await key(radio('layers'), 'ArrowRight')
    await flush()
    expect(radio('surface').getAttribute('aria-checked')).toBe('true')
    expect(document.activeElement).toBe(radio('surface'))
    expect(radio('surface').tabIndex).toBe(0)
    expect(radio('layers').tabIndex).toBe(-1)
    await key(radio('surface'), 'ArrowRight')
    expect(radio('system').getAttribute('aria-checked')).toBe('true')
    await key(radio('system'), 'ArrowRight')
    expect(radio('layers').getAttribute('aria-checked')).toBe('true')
    expect(document.activeElement).toBe(radio('layers'))
    await key(radio('layers'), 'ArrowLeft')
    expect(radio('system').getAttribute('aria-checked')).toBe('true')
    await key(radio('system'), 'ArrowUp')
    expect(radio('surface').getAttribute('aria-checked')).toBe('true')
    await key(radio('surface'), 'ArrowUp')
    expect(radio('layers').getAttribute('aria-checked')).toBe('true')
    await key(radio('layers'), 'ArrowDown')
    expect(radio('surface').getAttribute('aria-checked')).toBe('true')
    expect(group.querySelectorAll('[tabindex="0"]')).toHaveLength(1)
  })

  it('SRS-21 AC-1 the choice survives closing and reopening the panel', async () => {
    await render()
    await surface()
    await render(false)
    expect(q('[role="dialog"]')).toBeNull()
    await render(true)
    expect(radio('surface').getAttribute('aria-checked')).toBe('true')
    expect(treeCalls().at(-1).payload).toEqual({ fromPanel: true, geometry: true })
  })

  it('SRS-21 AC-1 keyboard, expand/collapse, Expand all, go-to and Refresh work in By surface', async () => {
    await render()
    await surface()
    await click(radio('layers'))
    const layersBefore = [...$fileTreeExpanded.get()]
    await click(radio('surface'))
    await expandAllBtn()
    const S = item('S')
    S.focus()
    await key(S, 'ArrowDown')
    expect(document.activeElement).toBe(item('card'))
    await key(item('card'), 'ArrowRight') // already open after Expand all: moves to the first child
    expect(document.activeElement).toBe(item('btn'))
    await key(item('btn'), 'ArrowLeft') // btn is open: collapses
    expect(item('btn').getAttribute('aria-expanded')).toBe('false')
    await key(item('btn'), 'ArrowLeft') // closed: goes to the parent
    expect(document.activeElement).toBe(item('card'))
    await key(item('card'), 'ArrowLeft')
    expect(item('card').getAttribute('aria-expanded')).toBe('false')
    await key(item('card'), 'ArrowRight')
    expect(item('card').getAttribute('aria-expanded')).toBe('true')
    await key(item('card'), 'End')
    expect(document.activeElement).toBe(item(ids().at(-1)))
    await key(document.activeElement, 'Home')
    expect(document.activeElement).toBe(item('p1'))
    calls.length = 0
    reply = () => ({ success: true, message: 'ok', payload: {} })
    item('ttl').focus()
    await key(item('ttl'), 'Enter')
    await flush()
    expect(calls).toEqual([{ type: T.FOCUS_SHAPES, payload: { shapeIds: ['ttl'], select: true, zoom: true, fromPanel: true } }])
    reply = defaultReply
    await click(q('button[aria-label="Refresh"]'))
    await flush()
    expect(treeCalls().at(-1).payload).toEqual({ fromPanel: true, geometry: true })
    await click(radio('layers'))
    expect(item('lbl')).toBeNull()
    expect(item('card')).toBeNull()
    expect([...$fileTreeExpanded.get()]).toEqual(layersBefore)
    await click(q('button[aria-label="Refresh"]'))
    await flush()
    expect(treeCalls().at(-1).payload).toEqual({ fromPanel: true, geometry: true })
  })

  it('SRS-21 AC-1 states in By surface: loading text on first open, error with Retry that re-reads with geometry, truncated note with the By surface sentence (and without it in Layers)', async () => {
    // loading on first open, in By surface
    await render(false)
    await render(true)
    await surface()
    await render(false)
    let release
    reply = () => new Promise((r) => { release = r })
    await render(true)
    expect(q('[role="status"]').textContent).toContain('Reading the file')
    expect(q('[role="tree"]')).toBeNull()
    await act(async () => release({ success: false, message: 'Penpot said no.', payload: { error: 'x' } }))
    const alert = q('[role="alert"]')
    expect(alert.textContent).toContain('Couldn\u2019t read the file'.replace('\u2019', "'"))
    reply = defaultReply
    await click(alert.querySelector('button'))
    await flush()
    expect(treeCalls().at(-1).payload).toEqual({ fromPanel: true, geometry: true })
    expect(q('[role="alert"]')).toBeNull()
    expect(q('[role="tree"]')).not.toBeNull()
    // truncated note
    reply = (type, payload) => ({ success: true, message: 'ok', payload: { ...(payload?.geometry ? geoFixture() : plainFixture()), truncated: true } })
    await click(q('button[aria-label="Refresh"]'))
    await flush()
    const note = q('p[class*="truncated"]')
    expect(note.textContent).toMatch(/By surface uses only the layers that were read\.$/)
    await click(radio('layers'))
    expect(q('p[class*="truncated"]').textContent).not.toContain('By surface')
  })
})

describe('SRS-21 AC-7 Flags only', () => {
  const treeIds = () => qa('[role="treeitem"]').map((el) => el.getAttribute('data-node-id'))

  it('SRS-21 AC-7 Flags only is a toggle button with aria-pressed; it shows flagged rows and their ancestors in both views', async () => {
    await render()
    await surface()
    const toggle = button('Flags only')
    expect(toggle.getAttribute('aria-pressed')).toBe('false')
    const before = treeIds().length
    await click(toggle)
    expect(button('Flags only').getAttribute('aria-pressed')).toBe('true')
    expect(treeIds()).toEqual(['p1', 'S', 'card', 'off'])
    await click(radio('layers'))
    expect(treeIds()).toEqual(['p1', 'S', 'copy', 'off'])
    await click(button('Flags only'))
    expect(button('Flags only').getAttribute('aria-pressed')).toBe('false')
    expect(treeIds()).toEqual(['p1', 'S', 'lbl', 'btn', 'ttl', 'card', 'copy', 'off', 'grp', 'bg'])
    await click(radio('surface'))
    await expandAllBtn()
    expect(treeIds().length).toBeGreaterThan(before)
    expect(treeIds()).toContain('lbl')
  })

  it('SRS-21 AC-7 Flags only with nothing flagged shows the empty text and no tree', async () => {
    const clean = geoFixture()
    clean.pages[0].children[0].children = [{ id: 'ok', name: 'Header', type: 'text', box: { x: 10, y: 10, width: 50, height: 20 } }]
    reply = () => ({ success: true, message: 'ok', payload: clean })
    await render()
    await click(button('Flags only'))
    const status = qa('[role="status"]').find((e) => e.textContent.includes('No flagged layers'))
    expect(status.textContent).toBe('No flagged layers. Turn off Flags only to see every layer.')
    expect(q('[role="tree"]')).toBeNull()
    await click(button('Flags only'))
    expect(q('[role="tree"]')).not.toBeNull()
  })
})

describe('SRS-21 AC-9 rows in By surface', () => {
  it('SRS-21 AC-9 "not grouped" and the dashed-guide marker appear only on surface nesting', async () => {
    await render()
    await surface()
    await expandAllBtn()
    for (const id of ['card', 'btn']) {
      expect(rowOf(id).querySelector('[data-tag="not-grouped"]').textContent).toBe('not grouped')
      expect(item(id).querySelector(':scope > ul').getAttribute('data-nesting')).toBe('surface')
    }
    for (const id of ['S', 'grp', 'p1']) {
      expect(rowOf(id).querySelector('[data-tag="not-grouped"]')).toBeNull()
      expect(item(id).querySelector(':scope > ul').getAttribute('data-nesting')).toBe('real')
    }
    await click(radio('layers'))
    await expandAllBtn()
    expect(q('[data-tag="not-grouped"]')).toBeNull()
    expect(q('[data-nesting="surface"]')).toBeNull()
    expect(qa('[data-nesting]').length).toBeGreaterThan(0)
    for (const ul of qa('ul[role="group"]')) expect(ul.getAttribute('data-nesting')).toBe('real')
    // the dashed guide rule is scoped to surface nesting and is the only dashed rule
    expect(css).toMatch(/\.group\[data-nesting='surface'\]::before\s*\{[^}]*dashed/)
    expect((css.replace(/\/\*[\s\S]*?\*\//g, '').match(/dashed/g) ?? []).length).toBe(1)
    // FR-7.5: every group has a solid guide, strengthened by :has on hover and focus
    expect(css).toMatch(/\.group::before\s*\{[^}]*border-left:\s*1px solid var\(--ft-guide\)/)
    expect(css).toMatch(/:has\([^)]*\)::before\s*\{[^}]*var\(--ft-guide-strong\)/)
  })
})

describe('SRS-21 AC-11 stack rows', () => {
  it('SRS-21 AC-11 a stack is one row with "+1 stacked"; go-to sends every member id; the row shows its members\' flags', async () => {
    await render()
    await surface()
    await expandAllBtn()
    expect(item('copy')).toBeNull()
    const tag = rowOf('card').querySelector('[data-tag="stacked"]')
    expect(tag.textContent).toBe('+1 stacked')
    expect(tag.getAttribute('title')).toBe('Rectangle 2')
    const dot = rowOf('card').querySelector('[role="img"]')
    expect(dot.getAttribute('aria-label')).toBe('Generic name')
    const go = rowOf('card').querySelector('button')
    expect(go.getAttribute('aria-label')).toBe('Go to Card and 1 stacked')
    calls.length = 0
    reply = () => ({ success: true, message: 'ok', payload: {} })
    await click(go)
    await flush()
    expect(calls).toEqual([{ type: T.FOCUS_SHAPES, payload: { shapeIds: ['card', 'copy'], select: true, zoom: true, fromPanel: true } }])
    reply = defaultReply
    await click(radio('layers'))
    await expandAllBtn()
    expect(item('copy')).not.toBeNull()
    expect(rowOf('copy').querySelector('[role="img"]').getAttribute('aria-label')).toBe('Generic name')
    expect(rowOf('copy').querySelector('[data-tag="stacked"]')).toBeNull()
    calls.length = 0
    reply = () => ({ success: true, message: 'ok', payload: {} })
    await click(rowOf('copy').querySelector('button'))
    await flush()
    expect(calls[0].payload.shapeIds).toEqual(['copy'])
  })
})

describe('SRS-21 AC-5 summary line', () => {
  it('SRS-21 AC-5 a screen row shows its summary line in By surface only', async () => {
    await render()
    expect(q('[id$="-summary"]')).toBeNull() // Layers, tree without geometry
    await surface()
    const summary = document.getElementById('ft-S-summary')
    expect(summary.textContent).toBe('9 layers \u00b7 3 texts \u00b7 3 shapes \u00b7 1 group \u00b7 1 other \u00b7 1 stacked \u00b7 3 loose')
    expect(item('S').getAttribute('aria-describedby')).toBe('ft-S-summary')
    expect(item('S').getAttribute('aria-expanded')).toBe('false') // shown while collapsed
    expect(qa('[id$="-summary"]')).toHaveLength(1)
    await click(radio('layers'))
    expect(q('[id$="-summary"]')).toBeNull() // geometry tree, Layers view
    expect(item('S').hasAttribute('aria-describedby')).toBe(false)
  })
})

describe('SRS-21 AC-6 role labels', () => {
  it('SRS-21 AC-6 role labels: "probably a button", "probably a card"; none on groups, boards, components or in Layers', async () => {
    await render()
    await surface()
    await expandAllBtn()
    expect(rowOf('btn').querySelector('[data-tag="role"]').textContent).toBe('probably a button')
    expect(rowOf('card').querySelector('[data-tag="role"]').textContent).toBe('probably a card')
    for (const id of ['S', 'grp', 'p1', 'ttl']) expect(rowOf(id).querySelector('[data-tag="role"]')).toBeNull()
    await click(radio('layers'))
    expect(q('[data-tag="role"]')).toBeNull()
  })
})

describe('SRS-21 AC-8 chips and blocks', () => {
  it('SRS-21 AC-8 role, not-grouped and stacked tags are chips; screens and pages are blocks; counts are tinted', async () => {
    await render()
    await surface()
    await expandAllBtn()
    const role = (id) => rowOf(id).querySelector('[data-tag="role"]')
    expect(role('btn').getAttribute('data-role')).toBe('button')
    expect(role('btn').className).toMatch(/chip/)
    expect(role('card').getAttribute('data-role')).toBe('card')
    expect(role('card').textContent).toBe('probably a card')
    const loose = rowOf('card').querySelector('[data-tag="not-grouped"]')
    expect(loose.className).toMatch(/chip/)
    expect(loose.textContent).toBe('not grouped')
    const stack = q('[data-tag="stacked"]')
    expect(stack.className).toMatch(/chip/)
    expect(stack.textContent).toMatch(/stacked/)
    expect(item('p1').getAttribute('data-block')).toBe('page')
    expect(item('S').getAttribute('data-block')).toBe('screen')
    expect(item('grp').hasAttribute('data-block')).toBe(false)
    expect(item('card').hasAttribute('data-block')).toBe(false)
    const summary = document.getElementById('ft-S-summary')
    expect(summary.querySelector('span[data-kind="text"]').textContent).toBe('3')
    expect(summary.textContent).toBe('9 layers \u00b7 3 texts \u00b7 3 shapes \u00b7 1 group \u00b7 1 other \u00b7 1 stacked \u00b7 3 loose')
    await click(radio('layers'))
    expect(item('p1').getAttribute('data-block')).toBe('page')
    expect(item('S').getAttribute('data-block')).toBe('screen')
  })
})

describe('SRS-21 AC-7 flag dot', () => {
  it('SRS-21 AC-7 the flag dot has a tooltip and an accessible name that list the flags, and is part of the treeitem\'s name', async () => {
    await render()
    // D-17: every read has geometry, so Layers shows the geometry flags at once (FR-6.4)
    await expandAllBtn()
    const early = rowOf('off').querySelector('[role="img"]')
    expect(early.getAttribute('aria-label')).toBe('Generic name; Off screen')
    await surface()
    await expandAllBtn()
    const dot = rowOf('off').querySelector('[role="img"]')
    expect(dot.getAttribute('title')).toBe('Generic name; Off screen')
    expect(dot.getAttribute('aria-label')).toBe('Generic name; Off screen')
    expect(dot.getAttribute('data-flags')).toBe('generic-name off-screen')
    expect(nameOf(item('off'))).toBe('Shape Rectangle 3 Generic name; Off screen')
    expect(rowOf('ttl').querySelector('[role="img"]')).toBeNull()
    expect(rowOf('p1').querySelector('[role="img"]')).toBeNull()
  })

  it('SRS-21 AC-7 a hidden layer shows the "hidden" tag and the dot "Hidden"', async () => {
    const fx = geoFixture()
    fx.pages[0].children[0].children.find((n) => n.id === 'ttl').hidden = true
    reply = () => ({ success: true, message: 'ok', payload: fx })
    await render()
    await expandAllBtn()
    expect(rowOf('ttl').textContent).toContain('hidden')
    expect(rowOf('ttl').querySelector('[role="img"]').getAttribute('aria-label')).toBe('Hidden')
  })
})

describe('SRS-21 AC-8 icon kinds', () => {
  it('SRS-21 AC-8 shapes and images have their own icon kind and label', async () => {
    const fx = geoFixture()
    fx.pages[0].children[0].children.push({ id: 'pic', name: 'Photo', type: 'image', box: { x: 300, y: 500, width: 40, height: 40 } })
    reply = () => ({ success: true, message: 'ok', payload: fx })
    await render()
    await expandAllBtn()
    for (const id of ['card', 'pic']) {
      const icon = rowOf(id).querySelector('[data-kind]')
      expect(icon.getAttribute('data-kind')).toBe(id === 'card' ? 'shape' : 'image')
      expect(icon.getAttribute('aria-hidden')).toBe('true')
    }
    expect(rowOf('card').querySelector('[id$="-kind"]').textContent).toBe('Shape')
    expect(rowOf('pic').querySelector('[id$="-kind"]').textContent).toBe('Image')
    expect(rowOf('S').querySelector('[data-kind]').getAttribute('data-kind')).toBe('board')
  })
})

describe('SRS-21 AC-8 colour is never alone', () => {
  it('SRS-21 AC-8 every icon has a text kind label and every flag dot a title and an equal aria-label, in both views', async () => {
    await render()
    await surface()
    for (const view of ['surface', 'layers']) {
      await click(radio(view))
      await expandAllBtn()
      const icons = qa('svg[data-kind]')
      expect(icons.length).toBeGreaterThan(3)
      for (const icon of icons) {
        const label = icon.parentElement.querySelector('[id$="-kind"]')
        expect(label?.textContent.trim(), view).toBeTruthy()
      }
      const dots = qa('[role="treeitem"] [role="img"]')
      expect(dots.length).toBeGreaterThan(0)
      for (const dot of dots) {
        expect(dot.getAttribute('title')).toBeTruthy()
        expect(dot.getAttribute('aria-label')).toBe(dot.getAttribute('title'))
      }
    }
  })
})

describe('SRS-21 AC-1 NFR-5 width', () => {
  it('SRS-21 AC-1 NFR-5 the row structure keeps the go-to button in view', async () => {
    await render()
    await surface()
    await expandAllBtn()
    for (const el of qa('[role="treeitem"]')) {
      const row = el.querySelector(':scope > div')
      expect(row.lastElementChild.tagName).toBe('BUTTON')
      expect(row.querySelectorAll(':scope > span[class*="tags"]')).toHaveLength(1)
    }
    const rule = (sel) => {
      const m = css.match(new RegExp('(?:^|\\n)' + sel.replace(/[.[\]']/g, '\\$&') + '\\s*\\{([^}]*)\\}'))
      return m ? m[1] : ''
    }
    expect(rule('.tags')).toMatch(/min-width:\s*0/)
    expect(rule('.tags')).toMatch(/overflow:\s*hidden/)
    expect(rule('.name')).toMatch(/min-width:\s*\d+px/)
    expect(rule('.goBtn') + css.match(/\.refreshBtn,\s*\.dismiss,\s*\.goBtn\s*\{[^}]*\}/)[0]).toMatch(/flex-shrink:\s*0/)
    expect(rule('.flagDot')).toMatch(/flex-shrink:\s*0/)
    expect(rule('.summary')).toMatch(/white-space:\s*normal/)
    expect(rule('.row')).toMatch(/min-width:\s*0/)
  })
})
