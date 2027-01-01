import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createFakePenpot10 } from '../api10/testing/fakePenpot10'
import { handleScreenBoards, rowOf } from '../screenBoards'
import { dispatchClientQuery } from '../dispatch'
import { beginTurn, resetTurnState } from '../api10/turnState'
import { ClientQueryType as T } from '@/types/types'

let fake
beforeEach(() => {
  fake = createFakePenpot10()
  globalThis.penpot = fake.penpot
  resetTurnState()
})
afterEach(() => { delete globalThis.penpot })

const screen = (name, width = 390, height = 844) => ({ name, width, height })
const top = () => Array.from(penpot.currentPage.root.children)

describe('SRS-34 FR-8.2: the boards of a build', () => {
  it('rowOf leaves the gap between the boards', () => {
    expect(rowOf(200, [390, 768, 100])).toEqual([200, 650, 1478])
  })

  it('AC-14: boards in one row from the free place, 60 px apart, in the order given', () => {
    const r = handleScreenBoards({ screens: [screen('1 A'), screen('2 B', 768, 1024), screen('3 C', 1440, 900)] })
    expect(r.success).toBe(true)
    expect(r.payload.boards.map((b) => [b.name, b.x, b.y])).toEqual([['1 A', 0, 0], ['2 B', 450, 0], ['3 C', 1278, 0]])
    expect(top().map((s) => [s.name, s.x, s.y, s.width, s.height])).toEqual([
      ['1 A', 0, 0, 390, 844], ['2 B', 450, 0, 768, 1024], ['3 C', 1278, 0, 1440, 900],
    ])
    expect(r.payload.page.pageId).toBe(penpot.currentPage.id)
  })

  it('AC-14: 200 px right of everything, at the top of the highest board', () => {
    const board = penpot.createBoard()
    board.x = 10
    board.y = 50
    board.resize(100, 100)
    const loose = penpot.createRectangle()
    loose.x = 500
    loose.y = -300
    loose.resize(40, 40)
    const r = handleScreenBoards({ screens: [screen('A'), screen('B')] })
    expect(r.payload.boards.map((b) => [b.x, b.y])).toEqual([[740, 50], [1190, 50]])
  })

  it('AC-14: a turned shape counts with its bounds', () => {
    const turned = { type: 'rectangle', x: 0, y: 0, width: 10, height: 100, rotation: 90, bounds: { x: -45, y: 45, width: 100, height: 10 } }
    globalThis.penpot = {
      currentPage: { id: 'p', name: 'P', root: { children: [turned] } },
      createBoard: () => ({ id: 'b', resize() {} }),
    }
    const r = handleScreenBoards({ screens: [screen('A'), screen('B')] })
    expect(r.payload.boards.map((b) => [b.x, b.y])).toEqual([[255, 45], [705, 45]])
  })

  it('AC-14: when the third board fails nothing is left and the answer says why', () => {
    const create = penpot.createBoard
    let n = 0
    penpot.createBoard = () => {
      n += 1
      if (n === 3) throw new Error('no more boards')
      return create.call(penpot)
    }
    const r = handleScreenBoards({ screens: [screen('A'), screen('B'), screen('C')] })
    expect(r).toEqual({ success: false, message: 'no more boards' })
    expect(top()).toEqual([])
  })
})

describe('SRS-34 FR-8.8: empty boards', () => {
  it('AC-16: only empty boards are removed, a board with one child stays', () => {
    const { boards } = handleScreenBoards({ screens: [screen('A'), screen('B')] }).payload
    penpot.currentPage.getShapeById(boards[1].id).appendChild(penpot.createRectangle())
    const r = handleScreenBoards({ removeEmpty: true, shapeIds: boards.map((b) => b.id) })
    expect(r.payload).toEqual({ removed: [boards[0].id], kept: [boards[1].id], empty: [], missing: [] })
    expect(top().map((s) => s.name)).toEqual(['B'])
  })

  it('AC-16: an id that is gone counts as removed, and is named as missing', () => {
    expect(handleScreenBoards({ removeEmpty: true, shapeIds: ['nope'] }).payload)
      .toEqual({ removed: ['nope'], kept: [], empty: [], missing: ['nope'] })
  })

  it('AC-16: an empty board that Penpot did not remove is named apart from the kept ones', () => {
    const { boards } = handleScreenBoards({ screens: [screen('A'), screen('B')] }).payload
    fake.control.ignore = (name, id) => name === 'remove' && id === boards[0].id
    const r = handleScreenBoards({ removeEmpty: true, shapeIds: boards.map((b) => b.id) })
    expect(r.payload).toEqual({ removed: [boards[1].id], kept: [], empty: [boards[0].id], missing: [] })
    expect(top().map((s) => s.name)).toEqual(['A'])
  })
})

describe('SRS-34 FR-8.2: through the gate', () => {
  const create = (extra) => dispatchClientQuery(T.SCREEN_BOARDS, { screens: [screen('A'), screen('B')], ...extra })

  it('one undo block, and the boards count as made by the agent in this turn', async () => {
    beginTurn({ label: 'x', turnId: 1, rootTurnId: 'a:1' })
    const r = await create()
    expect(r.success).toBe(true)
    expect(fake.history).toMatchObject({ begun: 1, finished: 1 })
    const changes = await dispatchClientQuery(T.GET_TURN_CHANGES, {})
    expect(changes.payload.createdIds).toEqual(expect.arrayContaining(r.payload.boards.map((b) => b.id)))
  })

  it('refused on another page than the one of the turn', async () => {
    beginTurn({ label: 'x', turnId: 1 })
    const first = penpot.currentPage.id
    penpot.createPage().name = 'Other'
    await penpot.openPage(penpot.currentFile.pages.find((p) => p.id !== first))
    const r = await create()
    expect(r.success).toBe(false)
    expect(r.payload.pageGuard).toBe(true)
    expect(top()).toEqual([])
    // the removal names its page: it is refused elsewhere instead of reporting boards as gone
    const removal = await dispatchClientQuery(T.SCREEN_BOARDS, { pageId: first, removeEmpty: true, shapeIds: ['x'] })
    expect(removal.success).toBe(false)
  })
})
