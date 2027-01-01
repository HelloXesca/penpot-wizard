// SRS-25 part 3: the store of a move on the plugin's own handlers and a fake file.
import './beautyMemoryStorage'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  $dsMove, makePlan, approve, startRun, stopRun, toggleUnit, continueMove, ignoreMove, goBack, closeNotice,
  restoreVersion, checkLock, planForAgent, putBack, takeWayOut, cancelPlan, __setDsMoveTransport, resetDsMoveStoreForTests,
} from '../dsMoveStore.js'
import { $dsHome, readHome, __setDsHomeTransport, resetDsHomeStoreForTests } from '../dsHomeStore.js'
import { $dsAudit, runAudit, __setDsAuditTransport, resetDsAuditStoreForTests } from '../dsAuditStore.js'
import { placeKind, storedOf } from '../../utils/dsHome.js'
import { $fix, $moveRunning, refusalOf, runFix } from '../fixStore.js'
import { $streamingMessage } from '../streamingMessageStore.js'
import { dispatchClientQuery } from '../../plugin/dispatch.js'
import { resetMove } from '../../plugin/moveHandlers.js'
import { beginTurn, resetTurnState } from '../../plugin/api10/turnState.js'
import { ClientQueryType as T, PluginMessageType } from '../../types/types.js'
import { resultText } from '../../utils/dsMove.js'
import { endedRuns, readBrowserLock } from '../../utils/moveLockStorage.js'
import { mark, readLock, writeLock } from '../../plugin/moveLockFile.js'
import { moveFile } from '../../plugin/__tests__/moveFixtures.js'
import { setRelocationBuilt } from '../../utils/relocationSwitch.js'

// SRS-25 §9.4: built and switched off; on for these tests
setRelocationBuilt(true)

let calls
let hook
const post = (type, payload = {}) => window.dispatchEvent(new MessageEvent('message', { data: { type, payload } }))
const sent = (type) => calls.filter((c) => c.type === type)
const moves = () => calls.filter((c) => /^MOVE_/.test(c.type))
const state = () => $dsMove.get()
const text = () => resultText(state())

beforeEach(() => {
  localStorage.clear()
  calls = []
  hook = async () => {}
  resetDsMoveStoreForTests()
  resetDsHomeStoreForTests()
  resetMove()
  resetTurnState()
})
afterEach(() => {
  resetDsMoveStoreForTests()
  resetDsHomeStoreForTests()
  $streamingMessage.set(null)
  $fix.set({ running: null, preview: null, result: null })
  delete globalThis.penpot
  vi.restoreAllMocks()
})

/** A file with a home board and `names` as mains in one screen. */
function scene(names = ['Button / A', 'Button / B', 'Chip / C'], options) {
  const s = moveFile(options)
  // the home is this board by the user's choice: with few units the default would name another
  s.f.penpot.currentFile.setSharedPluginData('penpot-ai-wizard', 'ds.home',
    JSON.stringify({ v: 1, home: { pageId: s.p1.id, boardId: s.home } }))
  const screenId = s.screen('flex')
  const units = names.map((n) => s.main(screenId, n))
  const transport = async (type, payload) => {
    calls.push({ type, payload })
    const reply = await dispatchClientQuery(type, payload)
    await hook(type, payload, reply)
    return reply
  }
  __setDsMoveTransport(transport)
  __setDsHomeTransport(transport)
  const inHome = () => units.filter((id) => s.shape(id).parent.id === s.home)
  const copies = (id) => s.kids(screenId).filter((k) => k !== id && !s.shape(k).isComponentMainInstance())
  return { ...s, screenId, units, inHome, copies }
}
const planned = async (names, options) => {
  const s = scene(names, options)
  await makePlan()
  return s
}
const run = async () => {
  approve()
  await startRun()
}
const fileOf = (s) => JSON.stringify([s.screenId, s.home].map((id) => s.kids(id)))
/** The state an interrupted move leaves in one step: a copy beside its main, and the lock. */
const halfDone = (s, { by = 's-me', at = Date.now(), ids = [s.units[0]] } = {}) => {
  const lock = s.lockFor(ids)
  const [id] = ids
  const component = s.componentOf(id)
  const copy = component.instance()
  s.shape(s.screenId).appendChild(copy)
  Object.assign(lock.units[0], { copy: copy.id, st: 'moving' })
  writeLock(s.f.penpot, { ...lock, by, at })
  return { id, copy: copy.id, component }
}

describe('dsMoveStore: the plan', () => {
  it('AC-11: making a plan leaves the file unchanged', async () => {
    const s = scene()
    const was = fileOf(s)
    s.f.calls.length = 0
    await makePlan()
    expect(state().state).toBe('planned')
    expect(state().plan.units.map((u) => u.name)).toEqual(['Button / A', 'Button / B', 'Chip / C'])
    expect(fileOf(s)).toBe(was)
    expect(s.f.calls).toEqual([])
    expect(moves()).toEqual([])
  })

  it('AC-11: a page that cannot be read gives the text and no plan', async () => {
    const s = scene()
    const bad = s.board('Old', {}, s.p2.id)
    Object.defineProperty(s.f.record(bad), 'interactions', { get() { throw new Error('gone') } })
    await makePlan()
    expect(state()).toMatchObject({ state: 'idle', plan: null, notice: { text: 'Could not read page Page 2, so nothing can be moved yet.' } })
  })

  it('AC-11 (FR-5.4): without approve() no MOVE message is sent; a tool result, a chat "yes" and a script are not an approval', async () => {
    await planned()
    await startRun()
    post(PluginMessageType.PROJECT_WRITE, {})
    $streamingMessage.set({ isStreaming: false, content: 'yes' })
    await startRun()
    expect(moves()).toEqual([])
    expect(state().state).toBe('planned')
  })
})

