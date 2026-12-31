import { describe, it, expect, beforeEach, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  handleSrs23Probe, resetSrs23Probe, fnv1a, hex8, isSrs23Probe, SRS23_PROBE, MARKER_SET, FIXTURE_COLOUR,
} from '@/plugin/e2eSrs23Probe.js'
import { createFakePenpot10 } from '@/plugin/api10/testing/fakePenpot10'
import { findForbiddenTokens } from '../../../scripts/checkPluginBundle.js'
import { fileWideComments } from './srs23TestKit.js'

beforeEach(() => resetSrs23Probe())

/** A small hand-made Penpot with one of everything an index reads. */
function world() {
  const listeners = new Map()
  const offed = []
  const writes = []
  const user = { id: 'me', sessionId: 's1' }
  const variant = { id: 'v2', path: 'Form', name: 'Button', annotation: null, isVariant: () => true, variantProps: { Size: 'L' }, mainInstance: () => ({ id: 'm2' }) }
  const head = { id: 'v1', path: 'Form', name: 'Button', annotation: 'note', isVariant: () => true, variantProps: { Size: 'S' }, mainInstance: () => ({ id: 'm1' }) }
  head.variants = variant.variants = { id: 'set', variantComponents: () => [head, variant] }
  const colour = { id: 'k', path: '', name: 'Blue', color: '#0000FF', opacity: 1 }
  const typography = { id: 'y', path: '', name: 'Body', fontFamily: 'Inter', fontSize: '14' }
  const token = { id: 't', name: 'space.1', type: 'spacing', value: '4' }
  const tokenSet = { id: 'ts', name: 'Core', tokens: [token] }
  const comment = { user: { name: 'Ann' }, content: 'hello' }
  const thread = { seqNumber: 1, resolved: false, owner: user, board: { id: 'r' }, findComments: async () => [comment] }
  const shape = { id: 'r', name: 'Card', type: 'board', x: 1, y: 2, children: [{ id: 'tx', name: 'Label', type: 'text', characters: 'Buy' }] }
  const page = (id, shapes, threads) => ({
    id,
    name: id,
    root: { children: shapes },
    getShapeById: (sid) => shapes.find((s) => s.id === sid) ?? null,
    findCommentThreads: async () => threads,
  })
  const pages = [page('p1', [shape], [thread]), page('p2', [{ id: 'far', name: 'Far', x: 5, y: 6 }], [])]
  const library = { id: 'file', name: 'Local', components: [head], colors: [colour], typographies: [typography], tokens: { sets: [tokenSet] } }
  const connectedLib = { id: 'lib', name: 'Shared', components: [], colors: [], typographies: [], tokens: { sets: [] } }
  const available = [{ id: 'a', name: 'Kit' }]
  const pp = {
    currentFile: { revn: 7, pages },
    currentPage: pages[0],
    currentUser: user,
    activeUsers: [{ id: 'me', sessionId: 's2' }],
    selection: [shape],
    viewport: { center: { x: 10, y: 20 } },
    library: { local: library, connected: [connectedLib], availableLibraries: async () => available },
    on: (ev, cb) => { listeners.set(ev, cb); writes.push('on'); return Symbol(ev) },
    off: (id) => offed.push(id.description),
  }
  return { pp, listeners, offed, writes, head, variant, colour, typography, token, tokenSet, comment, thread, shape, pages, library, connectedLib, available }
}

let t = 0
const now = () => t
const call = (w, type, payload) => handleSrs23Probe(type, payload, w.pp, now)
const signals = async (w, payload) => (await call(w, SRS23_PROBE.SIGNALS, payload)).payload
const PARTS = ['components', 'colors', 'typographies', 'tokens']
const everything = { sources: ['local', 'lib'], parts: PARTS, comments: true, lists: true, screens: { pageId: 'p1' } }
const read = async (w, payload = everything) => (await call(w, SRS23_PROBE.READ, payload)).payload

