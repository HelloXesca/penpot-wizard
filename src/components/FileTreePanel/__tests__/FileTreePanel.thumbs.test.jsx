// @covers SRS-21 AC-12 (FR-8.1 to FR-8.8, D-16).
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { act } from 'react'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createRoot } from 'react-dom/client'
import FileTreePanel from '../FileTreePanel'
import { __setFileTreeTransport, resetFileTreeStoreForTests } from '@/stores/fileTreeStore'
import { resetFileTreeThumbsForTests } from '@/stores/fileTreeThumbsStore'
import { closeFileTreePanel } from '@/stores/fileTreePanelStore'
import { ClientQueryType as T } from '@/types/types'
import { geoFixture, pngBytes } from './geoFixture'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const css = readFileSync(resolve(process.cwd(), 'src/components/FileTreePanel/FileTreePanel.module.css'), 'utf8')

const B = (x, y, width, height) => ({ x, y, width, height })
function thumbFixture() {
  const t = geoFixture()
  const S = t.pages[0].children[0]
  S.children.push(
    { id: 'hid', name: 'Hidden thing', type: 'rectangle', paint: true, hidden: true, box: B(5, 5, 30, 30) },
    { id: 'nobox', name: 'No box', type: 'text' },
  )
  t.pages.push({ id: 'p2', name: 'Page 2', isCurrent: false, children: [{ id: 'o1', name: 'Other', type: 'rectangle', paint: true, box: B(0, 0, 50, 50) }] })
  return t
}

let container
let root
let calls
let looks
let nUrl
let origCreate
let origRevoke
let treeData
const flush = () => act(async () => { for (let i = 0; i < 4; i++) await Promise.resolve() })
const q = (sel) => document.body.querySelector(sel)
const qa = (sel) => [...document.body.querySelectorAll(sel)]
const item = (id) => q(`[data-node-id="${id}"]`)
const rowOf = (id) => item(id).querySelector(':scope > div')
const slot = (id) => rowOf(id).querySelector('[data-thumb]')
const click = (el) => act(() => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
const key = (el, k) => act(() => { el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })) })
const hover = (el) => act(() => { el.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); el.dispatchEvent(new MouseEvent('mouseenter')) })
const unhover = (el) => act(() => { el.dispatchEvent(new MouseEvent('mouseout', { bubbles: true })); el.dispatchEvent(new MouseEvent('mouseleave')) })
const render = async (isOpen = true) => {
  await act(async () => root.render(<FileTreePanel isOpen={isOpen} onClose={() => {}} />))
  await flush()
}
const radio = (v) => q(`[role="radio"][data-view="${v}"]`)
const button = (text) => qa('button').find((b) => b.textContent.trim() === text)
const surface = async () => { await click(radio('surface')); await flush() }
const expandAllBtn = async () => { await click(button('Expand all')); await flush() }
const ids = () => qa('[role="treeitem"]').map((el) => el.getAttribute('data-node-id'))
const answer = async (i, imgs, fail) => {
  looks[i].resolve(fail ? { success: false, message: 'x', payload: {} } : { success: true, message: 'ok', payload: { images: imgs } })
  await flush()
}
const png = (id) => ({ id, data: new Uint8Array([1, 2, 3]), scale: 1 })
// D-22: a screen image is a real PNG whose size follows the sent scale (the screen is 400x800)
const screenImg = (e) => ({ id: e.id, data: pngBytes(Math.round(400 * e.scale), Math.round(800 * e.scale)), scale: e.scale })
const isScreenExport = (e) => e.id === 'S' && Math.abs(e.scale - 256 / 800) > 1e-6
const realImg = (e) => (isScreenExport(e) ? screenImg(e) : png(e.id))
const lookIds = (i) => looks[i].payload.exports.map((e) => e.id)
const treeGetCalls = () => calls.filter((c) => c.type === T.GET_FILE_TREE)
const lookCalls = () => calls.filter((c) => c.type === T.LOOK_AT)
const open = async () => { await render(); await surface(); await expandAllBtn() }
const openLayers = async () => { await render(); await expandAllBtn() }
// answer every pending look with a PNG per id, until none is left
const answerAll = async () => {
  for (let i = 0; i < 20; i++) {
    if (!looks[i]) break
    if (looks[i].done) continue
    looks[i].done = true
    await answer(i, looks[i].payload.exports.map((e) => png(e.id)))
  }
}