describe('dsMoveStore: the run', () => {
  it('AC-13: the approved units are moved after a saved version, one message each', async () => {
    const s = await planned()
    toggleUnit(s.units[2])
    await run()
    expect(s.inHome()).toEqual(s.units.slice(0, 2))
    expect(sent(T.MOVE_UNIT)).toHaveLength(2)
    expect(moves().map((c) => c.type)).toEqual([T.MOVE_BEGIN, T.MOVE_UNIT, T.MOVE_UNIT, T.MOVE_END])
    expect(state()).toMatchObject({ state: 'done', version: { label: 'Before moving the design system' } })
    expect(text()).toBe('2 components moved. All copies in this file are still linked. A version from before the move is saved.')
    expect($moveRunning.get()).toBe(false)
    // the family lands beside its mate
    expect(sent(T.MOVE_UNIT)[1].payload.expects.mates).toEqual([s.units[0]])
  })

  it('AC-13: Stop ends the run after the unit in flight; the rest is not sent', async () => {
    const s = await planned()
    hook = async (type) => { if (type === T.MOVE_UNIT) stopRun() }
    await run()
    expect(sent(T.MOVE_UNIT)).toHaveLength(1)
    expect(s.inHome()).toEqual([s.units[0]])
    expect(text()).toBe('Stopped. 1 of 3 moved.')
  })

  it('AC-13: on one page no stop leaves a half-done unit', async () => {
    const names = Array.from({ length: 12 }, (_, i) => `Item / ${String(i).padStart(2, '0')}`)
    for (let stopAt = 1; stopAt <= 15; stopAt += 1) {
      resetDsMoveStoreForTests()
      resetDsHomeStoreForTests()
      resetMove()
      const s = await planned(names)
      let n = 0
      hook = async (type) => { if (/^MOVE_/.test(type) && ++n === stopAt) stopRun() }
      await run()
      for (const id of s.units) {
        const home = s.shape(id).parent.id === s.home
        const copies = s.kids(s.screenId).filter((k) => !s.shape(k).isComponentMainInstance() && s.shape(k).component().id === s.componentOf(id).id)
        expect(copies.length, `stop at ${stopAt}`).toBe(home ? 1 : 0)
      }
      expect(s.record(), `stop at ${stopAt}`).toBeNull()
    }
  })

  it('AC-13 (FR-5.10): another page opened by the user pauses the run; the page the run asked for does not', async () => {
    const s = await planned()
    hook = async (type) => { if (type === T.MOVE_UNIT && sent(T.MOVE_UNIT).length === 1) post(PluginMessageType.PAGE_CHANGE, { pageId: s.p2.id }) }
    await run()
    expect(text()).toBe('Paused: you opened another page. 1 of 3 moved.')
    expect(sent(T.OPEN_PAGE)).toEqual([])

    resetDsMoveStoreForTests()
    resetDsHomeStoreForTests()
    resetMove()
    calls = []
    const other = scene()
    other.f.setActivePage(other.p2.id)
    hook = async (type, payload) => { if (type === T.OPEN_PAGE) post(PluginMessageType.PAGE_CHANGE, { pageId: payload.pageId }) }
    await makePlan()
    await run()
    expect(state().state).toBe('done')
    expect(sent(T.OPEN_PAGE).map((c) => c.payload.pageId)).toEqual([other.p1.id, other.p2.id])
    expect(other.f.activePageId()).toBe(other.p2.id)
  })

  it('AC-13: a turn that starts stops the run before the next unit', async () => {
    const s = await planned()
    hook = async (type) => { if (type === T.MOVE_UNIT) $streamingMessage.set({ isStreaming: true }) }
    await run()
    expect(sent(T.MOVE_UNIT)).toHaveLength(1)
    expect(s.inHome()).toEqual([s.units[0]])
    expect(text()).toBe('Stopped: the agent started working. 1 of 3 moved.')
  })

  it('AC-13: a fix that runs keeps the run from starting, and a run keeps a fix from starting', async () => {
    await planned()
    $fix.set({ running: 'x', preview: null, result: null })
    await run()
    expect(moves()).toEqual([])
    expect(state().notice.text).toBe('A move cannot start while a fix is running.')
    $fix.set({ running: null, preview: null, result: null })
    let refusal
    let said
    hook = async (type) => {
      if (type !== T.MOVE_UNIT) return
      refusal = refusalOf({ pageId: null })
      said = await runFix({ pageId: null, kind: 'x', targets: [] })
    }
    await run()
    expect(refusal).toBe('move')
    expect(said).toBe('Wait for the move to finish')
  })

  it('AC-13: a unit changed after the plan is skipped and named in the result', async () => {
    const s = await planned()
    s.f.record(s.units[1]).blocked = true
    await run()
    expect(s.inHome()).toEqual([s.units[0], s.units[2]])
    expect(text()).toBe('2 of 3 moved. 1 changed since the plan and was skipped: Button / B.')
  })

  it('AC-13: a failure stops the run; units already moved stay moved', async () => {
    const s = await planned()
    s.f.control.ignore = (name, id) => name === 'appendChild' && id === s.units[1] && s.shape(id).parent.id === s.screenId
    await run()
    expect(sent(T.MOVE_UNIT)).toHaveLength(2)
    expect(s.inHome()).toEqual([s.units[0]])
    expect(text()).toBe('Stopped at Button / B. Penpot did not apply the move, so it is back where it was. 1 of 3 moved.')
  })

  const takeBack = async (s, id) => {
    // Penpot takes the move back and leaves the copy
    s.shape(s.screenId).appendChild(s.shape(id))
    post(PluginMessageType.FILE_CHANGE, { event: 'contentrollback' })
    await new Promise((r) => setTimeout(r, 0))
  }
  const copiesOfFirst = (s) => s.copies(s.units[0]).filter((k) => s.shape(k).component().id === s.componentOf(s.units[0]).id)

  it('AC-13: contentrollback after a unit removes its copy and stops with the Failed text', async () => {
    const s = await planned()
    hook = async (type) => { if (type === T.MOVE_UNIT && sent(T.MOVE_UNIT).length === 2) await takeBack(s, s.units[0]) }
    await run()
    expect(sent(T.MOVE_BACK)).toHaveLength(1)
    expect(copiesOfFirst(s)).toEqual([])
    expect(state().state).toBe('failed')
    expect(text()).toBe('Stopped at Button / A. Penpot did not apply the move, so it is back where it was. 1 of 3 moved.')
    expect(sent(T.MOVE_UNIT)).toHaveLength(2)
  })

  it('AC-13: contentrollback within 10 s of the last unit counts too, later it does not', async () => {
    let now = 5_000_000
    vi.spyOn(Date, 'now').mockImplementation(() => now)
    const s = await planned(['Button / A'])
    await run()
    now += 4000
    await takeBack(s, s.units[0])
    expect(copiesOfFirst(s)).toEqual([])
    expect(text()).toBe('Stopped at Button / A. Penpot did not apply the move, so it is back where it was. 0 of 1 moved.')
    calls = []
    now += 7000
    await takeBack(s, s.units[0])
    expect(moves()).toEqual([])
  })

  it('AC-13: Continue makes a new plan of what is left and needs a new approval', async () => {
    const s = await planned()
    hook = async (type) => { if (type === T.MOVE_UNIT) stopRun() }
    await run()
    hook = async () => {}
    await makePlan()
    expect(state()).toMatchObject({ state: 'planned', approvedId: null })
    expect(state().plan.units.map((u) => u.id)).toEqual(s.units.slice(1))
    await startRun()
    expect(sent(T.MOVE_UNIT)).toHaveLength(1)
  })

  it('AC-13 (FR-5.9): Restore sends the version of this run', async () => {
    const s = await planned()
    await restoreVersion()
    expect(sent(T.RESTORE_VERSION)).toEqual([])
    await run()
    const { version } = state()
    await restoreVersion()
    expect(sent(T.RESTORE_VERSION)[0].payload).toMatchObject({ createdAt: version.createdAt, label: version.label })
    expect(s.f.calls).toContain('version.restore')
    expect(state()).toMatchObject({ state: 'idle', notice: { kind: 'restored', text: 'The version from before the move is restored.' } })
  })

  it('AC-13, SRS-34 FR-8.2 (part 6.16, both switches on): screens built after the approval: the move asks again', async () => {
    const s = await planned()
    approve()
    expect(state().state).toBe('approved')
    // build-screens runs inside a turn of the agent and adds its boards to the page
    $streamingMessage.set({ isStreaming: true })
    s.board('Login', { x: 4000, width: 390, height: 844 })
    s.board('Home', { x: 4450, width: 390, height: 844 })
    $streamingMessage.set(null)
    await startRun()
    expect(sent(T.MOVE_UNIT)).toEqual([])
    expect(state()).toMatchObject({ state: 'planned', approvedId: null })
  })

  it('D-5.3-5: a missing home board is created on its page before the first unit', async () => {
    const s = scene()
    s.f.penpot.currentFile.setSharedPluginData('penpot-ai-wizard', 'ds.home', JSON.stringify({ v: 1, home: 'default' }))
    s.f.penpot.currentFile.pages[0].name = 'Design system'
    s.shape(s.home).name = 'Forms'
    s.f.shapeOn(s.p1.id, 'rect', { x: -500, y: 0, width: 10, height: 10 })
    await makePlan()
    expect(state().plan.create).toEqual([{ pageId: s.p1.id, pageName: 'Design system', name: 'COMPONENTS' }])
    await run()
    expect(sent(T.MOVE_BOARD)).toHaveLength(1)
    const board = s.f.penpot.currentPage.findShapes({ name: 'COMPONENTS' })[0]
    expect(s.kids(board.id)).toEqual(expect.arrayContaining(s.units))
    expect(board.x + board.width).toBeLessThan(-500)
    expect(state().state).toBe('done')
  })
})

const INTERRUPTED = 'A move was interrupted.'
const ownCopies = (s, id) => s.kids(s.screenId).filter((k) => k !== id && s.shape(k).component?.()?.id === s.componentOf(id).id)
const locks = (s) => [readLock(s.f.penpot), readBrowserLock(s.f.penpot.currentFile.id)]

/** A run of `names` that the reload stopped after the first unit: its copy is gone, the others are as they were. */
async function copyMissing(names) {
  const s = await planned(names)
  let lock
  hook = async (type) => {
    if (type !== T.MOVE_UNIT) return
    lock ??= readLock(s.f.penpot)
    stopRun()
  }
  await run()
  hook = async () => {}
  const [copy] = ownCopies(s, s.units[0])
  s.shape(copy).remove()
  lock.units[0].st = 'moving'
  writeLock(s.f.penpot, lock)
  localStorage.clear()
  calls = []
  return s
}