describe('SRS-23 AC-3: probe signals', () => {
  it('SRS-23 AC-3: start is idempotent, events are logged with the clock, from returns newer ones', async () => {
    const w = world()
    await signals(w, { op: 'start' })
    expect((await signals(w, { op: 'start' })).listening).toEqual(['contentsave', 'contentrollback'])
    expect(w.writes).toHaveLength(2)
    t = 5
    w.listeners.get('contentsave')()
    t = 9
    w.listeners.get('contentrollback')()
    const all = await signals(w, { op: 'read' })
    expect(all.events).toEqual([{ ev: 'contentsave', t: 5 }, { ev: 'contentrollback', t: 9 }])
    expect((await signals(w, { op: 'read', from: 1 })).events).toEqual([{ ev: 'contentrollback', t: 9 }])
    expect(all).toMatchObject({ revn: 7, pageId: 'p1', center: { x: 10, y: 20 }, listening: true, total: 2 })
  })
  it('SRS-23 AC-3: the log is capped and counts what it drops', async () => {
    const w = world()
    await signals(w, { op: 'start' })
    for (let i = 0; i < 510; i += 1) w.listeners.get('contentsave')()
    const r = await signals(w, { op: 'read', from: 505 })
    expect(r.total).toBe(510)
    expect(r.events).toHaveLength(5)
    expect((await signals(w, { op: 'read' })).events).toHaveLength(500)
  })
  it('SRS-23 AC-3: a missing event or revn is said, not hidden', async () => {
    const w = world()
    w.pp.on = () => { throw new Error('no such event') }
    w.pp.currentFile.revn = undefined
    const started = await signals(w, { op: 'start' })
    expect(started.unsupported.contentsave).toBe('no such event')
    const r = await signals(w, { op: 'read' })
    expect(r).toMatchObject({ listening: false, revn: null })
    expect(r.revnError).toBeTruthy()
  })
  it('SRS-23 AC-3: shapes are found on any page, sessions are told apart, stop removes the listeners', async () => {
    const w = world()
    await signals(w, { op: 'start' })
    const r = await signals(w, { op: 'read', shapeIds: ['r', 'far', 'none'] })
    expect(r.shapes.r).toEqual({ found: true, x: 1, y: 2, name: 'Card', pageId: 'p1', selected: true })
    expect(r.shapes.far).toMatchObject({ pageId: 'p2', selected: false })
    expect(r.shapes.none).toEqual({ found: false })
    expect(r.users).toEqual({ sessions: 2, others: 0 }) // same account, second tab, this one not listed
    w.pp.activeUsers = [{ id: 'me', sessionId: 's1' }]
    expect((await signals(w, { op: 'read' })).users.sessions).toBe(1)
    await signals(w, { op: 'stop' })
    expect(w.offed).toEqual(['contentsave', 'contentrollback'])
    expect(w.writes).toHaveLength(2)
  })
  it('SRS-23 AC-3: new comment threads, and a refused permission', async () => {
    const w = world()
    w.comment.content = 'E2E-srs23-comment'
    const r = await signals(w, { op: 'read', comments: { known: [] } })
    expect(r.comments).toEqual({ threads: 1, fresh: [{ seq: 1, marked: true, mine: true }] })
    expect((await signals(w, { op: 'read', comments: { known: [1] } })).comments.fresh).toEqual([])
    w.pages[0].findCommentThreads = async () => { throw new Error('no permission for comment:read') }
    expect((await signals(w, { op: 'read', comments: {} })).comments).toMatchObject({ permission: true })
  })
  it('SRS-23 AC-3: new threads are found with one file read, known ones are not read again', async () => {
    const d = commented(8, () => 'E2E-srs23-comment')
    const ask = (known) => run(d.pp, SRS23_PROBE.SIGNALS, { op: 'read', comments: { known } })
    const all = await ask([])
    expect(all.comments.threads).toBe(8)
    expect(all.comments.fresh.map((f) => f.seq)).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
    expect([d.comments.threadCalls, d.comments.commentCalls, d.comments.maxInFlight]).toEqual([1, 8, 6])
    d.comments.reset()
    expect((await ask([1, 2, 3, 4, 5, 6, 7])).comments.fresh).toEqual([{ seq: 8, marked: true, mine: false }])
    expect(d.comments.commentCalls).toBe(1)
    d.comments.nullThreads = true
    expect((await ask([])).comments.error).toBeTruthy()
  })
})

