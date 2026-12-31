// SRS-36 section 5 (T-9): the variants of a unit of a move in a test build, and the kicks.
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import { dispatchClientQuery } from '../dispatch.js'
import { ClientQueryType as T } from '../../types/types.js'
import { resetTurnState } from '../api10/turnState.js'
import { resetTouched } from '../api10/touched.js'
import { resetMove } from '../moveHandlers.js'
import { resetMoveLog } from '../moveLog.js'
import { configureMoveTry, freeCell, KICKS, moveTryNotes, resetMoveTry, tried } from '../moveTry.js'
import { moveFile } from './moveFixtures.js'
import { setRelocationBuilt } from '../../utils/relocationSwitch.js'

setRelocationBuilt(true)

const timers = { setTimeout: (f, ms) => setTimeout(f, ms), now: () => Date.now() }
const set = (v) => configureMoveTry({ v, ...timers })

beforeEach(() => { resetMove(); resetTurnState(); resetTouched(); resetMoveLog(); resetMoveTry() })
afterEach(() => {
  delete globalThis.penpot
  resetMoveTry()
  vi.unstubAllEnvs()
  vi.useRealTimers()
})

/** A grid screen of 2 x 2 with `count` mains; the move goes through the plugin's messages. */
function scene(count = 3, kind = 'grid') {
  const s = moveFile()
  const screenId = s.screen(kind)
  const mains = Array.from({ length: count }, (_, i) => s.main(screenId, `S / ${'abcd'[i]}`))
  if (kind === 'grid') mains.forEach((id, i) => Object.assign(s.shape(id).layoutCell, { row: 1 + Math.floor(i / 2), column: 1 + (i % 2) }))
  vi.stubEnv('MODE', 'e2e')
  const send = (type, payload = {}) => dispatchClientQuery(type, { fromPanel: true, ...payload })
  const move = async (id = mains[0]) => {
    const { runId } = (await send(T.MOVE_BEGIN, { label: 'before', units: [{ id, homeId: s.home }] })).payload
    return (await send(T.MOVE_UNIT, { runId, target: { id, type: 'layer' }, expects: s.expectsOf(id) })).payload
  }
  const copies = () => s.kids(screenId).map(s.shape).filter((c) => c.component?.() && !c.isComponentMainInstance())
  const cell = (shape) => [shape.layoutCell.row, shape.layoutCell.column]
  return { ...s, screenId, mains, move, copies, cell }
}

/** Waits of the fake that answer as said: 'ok' resolves, 'timeout' rejects. */
function answers(s, ...results) {
  let n = 0
  s.f.penpot.waitForLayoutUpdate = vi.fn(async () => {
    if ((results[n++] ?? 'ok') !== 'ok') throw new Error('timeout')
  })
  return s.f.penpot.waitForLayoutUpdate
}

describe('SRS-36 T-9: all switches off', () => {
  it('gives back the very same kind and wait', () => {
    const kind = {}
    const wait = () => {}
    for (const v of [undefined, {}, { wait: 'A', place: false }]) {
      if (v) set(v)
      const [k, w] = tried(kind, wait, {})
      expect(k).toBe(kind)
      expect(w).toBe(wait)
    }
    expect(() => set({ kick: 'resize' })).toThrow('unknown variant')
  })
})

