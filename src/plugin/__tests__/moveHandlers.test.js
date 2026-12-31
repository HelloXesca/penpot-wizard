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
import { setRelocationBuilt } from '../../utils/relocationSwitch.js'

// SRS-25 §9.4: built and switched off; on for these tests
setRelocationBuilt(true)

beforeEach(() => { resetMove(); resetTurnState(); resetTouched() })
afterEach(() => { delete globalThis.penpot; vi.restoreAllMocks(); setWriteNotifier(() => {}); resetOuterUndo() })

const send = async (type, payload = {}) => dispatchClientQuery(type, { fromPanel: true, ...payload })
const begin = (over) => send(T.MOVE_BEGIN, { label: 'Before moving the design system', ...over })
function scene(options) {
  const s = moveFile(options)
  const screenId = s.screen('flex')
  const unit = s.main(screenId, 'Button / Primary')
  return { ...s, screenId, unit, component: s.componentOf(unit) }
}
const move = (s, runId, id = s.unit) => send(T.MOVE_UNIT, { runId, target: { id, type: 'layer' }, expects: s.expectsOf(id) })
const snapshot = (s) => JSON.stringify([s.screenId, s.home].map((p) => s.kids(p)))
const setRecord = (s, value) => s.f.penpot.currentFile.setSharedPluginData('penpot-ai-wizard', 'ds.move',
  JSON.stringify({ v: 1, c: s.component.id, s: s.screenId, at: Date.now(), by: 'them', ...value }))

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

  it('AC-13 (FR-5.16): a young record of another session refuses the run with "other"; an old one with "record"', async () => {
    const s = scene()
    setRecord(s)
    expect((await begin()).payload.reason).toBe('other')
    setRecord(s, { at: Date.now() - 130_000 })
    expect((await begin()).payload.reason).toBe('record')
    // Finish the move names the component of the record
    expect((await begin({ finish: s.component.id })).payload.runId).toBeTruthy()
    const r = await send(T.READ_DS, { part: 'record' })
    expect(r.payload).toMatchObject({ record: { c: s.component.id }, session: 's-me', copy: null })
  })

  it('AC-13: Remove the copy leaves the main in its screen and no copy', async () => {
    const s = scene()
    const copy = s.component.instance()
    s.shape(s.screenId).appendChild(copy)
    setRecord(s, { copy: copy.id })
    expect((await send(T.READ_DS, { part: 'record' })).payload.copy).toEqual({ id: copy.id, pageId: s.p1.id })
    const r = await send(T.MOVE_BACK, { unitId: s.unit, copyId: copy.id })
    expect(r.payload).toMatchObject({ removed: true })
    expect(s.kids(s.screenId)).toEqual([s.unit])
    expect(s.record()).toBeNull()
  })

  it('AC-13: with the main in the home only the record is cleared', async () => {
    const s = scene()
    const copy = s.component.instance()
    s.shape(s.screenId).appendChild(copy)
    s.shape(s.home).appendChild(s.shape(s.unit))
    setRecord(s, { copy: copy.id })
    const r = await send(T.MOVE_BACK, { unitId: s.unit, copyId: copy.id })
    expect(r.payload).toMatchObject({ removed: false })
    expect(s.kids(s.screenId)).toEqual([copy.id])
    expect(s.record()).toBeNull()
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

  it('AC-13: while a unit is in flight a MOVE_BACK that only clears the record is refused', async () => {
    const s = scene()
    const { payload: { runId } } = await begin()
    let answer
    s.f.penpot.waitForLayoutUpdate = async () => {
      answer ??= await send(T.MOVE_BACK, {})
      expect(s.record()).not.toBeNull()
    }
    await move(s, runId)
    expect(answer.payload.reason).toBe('busy')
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

  it('AC-13 (FR-5.16): Remove the copy says when the copy was put elsewhere, and keeps the record', async () => {
    const s = scene()
    const copy = s.component.instance()
    s.shape(s.board('Other')).appendChild(copy)
    setRecord(s, { copy: copy.id })
    const r = await send(T.MOVE_BACK, { unitId: s.unit, copyId: copy.id, remove: true })
    expect(r.payload.reason).toBe('moved')
    expect(s.shape(copy.id)).toBeTruthy()
    expect(s.record()).not.toBeNull()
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

  it('AC-13 (FR-5.16): MOVE_BACK clears only the record of the component it was asked about', async () => {
    const s = scene()
    setRecord(s, {})
    await send(T.MOVE_BACK, { componentId: 'another' })
    expect(s.record()).not.toBeNull()
    await send(T.MOVE_BACK, { componentId: s.component.id })
    expect(s.record()).toBeNull()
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
    setRecord(s)
    setRelocationBuilt(false)
    s.f.calls.length = 0
    const was = snapshot(s)
    const sentNow = [
      await begin(),
      await move(s, runId),
      await send(T.MOVE_BOARD, { runId, pageId: s.p1.id, params: { name: 'COMPONENTS' } }),
      await send(T.MOVE_BACK, { componentId: s.component.id }),
    ]
    expect(sentNow.map((r) => r.payload.reason)).toEqual(['off', 'off', 'off', 'off'])
    expect(moveRunning()).toBe(false)
    expect(snapshot(s)).toBe(was)
    expect(s.f.calls).toEqual([])
  })
})