describe('SRS-23 AC-2: probe reads', () => {
  it('SRS-23 AC-2: every part, every variant, the entry shapes', async () => {
    const r = await read(world(), { ...everything, entries: true })
    const local = r.entries.local
    expect(local.components).toEqual([
      { id: 'v1', path: 'Form', name: 'Button', note: 'note', set: 'set', props: { Size: 'S' } },
      { id: 'v2', path: 'Form', name: 'Button', note: null, set: 'set', props: { Size: 'L' } },
    ])
    expect(local.colors).toEqual([{ id: 'k', path: '', name: 'Blue', color: '#0000FF', opacity: 1, gradient: null }])
    expect(local.typographies).toEqual([{ id: 'y', path: '', name: 'Body', fontFamily: 'Inter', fontSize: '14' }])
    expect(local.tokens).toEqual([{ set: 'Core', id: 't', name: 'space.1', type: 'spacing', value: '4' }])
    expect(r.entries.file.comments).toEqual([{ seq: 1, resolved: false, comments: [{ author: 'Ann', content: 'hello' }] }])
    expect(r.entries.file.lists).toEqual({ connected: [{ id: 'lib', name: 'Shared' }], available: [{ id: 'a', name: 'Kit' }] })
    expect(r.entries.file.screens).toEqual([
      { id: 'r', name: 'Card', type: 'board', depth: 0 },
      { id: 'tx', name: 'Label', type: 'text', depth: 1, text: 'Buy' },
    ])
    expect(r.rows.find((x) => x.part === 'comments').extra).toEqual({ comments: 1, here: 1, elsewhere: 0, unknown: 0 })
    const withMain = await read(world(), { sources: ['local'], parts: ['components'], fields: 'index+main', entries: true })
    expect(withMain.entries.local.components.map((c) => c.main)).toEqual(['m1', 'm2'])
    const counted = await read(world(), { sources: ['local'], parts: ['components'], fields: 'count' })
    expect(counted.rows[0].count).toBe(1)
    expect(counted.entries).toBeUndefined()
  })
  it('SRS-23 AC-2: the hash is stable', async () => {
    expect((await read(world())).hash).toBe((await read(world())).hash)
    expect(hex8(fnv1a(''))).toBe('811c9dc5')
  })
  it.each([
    ['component name', (w) => { w.head.name = 'x' }],
    ['component path', (w) => { w.head.path = 'x' }],
    ['component note', (w) => { w.head.annotation = 'x' }],
    ['variant value', (w) => { w.variant.variantProps = { Size: 'XL' } }],
    ['colour value', (w) => { w.colour.color = '#000001' }],
    ['colour opacity', (w) => { w.colour.opacity = 0.5 }],
    ['typography family', (w) => { w.typography.fontFamily = 'x' }],
    ['typography size', (w) => { w.typography.fontSize = '15' }],
    ['token set name', (w) => { w.tokenSet.name = 'x' }],
    ['token name', (w) => { w.token.name = 'x' }],
    ['token value', (w) => { w.token.value = '5' }],
    ['comment text', (w) => { w.comment.content = 'x' }],
    ['comment author', (w) => { w.comment.user = { name: 'x' } }],
    ['comment resolved', (w) => { w.thread.resolved = true }],
    ['connected library name', (w) => { w.connectedLib.name = 'x' }],
    ['available library name', (w) => { w.available[0].name = 'x' }],
  ])('SRS-23 AC-2: the hash changes with the %s', async (_label, change) => {
    const before = (await read(world())).hash
    const w = world()
    change(w)
    expect((await read(w)).hash).not.toBe(before)
  })
  it('SRS-23 AC-2: one failing part does not stop the others', async () => {
    const w = world()
    w.pp.library.availableLibraries = async () => { throw new Error('offline') }
    w.pages[0].findCommentThreads = async () => { throw new Error('no permission') }
    const r = await read(w, { sources: ['gone', 'local'], parts: ['colors'], comments: true, lists: true })
    expect(r.rows.map((x) => [x.source, x.part, x.count, x.error])).toEqual([
      ['gone', 'colors', null, 'not connected'],
      ['local', 'colors', 1, undefined],
      ['file', 'comments', null, 'no permission'],
      ['file', 'lists', 1, 'offline'],
    ])
    expect(r.rows[3].extra).toEqual({ available: null, self: 0 })
  })
  it('SRS-23 AC-2: screens stop at the node and time budgets', async () => {
    const byNodes = await read(world(), { screens: { pageId: 'p1', maxNodes: 1 } })
    expect(byNodes.rows[0]).toMatchObject({ count: 1, truncated: 'maxNodes' })
    let tick = 0
    const slow = await handleSrs23Probe(SRS23_PROBE.READ, { screens: { pageId: 'p1', budgetMs: 5 } }, world().pp, () => { tick += 10; return tick })
    expect(slow.payload.rows[0].truncated).toBe('time')
  })
  it('SRS-23 AC-2: no connected library gives no rows', async () => {
    const r = await call(world(), SRS23_PROBE.READ, { sources: [], parts: PARTS })
    expect(r).toMatchObject({ success: true, payload: { rows: [] } })
  })
})

/** fake Penpot with the file-wide comments, one more page and n foreign threads on page 1. */
function commented(n = 0, text = (i) => `c${i}`) {
  const fake = createFakePenpot10()
  const comments = fileWideComments(fake)
  fake.penpot.createPage()
  const [p1, p2] = fake.pages().map((p) => p.id)
  for (let i = 0; i < n; i += 1) fake.addForeignThread(p1, text(i))
  return { fake, pp: fake.penpot, comments, p1, p2, raw: () => fake.threads(p1) }
}
const commentsRow = async (pp) => run(pp, SRS23_PROBE.READ, { comments: true, entries: true })
const emptyLib = (id, name) => ({ id, name, components: [], colors: [], typographies: [], tokens: { sets: [] } })

