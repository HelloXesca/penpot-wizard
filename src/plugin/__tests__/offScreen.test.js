// @vitest-environment node
// SRS-43 AC-1, AC-2, AC-4, AC-5: what a write of an agent leaves wholly outside a board that clips it.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createFakePenpot10 } from '../api10/testing/fakePenpot10'
import { dispatchClientQuery } from '../dispatch'
import { resetTurnState } from '../api10/turnState'
import { enterOuterUndo, resetOuterUndo } from '../api10/undoDepth'
import { afterWrite, beforeWrite, beginMoves, beginPlaceTurn, endMoves, noteMove, turnOff } from '../offScreen'
import { beginFitTurn } from '../textFit'
import { placeNote } from '@/utils/placeNotes'
import { ClientQueryType as T } from '@/types/types'

let fake
let page
let home
let turn = 0
beforeEach(() => {
  fake = createFakePenpot10()
  globalThis.penpot = fake.penpot
  resetTurnState()
  resetOuterUndo()
  beginPlaceTurn(`t${++turn}`)
  page = fake.penpot.currentPage
  home = fake.shapeOn(fake.activePageId(), 'board', { name: 'Home', x: 0, y: 0, width: 390, height: 844 })
})
afterEach(() => {
  endMoves()
  delete globalThis.penpot
  resetOuterUndo()
})

const add = (parent, type, x, y, width, height, extra = {}) => fake.childOf(parent, type, { x, y, width, height, ...extra })
const onPage = (type, x, y, width, height, extra = {}) => fake.shapeOn(fake.activePageId(), type, { x, y, width, height, ...extra })
const group = (x = 135, y = 780, extra = {}) => add(home, 'group', x, y, 120, 60, { name: 'Tab bar', ...extra })
const icon = (parent, x = 139, y = 787, extra = {}) => add(parent, 'rect', x, y, 24, 24, { name: 'Icon / Search', ...extra })
const get = (id) => page.getShapeById(id)
const modify = (shapeId, propertiesToModify, extra = {}) => dispatchClientQuery(T.MODIFY_SHAPE, { shapeId, propertiesToModify, ...extra })
const HOME = { name: 'Home', width: 390, height: 844 }

// one raw move of a script
function move(shapes, set) {
  beginMoves()
  for (const [id, values] of Object.entries(shapes)) {
    for (const [key, value] of Object.entries(values)) {
      noteMove({ owner: get(id), key })
      get(id)[key] = value
    }
  }
  return endMoves(set?.made, set?.inner)
}
const names = (r) => (r.off ?? []).map((o) => o.id)

describe('SRS-43 AC-1: the case of §1', () => {
  it('names id, name, place and screen, and gives the numbers that hit the place', async () => {
    const i = icon(group())
    const r = await modify(i, { parentX: 139, parentY: 787 })
    expect(r.payload.place).toEqual({
      off: [{ id: i, name: 'Icon / Search', x: 274, y: 1567, board: HOME }],
      offMore: 0,
      from: {
        type: 'group', name: 'Tab bar',
        parent: { x: 135, y: 780, width: 120, height: 60 }, part: { x: 274, y: 1567, width: 24, height: 24 }, screen: { x: 0, y: 0, width: 390, height: 844 },
      },
    })
    expect(placeNote(r.payload.place, { parentX: 139, parentY: 787 }))
      .toContain('here the group "Tab bar" at 135, 780: for 139, 787 on the screen use parentX 4, parentY 7.')
    const again = await modify(i, { parentX: 4, parentY: 7 })
    expect(again.payload.place).toBeUndefined()
    expect([get(i).x, get(i).y]).toEqual([139, 787])
  })

  it('one number given: the other is the present one', async () => {
    const i = icon(group())
    const r = await modify(i, { parentY: 787 })
    expect(placeNote(r.payload.place, { parentY: 787 })).toContain('for 139, 787 on the screen use parentX 4, parentY 7.')
  })

  it('no hint when the parent is the screen, or the numbers are outside the screen too', async () => {
    const direct = await modify(icon(home), { parentY: 1567 })
    expect(direct.payload.place.off).toHaveLength(1)
    expect(direct.payload.place.from).toBeUndefined()
    const far = await modify(icon(group()), { parentX: 139, parentY: 2000 })
    expect(far.payload.place.off).toHaveLength(1)
    expect(placeNote(far.payload.place, { parentX: 139, parentY: 2000 })).not.toContain('use parentX')
  })

  it('43-1: a card board clips inside the screen; it is named, and the hint counts from the screen', async () => {
    const card = add(home, 'board', 16, 100, 300, 80, { name: 'Card' })
    const t = add(card, 'rect', 20, 110, 40, 20, { name: 'Title' })
    const r = await modify(t, { parentX: 20, parentY: 110 })
    expect(r.payload.place.off).toEqual([{ id: t, name: 'Title', x: 20, y: 110, board: { name: 'Card', width: 300, height: 80 } }])
    expect(placeNote(r.payload.place, { parentX: 20, parentY: 110 })).toContain('here the board "Card" at 16, 100: for 20, 110 on the screen use parentX 4, parentY 10.')
  })
})

