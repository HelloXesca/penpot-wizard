// SRS-25 FR-5.4 to FR-5.10, FR-5.16: the run of a move in the plugin, through the gate.
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import { dispatchClientQuery } from '../dispatch.js'
import { ClientQueryType as T } from '../../types/types.js'
import { beginTurn, resetTurnState } from '../api10/turnState.js'
import { resetTouched } from '../api10/touched.js'
import { setWriteNotifier } from '../projectAssets.js'
import { resetMove, moveRunning } from '../moveHandlers.js'
import { enterOuterUndo, resetOuterUndo } from '../api10/undoDepth.js'
import { copiesOf } from '../dsReads.js'
import { moveFile } from './moveFixtures.js'
import { mark, readDesign, readLock, writeLock } from '../moveLockFile.js'
import { verdictsOf } from '../../utils/moveLock.js'
import { setRelocationBuilt } from '../../utils/relocationSwitch.js'
import { readFileSync } from 'node:fs'

// SRS-25 §9.4: built and switched off; on for these tests
setRelocationBuilt(true)

beforeEach(() => { resetMove(); resetTurnState(); resetTouched() })
afterEach(() => { delete globalThis.penpot; vi.restoreAllMocks(); setWriteNotifier(() => {}); resetOuterUndo() })

const send = async (type, payload = {}) => dispatchClientQuery(type, { fromPanel: true, ...payload })
let approved = []
const begin = (over) => send(T.MOVE_BEGIN, { label: 'Before moving the design system', units: approved, ...over })
function scene(options) {
  const s = moveFile(options)
  const screenId = s.screen('flex')
  const unit = s.main(screenId, 'Button / Primary')
  approved = [{ id: unit, homeId: s.home }]
  return { ...s, screenId, unit, component: s.componentOf(unit) }
}
const move = (s, runId, id = s.unit) => send(T.MOVE_UNIT, { runId, target: { id, type: 'layer' }, expects: s.expectsOf(id) })
const snapshot = (s) => JSON.stringify([s.screenId, s.home].map((p) => s.kids(p)))
/** A lock that another session left behind. */
const leftLock = (s, value) => writeLock(s.f.penpot, { ...s.lockFor([s.unit]), by: 'them', ...value })