describe('SRS-23 AC-2: comments are read once per thread', () => {
  it('SRS-23 AC-2: one findCommentThreads and one findComments per thread, whatever the number of pages', async () => {
    const d = commented(5)
    const r = await commentsRow(d.pp)
    expect([d.comments.threadCalls, d.comments.commentCalls]).toEqual([1, 5])
    expect(r.rows[0].count).toBe(5)
    expect(r.entries.file.comments.map((e) => e.seq)).toEqual([1, 2, 3, 4, 5])
  })
  it('SRS-23 AC-2: at most 6 findComments at a time, and really in parallel', async () => {
    const d = commented(20)
    await commentsRow(d.pp)
    expect(d.comments.maxInFlight).toBe(6)
    expect(d.comments.commentCalls).toBe(20)
  })
  it('SRS-23 AC-2: a thread listed twice is read once', async () => {
    const d = commented(4)
    d.comments.duplicate = true
    const r = await commentsRow(d.pp)
    expect(r.rows[0].count).toBe(4)
    expect(d.comments.commentCalls).toBe(4)
  })
  it('SRS-23 AC-2: order and hash do not depend on which read ends first', async () => {
    const d = commented(8)
    d.comments.ticks = (seq) => seq
    const a = await commentsRow(d.pp)
    d.comments.ticks = (seq) => 20 - seq
    d.comments.reversed = true
    const b = await commentsRow(d.pp)
    expect(b.hash).toBe(a.hash)
    for (const r of [a, b]) {
      expect(r.entries.file.comments.map((e) => e.seq)).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
      expect(r.entries.file.comments.map((e) => e.comments[0].content)).toEqual(['c0', 'c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7'])
    }
  })
  /** Threads #1 to #4: on a board of page 1, of page 2, on a deleted board, on the bare canvas. */
  const placed = () => {
    const d = commented(4)
    const [first, second, gone] = d.raw()
    first.boardId = d.fake.shapeOn(d.p1, 'board')
    second.boardId = d.fake.shapeOn(d.p2, 'board')
    gone.boardId = d.fake.shapeOn(d.p1, 'board')
    d.fake.record(gone.boardId).removed = true
    return d
  }
  it('SRS-23 AC-2: threads are counted as on the open page, elsewhere or unknown, with one file read', async () => {
    const d = placed()
    const r = await commentsRow(d.pp)
    expect(r.rows[0].extra).toEqual({ comments: 4, here: 1, elsewhere: 2, unknown: 1 })
    expect(r.entries.file.comments.map((e) => Object.keys(e))).toEqual(Array(4).fill(['seq', 'resolved', 'comments']))
    expect([d.comments.threadCalls, d.comments.commentCalls]).toEqual([1, 4])
  })
  it('SRS-23 AC-2: another open page gives the same hash and comments, other counts', async () => {
    const d = placed()
    const a = await commentsRow(d.pp)
    await d.pp.openPage(d.p2)
    d.comments.reset()
    const b = await commentsRow(d.pp)
    expect(b.hash).toBe(a.hash)
    expect(b.entries.file.comments).toEqual(a.entries.file.comments)
    expect(a.rows[0].extra).toMatchObject({ here: 1, elsewhere: 2, unknown: 1 })
    expect(b.rows[0].extra).toMatchObject({ here: 1, elsewhere: 2, unknown: 1 })
    d.raw()[0].boardId = d.fake.shapeOn(d.p2, 'board') // two of the three boards are on page 2 now
    expect((await commentsRow(d.pp)).rows[0].extra).toMatchObject({ here: 2, elsewhere: 1, unknown: 1 })
  })
  it.each([
    ['no board', () => undefined],
    ['a board that cannot be read', () => { throw new Error('gone') }],
  ])('SRS-23 AC-2: a thread with %s is in an unknown place, not an error', async (_label, get) => {
    const w = world()
    Object.defineProperty(w.thread, 'board', { get })
    const r = await read(w, { comments: true })
    expect(r.rows[0]).toMatchObject({ count: 1, extra: { here: 0, elsewhere: 0, unknown: 1 } })
    expect(r.rows[0].error).toBeUndefined()
  })
  it('SRS-23 AC-2: a failing findComments makes the row an error and starts no further read', async () => {
    const d = commented(20)
    d.comments.failComments = (seq) => (seq === 1 ? new Error('boom') : undefined)
    d.comments.ticks = (seq) => (seq === 1 ? 1 : 5)
    const r = await commentsRow(d.pp)
    expect(r.rows[0]).toMatchObject({ count: null, error: 'boom', hash: '' })
    expect(d.comments.commentCalls).toBe(6)
    expect(d.comments.inFlight).toBe(0) // the running ones settled
    expect(r.entries.file?.comments).toBeUndefined()
  })
  it('SRS-23 AC-2: a thread without a number fails the read, it is not merged with another', async () => {
    const d = commented(3)
    d.raw()[0].seqNumber = undefined
    d.raw()[1].seqNumber = undefined
    const r = await commentsRow(d.pp)
    expect(r.rows[0]).toMatchObject({ count: null, error: 'a comment thread has no number' })
  })
  it.each([
    ['comment threads', (d) => { d.comments.nullThreads = true }],
    ['comments', (d) => { d.comments.nullComments = () => true }],
  ])('SRS-23 AC-2: a null list of %s is an error, not zero', async (what, change) => {
    const d = commented(2)
    change(d)
    const r = await commentsRow(d.pp)
    expect(r.rows[0]).toMatchObject({ count: null, hash: '' })
    expect(r.rows[0].error).toContain(`no list for ${what}`)
  })
  it('SRS-23 AC-2: a null list of connectable libraries is an error, not zero', async () => {
    const d = commented()
    d.pp.library.availableLibraries = async () => null
    const r = await run(d.pp, SRS23_PROBE.READ, { lists: true })
    expect(r.rows[0].error).toContain('no list for connectable libraries')
    expect(r.rows[0].extra.available).toBeNull()
  })
  it('SRS-23 AC-2: a null list of a library part is an error, not zero', async () => {
    const fake = createFakePenpot10({ connected: [{ ...emptyLib('lib-1', 'L'), colors: null }] })
    const r = await run(fake.penpot, SRS23_PROBE.READ, { sources: ['lib-1'], parts: ['colors', 'components'] })
    expect(r.rows[0]).toMatchObject({ part: 'colors', count: null })
    expect(r.rows[0].error).toContain('no list for colors')
    expect(r.rows[1]).toMatchObject({ part: 'components', count: 0 })
    expect(r.rows[1].error).toBeUndefined()
  })
  it('SRS-23 AC-2: the open file in library.connected is skipped', async () => {
    let fake
    const self = { ...emptyLib('file-1', 'Test file'), get components() { return fake.penpot.library.local.components } }
    fake = createFakePenpot10({ connected: [emptyLib('lib-1', 'L'), self] })
    const pp = fake.penpot
    expect(pp.library.local.id).toBe('file-1')
    const board = pp.createBoard()
    board.name = 'E2E-srs23-target'
    pp.library.local.createComponent([board])
    const lists = await run(pp, SRS23_PROBE.READ, { lists: true, entries: true })
    expect(lists.entries.file.lists.connected.map((l) => l.id)).toEqual(['lib-1'])
    expect(lists.rows[0]).toMatchObject({ count: 1, extra: { self: 1 } })
    const source = await run(pp, SRS23_PROBE.READ, { sources: ['file-1'], parts: ['colors'] })
    expect(source.rows[0].error).toBe('not connected')
    expect((await run(pp, SRS23_PROBE.MARKERS, { where: 'connected' })).components).toEqual([])
  })
  it.each([
    ['throws', () => { throw new Error('the open file id is gone') }],
    ['is null', () => null],
    ['is undefined', () => undefined],
  ])('SRS-23 AC-2: when the open file id %s, the connected list is not read', async (_label, get) => {
    const fake = createFakePenpot10({ connected: [emptyLib('lib-1', 'L')] })
    Object.defineProperty(fake.penpot.library.local, 'id', { get, configurable: true })
    const r = await run(fake.penpot, SRS23_PROBE.READ, { sources: ['lib-1'], parts: ['colors'], lists: true, entries: true })
    for (const row of r.rows) {
      expect(row.count).toBeNull()
      expect(row.error).toContain('the open file')
    }
    expect(r.entries.file?.lists).toBeUndefined()
  })
})

