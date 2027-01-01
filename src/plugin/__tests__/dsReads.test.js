// SRS-25 part 1: the plugin's reads of where the components are (FR-1.2, FR-1.5).
import { describe, it, expect, afterEach, vi } from 'vitest'
import { createFakePenpot10 } from '../api10/testing/fakePenpot10.js'
import { dispatchClientQuery } from '../dispatch.js'
import { ClientQueryType as T } from '../../types/types.js'
import { takeDsBaseline, resetDsBaseline, forgetDsReads, copiesOf } from '../dsReads.js'
import { homeChoices, unitsOf } from '../../utils/dsHome.js'

afterEach(() => { delete globalThis.penpot; vi.restoreAllMocks() })

function setup(options) {
  const f = createFakePenpot10(options)
  globalThis.penpot = f.penpot
  const [p1, p2] = f.pages()
  const view = (id) => f.penpot.currentFile.pages.map((p) => p.getShapeById(id)).find(Boolean)
  const on = (pageId, type, name) => f.shapeOn(pageId, type, { name })
  const inside = (parentId, type, name) => f.childOf(parentId, type, { name })
  const component = (id) => f.penpot.library.local.createComponent([view(id)])
  const read = async (payload) => (await dispatchClientQuery(T.READ_DS, { fromPanel: true, ...payload })).payload
  return { f, p1, p2, view, on, inside, component, read }
}
const topOf = (r, name) => {
  const item = r.items.find((i) => i.name === name)
  return r.tops.find((t) => t.id === item.top)
}