describe('SRS-43 AC-4: quiet, and its partner that differs in one thing is named', () => {
  const off = (id, values = { y: 1567 }) => names(move({ [id]: values }))

  it('parked before', () => {
    expect(off(icon(home, 139, 900), { y: 1567 })).toEqual([])
    const i = icon(home)
    expect(off(i)).toEqual([i])
  })

  it('partly inside, by 1 px', () => {
    expect(off(icon(home), { y: 843 })).toEqual([])
    const i = add(home, 'rect', 300, 787, 30, 24) // not in a row with the first
    expect(off(i, { y: 844 })).toEqual([i])
  })

  it('a carousel and a long list: an equal sibling on the same line stays on the screen', () => {
    const row = add(home, 'group', 0, 0, 900, 100)
    icon(row, 10, 10)
    expect(off(icon(row, 40, 10), { x: 700 })).toEqual([])
    const list = add(home, 'group', 0, 0, 100, 900)
    icon(list, 300, 10)
    expect(off(icon(list, 300, 40), { y: 1000 })).toEqual([])
    const other = add(home, 'group', 0, 0, 900, 100)
    add(other, 'rect', 10, 10, 30, 24)
    const i = icon(other, 40, 10)
    expect(off(i, { x: 700 })).toEqual([i])
  })

  it('a flex and a grid board place their children, but not an absolute one', () => {
    for (const layout of ['flex', 'grid']) {
      const box = add(home, 'board', 0, 0, 390, 100)
      fake.record(box)[layout] = {}
      expect(off(icon(box, 10, 10))).toEqual([])
      const i = icon(box, 10, 10, { layoutChild: { absolute: true } })
      expect(off(i)).toEqual([i])
    }
  })

  it('a screen that does not clip', () => {
    fake.record(home).clipContent = false
    expect(off(icon(home))).toEqual([])
    fake.record(home).clipContent = true
    const i = icon(home)
    expect(off(i)).toEqual([i])
  })

  it('a hidden part and a part in a hidden parent', () => {
    expect(off(icon(home, 139, 787, { hidden: true }))).toEqual([])
    expect(off(icon(group(135, 780, { hidden: true })))).toEqual([])
    const i = icon(group())
    expect(off(i)).toEqual([i])
  })

  it('a part on the page, and in a group on the page', () => {
    expect(off(onPage('rect', 10, 10, 20, 20))).toEqual([])
    const g = onPage('group', 0, 0, 100, 100)
    expect(off(icon(g, 10, 10))).toEqual([])
  })

  it('a group of parked shapes, and a new part in a parked group', () => {
    const made = add(home, 'group', 500, 900, 60, 60)
    icon(made, 500, 900)
    expect(names(move({}, { made: [made] }))).toEqual([])
    const own = add(home, 'group', 500, 900, 60, 60)
    const inside = icon(own, 500, 900)
    expect(names(move({}, { made: [own, inside] }))).toEqual([own])
    const parked = add(home, 'group', 500, 900, 60, 60)
    expect(names(move({}, { made: [icon(parked, 500, 900)] }))).toEqual([])
  })
})