const strange = (variants) => ({ id: 'odd', name: 'Odd', path: '', annotation: null, isVariant: () => true, variantProps: {}, variants })

describe('SRS-23 AC-2: component and screen lists that are missing', () => {
  it.each([
    ['variants', null],
    ['variantComponents()', { id: 'set', variantComponents: () => null }],
  ])('SRS-23 AC-2: a variant with null %s is an error of the components read, not of the markers', async (_label, variants) => {
    const fake = createFakePenpot10({ connected: [{ ...emptyLib('lib-1', 'L'), components: [strange(variants)] }] })
    const r = await run(fake.penpot, SRS23_PROBE.READ, { sources: ['lib-1'], parts: ['components'] })
    expect(r.rows[0]).toMatchObject({ count: null, hash: '' })
    expect(r.rows[0].error).toContain('no list for variants')
    expect((await run(fake.penpot, SRS23_PROBE.MARKERS, { where: 'connected' })).components).toEqual([])
  })
  it('SRS-23 AC-2: a strange variant in the file does not block cleanup', async () => {
    const d = await dirty()
    const own = Object.getOwnPropertyDescriptor(d.pp.library.local, 'components').get
    Object.defineProperty(d.pp.library.local, 'components', { get: () => [strange(null), ...own()], configurable: true })
    const r = await run(d.pp, SRS23_PROBE.CLEANUP, { components: [d.marker.id] })
    expect([r.errors, r.left]).toEqual([[], []])
  })
  it('SRS-23 AC-2: markers of a library with a null component list fail, they are not "none"', async () => {
    const fake = createFakePenpot10({ connected: [{ ...emptyLib('lib-1', 'L'), components: null }] })
    const r = await handleSrs23Probe(SRS23_PROBE.MARKERS, { where: 'connected' }, fake.penpot, now)
    expect(r.success).toBe(false)
    expect(r.message).toContain('no list for components')
  })
  it('SRS-23 AC-2: a null component list is an error of the count read too', async () => {
    const fake = createFakePenpot10({ connected: [{ ...emptyLib('lib-1', 'L'), components: null }] })
    const r = await run(fake.penpot, SRS23_PROBE.READ, { sources: ['lib-1'], parts: ['components'], fields: 'count' })
    expect(r.rows[0]).toMatchObject({ count: null, hash: '' })
    expect(r.rows[0].error).toContain('no list for components')
  })
  it('SRS-23 AC-2: a page without a list of root children is an error, not an empty page', async () => {
    const w = world()
    w.pages[0].root.children = null
    const r = await read(w, { screens: { pageId: 'p1' } })
    expect(r.rows[0]).toMatchObject({ count: null, hash: '' })
    expect(r.rows[0].error).toContain('no list for screens')
  })
  it.each([
    ['components', 'components', { components: null }],
    ['colors', 'colors', { colors: null }],
    ['typographies', 'typographies', { typographies: null }],
    ['tokens', 'token sets', { tokens: { sets: null } }],
    ['tokens', 'tokens', { tokens: { sets: [{ name: 's', tokens: null }] } }],
  ])('SRS-23 AC-2: a null list in the %s read (%s) is an error', async (part, what, patch) => {
    const fake = createFakePenpot10({ connected: [{ ...emptyLib('lib-1', 'L'), ...patch }] })
    const r = await run(fake.penpot, SRS23_PROBE.READ, { sources: ['lib-1'], parts: [part] })
    expect(r.rows[0]).toMatchObject({ count: null, hash: '' })
    expect(r.rows[0].error).toContain(`no list for ${what}`)
  })
  it('SRS-23 AC-2: a null library.connected is an error of the lists and of a source', async () => {
    const fake = createFakePenpot10()
    Object.defineProperty(fake.penpot.library, 'connected', { get: () => null, configurable: true })
    const r = await run(fake.penpot, SRS23_PROBE.READ, { sources: ['lib-1'], parts: ['colors'], lists: true })
    for (const row of r.rows) {
      expect(row.count).toBeNull()
      expect(row.error).toContain('no list for connected libraries')
    }
  })
  it('SRS-23 AC-2: a resolved thread is counted', async () => {
    const d = commented(2)
    d.raw()[0].resolved = true
    const r = await commentsRow(d.pp)
    expect(r.rows[0].count).toBe(2)
    expect(r.entries.file.comments.map((e) => e.resolved)).toEqual([true, false])
  })
})