describe('dsMoveStore: the locks and the question (SRS-36)', () => {
  it('SRS-36 FR-1.1, FR-1.4: during a run both locks are there, at its end neither is', async () => {
    const s = await planned()
    let during
    hook = async (type) => { if (type === T.MOVE_UNIT) during ??= locks(s).map((l) => l.units.map((u) => u.st)) }
    await run()
    // read after the plugin answered and before the panel took the answer
    expect(during).toEqual([['checked', 'todo', 'todo'], ['moving', 'todo', 'todo']])
    expect(locks(s)).toEqual([null, null])
    expect(endedRuns()).toHaveLength(1)
  })

  it('SRS-36 FR-3.1: the question comes before a plan, and no run starts', async () => {
    const s = scene()
    halfDone(s)
    await makePlan()
    expect(state()).toMatchObject({ state: 'idle', plan: null })
    expect(state().notice).toMatchObject({
      kind: 'interrupted', stays: 'Ignore changes nothing: the extra copy of Button / A stays in Checkout.',
      text: `${INTERRUPTED} 0 of 1 components were moved. Checkout has an extra copy of Button / A.`,
    })
    expect(moves()).toEqual([])
  })

  it('SRS-36 FR-3.1: a question that comes after the approval keeps the run from starting', async () => {
    const s = await planned()
    approve()
    halfDone(s)
    await startRun()
    expect(sent(T.MOVE_BEGIN)).toEqual([])
    expect(state()).toMatchObject({ state: 'planned', notice: { kind: 'interrupted' } })
  })

  it('SRS-36 FR-3.2: Continue with nothing missing saves a version, moves the main and leaves one copy', async () => {
    const s = scene()
    const { id } = halfDone(s)
    await checkLock()
    s.f.calls.length = 0
    await continueMove()
    expect(s.f.calls).toContain('file.saveVersion')
    expect(s.shape(id).parent.id).toBe(s.home)
    expect(ownCopies(s, id)).toHaveLength(1)
    expect(locks(s)).toEqual([null, null])
    expect(state().notice).toBeNull()
    expect(text()).toBe('1 of 1 components moved.')
  })

  it('SRS-36 FR-3.2: Continue places a missing copy again, moves the rest and says what is back', async () => {
    const s = await copyMissing(['Button / A', 'Button / B'])
    await checkLock()
    expect(state().notice).toMatchObject({
      text: `${INTERRUPTED} 0 of 2 components were moved. Button / A in Checkout is missing from its screen.`,
      stays: 'Ignore changes nothing: Button / A stays missing in Checkout. Its original is in COMPONENTS.',
    })
    await continueMove()
    expect(ownCopies(s, s.units[0])).toHaveLength(1)
    expect(s.inHome()).toEqual(s.units)
    expect(text()).toBe('2 of 2 components moved. Button / A in Checkout is back.')
    expect(locks(s)).toEqual([null, null])
  })

  it('SRS-36 FR-3.2: with only a copy to place, Continue runs without a unit to move', async () => {
    const s = await copyMissing(['Button / A'])
    await checkLock()
    await continueMove()
    expect(sent(T.MOVE_UNIT)).toEqual([])
    expect(ownCopies(s, s.units[0])).toHaveLength(1)
    expect(text()).toBe('1 of 1 components moved. Button / A in Checkout is back.')
  })

  it('SRS-36 FR-3.2: a component changed since the approval is left out and named', async () => {
    const s = await copyMissing(['Button / A', 'Button / B', 'Chip / C'])
    s.componentOf(s.units[1]).name = 'Other'
    await checkLock()
    await continueMove()
    expect(s.inHome()).toEqual([s.units[0], s.units[2]])
    expect(text()).toBe('2 of 3 components moved. Button / A in Checkout is back. Left out, changed since the plan: Button / Other.')
  })

  it('SRS-36 FR-3.2: when all that is left has changed, an ordinary plan with its own approval is made', async () => {
    const s = scene(['Button / A', 'Button / B'])
    const lock = s.lockFor(s.units)
    lock.units[0].st = 'checked'
    s.shape(s.home).appendChild(s.shape(s.units[0]))
    s.shape(s.screenId).appendChild(s.componentOf(s.units[0]).instance())
    writeLock(s.f.penpot, lock)
    await s.f.penpot.waitForLayoutUpdate()
    s.componentOf(s.units[1]).name = 'Other'
    await checkLock()
    await continueMove()
    expect(state()).toMatchObject({ state: 'planned', approvedId: null, notice: null })
    expect(state().plan.units.map((u) => u.id)).toEqual([s.units[1]])
    expect(moves().map((c) => c.type)).toEqual([T.MOVE_END])
  })

  it('SRS-36 FR-3.2: a Continue that is refused keeps the question, says why and leaves no hidden plan', async () => {
    const s = scene()
    halfDone(s)
    await checkLock()
    hook = async (type, _payload, reply) => {
      if (type === T.MOVE_BEGIN) Object.assign(reply, { success: false, payload: { reason: 'save' } })
    }
    await continueMove()
    expect(state()).toMatchObject({ state: 'idle', plan: null })
    expect(state().notice).toMatchObject({ kind: 'interrupted', why: 'The move could not be made safe, so nothing was moved.' })
  })

  it('SRS-36 FR-3.2: a Continue that cannot read the pages keeps the question and no plan', async () => {
    const s = scene()
    halfDone(s)
    await checkLock()
    hook = async (type, payload, reply) => {
      if (type === T.READ_DS && payload.part === 'copies') reply.payload = { ...reply.payload, failed: { pageName: 'Screens' } }
    }
    await continueMove()
    expect(state()).toMatchObject({ state: 'idle', plan: null })
    expect(state().notice).toMatchObject({ kind: 'interrupted', why: 'Could not read page Screens, so nothing can be moved yet.' })
    expect(sent(T.MOVE_BEGIN)).toEqual([])
  })

  it.each([['nothing missing', false], ['something missing', true]])('SRS-36 FR-3.3: Ignore with %s changes nothing and removes both locks', async (_name, gone) => {
    const s = gone ? await copyMissing(['Button / A']) : scene()
    if (!gone) halfDone(s)
    const lock = readLock(s.f.penpot)
    await checkLock()
    const was = fileOf(s)
    await ignoreMove()
    expect(fileOf(s)).toBe(was)
    expect(locks(s)).toEqual([null, null])
    expect(state().notice?.text ?? null).toBe(gone ? 'Button / A stays missing in Checkout.' : null)
    // FR-1.5: undo brings the lock back: it asks while something is half done, and goes without a question otherwise
    writeLock(s.f.penpot, lock)
    expect(await checkLock()).toBe(true)
  })

  it.each([['nothing missing', false], ['something missing', true]])('SRS-36 FR-3.4: Go back with %s restores the version from before the move', async (_name, gone) => {
    const s = gone ? await copyMissing(['Button / A']) : scene()
    if (!gone) {
      s.f.addVersion('before')
      halfDone(s)
      const lock = readLock(s.f.penpot)
      writeLock(s.f.penpot, { ...lock, ver: { createdAt: s.f.versionsRaw[0].createdAt.toISOString(), label: 'before' } })
    }
    await checkLock()
    const { ver } = readLock(s.f.penpot)
    await goBack()
    expect(sent(T.RESTORE_VERSION)[0].payload).toMatchObject({ createdAt: ver.createdAt, label: ver.label })
    expect(state().notice).toMatchObject({ kind: 'restored' })
    expect(readBrowserLock(s.f.penpot.currentFile.id)).toBeNull()
    expect(endedRuns().length).toBeGreaterThan(0)
  })

  it('SRS-36 FR-3.5: an agent gets no plan and cannot answer', async () => {
    const s = scene()
    halfDone(s)
    expect(await planForAgent()).toBeNull()
    expect(state().notice.kind).toBe('interrupted')
    expect(moves()).toEqual([])
    expect(readLock(s.f.penpot)).not.toBeNull()
  })

  it('SRS-36 FR-2.4: a young lock of another session shows "Someone else..." and starts nothing', async () => {
    const s = scene()
    halfDone(s, { by: 'them' })
    await makePlan()
    expect(state()).toMatchObject({ state: 'idle', notice: { kind: 'other', text: 'Someone else is moving components in this file. Wait until they finish.' } })
    await continueMove()
    await ignoreMove()
    await goBack()
    expect(moves()).toEqual([])
    expect(readLock(s.f.penpot)).not.toBeNull()
  })

  it('SRS-36 FR-3.1: closing the notice keeps the lock, and it returns the next time', async () => {
    const s = scene()
    halfDone(s)
    await checkLock()
    closeNotice()
    expect(state().notice).toBeNull()
    expect(s.record()).not.toBeNull()
    await checkLock()
    expect(state().notice.kind).toBe('interrupted')
  })

  it('SRS-36 FR-2.3: a move that is finished, or never began, asks nothing', async () => {
    const s = scene()
    const { id } = halfDone(s)
    s.shape(s.home).appendChild(s.shape(id))
    await s.f.penpot.waitForLayoutUpdate()
    expect(await checkLock()).toBe(false)
    s.lockFor([s.units[1]], 'move-2')
    mark(s.f.penpot, s.units[1], 'moving')
    expect(await checkLock()).toBe(false)
    expect(state().notice).toBeNull()
    expect(locks(s)).toEqual([null, null])
  })

  it('finding 2: a copy the user added of a component not moved yet is not taken for the run\'s', async () => {
    const s = scene(['Button / A', 'Button / B'])
    const lock = s.lockFor(s.units)
    lock.units[0].st = 'checked'
    s.shape(s.home).appendChild(s.shape(s.units[0]))
    s.shape(s.screenId).appendChild(s.componentOf(s.units[0]).instance())
    writeLock(s.f.penpot, lock)
    const mine = s.componentOf(s.units[1]).instance()
    s.shape(s.screenId).appendChild(mine)
    await s.f.penpot.waitForLayoutUpdate()
    await checkLock()
    expect(state().notice.text).not.toContain('extra copy')
    await continueMove()
    expect(s.kids(s.screenId)).toContain(mine.id)
  })

  it.each([['Ignore', ignoreMove], ['Continue', continueMove], ['Go back', goBack]])('finding 3: %s on a question that no longer stands does nothing', async (_name, answer) => {
    const s = scene()
    halfDone(s)
    await checkLock()
    // meanwhile a colleague has a move of their own under way
    const other = s.lockFor([s.units[1]], 'move-9999')
    other.units[0].st = 'moving'
    writeLock(s.f.penpot, { ...other, by: 'them' })
    calls = []
    await answer()
    expect(moves()).toEqual([])
    expect(sent(T.RESTORE_VERSION)).toEqual([])
    expect(readLock(s.f.penpot).run).toBe('move-9999')
    expect(state().notice.kind).toBe('other')
    // nor does the plugin clear a lock that is not the one named
    await dispatchClientQuery(T.MOVE_END, { runId: 'move-1', clear: true, fromPanel: true })
    expect(readLock(s.f.penpot).run).toBe('move-9999')
  })

  it('finding 6: the browser lock keeps the home of a unit that moves', async () => {
    const s = await planned()
    let during
    hook = async (type, _payload, reply) => {
      // as when the run itself makes the board: the lock starts without it
      if (type === T.MOVE_BEGIN) reply.payload.lock.units.forEach((u) => { u.h = null })
      if (type === T.MOVE_UNIT) during ??= readBrowserLock(s.f.penpot.currentFile.id).units[0].h
    }
    await run()
    expect(during).toBe(s.home)
  })

  it('finding 7: Continue does not move into a home that was not approved', async () => {
    const s = scene(['Button / A', 'Button / B'])
    const lock = s.lockFor(s.units)
    lock.units[0].st = 'checked'
    s.shape(s.home).appendChild(s.shape(s.units[0]))
    s.shape(s.screenId).appendChild(s.componentOf(s.units[0]).instance())
    writeLock(s.f.penpot, lock)
    await s.f.penpot.waitForLayoutUpdate()
    const other = s.board('OTHER', { x: 5000, y: 5000, width: 900, height: 900 })
    s.f.penpot.currentFile.setSharedPluginData('penpot-ai-wizard', 'ds.home', JSON.stringify({ v: 1, home: { pageId: s.p1.id, boardId: other } }))
    await checkLock()
    await continueMove()
    expect(sent(T.MOVE_UNIT)).toEqual([])
    expect(s.shape(s.units[1]).parent.id).toBe(s.screenId)
    expect(state()).toMatchObject({ state: 'planned', approvedId: null })
  })

  it('finding 8: a restore that fails keeps the locks and is not called done', async () => {
    const s = await copyMissing(['Button / A'])
    const version = { label: 'v', createdAt: new Date(5), createdBy: null, isAutosave: false, restore: () => Promise.reject(new Error('no')) }
    s.f.penpot.currentFile.findVersions = async () => [version]
    writeLock(s.f.penpot, { ...readLock(s.f.penpot), ver: { createdAt: new Date(5).toISOString(), label: 'v' } })
    await checkLock()
    await goBack()
    expect(state().notice).toMatchObject({ kind: 'interrupted', why: "The version could not be restored. Restore it in Penpot's version history." })
    expect(endedRuns()).toEqual([])
    expect(await checkLock()).toBe(true)
  })

  it('finding 9: a read that keeps failing says so and starts nothing; one that fails once is tried again', async () => {
    const s = await copyMissing(['Button / A'])
    let fail = 1
    hook = async (type, payload) => { if (type === T.READ_DS && payload.part === 'lock' && fail-- > 0) throw new Error('x') }
    expect(await checkLock()).toBe(true)
    expect(state().notice.kind).toBe('interrupted')
    closeNotice()
    fail = 99
    expect(await checkLock()).toBe(true)
    expect(state().notice).toEqual({ kind: 'other', text: "The plugin couldn't check for an interrupted move, so it starts nothing." })
    expect(await makePlan()).toBeNull()
    expect(moves()).toEqual([])
    expect(readLock(s.f.penpot)).not.toBeNull()
  })

  it('finding 10: a run that Penpot took back leaves no lock and no question once its copies are gone', async () => {
    const s = scene()
    let refusing = true
    hook = async (type, payload, reply) => {
      if (type === T.MOVE_BACK && refusing) Object.assign(reply, { success: false, payload: { reason: 'x' } })
      if (type === T.MOVE_UNIT && payload.target.id === s.units[1]) await rollBack(s, s.units[0])
    }
    const real = dispatchClientQuery
    __setDsMoveTransport(async (type, payload) => {
      if (type === T.MOVE_BACK && refusing) return { success: false, payload: { reason: 'x' } }
      calls.push({ type, payload })
      const reply = await real(type, payload)
      await hook(type, payload, reply)
      return reply
    })
    await makePlan()
    await run()
    expect(readLock(s.f.penpot)).not.toBeNull()
    refusing = false
    await vi.waitFor(() => expect(locks(s)).toEqual([null, null]), { timeout: 5000 })
    expect(state().notice?.kind).not.toBe('interrupted')
  }, 10000)

  /** Two mains in a grid screen; the user opens the other page at the layout after the step `at`. */
  async function leftDuring(kind, at) {
    const s = scene()
    const screenId = kind === 'grid' ? s.screen('grid') : s.screenId
    const units = kind === 'grid' ? ['Grid / A', 'Grid / B'].map((n) => s.main(screenId, n)) : s.units
    if (kind === 'grid') units.forEach((id, i) => Object.assign(s.shape(id).layoutCell, { row: 1, column: i + 1 }))
    s.f.layout()
    await makePlan()
    if (kind === 'grid') s.units.forEach(toggleUnit)
    const real = s.f.penpot.waitForLayoutUpdate
    let n = 0
    s.f.penpot.waitForLayoutUpdate = async () => {
      n += 1
      // on another page no layout runs
      if (n === at) {
        s.f.setActivePage(s.p2.id)
        post(PluginMessageType.PAGE_CHANGE, { pageId: s.p2.id })
      }
      if (s.f.activePageId() === s.p1.id) await real()
    }
    await run()
    const back = async () => {
      calls = []
      s.f.setActivePage(s.p1.id)
      post(PluginMessageType.PAGE_CHANGE, { pageId: s.p1.id })
      await vi.waitFor(() => expect(sent(T.MOVE_MEND)).toHaveLength(1))
      for (let i = 0; i < 10; i += 1) await tick()
    }
    return { ...s, screenId, units, back }
  }

  it('SRS-36 FR-4.5: a flex unit left during its move is laid out when the page is back, without a click', async () => {
    const s = await leftDuring('flex', 1)
    expect(text()).toBe('Paused: you opened another page. 0 of 3 moved.')
    expect(readLock(s.f.penpot).units[0].st).toBe('moving')
    await s.back()
    expect(sent(T.MOVE_MEND)[0].payload).toMatchObject({ only: 'layout' })
    // what was set right is counted
    expect(text()).toBe('Paused: you opened another page. 1 of 3 moved.')
    expect(locks(s)).toEqual([null, null])
    expect(state().notice).toBeNull()
  })

  it('SRS-36 FR-4.5, FR-4.6: left between the two steps of a grid the question stays, and Continue places the copy', async () => {
    const s = await leftDuring('grid', 1)
    expect(readLock(s.f.penpot).units[0]).toMatchObject({ st: 'moving', copy: null })
    expect(ownCopies(s, s.units[0])).toEqual([])
    await s.back()
    expect(state().notice.text).toContain('Grid / A in Checkout is missing from its screen.')
    await continueMove()
    const [copy] = ownCopies(s, s.units[0])
    expect(s.shape(copy).layoutCell).toMatchObject({ row: 1, column: 1 })
    expect(s.units.map((id) => s.shape(id).parent.id)).toEqual([s.home, s.home])
    expect(locks(s)).toEqual([null, null])
  })

  it('AC-16 (NFR-3): only the plugin transport is called', async () => {
    const fetched = vi.fn()
    vi.stubGlobal('fetch', fetched)
    await planned()
    await run()
    expect(fetched).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  })
})

