// @vitest-environment node
// SRS-44 AC-2, AC-3, AC-4: a large solid layer over a screen's older layers, and a board over a screen.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createFakePenpot10 } from '../api10/testing/fakePenpot10'
import { dispatchClientQuery } from '../dispatch'
import { resetTurnState } from '../api10/turnState'
import { beginTouched, noteScriptCreated, resetTouched } from '../api10/touched'
import { beginRun, beginFitTurn, endRun } from '../textFit'
import { covered } from '../coverCheck'
import { placeNote } from '@/utils/placeNotes'
import { ClientQueryType as T } from '@/types/types'

let fake
let page
let recipe
let old
let turn = 0
beforeEach(() => {
  fake = createFakePenpot10()
  globalThis.penpot = fake.penpot
  resetTurnState()
  resetTouched()
  beginTouched({ turnId: ++turn })
  beginFitTurn(`c${turn}`)
  page = fake.penpot.currentPage
  recipe = fake.shapeOn(fake.activePageId(), 'board', { name: 'Recipe', x: 0, y: 0, width: 390, height: 844 })
  old = Array.from({ length: 46 }, (_, i) => fake.childOf(recipe, 'rect', { name: `old${i}`, x: 10 + (i % 5) * 40, y: 20 + i * 12, width: 30, height: 10 }))
})
afterEach(() => { delete globalThis.penpot })

const SOLID = [{ fillColor: '#ffffff', fillOpacity: 1 }]
const add = (parent, type = 'rect', extra = {}) => fake.childOf(parent, type, { name: 'Background', x: 0, y: 0, width: 390, height: 844, fills: SOLID, ...extra })
const onPage = (x, y, width, height, extra = {}) => fake.shapeOn(fake.activePageId(), 'board', { name: 'Day', x, y, width, height, ...extra })
const made = (id) => {
  noteScriptCreated([id])
  return covered([id])
}
const meets = (free, boards) => boards.some((b) => free.x < b.x + b.width && free.x + 390 > b.x && free.y < b.y + b.height && free.y + 844 > b.y)
const boards = () => Array.from(page.root.children)

describe('SRS-44 AC-2: the answer', () => {
  it('a solid rectangle over 46 older layers: the screen, the number and a free place, once in a turn', () => {
    const bg = add(recipe)
    const r = made(bg)
    expect(r.covered).toEqual({ id: bg, name: 'Background', count: 46, screen: { id: recipe, name: 'Recipe' } })
    expect(meets(r.free, boards())).toBe(false)
    const words = placeNote(r)
    expect(words).toBe(`Your new layer "Background" (${bg}) covers 46 older layers of screen "Recipe" (${recipe}). Asked for a new screen? Make a board at ${r.free.x}, ${r.free.y}, move your layers there and, if renamed, restore this one's name. Else go on.`)
    expect(words.length).toBeLessThanOrEqual(600)
    expect(made(add(recipe))).toEqual({})
    beginFitTurn(`next${turn}`)
    beginTouched({ turnId: 100 + turn })
    expect(made(add(recipe)).covered).toBeDefined()
  })

  it('a board of 390 x 844 at 0, 0 over another one', () => {
    const day = onPage(0, 0, 390, 844)
    const r = made(day)
    expect(r.over).toEqual({ id: day, name: 'Day', screen: { id: recipe, name: 'Recipe' } })
    expect(meets(r.free, boards())).toBe(false)
    expect(placeNote(r)).toBe(`Your new board "Day" (${day}) lies over screen "Recipe" (${recipe}). Move it to ${r.free.x}, ${r.free.y} unless meant.`)
    expect(made(onPage(0, 0, 390, 844))).toEqual({})
  })

  it('without an open turn the layers of this write are still the own ones (44-7)', () => {
    resetTouched()
    const bg = add(recipe)
    expect(covered([bg]).covered.count).toBe(46)
  })

  it('reads only: the page and the undo steps stay', () => {
    const bg = add(recipe)
    const snap = () => JSON.stringify([fake.record(bg), fake.record(recipe), fake.history, boards().length])
    const before = snap()
    made(bg)
    expect(snap()).toBe(before)
  })
})

