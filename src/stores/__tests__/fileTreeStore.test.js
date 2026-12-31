// @covers SRS-19 AC-6, AC-7, AC-8, AC-9, AC-10 (FR-3.8, FR-4.3, FR-4.6, FR-5, FR-6, FR-7.3);
// @covers SRS-21 AC-1, SRS-21 AC-7, SRS-21 AC-11 (FR-1.3, FR-1.4, FR-2.1, FR-3.9, FR-6.6; D-5);
// invariants inv_latest, inv_gotoShown, inv_gotoNotice of specs/quint/srs19_file_hierarchy.qnt.
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import {
  $fileTree, $fileTreeExpanded, __setFileTreeTransport, __setFileTreeClock, resetFileTreeStoreForTests,
  loadFileTree, refreshFileTree, toggleNode, expandNode, expandAll, collapseAll, goToNode, dismissNotice,
  $fileTreeView, $fileTreeFlagsOnly, fileTreeSend, setFileTreeView, setFileTreeFlagsOnly, setFileTreeReuse, shownFileTree, surfaceViewOf,
} from '../fileTreeStore'
import { geoFixture, plainFixture, geoReply } from '@/components/FileTreePanel/__tests__/geoFixture'
import { ClientQueryType as T } from '@/types/types'
import { goToFailedNotice, expandableIds, visibleRows } from '@/utils/fileTree'

const makeTree = (extra = {}) => ({
  currentPageId: 'p1',
  pages: [
    { id: 'p1', name: 'One', isCurrent: true, children: [{ id: 'b', name: 'Board', type: 'board', children: [{ id: 't', name: 'Title', type: 'text' }] }] },
    { id: 'p2', name: 'Two', isCurrent: false, children: [{ id: 'x', name: 'X', type: 'board', children: [] }] },
  ],
  nodeCount: 3, truncated: false, caps: { maxNodes: 2000, maxDepth: 12, readBudgetMs: 4000 },
  ...extra,
})
const okReply = (tree = makeTree()) => ({ success: true, message: 'ok', payload: tree })