describe('READ_DS places', () => {
  it('AC-3: a main in a board, in a section of a board, deep in a screen and loose on a page each give their top', async () => {
    const s = setup()
    const board = s.on(s.p1.id, 'board', 'COMPONENTS')
    const section = s.inside(board, 'board', 'Section')
    const screen = s.on(s.p1.id, 'board', 'Home screen')
    const card = s.inside(screen, 'board', 'Card area')
    s.inside(card, 'rect', 'bg')
    for (const [parent, name] of [[board, 'A'], [section, 'B'], [card, 'C']]) s.component(s.inside(parent, 'board', name))
    s.component(s.on(s.p1.id, 'board', 'D'))
    const r = await s.read({ part: 'places', workMs: 1000 })
    expect(r.next).toBeNull()
    expect(topOf(r, 'A')).toMatchObject({ id: board, name: 'COMPONENTS', type: 'board', pageId: s.p1.id })
    expect(topOf(r, 'B').id).toBe(board)
    expect(topOf(r, 'C')).toMatchObject({ id: screen, type: 'board' })
    expect(topOf(r, 'D')).toMatchObject({ id: s.p1.id, type: 'page', name: 'Page 1' })
    const d = r.items.find((i) => i.name === 'D')
    expect(d.unit).toBe(d.main)
    // each top once, and the page of each
    expect(r.tops.map((t) => t.id).sort()).toEqual([board, screen, s.p1.id].sort())
  })

  it('AC-3: a variant set is one unit, its container', async () => {
    const s = setup()
    const a = s.on(s.p1.id, 'board', 'Button / Primary')
    const b = s.on(s.p1.id, 'board', 'Button / Secondary')
    const comps = [s.component(a), s.component(b)]
    const container = s.f.penpot.createVariantFromComponents(comps.map((c) => c.mainInstance()))
    const r = await s.read({ part: 'places', workMs: 1000 })
    expect(new Set(r.items.map((i) => i.unit))).toEqual(new Set([container.id]))
    expect(r.items).toHaveLength(2)
    expect(r.tops).toHaveLength(1)
    expect(r.tops[0]).toMatchObject({ type: 'page', units: 1 })
  })

  it('AC-3: units, texts and sections are counted apart from other layers', async () => {
    const s = setup()
    const board = s.on(s.p1.id, 'board', 'Kit')
    s.component(s.inside(board, 'board', 'A'))
    s.inside(board, 'text', 'Title')
    const section = s.inside(board, 'group', 'Buttons')
    s.component(s.inside(section, 'board', 'B'))
    s.inside(section, 'text', 'label')
    s.inside(board, 'rect', 'bg')
    const mixed = s.inside(board, 'board', 'Mixed')
    s.component(s.inside(mixed, 'board', 'C'))
    s.inside(mixed, 'rect', 'line')
    const r = await s.read({ part: 'places', workMs: 1000 })
    expect(r.tops).toEqual([
      expect.objectContaining({ id: s.p1.id, type: 'page', units: 0, other: 1 }),
      expect.objectContaining({ id: board, units: 2, other: 2, cut: false }),
    ])
    expect(r.layers).toBeGreaterThan(0)
  })

  it('AC-3: the page of a top layer is counted too, so a page of small sections can count', async () => {
    const s = setup()
    for (const name of ['Buttons', 'Forms']) s.component(s.inside(s.on(s.p1.id, 'board', name), 'board', `${name} one`))
    const r = await s.read({ part: 'places', workMs: 1000 })
    expect(r.tops.find((t) => t.type === 'page')).toMatchObject({ id: s.p1.id, units: 2, other: 0 })
    expect(r.tops).toHaveLength(3)
  })

  it('AC-3: mains on another page are read without opening it', async () => {
    const s = setup()
    const board = s.on(s.p2.id, 'board', 'COMPONENTS')
    s.f.setActivePage(s.p2.id)
    s.component(s.inside(board, 'board', 'A'))
    s.f.setActivePage(s.p1.id)
    s.f.calls.length = 0
    const r = await s.read({ part: 'places', workMs: 1000 })
    expect(topOf(r, 'A')).toMatchObject({ id: board, pageId: s.p2.id })
    expect(s.f.calls).not.toContain('openPage')
    expect(s.f.activePageId()).toBe(s.p1.id)
  })

  it('NFR-1: a step stops when its time is used and reads at least one main', async () => {
    const s = setup()
    const board = s.on(s.p1.id, 'board', 'COMPONENTS')
    for (const name of ['A', 'B', 'C']) s.component(s.inside(board, 'board', name))
    let now = 0
    vi.spyOn(Date, 'now').mockImplementation(() => (now += 100))
    const first = await s.read({ part: 'places', workMs: 12 })
    expect(first.items).toHaveLength(1)
    expect(first.next).toBe(1)
    const second = await s.read({ part: 'places', from: first.next, workMs: 250 })
    expect(second.items).toHaveLength(2)
    expect(second.next).toBeNull()
    // the board was sent by the first step
    expect(second.tops).toEqual([])
  })

  it('FR-1.2: a component without a main is told so and stops nothing', async () => {
    const s = setup()
    const gone = s.on(s.p1.id, 'board', 'Gone')
    s.component(gone)
    s.component(s.on(s.p1.id, 'board', 'Here'))
    s.f.record(gone).removed = true
    const r = await s.read({ part: 'places', workMs: 1000 })
    expect(r.items.find((i) => i.name === 'Gone')).toMatchObject({ noMain: true })
    expect(r.items.find((i) => i.name === 'Here').top).toBe(s.p1.id)
  })
})

describe('READ_DS home', () => {
  it('FR-1.5: the read gives the stored choice and writes nothing', async () => {
    const s = setup()
    const board = s.on(s.p1.id, 'board', 'COMPONENTS')
    s.on(s.p1.id, 'rect', 'loose rect')
    s.f.penpot.currentFile.setSharedPluginData('penpot-ai-wizard', 'ds.home', '{"v":1,"home":"default"}')
    s.f.calls.length = 0
    const r = await s.read({ part: 'home' })
    expect(r).toEqual({
      file: { id: s.f.penpot.currentFile.id },
      openPageId: s.p1.id,
      stored: '{"v":1,"home":"default"}',
      pages: [{ id: s.p1.id, name: 'Page 1', boards: [{ id: board, name: 'COMPONENTS' }] }, { id: s.p2.id, name: 'Page 2', boards: [] }],
      total: 2,
      next: null,
    })
    await s.read({ part: 'places' })
    expect(s.f.calls).toEqual([])
    expect(s.f.history.begun).toBe(0)
  })
})

