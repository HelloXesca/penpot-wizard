import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createFakePenpot10 } from '../testing/fakePenpot10'
import { resetTurnState, beginTurn, getTurnState } from '../turnState'
import { dispatchClientQuery as q } from '../../dispatch'
import { ClientQueryType as T } from '@/types/types'

let fake
beforeEach(() => {
  fake = createFakePenpot10()
  globalThis.penpot = fake.penpot
  resetTurnState()
})
afterEach(() => {
  delete globalThis.penpot
})

describe('pages (FR-2)', () => {
  it('get-pages lists pages with the current one marked and top-level boards', async () => {
    const b = fake.penpot.createBoard()
    b.name = 'Home'
    const r = await q(T.GET_PAGES, {})
    expect(r.success).toBe(true)
    expect(r.payload.pages.map((p) => [p.name, p.isCurrent])).toEqual([['Page 1', true], ['Page 2', false]])
    expect(r.payload.pages[0].boards).toEqual([{ id: b.id, name: 'Home', width: 100, height: 100 }])
    expect(r.payload.pages[0].shapeCount).toBe(1)
  })

  it('get-page reads another page and caps the shapes', async () => {
    const p2 = fake.pages()[1].id
    for (let i = 0; i < 3; i += 1) fake.shapeOn(p2, 'rect')
    const r = await q(T.GET_PAGE, { pageId: p2, limit: 2 })
    expect(r.payload).toMatchObject({ name: 'Page 2', isCurrent: false, truncated: true, total: 3 })
    expect(r.payload.shapes).toHaveLength(2)
    expect((await q(T.GET_PAGE, { pageId: 'nope' })).message).toMatch(/not found/)
  })

  it('create-page with open moves the user and counts as a page read', async () => {
    beginTurn({})
    const r = await q(T.CREATE_PAGE, { name: 'Checkout', open: true })
    expect(r.success).toBe(true)
    expect(fake.activePageId()).toBe(r.payload.pageId)
    expect(getTurnState().observedPageId).toBe(r.payload.pageId)
    expect(fake.history).toMatchObject({ begun: 1, finished: 1 })
  })

  it('modify-page renames', async () => {
    const id = fake.pages()[1].id
    expect((await q(T.MODIFY_PAGE, { pageId: id, name: 'Settings' })).success).toBe(true)
    expect(fake.pages()[1].name).toBe('Settings')
  })

  it('delete-page refuses the last page', async () => {
    await q(T.DELETE_PAGE, { pageId: fake.pages()[1].id })
    const r = await q(T.DELETE_PAGE, { pageId: fake.pages()[0].id })
    expect(r.success).toBe(false)
    expect(r.message).toMatch(/only page of the file/)
    expect(fake.pages()).toHaveLength(1)
  })

  it('delete-page of the open page opens a neighbour first and takes a checkpoint', async () => {
    beginTurn({ label: 'delete page one' })
    const [p1, p2] = fake.pages()
    const r = await q(T.DELETE_PAGE, { pageId: p1.id })
    expect(r.success).toBe(true)
    expect(r.payload.openedPage).toEqual({ id: p2.id, name: 'Page 2' })
    expect(fake.activePageId()).toBe(p2.id)
    expect(fake.versionsRaw).toHaveLength(1)
  })

  it('SRS-37 FR-7.1: a delete that fails after the neighbour was opened says which page', async () => {
    const file = fake.penpot.currentFile
    const locked = (p) => Object.assign(p, { remove: () => { throw new Error('the page is locked') } })
    Object.defineProperty(fake.penpot, 'currentFile', {
      configurable: true,
      get: () => new Proxy(file, { get: (t, k) => (k === 'pages' ? t.pages.map(locked) : t[k]) }),
    })
    const [p1, p2] = fake.pages()
    const r = await q(T.DELETE_PAGE, { pageId: p1.id })
    expect(r.success).toBe(false)
    expect(r.message).toMatch(/the page is locked/)
    expect(r.payload.openedPage).toEqual({ id: p2.id, name: 'Page 2' })
  })

  it('SRS-37 FR-7.1: a new page that was opened and could not be named says so', async () => {
    const create = fake.penpot.createPage
    fake.penpot.createPage = () => Object.defineProperty(create(), 'name', { get: () => 'Page 3', set() {}, configurable: true })
    const r = await q(T.CREATE_PAGE, { name: 'Checkout', open: true })
    expect(r.success).toBe(false)
    expect(r.payload.openedPage).toMatchObject({ id: fake.activePageId() })
  })

  it('open-page moves the user', async () => {
    const p2 = fake.pages()[1].id
    const r = await q(T.OPEN_PAGE, { pageId: p2 })
    expect(r.success).toBe(true)
    expect(fake.activePageId()).toBe(p2)
  })

  it('set-ruler-guides on the page and on a board, refused for another page', async () => {
    beginTurn({})
    const r = await q(T.SET_RULER_GUIDES, { add: [{ orientation: 'vertical', value: 120 }] })
    expect(r.payload.rulerGuides).toEqual([{ orientation: 'vertical', position: 120 }])
    const b = fake.penpot.createBoard()
    const r2 = await q(T.SET_RULER_GUIDES, { boardId: b.id, add: [{ orientation: 'horizontal', value: 8 }] })
    expect(r2.payload.rulerGuides).toHaveLength(1)
    const r3 = await q(T.SET_RULER_GUIDES, { removeAll: true, add: [] })
    expect(r3.payload.rulerGuides).toEqual([])
    const r4 = await q(T.SET_RULER_GUIDES, { pageId: fake.pages()[1].id, add: [{ orientation: 'vertical', value: 1 }] })
    expect(r4.message).toMatch(/is not open/)
  })
})
