// SRS-23 step 4, package B (plan 3.2 B1): the plugin read of pages and layers, over a fake file.
import { describe, it, expect, afterEach } from 'vitest'
import { handleScreensRead, MAX_TEXT, SLICE_MS, SLOW_PAUSE_MS } from '../projectScreens'
import { setWriteNotifier, beginProjectWrite, endProjectWrite } from '../projectAssets'
import { configureLintPause } from '../lintPause'
import { dispatchClientQuery } from '../dispatch'
import { ClientQueryType } from '../../types/types'
import { fakeFile, board, group, rect, text } from '../../projectSearch/__tests__/fakeScreens'

afterEach(() => {
  configureLintPause({ refs: {} })
  setWriteNotifier(null)
})

const sample = () =>
  fakeFile([
    {
      id: 'p1',
      name: 'Checkout',
      top: [board('b1', 'Payment', [group('Header', [text('Title', 'Pay now')]), rect('Line')]), rect('Note'), board('b2', 'Empty', [])],
    },
  ])

const read = (pp, more = {}, now) => handleScreensRead({ part: 'screens', pageId: 'p1', from: 0, ...more }, pp, now)

describe('SRS-23 FR-1.9: pages and layers', () => {
  it('SRS-23 FR-1.9 lists the pages with their top-level counts; a page without root is named, not empty', async () => {
    const pp = sample()
    pp.currentFile.pages.push({ id: 'p2', name: 'Broken', root: null })
    const out = await handleScreensRead({ part: 'pages' }, pp)
    expect(out.payload).toMatchObject({ file: { id: 'f1', revn: 1 }, writing: false })
    expect(out.payload.pages).toEqual([{ id: 'p1', name: 'Checkout', top: 3 }, { id: 'p2', name: 'Broken', error: 'the page could not be read' }])
    expect((await handleScreensRead({ part: 'screens', pageId: 'p2' }, pp)).payload.error).toBeDefined()
    expect((await handleScreensRead({ part: 'screens', pageId: 'gone' }, pp)).payload.gone).toBe(true)
  })

  it('SRS-23 FR-1.9 gives parents before children, with depth and text', async () => {
    const out = (await read(sample())).payload
    expect(out).toMatchObject({ next: null, top: 3, lost: false, capped: false })
    expect(out.items.map((i) => [i.id, i.board])).toEqual([['b1', true], ['Note', false], ['b2', true]])
    expect(out.items[0].nodes).toEqual([
      { name: 'Payment', type: 'board', depth: 0 },
      { name: 'Header', type: 'group', depth: 1 },
      { name: 'Title', type: 'text', depth: 2, text: 'Pay now' },
      { name: 'Line', type: 'rectangle', depth: 1 },
    ])
  })

  it('SRS-23 FR-1.9 stops after the top-level layer that passes maxNodes, and goes on from there', async () => {
    const pp = sample()
    const first = (await read(pp, { maxNodes: 2 })).payload
    expect([first.items.length, first.next]).toEqual([1, 1])
    const rest = (await read(pp, { maxNodes: 2, from: first.next })).payload
    expect([rest.items.map((i) => i.id), rest.next]).toEqual([['Note', 'b2'], null])
  })

  it('SRS-23 FR-1.9 cuts inside a layer at the limit and says so', async () => {
    const out = (await read(sample(), { limit: 2 })).payload
    expect(out).toMatchObject({ capped: true, next: null })
    expect(out.items[0].nodes).toHaveLength(2)
  })

  it('SRS-23 FR-2.2 cuts inside one layer at the character limit and says so', async () => {
    const pp = fakeFile([{ id: 'p1', name: 'P', top: [board('b', 'B', Array.from({ length: 20 }, (_, i) => text(`t${i}`, 'x'.repeat(100))))] }])
    const out = (await read(pp, { charLimit: 500 })).payload
    expect(out).toMatchObject({ capped: true, next: null })
    expect(out.items[0].nodes.length).toBeLessThan(8)
    expect(out.chars).toBeLessThan(500 + 200)
  })

  it('SRS-23 FR-1.9 cuts a long text and gives its full length', async () => {
    const pp = fakeFile([{ id: 'p1', name: 'P', top: [text('T', 'x'.repeat(MAX_TEXT + 7))] }])
    const [{ nodes: [node] }] = (await read(pp)).payload.items
    expect([node.text.length, node.cut]).toEqual([MAX_TEXT, MAX_TEXT + 7])
  })

  it.each([
    ['throws', () => ({ get name() { throw new Error('gone') } })],
    ['was removed and gives no name', () => ({ id: '', name: null, type: null })],
    ['is a board without children', () => ({ id: 'x', name: 'x', type: 'board' })],
    ['is a text without characters', () => ({ id: 'x', name: 'x', type: 'text' })],
  ])('SRS-23 FR-2.2 a layer that %s makes the read "lost"', async (_, shape) => {
    const pp = fakeFile([{ id: 'p1', name: 'P', top: [board('b', 'B', [shape()]), rect('after')] }])
    const out = (await read(pp)).payload
    expect(out.lost).toBe(true)
    expect(out.items.map((i) => i.name)).toEqual(['B', 'after'])
  })

  it('SRS-23 NFR-1 pauses between slices and reports the longest one', async () => {
    let clock = 0
    let pauses = 0
    configureLintPause({ refs: { setTimeout: (f) => { pauses += 1; f() } } })
    const pp = fakeFile([{ id: 'p1', name: 'P', top: [board('b', 'B', [rect('a'), rect('c'), rect('d')])] }])
    const out = (await read(pp, {}, () => (clock += SLICE_MS / 2))).payload
    expect(pauses).toBeGreaterThan(0)
    expect(out.maxSliceMs).toBeGreaterThanOrEqual(SLICE_MS)
    expect(out.maxSliceMs).toBeLessThan(SLICE_MS * 3)
  })

  it('SRS-23 NFR-1 after a pause that took long (a hidden tab) the slices get longer', async () => {
    let clock = 0
    let pauses = 0
    const count = async (asked) => {
      pauses = 0
      configureLintPause({ refs: { setTimeout: (f) => { pauses += 1; clock += asked; f() } } })
      const pp = fakeFile([{ id: 'p1', name: 'P', top: Array.from({ length: 200 }, (_, i) => rect(`r${i}`)) }])
      await read(pp, {}, () => (clock += 1))
      return pauses
    }
    const visible = await count(0)
    expect(await count(SLOW_PAUSE_MS * 10)).toBeLessThan(visible / 5)
  })

  it('SRS-23 NFR-1 one slow pause does not keep the slices long in a visible tab', async () => {
    let clock = 0
    let pauses = 0
    const count = async (slow) => {
      pauses = 0
      configureLintPause({ refs: { setTimeout: (f) => { pauses += 1; if (pauses <= slow) clock += SLOW_PAUSE_MS * 10; f() } } })
      const pp = fakeFile([{ id: 'p1', name: 'P', top: Array.from({ length: 1000 }, (_, i) => rect(`r${i}`)) }])
      await read(pp, {}, () => (clock += 1))
      return pauses
    }
    const visible = await count(0)
    expect(await count(1)).toBeGreaterThan(visible / 2)
  })

  it('SRS-23 NFR-1 the longest slice counts the list of pages and the children of a page', async () => {
    let clock = 0
    const slow = (value) => ({ get children() { clock += 70; return value } })
    const pp = fakeFile([{ id: 'p1', name: 'P', top: [] }])
    Object.defineProperty(pp.currentFile.pages[0], 'root', { get: () => slow([]) })
    const listed = (await handleScreensRead({ part: 'pages' }, pp, () => clock)).payload
    expect(listed.maxSliceMs).toBeGreaterThanOrEqual(70)
    expect((await read(pp, {}, () => clock)).payload.maxSliceMs).toBeGreaterThanOrEqual(70)
  })

  it('SRS-23 FR-2.5 a write that runs, or begins between two slices, is said', async () => {
    let clock = 0
    let write = null
    setWriteNotifier(() => {})
    configureLintPause({ refs: { setTimeout: (f) => { write ??= beginProjectWrite(); f() } } })
    const pp = sample()
    expect((await read(pp, {}, () => (clock += SLICE_MS))).payload.writing).toBe(true)
    endProjectWrite(write)
    expect((await read(pp)).payload.writing).toBe(false)
  })

  it('SRS-23 FR-1.10 is reached through READ_PROJECT_ASSETS', async () => {
    const saved = globalThis.penpot
    globalThis.penpot = sample()
    try {
      const out = await dispatchClientQuery(ClientQueryType.READ_PROJECT_ASSETS, { part: 'pages', fromPanel: true })
      expect(out.payload.pages).toHaveLength(1)
    } finally {
      globalThis.penpot = saved
    }
  })
})
