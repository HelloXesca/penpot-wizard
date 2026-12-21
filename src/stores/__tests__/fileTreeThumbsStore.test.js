// @covers SRS-21 AC-12 (FR-8.3, FR-8.4, FR-8.5)
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  __setFileTreeTransport, resetFileTreeStoreForTests, loadFileTree, refreshFileTree, setFileTreeView,
  $fileTree,
} from '../fileTreeStore'
import {
  $fileTreeThumbs, setVisibleThumbRows, dropThumbnails, resetFileTreeThumbsForTests,
} from '../fileTreeThumbsStore'
import { ClientQueryType as T } from '@/types/types'
import { pngBytes } from '@/components/FileTreePanel/__tests__/geoFixture'

const B = (x, y, width, height) => ({ x, y, width, height })
const rect = (id, w = 100, h = 50, extra = {}) => ({ id, name: id, type: 'rectangle', box: B(0, 0, w, h), ...extra })

const fixture = () => ({
  geometry: true,
  currentPageId: 'p1',
  nodeCount: 12,
  truncated: false,
  caps: { maxNodes: 2000, maxDepth: 12, readBudgetMs: 4000 },
  pages: [
    {
      id: 'p1', name: 'One', isCurrent: true,
      children: [{
        id: 'S', name: 'Screen', type: 'board', box: B(0, 0, 400, 800),
        children: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((id, i) => rect(id, 100 + i, 50)),
      }],
    },
    { id: 'p2', name: 'Two', isCurrent: false, children: [rect('o1', 40, 40)] },
  ],
})

// D-22: screen S (400x800) with a card (two texts inside), a plain painted rect, and a container on the page
const cropFixture = (extra = []) => ({
  ...fixture(),
  nodeCount: 12,
  pages: [{
    id: 'p1', name: 'One', isCurrent: true,
    children: [
      {
        id: 'S', name: 'Screen', type: 'board', box: B(0, 0, 400, 800),
        children: [
          { id: 't1', name: 'Text one', type: 'text', box: B(30, 30, 60, 20) },
          { id: 't2', name: 'Text two', type: 'text', box: B(30, 60, 60, 20) },
          { id: 'card', name: 'Card', type: 'rectangle', paint: true, box: B(10, 10, 200, 100) },
          { id: 'plain', name: 'Plain', type: 'rectangle', paint: true, box: B(10, 300, 50, 50) },
          ...extra,
        ],
      },
      { id: 'loose', name: 'Loose', type: 'rectangle', paint: true, box: B(500, 0, 100, 100) },
      { id: 'lt', name: 'Loose text', type: 'text', box: B(510, 10, 50, 20) },
    ],
  }],
})
const secondCard = [
  { id: 't3', name: 'Text three', type: 'text', box: B(30, 410, 60, 20) },
  { id: 'card2', name: 'Card 2', type: 'rectangle', paint: true, box: B(10, 400, 200, 100) },
]
// the screen image as the plugin returns it: a real PNG header at the sent scale
const scr = (e) => ({ id: e.id, data: pngBytes(Math.round(400 * e.scale), Math.round(800 * e.scale)), scale: e.scale })

let looks
let treeReply
let treeGate = null
let nUrl
let origCreate
let origRevoke
const tick = async () => { for (let i = 0; i < 5; i++) await Promise.resolve() }
const answer = async (i, images) => {
  looks[i].resolve(images === null ? { success: false, message: 'x', payload: {} } : { success: true, message: 'ok', payload: { images } })
  await tick()
}
const png = (id, data = new Uint8Array([1, 2, 3])) => ({ id, data, scale: 1 })

beforeEach(async () => {
  resetFileTreeStoreForTests()
  resetFileTreeThumbsForTests()
  looks = []
  nUrl = 0
  treeReply = fixture
  treeGate = null
  origCreate = URL.createObjectURL
  origRevoke = URL.revokeObjectURL
  URL.createObjectURL = vi.fn(() => `blob:t-${nUrl++}`)
  URL.revokeObjectURL = vi.fn()
  __setFileTreeTransport((type, payload) => {
    if (type === T.GET_FILE_TREE) {
      const gate = treeGate
      return (gate ?? Promise.resolve()).then(() => ({ success: true, message: 'ok', payload: treeReply() }))
    }
    if (type === T.LOOK_AT) return new Promise((resolve) => looks.push({ payload, resolve }))
    return Promise.resolve({ success: true, payload: {} })
  })
})
afterEach(() => {
  URL.createObjectURL = origCreate
  URL.revokeObjectURL = origRevoke
  resetFileTreeStoreForTests()
  resetFileTreeThumbsForTests()
})