describe('SRS-44 AC-3: quiet, each with a partner that differs in one thing', () => {
  const named = (id) => Object.keys(made(id)).filter((k) => k !== 'free')

  it.each([
    ['see-through by opacity', { opacity: 0.5 }],
    ['see-through by its fill', { fills: [{ fillColor: '#000000', fillOpacity: 0.5 }] }],
    ['without a fill', { fills: [] }],
    ['a gradient that fades out', { fills: [{ fillColorGradient: { stops: [{ offset: 0, opacity: 0 }, { offset: 1, opacity: 1 }] } }] }],
    ['a small card', { height: 400 }],
    ['hidden', { hidden: true }],
  ])('%s', (_what, extra) => {
    expect(named(add(recipe, 'rect', extra))).toEqual([])
    expect(named(add(recipe))).toEqual(['covered'])
  })

  it('a gradient with solid stops covers', () => {
    const fills = [{ fillColorGradient: { stops: [{ offset: 0, opacity: 1 }, { offset: 1 }] } }]
    expect(named(add(recipe, 'rect', { fills }))).toEqual(['covered'])
  })

  it('a background at the bottom of the order', () => {
    const bg = add(recipe)
    fake.record(recipe).childIds.unshift(fake.record(recipe).childIds.pop())
    expect(named(bg)).toEqual([])
  })

  it('over layers of this turn only', () => {
    noteScriptCreated(old)
    expect(named(add(recipe))).toEqual([])
    beginTouched({ turnId: 500 })
    expect(named(add(recipe))).toEqual(['covered'])
  })

  it('2 older layers, against 3', () => {
    old.slice(2).forEach((id) => { fake.record(id).hidden = true })
    expect(named(add(recipe))).toEqual([])
    fake.record(old[2]).hidden = false
    expect(named(add(recipe))).toEqual(['covered'])
  })

  it('a layer in a group of the screen', () => {
    const g = fake.childOf(recipe, 'group', { x: 0, y: 0, width: 390, height: 844 })
    expect(named(add(g))).toEqual([])
    expect(named(add(recipe))).toEqual(['covered'])
  })

  it('a backdrop, against a board of the same size', () => {
    expect(named(onPage(-20, -20, 430, 884))).toEqual([])
    expect(named(onPage(0, 0, 390, 844))).toEqual(['over'])
  })

  it('a dialog of 300 x 400, against one of 320 x 480', () => {
    expect(named(onPage(20, 100, 300, 400))).toEqual([])
    expect(named(onPage(20, 100, 320, 480))).toEqual(['over'])
  })

  it('two boards that only touch, against one that lies over', () => {
    expect(named(onPage(390, 0, 390, 844))).toEqual([])
    expect(named(onPage(150, 0, 390, 844))).toEqual(['over'])
  })

  it('over an empty board', () => {
    const empty = onPage(1000, 0, 390, 844)
    expect(named(onPage(1000, 0, 390, 844))).toEqual([])
    fake.childOf(empty, 'rect')
    expect(named(onPage(1000, 0, 390, 844))).toEqual(['over'])
  })
})

describe('SRS-44 FR-2: through the tools and the script', () => {
  it('a tool: the solid layer, and the board over a board, each screen once', async () => {
    const draw = (shapeType, params) => dispatchClientQuery(T.DRAW_SHAPE, { shapeType, params: { ...params } })
    const bg = await draw('rectangle', { parentId: recipe, parentX: 0, parentY: 0, width: 390, height: 844, fills: SOLID })
    expect(bg.payload.place.covered.count).toBe(46)
    expect(placeNote(bg.payload.place)).not.toContain('Now wholly outside')
    expect((await draw('board', { name: 'Day', width: 390, height: 844 })).payload.place).toBeUndefined()
    beginFitTurn(`again${turn}`)
    const r = await draw('board', { name: 'Day', width: 390, height: 844 })
    expect(r.payload.place.over.screen).toEqual({ id: recipe, name: 'Recipe' })
  })

  it('a script: at its end, beside what left a screen', () => {
    beginRun()
    const bg = add(recipe)
    const lost = add(recipe, 'rect', { name: 'Lost', x: 30, y: 2000, width: 20, height: 20, fills: [] })
    noteScriptCreated([bg, lost])
    const out = endRun([bg, lost])
    expect(out.place.covered.count).toBe(46)
    expect(out.place.off.map((o) => o.id)).toEqual([lost])
    const words = placeNote(out.place)
    expect(words.startsWith('Your new layer')).toBe(true)
    expect(words).toContain('Now wholly outside the board "Recipe"')
  })

  it('a background that the script sent to the bottom is quiet', () => {
    beginRun()
    const bg = add(recipe)
    noteScriptCreated([bg])
    fake.record(recipe).childIds.unshift(fake.record(recipe).childIds.pop())
    expect(endRun([bg]).place).toBeUndefined()
  })
})