const tick = () => new Promise((r) => setTimeout(r, 0))
const rollBack = async (s, id) => {
  s.shape(s.screenId).appendChild(s.shape(id))
  post(PluginMessageType.FILE_CHANGE, { event: 'contentrollback', shapeIds: [id] })
  await tick()
}
const copiesOfUnit = (s, id) => s.copies(id).filter((k) => s.shape(k).component().id === s.componentOf(id).id).length

describe('dsMoveStore: what is not ours, and what must not go silent (SRS-36 review 2)', () => {
  const ask = () => state().notice
  const left = (s, over) => {
    const lock = s.lockFor(s.units, 'move-1000')
    over(lock)
    writeLock(s.f.penpot, { ...lock, by: 'old', at: 0 })
  }

  it('SRS-36 FR-4.7: a layer the user widened in a screen with nothing unfinished: no version, Continue goes on', async () => {
    const s = scene()
    const other = s.inside(s.screenId, 'rect', { name: 'other' })
    const [a] = s.units
    left(s, (lock) => {
      const copy = s.componentOf(a).instance()
      s.shape(s.screenId).appendChild(copy)
      s.shape(s.home).appendChild(s.shape(a))
      Object.assign(lock.units[0], { copy: copy.id, st: 'checked' })
    })
    s.f.record(other).width += 60
    await checkLock()
    await continueMove()
    expect(s.inHome()).toHaveLength(3)
    expect([ask()?.kind, readLock(s.f.penpot)]).toEqual([undefined, null])
  })

  it('SRS-36 FR-4.3: a layer somebody else moves between two components is not ours', async () => {
    const s = await planned()
    const other = s.inside(s.screenId, 'rect', { name: 'other' })
    hook = async (type) => { if (type === T.MOVE_UNIT) s.f.record(other).width += 60 }
    await run()
    expect(s.inHome()).toHaveLength(3)
  })

  it('SRS-36 FR-3.2: a repair that does not help keeps the lock and the question', async () => {
    const s = scene()
    const [a] = s.units
    // a copy that no lock names cannot be told from one of the user's
    left(s, (lock) => { lock.units[0].st = 'moving' })
    s.shape(s.screenId).appendChild(s.componentOf(a).instance())
    await checkLock()
    await continueMove()
    expect(readLock(s.f.penpot).units[0].st).toBe('moving')
    expect(endedRuns()).toEqual([])
    expect(await checkLock()).toBe(true)
    expect(ask().kind).toBe('interrupted')
  })

  it('SRS-36 FR-2.3: a move Penpot took back, with its copy still there, is asked about after a reload', async () => {
    const s = scene()
    const [a] = s.units
    left(s, (lock) => {
      const copy = s.componentOf(a).instance()
      s.shape(s.screenId).appendChild(copy)
      Object.assign(lock.units[0], { copy: copy.id, st: 'checked' })
    })
    expect(await checkLock()).toBe(true)
    expect(ask().kind).toBe('interrupted')
    await continueMove()
    expect([s.inHome().length, s.copies(a).length]).toEqual([3, 3])
  })
})