/** fake Penpot 10 with marker items and look-alikes that must survive. */
async function dirty() {
  const fake = createFakePenpot10()
  const comments = fileWideComments(fake)
  const pp = fake.penpot
  const rect = (name) => { const s = pp.createRectangle(); s.name = name; return s }
  const comp = (name) => { const b = pp.createBoard(); b.name = name; return pp.library.local.createComponent([b]) }
  const marker = comp('E2E-srs23-target')
  const mine = comp('Button')
  const colour = pp.library.local.createColor()
  colour.name = FIXTURE_COLOUR
  const gradient = pp.library.local.createColor()
  gradient.name = FIXTURE_COLOUR
  gradient.gradient = { type: 'linear' }
  pp.library.local.createColor().name = 'Brand'
  const set = pp.library.local.tokens.addSet({ name: MARKER_SET })
  set.addToken({ type: 'number', name: 'e2e.srs23.token', value: '1' })
  const shapes = [rect('E2E-srs23-marker'), rect('Keep me'), rect('E2E-srs23-other')]
  return { fake, comments, pp, marker, mine, set, shapes }
}
const run = async (pp, type, payload) => (await handleSrs23Probe(type, payload, pp, now)).payload
const names = (pp) => pp.currentPage.findShapes().map((s) => s.name)

