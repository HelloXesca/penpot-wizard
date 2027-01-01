// SRS-34 FR-11.1, FR-11.6: the reading before the request, with the real read code on a made-up Penpot page whose
// clock moves for each shape read.
import { describe, it, expect, afterEach, beforeEach } from 'vitest'
import { buildLintTree } from '../../plugin/beautyTree'
import { ClientQueryType as T } from '../../types/types'
import { holdsBoard } from '../fastEdit'
import { tryFastEdit } from '../fastEditRun'
import { setFastEditsBuilt } from '../fastEditSwitch'
import { SWITCHES } from '../switches'

/** One board of `count` rectangles; the selected one is read last, or first. `perShape`: ms to read one. */
function world(count, perShape, { selected = count, boards = 1 } = {}) {
  const w = { clock: 0, reads: [], context: '' }
  const shape = (id, type, parent, more = {}) => {
    const s = { id, type, parent, x: 0, y: 0, width: 40, height: 40, visible: true, hidden: false, opacity: 1, rotation: 0, fills: [{ fillColor: '#94A3B8', fillOpacity: 1 }], ...more }
    Object.defineProperty(s, 'name', { get() { w.clock += perShape; return id } })
    return s
  }
  const root = shape('root', 'board', null, { children: [] })
  const board = shape('b', 'board', root, { children: [] })
  root.children.push(board)
  for (let i = 1; i <= count; i += 1) board.children.push(shape(`c${i}`, 'rectangle', board))
  const all = new Map([root, board, ...board.children].map((s) => [s.id, s]))
  const pp = { currentPage: { id: 'p1', name: 'p1', root, getShapeById: (id) => all.get(id) }, selection: [], library: { local: { colors: [], typographies: [] } } }
  w.send = async (type, payload) => {
    if (type === T.PAGE_SUMMARY) return { success: true, payload: { boards: Array.from({ length: boards }, () => ({ id: 'b' })), moreBoards: 0 } }
    const read = buildLintTree(pp, { ...payload, minShapes: 200, now: () => w.clock })
    w.reads.push(payload)
    return { success: true, payload: { tree: read.root, libraryColours: [], scope: read.scope, truncated: read.truncated } }
  }
  w.selection = { pageId: 'p1', total: 1, shapes: [{ id: `c${selected}` }] }
  w.run = () => tryFastEdit({ text: 'make this bigger', selection: w.selection }, {
    send: w.send,
    settings: () => ({ enabled: true, judge: 'luna', primaryProvider: 'openai', keys: { openai: 'k' }, valid: { openai: true } }),
    record: () => {},
    decide: async ({ context }) => { w.context = context; return { answers: {}, usage: {}, ms: 1 } },
  })
  return w
}

beforeEach(() => setFastEditsBuilt(true))
afterEach(() => setFastEditsBuilt(SWITCHES.fastEdits))

describe('SRS-34 AC-24 the reading of a large board', () => {
  it.each([[600, 0.57], [850, 0.4]])('SRS-34 AC-24: %i shapes at %f ms each reach the request with one reading', async (count, perShape) => {
    const w = world(count, perShape)
    expect((await w.run()).why).toBe('operation') // asked, and not answered
    expect(w.context).toContain(`(c${count})`)
    expect(w.reads).toHaveLength(1)
    expect(w.clock).toBeLessThanOrEqual(400)
  })

  it('SRS-34 AC-24: a board cut by time is read once; it goes on when the selected shape is in the table', async () => {
    const first = world(2000, 0.57, { selected: 3 })
    expect((await first.run()).why).toBe('operation')
    expect(first.reads).toHaveLength(1)
    expect(first.clock).toBeLessThanOrEqual(400)
    const last = world(2000, 0.57)
    expect((await last.run()).why).toBe('board')
    expect(last.context).toBe('')
  })

  it('SRS-34 AC-24: a second reading gets the time the first left of the 400 ms', async () => {
    const w = world(5, 0, { boards: 1 })
    const send = w.send
    const budgets = []
    w.send = async (type, payload) => {
      if (type !== T.LINT_DESIGN) return send(type, payload)
      budgets.push(payload.readBudgetMs)
      if (budgets.length === 1) await new Promise((resolve) => setTimeout(resolve, 120))
      const reply = await send(type, payload)
      // the first reading does not hold the board, as for a shape deeper in it
      if (budgets.length === 1) reply.payload.tree.children.find((c) => c.id === 'b').scope = 'chain'
      return reply
    }
    await w.run()
    expect(budgets[0]).toBe(350)
    expect(budgets[1]).toBeGreaterThan(0)
    expect(budgets[1]).toBeLessThanOrEqual(290)
  })

  it('SRS-34 AC-24: holdsBoard: the board read in full, not the chain to a deeper shape', () => {
    const tree = (scope) => ({ id: 'page', scope: 'chain', children: [{ id: 'b', ...(scope ? { scope } : {}), children: [] }] })
    expect(holdsBoard(tree(), 'b')).toBe(true)
    expect(holdsBoard(tree('chain'), 'b')).toBe(false)
    expect(holdsBoard(tree('context'), 'b')).toBe(false)
    expect(holdsBoard(tree(), 'gone')).toBe(false)
  })
})