const openSurface = async () => {
  setFileTreeView('surface')
  await loadFileTree({ reset: true })
  await tick()
}
const statusOf = (id) => $fileTreeThumbs.get().get(id)?.status

describe('SRS-21 AC-12 thumbnails store', () => {
  it('SRS-21 AC-12 sends LOOK_AT export with fromPanel, at most 6 ids and the D-18 scale per id', async () => {
    await openSurface()
    setVisibleThumbRows(['S', 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'])
    await tick()
    expect(looks).toHaveLength(1)
    const p = looks[0].payload
    expect(p.step).toBe('export')
    expect(p.fromPanel).toBe(true)
    expect(p.exports.map((e) => e.id)).toEqual(['S', 'a', 'b', 'c', 'd', 'e'])
    expect(p.exports[0].scale).toBeCloseTo(256 / 800)
    expect(p.exports[1].scale).toBeCloseTo(256 / 100)
  })

  it('SRS-21 AC-12 the next batch goes out only after the reply', async () => {
    await openSurface()
    setVisibleThumbRows(['S', 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'])
    await tick()
    setVisibleThumbRows(['S', 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'])
    expect(looks).toHaveLength(1)
    await answer(0, ['S', 'a', 'b', 'c', 'd', 'e'].map((id) => png(id)))
    expect(looks).toHaveLength(2)
    expect(looks[1].payload.exports.map((e) => e.id)).toEqual(['f', 'g', 'h'])
  })

  it('SRS-21 AC-12 ready ids get an object URL from the PNG bytes (Uint8Array and plain-object bytes)', async () => {
    await openSurface()
    setVisibleThumbRows(['a', 'b'])
    await tick()
    await answer(0, [png('a'), png('b', { 0: 137, 1: 80, 2: 78 })])
    expect(statusOf('a')).toBe('ready')
    expect(statusOf('b')).toBe('ready')
    expect($fileTreeThumbs.get().get('a').url).toMatch(/^blob:/)
    expect(URL.createObjectURL).toHaveBeenCalledTimes(2)
    const blob = URL.createObjectURL.mock.calls[1][0]
    expect(blob.type).toBe('image/png')
    expect(blob.size).toBe(3)
  })

  it('SRS-21 AC-12 a failed request, a thrown transport, an { id, error } image and empty bytes all mark failed, with no retry', async () => {
    await openSurface()
    setVisibleThumbRows(['a', 'b', 'c', 'd'])
    await tick()
    await answer(0, [png('a'), { id: 'b', error: 'gone' }, png('c', new Uint8Array(0))])
    expect(['a', 'b', 'c', 'd'].map(statusOf)).toEqual(['ready', 'failed', 'failed', 'failed'])
    setVisibleThumbRows(['e', 'f'])
    await tick()
    await answer(1, null)
    expect(['e', 'f'].map(statusOf)).toEqual(['failed', 'failed'])
    __setFileTreeTransport((type) => (type === T.LOOK_AT ? Promise.reject(new Error('boom')) : Promise.resolve({ success: true, payload: fixture() })))
    setVisibleThumbRows(['g'])
    await tick()
    expect(statusOf('g')).toBe('failed')
    const n = looks.length
    setVisibleThumbRows(['a', 'b', 'c', 'd', 'e', 'f', 'g'])
    await tick()
    expect(looks).toHaveLength(n)
  })

  it('SRS-21 AC-12 Refresh revokes every URL and a late reply is ignored (no URL created)', async () => {
    await openSurface()
    setVisibleThumbRows(['a', 'b'])
    await tick()
    await answer(0, [png('a'), png('b')])
    expect(URL.createObjectURL).toHaveBeenCalledTimes(2)
    setVisibleThumbRows(['c'])
    await tick()
    expect(looks).toHaveLength(2)
    await refreshFileTree()
    await tick()
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(2)
    expect($fileTreeThumbs.get().size).toBe(0)
    await answer(1, [png('c')])
    expect(URL.createObjectURL).toHaveBeenCalledTimes(2)
    // the stale reply freed the slot; the rows still on screen are requested again for the new read
    expect(looks).toHaveLength(3)
    expect(looks[2].payload.exports.map((e) => e.id)).toEqual(['c'])
    setVisibleThumbRows(['a', 'b', 'c'])
    await tick()
    expect(looks).toHaveLength(3)
    await answer(2, [png('c')])
    expect(statusOf('c')).toBe('ready')
    expect(looks[3].payload.exports.map((e) => e.id)).toEqual(['a', 'b'])
  })

  it('SRS-21 AC-12 requests go out in Layers; nothing while loading (A-43); a view switch does not re-request', async () => {
    let open
    treeGate = new Promise((r) => { open = r })
    const loading = loadFileTree({ reset: true })
    setVisibleThumbRows(['a'])
    await tick()
    expect(looks).toHaveLength(0) // tree is loading
    open()
    await loading
    await tick()
    expect(looks).toHaveLength(1) // Layers
    expect(looks[0].payload.exports.map((e) => e.id)).toEqual(['a'])
    await answer(0, [png('a')])
    setFileTreeView('surface')
    setFileTreeView('layers')
    await tick()
    setVisibleThumbRows(['a', 'b'])
    await tick()
    expect(looks).toHaveLength(2)
    expect(looks[1].payload.exports.map((e) => e.id)).toEqual(['b']) // a is not asked again
  })

  it('SRS-21 AC-12 a Layers-only id (a stack member absent from the surface tree) is requested', async () => {
    treeReply = () => {
      const t = fixture()
      t.pages[0].children[0].children = [rect('top', 100, 50), rect('copy', 100, 50)]
      return t
    }
    await loadFileTree({ reset: true })
    setVisibleThumbRows(['copy'])
    await tick()
    expect(looks).toHaveLength(1)
    expect(looks[0].payload.exports.map((e) => e.id)).toEqual(['copy'])
  })

  it('SRS-21 AC-12 after go-to opens another page, its rows become eligible and the old page rows are no longer requested', async () => {
    await openSurface()
    setVisibleThumbRows(['a', 'o1'])
    await tick()
    expect(looks[0].payload.exports.map((e) => e.id)).toEqual(['a']) // o1 is on another page
    await answer(0, [png('a')])
    treeReply = () => ({ ...fixture(), currentPageId: 'p2' })
    // go-to to a layer of the other page: the panel's current page changes without a new tree read
    $fileTree.set({ ...$fileTree.get(), tree: { ...$fileTree.get().tree, currentPageId: 'p2' } })
    setVisibleThumbRows(['b', 'o1']) // b is on the old page and not requested yet
    await tick()
    expect(looks).toHaveLength(2)
    expect(looks[1].payload.exports.map((e) => e.id)).toEqual(['o1'])
  })

  it('SRS-21 AC-12 dropThumbnails revokes the URLs and forgets every status', async () => {
    await openSurface()
    setVisibleThumbRows(['a'])
    await tick()
    await answer(0, [png('a')])
    dropThumbnails()
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1)
    expect($fileTreeThumbs.get().size).toBe(0)
  })

  // ---- SRS-21 D-22: a crop row asks for its screen (FR-8.9 to FR-8.11)

  it('SRS-21 AC-12 in By surface a visible crop row asks for its screen once, at the FR-8.10 scale, and not for itself (D-22)', async () => {
    treeReply = cropFixture
    await openSurface()
    setVisibleThumbRows(['card', 'plain'])
    await tick()
    expect(looks).toHaveLength(1)
    const ex = looks[0].payload.exports
    expect(ex.map((e) => e.id)).toEqual(['S', 'plain'])
    expect(ex[0].scale).toBeCloseTo(1.28)
    expect(ex[1].scale).toBeCloseTo(256 / 50)
    expect(statusOf('screen:S')).toBe('loading')
    expect(statusOf('card')).toBeUndefined()
  })

  it('SRS-21 AC-12 a ready screen image is published under screen:S with its url and frame; two crop rows share one export', async () => {
    treeReply = () => cropFixture(secondCard)
    await openSurface()
    setVisibleThumbRows(['card', 'card2'])
    await tick()
    expect(looks).toHaveLength(1)
    expect(looks[0].payload.exports).toHaveLength(1)
    expect(looks[0].payload.exports[0].id).toBe('S')
    await answer(0, [scr(looks[0].payload.exports[0])])
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1)
    const s = $fileTreeThumbs.get().get('screen:S')
    expect(s.status).toBe('ready')
    expect(s.url).toMatch(/^blob:/)
    expect(s.frame).toEqual({ x: 0, y: 0, width: 400, height: 800 })
    expect($fileTreeThumbs.get().has('card')).toBe(false)
    expect($fileTreeThumbs.get().has('card2')).toBe(false)
    expect(looks).toHaveLength(1) // nothing more to ask for
  })

  it('SRS-21 AC-12 the screen row\'s own thumbnail and the screen image are two exports of the same id in one batch, matched by position', async () => {
    treeReply = cropFixture
    await openSurface()
    setVisibleThumbRows(['S', 'card'])
    await tick()
    const ex = looks[0].payload.exports
    expect(ex.map((e) => e.id)).toEqual(['S', 'S'])
    expect(ex[0].scale).toBeCloseTo(256 / 800)
    expect(ex[1].scale).toBeCloseTo(1.28)
    await answer(0, [png('S'), { id: 'S', data: pngBytes(512, 1024) }])
    expect(statusOf('S')).toBe('ready')
    expect(statusOf('screen:S')).toBe('ready')
    expect($fileTreeThumbs.get().get('S').frame).toBeUndefined()
    expect($fileTreeThumbs.get().get('screen:S').frame).toEqual({ x: 0, y: 0, width: 400, height: 800 })
  })

  const failures = {
    'a per-image error': [{ id: 'S', error: 'gone' }],
    'bytes that are not a PNG': [{ id: 'S', data: new Uint8Array([1, 2, 3]) }],
    'a PNG size that matches no padding': [{ id: 'S', data: pngBytes(333, 1024) }],
    'a failed request': null,
  }
  for (const [name, images] of Object.entries(failures)) {
    it(`SRS-21 AC-12 a failed screen export (${name}) makes the row fall back to its own id, once (FR-8.11)`, async () => {
      treeReply = cropFixture
      await openSurface()
      setVisibleThumbRows(['card'])
      await tick()
      expect(looks[0].payload.exports.map((e) => e.id)).toEqual(['S'])
      await answer(0, images)
      expect(statusOf('screen:S')).toBe('failed')
      expect(looks).toHaveLength(2)
      expect(looks[1].payload.exports.map((e) => e.id)).toEqual(['card'])
      await answer(1, [png('card')])
      expect(statusOf('card')).toBe('ready')
      expect($fileTreeThumbs.get().get('card').frame).toBeUndefined()
      setVisibleThumbRows(['card'])
      await tick()
      expect(looks).toHaveLength(2) // the screen is not asked again
    })
  }

  it('SRS-21 AC-12 screen failed and own export failed: both stay failed, no retry until Refresh', async () => {
    treeReply = cropFixture
    await openSurface()
    setVisibleThumbRows(['card'])
    await tick()
    await answer(0, null)
    await answer(1, [{ id: 'card', error: 'gone' }])
    expect(statusOf('screen:S')).toBe('failed')
    expect(statusOf('card')).toBe('failed')
    setVisibleThumbRows(['card'])
    await tick()
    expect(looks).toHaveLength(2)
    await refreshFileTree()
    await tick()
    expect(looks).toHaveLength(3)
    expect(looks[2].payload.exports.map((e) => e.id)).toEqual(['S'])
  })

  it('SRS-21 AC-12 in Layers the same row asks for its own id; switching to By surface then asks for the screen; switching back asks for nothing', async () => {
    treeReply = cropFixture
    await loadFileTree({ reset: true })
    await tick()
    setVisibleThumbRows(['card'])
    await tick()
    expect(looks[0].payload.exports.map((e) => e.id)).toEqual(['card'])
    await answer(0, [png('card')])
    setFileTreeView('surface')
    await tick()
    expect(looks).toHaveLength(2)
    expect(looks[1].payload.exports.map((e) => e.id)).toEqual(['S'])
    await answer(1, [scr(looks[1].payload.exports[0])])
    setFileTreeView('layers')
    await tick()
    expect(looks).toHaveLength(2)
  })

  it('SRS-21 AC-12 a container on the page (no screen) asks for its own id in By surface', async () => {
    treeReply = cropFixture
    await openSurface()
    setVisibleThumbRows(['loose'])
    await tick()
    expect(looks[0].payload.exports.map((e) => e.id)).toEqual(['loose'])
  })

  it('SRS-21 AC-12 a row whose screen is hidden asks for its own id in By surface', async () => {
    treeReply = () => {
      const t = cropFixture()
      t.pages[0].children[0].hidden = true
      return t
    }
    await openSurface()
    setVisibleThumbRows(['card'])
    await tick()
    expect(looks).toHaveLength(1)
    expect(looks[0].payload.exports.map((e) => e.id)).toEqual(['card'])
  })

  it('SRS-21 AC-12 Refresh revokes the screen URL, forgets the frame and a late screen reply creates no URL', async () => {
    treeReply = cropFixture
    await openSurface()
    setVisibleThumbRows(['card'])
    await tick()
    await answer(0, [scr(looks[0].payload.exports[0])])
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1)
    dropThumbnails()
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1)
    expect($fileTreeThumbs.get().size).toBe(0)
    setVisibleThumbRows(['card'])
    await tick()
    expect(looks).toHaveLength(2)
    await refreshFileTree()
    await tick()
    expect($fileTreeThumbs.get().get('screen:S')?.frame).toBeUndefined()
    await answer(1, [scr(looks[1].payload.exports[0])])
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1) // the late reply made no URL
    expect($fileTreeThumbs.get().get('screen:S')?.url).toBeUndefined()
  })
})