describe('SRS-25 the run in the plugin', () => {
  it('AC-13 (FR-5.9): no unit is written before MOVE_BEGIN saved a version', async () => {
    const s = scene()
    s.f.calls.length = 0
    expect((await move(s, 'move-1')).payload.reason).toBe('gone')
    expect(s.f.calls).not.toContain('shape.appendChild')
    const r = await begin()
    expect(r.payload.version.label).toBe('Before moving the design system')
    expect(s.f.versionsRaw.map((v) => v.label)).toContain('Before moving the design system')
    expect((await move(s, r.payload.runId)).payload.fixed).toEqual([s.unit])
    expect(s.f.calls.indexOf('file.saveVersion')).toBeLessThan(s.f.calls.indexOf('component.instance'))
  })

  it('AC-13: when the version cannot be saved nothing changes', async () => {
    const s = scene({ failSaveVersion: true })
    const was = snapshot(s)
    const r = await begin()
    expect(r.payload.reason).toBe('version')
    expect(moveRunning()).toBe(false)
    expect(snapshot(s)).toBe(was)
  })

  it('AC-13 (FR-5.8): a run does not start during an agent turn or a fix, and a unit is refused when a turn began meanwhile', async () => {
    const s = scene()
    const { payload: { runId } } = await begin()
    expect((await begin()).payload.reason).toBe('busy')
    beginTurn({ label: 'hi', turnId: 't' })
    expect((await move(s, runId)).payload.reason).toBe('turn')
    expect((await begin()).payload.reason).toBe('turn')
    expect(s.shape(s.unit).parent.id).toBe(s.screenId)
  })

  it('AC-13 (FR-3.7 of SRS-26): a fix is refused with "move" while a run is open, and again allowed 30 s after its last message', async () => {
    scene()
    let now = 1_000_000
    vi.spyOn(Date, 'now').mockImplementation(() => now)
    await begin()
    const fix = () => send(T.APPLY_FIX, { kind: 'nope', pageId: null, targets: [], expects: [] })
    expect((await fix()).payload.reason).toBe('move')
    now += 30_000
    expect((await fix()).payload.reason).not.toBe('move')
  })

  it('AC-13 (FR-5.10): a unit is refused when the page of the home is not open', async () => {
    const s = scene()
    const { payload: { runId } } = await begin()
    const expects = s.expectsOf(s.unit)
    s.f.setActivePage(s.p2.id)
    const r = await send(T.MOVE_UNIT, { runId, target: { id: s.unit, type: 'layer' }, expects })
    expect(r.payload.reason).toBe('page')
  })

  it('SRS-36 FR-2.4: a young lock of another session refuses the run with "other"; an old one with "record"', async () => {
    const s = scene()
    leftLock(s)
    expect((await begin()).payload.reason).toBe('other')
    leftLock(s, { at: Date.now() - 130_000 })
    expect((await begin()).payload.reason).toBe('record')
  })

  it('SRS-36 FR-3.2: a run is continued only with the id of its lock, which keeps its version', async () => {
    const s = scene()
    leftLock(s, { at: Date.now() - 130_000 })
    const lock = readLock(s.f.penpot)
    expect((await begin({ resume: { ...lock, run: 'move-9' } })).payload.reason).toBe('record')
    const r = await begin({ resume: lock })
    expect(r.payload).toMatchObject({ runId: 'move-1', lock: { run: 'move-1', by: 's-me', ver: { label: 'before' } } })
    expect(s.f.versionsRaw.map((v) => v.label)).toContain('Before moving the design system')
  })

  it('SRS-36 FR-1.2: version, lock and save come before the first write', async () => {
    const s = scene()
    const seen = []
    s.f.penpot.waitForSave = async () => { seen.push(['save', readLock(s.f.penpot)?.units[0].st]) }
    s.f.calls.length = 0
    const { payload: { runId } } = await begin()
    expect(s.f.calls.indexOf('file.saveVersion')).toBeLessThan(s.f.calls.indexOf('file.setSharedPluginData'))
    expect(s.f.calls).not.toContain('component.instance')
    await move(s, runId)
    expect(seen).toEqual([['save', 'todo']])
  })

  it.each([
    ['rolls back', () => Promise.reject(new Error('Change rolled back'))],
    ['runs out of time', () => Promise.reject(new Error('Timeout'))],
    ['fails', () => Promise.reject(new Error('no'))],
    ['is not there', undefined],
  ])('SRS-36 FR-1.2: when the save %s nothing starts and no lock stays', async (_name, waitForSave) => {
    const s = scene()
    s.f.penpot.waitForSave = waitForSave
    expect((await begin()).payload.reason).toBe('save')
    expect(readLock(s.f.penpot)).toBeNull()
    expect(moveRunning()).toBe(false)
  })

  it('SRS-36 FR-1.4: the end of a run clears both keys, except with a unit in progress', async () => {
    const s = scene()
    const { payload: { runId } } = await begin()
    mark(s.f.penpot, s.unit, 'moving')
    expect((await send(T.MOVE_END, { runId })).payload.cleared).toBe(false)
    expect(readLock(s.f.penpot)).not.toBeNull()
    mark(s.f.penpot, s.unit, 'checked')
    expect((await send(T.MOVE_END, { runId })).payload.cleared).toBe(true)
    expect(['ds.move', 'ds.move.rest'].map((k) => s.f.penpot.currentFile.getSharedPluginData('penpot-ai-wizard', k))).toEqual(['', ''])
  })

  it('SRS-36 FR-3.3: Ignore clears a lock with a unit in progress', async () => {
    const s = scene()
    leftLock(s)
    mark(s.f.penpot, s.unit, 'moving')
    expect((await send(T.MOVE_END, { runId: 'move-1', clear: true })).payload.cleared).toBe(true)
    expect(readLock(s.f.penpot)).toBeNull()
  })

  it('SRS-36 FR-3.2: mend places a missing copy where the lock says, only on its page', async () => {
    const s = scene()
    const { payload: { runId } } = await begin()
    await move(s, runId)
    const [copy] = s.kids(s.screenId)
    s.shape(copy).remove()
    mark(s.f.penpot, s.unit, 'moving')
    s.f.setActivePage(s.p2.id)
    expect((await send(T.MOVE_MEND, { runId, id: s.unit })).payload.reason).toBe('page')
    s.f.setActivePage(s.p1.id)
    const r = await send(T.MOVE_MEND, { runId, id: s.unit })
    expect(s.kids(s.screenId)).toEqual([r.payload.copyId])
    expect(readLock(s.f.penpot).units[0]).toMatchObject({ st: 'checked', copy: r.payload.copyId })
  })

  it('SRS-36 FR-3.2: mend takes away a copy beside its main, and what it cannot set right stays as it is', async () => {
    const s = scene()
    const { payload: { runId } } = await begin()
    const copy = s.component.instance()
    s.shape(s.screenId).appendChild(copy)
    mark(s.f.penpot, s.unit, 'moving')
    // a copy that the lock does not name may be the user's own
    expect((await send(T.MOVE_MEND, { runId, id: s.unit })).payload.reason).toBe('changed')
    expect([...s.kids(s.screenId)].sort()).toEqual([s.unit, copy.id].sort())
    mark(s.f.penpot, s.unit, 'moving', { copy: copy.id })
    await send(T.MOVE_MEND, { runId, id: s.unit })
    expect(s.kids(s.screenId)).toEqual([s.unit])
    expect(readLock(s.f.penpot).units[0].st).toBe('todo')
    s.shape(s.home).appendChild(s.shape(s.unit))
    s.shape(s.board('Other')).appendChild(s.component.instance())
    s.f.record(s.unit).componentId = null
    s.f.calls.length = 0
    expect((await send(T.MOVE_MEND, { runId, id: s.unit })).payload.reason).toBe('stays')
    expect(s.f.calls).toEqual([])
  })

  it('SRS-36 FR-4.2: a unit whose box is not that of the lock is skipped before anything is written', async () => {
    const s = scene()
    delete s.f.record(s.screenId).flex
    const { payload: { runId } } = await begin()
    s.f.record(s.unit).x += 40
    s.f.calls.length = 0
    expect((await move(s, runId)).payload.skipped).toEqual([s.unit])
    expect(s.f.calls).toEqual([])
  })

  it('SRS-36 FR-4.5: mend with only the layout writes layout values and nothing else of the design', async () => {
    const s = scene()
    const { payload: { runId } } = await begin()
    await move(s, runId)
    // the run is over: the call comes when the page opens again
    await send(T.MOVE_END, { runId, keep: true })
    mark(s.f.penpot, s.unit, 'moving')
    const was = snapshot(s)
    s.f.calls.length = 0
    const writes = []
    for (const id of [s.home, s.screenId]) {
      const record = s.f.record(id)
      record.flex = new Proxy(record.flex, { set(target, key, value) { writes.push([id, key, value === target[key]]); target[key] = value; return true } })
    }
    const r = await send(T.MOVE_MEND, { runId, id: s.unit, only: 'layout' })
    expect(r.payload).toMatchObject({ cleared: true })
    expect(writes).toEqual([[s.home, 'dir', true], [s.screenId, 'dir', true]])
    expect(s.f.calls.filter((c) => !c.startsWith('file.'))).toEqual([])
    expect([snapshot(s), readLock(s.f.penpot)]).toEqual([was, null])
  })

  it('SRS-36 FR-3.2: mend leaves a grid with one more column as it is, and the unit stays in progress', async () => {
    const s = scene()
    const screen = s.screen('grid')
    const unit = s.main(screen, 'Chip')
    s.f.record(unit).layoutCell = { row: 1, column: 1, rowSpan: 1, columnSpan: 1 }
    approved = [{ id: unit, homeId: s.home }]
    const { payload: { runId } } = await begin()
    await move(s, runId, unit)
    s.f.record(screen).grid.columns.push({ type: 'flex', value: 1 })
    mark(s.f.penpot, unit, 'moving')
    expect((await send(T.MOVE_MEND, { runId, id: unit })).payload.reason).toBe('changed')
    expect(readLock(s.f.penpot).units[0].st).toBe('moving')
    expect(s.shape(screen).grid.columns).toHaveLength(3)
  })

  it.each(['todo', 'checked'])('SRS-36 FR-4.7: beside a layer that changed nothing is taken away, when the unit is %s', async (st) => {
    const s = scene()
    const other = s.inside(s.screenId, 'rect', { name: 'other' })
    const { payload: { runId } } = await begin()
    const copy = s.component.instance()
    s.shape(s.screenId).appendChild(copy)
    mark(s.f.penpot, s.unit, st, { copy: copy.id })
    s.f.record(other).width += 60
    s.f.calls.length = 0
    expect((await send(T.MOVE_MEND, { runId, id: s.unit })).payload.reason).toBe('changed')
    expect([s.f.calls, s.kids(s.screenId).includes(copy.id)]).toEqual([[], true])
  })

  it('AC-13 (FR-5.7): MOVE_BACK takes away the copy beside its main', async () => {
    const s = scene()
    const copy = s.component.instance()
    s.shape(s.screenId).appendChild(copy)
    const r = await send(T.MOVE_BACK, { unitId: s.unit, copyId: copy.id })
    expect(r.payload).toMatchObject({ removed: true })
    expect(s.kids(s.screenId)).toEqual([s.unit])
  })

  it('AC-13 (FR-5.9): each unit is one undo block that is closed after the layout wait', async () => {
    const s = scene()
    const { payload: { runId } } = await begin()
    let openDuringWait
    s.f.penpot.waitForLayoutUpdate = async () => { openDuringWait ??= s.f.history.open }
    s.f.history.begun = 0
    await move(s, runId)
    expect([openDuringWait, s.f.history.begun, s.f.history.open]).toEqual([1, 1, 0])
  })

  it('SRS-36 FR-4.6: the two steps of a grid unit are one undo block, open at every wait', async () => {
    const s = scene()
    const screen = s.screen('grid')
    const unit = s.main(screen, 'Chip')
    approved = [{ id: unit, homeId: s.home }]
    const { payload: { runId } } = await begin()
    const open = []
    s.f.penpot.waitForLayoutUpdate = async () => { open.push(s.f.history.open); s.f.layout() }
    s.f.history.begun = 0
    expect((await move(s, runId, unit)).payload.fixed).toEqual([unit])
    expect([open, s.f.history.begun, s.f.history.open]).toEqual([[1, 1, 1], 1, 0])
  })

  it('AC-13 (FR-5.6): a moved unit marks the project index dirty at once', async () => {
    const s = scene()
    const { payload: { runId } } = await begin()
    const told = []
    setWriteNotifier((lists) => told.push(lists))
    await move(s, runId)
    expect(told.length).toBeGreaterThan(0)
  })

  it('AC-13: the selection of the user comes back after a unit', async () => {
    const s = scene()
    const other = s.inside(s.screenId, 'rect')
    const { payload: { runId } } = await begin()
    s.f.penpot.selection = [s.shape(other)]
    await move(s, runId)
    expect(s.f.penpot.selection.map((x) => x.id)).toEqual([other])
  })

  it('AC-13: MOVE_END closes the run', async () => {
    const s = scene()
    const { payload: { runId } } = await begin()
    await send(T.MOVE_END, { runId })
    expect(moveRunning()).toBe(false)
    expect((await move(s, runId)).payload.reason).toBe('gone')
  })

  it('AC-13 (FR-5.9): nothing starts while a script run or a session holds an undo block', async () => {
    scene()
    enterOuterUndo()
    expect((await begin()).payload.reason).toBe('script')
  })

  it('AC-13 (FR-5.8): the home board is made only for the open run, and never during a turn', async () => {
    const s = scene()
    const make = (runId) => send(T.MOVE_BOARD, { runId, pageId: s.p1.id, params: { name: 'COMPONENTS' } })
    const boards = () => s.f.penpot.currentPage.findShapes({ name: 'COMPONENTS' }).length
    expect((await make('none')).payload.reason).toBe('gone')
    const { payload: { runId } } = await begin()
    beginTurn({ label: 'hi', turnId: 't' })
    expect((await make(runId)).payload.reason).toBe('turn')
    expect(boards()).toBe(1)
    resetTurnState()
    expect((await make(runId)).success).toBe(true)
    expect(boards()).toBe(2)
  })

  it('AC-13: MOVE_BACK removes the copy inside its undo block and waits for the layout there', async () => {
    const s = scene()
    const copy = s.component.instance()
    s.shape(s.screenId).appendChild(copy)
    let open
    s.f.penpot.waitForLayoutUpdate = async () => { open = s.f.history.open }
    await send(T.MOVE_BACK, { unitId: s.unit, copyId: copy.id })
    expect([open, s.f.history.open]).toEqual([1, 0])
  })

  it('AC-13: MOVE_END leaves a newer read of the copies alone', async () => {
    const s = scene()
    const { payload: { runId } } = await begin()
    const other = s.component.instance()
    await send(T.READ_DS, { part: 'copies', start: true, workMs: 1000 })
    await send(T.MOVE_END, { runId })
    expect(copiesOf(s.component.id).map((c) => c.id)).toEqual([other.id])
  })

  const plainHome = (s, extra) => {
    delete s.f.record(s.home).flex
    s.inside(s.home, 'rect', { x: 1040, y: 40, width: 100, height: 700, ...extra })
  }

  it.each([['constraintsVertical', 'bottom'], ['constraintsVertical', 'center'], ['constraintsVertical', 'topbottom'], ['constraintsVertical', 'scale']])(
    'AC-12 (FR-5.17): a home that must grow and has a child with %s %s is not written, and the run goes on', async (key, value) => {
      const s = scene()
      plainHome(s, { [key]: value })
      const { payload: { runId } } = await begin()
      s.f.calls.length = 0
      expect((await move(s, runId)).payload).toEqual({ bound: true })
      expect(s.f.calls).toEqual([])
      expect([s.shape(s.unit).parent.id, s.record()]).toEqual([s.screenId, null])
      expect(moveRunning()).toBe(true)
    })

  it('AC-12 (FR-5.17): a child bound to the side that does not grow holds nothing back', async () => {
    const s = scene()
    plainHome(s, { constraintsHorizontal: 'right' })
    const { payload: { runId } } = await begin()
    expect((await move(s, runId)).payload.fixed).toEqual([s.unit])
  })

  it('AC-13 (FR-5.7): MOVE_BACK says when the copy still exists elsewhere', async () => {
    const s = scene()
    const copy = s.component.instance()
    s.shape(s.board('Other')).appendChild(copy)
    expect((await send(T.MOVE_BACK, { unitId: s.unit, copyId: copy.id })).payload).toEqual({ removed: false, copyLeft: true })
  })
})