function deferred() {
  let resolve, reject
  const promise = new Promise((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

let calls
const setTransport = (handler) => {
  calls = []
  __setFileTreeTransport(async (type, payload) => {
    calls.push({ type, payload })
    return handler(type, payload)
  })
}

beforeEach(() => {
  resetFileTreeStoreForTests()
  __setFileTreeClock(() => 1000)
})

describe('SRS-19 AC-9 loading', () => {
  it('SRS-19 AC-9 load sends GET_FILE_TREE with fromPanel and applies the reply', async () => {
    setTransport(() => okReply())
    await loadFileTree({ reset: true })
    expect(calls).toEqual([{ type: T.GET_FILE_TREE, payload: { fromPanel: true, geometry: true } }])
    expect($fileTree.get()).toMatchObject({ status: 'ready', error: null, loadedAt: 1000 })
    expect($fileTree.get().tree.pages).toHaveLength(2)
  })

  it('SRS-19 AC-9 a reply to an older request is ignored', async () => {
    const first = deferred()
    const second = deferred()
    const queue = [first, second]
    setTransport(() => queue.shift().promise)
    const a = loadFileTree({ reset: true })
    const b = loadFileTree()
    second.resolve(okReply(makeTree({ nodeCount: 22 })))
    await b
    first.resolve(okReply(makeTree({ nodeCount: 11 })))
    await a
    expect($fileTree.get().status).toBe('ready')
    expect($fileTree.get().tree.nodeCount).toBe(22)
  })

  it('SRS-19 AC-9 an old error does not replace a newer tree', async () => {
    const first = deferred()
    const second = deferred()
    const queue = [first, second]
    setTransport(() => queue.shift().promise)
    const a = loadFileTree({ reset: true })
    const b = loadFileTree()
    second.resolve(okReply())
    await b
    first.resolve({ success: false, message: 'late failure', payload: { error: 'late failure' } })
    await a
    expect($fileTree.get()).toMatchObject({ status: 'ready', error: null })
  })

  it('SRS-19 AC-9 refresh keeps the old tree while loading', async () => {
    setTransport(() => okReply())
    await loadFileTree({ reset: true })
    const old = $fileTree.get().tree
    const d = deferred()
    setTransport(() => d.promise)
    const p = refreshFileTree()
    expect($fileTree.get().status).toBe('loading')
    expect($fileTree.get().tree).toBe(old)
    d.resolve(okReply())
    await p
    expect($fileTree.get().status).toBe('ready')
  })

  it('SRS-19 AC-9 opening again (reset) clears the tree while loading', async () => {
    setTransport(() => okReply())
    await loadFileTree({ reset: true })
    const d = deferred()
    setTransport(() => d.promise)
    const p = loadFileTree({ reset: true })
    expect($fileTree.get().tree).toBeNull()
    expect($fileTreeExpanded.get().size).toBe(0)
    d.resolve(okReply())
    await p
  })
})

describe('SRS-19 AC-6, AC-7 expansion', () => {
  it('SRS-19 AC-6 after a load only the current page is expanded; refresh keeps expanded ids that still exist and drops the rest', async () => {
    setTransport(() => okReply())
    await loadFileTree({ reset: true })
    expect([...$fileTreeExpanded.get()]).toEqual(['p1'])
    expandNode('b')
    toggleNode('p2')
    expect([...$fileTreeExpanded.get()].sort()).toEqual(['b', 'p1', 'p2'])
    const smaller = makeTree()
    smaller.pages[0].children = [] // board b is gone
    setTransport(() => okReply(smaller))
    await refreshFileTree()
    expect([...$fileTreeExpanded.get()].sort()).toEqual(['p1', 'p2'])
  })

  it('SRS-19 AC-7 toggleNode ignores ids that cannot be expanded; expandAll / collapseAll', async () => {
    setTransport(() => okReply())
    await loadFileTree({ reset: true })
    toggleNode('t') // a leaf
    toggleNode('nope')
    expect([...$fileTreeExpanded.get()]).toEqual(['p1'])
    expandAll()
    expect([...$fileTreeExpanded.get()].sort()).toEqual(['b', 'p1', 'p2'])
    collapseAll()
    expect($fileTreeExpanded.get().size).toBe(0)
  })

  it('SRS-19 AC-7 every change replaces the Set so subscribers fire', async () => {
    setTransport(() => okReply())
    await loadFileTree({ reset: true })
    const seen = []
    const unsub = $fileTreeExpanded.listen((v) => seen.push(v))
    toggleNode('p2')
    toggleNode('p2')
    unsub()
    expect(seen).toHaveLength(2)
    expect(seen[0]).not.toBe(seen[1])
  })
})

describe('SRS-19 AC-8 go to', () => {
  it('SRS-19 AC-8 go-to on a layer sends FOCUS_SHAPES with the exact payload', async () => {
    setTransport(() => okReply())
    await loadFileTree({ reset: true })
    setTransport(() => ({ success: true, message: 'ok', payload: { shapeIds: ['t'] } }))
    expect(await goToNode('t')).toBe(true)
    expect(calls).toEqual([{ type: T.FOCUS_SHAPES, payload: { shapeIds: ['t'], select: true, zoom: true, fromPanel: true } }])
    expect($fileTree.get().notice).toBeNull()
  })

  it('SRS-19 AC-8 go-to on a page sends OPEN_PAGE and marks that page as current (A-9)', async () => {
    setTransport(() => okReply())
    await loadFileTree({ reset: true })
    setTransport(() => ({ success: true, message: 'ok', payload: { pageId: 'p2' } }))
    expect(await goToNode('p2')).toBe(true)
    expect(calls).toEqual([{ type: T.OPEN_PAGE, payload: { pageId: 'p2', fromPanel: true } }])
    const { tree } = $fileTree.get()
    expect(tree.currentPageId).toBe('p2')
    expect(tree.pages.map((p) => p.isCurrent)).toEqual([false, true])
    expect(tree.pages[1].children).toHaveLength(1)
  })

  it('SRS-19 AC-8 go-to on a layer on another page updates the current page from openedPage', async () => {
    setTransport(() => okReply())
    await loadFileTree({ reset: true })
    setTransport(() => ({ success: true, message: 'ok', payload: { openedPage: { id: 'p2', name: 'Two' } } }))
    await goToNode('x')
    expect($fileTree.get().tree.currentPageId).toBe('p2')
  })

  it('SRS-19 AC-8 a failed go-to (success:false, throw, pluginUnavailable) sets the notice and leaves tree and expanded unchanged', async () => {
    setTransport(() => okReply())
    await loadFileTree({ reset: true })
    const tree = $fileTree.get().tree
    const expanded = $fileTreeExpanded.get()
    const replies = [
      () => ({ success: false, message: 'Shapes not found', payload: { error: 'x' } }),
      () => { throw new Error('boom') },
      () => ({ success: true, payload: { pluginUnavailable: true } }),
    ]
    for (const reply of replies) {
      dismissNotice()
      setTransport(reply)
      expect(await goToNode('t')).toBe(false)
      expect($fileTree.get().notice).toBe('Couldn\'t go to "Title". It may have been deleted or moved. Refresh to update the tree.')
      expect($fileTree.get().notice).toBe(goToFailedNotice('Title'))
      expect($fileTree.get().tree).toBe(tree)
      expect($fileTreeExpanded.get()).toBe(expanded)
    }
  })

  it('SRS-19 AC-8 a failed go-to that still opened another page updates the current page and shows the notice', async () => {
    setTransport(() => okReply())
    await loadFileTree({ reset: true })
    setTransport(() => ({ success: false, message: 'did not select', payload: { error: 'x', openedPage: { id: 'p2', name: 'Two' } } }))
    expect(await goToNode('x')).toBe(false)
    expect($fileTree.get().tree.currentPageId).toBe('p2')
    expect($fileTree.get().notice).toBe(goToFailedNotice('X'))
  })

  it('SRS-19 AC-9 a reset load clears loadedAt', async () => {
    setTransport(() => okReply())
    await loadFileTree({ reset: true })
    expect($fileTree.get().loadedAt).toBe(1000)
    const d = deferred()
    setTransport(() => d.promise)
    const p = loadFileTree({ reset: true })
    expect($fileTree.get().loadedAt).toBeNull()
    d.resolve(okReply())
    await p
  })

  it('SRS-19 AC-8 go-to on an id that is not in the tree sends nothing', async () => {
    setTransport(() => okReply())
    await loadFileTree({ reset: true })
    setTransport(() => okReply())
    expect(await goToNode('missing')).toBe(false)
    expect(calls).toEqual([])
    expect($fileTree.get().notice).toBeNull()
  })
})

describe('SRS-19 AC-10 error states', () => {
  it('SRS-19 AC-10 pluginUnavailable, success:false with a message, and a thrown transport each give status error and the reason', async () => {
    setTransport(() => ({ success: true, payload: { pluginUnavailable: true } }))
    await loadFileTree({ reset: true })
    expect($fileTree.get()).toMatchObject({ status: 'error', error: 'Penpot is not connected.' })
    setTransport(() => ({ success: false, message: 'No Penpot file is open.', payload: { error: 'x' } }))
    await loadFileTree()
    expect($fileTree.get()).toMatchObject({ status: 'error', error: 'No Penpot file is open.' })
    setTransport(() => { throw new Error('socket closed') })
    await loadFileTree()
    expect($fileTree.get()).toMatchObject({ status: 'error', error: 'socket closed' })
    setTransport(() => ({ success: true, payload: {} }))
    await loadFileTree()
    expect($fileTree.get().status).toBe('error')
  })

  it('SRS-19 AC-10 an error on refresh keeps the old tree; a transport timeout reply is an error', async () => {
    setTransport(() => okReply())
    await loadFileTree({ reset: true })
    const tree = $fileTree.get().tree
    setTransport(() => ({ success: false, payload: { error: 'timeout' } }))
    await refreshFileTree()
    expect($fileTree.get()).toMatchObject({ status: 'error', loadedAt: 1000 })
    expect($fileTree.get().tree).toBe(tree)
    expect($fileTree.get().error).toBeTruthy()
  })
})

// ---- SRS-21 part 2 ----
describe('SRS-21 AC-1 view and geometry', () => {
  it('SRS-21 AC-1 open, Refresh and Retry send geometry in both views (D-17)', async () => {
    setTransport(geoReply)
    await loadFileTree({ reset: true })
    expect($fileTreeView.get()).toBe('layers')
    expect(calls[0].payload).toEqual({ fromPanel: true, geometry: true })
    await refreshFileTree()
    expect(calls[1].payload).toEqual({ fromPanel: true, geometry: true })
    setFileTreeView('surface')
    await refreshFileTree()
    expect(calls[2].payload).toEqual({ fromPanel: true, geometry: true })
    setTransport(() => ({ success: false, message: 'nope', payload: { error: 'x' } }))
    await refreshFileTree()
    expect($fileTree.get().status).toBe('error')
    setTransport(geoReply)
    await loadFileTree() // Retry
    expect(calls[0].payload).toEqual({ fromPanel: true, geometry: true })
    expect($fileTree.get().status).toBe('ready')
  })

  it('SRS-21 AC-1 switching views sends nothing, also while a read is in flight', async () => {
    setTransport(geoReply)
    await loadFileTree({ reset: true })
    setFileTreeView('surface')
    setFileTreeView('layers')
    expect(calls).toHaveLength(1)
    const d = deferred()
    setTransport(() => d.promise)
    const r = refreshFileTree()
    setFileTreeView('surface')
    setFileTreeView('layers')
    expect(calls).toHaveLength(1)
    d.resolve(okReply(geoFixture()))
    await r
    expect($fileTree.get().status).toBe('ready')
  })

  it('SRS-21 AC-1 a reset load keeps the view and flags-only choice', async () => {
    setTransport(geoReply)
    await loadFileTree({ reset: true })
    setFileTreeView('surface')
    setFileTreeFlagsOnly(true)
    await vi.waitFor(() => expect($fileTree.get().status).toBe('ready'))
    await loadFileTree({ reset: true })
    expect($fileTreeView.get()).toBe('surface')
    expect($fileTreeFlagsOnly.get()).toBe(true)
    expect(calls.at(-1).payload).toEqual({ fromPanel: true, geometry: true })
  })

  it('SRS-21 AC-1 a reply to an older read is ignored; the newer geometry tree stays', async () => {
    const first = deferred()
    const second = deferred()
    const queue = [first, second]
    setTransport(() => queue.shift().promise)
    const a = loadFileTree({ reset: true })
    const b = refreshFileTree()
    second.resolve(okReply(geoFixture()))
    await b
    first.resolve(okReply(plainFixture()))
    await a
    expect($fileTree.get().tree.geometry).toBe(true)
  })

  it('SRS-21 AC-1 a reply without geometry is not read again (no loop)', async () => {
    setTransport(() => okReply(plainFixture()))
    await loadFileTree({ reset: true })
    setFileTreeView('surface')
    await new Promise((r) => setTimeout(r, 20))
    expect(calls).toHaveLength(1)
    expect($fileTree.get().tree.geometry).not.toBe(true)
  })

  it('SRS-21 AC-7 off screen and generic-name flags (from the same surface flags as could-be-a-component) are present in Layers right after open (FR-6.4)', async () => {
    setTransport(geoReply)
    await loadFileTree({ reset: true })
    const shown = shownFileTree($fileTree.get().tree, 'layers', false)
    expect(shown.flags.get('off')).toContain('off-screen')
    expect(shown.flags.get('copy')).toContain('generic-name')
  })

  it('SRS-21 AC-1 a geometry tree serves Layers too', async () => {
    setTransport(geoReply)
    await loadFileTree({ reset: true })
    setFileTreeView('surface')
    await vi.waitFor(() => expect($fileTree.get().status).toBe('ready'))
    setFileTreeView('layers')
    const { tree } = $fileTree.get()
    const shown = shownFileTree(tree, 'layers', false)
    expect(shown.flags.get('off')).toContain('off-screen')
    expect(shown.tree).toBe(tree)
  })

  it('SRS-21 AC-1 setFileTreeView ignores unknown values', async () => {
    setTransport(geoReply)
    setFileTreeView('grid')
    setFileTreeView(undefined)
    setFileTreeView('layers')
    expect($fileTreeView.get()).toBe('layers')
    expect(calls).toEqual([])
  })
})

describe('SRS-21 AC-1 expansion per view', () => {
  const surfaceLoaded = async () => {
    setTransport(geoReply)
    await loadFileTree({ reset: true })
    setFileTreeView('surface')
    await vi.waitFor(() => expect($fileTree.get().status).toBe('ready'))
  }

  it('SRS-21 AC-1 expanded ids are kept per view', async () => {
    await surfaceLoaded()
    expandNode('S')
    expandNode('card')
    expect($fileTreeExpanded.get().has('card')).toBe(true)
    expandAll()
    const surfaceSet = $fileTreeExpanded.get()
    setFileTreeView('layers')
    expect([...$fileTreeExpanded.get()]).toEqual(['p1'])
    expandNode('S')
    expect($fileTreeExpanded.get().has('S')).toBe(true)
    setFileTreeView('surface')
    expect($fileTreeExpanded.get()).toBe(surfaceSet)
  })

  it('SRS-21 AC-1 expandNode uses the shown tree of the current view', async () => {
    await surfaceLoaded()
    setFileTreeView('layers')
    expandNode('card') // a leaf in Layers
    expect($fileTreeExpanded.get().has('card')).toBe(false)
    setFileTreeView('surface')
    expandNode('card')
    expect($fileTreeExpanded.get().has('card')).toBe(true)
  })

  it('SRS-21 AC-1 refresh keeps each view\'s expanded ids that still exist', async () => {
    await surfaceLoaded()
    expandNode('S')
    expandNode('card')
    setFileTreeView('layers')
    expandNode('S')
    expandNode('grp')
    const smaller = geoFixture()
    smaller.pages[0].children[0].children = smaller.pages[0].children[0].children.filter((n) => n.id !== 'grp')
    setTransport(() => okReply(smaller))
    await refreshFileTree()
    expect([...$fileTreeExpanded.get()].sort()).toEqual(['S', 'p1'])
    setFileTreeView('surface')
    expect([...$fileTreeExpanded.get()].sort()).toEqual(['S', 'card', 'p1'])
  })
})

describe('SRS-21 AC-1 memo', () => {
  it('SRS-21 AC-1 surfaceViewOf and shownFileTree return the same objects for the same tree', async () => {
    setTransport(geoReply)
    await loadFileTree({ reset: true })
    const { tree } = $fileTree.get()
    expect(surfaceViewOf(tree)).toBe(surfaceViewOf(tree))
    expect(shownFileTree(tree, 'surface', false).tree).toBe(shownFileTree(tree, 'surface', false).tree)
    expect(shownFileTree(tree, 'surface', true).tree).toBe(shownFileTree(tree, 'surface', true).tree)
    expect(shownFileTree(tree, 'layers', true).tree).toBe(shownFileTree(tree, 'layers', true).tree)
    expect(shownFileTree(null, 'surface', true)).toMatchObject({ tree: null })
    await refreshFileTree()
    const next = $fileTree.get().tree
    expect(next).not.toBe(tree)
    expect(surfaceViewOf(next)).not.toBe(surfaceViewOf(tree))
    expect(shownFileTree(next, 'surface', true).tree).not.toBe(shownFileTree(tree, 'surface', true).tree)
  })
})

describe('SRS-21 AC-7 flags only', () => {
  const ids = (shown) => visibleRows(shown.tree, expandableIds(shown.tree)).map((r) => r.id)

  it('SRS-21 AC-7 Flags only filters either view and reveals the flagged rows', async () => {
    setTransport(() => okReply(geoFixture()))
    await loadFileTree({ reset: true })
    setFileTreeFlagsOnly(true)
    const layers = shownFileTree($fileTree.get().tree, 'layers', true)
    expect(ids(layers)).toEqual(['p1', 'S', 'copy', 'off'])
    expect(visibleRows(layers.tree, $fileTreeExpanded.get()).map((r) => r.id)).toEqual(['p1', 'S', 'copy', 'off'])
    setFileTreeView('surface')
    const surface = shownFileTree($fileTree.get().tree, 'surface', true)
    expect(visibleRows(surface.tree, $fileTreeExpanded.get()).map((r) => r.id)).toEqual(['p1', 'S', 'card', 'off'])
    setFileTreeFlagsOnly(false)
    const whole = shownFileTree($fileTree.get().tree, 'surface', false)
    expect(whole.tree).toBe(surfaceViewOf($fileTree.get().tree).tree)
    expect(visibleRows(whole.tree, $fileTreeExpanded.get()).length).toBeGreaterThan(4)
  })

  it('SRS-21 AC-7 Flags only on a file without flags gives no pages', async () => {
    const clean = { currentPageId: 'p', pages: [{ id: 'p', name: 'Page', isCurrent: true, children: [{ id: 'a', name: 'Header', type: 'board', children: [] }] }], nodeCount: 1, truncated: false }
    setTransport(() => okReply(clean))
    await loadFileTree({ reset: true })
    setFileTreeFlagsOnly(true)
    expect(shownFileTree($fileTree.get().tree, 'layers', true).tree.pages).toEqual([])
    expect(shownFileTree($fileTree.get().tree, 'surface', true).tree.pages).toEqual([])
  })
})

describe('SRS-21 AC-11 go to a stack', () => {
  it('SRS-21 AC-11 go-to on a stack row in By surface sends every member id', async () => {
    setTransport(() => okReply(geoFixture()))
    await loadFileTree({ reset: true })
    setFileTreeView('surface')
    setTransport(() => ({ success: true, message: 'ok', payload: {} }))
    expect(await goToNode('card')).toBe(true)
    expect(calls).toEqual([{ type: T.FOCUS_SHAPES, payload: { shapeIds: ['card', 'copy'], select: true, zoom: true, fromPanel: true } }])
  })

  it('SRS-21 AC-11 the same id in Layers sends one id', async () => {
    setTransport(() => okReply(geoFixture()))
    await loadFileTree({ reset: true })
    setTransport(() => ({ success: true, message: 'ok', payload: {} }))
    await goToNode('card')
    expect(calls[0].payload.shapeIds).toEqual(['card'])
  })

  it('SRS-21 AC-1 go-to on a page is unchanged in By surface', async () => {
    setTransport(() => okReply(geoFixture()))
    await loadFileTree({ reset: true })
    setFileTreeView('surface')
    setTransport(() => ({ success: true, message: 'ok', payload: {} }))
    expect(await goToNode('p1')).toBe(true)
    expect(calls).toEqual([{ type: T.OPEN_PAGE, payload: { pageId: 'p1', fromPanel: true } }])
  })
})

describe('SRS-21 AC-12 transport', () => {
  beforeEach(() => resetFileTreeStoreForTests())

  it('SRS-21 AC-12 fileTreeSend uses the injected transport', async () => {
    const seen = []
    __setFileTreeTransport(async (type, payload) => { seen.push({ type, payload }); return { success: true, payload: {} } })
    await fileTreeSend('X', { a: 1 })
    expect(seen).toEqual([{ type: 'X', payload: { a: 1 } }])
  })
})

describe('SRS-26 Reuse flags of the shown tree', () => {
  const finding = (id) => ({ rule: 'R-1', shapes: [{ id }] })
  // a board named "Board" would be flagged "Generic name" by itself
  const named = () => {
    const tree = makeTree()
    tree.pages[0].children[0].name = 'Home'
    tree.pages[1].children[0].name = 'Other'
    return tree
  }

  it('AC-10 (D-7): the findings of another page flag nothing', () => {
    const tree = makeTree()
    expect(shownFileTree(tree, 'layers', false, { pageId: 'p2', findings: [finding('t')] }).flags.has('t')).toBe(false)
    expect(shownFileTree(tree, 'layers', false, { pageId: 'p1', findings: [finding('t')] }).flags.get('t')).toEqual(['not-linked'])
  })

  it('AC-10: Flags only keeps a row that has only a Reuse flag', () => {
    const tree = named()
    expect(shownFileTree(tree, 'layers', true).tree.pages).toEqual([])
    const { tree: filtered } = shownFileTree(tree, 'layers', true, { pageId: 'p1', findings: [finding('t')] })
    expect(filtered.pages.map((p) => p.id)).toEqual(['p1'])
    expect(filtered.pages[0].children[0].children.map((n) => n.id)).toEqual(['t'])
  })

  it('AC-10: a new lint result changes the filtered tree', () => {
    const tree = named()
    const one = { pageId: 'p1', findings: [finding('t')] }
    const first = shownFileTree(tree, 'layers', true, one).tree
    expect(shownFileTree(tree, 'layers', true, one).tree).toBe(first)
    const next = shownFileTree(tree, 'layers', true, { pageId: 'p1', findings: [] }).tree
    expect(next).not.toBe(first)
    expect(next.pages).toEqual([])
  })

  it('AC-10: Flags only chosen before the check arrived opens the flagged rows', async () => {
    setTransport(() => okReply())
    await loadFileTree({ reset: true })
    setFileTreeFlagsOnly(true)
    setFileTreeReuse({ pageId: 'p1', findings: [finding('t')] })
    expect($fileTreeExpanded.get().has('b')).toBe(true)
  })
})