// SRS-36 FR-4.7: a run cut after the write of the first component and before its check, then a change by hand
describe('dsMoveStore: changes by hand before Continue (SRS-36 FR-4.7)', () => {
  /** A plain, a flex row or a grid screen away from the corner of the page, with a layer before two components. */
  async function cutRun(kind) {
    const s = moveFile({ row: kind === 'row' })
    s.f.penpot.currentFile.setSharedPluginData('penpot-ai-wizard', 'ds.home', JSON.stringify({ v: 1, home: { pageId: s.p1.id, boardId: s.home } }))
    const screenId = s.screen(kind === 'row' ? 'flex' : kind)
    Object.assign(s.f.record(screenId), { x: 70, y: 30 })
    if (kind === 'row') s.f.record(screenId).flex.dir = 'row'
    const title = s.inside(screenId, 'rect', { name: 'title', x: 90, y: 50, width: 100, height: 40 })
    const units = ['Button / A', 'Button / B'].map((name, i) => s.main(screenId, name, { x: 90, y: 130 + 100 * i }))
    if (kind === 'grid') {
      [title, ...units].forEach((id, i) => { s.f.record(id).layoutCell = { row: 1 + Math.floor(i / 2), column: 1 + (i % 2), rowSpan: 1, columnSpan: 1 } })
    }
    s.f.layout()
    const transport = async (type, payload) => {
      calls.push({ type, payload })
      const reply = await dispatchClientQuery(type, payload)
      await hook(type, payload, reply)
      return reply
    }
    __setDsMoveTransport(transport)
    __setDsHomeTransport(transport)
    await makePlan()
    let lock
    hook = async (type) => {
      if (type !== T.MOVE_UNIT) return
      lock ??= readLock(s.f.penpot)
      stopRun()
    }
    await run()
    hook = async () => {}
    lock.units[0].st = 'moving'
    writeLock(s.f.penpot, lock)
    localStorage.clear()
    calls = []
    const copy = (i) => ownCopies({ ...s, screenId }, units[i])[0]
    const rel = (i) => [s.shape(copy(i)).x - s.shape(screenId).x, s.shape(copy(i)).y - s.shape(screenId).y]
    return { ...s, screenId, title, units, copy, rel, was: rel(0) }
  }
  const ask = () => state().notice
  const parents = (s) => s.units.map((id) => s.shape(id).parent.id)

  it('unchanged: Continue and the version; one click ends and moves the rest', async () => {
    const s = await cutRun('plain')
    s.shape(s.copy(0)).remove()
    await checkLock()
    expect(ask().can).toEqual({ go: true, restore: true, back: false })
    await continueMove()
    expect([parents(s), s.rel(0), locks(s)]).toEqual([[s.home, s.home], s.was, [null, null]])
  })

  it.each(['plain', 'row', 'grid'])('%s screen that moved: no Continue; Go back puts the component back and says so', async (kind) => {
    const s = await cutRun(kind)
    s.shape(s.screenId).parentX += 500
    s.f.layout()
    expect(await checkLock()).toBe(true)
    expect(ask()).toMatchObject({
      can: { go: false, restore: false, back: true },
      note: 'Go back puts Button / A back into Checkout and removes its copy. Nothing else changes.',
    })
    s.f.calls.length = 0
    await continueMove()
    await goBack()
    expect([s.f.calls, sent(T.RESTORE_VERSION)]).toEqual([[], []])
    await putBack()
    expect([parents(s), s.copy(0), locks(s)]).toEqual([[s.screenId, s.screenId], undefined, [null, null]])
    expect(ask()).toEqual({ kind: 'restored', text: 'Button / A in Checkout is back. 0 of 2 components stay moved.' })
    expect(endedRuns()).toHaveLength(1)
    expect(await checkLock()).toBe(false)
    // section 5: a new plan lists it like any other, and moving it leaves one copy
    await makePlan()
    await run()
    expect([parents(s), ownCopies(s, s.units[0]).length]).toEqual([[s.home, s.home], 1])
  })

  it.each([
    ['turned', (s) => { s.f.record(s.screenId).rotation = 15 }],
    ['resized', (s) => { s.f.record(s.screenId).width += 100 }],
    ['given another layer', (s) => { s.shape(s.screenId).appendChild(s.shape(s.inside(s.screenId, 'rect', { name: 'new' }))) }],
  ])('a screen %s: only Ignore, with the reason; Continue and Go back write nothing', async (_name, change) => {
    const s = await cutRun('plain')
    change(s)
    await checkLock()
    expect(ask().can).toEqual({ go: false, restore: false, back: false })
    expect(ask().note).toContain("The plugin can't put it back safely.")
    const was = fileOf(s)
    s.f.calls.length = 0
    await continueMove()
    await putBack()
    await goBack()
    expect([s.f.calls, sent(T.MOVE_MEND), sent(T.RESTORE_VERSION)]).toEqual([[], [], []])
    await ignoreMove()
    expect([fileOf(s), locks(s)]).toEqual([was, [null, null]])
    // section 5: the original is home, so a new plan moves neither it nor its copy again
    await makePlan()
    expect(state().plan.units.map((u) => u.id)).toEqual([s.units[1]])
  })

  it('a Go back that does not pass its check says so, keeps the question, and offers only Ignore', async () => {
    const s = await cutRun('plain')
    s.shape(s.screenId).parentX += 500
    await checkLock()
    s.f.penpot.waitForLayoutUpdate = async () => { if (s.shape(s.units[0]).parent.id === s.screenId) s.f.record(s.units[0]).x += 7 }
    await putBack()
    expect(ask()).toMatchObject({ kind: 'interrupted', can: { go: false, restore: false, back: false } })
    expect(ask().text).toContain("Button / A is in Checkout again, but the plugin can't confirm its place. Check it. Undo takes this step back.")
    expect(readBrowserLock(s.f.penpot.currentFile.id).units[0].x).toBe(2)
    expect(endedRuns()).toEqual([])
  })

  it('FR-3.2: Continue is not done when the screen changed since the question was shown', async () => {
    const s = await cutRun('plain')
    s.shape(s.copy(0)).remove()
    await checkLock()
    s.shape(s.screenId).parentX += 500
    s.f.calls.length = 0
    await continueMove()
    expect([s.f.calls, sent(T.MOVE_BEGIN)]).toEqual([[], []])
    expect(ask().can.go).toBe(false)
  })

  it('FR-2.2: a screen that reads as changed only at the first look is read once more, and Continue is offered', async () => {
    const s = await cutRun('plain')
    s.shape(s.copy(0)).remove()
    s.shape(s.screenId).parentX += 500
    let reads = 0
    hook = async (type, payload) => {
      if (type === T.READ_DS && payload.part === 'lock' && (reads += 1) === 1) s.shape(s.screenId).parentX -= 500
    }
    await checkLock()
    expect([reads, ask().can.go]).toEqual([2, true])
  })
})