describe('SRS-43 AC-2: the outermost part, and the limit', () => {
  it('a group moved off is named once, a child moved out of a group that stays is named itself', () => {
    const g = group()
    const a = icon(g)
    beginMoves()
    noteMove({ owner: get(g), key: 'y' })
    noteMove({ owner: get(a), key: 'y' })
    fake.record(g).y = 1500
    fake.record(a).y = 1507
    expect(names(endMoves())).toEqual([g])
    const h = group()
    const b = icon(h)
    expect(names(move({ [b]: { y: 1567 } }))).toEqual([b])
  })

  it('7 parts: 5 are named, 2 counted', () => {
    const ids = Array.from({ length: 7 }, (_, i) => icon(home, 10 + i * 30, 10 + i * 30, { name: `p${i}` }))
    const r = move(Object.fromEntries(ids.map((id, i) => [id, { y: 1000 + i * 40 }])))
    expect(r.off).toHaveLength(5)
    expect(r.offMore).toBe(2)
    expect(turnOff(null)).toHaveLength(7)
  })

  it('raw appendChild counts as new; align of a script is judged', () => {
    const i = onPage('rect', 900, 900, 24, 24)
    beginMoves()
    noteMove({ owner: get(home), key: 'appendChild', args: [get(i)] })
    get(home).appendChild(get(i))
    expect(names(endMoves())).toEqual([i])
    const a = icon(home)
    beginMoves()
    noteMove({ owner: null, key: 'alignVertical', args: [[get(a)], 'bottom'] })
    fake.record(a).y = 2000
    expect(names(endMoves())).toEqual([a])
  })
})

describe('SRS-43 AC-5: reads only; a broken layer breaks no write', () => {
  it('leaves the page and the undo steps as they are', () => {
    const i = icon(group())
    const snap = () => JSON.stringify([fake.record(i), fake.record(home), fake.history])
    beginMoves()
    noteMove({ owner: get(i), key: 'y' })
    get(i).y = 1567
    const before = snap()
    endMoves()
    turnOff(null)
    expect(snap()).toBe(before)
  })

  it('a shape that cannot be read gives no note', () => {
    const i = icon(home)
    beginMoves()
    noteMove({ owner: get(i), key: 'y' })
    Object.defineProperty(fake.record(i), 'x', { get: () => { throw new Error('boom') } })
    expect(endMoves()).toEqual({})
    expect(beforeWrite(T.MODIFY_SHAPE, null)).toBeNull()
    expect(afterWrite(new Map(), T.DRAW_SHAPE, {}, { success: true })).toEqual({ success: true })
  })
})

// ---------------------------------------------------------------- SRS-43 AC-1: the tools, through the gate