describe('READ_DS on large files', () => {
  it('NFR-1: the home is read page by page, at least one in a step, and each step says where the next starts', async () => {
    const s = setup()
    const first = await s.read({ part: 'home', workMs: -1 })
    expect(first.pages.map((p) => p.id)).toEqual([s.p1.id])
    expect(first.next).toBe(1)
    const last = await s.read({ part: 'home', from: first.next, workMs: -1 })
    expect(last.pages.map((p) => p.id)).toEqual([s.p2.id])
    expect(last.next).toBeNull()
  })

  it('NFR-1: the open page and the ids of the pages are given without reading any board', async () => {
    const s = setup()
    s.on(s.p1.id, 'board', 'COMPONENTS')
    expect(await s.read({ part: 'open' })).toEqual({ openPageId: s.p1.id, pageIds: [s.p1.id, s.p2.id] })
  })

  it('AC-3, AC-4: a file with no stored choice reads as no choice, also past 200 boards of a page', async () => {
    const s = setup()
    for (let i = 0; i < 201; i++) s.on(s.p1.id, 'board', `Screen ${i}`)
    const r = await s.read({ part: 'home' })
    expect(r.stored).toBe('')
    expect(r.pages[0].boards).toHaveLength(200)
  })

  it('FR-1.6: where gives the top layer and the page of each component asked for, without the list of them all', async () => {
    const s = setup()
    const board = s.on(s.p1.id, 'board', 'Screen')
    const main = s.inside(board, 'board', 'A')
    const loose = s.on(s.p2.id, 'board', 'B')
    s.component(main)
    s.component(loose)
    const [a, b] = s.f.components()
    expect(await s.read({ part: 'where', ids: [a.id, b.id] }))
      .toEqual({ tops: [{ id: board, pageId: s.p1.id }, { id: loose, pageId: s.p2.id }] })
    // one that is gone is left out, the others are still placed
    expect(await s.read({ part: 'where', ids: ['gone', b.id] })).toEqual({ tops: [{ id: loose, pageId: s.p2.id }] })
  })

  it('AC-3: past 200 boards of a page, the boards of the design system and the chosen one are still sent', async () => {
    const s = setup()
    for (let i = 0; i < 200; i++) s.on(s.p1.id, 'board', `Screen ${i}`)
    const kept = ['COMPONENTS', 'documentation', 'Design system', 'Chosen'].map((name) => s.on(s.p1.id, 'board', name))
    s.on(s.p1.id, 'board', 'Screen 201')
    s.f.penpot.currentFile.setSharedPluginData('penpot-ai-wizard', 'ds.home', `{"v":1,"home":{"pageId":"${s.p1.id}","boardId":"${kept[3]}"}}`)
    const [page] = (await s.read({ part: 'home' })).pages
    expect(page.boards).toHaveLength(204)
    expect(page.boards.slice(200).map((b) => b.id)).toEqual(kept)
  })

  it('AC-3: more than 2,000 children are cut and said so', async () => {
    const s = setup()
    const board = s.on(s.p1.id, 'board', 'Kit')
    s.component(s.inside(board, 'board', 'A'))
    for (let i = 0; i < 2000; i++) s.inside(board, 'text', 't')
    const r = await s.read({ part: 'places', workMs: 1000 })
    expect(r.tops.find((t) => t.id === board)).toMatchObject({ units: 1, cut: true })
    expect(r.tops.find((t) => t.type === 'page')).toMatchObject({ cut: true })
  })

  it('NFR-1: the kind of a layer is asked once, also when its board and its page count it', async () => {
    const s = setup()
    const board = s.on(s.p1.id, 'board', 'COMPONENTS')
    const main = s.inside(board, 'board', 'A')
    const other = s.inside(board, 'board', 'B')
    s.component(main)
    s.component(other)
    let asked = 0
    Object.defineProperty(s.f.record(other), 'isMain', { get: () => (asked += 1, true) })
    await s.read({ part: 'places', workMs: 1000 })
    expect(asked).toBe(1)
  })

  it('NFR-1: the layers of a page and of a board are listed once, however many components stand there', async () => {
    const s = setup()
    const board = s.on(s.p1.id, 'board', 'COMPONENTS')
    for (const name of ['A', 'B', 'C']) s.component(s.inside(board, 'board', name))
    for (const name of ['D', 'E', 'F']) s.component(s.on(s.p1.id, 'board', name))
    const lists = { page: 0, board: 0 }
    const watch = (rec, key) => {
      const ids = rec.childIds
      Object.defineProperty(rec, 'childIds', { get: () => (lists[key] += 1, ids) })
    }
    watch(s.f.record(board), 'board')
    watch(s.f.record(s.f.penpot.currentPage.root.id), 'page')
    const r = await s.read({ part: 'places', workMs: 1000 })
    expect(r.items).toHaveLength(6)
    expect(lists).toEqual({ page: 1, board: 1 + 1 }) // the board once for itself and once as a child of its page
  })
})