describe('SRS-36 T-9 A to E: the wait', () => {
  it('B waits once more after a timeout', async () => {
    const s = scene()
    const wait = answers(s, 'timeout', 'ok')
    set({ wait: 'B' })
    expect((await s.move()).fixed).toEqual([s.mains[0]])
    expect(moveTryNotes()[0]).toMatchObject({ unit: s.mains[0], repeats: 1, results: ['timeout', 'ok', 'ok'] })
    expect(wait).toHaveBeenCalledTimes(3)
  })

  it('B puts the unit back after a second timeout', async () => {
    const s = scene()
    answers(s, 'timeout', 'timeout')
    set({ wait: 'B' })
    expect((await s.move()).skipped).toEqual([s.mains[0]])
    expect(s.shape(s.mains[0]).parent.id).toBe(s.screenId)
    expect(s.copies()).toEqual([])
  })

  it('B0 forces the first wait to 0 ms', async () => {
    const s = scene()
    const wait = answers(s, 'timeout')
    set({ wait: 'B0' })
    expect((await s.move()).fixed).toEqual([s.mains[0]])
    expect(wait.mock.calls[0]).toEqual([0])
    expect(moveTryNotes()[0].repeats).toBe(1)
  })

  it('C stops at two equal readings, D also reads after wait 2', async () => {
    for (const [v, polls] of [['C', 1], ['D', 2]]) {
      const s = scene()
      set({ wait: v })
      await s.move()
      expect(moveTryNotes()[0].polls).toBe(polls)
      resetMove()
    }
  })

  it('C gives up after 2 s of readings that differ', async () => {
    const s = scene()
    vi.useFakeTimers()
    const neighbour = s.mains[1]
    const timer = (f, ms) => setTimeout(() => { s.shape(neighbour).x += 1; f() }, ms)
    configureMoveTry({ v: { wait: 'C' }, setTimeout: timer, now: () => Date.now() })
    const done = s.move()
    await vi.advanceTimersByTimeAsync(3000)
    await done
    expect(moveTryNotes()[0].polls).toBe(40)
  })

  it('E waits again at most 3 times while the copy is not in place, and not at all when it is', async () => {
    const s = scene()
    set({ wait: 'E' })
    await s.move()
    expect(moveTryNotes()[0].repeats).toBe(0)
    const t = scene()
    resetMove()
    set({ wait: 'E' })
    t.f.penpot.waitForLayoutUpdate = async () => { t.copies().forEach((c) => { c.x += 300 }) }
    await t.move()
    expect(moveTryNotes()[0].repeats).toBe(3)
  })

  it('I: the save is timed after wait 2', async () => {
    const s = scene()
    set({ save: true })
    await s.move()
    expect(moveTryNotes()[0].saveMs).toEqual(expect.any(Number))
  })
})

/** A grid as a kick sees it, with every write kept. */
function fakeGrid() {
  const writes = []
  const watch = (name, target) => new Proxy(target, {
    set(t, key, value) { writes.push(`${name}.${String(key)}=${value}`); t[key] = value; return true },
  })
  const children = [['a', 1, 1], ['b', 1, 2], ['c', 2, 1]].map(([id, row, column], i) => ({
    id,
    parentIndex: i,
    layoutCell: watch(id, { row, column, rowSpan: 1, columnSpan: 1 }),
    setParentIndex(n) { writes.push(`${id}.index=${n}`); this.parentIndex = n },
  }))
  const tracks = () => [{ type: 'flex', value: 1 }, { type: 'flex', value: 1 }]
  const grid = watch('grid', {
    rows: tracks(),
    columns: tracks(),
    rowGap: 8,
    setRow: (i, type, value) => writes.push(`setRow ${i} ${type} ${value}`),
    setColumn: (i, type, value) => writes.push(`setColumn ${i} ${type} ${value}`),
    appendChild: (child, row, column) => {
      writes.push(`append ${child.id} ${row},${column}`)
      child.parentIndex = 9
    },
  })
  return { parent: { grid, children }, writes }
}

describe('SRS-36 T-9 F: the kicks', () => {
  it('cells writes every value as it reads', () => {
    const { parent, writes } = fakeGrid()
    KICKS.cells(parent)
    expect(writes).toHaveLength(12)
    expect(writes.slice(0, 4)).toEqual(['a.row=1', 'a.column=1', 'a.rowSpan=1', 'a.columnSpan=1'])
  })

  it('track writes every track with its own type and value', () => {
    const { parent, writes } = fakeGrid()
    KICKS.track(parent)
    expect(writes).toEqual(['setRow 0 flex 1', 'setRow 1 flex 1', 'setColumn 0 flex 1', 'setColumn 1 flex 1'])
  })

  it('seat seats every other child in its cell again and restores the order', () => {
    const { parent, writes } = fakeGrid()
    KICKS.seat(parent, 'b')
    expect(writes.filter((w) => w.startsWith('append'))).toEqual(['append a 1,1', 'append c 2,1'])
    expect(parent.children.map((c) => c.parentIndex)).toEqual([0, 1, 2])
  })

  it('gap writes another gap and then the old one', () => {
    const { parent, writes } = fakeGrid()
    KICKS.gap(parent)
    expect(writes).toEqual(['grid.rowGap=9', 'grid.rowGap=8'])
  })

  it('a kick runs after wait 1, only in a grid, and waits again', async () => {
    for (const [kind, waits] of [['grid', 3], ['flex', 2]]) {
      const s = scene(3, kind)
      const wait = answers(s)
      set({ kick: 'gap' })
      expect((await s.move()).fixed).toEqual([s.mains[0]])
      expect(wait).toHaveBeenCalledTimes(waits)
      expect(moveTryNotes()[0].errors).toEqual([])
      resetMove()
    }
  })

  it('cells and seat leave the cells of a real move as they were', async () => {
    for (const kick of ['cells', 'seat']) {
      const s = scene()
      set({ kick })
      expect((await s.move()).fixed).toEqual([s.mains[0]])
      expect(moveTryNotes()[0].errors).toEqual([])
      expect([s.copies()[0], ...s.mains.slice(1).map(s.shape)].map(s.cell)).toEqual([[1, 1], [1, 2], [2, 1]])
      resetMove()
    }
  })

  it('a kick that throws is noted and the unit still ends', async () => {
    const s = scene()
    set({ kick: 'track' })
    expect((await s.move()).fixed).toEqual([s.mains[0]])
    expect(moveTryNotes()[0].errors[0]).toMatch(/^kick track: /)
  })
})