// answer every pending look with imgFor(export) per export; the screen image is a real PNG unless the override says otherwise
const answerAllWith = async (imgFor = realImg) => {
  for (let i = 0; i < 20; i++) {
    if (!looks[i]) break
    if (looks[i].done) continue
    looks[i].done = true
    await answer(i, looks[i].payload.exports.map(imgFor))
  }
}
const answerAllReal = () => answerAllWith(realImg)
const allExports = () => lookCalls().flatMap((c) => c.payload.exports)
const cropOf = (id) => slot(id).querySelector('[data-thumb-crop]')

beforeEach(() => {
  resetFileTreeStoreForTests()
  resetFileTreeThumbsForTests()
  closeFileTreePanel()
  calls = []
  looks = []
  nUrl = 0
  treeData = thumbFixture
  origCreate = URL.createObjectURL
  origRevoke = URL.revokeObjectURL
  URL.createObjectURL = vi.fn(() => `blob:thumb-${nUrl++}`)
  URL.revokeObjectURL = vi.fn()
  __setFileTreeTransport((type, payload) => {
    calls.push({ type, payload })
    if (type === T.GET_FILE_TREE) return Promise.resolve({ success: true, message: 'ok', payload: treeData() })
    if (type === T.LOOK_AT) return new Promise((r) => looks.push({ payload, resolve: r }))
    return Promise.resolve({ success: true, payload: {} })
  })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
  URL.createObjectURL = origCreate
  URL.revokeObjectURL = origRevoke
  vi.unstubAllGlobals()
  resetFileTreeStoreForTests()
  resetFileTreeThumbsForTests()
})