describe('SRS-43 AC-1: the tools of an agent, each with a partner that stays inside', () => {
  const place = (r) => {
    expect(r.success, r.message).toBe(true)
    return r.payload.place?.off.map((o) => o.y)
  }

  it('create: a rectangle, and one with an image fill', async () => {
    // each at its own place across: equal layers in one line are a row
    let x = 0
    const draw = (parentY, extra = {}) => dispatchClientQuery(T.DRAW_SHAPE, { shapeType: 'rectangle', params: { parentId: home, parentX: (x += 40), parentY, width: 20, height: 20, ...extra } })
    expect(place(await draw(100))).toBeUndefined()
    expect(place(await draw(1567))).toEqual([1567])
    expect(place(await draw(1567, { fills: [{ fillOpacity: 1, fillImage: { id: 'm', width: 10, height: 10, mtype: 'image/png' } }] }))).toEqual([1567])
  })

  it('modify: a fill on a parked shape (as the image tools do) is quiet', async () => {
    const parked = icon(home, 500, 900)
    expect(place(await modify(parked, { fills: [{ fillColor: '#000000' }] }))).toBeUndefined()
  })

  it('clone', async () => {
    const i = icon(home)
    let x = 0
    const clone = (parentY) => dispatchClientQuery(T.CLONE_SHAPE, { shapeId: i, parentX: (x += 40), parentY })
    expect(place(await clone(100))).toBeUndefined()
    expect(place(await clone(1567))).toEqual([1567])
  })

  it('place', async () => {
    const main = onPage('board', 2000, 0, 20, 20, { name: 'Chip' })
    const componentId = fake.penpot.library.local.createComponent([get(main)]).id
    let x = 0
    const put = (parentY) => dispatchClientQuery(T.PLACE_COMPONENT, { componentId, parentId: home, parentX: (x += 40), parentY })
    expect(place(await put(100))).toBeUndefined()
    expect(place(await put(1567))).toEqual([1567])
  })

  it('align', async () => {
    const a = icon(home)
    const b = icon(home, 100, 10)
    const align = async (y) => {
      fake.penpot.alignVertical = (shapes) => shapes.forEach((s) => { s.y = y })
      return dispatchClientQuery(T.ALIGN_SHAPES, { shapeIds: [a, b], axis: 'vertical', direction: 'top' })
    }
    expect(place(await align(700))).toBeUndefined()
    expect(place(await align(1567))).toEqual([1567, 1567])
  })

  it('icon (SVG)', async () => {
    let x = 0
    const draw = (parentY) => dispatchClientQuery(T.CREATE_SHAPE_FROM_SVG, { svgString: '<svg></svg>', params: { name: 'star', parentId: home, parentX: (x += 120), parentY } })
    expect(place(await draw(100))).toBeUndefined()
    expect(place(await draw(1567))).toEqual([1567])
  })

  it('a move into another parent counts as new there', async () => {
    const i = onPage('rect', 900, 900, 24, 24)
    expect(place(await modify(i, { parentId: home }))).toEqual([900])
  })

  it('from the panel and after a failed write: nothing', async () => {
    const i = icon(home)
    expect((await modify(i, { parentY: 1567 }, { fromPanel: true })).payload.place).toBeUndefined()
    const j = icon(home)
    expect((await modify('none', { parentY: 1567 })).success).toBe(false)
    expect(turnOff(null).map((o) => o.id)).not.toContain(j)
  })

  it('inside a script the call says nothing and the run names it', async () => {
    const i = icon(home)
    beginMoves()
    enterOuterUndo()
    const r = await modify(i, { parentY: 1567 })
    expect(r.payload.place).toBeUndefined()
    resetOuterUndo()
    expect(names(endMoves())).toEqual([i])
  })
})

describe('SRS-43 FR-1.4: what the turn left is kept until the next turn', () => {
  it('is named while it is exactly there; a review turn keeps it', () => {
    const i = icon(home)
    beginFitTurn('one')
    move({ [i]: { y: 1567 } })
    expect(turnOff(null)).toEqual([{ id: i, name: 'Icon / Search', x: 139, y: 1567, board: HOME }])
    expect(turnOff(get(home))).toHaveLength(1)
    expect(turnOff(get(icon(home)))).toEqual([])
    beginFitTurn('one')
    expect(turnOff(null)).toHaveLength(1)
    get(i).y = 2000 // moved by hand
    expect(turnOff(null)).toEqual([])
    get(i).y = 1567
    beginFitTurn('two')
    expect(turnOff(null)).toEqual([])
  })
})

// ---------------------------------------------------------------- SRS-43 AC-3: check-layout

