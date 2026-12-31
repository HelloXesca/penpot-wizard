// SRS-23 step 4, package B (plan 3.2 B2): the screens read over several messages, against the real
// plugin handler on a fake file. A wrong "complete" is the fault to keep out.
import { describe, it, expect } from 'vitest'
import { handleScreensRead } from '@/plugin/projectScreens.js'
import { readScreens, MAX_LAYERS, MAX_CHARS, PAGE_NODES, REPLY_CHARS } from '../readers/screens.js'
import { buildProjectTree } from '../tree.js'
import { source } from './fixtures.js'
import { createProjectIndex } from '../index.js'
import { createLiveReader } from '../source.js'
import { fakeFile, board, rect, text } from './fakeScreens.js'

const sample = () =>
  fakeFile([
    { id: 'p1', name: 'One', top: [board('b1', 'Payment', [text('Title', 'Pay now')]), rect('Loose')] },
    { id: 'p2', name: 'Two', top: [board('b2', 'Cart', [])] },
  ])

/** `before(payload, n)` runs before the plugin answers message n. */
function asking(pp, before = () => {}) {
  const sent = []
  const ask = async (payload) => {
    sent.push(payload)
    before(payload, sent.length)
    return structuredClone((await handleScreensRead(payload, pp)).payload)
  }
  return { ask, sent }
}
const rectangles = (n) => Array.from({ length: n }, (_, i) => rect(`r${i}`))