describe('dsMoveStore: rollbacks, races and refusals', () => {
  it('AC-13 (FR-5.7): a rollback told late, of an earlier unit, removes its copy and ends "all linked"', async () => {
    const s = await planned()
    hook = async (type) => { if (type === T.MOVE_UNIT && sent(T.MOVE_UNIT).length === 3) await rollBack(s, s.units[0]) }
    await run()
    expect(copiesOfUnit(s, s.units[0])).toBe(0)
    expect(text()).toBe('Stopped at Button / A. Penpot did not apply the move, so it is back where it was. 2 of 3 moved.')
  })

  it('AC-13 (FR-5.7): a rollback of the unit in flight, before its answer, is found at the end', async () => {
    const s = await planned(['Button / A'])
    hook = async (type) => { if (type === T.MOVE_UNIT) await rollBack(s, s.units[0]) }
    await run()
    expect(copiesOfUnit(s, s.units[0])).toBe(0)
    expect(state().state).toBe('failed')
  })

  it('AC-13 (FR-5.7): a removal that is refused waits with a notice and is tried again', async () => {
    const s = await planned(['Button / A'])
    await run()
    s.shape(s.screenId).appendChild(s.shape(s.units[0]))
    s.f.setActivePage(s.p2.id)
    post(PluginMessageType.FILE_CHANGE, { event: 'contentrollback' })
    await vi.waitFor(() => expect(state().notice?.kind).toBe('rollback'))
    expect(state().state).toBe('failed')
    expect(copiesOfUnit(s, s.units[0])).toBe(1)
    s.f.setActivePage(s.p1.id)
    post(PluginMessageType.PAGE_CHANGE, { pageId: s.p1.id })
    await vi.waitFor(() => expect(state().notice).toBeNull())
    expect(copiesOfUnit(s, s.units[0])).toBe(0)
  })

  it('AC-13 (FR-5.4): another choice of units while the version is saved ends the approval, and nothing moves', async () => {
    const s = await planned()
    approve()
    const first = startRun()
    toggleUnit(s.units[0])
    approve()
    await first
    expect(sent(T.MOVE_UNIT)).toEqual([])
    expect(s.inHome()).toEqual([])
    expect(state()).toMatchObject({ state: 'planned', approvedId: null })
  })

  it('AC-13: a second start beside a run does nothing and leaves the lock of the first', async () => {
    const s = await planned()
    approve()
    let locked
    hook = async (type) => { if (type === T.MOVE_UNIT) locked ??= $moveRunning.get() }
    await Promise.all([startRun(), startRun()])
    expect(sent(T.MOVE_BEGIN)).toHaveLength(1)
    expect(locked).toBe(true)
    expect(s.inHome()).toHaveLength(3)
    expect(state().state).toBe('done')
  })

  it.each([
    ['a turn', () => $streamingMessage.set({ isStreaming: true }), 'Stopped: the agent started working. 0 of 3 moved.'],
    ['Stop', () => stopRun(), 'Stopped. 0 of 3 moved.'],
  ])('AC-13 (FR-5.8): after %s no home board is made', async (_name, end, said) => {
      const s = scene()
      s.f.penpot.currentFile.setSharedPluginData('penpot-ai-wizard', 'ds.home', JSON.stringify({ v: 1, home: 'default' }))
      s.f.penpot.currentFile.pages[0].name = 'Design system'
      s.shape(s.home).name = 'Forms'
      await makePlan()
      hook = async (type, payload) => { if (type === T.READ_DS && payload.part === 'units' && !payload.ids.length) end() }
      await run()
      expect(text()).toBe(said)
      expect(sent(T.MOVE_BOARD)).toEqual([])
      expect(s.f.penpot.currentPage.findShapes({ name: 'COMPONENTS' })).toEqual([])
    })

  it('AC-13 (FR-5.16): a grid unit that cannot be put back after a turn says so', async () => {
    const s = moveFile()
    s.f.penpot.currentFile.setSharedPluginData('penpot-ai-wizard', 'ds.home', JSON.stringify({ v: 1, home: { pageId: s.p1.id, boardId: s.home } }))
    const screenId = s.screen('grid')
    const unit = s.main(screenId, 'Button / A', { x: 0, y: 0 })
    s.f.record(unit).layoutCell = { row: 1, column: 1, rowSpan: 1, columnSpan: 1 }
    const transport = async (type, payload) => dispatchClientQuery(type, payload)
    __setDsMoveTransport(transport)
    __setDsHomeTransport(transport)
    s.f.control.ignore = (name, id) => name === 'appendChild' && id === unit && s.shape(unit).parent.id === s.home
    s.f.penpot.waitForLayoutUpdate = async () => { s.f.layout(); beginTurn({ label: 'x', turnId: 't' }) }
    await makePlan()
    await run()
    expect(text()).toBe('Stopped at Button / A. It could not be put back. Restore the version from before the move.')
    // the copy went first and the main did not come back: the lock keeps the unit (SRS-36 FR-4.6)
    expect(s.kids(screenId)).toHaveLength(0)
    expect(s.record()).not.toBeNull()
  })

  it('AC-13 (FR-5.10): a page change during the wait counts the unit that is home', async () => {
    const s = await planned()
    let n = 0
    s.f.penpot.waitForLayoutUpdate = async () => {
      s.f.layout()
      if (++n !== 1) return
      s.f.setActivePage(s.p2.id)
      post(PluginMessageType.PAGE_CHANGE, { pageId: s.p2.id })
    }
    await run()
    expect(text()).toBe('Paused: you opened another page. 1 of 3 moved.')
    expect(s.record()).toBeNull()
  })

  it('AC-13: Continue and Restore during a unit in flight wait for the run to end', async () => {
    const s = await planned()
    let n = 0
    let later
    let restoring
    s.f.penpot.waitForLayoutUpdate = async () => {
      s.f.layout()
      if (++n !== 1) return
      stopRun()
      later = makePlan()
      restoring = restoreVersion()
      for (let i = 0; i < 10; i += 1) await tick()
      expect(sent(T.MOVE_BACK)).toEqual([])
      expect(sent(T.RESTORE_VERSION)).toEqual([])
      expect(s.record()).not.toBeNull()
    }
    await run()
    await Promise.all([later, restoring])
    const types = calls.map((c) => c.type)
    expect(types.indexOf(T.MOVE_END)).toBeLessThan(types.lastIndexOf(T.READ_DS))
    expect(s.inHome()).toHaveLength(1)
  })

  /** Two moved units that Penpot took back while another page is open. */
  const twoWaiting = async () => {
    const s = await planned(['Button / A', 'Button / B'])
    await run()
    for (const id of s.units) s.shape(s.screenId).appendChild(s.shape(id))
    s.f.setActivePage(s.p2.id)
    post(PluginMessageType.FILE_CHANGE, { event: 'contentrollback' })
    await vi.waitFor(() => expect(state().notice?.kind).toBe('rollback'))
    return s
  }

  it('AC-13 (FR-5.7): a new plan first removes the waiting copies, on their page, and comes back', async () => {
    const s = await twoWaiting()
    await makePlan()
    expect(s.units.map((id) => copiesOfUnit(s, id))).toEqual([0, 0])
    expect(s.f.activePageId()).toBe(s.p2.id)
    expect(state().state).toBe('planned')
  })

  it('AC-13 (FR-5.7): while a copy cannot be removed no plan is made and no run starts', async () => {
    const s = await planned(['Button / A', 'Button / B'])
    await run()
    s.shape(s.screenId).appendChild(s.shape(s.units[0]))
    // the plugin refuses a removal while a turn runs
    beginTurn({ label: 'x', turnId: 't' })
    post(PluginMessageType.FILE_CHANGE, { event: 'contentrollback' })
    await vi.waitFor(() => expect(state().notice?.kind).toBe('rollback'))
    calls = []
    await makePlan()
    expect(calls.filter((c) => c.payload.part === 'copies')).toEqual([])
    expect(state().notice.kind).toBe('rollback')
  })

  it('AC-13 (FR-5.7): an approved plan does not run while a copy waits', async () => {
    const s = await planned()
    hook = async (type) => { if (type === T.MOVE_UNIT && sent(T.MOVE_UNIT).length === 1) stopRun() }
    await run()
    await makePlan()
    approve()
    s.shape(s.screenId).appendChild(s.shape(s.units[0]))
    beginTurn({ label: 'x', turnId: 't' })
    post(PluginMessageType.FILE_CHANGE, { event: 'contentrollback' })
    await vi.waitFor(() => expect(state().notice?.kind).toBe('rollback'))
    calls = []
    if (state().state !== 'approved') approve()
    await startRun()
    expect(sent(T.MOVE_BEGIN)).toEqual([])
    expect(state().notice.kind).toBe('rollback')
  })

  it('AC-13 (FR-5.7): a closed message about a waiting copy comes back with the next plan, and shows while it is removed', async () => {
    await twoWaiting()
    closeNotice()
    let during
    hook = async (type) => { if (type === T.MOVE_BACK) during ??= state().notice?.kind }
    await makePlan()
    expect(during).toBe('rollback')
    expect(state().state).toBe('planned')
  })

  it('AC-11: a design system that cannot be read gives its own text', async () => {
    scene()
    __setDsHomeTransport(async () => ({ success: false }))
    await makePlan()
    expect(state().notice).toEqual({ kind: 'read', text: 'The design system could not be read.' })
  })

  it('AC-13: another file stops the retries', async () => {
    const s = await twoWaiting()
    calls = []
    hook = async (type) => { if (type === T.MOVE_BACK && sent(T.MOVE_BACK).length === 1) post(PluginMessageType.FILE_CHANGE, { event: 'filechange' }) }
    post(PluginMessageType.PAGE_CHANGE, { pageId: s.p2.id })
    for (let i = 0; i < 20; i += 1) await tick()
    expect(sent(T.MOVE_BACK)).toHaveLength(1)
  })

  it('AC-13 (FR-5.7): a copy put elsewhere before its removal is said and kept', async () => {
    const s = await planned(['Button / A'])
    await run()
    const copy = s.kids(s.screenId).find((k) => !s.shape(k).isComponentMainInstance())
    s.shape(s.board('Other')).appendChild(s.shape(copy))
    s.shape(s.screenId).appendChild(s.shape(s.units[0]))
    post(PluginMessageType.FILE_CHANGE, { event: 'contentrollback' })
    await vi.waitFor(() => expect(state().notice?.kind).toBe('kept'))
    expect(state().notice.text).toBe('The copy of Button / A is not where it was placed, so it was not removed. Delete it yourself if you do not want it.')
    expect(s.shape(copy)).toBeTruthy()
  })

  it('AC-13 (FR-5.6): a prototype link added after the plan leaves that unit where it is', async () => {
    const s = await planned()
    const other = s.board('Other')
    s.shape(other).addInteraction('click', { type: 'navigate-to', destination: s.shape(s.units[1]) })
    post(PluginMessageType.PROJECT_WRITE, {})
    await run()
    expect(s.inHome()).toEqual([s.units[0], s.units[2]])
    expect(text()).toBe('2 of 3 moved. 1 has prototype links and was left in place.')
  })

  it('AC-12 (FR-5.17): a unit that a bound layer holds back is said with its reason', async () => {
    const s = scene(['Button / A'])
    delete s.f.record(s.home).flex
    s.inside(s.home, 'rect', { x: 1040, y: 40, width: 100, height: 700, constraintsVertical: 'bottom' })
    await makePlan()
    await run()
    expect(state().state).toBe('done')
    expect(text()).toBe('0 of 1 moved. 1 left in place: the home board has to grow, and a layer in it would move with it.')
  })

  it.each([[2, null], [99, 'unchecked']])('AC-13 (FR-5.7): a read after the run that fails %d times is repeated, then said', async (times, kind) => {
    await planned(['Button / A'])
    let failed = 0
    hook = async (type, payload) => {
      if (type === T.READ_DS && payload.part === 'units' && sent(T.MOVE_UNIT).length && failed < times) {
        failed += 1
        throw new Error('lost')
      }
    }
    await run()
    expect(failed).toBe(Math.min(times, 3))
    expect(state().notice?.kind ?? null).toBe(kind)
  })
})