describe('SRS-23 AC-3: markers and cleanup', () => {
  it('SRS-23 AC-3: markers only; a gradient fixture is not plain', async () => {
    const { pp } = await dirty()
    const m = await run(pp, SRS23_PROBE.MARKERS, { where: 'local' })
    expect(m.components.map((c) => c.name)).toEqual(['E2E-srs23-target'])
    expect(m.colors.map((c) => c.plain)).toEqual([true, false])
    expect(m.tokenSets[0].tokens).toEqual([{ name: 'e2e.srs23.token', value: '1' }])
    expect((await run(pp, SRS23_PROBE.MARKERS, { where: 'connected' })).components).toEqual([])
  })
  it('SRS-23 AC-3: removes by id, only with the prefix; nothing left when all is gone', async () => {
    const d = await dirty()
    const r = await run(d.pp, SRS23_PROBE.CLEANUP, {
      components: [d.marker.id, d.mine.id],
      shapes: [{ id: d.shapes[0].id }, { id: d.shapes[1].id }],
      tokenSets: [d.set.id],
    })
    expect(r.left.map((l) => [l.kind, l.id, l.why])).toEqual([
      ['component', d.mine.id, 'name was changed'],
      ['shape', d.shapes[1].id, 'name was changed'],
    ])
    expect(names(d.pp)).toContain('Keep me')
    expect(names(d.pp)).toContain('E2E-srs23-other') // not listed: kept
    expect(names(d.pp)).not.toContain('E2E-srs23-marker')
    expect(d.fake.tokenSetsRaw).toEqual([])
    const again = await run(d.pp, SRS23_PROBE.CLEANUP, { shapes: [{ id: d.shapes[0].id }] })
    expect(again.left).toEqual([])
  })
  it('SRS-23 AC-3: sweep removes prefixed shapes only', async () => {
    const d = await dirty()
    const r = await run(d.pp, SRS23_PROBE.CLEANUP, { sweep: true })
    expect(r.swept).toBeGreaterThan(0)
    expect(names(d.pp).filter((n) => n.startsWith('E2E-srs23-'))).toEqual([])
    expect(names(d.pp)).toContain('Keep me')
  })
  it('SRS-23 AC-3: only our own marked thread is removed', async () => {
    const d = await dirty()
    const page = d.pp.currentPage
    const ours = await page.addCommentThread('E2E-srs23-comment', { x: 0, y: 0 })
    const plain = await page.addCommentThread('mine, unmarked', { x: 0, y: 0 })
    const foreign = d.fake.addForeignThread(page.id, 'E2E-srs23-comment')
    const r = await run(d.pp, SRS23_PROBE.CLEANUP, { threads: [ours, plain, foreign].map((t) => ({ pageId: page.id, seq: t.seqNumber })) })
    expect(r.left.map((l) => [l.id, l.why])).toEqual([[plain.seqNumber, 'not ours'], [foreign.seqNumber, 'not ours']])
  })
  it('SRS-23 AC-3: a marker page goes and the given page is open again; one error does not stop the rest', async () => {
    const d = await dirty()
    const start = d.pp.currentPage.id
    const page = d.pp.createPage()
    page.name = 'E2E-srs23-page'
    await d.pp.openPage(page)
    const getSetById = d.pp.library.local.tokens.getSetById
    Object.defineProperty(d.pp.library.local.tokens, 'getSetById', { configurable: true, value: () => { throw new Error('broken') } })
    const r = await run(d.pp, SRS23_PROBE.CLEANUP, { tokenSets: ['x'], pages: [page.id], openPage: start })
    expect(getSetById).toBeTruthy()
    expect(r.errors).toEqual(['broken', 'broken'])
    expect(r.pageId).toBe(start)
    expect(d.fake.pages().map((p) => p.name)).not.toContain('E2E-srs23-page')
  })
  it('SRS-23 AC-3: threads are found by number in the whole file, also when the recorded page is gone', async () => {
    const d = await dirty()
    d.pp.createPage()
    const p2 = d.fake.pages()[1].id
    const add = async (text) => (await d.pp.currentPage.addCommentThread(text, { x: 0, y: 0 })).seqNumber
    const ours = await add('E2E-srs23-comment')
    const plain = await add('mine, unmarked')
    const foreign = d.fake.addForeignThread(p2, 'E2E-srs23-comment').seqNumber
    const other = await add('E2E-srs23-comment')
    d.comments.reset()
    await run(d.pp, SRS23_PROBE.CLEANUP, {})
    expect([d.comments.threadCalls, d.comments.commentCalls]).toEqual([0, 0])
    const r = await run(d.pp, SRS23_PROBE.CLEANUP, {
      threads: [{ pageId: 'page-gone', seq: ours }, { pageId: 'page-gone', seq: plain }, { pageId: p2, seq: foreign }, { pageId: 'page-gone', seq: ours }],
    })
    expect(r.left).toEqual([{ kind: 'comment thread', id: plain, why: 'not ours' }, { kind: 'comment thread', id: foreign, why: 'not ours' }])
    expect(d.comments.removed).toEqual([ours])
    expect(d.fake.pages().flatMap((p) => d.fake.threads(p.id)).map((t) => t.seqNumber)).toContain(other)
    expect([d.comments.threadCalls, d.comments.commentCalls]).toEqual([2, 5])
    expect(r.errors).toEqual([])
  })
  it('SRS-23 AC-3: a thread that cannot be removed or read does not stop the rest', async () => {
    const setup = async () => {
      const d = await dirty()
      const start = d.pp.currentPage.id
      const add = async () => (await d.pp.currentPage.addCommentThread('E2E-srs23-comment', { x: 0, y: 0 })).seqNumber
      const a = await add()
      const b = await add()
      const page = d.pp.createPage()
      page.name = 'E2E-srs23-page'
      await d.pp.openPage(page)
      const payload = (seqs) => ({ threads: seqs.map((seq) => ({ pageId: start, seq })), pages: [page.id], openPage: start })
      const gone = () => expect(d.fake.pages().map((p) => p.name)).not.toContain('E2E-srs23-page')
      return { d, a, b, start, payload, gone }
    }

    const refused = await setup()
    refused.d.comments.failRemove = (seq) => (seq === refused.a ? new Error('refused') : undefined)
    const r = await run(refused.d.pp, SRS23_PROBE.CLEANUP, refused.payload([refused.a, refused.b]))
    expect(refused.d.comments.removed).toEqual([refused.b])
    expect(r.errors).toEqual(['refused'])
    expect(r.left).toEqual([{ kind: 'comment thread', id: refused.a }])
    expect(r.pageId).toBe(refused.start)
    refused.gone()

    const unread = await setup()
    unread.d.comments.failComments = (seq) => (seq === unread.a ? new Error('unreadable') : undefined)
    const u = await run(unread.d.pp, SRS23_PROBE.CLEANUP, unread.payload([unread.a, unread.b]))
    expect(unread.d.comments.removed).toEqual([unread.b])
    expect(u.errors).toEqual(['unreadable', 'unreadable'])
    expect(u.left).toEqual([{ kind: 'comment thread', id: unread.a, why: 'not read' }])
    unread.gone()

    const offline = await setup()
    offline.d.comments.failThreads = new Error('offline')
    const o = await run(offline.d.pp, SRS23_PROBE.CLEANUP, offline.payload([offline.a]))
    expect(o.errors).toEqual(['offline', 'offline'])
    expect(o.left).toEqual([{ kind: 'comment thread', id: offline.a, why: 'not read' }])
    offline.gone()
  })
})