describe('READ_DS extras and baseline', () => {
  function assets() {
    const s = setup()
    const board = s.on(s.p1.id, 'board', 'COMPONENTS')
    s.component(s.inside(board, 'board', 'Card'))
    const lib = s.f.penpot.library.local
    lib.createColor()
    lib.createTypography()
    lib.tokens.addSet({ name: 'primitives', active: true }).addToken({ type: 'color', name: 'color.a', value: '#000000' })
    return s
  }
  // the order in which the parts are read, by what each one asks first
  function logReads(s, log, slow = () => {}) {
    const lib = s.f.penpot.library.local
    const file = s.f.penpot.currentFile
    const spy = (object, key, name, access) => {
      const real = access ? Object.getOwnPropertyDescriptor(object, key).get : object[key]
      const wrapped = function (...args) { log.push(name); slow(name); return real.apply(this, args) }
      vi.spyOn(object, key, ...(access ? [access] : [])).mockImplementation(wrapped)
    }
    spy(lib, 'components', 'names', 'get')
    spy(lib.tokens, 'themes', 'tokens', 'get')
    spy(file, 'validate', 'validate')
    spy(file, 'getSharedPluginData', 'places')
  }

  it('AC-15 (FR-6.7): the baseline is read in the order names, tokens, validate, places', async () => {
    const s = assets()
    const log = []
    logReads(s, log)
    takeDsBaseline()
    expect([...new Set(log)]).toEqual(['names', 'tokens', 'validate', 'places'])
    const r = await s.read({ part: 'baseline' })
    expect(r).toMatchObject({ taken: true, complete: true })
    expect(r.names.parts.components.items.map((c) => c.name)).toEqual(['Card'])
    expect(r.names.parts.colors.items).toHaveLength(1)
    expect(r.tokens.sets[0].tokens).toHaveLength(1)
    expect(r.extras.typographies).toHaveLength(1)
    expect(r.errors).toEqual([])
    expect(r.places.items).toHaveLength(1)
    expect(r.home.pages.length).toBeGreaterThan(0)
  })

  it('AC-15: at the time limit it stops and says it is not complete', async () => {
    const s = assets()
    let now = 0
    vi.spyOn(Date, 'now').mockImplementation(() => now)
    const log = []
    logReads(s, log, (name) => { if (name === 'validate') now += 400 })
    takeDsBaseline(300)
    expect(log).not.toContain('places')
    const r = await s.read({ part: 'baseline' })
    expect(r).toMatchObject({ taken: true, complete: false, ms: 400 })
    expect(r.places).toBeUndefined()
  })

  it('AC-15: a failing read gives no baseline and breaks nothing', async () => {
    const s = assets()
    vi.spyOn(s.f.penpot.currentFile, 'validate').mockImplementation(() => { throw new Error('boom') })
    expect(() => takeDsBaseline()).not.toThrow()
    expect(await s.read({ part: 'baseline' })).toEqual({ taken: false })
  })

  it('AC-15: it leaves the panel\'s own steps as they were', async () => {
    const s = assets()
    const board = s.on(s.p1.id, 'board', 'More')
    s.component(s.inside(board, 'board', 'Chip'))
    resetDsBaseline()
    const first = await s.read({ part: 'places', from: 0, workMs: 0 })
    expect(first.next).toBe(1)
    takeDsBaseline()
    const second = await s.read({ part: 'places', from: 1, workMs: 1000 })
    expect(second.items.map((i) => i.name)).toEqual(['Chip'])
    expect(second.tops.map((t) => t.name)).toEqual(['More'])
  })

  it('FR-6.2: extras give the variant error and the fields of a text style', async () => {
    const s = assets()
    const lib = s.f.penpot.library.local
    lib.components[0].variantError = 'Invalid name'
    const r = await s.read({ part: 'extras' })
    expect(r.variantErrors).toEqual([{ id: lib.components[0].id, error: 'Invalid name' }])
    expect(r.typographies).toEqual([{ id: lib.typographies[0].id, fontWeight: '400', fontStyle: 'normal', lineHeight: '1.2', letterSpacing: '0', textTransform: null }])
    expect(r.connected).toEqual([])
  })
})