describe('dsMoveStore: the ways out (FR-5.11)', () => {
  /** Home board on page 1; `far` mains in a screen of page 2 and one in a screen of page 1. */
  const twoPages = (far = ['Card / A', 'Card / B'], { kit = false } = {}) => {
    const s = scene(['Button / A'])
    const screens = s.board('Second', {}, s.p2.id)
    const units = far.map((n) => s.main(screens, n))
    const home2 = kit ? s.board('COMPONENTS', { x: 1000, flex: { dir: 'row' } }, s.p2.id) : null
    return { ...s, far: units, screens, home2 }
  }
  const stored = (s) => s.f.penpot.currentFile.getSharedPluginData('penpot-ai-wizard', 'ds.home')
  const pageWay = (w) => w.way === 'page'
  const boardWay = (w) => w.way === 'board'
  const places = (s) => JSON.stringify([s.screenId, s.screens, s.home, s.home2].filter(Boolean).map((id) => s.kids(id)))

  afterEach(() => resetDsAuditStoreForTests())

  it('AC-14: "Use page Screens as the home" writes the choice and nothing else', async () => {
    const s = twoPages()
    await makePlan()
    const way = state().plan.ways.find(pageWay)
    expect(way.pageId).toBe(s.p2.id)
    const was = places(s)
    calls.length = 0
    await takeWayOut(way)
    expect(stored(s)).toBe(storedOf({ pageId: s.p2.id, boardId: null }))
    expect(places(s)).toBe(was)
    expect(moves()).toEqual([])
    expect(sent(T.SAVE_DS_HOME)).toHaveLength(1)
    expect(state()).toMatchObject({ state: 'idle', plan: null })
  })

  it('AC-14: afterwards the units of that page are no strays and the report is marked "May be out of date"', async () => {
    const s = twoPages()
    __setDsAuditTransport(dispatchClientQuery)
    await makePlan()
    await runAudit()
    expect($dsAudit.get()).toMatchObject({ status: 'done', old: false })
    await takeWayOut(state().plan.ways.find(pageWay))
    const home = await readHome()
    expect(home.units.filter((u) => s.far.includes(u.id)).map((u) => placeKind(u, home.home))).toEqual([null, null])
    expect($dsAudit.get().old).toBe(true)
  })

  it('AC-14: the second way with a board that exists writes the choice, and its strays can then be planned and moved', async () => {
    const s = twoPages(undefined, { kit: true })
    await makePlan()
    const way = state().plan.ways.find(boardWay)
    expect(way.boardId).toBe(s.home2)
    await takeWayOut(way)
    expect(stored(s)).toBe(storedOf({ pageId: s.p2.id, boardId: s.home2 }))
    expect(moves()).toEqual([])
    await makePlan()
    expect(state().plan.units.map((u) => u.id)).toEqual(s.far)
    await run()
    expect(s.kids(s.home2).sort()).toEqual([...s.far].sort())
  })

  it('AC-14: without a board the plan lists it under "Will be created"; Cancel writes nothing', async () => {
    const s = twoPages()
    await makePlan()
    const was = [stored(s), places(s)]
    s.f.calls.length = 0
    await takeWayOut(state().plan.ways.find(boardWay))
    expect(state().state).toBe('planned')
    expect(state().plan.create).toEqual([{ pageId: s.p2.id, pageName: 'Page 2', name: 'COMPONENTS' }])
    expect(state().plan.units.map((u) => u.id)).toEqual(s.far)
    cancelPlan()
    expect([stored(s), places(s)]).toEqual(was)
    expect(s.f.calls).toEqual([])
    expect(moves()).toEqual([])
    expect(sent(T.SAVE_DS_HOME)).toEqual([])
  })

  it('AC-14: approved, the board is created, the choice holds its id, and the units of that page are moved', async () => {
    const s = twoPages()
    await makePlan()
    await takeWayOut(state().plan.ways.find(boardWay))
    await run()
    const [id] = sent(T.MOVE_UNIT).map((c) => c.payload.expects.homeId)
    expect(s.shape(id).name).toBe('COMPONENTS')
    expect(stored(s)).toBe(storedOf({ pageId: s.p2.id, boardId: id }))
    expect(s.kids(id).sort()).toEqual([...s.far].sort())
    expect(calls.findIndex((c) => c.type === T.SAVE_DS_HOME)).toBeGreaterThan(calls.findIndex((c) => c.type === T.MOVE_BOARD))
    expect(calls.findIndex((c) => c.type === T.SAVE_DS_HOME)).toBeLessThan(calls.findIndex((c) => c.type === T.MOVE_UNIT))
    expect(state().state).toBe('done')
    expect($dsHome.get().openPageId).toBeTruthy()
  })

  it('AC-14: a choice the file does not keep stops the run before any unit, and the board is named', async () => {
    twoPages()
    const transport = async (type, payload) => {
      calls.push({ type, payload })
      if (type === T.SAVE_DS_HOME) return { success: false, message: 'no', payload: {} }
      return dispatchClientQuery(type, payload)
    }
    __setDsHomeTransport(transport)
    await makePlan()
    await takeWayOut(state().plan.ways.find(boardWay))
    await run()
    expect(sent(T.MOVE_UNIT)).toEqual([])
    expect(state()).toMatchObject({ state: 'paused', run: { reason: 'home' } })
    expect(text()).toBe('Stopped: the choice of the home was not saved. Board COMPONENTS on page Page 2 was created. 0 of 2 moved.')
    expect($dsHome.get().notice).toBe('The choice could not be saved.')
    expect(sent(T.MOVE_END)).toHaveLength(1)
  })

  it.each([
    ['Stop', () => stopRun(), 'Stopped. 0 of 2 moved.'],
    ['a turn', () => $streamingMessage.set({ isStreaming: true }), 'Stopped: the agent started working. 0 of 2 moved.'],
  ])('AC-14: %s between the board and the choice saves nothing and names the board that stays', async (_name, act, first) => {
    for (const at of [T.MOVE_BOARD, T.READ_DS]) {
      resetDsMoveStoreForTests()
      resetDsHomeStoreForTests()
      resetMove()
      $streamingMessage.set(null)
      calls = []
      const s = twoPages()
      await makePlan()
      await takeWayOut(state().plan.ways.find(boardWay))
      const was = stored(s)
      let made = false
      let done = false
      // while the board is made, and while the home is read again for the save
      hook = async (type) => {
        if (type === T.MOVE_BOARD) {
          made = true
          // the plugin tells of its write, so the home is read again before the save
          post(PluginMessageType.PROJECT_WRITE)
        }
        if (!done && made && type === at) {
          done = true
          act()
        }
      }
      await run()
      hook = async () => {}
      expect(done).toBe(true)
      expect(stored(s)).toBe(was)
      expect(sent(T.SAVE_DS_HOME)).toEqual([])
      expect(sent(T.MOVE_UNIT)).toEqual([])
      expect(text()).toBe(`${first} Board COMPONENTS on page Page 2 was created and stays. The home was not changed.`)
    }
  })

  it('AC-11 (FR-1.2): a chosen board that became a component is no home: the plan neither moves it nor moves into it', async () => {
    const s = scene(['Button / A'])
    s.f.penpot.library.local.createComponent([s.shape(s.home)])
    await makePlan()
    const { plan } = state()
    expect(plan.homeText).toContain('The place you chose is now a component.')
    expect(plan.units.concat(plan.left).map((u) => u.to?.boardId)).not.toContain(s.home)
    expect(plan.homeText).not.toContain('(your choice)')
  })

  it('AC-14: a viewer\'s way out lasts for the session and says so', async () => {
    const s = twoPages()
    const viewer = async (type, payload) => (type === T.SAVE_DS_HOME
      ? { success: false, message: 'read only', payload: { readBack: true } }
      : dispatchClientQuery(type, payload))
    __setDsHomeTransport(viewer)
    await makePlan()
    await takeWayOut(state().plan.ways.find(pageWay))
    expect($dsHome.get().notice).toBe('You cannot edit this file, so this choice lasts until the plugin closes.')
    expect($dsHome.get().home.places[0].pageId).toBe(s.p2.id)
  })

  it('AC-14: no message tries to write a unit on another page', async () => {
    const s = twoPages()
    await makePlan()
    await run()
    const far = sent(T.MOVE_UNIT).filter((c) => s.far.includes(c.payload.target.id))
    expect(far).toEqual([])
    expect(sent(T.MOVE_UNIT)).toHaveLength(1)
  })

  it('AC-14: a way out is refused while a run goes on', async () => {
    twoPages()
    await makePlan()
    const way = state().plan.ways.find(pageWay)
    let during
    hook = async (type) => { if (type === T.MOVE_UNIT) during = await takeWayOut(way) }
    await run()
    expect(during).toBeNull()
    expect(sent(T.SAVE_DS_HOME)).toEqual([])
  })

  it('AC-14: a way out is refused while a record waits', async () => {
    const s = twoPages()
    await makePlan()
    const way = state().plan.ways.find(pageWay)
    halfDone(s)
    await checkLock()
    expect(await takeWayOut(way)).toBeNull()
    expect(sent(T.SAVE_DS_HOME)).toEqual([])
  })
})

describe('dsMoveStore: switched off', () => {
  afterEach(() => setRelocationBuilt(true))

  it('AC-11: nothing is read or sent: no plan, no way out, no record check, also for another file', async () => {
    const s = scene()
    halfDone(s)
    setRelocationBuilt(false)
    expect(await makePlan()).toBeNull()
    expect(await takeWayOut({ way: 'page', pageId: s.p1.id })).toBeNull()
    expect(await checkLock()).toBe(false)
    post(PluginMessageType.FILE_CHANGE, { event: 'filechange' })
    await approve()
    await startRun()
    expect(calls).toEqual([])
    expect(state().notice).toBeNull()
    expect(state().state).toBe('idle')
  })
})