describe('SRS-23 AC-3: which threads cleanup removes', () => {
  const add = async (d, text) => (await d.pp.currentPage.addCommentThread(text, { x: 0, y: 0 })).seqNumber
  const raw = (d, seq) => d.fake.threads(d.pp.currentPage.id).find((t) => t.seqNumber === seq)
  it('SRS-23 AC-3: resolved and answered marker threads of ours go; a marker only in a reply does not count', async () => {
    const d = await dirty()
    const resolved = await add(d, 'E2E-srs23-comment')
    const answered = await add(d, 'E2E-srs23-comment')
    const unmarked = await add(d, 'mine, unmarked')
    raw(d, resolved).resolved = true
    raw(d, answered).comments.push({ user: d.pp.otherUser, content: 'a foreign reply' })
    raw(d, unmarked).comments.push({ user: d.pp.otherUser, content: 'E2E-srs23-comment' })
    const r = await run(d.pp, SRS23_PROBE.CLEANUP, { threads: [resolved, answered, unmarked].map((seq) => ({ seq })) })
    expect(d.comments.removed).toEqual([resolved, answered])
    expect(r.left).toEqual([{ kind: 'comment thread', id: unmarked, why: 'not ours' }])
  })
  it('SRS-23 AC-3: a removal that never settles is given up after 5 s and the rest goes on', async () => {
    const d = await dirty()
    const a = await add(d, 'E2E-srs23-comment')
    const b = await add(d, 'E2E-srs23-comment')
    d.comments.hangRemove = (seq) => seq === a
    vi.useFakeTimers()
    try {
      let done
      run(d.pp, SRS23_PROBE.CLEANUP, { threads: [{ seq: a }, { seq: b }], sweep: true }).then((r) => { done = r })
      await vi.advanceTimersByTimeAsync(5000)
      expect(done).toBeDefined()
      expect(done.errors).toEqual(['the comment removal did not finish in 5 s'])
      expect(done.left).toEqual([{ kind: 'comment thread', id: a }])
      expect(d.comments.removed).toEqual([b])
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('SRS-23 AC-3: cleanup in the hardened plugin, without global timers', () => {
  /** Runs `body` with the global timers deleted, as hardenRealm leaves them, and gives it the kept ones. */
  const hardened = async (body) => {
    const kept = { setTimeout: globalThis.setTimeout.bind(globalThis), clearTimeout: globalThis.clearTimeout.bind(globalThis) }
    const real = { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout }
    delete globalThis.setTimeout
    delete globalThis.clearTimeout
    try {
      return await body(kept)
    } finally {
      Object.assign(globalThis, real)
    }
  }
  const oneThread = async () => {
    const d = await dirty()
    const seq = (await d.pp.currentPage.addCommentThread('E2E-srs23-comment', { x: 0, y: 0 })).seqNumber
    return { d, seq }
  }
  const clean = async (d, seq, timers) => (await handleSrs23Probe(SRS23_PROBE.CLEANUP, { threads: [{ seq }] }, d.pp, now, timers)).payload

  it('SRS-23 AC-3: a slow removal is awaited with the timers that were passed in', async () => {
    const { d, seq } = await oneThread()
    const r = await hardened((kept) => {
      d.comments.delayRemove = () => new Promise((done) => { kept.setTimeout(done, 20) })
      return clean(d, seq, kept)
    })
    expect(r.errors).toEqual([])
    expect(r.left).toEqual([])
    expect(d.comments.removed).toEqual([seq])
  })
  it('SRS-23 AC-3: a removal that never settles still gives the 5 s error', async () => {
    const { d, seq } = await oneThread()
    d.comments.hangRemove = () => true
    const waits = []
    const r = await hardened((kept) => clean(d, seq, {
      setTimeout: (f, ms) => { waits.push(ms); return kept.setTimeout(f, 0) },
      clearTimeout: kept.clearTimeout,
    }))
    expect(waits).toEqual([5000])
    expect(r.errors).toEqual(['the comment removal did not finish in 5 s'])
    expect(r.left).toEqual([{ kind: 'comment thread', id: seq }])
  })
  it('SRS-23 AC-3: plugin.js passes its private timers to the probe', () => {
    const source = readFileSync(resolve(__dirname, '../../plugin/plugin.js'), 'utf8')
    expect(source).toContain('handleSrs23Probe(type, payload, penpot, privateRefs.now, privateRefs)')
  })
})

describe('SRS-23 AC-3: probe entry point', () => {
  it('SRS-23 AC-3: unknown types and thrown errors come back as failures', async () => {
    expect(isSrs23Probe('E2E_SRS23_X')).toBe(true)
    expect(isSrs23Probe('GET_PAGES')).toBe(false)
    expect((await handleSrs23Probe('E2E_SRS23_X', {}, {})).success).toBe(false)
    expect(await handleSrs23Probe(SRS23_PROBE.MARKERS, {}, {})).toMatchObject({ success: false })
  })
  it('SRS-23 AC-3: the source passes the plugin bundle token check and imports only the asset reader', () => {
    const source = readFileSync(resolve(__dirname, '../../plugin/e2eSrs23Probe.js'), 'utf8')
    expect(findForbiddenTokens(source)).toEqual([])
    expect(source.match(/^import .*$/gm)).toEqual(["import { readLibraryParts } from './projectAssets.js';"])
  })
})