describe('READ_DS repair', () => {
  function two() {
    const s = setup()
    const board = s.on(s.p1.id, 'board', 'COMPONENTS')
    for (const name of ['A', 'B']) s.component(s.inside(board, 'board', name))
    return s
  }

  it('AC-9 (FR-4.5): the layer limit ends a step at the same component, however much time is left', async () => {
    const s = two()
    const r = await s.read({ part: 'places', from: 0, workMs: 1000, limit: 1 })
    expect(r.items.map((i) => i.name)).toEqual(['A'])
    expect(r.next).toBe(1)
  })

  it('NFR-1: a release, or the limit, lets go of what a run kept', async () => {
    for (const end of [{ part: 'release', by: 'audit' }, { part: 'places', by: 'audit', from: 1, limit: 1 }]) {
      const s = two()
      await s.read({ part: 'places', by: 'audit', from: 0, workMs: 0 })
      await s.read(end)
      // a run that starts over sends the board again
      const again = await s.read({ part: 'places', by: 'audit', from: 1, workMs: 1000 })
      expect(again.tops.map((t) => t.name)).toContain('COMPONENTS')
    }
  })

  it('AC-15: another file drops the baseline', async () => {
    const s = two()
    takeDsBaseline(10000)
    forgetDsReads()
    expect(await s.read({ part: 'baseline' })).toEqual({ taken: false })
  })

  it('AC-15 (FR-6.7): validate is left out when too little of the time is left, and the baseline is not complete', async () => {
    const s = two()
    let now = 0
    vi.spyOn(Date, 'now').mockImplementation(() => now)
    const validate = vi.spyOn(s.f.penpot.currentFile, 'validate')
    const real = Object.getOwnPropertyDescriptor(s.f.penpot.library.local, 'components').get
    vi.spyOn(s.f.penpot.library.local, 'components', 'get').mockImplementationOnce(function () { now += 200; return real.call(this) })
    takeDsBaseline(300)
    expect(validate).not.toHaveBeenCalled()
    const r = await s.read({ part: 'baseline' })
    expect(r).toMatchObject({ taken: true, complete: false })
    expect(r.places.items).toHaveLength(2)
  })

  it('AC-15 (NFR-1): a baseline whose time ran out before the last page is not complete', async () => {
    const s = two()
    const times = []
    vi.spyOn(Date, 'now').mockImplementation(() => times.shift() ?? 0)
    const file = s.f.penpot.currentFile
    const real = file.getSharedPluginData
    // the step of the pages sees its time used after the first page
    vi.spyOn(file, 'getSharedPluginData').mockImplementation((...args) => { times.push(0, 1000); return real.apply(file, args) })
    takeDsBaseline(300)
    const r = await s.read({ part: 'baseline' })
    expect(r.home.next).toBe(1)
    expect(r.places.next).toBeNull()
    expect(r).toMatchObject({ taken: true, complete: false })
  })

  it('AC-15: a baseline with a cut list is not complete', async () => {
    const s = two()
    for (let i = 0; i <= 20000; i++) s.f.penpot.library.local.createColor()
    takeDsBaseline(100000)
    const r = await s.read({ part: 'baseline' })
    expect(r.names.truncated).toContain('colors')
    expect(r.complete).toBe(false)
  })
})

