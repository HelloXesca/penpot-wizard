// @covers SRS-19 AC-6, AC-7, AC-8, AC-9, AC-10 (FR-3.8, FR-4.3, FR-4.6, FR-5, FR-6, FR-7.3);
// invariants inv_latest, inv_gotoShown, inv_gotoNotice of specs/quint/srs19_file_hierarchy.qnt.
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, beforeEach } from 'vitest'
import {
  $fileTree, $fileTreeExpanded, __setFileTreeTransport, __setFileTreeClock, resetFileTreeStoreForTests,
  loadFileTree, refreshFileTree, toggleNode, expandNode, expandAll, collapseAll, goToNode, dismissNotice,
} from '../fileTreeStore'
import { ClientQueryType as T } from '@/types/types'
import { goToFailedNotice } from '@/utils/fileTree'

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
    expect(calls).toEqual([{ type: T.GET_FILE_TREE, payload: { fromPanel: true } }])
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
