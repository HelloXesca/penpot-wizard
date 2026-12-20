// @covers SRS-19 AC-3, AC-4, AC-5 (FR-3.1 to FR-3.8, NFR-1, NFR-2, NFR-4).
// Invariants of specs/quint/srs19_file_hierarchy.qnt checked on the real handler: inv_capped, inv_depth,
// inv_parentClosed, inv_truncFlag.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createFakePenpot10 } from '../api10/testing/fakePenpot10'
import { dispatchClientQuery } from '../dispatch'
import { LEGACY_GATE } from '../api10/legacyGate'
import { beginTurn, getTurnState, noteRollback, resetTurnState } from '../api10/turnState'
import { clampCaps, readFileTree, readLayerNode, FILE_TREE_DEFAULTS } from '../fileTreeHandlers'
import { findForbiddenTokens, findWarnings } from '../../../scripts/checkPluginBundle.js'
import { ClientQueryType as T } from '@/types/types'

let fake
const setup = (options = {}) => {
  fake = createFakePenpot10(options)
  globalThis.penpot = fake.penpot
  resetTurnState()
}
beforeEach(() => setup())
afterEach(() => {
  delete globalThis.penpot
  resetTurnState()
})

const rootOf = (pageIndex) => fake.penpot.currentFile.pages[pageIndex].root.id
const read = async (payload = {}) => (await dispatchClientQuery(T.GET_FILE_TREE, payload)).payload
const names = (nodes) => nodes.map((n) => n.name)

function walk(nodes, fn, depth = 1) {
  for (const n of nodes) {
    fn(n, depth)
    if (n.children) walk(n.children, fn, depth + 1)
  }
}
const countLayers = (tree) => {
  let c = 0
  for (const p of tree.pages) walk(p.children, () => (c += 1))
  return c
}

describe('SRS-19 AC-3: what the query returns', () => {
  it('SRS-19 AC-3 returns every page in file order with isCurrent and currentPageId', async () => {
    fake.penpot.createPage()
    const ids = fake.pages().map((p) => p.id)
    fake.setActivePage(ids[1])
    const r = await dispatchClientQuery(T.GET_FILE_TREE, {})
    expect(r.success).toBe(true)
    expect(r.payload.pages.map((p) => p.id)).toEqual(ids)
    expect(r.payload.pages.map((p) => p.name)).toEqual(fake.pages().map((p) => p.name))
    expect(r.payload.pages.map((p) => p.isCurrent)).toEqual([false, true, false])
    expect(r.payload.currentPageId).toBe(ids[1])
    expect(r.message).toBe('Read 0 layer(s) on 3 page(s).')
  })

  it('SRS-19 AC-3 layer nodes have id, name, type and children top-most first at every level, on every page', async () => {
    setup({ reverseChildrenWhenNotNatural: true })
    for (const pi of [0, 1]) {
      const board = fake.childOf(rootOf(pi), 'board', { name: `B${pi}` })
      const group = fake.childOf(board, 'group', { name: `G${pi}` })
      fake.childOf(group, 'rect', { name: `r1-${pi}` })
      fake.childOf(group, 'rect', { name: `r2-${pi}` })
      fake.childOf(board, 'text', { name: `t${pi}` })
      fake.childOf(rootOf(pi), 'board', { name: `top${pi}` })
    }
    const tree = await read()
    for (const pi of [0, 1]) {
      const page = tree.pages[pi]
      // inserted B, top: the later one is on top and comes first
      expect(names(page.children)).toEqual([`top${pi}`, `B${pi}`])
      const board = page.children[1]
      expect(board).toMatchObject({ id: expect.any(String), name: `B${pi}`, type: 'board' })
      expect(names(board.children)).toEqual([`t${pi}`, `G${pi}`])
      const group = board.children[1]
      expect(group.type).toBe('group')
      expect(names(group.children)).toEqual([`r2-${pi}`, `r1-${pi}`])
      expect(group.children[0].type).toBe('rectangle')
      expect('children' in group.children[0]).toBe(false)
      expect('children' in board.children[0]).toBe(false) // text leaf
      expect(page.children[0].children).toEqual([]) // empty board keeps []
    }
    expect(fake.flags.naturalChildOrdering).toBe(false)
  })

  it('SRS-19 AC-3 component name on an instance head, isMainComponent on a main, hidden on a hidden layer; children of an instance are not marked', async () => {
    const boardId = fake.childOf(rootOf(0), 'board', { name: 'Card' })
    fake.childOf(boardId, 'rect', { name: 'inner' })
    fake.childOf(rootOf(0), 'rect', { name: 'ghost', hidden: true })
    const main = fake.penpot.library.local.createComponent([fake.penpot.currentPage.getShapeById(boardId)])
    main.instance()
    const tree = await read()
    const flat = []
    walk(tree.pages[0].children, (n) => flat.push(n))
    const mainNode = flat.find((n) => n.isMainComponent)
    expect(mainNode.component).toEqual({ name: 'Card' })
    const copy = flat.find((n) => n.component && !n.isMainComponent)
    expect(copy.component).toEqual({ name: 'Card' })
    expect(copy.children.every((c) => !c.component && !c.isMainComponent)).toBe(true)
    expect(flat.find((n) => n.name === 'ghost').hidden).toBe(true)
    expect(flat.filter((n) => n.hidden)).toHaveLength(1)
  })

  it('SRS-19 AC-3 a descendant of an instance (isComponentInstance true, not a head) is not marked', () => {
    const node = readLayerNode({
      id: 'x', name: 'inner', type: 'rectangle',
      isComponentInstance: () => true, isComponentHead: () => false, isComponentRoot: () => false,
      component: () => ({ name: 'Card' }), isComponentMainInstance: () => false, hidden: false,
    })
    expect(node).toEqual({ id: 'x', name: 'inner', type: 'rectangle' })
  })

  it('SRS-19 AC-3 a throwing optional read leaves the field out', () => {
    const boom = () => { throw new Error('nope') }
    const stub = {
      id: 'a', name: 'n', type: 'board',
      isComponentInstance: boom,
      get hidden() { throw new Error('nope') },
    }
    expect(readLayerNode(stub)).toEqual({ id: 'a', name: 'n', type: 'board' })
    const stub2 = { id: 'b', name: 'm', type: 'board', isComponentInstance: () => true, isComponentHead: () => true, component: boom, isComponentMainInstance: boom, hidden: true }
    expect(readLayerNode(stub2)).toEqual({ id: 'b', name: 'm', type: 'board', hidden: true })
    expect(readLayerNode({ name: 'no id' })).toBeNull()
    expect(readLayerNode({ get id() { throw new Error('x') } })).toBeNull()
  })

  it('SRS-19 AC-3 without a file the query fails with a message', async () => {
    delete globalThis.penpot
    const r = await dispatchClientQuery(T.GET_FILE_TREE, {})
    expect(r).toMatchObject({ success: false, message: 'No Penpot file is open.' })
  })
})

