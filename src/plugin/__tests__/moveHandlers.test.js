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
import { interruptedText } from '../../assets/moveTexts.js'
import { setRelocationBuilt } from '../../utils/relocationSwitch.js'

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
    expect((await send(T.MOVE_MEND, { runId, id: s.unit })).payload.reason).toBe('stays')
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
    expect((await send(T.MOVE_MEND, { runId, id: unit })).payload.reason).toBe('stays')
    expect(readLock(s.f.penpot).units[0].st).toBe('moving')
    expect(s.shape(screen).grid.columns).toHaveLength(3)
  })

  it.each(['todo', 'checked'])('SRS-36 FR-3.2: mend takes a copy away although a layer was moved since, when the unit is %s', async (st) => {
    const s = scene()
    const other = s.inside(s.screenId, 'rect', { name: 'other' })
    const { payload: { runId } } = await begin()
    const copy = s.component.instance()
    s.shape(s.screenId).appendChild(copy)
    mark(s.f.penpot, s.unit, st, { copy: copy.id })
    s.f.record(other).width += 60
    expect((await send(T.MOVE_MEND, { runId, id: s.unit })).success).toBe(true)
    expect([s.kids(s.screenId).includes(copy.id), readLock(s.f.penpot).units[0].st]).toEqual([false, 'todo'])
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

// SRS-36 FR-4.7: a run left after the write of one component and before its check, then a change by hand
describe('SRS-36 FR-4.7 changes by hand before Continue', () => {
  const HOW = { plain: 'plain', flex: 'flex', row: 'flex', abs: 'flex', grid: 'grid' }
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
    if (kind === 'abs') s.shape(unit).layoutChild.absolute = true
    s.f.layout()
    approved = [{ id: unit, homeId: s.home }]
    return { ...s, screenId, unit, before, after, component: s.componentOf(unit) }
  }
  async function cut(kind) {
    const s = file(kind)
    const { payload: { runId } } = await begin()
    expect((await move(s, runId)).payload.fixed).toEqual([s.unit])
    mark(s.f.penpot, s.unit, 'moving')
    const copy = () => s.kids(s.screenId).find((id) => s.shape(id).component?.()?.id === s.component.id)
    const rel = () => [s.shape(copy()).x - s.shape(s.screenId).x, s.shape(copy()).y - s.shape(s.screenId).y]
    const was = rel()
    const all = () => [s.screenId, s.before, s.after].filter((id) => s.shape(id)).map((id) => [s.shape(id).x, s.shape(id).y, s.shape(id).width, s.shape(id).height])
    return { ...s, runId, copy, rel, was, all }
  }
  /** Continue of one unit: what the user changed is left, and the call log starts anew. */
  const mend = async (s, accept) => {
    s.f.layout()
    const untouched = s.all()
    s.f.calls.length = 0
    const reply = await send(T.MOVE_MEND, { runId: s.runId, id: s.unit, accept })
    expect(s.all()).toEqual(untouched)
    return reply
  }
  const writes = (s) => s.f.calls.filter((c) => /^(set:|shape\.)/.test(c))
  const state = (s) => readLock(s.f.penpot).units[0].st
  const verdict = (s) => verdictsOf(readLock(s.f.penpot), readDesign(s.f.penpot, readLock(s.f.penpot)), true)[s.unit]
  const shove = (s, id, dx = 500) => { s.shape(id).parentX += dx }

  it('D-E: a plain screen that moved: nothing is written to the copy', async () => {
    const s = await cut('plain')
    shove(s, s.screenId)
    expect((await mend(s)).success).toBe(true)
    expect([writes(s), s.rel(), state(s)]).toEqual([[], s.was, 'checked'])
  })

  it('D-E: the copy gone and the screen moved: it is placed at its distance from the corner', async () => {
    const s = await cut('plain')
    s.shape(s.copy()).remove()
    shove(s, s.screenId)
    expect((await mend(s)).success).toBe(true)
    expect([s.rel(), state(s)]).toEqual([s.was, 'checked'])
  })

  it('D-E and another layer moved: said first, then taken, and the copy stays where it is both times', async () => {
    const s = await cut('plain')
    shove(s, s.screenId)
    s.shape(s.after).parentX += 50
    expect((await mend(s)).payload.reason).toBe('stays')
    expect([writes(s), s.rel(), state(s)]).toEqual([[], s.was, 'moving'])
    expect((await mend(s, true)).success).toBe(true)
    expect([writes(s), s.rel(), state(s)]).toEqual([[], s.was, 'checked'])
  })

  it('FR-4.3: a copy moved inside its screen is set back, and nothing else is written', async () => {
    const s = await cut('plain')
    shove(s, s.screenId)
    s.shape(s.copy()).parentX += 40
    expect((await mend(s)).success).toBe(true)
    expect([writes(s), s.rel(), state(s)]).toEqual([['set:x', 'set:y'], s.was, 'checked'])
  })

  it('D-F: a layer before the component wider in a row: said, then taken; the copy is where the row puts it', async () => {
    const s = await cut('row')
    s.shape(s.before).resize(160, 40)
    expect((await mend(s)).payload.reason).toBe('stays')
    const said = interruptedText({ moved: 0, total: 1, faults: [{ id: s.unit, faults: verdict(s).faults, name: 'Button', screen: 'Checkout', layer: 'before', layers: verdict(s).layers }] })
    expect(said.text).toContain('before and 1 more in Checkout are not where they were before the move.')
    expect((await mend(s, true)).success).toBe(true)
    expect([writes(s), s.rel(), state(s)]).toEqual([[], [160, 0], 'checked'])
  })

  it('a flex screen moved as a whole: checked without a click to keep anything', async () => {
    const s = await cut('row')
    shove(s, s.screenId)
    expect((await mend(s)).success).toBe(true)
    expect([writes(s), s.rel(), state(s)]).toEqual([[], s.was, 'checked'])
  })

  it.each([
    ['deleted', (s) => s.shape(s.before).remove(), 0],
    ['added', (s) => s.shape(s.screenId).insertChild(s.kids(s.screenId).length, s.shape(s.inside(s.screenId, 'rect', { width: 60 }))), 160],
  ])('a flex row with a layer before %s: one click keeps what moved', async (_name, change, x) => {
    const s = await cut('row')
    change(s)
    expect((await mend(s, true)).success).toBe(true)
    expect([writes(s), s.rel()[0], state(s)]).toEqual([[], x, 'checked'])
  })

  it('a grid screen moved: checked; a copy gone too: placed in its cell', async () => {
    const s = await cut('grid')
    shove(s, s.screenId)
    expect((await mend(s)).success).toBe(true)
    expect([writes(s), state(s)]).toEqual([[], 'checked'])
    mark(s.f.penpot, s.unit, 'moving')
    s.shape(s.copy()).remove()
    shove(s, s.screenId)
    expect((await mend(s)).success).toBe(true)
    expect(s.shape(s.copy()).layoutCell).toMatchObject({ row: 1, column: 2 })
    expect(s.rel()).toEqual(s.was)
  })

  it('FR-3.2: a copy in another cell is said, and kept only with the click that was told', async () => {
    const s = await cut('grid')
    s.f.record(s.copy()).layoutCell = { row: 2, column: 2, rowSpan: 1, columnSpan: 1 }
    expect((await mend(s)).payload.reason).toBe('stays')
    expect([verdict(s).faults, state(s)]).toEqual([['slot'], 'moving'])
    expect((await mend(s, true)).success).toBe(true)
    expect(s.shape(s.copy()).layoutCell).toMatchObject({ row: 2, column: 2 })
    expect(readLock(s.f.penpot).units[0]).toMatchObject({ st: 'checked', cell: { row: 2, column: 2 } })
  })

  it('FR-3.2: a copy in another order of its screen is kept, with its new order in the lock', async () => {
    const s = await cut('flex')
    s.shape(s.copy()).setParentIndex(0)
    expect((await mend(s)).payload.reason).toBe('stays')
    expect((await mend(s, true)).success).toBe(true)
    expect(readLock(s.f.penpot).units[0]).toMatchObject({ st: 'checked', i: 0 })
  })

  it.each([
    ['moved with the board around it', (s, wrap) => { s.shape(wrap).appendChild(s.shape(s.screenId)); shove(s, wrap) }],
    ['moved into another board', (s, wrap) => { shove(s, s.screenId, 2000); s.shape(wrap).appendChild(s.shape(s.screenId)) }],
  ])('a screen %s: checked', async (_name, change) => {
    const s = await cut('plain')
    change(s, s.board('Wrap', { x: 2000, width: 900, height: 900 }))
    expect((await mend(s)).success).toBe(true)
    expect([writes(s), s.rel(), state(s)]).toEqual([[], s.was, 'checked'])
  })

  it('a plain screen resized: a copy inside is not written; a missing one is placed at its distance', async () => {
    const s = await cut('plain')
    s.shape(s.screenId).resize(900, 700)
    s.shape(s.copy()).parentX += 200
    expect((await mend(s)).success).toBe(true)
    expect([writes(s), s.rel(), state(s)]).toEqual([[], [s.was[0] + 200, s.was[1]], 'checked'])
    mark(s.f.penpot, s.unit, 'moving')
    s.shape(s.copy()).remove()
    expect((await mend(s)).success).toBe(true)
    expect(s.rel()).toEqual(s.was)
  })

  it('a plain screen made so small that the kept place is outside it: the copy is not written, the question stays', async () => {
    const s = await cut('plain')
    s.shape(s.screenId).resize(100, 600)
    expect((await mend(s, true)).payload.reason).toBe('stays')
    expect([writes(s), s.rel(), state(s), verdict(s).faults]).toEqual([[], s.was, 'moving', ['misplaced']])
    // nor is it pulled to a kept place that is outside too
    s.shape(s.copy()).parentX += 300
    expect((await mend(s)).payload.reason).toBe('stays')
    expect(writes(s)).toEqual([])
  })

  it('an absolute child of a flex screen: the screen moved, checked; 40 px off, set back', async () => {
    const s = await cut('abs')
    shove(s, s.screenId)
    expect((await mend(s)).success).toBe(true)
    expect([writes(s), s.rel()]).toEqual([[], s.was])
    mark(s.f.penpot, s.unit, 'moving')
    s.shape(s.copy()).parentX += 40
    expect((await mend(s)).success).toBe(true)
    expect([s.rel(), state(s)]).toEqual([s.was, 'checked'])
  })

  it('FR-2.3: a screen that was deleted: whole, and the locks go', async () => {
    const s = await cut('plain')
    const lock = readLock(s.f.penpot)
    s.shape(s.screenId).remove()
    expect(verdict(s)).toMatchObject({ state: 'whole', faults: [] })
    expect((await send(T.MOVE_END, { runId: s.runId, seen: lock })).payload.cleared).toBe(true)
  })

  it.each([['there', false], ['gone', true]])('a page opened during the wait of a repair, the copy %s: it stays, and nothing throws', async (_name, gone) => {
    const s = await cut('plain')
    if (gone) s.shape(s.copy()).remove()
    s.f.penpot.waitForLayoutUpdate = async () => s.f.setActivePage(s.p2.id)
    s.f.calls.length = 0
    const reply = await send(T.MOVE_MEND, { runId: s.runId, id: s.unit })
    expect([reply.payload.reason, state(s)]).toEqual(['stays', 'moving'])
    expect(s.f.calls).not.toContain('component.instance')
  })

  it('a copy of the user beside a main that stays in its screen is not held against the repair', async () => {
    const s = await cut('plain')
    const ours = s.copy()
    s.shape(s.screenId).appendChild(s.shape(s.unit))
    // back at its old place in the screen
    Object.assign(s.shape(s.unit), { parentX: 20, parentY: 100 })
    const theirs = s.component.instance()
    s.shape(s.screenId).appendChild(theirs)
    expect((await send(T.MOVE_MEND, { runId: s.runId, id: s.unit })).success).toBe(true)
    expect([!!s.shape(ours), !!s.shape(theirs.id), state(s)]).toEqual([false, true, 'todo'])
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

  it('FR-4.2: the lock after a write holds the distance, `in` and the cell as read just before it', async () => {
    const s = file('grid')
    const { payload: { runId } } = await begin()
    Object.assign(s.f.record(s.unit).layoutCell, { row: 2, column: 2 })
    s.f.layout()
    await move(s, runId)
    expect(readLock(s.f.penpot).units[0]).toMatchObject({ box: [300, 300, 120, 40], in: true, cell: { row: 2, column: 2 }, i: 1 })
  })

  it('FR-1.4: a component that was in progress and is whole is checked when its run is continued', async () => {
    const s = await cut('row')
    const lock = readLock(s.f.penpot)
    // the run that wrote it is gone
    resetMove()
    expect((await begin({ resume: lock })).success).toBe(true)
    expect(state(s)).toBe('checked')
  })

  it('FR-4.2: while another component of the screen is in progress the older place of a component stays', async () => {
    const s = file('row')
    const other = s.main(s.screenId, 'Chip')
    s.f.layout()
    approved = [{ id: s.unit, homeId: s.home }, { id: other, homeId: s.home }]
    const { payload: { runId } } = await begin()
    const was = readLock(s.f.penpot).units[0].box
    mark(s.f.penpot, other, 'moving')
    // the row pushes the component along: the place read at the start is the one its screen is compared with
    s.shape(s.before).resize(160, 40)
    s.f.layout()
    await move(s, runId)
    expect(readLock(s.f.penpot).units[0].box).toEqual(was)
  })
})