describe('SRS-44 FR-2.1: which layers count', () => {
  const put = (ids, values) => ids.forEach((id) => Object.assign(fake.record(id), values))

  it('at least half of the older layers', () => {
    put(old.slice(0, 24), { y: 2000 })
    expect(made(add(recipe))).toEqual({})
    put(old.slice(0, 1), { y: 20 })
    expect(made(add(recipe)).covered.count).toBe(23)
  })

  it('only those that lie wholly below', () => {
    put(old.slice(0, 24), { x: 380 }) // 30 wide: sticks out
    expect(made(add(recipe))).toEqual({})
    put(old.slice(0, 1), { x: 10 })
    expect(made(add(recipe)).covered.count).toBe(23)
  })

  it('NFR-2: the first 50 layers of a write are looked at', () => {
    const small = Array.from({ length: 50 }, () => add(recipe, 'rect', { x: 10, y: 10, width: 5, height: 5 }))
    const bg = add(recipe)
    noteScriptCreated([...small, bg])
    expect(covered([...small, bg])).toEqual({})
    expect(covered([...small.slice(1), bg]).covered?.id).toBe(bg)
  })
})

describe('SRS-44 FR-2.2: which board lies below', () => {
  it('not a board made in this turn', () => {
    noteScriptCreated([recipe])
    expect(made(onPage(0, 0, 390, 844))).toEqual({})
    beginTouched({ turnId: 500 })
    expect(made(onPage(0, 0, 390, 844)).over.screen.id).toBe(recipe)
  })

  it('not a hidden one', () => {
    fake.record(recipe).hidden = true
    expect(made(onPage(0, 0, 390, 844))).toEqual({})
    fake.record(recipe).hidden = false
    expect(made(onPage(0, 0, 390, 844)).over.screen.id).toBe(recipe)
  })

  it('one of at least 320 x 480', () => {
    const low = onPage(1200, 0, 300, 400)
    fake.childOf(low, 'rect')
    expect(made(onPage(1000, 0, 390, 844))).toEqual({})
    Object.assign(fake.record(low), { width: 320, height: 480 })
    expect(made(onPage(1000, 0, 390, 844)).over.screen.id).toBe(low)
  })

  it('the middle of the old one in the new one is enough', () => {
    expect(made(onPage(150, 0, 1000, 844)).over?.screen.id).toBe(recipe)
  })

  it('the middle of the new one in the old one is enough', () => {
    const wide = onPage(2000, 0, 1400, 900)
    fake.childOf(wide, 'rect')
    expect(made(onPage(2250, 0, 390, 844)).over?.screen.id).toBe(wide)
  })
})

describe('SRS-43 FR-1.1, SRS-44 FR-2.3: the layers a script made inside its parts', () => {
  it('a new group that holds only such layers is named when it is off its screen', () => {
    const lost = () => {
      const g = add(recipe, 'group', { name: 'Card', x: 30, y: 2000, width: 20, height: 20, fills: [] })
      return [g, add(g, 'rect', { x: 30, y: 2000, width: 20, height: 20, fills: [] })]
    }
    beginRun()
    const [g, child] = lost()
    noteScriptCreated([g])
    expect(endRun([g], 'ok', undefined, [child]).place?.off.map((o) => o.id)).toEqual([g])
  })

  it('they are not older layers of the screen', () => {
    beginRun()
    const bg = add(recipe)
    noteScriptCreated([bg])
    expect(endRun([bg], 'ok', undefined, old).place).toBeUndefined()
    beginRun()
    expect(endRun([bg]).place.covered.count).toBe(46)
  })
})