function chain(parentId, depth) {
  let id = parentId
  for (let i = 0; i < depth; i += 1) id = fake.childOf(id, 'board', { name: `d${i + 1}` })
  return id
}

describe('SRS-19 AC-4: caps and truncation', () => {
  it('SRS-19 AC-4 maxNodes: reads breadth first over the pages, marks the cut parent and the total', async () => {
    for (const pi of [0, 1]) {
      for (let i = 0; i < 4; i += 1) {
        const b = fake.childOf(rootOf(pi), 'board', { name: `p${pi}b${i}` })
        fake.childOf(b, 'rect', { name: `p${pi}b${i}c` })
      }
    }
    const tree = await read({ maxNodes: 6 })
    expect(tree.nodeCount).toBe(6)
    expect(countLayers(tree)).toBe(6)
    expect(tree.truncated).toBe(true)
    expect(tree.truncatedReason).toBe('maxNodes')
    // all depth-1 layers of both pages (8) are cut at 6: page 1 has 4, page 2 got 2
    expect(tree.pages[0].children).toHaveLength(4)
    expect(tree.pages[1].children).toHaveLength(2)
    expect(tree.pages[1].childrenTruncated).toBe(true)
    expect(tree.pages[1].childCount).toBe(4)
    expect(tree.pages[0].childrenTruncated).toBeUndefined()
    // no depth-2 layer before every depth-1 layer
    walk(tree.pages[0].children, (n, d) => { if (d > 1) throw new Error('depth 2 read too early') })
    // the rest of the queue still gets exact totals
    expect(tree.pages[0].children[0].childrenTruncated).toBe(true)
    expect(tree.pages[0].children[0].childCount).toBe(1)
    expect(tree.caps.maxNodes).toBe(6)
  })

  it('SRS-19 AC-4 maxDepth: nothing deeper, the cut parent has childrenTruncated and childCount', async () => {
    const deep = chain(rootOf(0), 4)
    fake.childOf(deep, 'rect')
    fake.childOf(deep, 'rect')
    const tree = await read({ maxDepth: 3 })
    let maxSeen = 0
    walk(tree.pages[0].children, (n, d) => { maxSeen = Math.max(maxSeen, d) })
    expect(maxSeen).toBe(3)
    const d3 = tree.pages[0].children[0].children[0].children[0]
    expect(d3.name).toBe('d3')
    expect(d3.childrenTruncated).toBe(true)
    expect(d3.childCount).toBe(1)
    expect(tree.truncated).toBe(true)
    expect(tree.truncatedReason).toBe('maxDepth')
  })

  it('SRS-19 AC-4 a tree exactly maxDepth deep is not truncated', async () => {
    chain(rootOf(0), 3)
    const tree = await read({ maxDepth: 3 })
    expect(tree.truncated).toBe(false)
    expect('truncatedReason' in tree).toBe(false)
    expect(JSON.stringify(tree)).not.toContain('childrenTruncated')
    expect(tree.nodeCount).toBe(3)
  })

  it('SRS-19 AC-4 a tree exactly maxNodes big is not truncated', async () => {
    for (let i = 0; i < 3; i += 1) fake.childOf(rootOf(0), 'rect')
    const tree = await read({ maxNodes: 3 })
    expect(tree.truncated).toBe(false)
    expect(tree.nodeCount).toBe(3)
  })

  it('SRS-19 AC-4 time budget: a clock past the budget cuts the read and marks what is unread', () => {
    for (let i = 0; i < 5; i += 1) {
      const b = fake.childOf(rootOf(0), 'board')
      fake.childOf(b, 'rect')
    }
    let t = 0
    let calls = 0
    // time jumps past the budget after a few reads
    const clock = () => (calls++ > 6 ? 10_000 : t)
    const tree = readFileTree(fake.penpot, { maxNodes: 100, maxDepth: 10, readBudgetMs: 1000 }, clock)
    expect(tree.truncated).toBe(true)
    expect(tree.truncatedReason).toBe('time')
    expect(countLayers(tree)).toBe(tree.nodeCount)
    expect(tree.nodeCount).toBeLessThan(10)
    const marked = []
    for (const p of tree.pages) {
      if (p.childrenTruncated) marked.push(p)
      walk(p.children, (n) => { if (n.childrenTruncated) marked.push(n) })
    }
    expect(marked.length).toBeGreaterThan(0)
  })

  it('SRS-19 AC-4 time beats maxNodes and maxDepth as the reason', () => {
    for (let i = 0; i < 5; i += 1) fake.childOf(rootOf(0), 'rect')
    let calls = 0
    const clock = () => (calls++ >= 3 ? 10_000 : 0)
    const tree = readFileTree(fake.penpot, { maxNodes: 2, maxDepth: 5, readBudgetMs: 100 }, clock)
    expect(tree.truncatedReason).toBe('time')
    const t2 = readFileTree(fake.penpot, { maxNodes: 2, maxDepth: 5, readBudgetMs: 100 }, () => 0)
    expect(t2.truncatedReason).toBe('maxNodes')
    chain(rootOf(1), 3)
    const t3 = readFileTree(fake.penpot, { maxNodes: 100, maxDepth: 2, readBudgetMs: 100 }, () => 0)
    expect(t3.truncatedReason).toBe('maxDepth')
  })

  it('SRS-19 AC-4 payload caps are clamped; bad values take the defaults', () => {
    expect(clampCaps({})).toEqual(FILE_TREE_DEFAULTS)
    expect(clampCaps({ maxNodes: 999999, maxDepth: 999, readBudgetMs: 999999 })).toEqual({ maxNodes: 5000, maxDepth: 30, readBudgetMs: 15000 })
    expect(clampCaps({ maxNodes: 0, maxDepth: -4, readBudgetMs: 1 })).toEqual({ maxNodes: 1, maxDepth: 1, readBudgetMs: 50 })
    expect(clampCaps({ maxNodes: 'x', maxDepth: NaN, readBudgetMs: Infinity })).toEqual(FILE_TREE_DEFAULTS)
    expect(clampCaps({ maxNodes: 7.9 }).maxNodes).toBe(7)
  })

  it('SRS-19 AC-4 random trees keep the model invariants (inv_capped, inv_depth, inv_parentClosed, inv_truncFlag)', () => {
    let seed = 20261220
    const rnd = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      return seed / 4294967296
    }
    const int = (n) => Math.floor(rnd() * n)
    for (let round = 0; round < 200; round += 1) {
      fake = createFakePenpot10()
      globalThis.penpot = fake.penpot
      const all = new Map() // id -> { parent: id | 'page', depth }
      for (let pi = 0; pi < 2; pi += 1) {
        const pool = [{ id: rootOf(pi), depth: 0, container: true }]
        const n = int(25)
        for (let i = 0; i < n; i += 1) {
          const parent = pool.filter((p) => p.container)[int(pool.filter((p) => p.container).length)]
          const type = ['board', 'group', 'rect', 'text'][int(4)]
          const id = fake.childOf(parent.id, type)
          all.set(id, { parent: parent.id, depth: parent.depth + 1 })
          pool.push({ id, depth: parent.depth + 1, container: type === 'board' || type === 'group' })
        }
      }
      const caps = { maxNodes: 1 + int(30), maxDepth: 1 + int(6), readBudgetMs: 1000 }
      const tree = readFileTree(fake.penpot, caps, () => 0)
      const seen = new Set()
      for (const p of tree.pages) {
        walk(p.children, (n, d) => {
          seen.add(n.id)
          expect(d).toBeLessThanOrEqual(caps.maxDepth) // inv_depth
          const meta = all.get(n.id)
          expect(meta.depth).toBe(d)
        })
      }
      expect(seen.size).toBe(tree.nodeCount)
      expect(tree.nodeCount).toBeLessThanOrEqual(caps.maxNodes) // inv_capped
      for (const id of seen) {
        const parent = all.get(id).parent
        expect(parent.startsWith('board-') && !all.has(parent) ? true : seen.has(parent)).toBe(true) // inv_parentClosed
      }
      expect(tree.truncated).toBe(all.size > tree.nodeCount) // inv_truncFlag
    }
  })
})

