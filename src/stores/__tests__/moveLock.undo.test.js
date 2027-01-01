// SRS-25 FR-5.9, SRS-36 FR-1.5: after a move each component is one undo step, and a lock that undo brings back is
// removed without a question, after any number of presses. The fake file keeps what each undo step found.
import './beautyMemoryStorage'
import { describe, it, expect, afterEach } from 'vitest'
import {
  $dsMove, approve, checkLock, continueMove, makePlan, putBack, startRun, stopRun, __setDsMoveTransport, resetDsMoveStoreForTests,
} from '../dsMoveStore.js'
import { __setDsHomeTransport, resetDsHomeStoreForTests } from '../dsHomeStore.js'
import { dispatchClientQuery } from '../../plugin/dispatch.js'
import { resetMove } from '../../plugin/moveHandlers.js'
import { readLock, writeLock } from '../../plugin/moveLockFile.js'
import { moveFile } from '../../plugin/__tests__/moveFixtures.js'
import { ClientQueryType as T } from '../../types/types.js'
import { setRelocationBuilt } from '../../utils/relocationSwitch.js'

setRelocationBuilt(true)

function reset() {
  resetDsMoveStoreForTests()
  resetDsHomeStoreForTests()
  resetMove()
}
afterEach(() => { reset(); delete globalThis.penpot })

/** A move of three components out of a screen of this kind, run to its end. */
async function moved(kind) {
  reset()
  localStorage.clear()
  const s = moveFile({ undo: true })
  s.f.penpot.currentFile.setSharedPluginData('penpot-ai-wizard', 'ds.home',
    JSON.stringify({ v: 1, home: { pageId: s.p1.id, boardId: s.home } }))
  const screen = s.screen(kind)
  const units = [1, 2, 3].map((n) => s.main(screen, `Button / ${n}`, { x: 10, y: 60 * n }))
  if (kind === 'grid') {
    units.forEach((id, i) => { s.f.record(id).layoutCell = { row: 1 + Math.floor(i / 2), column: 1 + (i % 2), rowSpan: 1, columnSpan: 1 } })
  }
  s.f.layout()
  __setDsMoveTransport((type, payload) => dispatchClientQuery(type, payload))
  __setDsHomeTransport((type, payload) => dispatchClientQuery(type, payload))
  const design = () => JSON.stringify([screen, s.home].map((p) => s.kids(p).map((id) => [id, s.shape(id).x, s.shape(id).y])))
  const inHome = () => units.filter((id) => s.shape(id).parent.id === s.home).length
  const before = design()
  await makePlan()
  approve()
  s.f.history.stack.length = 0
  await startRun()
  return { ...s, design, before, inHome }
}

describe.each(['flex', 'plain', 'grid'])('SRS-25 FR-5.9 undo after a move out of a %s screen', (kind) => {
  it('SRS-25 FR-5.9: each component is one step, with one step of the lock before and one after', async () => {
    const s = await moved(kind)
    expect([s.inHome(), s.f.history.stack.length]).toEqual([3, 5])
    const presses = []
    while (s.f.undo()) presses.push(s.inHome())
    expect(presses).toEqual([3, 2, 1, 0, 0])
    expect([s.design(), readLock(s.f.penpot)]).toEqual([s.before, null])
  })

  it.each([1, 2, 3, 4, 5])('SRS-36 FR-1.5: after %i presses of Undo no question comes, and no lock stays', async (presses) => {
    const s = await moved(kind)
    for (let i = 0; i < presses; i += 1) s.f.undo()
    const design = s.design()
    reset()
    __setDsMoveTransport((type, payload) => dispatchClientQuery(type, payload))
    expect(await checkLock()).toBe(false)
    expect([$dsMove.get().notice, readLock(s.f.penpot), s.design()]).toEqual([null, null, design])
  })
})

/** A grid run cut after the first component, whose copy is gone. */
async function cut() {
  reset()
  localStorage.clear()
  const s = moveFile({ undo: true })
  s.f.penpot.currentFile.setSharedPluginData('penpot-ai-wizard', 'ds.home',
    JSON.stringify({ v: 1, home: { pageId: s.p1.id, boardId: s.home } }))
  const screen = s.screen('grid')
  const units = [1, 2].map((n) => s.main(screen, `Button / ${n}`, { x: 10, y: 60 * n }))
  units.forEach((id, i) => { s.f.record(id).layoutCell = { row: 1, column: 1 + i, rowSpan: 1, columnSpan: 1 } })
  s.f.layout()
  let lock
  const connect = () => {
    __setDsMoveTransport(async (type, payload) => {
      if (type === T.MOVE_UNIT && !lock) {
        lock = readLock(s.f.penpot)
        stopRun()
      }
      return dispatchClientQuery(type, payload)
    })
    __setDsHomeTransport((type, payload) => dispatchClientQuery(type, payload))
  }
  connect()
  await makePlan()
  approve()
  await startRun()
  lock.units[0].st = 'moving'
  writeLock(s.f.penpot, lock)
  localStorage.clear()
  const copy = () => s.kids(screen).find((id) => !units.includes(id))
  s.shape(copy()).remove()
  s.f.layout()
  s.f.history.stack.length = 0
  const whole = () => units.every((id) => (s.shape(id).parent.id === screen
    ? true : s.kids(screen).some((k) => s.shape(k).component?.()?.id === s.componentOf(id).id)))
  return { ...s, screen, units, whole, connect }
}

describe('SRS-36 FR-1.5 undo after an answer', () => {
  const ANSWERS = [
    ['Continue', () => {}, () => continueMove()],
    ['Go back', (s) => { s.shape(s.screen).parentX += 500 }, () => putBack()],
  ]
  it.each(ANSWERS.flatMap((a) => [1, 2, 3].map((presses) => [...a, presses])))('%s: after it and Undo, a half state always asks', async (_name, change, answer, presses) => {
    const s = await cut()
    change(s)
    expect(await checkLock()).toBe(true)
    await answer()
    expect([readLock(s.f.penpot), s.whole()]).toEqual([null, true])
    for (let i = 0; i < presses; i += 1) s.f.undo()
    reset()
    s.connect()
    const asks = await checkLock()
    expect(asks || s.whole()).toBe(true)
  })
})