describe('SRS-36 T-9 G and question 4: the order and the place', () => {
  it('copy-first leaves exactly one copy, in the old cell', async () => {
    const s = scene()
    set({ order: 'copy-first' })
    expect((await s.move()).fixed).toEqual([s.mains[0]])
    expect(s.copies()).toHaveLength(1)
    expect(s.cell(s.copies()[0])).toEqual([1, 1])
    expect(moveTryNotes()[0]).toMatchObject({ errors: [], na: [] })
  })

  it('park ends with the copy and the plan of the unit in the old cell', async () => {
    const s = scene()
    const seen = []
    const kind = {
      write: (target, pp, args, expects, made) => {
        made.unit = { parentId: s.screenId, cell: { row: s.shape(target.id).layoutCell.row, column: s.shape(target.id).layoutCell.column } }
        seen.push(s.cell(s.shape(target.id)))
        made.copyId = s.mains[0]
      },
    }
    set({ order: 'park' })
    const made = {}
    tried(kind, () => 'ok', s.f.penpot)[0].write({ id: s.mains[0] }, s.f.penpot, {}, {}, made)
    expect(seen).toEqual([[2, 2]])
    expect(made.unit.cell).toMatchObject({ row: 1, column: 1 })
    expect(s.cell(s.shape(s.mains[0]))).toEqual([1, 1])
  })

  it('park moves the unit and the neighbours keep their cells', async () => {
    const s = scene()
    set({ order: 'park' })
    expect((await s.move()).fixed).toEqual([s.mains[0]])
    expect(s.cell(s.copies()[0])).toEqual([1, 1])
    expect(s.mains.slice(1).map((id) => s.cell(s.shape(id)))).toEqual([[1, 2], [2, 1]])
  })

  it('park writes back a neighbour that a cell write moved, before the move reads the cells', () => {
    const s = scene()
    const [main, b] = s.mains.map(s.shape)
    // as Penpot could: each write of the main's row pushes a neighbour on
    const cell = main.layoutCell
    let row = cell.row
    Object.defineProperty(cell, 'row', { get: () => row, set: (v) => { row = v; b.layoutCell.column += 5 } })
    const seen = []
    const kind = {
      write: (target, pp, args, expects, made) => {
        seen.push(s.cell(b))
        made.unit = {}
        made.copyId = main.id
      },
    }
    set({ order: 'park' })
    tried(kind, () => 'ok', s.f.penpot)[0].write({ id: main.id }, s.f.penpot, {}, {}, {})
    expect(seen).toEqual([[1, 2]])
    expect(s.cell(b)).toEqual([1, 2])
  })

  it('both do not apply to a full grid and write nothing', async () => {
    for (const order of ['copy-first', 'park']) {
      const s = scene(4)
      expect(freeCell(s.shape(s.screenId))).toBeNull()
      set({ order })
      expect((await s.move()).fixed).toEqual([s.mains[0]])
      expect(moveTryNotes()[0]).toMatchObject({ na: [order], errors: [] })
      expect(s.copies()).toHaveLength(1)
      resetMove()
    }
  })

  it('place writes x and y of the copy in flex and grid', async () => {
    for (const kind of ['grid', 'flex']) {
      const s = scene(2, kind)
      s.shape(s.mains[0]).x = 40
      set({ place: true })
      await s.move()
      expect([s.copies()[0].x, s.copies()[0].y]).toEqual([40, s.shape(s.screenId).y])
      resetMove()
    }
  })
})