describe('SRS-43 AC-3: check-layout names again what the turn left', () => {
  const check = async (payload = {}) => {
    const r = await dispatchClientQuery(T.CHECK_LAYOUT, payload)
    expect(r.success, r.message).toBe(true)
    return r
  }
  const offScreen = (r) => r.payload.issues.filter((i) => i.type === 'off-screen')

  it('after a tool and after a script, for the screen and the page', async () => {
    const a = icon(home)
    const b = icon(home, 10, 10)
    await modify(a, { parentY: 1567 })
    move({ [b]: { y: 2000 } })
    for (const shapeId of [home, undefined]) {
      const r = await check({ shapeId, off: true })
      expect(offScreen(r)).toEqual([a, b].map((id, n) => ({
        type: 'off-screen',
        severity: 'warning',
        shape: { id, name: 'Icon / Search' },
        board: HOME,
        at: { x: n ? 10 : 139, y: n ? 2000 : 1567 },
      })))
      expect(r.payload.counts.warnings).toBeGreaterThanOrEqual(2)
      expect(r.message).toContain(' Repair each off-screen unless meant.')
    }
  })

  it('without the flag, with no record and after the next turn it is the answer of before', async () => {
    const a = icon(home)
    const before = await check({ shapeId: home })
    expect(await check({ shapeId: home, off: true })).toEqual(before)
    beginFitTurn('one')
    await modify(a, { parentY: 1567 })
    const without = await check({ shapeId: home })
    expect(offScreen(without)).toEqual([])
    beginFitTurn('one') // the review turn
    expect(offScreen(await check({ shapeId: home, off: true }))).toHaveLength(1)
    beginFitTurn('two')
    expect(await check({ shapeId: home, off: true })).toEqual(without)
  })

  it('not what was moved by hand since, and not a text that is clipped already', async () => {
    const a = icon(home)
    const t = add(home, 'text', 10, 10, 60, 20, { name: 'Label', characters: 'Hi', fills: [{ fillColor: '#000000' }] })
    move({ [a]: { y: 1567 }, [t]: { y: 1600 } })
    const r = await check({ shapeId: home, off: true })
    expect(r.payload.issues.filter((i) => i.type === 'clipped').map((i) => i.shape.id)).toContain(t)
    expect(offScreen(r).map((i) => i.shape.id)).toEqual([a])
    get(a).y = 1700
    expect(offScreen(await check({ shapeId: home, off: true }))).toEqual([])
  })

  it('at most 5 are listed', async () => {
    const ids = Array.from({ length: 7 }, (_, i) => icon(home, 10 + i * 30, 10 + i * 30, { name: `p${i}` }))
    move(Object.fromEntries(ids.map((id, i) => [id, { y: 1000 + i * 40 }])))
    const r = await check({ shapeId: home, off: true })
    expect(offScreen(r)).toHaveLength(5)
    expect(r.payload.truncated).toBe(true)
  })
})

// ---------------------------------------------------------------- SRS-43 FR-1.1: what counts as new, and the repairs

describe('SRS-43 FR-1.1: a part is new only when its parent really changes', () => {
  it('the same parentId sent again on a parked part is quiet, another parent is not', async () => {
    const parked = icon(home, 139, 1000)
    expect((await modify(parked, { parentId: home, parentY: 1100 })).payload.place).toBeUndefined()
    const other = onPage('rect', 900, 900, 24, 24)
    expect((await modify(other, { parentId: home })).payload.place.off.map((o) => o.id)).toEqual([other])
  })

  it('a script that puts a parked part in order again is quiet', () => {
    const parked = icon(home, 139, 1000)
    beginMoves()
    noteMove({ owner: get(home), key: 'insertChild', args: [0, get(parked)] })
    expect(endMoves()).toEqual({})
    const other = onPage('rect', 900, 900, 24, 24)
    beginMoves()
    noteMove({ owner: get(home), key: 'insertChild', args: [0, get(other)] })
    get(home).appendChild(get(other))
    expect(names(endMoves())).toEqual([other])
  })

  it('a group of one whose box goes with the child, with parentId sent, is named', async () => {
    const g = add(home, 'group', 139, 100, 24, 24)
    const i = icon(g, 139, 100)
    // Penpot draws a group around its children
    for (const key of ['x', 'y']) Object.defineProperty(fake.record(g), key, { get: () => fake.record(i)[key], set() {} })
    const r = await modify(i, { parentId: g, parentX: 0, parentY: 1500 })
    expect(r.payload.place?.off.map((o) => o.id)).toEqual([i])
  })
})

describe('SRS-43 AC-1: a group that carries its shapes off the screen', () => {
  const make = (shapeIds, parentY) => dispatchClientQuery(T.CREATE_GROUP, { shapeIds, parentX: 139, parentY })

  it('CREATE_GROUP names the shapes, and says nothing when they stay', async () => {
    const a = icon(home)
    const b = icon(home, 100, 10)
    const stay = await make([a, b], 20)
    expect(stay.success, stay.message).toBe(true)
    expect(stay.payload.place).toBeUndefined()
    const c = icon(home)
    const d = icon(home, 100, 10)
    const r = await make([c, d], 1567)
    expect(r.payload.place?.off.map((o) => o.id)).toEqual([c, d])
    expect(r.payload.place.from).toBeUndefined()
  })

  it('a script that groups and then moves the group', () => {
    const a = icon(home)
    beginMoves()
    noteMove({ owner: fake.penpot, key: 'group', args: [[get(a)]] })
    const g = fake.penpot.group([get(a)])
    noteMove({ owner: g, key: 'y' })
    g.parentY = 1567
    const out = endMoves([g.id])
    expect(names(out)).toEqual([a])
  })
})