describe('SRS-23 FR-1.9: reading the screens', () => {
  it('SRS-23 FR-5.1 reads every page in order and counts them', async () => {
    const progress = []
    const { ask } = asking(sample())
    const out = await readScreens(ask, (p) => progress.push(p.done))
    expect(out).toEqual({
      id: 'f1',
      revn: 1,
      pages: [
        { id: 'p1', name: 'One', boards: [{ id: 'b1', name: 'Payment', nodes: [{ name: 'Title', type: 'text', depth: 1, text: 'Pay now' }] }], loose: [{ name: 'Loose', type: 'rectangle', depth: 0 }] },
        { id: 'p2', name: 'Two', boards: [{ id: 'b2', name: 'Cart', nodes: [] }], loose: [] },
      ],
    })
    expect(progress).toEqual([0, 1, 2])
  })

  it('SRS-23 FR-1.9 follows next in a large page', async () => {
    const { ask, sent } = asking(fakeFile([{ id: 'p', name: 'P', top: rectangles(PAGE_NODES + 1) }]))
    const out = await readScreens(ask)
    expect(out.pages[0].loose).toHaveLength(PAGE_NODES + 1)
    expect(sent.filter((p) => p.part === 'screens').map((p) => p.from)).toEqual([0, PAGE_NODES])
    expect(out.truncated).toBeUndefined()
  })

  it.each([
    ['one layer over the cap', [{ id: 'p', name: 'P', top: rectangles(MAX_LAYERS + 1) }], ['screens']],
    ['a page after the cap', [{ id: 'p', name: 'P', top: rectangles(MAX_LAYERS) }, { id: 'q', name: 'Q', top: [rect('z')] }], ['screens']],
    ['one board larger than the cap', [{ id: 'p', name: 'P', top: [board('b', 'B', rectangles(MAX_LAYERS))] }], ['screens']],
    ['exactly the cap', [{ id: 'p', name: 'P', top: rectangles(MAX_LAYERS) }, { id: 'q', name: 'Q', top: [] }], undefined],
  ])('SRS-23 FR-2.2 %s', async (_, pages, truncated) => {
    const out = await readScreens(asking(fakeFile(pages)).ask)
    expect(out.truncated).toEqual(truncated)
  })

  it('SRS-23 FR-2.2 a page that cannot be read and a cut text are read in part', async () => {
    const pp = sample()
    pp.currentFile.pages[1].root = null
    const out = await readScreens(asking(pp).ask)
    expect(out.truncated).toEqual(['screens'])
    expect(out.pages.map((p) => p.name)).toEqual(['One', 'Two'])
    const long = fakeFile([{ id: 'p', name: 'P', top: [text('t', 'x'.repeat(6000))] }])
    expect((await readScreens(asking(long).ask)).truncated).toEqual(['screens'])
  })

  it('SRS-23 FR-1.9 the same layer id on two pages is read on both, and is no change', async () => {
    const pp = fakeFile([{ id: 'p', name: 'P', top: [board('b', 'B', [])] }, { id: 'q', name: 'P copy', top: [board('b', 'B', [])] }])
    const out = await readScreens(asking(pp).ask)
    expect(out.pages.map((p) => p.boards.length)).toEqual([1, 1])
    expect(out.writing).toBeUndefined()
  })

  /** The plugin's replies, with one of the screens replies changed. */
  const altered = (pp, change) => {
    const { ask } = asking(pp)
    let n = 0
    return async (payload) => {
      const reply = await ask(payload)
      if (payload.part !== 'screens') return reply
      n += 1
      return change(reply, n)
    }
  }

  it('SRS-23 FR-2.2 a layer the plugin lost makes the read "in part"', async () => {
    const pp = fakeFile([{ id: 'p', name: 'P', top: [board('b', 'B', [{ id: 'x', name: null }])] }])
    expect((await readScreens(asking(pp).ask)).truncated).toEqual(['screens'])
  })

  it.each([
    ['says the page is gone', (r) => ({ file: r.file, gone: true })],
    ['gives another count of top-level layers', (r) => ({ ...r, top: r.top + 1 })],
  ])('SRS-23 FR-2.5 a reply that %s, with nothing else changed, says writing', async (_, change) => {
    expect((await readScreens(altered(sample(), (r, n) => (n === 1 ? change(r) : r)))).writing).toBe(true)
  })

  it('SRS-23 FR-2.5 a layer that comes in two messages is a change; twice in one message it is not', async () => {
    const two = fakeFile([{ id: 'p', name: 'P', top: rectangles(PAGE_NODES + 1) }])
    const out = await readScreens(altered(two, (r, n) => (n === 2 ? { ...r, items: [{ ...r.items[0], id: 'r0' }] } : r)))
    expect(out.writing).toBe(true)
    expect(out.pages[0].loose).toHaveLength(PAGE_NODES)
    const one = fakeFile([{ id: 'p', name: 'P', top: [board('b', 'Same', []), board('b', 'Same', [])] }])
    const both = await readScreens(asking(one).ask)
    expect(both.writing).toBeUndefined()
    const paths = buildProjectTree({ sources: [source('file', 'F', {}, { pages: both.pages })] }).entries.map((e) => e.path)
    expect(new Set(paths).size).toBe(3)
  })

  it('SRS-23 FR-2.2 the characters of a reply and of a file are bounded, and the cut is said', async () => {
    const big = (n) => fakeFile([{ id: 'p', name: 'P', top: Array.from({ length: n }, (_, i) => text(`t${i}`, 'x'.repeat(5000))) }])
    const many = asking(big(500))
    const out = await readScreens(many.ask)
    expect(out.truncated).toBeUndefined()
    expect(many.sent.filter((p) => p.part === 'screens').length).toBeGreaterThan(1)
    const over = await readScreens(asking(big(MAX_CHARS / 5000 + 10)).ask)
    expect(over.truncated).toEqual(['screens'])
    expect(over.pages[0].loose.length).toBeLessThan(MAX_CHARS / 5000 + 1)
    expect((await handleScreensRead({ part: 'screens', pageId: 'p' }, big(500))).payload.chars).toBeLessThan(REPLY_CHARS + 6000)
  })

  it('SRS-23 FR-2.2 a page that could not be read is read again on the next turn', async () => {
    const pp = sample()
    const root = pp.currentFile.pages[1].root
    pp.currentFile.pages[1].root = null
    const reader = createLiveReader({
      send: async (_type, payload) =>
        payload.part
          ? structuredClone(await handleScreensRead(payload, pp))
          : { success: true, payload: { file: { id: 'f1', revn: 1 }, parts: { components: { items: [] } }, libraries: [] } },
    })
    const index = createProjectIndex({ reader, auto: false })
    await index.updateStart('project')
    await index.updateStart('project#screens')
    expect(index.view().state.sources['project#screens'].dirty).toBe(false)
    pp.currentFile.pages[1].root = root
    index.beginTurn()
    expect(index.view().state.sources['project#screens'].dirty).toBe(true)
    await index.updateStart('project#screens')
    expect(index.view().sources[0].pages[1].boards).toHaveLength(1)
  })

  it('SRS-23 FR-2.9 screens read at an older number are dirty although the assets are not', async () => {
    const pp = sample()
    const revn = () => pp.currentFile.revn
    const reader = createLiveReader({
      send: async (_type, payload) => {
        if (payload.part) return structuredClone(await handleScreensRead(payload, pp))
        return { success: true, payload: { file: { id: 'f1', revn: revn() }, parts: { components: { items: [] } } } }
      },
    })
    const index = createProjectIndex({ reader, auto: false })
    await index.updateStart('project')
    await index.updateStart('project#screens')
    pp.currentFile.revn += 1
    await index.updateStart('project')
    expect(index.view().state.sources['project#screens'].dirty).toBe(false)
    await index.checkRevn()
    expect(index.view().state.sources.project.dirty).toBe(false)
    expect(index.view().state.sources['project#screens'].dirty).toBe(true)
  })

  const changes = {
    'the revision number moves': (pp) => (pp.currentFile.revn += 1),
    'a layer is added to a page already read': (pp) => pp.currentFile.pages[0].root.children.push(rect('new')),
    'a layer is added to a page not yet read': (pp) => pp.currentFile.pages[1].root.children.push(rect('new')),
    'a page is added': (pp) => pp.currentFile.pages.push({ id: 'p3', name: 'Three', root: { children: [] } }),
    'a page is deleted': (pp) => pp.currentFile.pages.pop(),
    'a page is renamed': (pp) => (pp.currentFile.pages[0].name = 'Other'),
    'another file is open': (pp) => (pp.currentFile.id = 'f2'),
  }
  // Message 3 is the read of the second page: the list and the first page are already read.
  it.each(Object.keys(changes))('SRS-23 FR-2.5 when %s during the read, it says writing', async (name) => {
    const pp = sample()
    const { ask } = asking(pp, (_, n) => n === 3 && changes[name](pp))
    expect((await readScreens(ask)).writing).toBe(true)
  })

  it('SRS-23 FR-2.5 a write between two messages keeps the record dirty, and the next read is clean', async () => {
    const pp = sample()
    let index = null
    let writeOnce = true
    const reader = createLiveReader({
      send: async (type, payload) => {
        if (payload.part === 'screens' && payload.pageId === 'p2' && writeOnce) {
          writeOnce = false
          index.markDirty() // the PROJECT_WRITE message
        }
        if (payload.part) return structuredClone(await handleScreensRead(payload, pp))
        return { success: true, payload: { file: { id: 'f1', revn: 1 }, parts: { components: { items: [] } } } }
      },
    })
    index = createProjectIndex({ reader, auto: false })
    await index.updateStart('project')
    await index.updateStart('project#screens')
    expect(index.view().state.sources['project#screens']).toMatchObject({ indexed: true, dirty: true })
    await index.updateStart('project#screens')
    expect(index.view().state.sources['project#screens'].dirty).toBe(false)
  })
})