describe('SRS-25 the switch in the plugin', () => {
  afterEach(() => setRelocationBuilt(true))

  it('AC-11: while relocation is switched off no move message saves, writes or clears anything', async () => {
    const s = scene()
    const { payload: { runId } } = await begin()
    resetMove()
    leftLock(s)
    setRelocationBuilt(false)
    s.f.calls.length = 0
    const was = snapshot(s)
    const sentNow = [
      await begin(),
      await move(s, runId),
      await send(T.MOVE_BOARD, { runId, pageId: s.p1.id, params: { name: 'COMPONENTS' } }),
      await send(T.MOVE_BACK, { componentId: s.component.id }),
      await send(T.MOVE_MEND, { runId, id: s.unit }),
    ]
    expect(sentNow.map((r) => r.payload.reason)).toEqual(['off', 'off', 'off', 'off', 'off'])
    expect((await send(T.MOVE_END, { runId, clear: true })).payload.cleared).toBe(false)
    expect(moveRunning()).toBe(false)
    expect(snapshot(s)).toBe(was)
    expect(s.f.calls).toEqual([])
  })
})

// SRS-36 FR-4.7: a run left after the write of one component and before its check
describe('SRS-36 FR-4.7 after an interruption', () => {
  const HOW = { plain: 'plain', row: 'flex', grid: 'grid' }
  /** A screen away from the corner of the page with a main between two layers. */
  function file(kind) {
    const s = moveFile({ row: kind === 'row' })
    const screenId = s.screen(HOW[kind])
    const record = s.f.record(screenId)
    Object.assign(record, { x: 70, y: 30 })
    if (kind === 'row') record.flex.dir = 'row'
    const before = s.inside(screenId, 'rect', { name: 'before', x: 90, y: 50, width: 100, height: 40 })
    const unit = s.main(screenId, 'Button / Primary', { x: 90, y: 130 })
    const after = s.inside(screenId, 'rect', { name: 'after', x: 90, y: 400, width: 100, height: 40 })
    if (kind === 'grid') {
      for (const [id, row, column] of [[before, 1, 1], [unit, 1, 2], [after, 2, 1]]) s.f.record(id).layoutCell = { row, column, rowSpan: 1, columnSpan: 1 }
    }
    s.f.layout()
    approved = [{ id: unit, homeId: s.home }]
    return { ...s, screenId, unit, before, after, component: s.componentOf(unit) }
  }
  async function cut(kind) {
    const s = file(kind)
    const { payload: { runId } } = await begin()
    expect((await move(s, runId)).payload.fixed).toEqual([s.unit])
    mark(s.f.penpot, s.unit, 'moving')
    s.f.layout()
    const copy = () => s.kids(s.screenId).find((id) => s.shape(id).component?.()?.id === s.component.id && id !== s.unit)
    const rel = (id = copy()) => [s.shape(id).x - s.shape(s.screenId).x, s.shape(id).y - s.shape(s.screenId).y]
    const was = rel()
    const all = () => [s.screenId, s.before, s.after].filter((id) => s.shape(id)).map((id) => [s.shape(id).x, s.shape(id).y, s.shape(id).width, s.shape(id).height])
    return { ...s, runId, copy, rel, was, all }
  }
  /** One repair of the unit: what the user changed is left, and the call log starts anew. */
  const mend = async (s, extra) => {
    // Go back comes when no run is on
    if (extra?.back) resetMove()
    s.f.layout()
    const untouched = s.all()
    s.f.calls.length = 0
    const reply = await send(T.MOVE_MEND, { runId: s.runId, id: s.unit, ...extra })
    expect(s.all()).toEqual(untouched)
    return reply
  }
  const writes = (s) => s.f.calls.filter((c) => /^(set:|shape\.|component\.|flex\.|grid\.)/.test(c))
  const lockUnit = (s) => readLock(s.f.penpot).units[0]
  const verdict = (s) => verdictsOf(readLock(s.f.penpot), readDesign(s.f.penpot, readLock(s.f.penpot)), true)[s.unit]
  const shove = (s, id, dx = 500) => { s.shape(id).parentX += dx }
  const addLayer = (s) => s.shape(s.screenId).insertChild(s.kids(s.screenId).length, s.shape(s.inside(s.screenId, 'rect', { width: 60 })))

  const CHANGES = {
    'the screen moved': (s) => shove(s, s.screenId),
    'the screen turned': (s) => { s.f.record(s.screenId).rotation = 15 },
    'the screen resized': (s) => { s.f.record(s.screenId).width += 100 },
    'the screen flipped': (s) => { s.f.record(s.screenId).flipX = true },
    'a layer widened': (s) => { s.f.record(s.before).width += 60 },
    'a layer deleted': (s) => s.shape(s.after).remove(),
    'a layer added': addLayer,
    'the order changed': (s) => s.shape(s.after).setParentIndex(0),
    'the copy resized': (s) => { s.f.record(s.copy()).width += 10 },
    'the original resized': (s) => { s.f.record(s.unit).width += 10 },
  }

  it.each(['plain', 'row', 'grid'].flatMap((kind) => Object.keys(CHANGES).map((name) => [kind, name])))('%s screen, %s: Continue writes nothing', async (kind, name) => {
    const s = await cut(kind)
    CHANGES[name](s)
    const reply = await mend(s)
    expect([reply.payload.reason, writes(s), s.f.calls, lockUnit(s).st]).toEqual(['changed', [], [], 'moving'])
  })

  const INSIDE = {
    'a fill': (s, id) => { s.f.record(s.kids(id)[0]).fills = [{ fillColor: '#ff0000' }] },
    'a flip': (s, id) => { s.f.record(s.kids(id)[0]).flipX = true },
    'a hidden layer': (s, id) => { s.f.record(s.kids(id)[0]).hidden = true },
    'a layer added': (s, id) => s.inside(id, 'text', { characters: 'Sign in' }),
    'a layer moved': (s, id) => { s.f.record(s.kids(id)[0]).x += 7 },
  }
  const everyEdit = ['plain', 'row', 'grid'].flatMap((kind) => Object.keys(INSIDE).map((name) => [kind, name]))

  it.each(everyEdit)('%s screen, %s inside the copy that stays: Continue and Go back write nothing (B1)', async (kind, name) => {
    const s = await cut(kind)
    const id = s.copy()
    INSIDE[name](s, id)
    expect(verdict(s)).toMatchObject({ state: 'changed', left: ['edited'], back: false })
    for (const how of [undefined, { back: true }]) {
      const reply = await mend(s, how)
      expect([reply.payload.reason, writes(s), s.copy()]).toEqual(['changed', [], id])
    }
  })

  /** The original back in its screen beside the run's copy, as a rollback of Penpot leaves them. */
  function beside() {
    const s = file('plain')
    const lock = s.lockFor([s.unit])
    const copy = s.component.instance()
    s.shape(s.screenId).appendChild(copy)
    Object.assign(copy, { x: s.shape(s.unit).x, y: s.shape(s.unit).y })
    Object.assign(lock.units[0], { copy: copy.id, st: 'moving' })
    writeLock(s.f.penpot, lock)
    return { ...s, copy: copy.id }
  }

  it.each(Object.keys(INSIDE))('an edited copy beside its original (%s) stays after MOVE_BACK, which says so', async (name) => {
    const s = beside()
    INSIDE[name](s, s.copy)
    const reply = await send(T.MOVE_BACK, { unitId: s.unit, copyId: s.copy })
    expect(reply.payload).toMatchObject({ removed: false, copyLeft: true, edited: true })
    expect(s.kids(s.screenId)).toContain(s.copy)
  })

  it('an untouched copy beside its original is removed by MOVE_BACK', async () => {
    const s = beside()
    const reply = await send(T.MOVE_BACK, { unitId: s.unit, copyId: s.copy })
    expect(reply.payload).toMatchObject({ removed: true, copyLeft: false })
  })

  it('no wait stands between a comparison and the removal it allows', () => {
    const source = (name) => readFileSync(`src/plugin/${name}.js`, 'utf8')
    const [handlers, kind] = [source('moveHandlers'), source('moveKind')]
    const sites = [
      [handlers, 'async function putBack(', 'copy.remove()'], [handlers, 'async function putBack(', 'returnMain('],
      [handlers, 'async function mend(', 'extra.remove()'], [handlers, 'async function back(', 'copy.shape.remove()'],
      [kind, 'function startBack(', 'copy.remove()'], [kind, 'function startBack(', 'returnMain('],
    ]
    for (const [text, head, write] of sites) {
      const body = text.slice(text.indexOf(head), text.indexOf('\n}\n', text.indexOf(head)))
      const at = body.indexOf(write)
      const check = body.lastIndexOf('sameInside(', at)
      expect([head, write, at > 0, check > 0, body.slice(check, at).includes('await')]).toEqual([head, write, true, true, false])
    }
    // a new removal is added to the list above
    expect([handlers, kind].map((t) => t.match(/\.remove\(\)/g).length)).toEqual([3, 2])
  })

  // a row closes up when its copy goes: that is a change
  it.each(['plain', 'grid'])('%s screen as the plugin left it: a missing copy is placed and the unit is checked', async (kind) => {
    const s = await cut(kind)
    s.shape(s.copy()).remove()
    s.f.layout()
    const reply = await send(T.MOVE_MEND, { runId: s.runId, id: s.unit })
    expect([reply.success, lockUnit(s).st, s.rel()]).toEqual([true, 'checked', s.was])
  })

  it('FR-4.3: a copy that is not laid out yet is laid out, and nothing of it is written', async () => {
    const s = await cut('row')
    Object.assign(s.shape(s.copy()), { x: 0, y: 0 })
    s.f.calls.length = 0
    expect((await send(T.MOVE_MEND, { runId: s.runId, id: s.unit })).success).toBe(true)
    expect([writes(s), s.rel(), lockUnit(s).st]).toEqual([[], s.was, 'checked'])
  })

  it('a copy beside its original is taken away, and the unit is to do', async () => {
    const s = await cut('plain')
    const copy = s.copy()
    s.shape(s.screenId).insertChild(s.kids(s.screenId).length - 1, s.shape(s.unit))
    Object.assign(s.shape(s.unit), { parentX: 20, parentY: 100 })
    s.shape(s.unit).setParentIndex(1)
    expect(verdict(s)).toMatchObject({ state: 'untouched', left: ['extra'] })
    expect((await send(T.MOVE_MEND, { runId: s.runId, id: s.unit })).success).toBe(true)
    expect([!!s.shape(copy), lockUnit(s).st]).toEqual([false, 'todo'])
  })

  it('a check that does not pass is marked, and the repair is not tried again', async () => {
    const s = await cut('plain')
    s.shape(s.copy()).remove()
    // the placed copy lands somewhere else
    s.f.penpot.waitForLayoutUpdate = async () => { if (s.copy()) s.shape(s.copy()).x += 7 }
    expect((await send(T.MOVE_MEND, { runId: s.runId, id: s.unit })).payload.reason).toBe('stays')
    expect([lockUnit(s).x, verdict(s).state]).toEqual([1, 'changed'])
    s.f.calls.length = 0
    expect((await send(T.MOVE_MEND, { runId: s.runId, id: s.unit })).payload.reason).toBe('changed')
    expect(s.f.calls).toEqual([])
  })

  it.each([['there', false], ['gone', true]])('a page opened during the wait of a repair, the copy %s: it stays, and is not marked', async (_name, gone) => {
    const s = await cut('plain')
    if (gone) s.shape(s.copy()).remove()
    s.f.penpot.waitForLayoutUpdate = async () => s.f.setActivePage(s.p2.id)
    s.f.calls.length = 0
    const reply = await send(T.MOVE_MEND, { runId: s.runId, id: s.unit })
    expect([reply.payload.reason, lockUnit(s).st, lockUnit(s).x]).toEqual(['stays', 'moving', undefined])
    expect(s.f.calls).not.toContain('component.instance')
  })

  it.each([
    ['plain', 'with its copy', () => {}],
    ['grid', 'with a hole', (s) => s.shape(s.copy()).remove()],
    ['row', 'with its copy', () => {}],
  ])('FR-3.4 Go back, %s screen %s that moved: the original is where it was, and the screen stays moved', async (kind, _name, cutting) => {
    const s = await cut(kind)
    const index = lockUnit(s).i
    cutting(s)
    shove(s, s.screenId)
    const reply = await mend(s, { back: true })
    expect(reply.success).toBe(true)
    expect([s.shape(s.unit).parent.id, s.shape(s.unit).parentIndex, s.rel(s.unit), s.copy()]).toEqual([s.screenId, index, s.was, undefined])
    if (kind === 'grid') expect(s.shape(s.unit).layoutCell).toMatchObject({ row: 1, column: 2 })
    expect(lockUnit(s)).toMatchObject({ st: 'todo', copy: null })
  })

  it('FR-3.4 Go back after a layer before it was widened in a row: the original takes its order again', async () => {
    const s = await cut('row')
    s.shape(s.before).resize(160, 40)
    s.f.layout()
    const width = s.shape(s.before).width
    resetMove()
    expect((await send(T.MOVE_MEND, { runId: s.runId, id: s.unit, back: true })).success).toBe(true)
    s.f.layout()
    expect([s.shape(s.unit).parent.id, s.shape(s.unit).parentIndex, s.rel(s.unit), s.shape(s.before).width]).toEqual([s.screenId, 1, [160, 0], width])
  })

  it.each(Object.keys(CHANGES).filter((n) => !['the screen moved', 'a layer widened'].includes(n)))('FR-3.4 Go back is refused after %s, with nothing written', async (name) => {
    const s = await cut('plain')
    CHANGES[name](s)
    const reply = await mend(s, { back: true })
    expect([reply.payload.reason, s.f.calls]).toEqual(['changed', []])
  })

  it('FR-3.4: a changed gap refuses Go back', async () => {
    const s = await cut('row')
    s.f.record(s.screenId).flex = { ...s.f.record(s.screenId).flex, rowGap: 8 }
    expect((await mend(s, { back: true })).payload.reason).toBe('changed')
  })

  it('FR-3.4: a Go back that does not pass its check says so, is marked and is not tried again', async () => {
    const s = await cut('plain')
    shove(s, s.screenId)
    s.f.penpot.waitForLayoutUpdate = async () => { s.f.record(s.unit).x += 7 }
    resetMove()
    expect((await send(T.MOVE_MEND, { runId: s.runId, id: s.unit, back: true })).payload.reason).toBe('unsure')
    expect([lockUnit(s).x, lockUnit(s).st]).toEqual([2, 'moving'])
    expect((await send(T.MOVE_MEND, { runId: s.runId, id: s.unit, back: true })).payload.reason).toBe('changed')
  })

  it('FR-2.3: a screen that was deleted: the unit is finished, and the locks go', async () => {
    const s = await cut('plain')
    const lock = readLock(s.f.penpot)
    s.shape(s.screenId).remove()
    expect(verdict(s)).toMatchObject({ state: 'finished', left: [] })
    expect((await send(T.MOVE_END, { runId: s.runId, seen: lock })).payload.cleared).toBe(true)
  })

  it.each([
    ['the screen moved', 'plain', (s) => shove(s, s.screenId)],
    ['a layer before it was widened in a row', 'row', (s) => s.shape(s.before).resize(160, 40)],
  ])('FR-4.2: after %s the next component is moved, not skipped', async (_name, kind, change) => {
    const s = file(kind)
    const { payload: { runId } } = await begin()
    change(s)
    s.f.layout()
    expect((await move(s, runId)).payload.fixed).toEqual([s.unit])
  })

  it('FR-4.2: a plain component moved by hand inside its screen is still skipped', async () => {
    const s = file('plain')
    const { payload: { runId } } = await begin()
    shove(s, s.screenId)
    s.shape(s.unit).parentX += 40
    expect((await move(s, runId)).payload.skipped).toEqual([s.unit])
  })

  it('FR-4.2: the lock after a write holds the distance and the cell as read just before it', async () => {
    const s = file('grid')
    const { payload: { runId } } = await begin()
    Object.assign(s.f.record(s.unit).layoutCell, { row: 2, column: 2 })
    s.f.layout()
    await move(s, runId)
    expect(lockUnit(s)).toMatchObject({ box: [300, 300, 120, 40, 0], cell: { row: 2, column: 2 }, i: 1 })
  })

  it('FR-1.4: a component that was in progress and is whole is checked when its run is continued', async () => {
    const s = await cut('row')
    const lock = readLock(s.f.penpot)
    // the run that wrote it is gone
    resetMove()
    expect((await begin({ resume: lock })).success).toBe(true)
    expect(lockUnit(s).st).toBe('checked')
  })

  it('FR-4.2: while another component of the screen is in progress the older place of a component stays', async () => {
    const s = file('row')
    const other = s.main(s.screenId, 'Chip')
    s.f.layout()
    approved = [{ id: s.unit, homeId: s.home }, { id: other, homeId: s.home }]
    const { payload: { runId } } = await begin()
    const was = lockUnit(s).box
    mark(s.f.penpot, other, 'moving')
    // the row pushes the component along: the place read at the start is the one its screen is compared with
    s.shape(s.before).resize(160, 40)
    s.f.layout()
    await move(s, runId)
    expect(lockUnit(s).box).toEqual(was)
  })
})