describe('READ_DS units and copies (SRS-25 part 3)', () => {
  const unitsOfIds = (s, ids, extra = {}) => s.read({ part: 'units', ids, ...extra })
  const copiesAll = async (s, units = []) => {
    let r = await s.read({ part: 'copies', start: true, units, workMs: 1000 })
    while (!r.done && !r.failed) r = await s.read({ part: 'copies', workMs: 1000 })
    return r
  }
  const mainIn = (s, parent, name) => {
    const id = s.inside(parent, 'board', name)
    s.component(id)
    return id
  }

  it('AC-11 (FR-5.2): a unit inside another component, a locked one, one in a mask, one in a boolean and one with an interaction each say why', async () => {
    const s = setup()
    const screen = s.on(s.p1.id, 'board', 'Checkout')
    const outer = s.inside(screen, 'board', 'Outer')
    const nested = mainIn(s, outer, 'Nested')
    s.component(outer)
    const locked = mainIn(s, screen, 'Locked')
    s.f.record(locked).blocked = true
    const maskGroup = s.inside(screen, 'group', 'Masked')
    s.f.record(maskGroup).mask = true
    const masked = mainIn(s, maskGroup, 'InMask')
    const bool = s.inside(screen, 'boolean', 'Shape')
    const inBool = mainIn(s, bool, 'InBool')
    const linked = mainIn(s, screen, 'Linked')
    s.view(s.inside(linked, 'rect', 'hit')).addInteraction('click', { type: 'previous-screen' })
    const free = mainIn(s, screen, 'Free')
    const r = await unitsOfIds(s, [nested, locked, masked, inBool, linked, free])
    expect(Object.fromEntries(r.units.map((u) => [u.name, u.why]))).toEqual({
      Nested: 'nested', Locked: 'locked', InMask: 'mask', InBool: 'boolean', Linked: 'links', Free: null,
    })
  })

  it('AC-11: a unit that another layer links to, and one that starts a flow, are named by the read of the copies', async () => {
    const s = setup()
    const screen = s.on(s.p1.id, 'board', 'Checkout')
    const target = mainIn(s, screen, 'Target')
    const starter = mainIn(s, screen, 'Starter')
    const other = mainIn(s, screen, 'Other')
    const button = s.on(s.p2.id, 'board', 'Button')
    s.f.record(button).interactions.push({ trigger: 'click', action: { type: 'navigate-to', destination: s.view(target) } })
    s.f.penpot.currentFile.pages[0].createFlow('Start', s.view(starter))
    const r = await copiesAll(s, [target, starter, other])
    expect(r.linksTo).toEqual([target])
    expect(r.flows).toEqual([starter])
  })

  it('AC-11 (FR-5.1): copies are counted on every page, nested ones too, mains not', async () => {
    const s = setup()
    const board = s.on(s.p1.id, 'board', 'Kit')
    const main = mainIn(s, board, 'Chip')
    const component = s.f.penpot.library.local.components[0]
    const here = component.instance()
    s.f.setActivePage(s.p2.id)
    const deep = s.on(s.p2.id, 'board', 'Screen')
    const there = component.instance()
    s.view(deep).appendChild(there)
    s.f.setActivePage(s.p1.id)
    const before = s.f.calls.length
    const r = await copiesAll(s, [main])
    expect(r.counts).toEqual({ [component.id]: 2 })
    expect(copiesOf(component.id).sort((a, b) => a.id.localeCompare(b.id))).toEqual(
      [{ id: here.id, pageId: s.p1.id }, { id: there.id, pageId: s.p2.id }].sort((a, b) => a.id.localeCompare(b.id)))
    expect(r.page).toMatchObject({ index: 2, of: 2 })
    expect(s.f.calls.slice(before)).toEqual([])
  })

  it('AC-11: a page that cannot be read stops the read and is named', async () => {
    const s = setup()
    s.on(s.p1.id, 'board', 'A')
    const bad = s.on(s.p2.id, 'board', 'Archive board')
    Object.defineProperty(s.f.record(bad), 'interactions', { get() { throw new Error('gone') } })
    const r = await copiesAll(s)
    expect(r).toMatchObject({ done: false, failed: { pageName: 'Page 2' } })
    expect((await s.read({ part: 'copies' })).error).toBe('The read was dropped.')
  })

  it('NFR-1: a step ends when its time is used and reads at least one layer', async () => {
    const s = setup()
    for (let i = 0; i < 5; i += 1) s.on(s.p1.id, 'rect', `r${i}`)
    let now = 0
    vi.spyOn(Date, 'now').mockImplementation(() => (now += 10))
    const first = await s.read({ part: 'copies', start: true, workMs: 0 })
    expect(first).toMatchObject({ done: false, layers: 1 })
    const second = await s.read({ part: 'copies', workMs: 25 })
    expect(second.layers).toBeGreaterThan(1)
    expect(second.done).toBe(false)
  })

  it('NFR-1: units are read in steps, the boxes with the first', async () => {
    const s = setup()
    const screen = s.on(s.p1.id, 'board', 'Checkout')
    const ids = ['A', 'B', 'C'].map((n) => mainIn(s, screen, n))
    let now = 0
    vi.spyOn(Date, 'now').mockImplementation(() => (now += 10))
    const first = await unitsOfIds(s, ids, { homeIds: [screen], workMs: 0 })
    expect(first).toMatchObject({ next: 1, units: [{ name: 'A' }], home: [{ id: screen }] })
    const second = await unitsOfIds(s, ids, { homeIds: [screen], from: first.next, workMs: 1000 })
    expect(second).toMatchObject({ next: null, units: [{ name: 'B' }, { name: 'C' }], home: [] })
  })

  it('NFR-1: the counts of the copies come once, with the last step', async () => {
    const s = setup()
    for (let i = 0; i < 3; i += 1) s.on(s.p1.id, 'rect', `r${i}`)
    let now = 0
    vi.spyOn(Date, 'now').mockImplementation(() => (now += 10))
    const first = await s.read({ part: 'copies', start: true, workMs: 0 })
    expect(first.done).toBe(false)
    expect(first).not.toHaveProperty('counts')
    expect(await s.read({ part: 'copies', workMs: 1000 })).toMatchObject({ done: true, counts: {}, linksTo: [], flows: [] })
  })

  it('AC-11 (FR-5.2): a variant set that is alone in a group is left, with its reason', async () => {
    const s = setup()
    const screen = s.on(s.p1.id, 'board', 'Checkout')
    const set = s.f.penpot.createVariantFromComponents(['Chip / A', 'Chip / B'].map((n) => s.view(mainIn(s, screen, n))))
    const group = s.inside(screen, 'group', 'Wrap')
    s.view(group).appendChild(s.view(set.id))
    expect((await unitsOfIds(s, [set.id])).units[0].why).toBe('alone')
    s.view(group).appendChild(s.view(s.inside(screen, 'rect', 'bg')))
    expect((await unitsOfIds(s, [set.id])).units[0].why).toBeNull()
  })

  it('AC-11: the reads write nothing', async () => {
    const s = setup()
    const screen = s.on(s.p1.id, 'board', 'Checkout')
    const main = mainIn(s, screen, 'Free')
    const before = s.f.calls.length
    await unitsOfIds(s, [main], { homeIds: [screen] })
    await copiesAll(s, [main])
    expect(s.f.calls.slice(before)).toEqual([])
    expect(s.f.history.begun).toBe(0)
  })

  it('FR-5.5: a unit in a grid gives its cell, one loose on the page says so', async () => {
    const s = setup()
    const screen = s.on(s.p1.id, 'board', 'Grid screen')
    s.f.record(screen).grid = { rows: [{}], columns: [{}, {}] }
    const inGrid = mainIn(s, screen, 'Cell')
    s.f.record(inGrid).layoutCell = { row: 1, column: 2, rowSpan: 1, columnSpan: 1 }
    const loose = s.on(s.p1.id, 'board', 'Loose')
    s.component(loose)
    const r = await unitsOfIds(s, [inGrid, loose, 'nothing'], { homeIds: [screen] })
    expect(r.units).toHaveLength(2)
    expect(r.units[0]).toMatchObject({ parent: 'grid', cell: { row: 1, column: 2 }, kind: 'plain', top: screen, topName: 'Grid screen' })
    expect(r.units[1]).toMatchObject({ parent: 'none', cell: null, kind: 'loose', top: null })
    expect(r.home).toEqual([{ id: screen, layout: 'grid', box: { x: 0, y: 0, width: 100, height: 100 } }])
  })
})