describe('SRS-43 FR-1.1: every write that moves is judged', () => {
  const sink = (ids) => ids.forEach((id) => { fake.record(id).y = 2000 })

  it.each(['rotate', 'resize'])('a script: %s', (key) => {
    const i = icon(home)
    beginMoves()
    noteMove({ owner: get(i), key })
    sink([i])
    expect(names(endMoves())).toEqual([i])
  })

  it.each([
    ['ROTATE_SHAPE', (i) => ({ shapeId: i, angle: 90 })],
    ['DISTRIBUTE_SHAPES', (i, j) => ({ shapeIds: [i, j], axis: 'vertical' })],
    ['MODIFY_BOARD', (i) => ({ shapeId: i, propertiesToModify: { parentY: 2000 } })],
  ])('a tool: %s', (type, payload) => {
    const i = add(home, 'board', 139, 700, 24, 24, { name: 'Card' })
    const j = add(home, 'board', 10, 10, 30, 30, { name: 'Other' })
    const written = beforeWrite(T[type], payload(i, j))
    sink([i])
    const r = afterWrite(written, T[type], payload(i, j), { success: true, payload: {} })
    expect(r.payload.place?.off.map((o) => o.id)).toEqual([i])
  })

  it('a write that moved and then failed says nothing', async () => {
    const a = icon(home)
    const b = icon(home, 100, 10)
    fake.penpot.alignVertical = (shapes) => { shapes.forEach((s) => { s.y = 1567 }); throw new Error('no') }
    const r = await dispatchClientQuery(T.ALIGN_SHAPES, { shapeIds: [a, b], axis: 'vertical', direction: 'top' })
    expect(r.success).toBe(false)
    expect(r.payload.place).toBeUndefined()
  })

  it('a child written inside a written group that stays on the screen is named itself', () => {
    const g = group()
    const a = icon(g)
    expect(names(move({ [g]: { x: 100 }, [a]: { y: 1567 } }))).toEqual([a])
  })

  it('NFR-3: at most 300 parts are judged', () => {
    const ids = Array.from({ length: 320 }, (_, i) => icon(home, 10, 10, { name: `p${i}` }))
    const r = move(Object.fromEntries(ids.map((id) => [id, { y: 2000 }])))
    expect(r.off.length + r.offMore).toBe(300)
  })
})

describe('SRS-43 FR-2.2: a thin part that is on its screen is quiet', () => {
  // each is new, as the write that made it leaves it
  const made = (x, y, width, height) => names(move({}, { made: [add(home, 'path', x, y, width, height, { name: 'Line' })] }))

  it.each([
    ['a straight line of an icon', [100, 100, 18, 0.01]],
    ['a vertical one', [100, 100, 0.01, 18]],
    ['a divider', [24, 200, 342, 0.5]],
    ['a thin bar', [100, 100, 0.4, 100]],
    ['a line of no height', [100, 100, 18, 0]],
    ['a part of no size', [100, 100, 0, 0]],
    ['a line of no height on the lower edge', [100, 844, 18, 0]],
  ])('%s', (_what, at) => {
    expect(made(...at)).toEqual([])
  })

  it.each([
    ['a line below the screen', [100, 900, 18, 0.01]],
    ['a vertical one beside it', [500, 100, 0.01, 18]],
    ['a line of no height below it', [100, 845, 18, 0]],
    ['a divider that touches the edge from outside', [24, 844, 342, 0.5]],
    ['a part that lies 0.5 px over the edge by rounding', [100, 843.5, 24, 24]],
  ])('%s is still named', (_what, at) => {
    expect(made(...at)).toHaveLength(1)
  })

  it('in a card: the icon of one straight path', () => {
    const card = add(home, 'board', 16, 100, 300, 80, { name: 'Card' })
    const g = add(card, 'group', 40, 130, 18, 0.01, { name: 'Icon / Minus' })
    add(g, 'path', 40, 130, 18, 0.01)
    expect(names(move({}, { made: [g] }))).toEqual([])
  })
})
