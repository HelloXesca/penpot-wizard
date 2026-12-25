import { describe, it, expect, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  handleSrs23Probe, resetSrs23Probe, fnv1a, hex8, isSrs23Probe, SRS23_PROBE, MARKER_SET, FIXTURE_COLOUR,
} from '@/plugin/e2eSrs23Probe.js'
import { createFakePenpot10 } from '@/plugin/api10/testing/fakePenpot10'
import { findForbiddenTokens } from '../../../scripts/checkPluginBundle.js'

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
  const thread = { seqNumber: 1, resolved: false, owner: user, findComments: async () => [comment] }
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
    expect(r.entries.file.comments).toEqual([{ page: 'p1', seq: 1, resolved: false, comments: [{ author: 'Ann', content: 'hello' }] }])
    expect(r.entries.file.lists).toEqual({ connected: [{ id: 'lib', name: 'Shared' }], available: [{ id: 'a', name: 'Kit' }] })
    expect(r.entries.file.screens).toEqual([
      { id: 'r', name: 'Card', type: 'board', depth: 0 },
      { id: 'tx', name: 'Label', type: 'text', depth: 1, text: 'Buy' },
    ])
    expect(r.rows.find((x) => x.part === 'comments').extra).toEqual({ comments: 1 })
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
      ['gone', 'colors', 0, 'not connected'],
      ['local', 'colors', 1, undefined],
      ['file', 'comments', 0, 'no permission'],
      ['file', 'lists', 1, 'offline'],
    ])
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

/** fake Penpot 10 with marker items and look-alikes that must survive. */
async function dirty() {
  const fake = createFakePenpot10()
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
  return { fake, pp, marker, mine, set, shapes }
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
})

describe('SRS-23 AC-3: probe entry point', () => {
  it('SRS-23 AC-3: unknown types and thrown errors come back as failures', async () => {
    expect(isSrs23Probe('E2E_SRS23_X')).toBe(true)
    expect(isSrs23Probe('GET_PAGES')).toBe(false)
    expect((await handleSrs23Probe('E2E_SRS23_X', {}, {})).success).toBe(false)
    expect(await handleSrs23Probe(SRS23_PROBE.MARKERS, {}, {})).toMatchObject({ success: false })
  })
  it('SRS-23 AC-3: the source passes the plugin bundle token check and imports nothing', () => {
    const source = readFileSync(resolve(__dirname, '../../plugin/e2eSrs23Probe.js'), 'utf8')
    expect(findForbiddenTokens(source)).toEqual([])
    expect(source).not.toMatch(/^import /m)
  })
})