describe('SRS-25 H-7 READ_DS uses', () => {
  const walk = async (s, extra = {}) => {
    let step = await s.read({ part: 'uses', start: true, workMs: 0, ...extra })
    let steps = 1
    while (!step.done) {
      step = await s.read({ part: 'uses', workMs: 0, ...extra })
      steps += 1
    }
    return { ...step, steps }
  }
  const file = () => {
    const s = setup()
    const main = s.on(s.p1.id, 'board', 'Card')
    const used = s.component(main)
    s.component(s.on(s.p1.id, 'board', 'Spare'))
    const copy = used.instance()
    const painted = s.f.shapeOn(s.p2.id, 'rect', { fills: [{ fillColor: '#000000', fillColorRefId: 'k1' }], strokes: [{ strokeColorRefId: 'k2' }], shadows: [{ color: { id: 'k3' } }, { color: { refId: 'k4' } }, { color: { color: '#000000' } }], tokens: { r1: 'radius.s' } })
    return { ...s, used, copy, painted }
  }

  it('reads every page in steps: copies, colour references of fills, strokes and shadows, token names; a main is no use', async () => {
    const s = file()
    const r = await walk(s)
    expect(r.steps).toBeGreaterThan(1)
    expect(r).toMatchObject({ components: [s.used.id], colours: ['k1', 'k2', 'k3', 'k4'], tokens: ['radius.s'], mixedTexts: 0, failed: [], capped: false })
    expect(r.page).toEqual({ index: 2, of: 2 })
  })

  it('stops at the limit of layers, counts texts with mixed fills and names a page that cannot be read', async () => {
    const s = file()
    expect(await walk(s, { limit: 1 })).toMatchObject({ capped: true, layers: 1 })
    s.f.shapeOn(s.p1.id, 'text', { fills: 'mixed' })
    expect((await walk(s)).mixedTexts).toBe(1)
    const pages = s.f.penpot.currentFile.pages
    const broken = { name: 'Broken', get root() { throw new Error('no') } }
    vi.spyOn(s.f.penpot.currentFile, 'pages', 'get').mockReturnValue([broken, ...pages])
    expect(await walk(s)).toMatchObject({ failed: ['Broken'], colours: ['k1', 'k2', 'k3', 'k4'] })
  })

  it('a released read is gone', async () => {
    const s = file()
    await s.read({ part: 'uses', start: true, workMs: 0 })
    await s.read({ part: 'release', by: 'uses' })
    expect((await dispatchClientQuery(T.READ_DS, { fromPanel: true, part: 'uses' })).success).toBe(false)
  })
})

describe('SRS-37 AC-12: the list of Change home', () => {
  it('offers the plain board and the page, and no component, copy or board inside a copy', async () => {
    const s = setup()
    const main = s.on(s.p1.id, 'board', 'Button')
    s.inside(main, 'board', 'Inside')
    const copy = s.component(main).instance()
    copy.name = 'Button copy'
    s.f.penpot.currentPage.root.appendChild(copy)
    s.on(s.p1.id, 'board', 'Screen')
    const { stored, pages } = await s.read({ part: 'home', workMs: 1000 })
    const places = await s.read({ part: 'places', workMs: 1000 })
    const labels = homeChoices(pages, unitsOf(places.items, places.tops)).map((c) => c.label)
    expect(stored).toBe('')
    expect(labels).toEqual([
      'Default place: board COMPONENTS on page Design system',
      'Page Page 1',
      'Board Screen on page Page 1',
      'Page Page 2',
    ])
  })
})