describe('SRS-19 AC-5: read only and gated', () => {
  it('SRS-19 AC-5 writes nothing: no calls, no undo block, selection and page unchanged, flag restored', async () => {
    const b = fake.childOf(rootOf(0), 'board')
    fake.childOf(b, 'rect')
    fake.penpot.selection = [fake.penpot.currentPage.getShapeById(b)]
    const before = fake.calls.length
    const pageBefore = fake.activePageId()
    const selBefore = fake.penpot.selection.map((s) => s.id)
    beginTurn({})
    const observed = getTurnState().observedPageId
    for (const start of [false, true]) {
      fake.flags.naturalChildOrdering = start
      await read()
      expect(fake.flags.naturalChildOrdering).toBe(start)
    }
    expect(fake.calls.length).toBe(before)
    expect(fake.history.begun).toBe(0)
    expect(fake.activePageId()).toBe(pageBefore)
    expect(fake.penpot.selection.map((s) => s.id)).toEqual(selBefore)
    expect(getTurnState().observedPageId).toBe(observed)
  })

  it('SRS-19 AC-5 the flag is restored when the read throws', async () => {
    fake.flags.naturalChildOrdering = false
    Object.defineProperty(fake.penpot.currentFile, 'pages', { get() { throw new Error('boom') }, configurable: true })
    const r = await dispatchClientQuery(T.GET_FILE_TREE, {})
    expect(r.success).toBe(false)
    expect(r.message).toMatch(/Could not read the file: boom/)
    expect(fake.flags.naturalChildOrdering).toBe(false)
  })

  it('SRS-19 AC-5 goes through the gate with empty metadata; fromPanel keeps the rollback notice for the agent', async () => {
    expect(LEGACY_GATE[T.GET_FILE_TREE]).toEqual({})
    beginTurn({})
    noteRollback()
    const fromPanel = await dispatchClientQuery(T.GET_FILE_TREE, { fromPanel: true })
    expect(fromPanel.success).toBe(true)
    expect(fromPanel.payload.notice).toBeUndefined()
    const next = await dispatchClientQuery(T.GET_FILE_TREE, {})
    expect(next.payload.notice).toMatch(/Penpot undid recent changes/)
  })

  it('SRS-19 AC-5 the handler source has no forbidden plugin-realm tokens', () => {
    const text = readFileSync(resolve(process.cwd(), 'src/plugin/fileTreeHandlers.js'), 'utf8')
    expect(findForbiddenTokens(text)).toEqual([])
    expect(findWarnings(text)).toEqual([])
    expect(text).not.toMatch(/performance\./)
  })
})