describe('SRS-21 AC-12 thumbnails', () => {
  it('SRS-21 AC-12 slots and one LOOK_AT appear in Layers right after open, and the same in By surface (D-17)', async () => {
    await render()
    expect(qa('[data-thumb]').length).toBeGreaterThan(0)
    expect(lookCalls()).toHaveLength(1)
    expect(treeGetCalls().every((c) => c.payload.geometry === true)).toBe(true)
    await expandAllBtn()
    expect(qa('[data-thumb]').length).toBeGreaterThan(5)
    await surface()
    await expandAllBtn()
    expect(qa('[data-thumb]').length).toBeGreaterThan(5)
    expect(lookCalls()).toHaveLength(1) // one in flight, nothing more until its reply
    expect(treeGetCalls()).toHaveLength(1) // the switch read nothing
  })

  it('SRS-21 AC-12 the request is LOOK_AT export with fromPanel: true, at most 6 ids, each with the D-18 scale', async () => {
    await open()
    const p = lookCalls()[0].payload
    expect(p.step).toBe('export')
    expect(p.fromPanel).toBe(true)
    expect(p.exports.length).toBeGreaterThanOrEqual(1)
    expect(p.exports.length).toBeLessThanOrEqual(6)
    const S = p.exports.find((e) => e.id === 'S')
    expect(S.scale).toBeCloseTo(256 / 800)
  })

  it('SRS-21 AC-12 never two requests at once: the second goes out only after the first reply', async () => {
    await open()
    expect(looks).toHaveLength(1)
    await flush()
    expect(looks).toHaveLength(1)
    await answer(0, lookIds(0).map(png))
    expect(looks).toHaveLength(2)
    const pair = (e) => `${e.id}@${e.scale}`
    expect(looks[1].payload.exports.some((e) => looks[0].payload.exports.map(pair).includes(pair(e)))).toBe(false)
  })

  it('SRS-21 AC-12 each id is requested once per tree read, also after collapse and expand and a view round trip', async () => {
    await open()
    await answerAll()
    // D-22: the screen image and the screen row are two exports of the same id, at two scales
    const asked = lookCalls().flatMap((c) => c.payload.exports.map((e) => `${e.id}@${e.scale}`))
    expect(new Set(asked).size).toBe(asked.length)
    const n = lookCalls().length
    await click(button('Collapse all'))
    await expandAllBtn()
    await click(radio('layers'))
    await click(radio('surface'))
    await flush()
    expect(lookCalls()).toHaveLength(n)
  })

  it('SRS-21 AC-12 only rows on screen are requested (IntersectionObserver); rows under a collapsed parent are not', async () => {
    const made = []
    class FakeIO {
      constructor(cb) { this.cb = cb; this.els = []; made.push(this) }
      observe(el) { this.els.push(el) }
      disconnect() { this.els = [] }
    }
    vi.stubGlobal('IntersectionObserver', FakeIO)
    await render()
    await surface()
    await expandAllBtn()
    expect(lookCalls()).toHaveLength(0)
    const io = made.at(-1)
    const rowCard = rowOf('card')
    expect(io.els).toContain(rowCard)
    await act(async () => { io.cb([{ target: rowCard, isIntersecting: true }]) })
    await flush()
    expect(lookCalls()).toHaveLength(1)
    expect(lookIds(0)).toEqual(['S']) // D-22: the card is a crop row, so its screen is asked for, not the card
    await answer(0, [screenImg(looks[0].payload.exports[0])])
    await click(button('Collapse all'))
    await flush()
    expect(ids()).not.toContain('card')
    expect(lookCalls()).toHaveLength(1)
  })

  it('SRS-21 AC-12 hidden rows, rows without a box, pages and rows on another page are never requested', async () => {
    await open()
    expect(ids()).toEqual(expect.arrayContaining(['hid', 'nobox', 'o1', 'p2'])) // Expand all shows them
    await answerAll()
    await flush()
    await answerAll()
    const asked = lookCalls().flatMap((c) => c.payload.exports.map((e) => e.id))
    expect(asked.length).toBeGreaterThan(0)
    for (const bad of ['hid', 'nobox', 'p1', 'p2', 'o1']) expect(asked).not.toContain(bad)
  })

  it('SRS-21 AC-12 a row on another page has an empty slot with the tooltip "Open this page to see thumbnails"', async () => {
    await open()
    const s = slot('o1')
    expect(s.getAttribute('data-thumb')).toBe('other-page')
    expect(s.getAttribute('title')).toBe('Open this page to see thumbnails')
    expect(s.getAttribute('aria-label')).toBe('Open this page to see thumbnails')
    expect(s.children).toHaveLength(0)
    expect(slot('hid').getAttribute('data-thumb')).toBe('empty')
    expect(slot('nobox').getAttribute('data-thumb')).toBe('empty')
    expect(slot('p1').getAttribute('data-thumb')).toBe('page') // D-19: a page icon, not a thumbnail
  })

  it('SRS-21 AC-12 loading shows the placeholder, a reply shows the image with object-fit contain on a neutral background', async () => {
    await open()
    const first = lookIds(0)[0]
    expect(slot(first).getAttribute('data-thumb')).toBe('loading')
    expect(slot(first).querySelector('img')).toBeNull()
    await answer(0, lookIds(0).map(png))
    expect(slot(first).getAttribute('data-thumb')).toBe('ready')
    const img = slot(first).querySelector('img')
    expect(img.getAttribute('src')).toMatch(/^blob:thumb-/)
    expect(img.getAttribute('alt')).toMatch(/^Preview of /)
    const rule = (sel) => css.match(new RegExp('(?:^|\\n)' + sel.replace(/[.[\]']/g, '\\$&') + '\\s*\\{([^}]*)\\}'))?.[1] ?? ''
    expect(rule('.thumbImg')).toMatch(/object-fit:\s*contain/)
    expect(css).toMatch(/\.thumb\[data-thumb='ready'\][^{]*\{[^}]*background-color:\s*var\(--background-tertiary\)/)
  })

  it('SRS-21 AC-12 a failed export shows the "No preview" mark and is not retried until Refresh (per-id error and whole-request failure)', async () => {
    await open()
    const first = lookIds(0)
    await answer(0, [{ id: first[0], error: 'gone' }, ...first.slice(1).map(png)])
    const mark = slot(first[0])
    expect(mark.getAttribute('data-thumb')).toBe('failed')
    expect(mark.getAttribute('role')).toBe('img')
    expect(mark.getAttribute('aria-label')).toBe('No preview')
    expect(mark.getAttribute('title')).toBe('No preview')
    expect(mark.querySelector('svg')).not.toBeNull()
    expect(looks[1]).toBeDefined()
    const second = lookIds(1)
    await answer(1, null, true)
    expect(second.map((id) => slot(id).getAttribute('data-thumb'))).toEqual(second.map(() => 'failed'))
    const later = lookCalls().slice(2).flatMap((c) => c.payload.exports.map((e) => e.id))
    for (const id of [first[0], ...second]) expect(later).not.toContain(id)
    const n = lookCalls().length
    await flush()
    expect(lookCalls()).toHaveLength(n)
    // D-22: the failed row's own id is asked once; the second export of that id is the screen image, at another scale
    const ofFirst = lookCalls().flatMap((c) => c.payload.exports).filter((e) => e.id === first[0])
    expect(ofFirst).toHaveLength(2)
    expect(new Set(ofFirst.map((e) => e.scale)).size).toBe(2)
  })

  it('SRS-21 AC-12 an image that cannot be shown turns into the "No preview" mark', async () => {
    await open()
    const id = lookIds(0)[0]
    await answer(0, lookIds(0).map(png))
    await act(async () => { slot(id).querySelector('img').dispatchEvent(new Event('error')) })
    const mark = slot(id)
    expect(mark.getAttribute('data-thumb')).toBe('failed')
    expect(mark.getAttribute('role')).toBe('img')
    expect(mark.getAttribute('aria-label')).toBe('No preview')
    expect(mark.getAttribute('title')).toBe('No preview')
    expect(mark.querySelector('img')).toBeNull()
    const row = item(id)
    row.focus()
    const space = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true })
    await act(async () => { row.dispatchEvent(space) })
    expect(q('[role="tooltip"]')).toBeNull()
    expect(space.defaultPrevented).toBe(false)
  })

  it('SRS-21 AC-12 after Refresh a valid image replaces a broken one', async () => {
    await open()
    const id = lookIds(0)[0]
    await answer(0, lookIds(0).map(png))
    await act(async () => { slot(id).querySelector('img').dispatchEvent(new Event('error')) })
    expect(slot(id).getAttribute('data-thumb')).toBe('failed')
    await click(q('button[aria-label="Refresh"]'))
    await flush()
    for (let i = 0; i < 20; i++) {
      const pending = looks.findIndex((l) => !l.done)
      if (pending < 0) break
      looks[pending].done = true
      await answer(pending, looks[pending].payload.exports.map((e) => png(e.id)))
    }
    expect(slot(id).getAttribute('data-thumb')).toBe('ready')
    expect(slot(id).querySelector('img')).not.toBeNull()
  })

  it('SRS-21 AC-12 a reply that arrives after Refresh is ignored; thumbnails are dropped, their URLs revoked and requested again for the new read', async () => {
    await open()
    const first = lookIds(0)
    await answer(0, first.map(png))
    expect(URL.createObjectURL).toHaveBeenCalledTimes(first.length)
    const inFlight = looks.length - 1
    expect(inFlight).toBe(1)
    const stale = lookIds(inFlight)
    await hover(slot(first[0]))
    expect(q('[role="tooltip"]')).not.toBeNull()
    await click(q('button[aria-label="Refresh"]'))
    await flush()
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(first.length)
    expect(q('[role="tooltip"]')).toBeNull()
    expect(qa('[aria-describedby]').some((el) => el.getAttribute('aria-describedby').includes('ft-preview'))).toBe(false)
    const created = URL.createObjectURL.mock.calls.length
    await answer(inFlight, stale.map(png))
    expect(URL.createObjectURL.mock.calls.length).toBe(created)
    expect(looks).toHaveLength(inFlight + 2)
    const again = lookIds(inFlight + 1)
    expect(again.some((id) => first.includes(id))).toBe(true)
    expect(slot(first[0]).getAttribute('data-thumb')).toBe('loading')
  })

  it('SRS-21 AC-12 page rows show an aria-hidden page icon in the slot in both views; a hidden layer slot stays empty; no page id is requested (D-19)', async () => {
    await openLayers()
    for (const view of ['layers', 'surface']) {
      if (view === 'surface') { await surface(); await expandAllBtn() }
      for (const pid of ['p1', 'p2']) {
        const icon = slot(pid).querySelector('svg')
        expect(icon).not.toBeNull()
        expect(icon.getAttribute('aria-hidden')).toBe('true')
        expect(slot(pid).querySelector('img')).toBeNull()
      }
      expect(slot('hid').querySelector('svg')).toBeNull()
      expect(slot('hid').getAttribute('data-thumb')).toBe('empty')
    }
    await answerAll()
    await flush()
    await answerAll()
    const asked = lookCalls().flatMap((c) => c.payload.exports.map((e) => e.id))
    expect(asked).not.toContain('p1')
    expect(asked).not.toContain('p2')
  })

  it('SRS-21 AC-12 a loading slot shows a spinner (D-20); the CSS has no pulse and a static ring for reduced motion', async () => {
    await open()
    const first = lookIds(0)[0]
    expect(slot(first).getAttribute('data-thumb')).toBe('loading')
    expect(slot(first).getAttribute('aria-hidden')).toBe('true')
    expect(slot(first).querySelector('[data-thumb-spinner]')).not.toBeNull()
    expect(css).not.toMatch(/thumbPulse/)
    expect(css).toMatch(/\.thumbSpin\s*\{[^}]*animation:\s*spin 0\.8s linear infinite/)
    expect(css).toMatch(/prefers-reduced-motion: reduce\)\s*\{\s*\.thumbSpin\s*\{\s*animation:\s*none/)
    await answer(0, lookIds(0).map(png))
    expect(slot(first).querySelector('[data-thumb-spinner]')).toBeNull()
  })

  it('SRS-21 AC-12 the preview of a long, thin object is up to 320 px wide (D-21)', async () => {
    treeData = () => {
      const t = thumbFixture()
      t.pages[0].children[0].children.push({ id: 'line', name: 'Line', type: 'rectangle', paint: true, box: B(0, 0, 400, 20) })
      return t
    }
    await open()
    await answerAll()
    await flush()
    await answerAll()
    await hover(slot('line'))
    const big = q('#ft-preview img')
    expect(big.style.width).toBe('320px')
    expect(big.style.height).toBe('16px')
    await unhover(slot('line'))
  })

  it('SRS-21 AC-12 on a narrow window the preview shrinks and stays inside it (D-21)', async () => {
    const w = window.innerWidth
    try {
      treeData = () => {
        const t = thumbFixture()
        t.pages[0].children[0].children.push({ id: 'line', name: 'Line', type: 'rectangle', paint: true, box: B(0, 0, 400, 20) })
        return t
      }
      await open()
      await answerAll()
      await flush()
      await answerAll()
      window.innerWidth = 300
      await hover(slot('line'))
      const tip = q('#ft-preview')
      const width = parseInt(tip.querySelector('img').style.width, 10)
      const left = parseInt(tip.style.left, 10)
      expect(left).toBeGreaterThanOrEqual(8)
      expect(left + width + 18).toBeLessThanOrEqual(300)
      await unhover(slot('line'))
    } finally {
      window.innerWidth = w
    }
  })

  it('SRS-21 AC-12 there is no Thumbnails toggle in either view (FR-8.6)', async () => {
    await render()
    expect(button('Thumbnails')).toBeUndefined()
    expect(q('[aria-label="Thumbnails"]')).toBeNull()
    await surface()
    expect(button('Thumbnails')).toBeUndefined()
    expect(q('[aria-label="Thumbnails"]')).toBeNull()
  })

  it('SRS-21 AC-12 in Layers every row asks for its own id, stack members included, and shows the other-page tooltip', async () => {
    await openLayers()
    expect(item('copy')).not.toBeNull()
    await answerAll()
    await flush()
    await answerAll()
    const asked = lookCalls().flatMap((c) => c.payload.exports.map((e) => e.id))
    expect(asked).toContain('card')
    expect(asked).toContain('copy')
    expect(slot('copy').getAttribute('data-thumb')).toBe('ready')
    expect(slot('o1').getAttribute('data-thumb')).toBe('other-page')
    expect(slot('o1').getAttribute('title')).toBe('Open this page to see thumbnails')
  })

  it('SRS-21 AC-12 in Layers: placeholder while loading, "No preview" on failure, hover and Space preview, Escape closes it', async () => {
    await openLayers()
    const ids0 = lookIds(0)
    expect(slot(ids0[0]).getAttribute('data-thumb')).toBe('loading')
    await answer(0, [])
    expect(slot(ids0[0]).getAttribute('data-thumb')).toBe('failed')
    expect(slot(ids0[0]).getAttribute('title')).toBe('No preview')
    expect(looks).toHaveLength(2)
    await answer(1, lookIds(1).map(png))
    const id = lookIds(1)[0]
    await hover(slot(id))
    expect(q('#ft-preview img')).not.toBeNull()
    await unhover(slot(id))
    expect(q('#ft-preview')).toBeNull()
    const row = item(id)
    row.focus()
    await key(row, ' ')
    expect(q('#ft-preview')).not.toBeNull()
    await key(document.body, 'Escape')
    expect(q('#ft-preview')).toBeNull()
  })

  it('SRS-21 AC-12 NFR-5 in Layers the go-to button is still the last child of every row', async () => {
    await openLayers()
    for (const el of qa('[role="treeitem"]')) {
      expect(el.querySelector(':scope > div').lastElementChild.tagName).toBe('BUTTON')
    }
  })

  it('SRS-21 AC-12 hovering a thumbnail shows a 160 px preview from the same src with no new request; it closes on pointer leave', async () => {
    await open()
    await answer(0, lookIds(0).map(png))
    const id = lookIds(0)[0]
    const n = lookCalls().length
    const s = slot(id)
    const src = s.querySelector('img').getAttribute('src')
    await hover(s)
    const tip = q('#ft-preview')
    expect(tip.getAttribute('role')).toBe('tooltip')
    const big = tip.querySelector('img')
    expect(big.getAttribute('src')).toBe(src)
    expect(Math.max(parseInt(big.style.width, 10), parseInt(big.style.height, 10))).toBe(160)
    expect(lookCalls()).toHaveLength(n)
    await unhover(s)
    expect(q('#ft-preview')).toBeNull()
  })

  it('SRS-21 AC-12 Space on a focused row opens the preview; Escape and moving focus close it (Space on a row without a ready thumbnail opens nothing)', async () => {
    await open()
    const ready = lookIds(0)
    const row = item(ready[0])
    row.focus()
    const loadingSpace = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true })
    await act(async () => { row.dispatchEvent(loadingSpace) })
    expect(q('#ft-preview')).toBeNull() // still loading
    expect(loadingSpace.defaultPrevented).toBe(false)
    await answer(0, ready.map(png))
    await key(row, ' ')
    expect(q('#ft-preview')).not.toBeNull()
    expect(row.getAttribute('aria-describedby')).toContain('ft-preview')
    await key(document.body, 'Escape')
    expect(q('#ft-preview')).toBeNull()
    await key(row, ' ')
    expect(q('#ft-preview')).not.toBeNull()
    await key(row, ' ')
    expect(q('#ft-preview')).toBeNull()
    await key(row, ' ')
    await key(row, 'ArrowDown')
    expect(q('#ft-preview')).toBeNull()
  })

  it('SRS-21 AC-12 a stack row asks for its top layer id and shows that thumbnail once its screen export has failed (D-22 fallback)', async () => {
    await open()
    expect(item('card')).not.toBeNull()
    expect(item('copy')).toBeNull() // stacked into the card row
    await answerAll()
    const asked = lookCalls().flatMap((c) => c.payload.exports.map((e) => e.id))
    expect(asked).toContain('card')
    expect(asked).not.toContain('copy')
    expect(slot('card').getAttribute('data-thumb')).toBe('ready')
  })

  it('SRS-21 AC-12 the thumbnail is decorative in the row and named in the preview (FR-8.8)', async () => {
    await open()
    await answer(0, lookIds(0).map(png))
    const id = lookIds(0)[0]
    const s = slot(id)
    expect(s.getAttribute('aria-hidden')).toBe('true')
    const labelled = item(id).getAttribute('aria-labelledby').split(' ')
    expect(labelled.every((l) => !s.contains(document.getElementById(l)))).toBe(true)
    await hover(s)
    const name = item(id).querySelector(`[id="ft-${id}-name"]`).textContent
    expect(q('#ft-preview img').getAttribute('alt')).toBe(`Preview of ${name}`)
    expect(item(id).getAttribute('aria-describedby')).toContain('ft-preview')
  })

  it('SRS-21 AC-12 closing the panel drops the thumbnails and stops requests', async () => {
    await open()
    await answer(0, lookIds(0).map(png))
    const made = URL.createObjectURL.mock.calls.length
    await render(false)
    expect(q('[role="dialog"]')).toBeNull()
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(made)
    const n = lookCalls().length
    await flush()
    expect(lookCalls()).toHaveLength(n)
  })

  it('SRS-21 AC-12 NFR-5 with thumbnails the go-to button is still the last child of every row and the slot cannot shrink or grow', async () => {
    await open()
    for (const el of qa('[role="treeitem"]')) {
      const row = el.querySelector(':scope > div')
      expect(row.lastElementChild.tagName).toBe('BUTTON')
    }
    const rule = css.match(/(?:^|\n)\.thumb\s*\{([^}]*)\}/)[1]
    expect(rule).toMatch(/flex:\s*0 0 24px/)
    expect(rule).toMatch(/width:\s*24px/)
    expect(rule).toMatch(/height:\s*24px/)
  })

  // ---- SRS-21 D-22: crops of the screen in By surface

  it('SRS-21 AC-12 in By surface the card (stack) and the button rows show a crop of their screen, from one screen export (D-22)', async () => {
    await open()
    await answerAllReal()
    await answerAllReal()
    const screens = allExports().filter(isScreenExport)
    expect(screens).toHaveLength(1)
    expect(screens[0].scale).toBeCloseTo(256 / 120)
    expect(allExports().filter((e) => e.id === 'card' || e.id === 'btn')).toHaveLength(0)
    const wrap = cropOf('card')
    expect(wrap).not.toBeNull()
    expect(wrap.style.width).toBe('24px')
    expect(wrap.style.height).toBe('12px')
    const imgCard = wrap.querySelector('img')
    const imgBtn = cropOf('btn').querySelector('img')
    expect(imgCard.getAttribute('src')).toBe(imgBtn.getAttribute('src'))
    expect(parseFloat(imgCard.style.left)).toBeCloseTo(-1.2, 0)
    expect(parseFloat(imgCard.style.width)).toBeCloseTo(48, 0)
    expect(imgCard.getAttribute('alt')).toBe('Preview of Card')
    expect(slot('card').getAttribute('data-thumb')).toBe('ready')
  })

  it('SRS-21 AC-12 plain rows in By surface (texts, the group, the screen) keep their own image with no crop wrapper', async () => {
    await open()
    await answerAllReal()
    await answerAllReal()
    for (const id of ['lbl', 'ttl', 'grp', 'S']) {
      expect(slot(id).getAttribute('data-thumb')).toBe('ready')
      expect(slot(id).querySelector('img')).not.toBeNull()
      expect(cropOf(id)).toBeNull()
    }
    expect(allExports().filter((e) => e.id === 'S')).toHaveLength(2) // its own thumbnail and the screen image
  })

  it('SRS-21 AC-12 in Layers no row is cropped and the card asks for its own id', async () => {
    await openLayers()
    await answerAllReal()
    await answerAllReal()
    expect(allExports().map((e) => e.id)).toContain('card')
    expect(allExports().filter((e) => e.id === 'S')).toHaveLength(1)
    expect(slot('card').getAttribute('data-thumb')).toBe('ready')
    expect(qa('[data-thumb-crop]')).toHaveLength(0)
  })

  it('SRS-21 AC-12 when the screen export fails the card falls back to its own thumbnail (FR-8.11)', async () => {
    await open()
    await answerAllWith((e) => (isScreenExport(e) ? { id: e.id, error: 'gone' } : png(e.id)))
    await answerAllWith((e) => (isScreenExport(e) ? { id: e.id, error: 'gone' } : png(e.id)))
    expect(allExports().filter((e) => e.id === 'card')).toHaveLength(1)
    expect(slot('card').getAttribute('data-thumb')).toBe('ready')
    expect(cropOf('card')).toBeNull()
    expect(slot('card').querySelector('img').getAttribute('alt')).toBe('Preview of Card')
    expect(allExports().filter(isScreenExport)).toHaveLength(1) // not asked again
  })

  it('SRS-21 AC-12 when the screen export and the own export both fail the card shows "No preview" (FR-8.11)', async () => {
    await open()
    const bad = (e) => (isScreenExport(e) || e.id === 'card' ? { id: e.id, error: 'gone' } : png(e.id))
    await answerAllWith(bad)
    await answerAllWith(bad)
    const mark = slot('card')
    expect(mark.getAttribute('data-thumb')).toBe('failed')
    expect(mark.getAttribute('title')).toBe('No preview')
    expect(mark.querySelector('img')).toBeNull()
    expect(allExports().filter((e) => e.id === 'card')).toHaveLength(1)
  })

  it('SRS-21 AC-12 the hover and Space preview of a crop row is the same screen image, cropped, at previewSize of the row (D-21), with no new request', async () => {
    await open()
    await answerAllReal()
    await answerAllReal()
    const n = lookCalls().length
    const src = cropOf('card').querySelector('img').getAttribute('src')
    await hover(slot('card'))
    let tip = q('#ft-preview')
    const wrap = tip.querySelector('[data-thumb-crop]')
    expect(wrap.style.width).toBe('160px')
    expect(wrap.style.height).toBe('80px')
    expect(wrap.querySelector('img').getAttribute('src')).toBe(src)
    expect(parseFloat(wrap.querySelector('img').style.left)).toBeCloseTo(-8, 0)
    await unhover(slot('card'))
    expect(q('#ft-preview')).toBeNull()
    const row = item('card')
    row.focus()
    await key(row, ' ')
    tip = q('#ft-preview')
    expect(tip.querySelector('[data-thumb-crop] img').getAttribute('src')).toBe(src)
    await key(document.body, 'Escape')
    expect(q('#ft-preview')).toBeNull()
    expect(lookCalls()).toHaveLength(n)
  })

  it('SRS-21 AC-12 a crop image that cannot be shown turns into "No preview" on that row', async () => {
    await open()
    await answerAllReal()
    await answerAllReal()
    await act(async () => { cropOf('card').querySelector('img').dispatchEvent(new Event('error')) })
    const mark = slot('card')
    expect(mark.getAttribute('data-thumb')).toBe('failed')
    expect(mark.getAttribute('title')).toBe('No preview')
    expect(mark.querySelector('img')).toBeNull()
    expect(slot('btn').getAttribute('data-thumb')).toBe('ready') // the other crop row is not affected
    const n = lookCalls().length
    await flush()
    expect(lookCalls()).toHaveLength(n) // no fallback request
  })

  it('SRS-21 AC-12 Refresh and close revoke the screen URL; the crop is requested again for the new read', async () => {
    await open()
    await answerAllReal()
    await answerAllReal()
    const made = URL.createObjectURL.mock.calls.length
    expect(made).toBeGreaterThan(0)
    await click(q('button[aria-label="Refresh"]'))
    await flush()
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(made)
    expect(cropOf('card')).toBeNull()
    await answerAllReal()
    await answerAllReal()
    await answerAllReal()
    expect(allExports().filter(isScreenExport)).toHaveLength(2)
    expect(cropOf('card')).not.toBeNull()
    const total = URL.createObjectURL.mock.calls.length
    await render(false)
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(total)
  })
})
