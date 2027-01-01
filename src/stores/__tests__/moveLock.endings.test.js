// SRS-36 FR-1.4: however a run or a repair ends, the design is whole or the question comes, now or after a reload.
// The table: every ending x what the lock says of the broken component x what is broken x which lock is lost.
import './beautyMemoryStorage'
import { describe, it, expect, afterEach } from 'vitest'
import {
  $dsMove, approve, checkLock, continueMove, makePlan, startRun, stopRun, __setDsMoveTransport, resetDsMoveStoreForTests,
} from '../dsMoveStore.js'
import { __setDsHomeTransport, resetDsHomeStoreForTests } from '../dsHomeStore.js'
import { dispatchClientQuery } from '../../plugin/dispatch.js'
import { resetMove } from '../../plugin/moveHandlers.js'
import { clearLock, readLock, writeLock } from '../../plugin/moveLockFile.js'
import { beginTurn, resetTurnState } from '../../plugin/api10/turnState.js'
import { clearBrowserLock, endedRuns, readBrowserLock, writeBrowserLock } from '../../utils/moveLockStorage.js'
import { ClientQueryType as T } from '../../types/types.js'
import { moveFile } from '../../plugin/__tests__/moveFixtures.js'
import { setRelocationBuilt } from '../../utils/relocationSwitch.js'

setRelocationBuilt(true)

function reset() {
  resetDsMoveStoreForTests()
  resetDsHomeStoreForTests()
  resetMove()
  resetTurnState()
}
afterEach(() => { reset(); delete globalThis.penpot })

/**
 * A screen with two mains and a neighbour; `send` is the transport, which a test may put something before. With
 * `apart`, the second main has a screen of its own, which what breaks the first does not touch.
 */
function scene(grid, { apart = false } = {}) {
  reset()
  localStorage.clear()
  const options = {}
  const s = moveFile(options)
  const fileId = s.f.penpot.currentFile.id
  s.f.penpot.currentFile.setSharedPluginData('penpot-ai-wizard', 'ds.home',
    JSON.stringify({ v: 1, home: { pageId: s.p1.id, boardId: s.home } }))
  const screen = s.screen(grid ? 'grid' : 'flex')
  const units = ['Button / A', 'Button / B'].map((name, i) => s.main(i && apart ? s.screen('flex') : screen, name))
  const neighbour = s.inside(screen, 'rect', { name: 'neighbour' })
  if (grid) {
    (apart ? [units[0], neighbour] : [...units, neighbour]).forEach((id, i) => { s.f.record(id).layoutCell = { row: 1 + Math.floor(i / 2), column: 1 + (i % 2), rowSpan: 1, columnSpan: 1 } })
  }
  s.f.layout()
  const component = s.componentOf(units[0])
  const copies = () => s.kids(screen).filter((id) => id !== units[0] && s.shape(id).component?.()?.id === component.id)
  const width = s.shape(neighbour).width
  /** True when the first component is where it was, or moved with its copy in its place, and nothing else changed. */
  const whole = (kept) => (kept || s.shape(neighbour).width === width) && (!grid || s.shape(screen).grid.columns.length === 2)
    && (s.shape(units[0]).parent.id === screen ? !copies().length : copies().length === 1)
  const connect = (send) => {
    __setDsMoveTransport(send)
    __setDsHomeTransport((type, payload) => dispatchClientQuery(type, payload))
  }
  return { ...s, options, fileId, screen, units, neighbour, copies, whole, connect }
}

const FAULTS = {
  missing: (s) => s.shape(s.copies()[0]).remove(),
  // Penpot has taken the move back and the copy is still there
  extra: (s) => { s.shape(s.screen).appendChild(s.shape(s.units[0])); s.shape(s.units[0]).setParentIndex(0) },
  shifted: (s) => { s.f.record(s.neighbour).width += 60 },
  tracks: (s) => { s.f.record(s.screen).grid.columns.push({ type: 'flex', value: 1 }) },
  // the component is broken and, while the run ends, its screen cannot be read
  unreadable: (s) => {
    FAULTS.missing(s)
    const record = s.f.record(s.screen)
    const kids = record.childIds
    Object.defineProperty(record, 'childIds', { configurable: true, get() { throw new Error('unreadable') } })
    s.readable = () => Object.defineProperty(record, 'childIds', { configurable: true, writable: true, value: kids })
  },
}

/** What the design says is broken: the file lock decides; without it, what the browser says may not be saved. */
const broken = (st, fault, lost) => {
  if (fault === 'unreadable') return broken(st, 'missing', lost)
  if (st === 'moving') return true
  if (st === 'checked') return fault === 'extra' || (lost === 'file' && fault === 'missing')
  return lost === 'file' && fault === 'missing'
}

/** Sets what the lock says of the first component, then loses a lock. */
function say(s, st, lost) {
  const lock = readLock(s.f.penpot)
  Object.assign(lock.units[0], { st }, st === 'todo' && { copy: null })
  writeLock(s.f.penpot, lock)
  const { rest, ...mine } = structuredClone(lock)
  writeBrowserLock(s.fileId, mine, rest)
  if (lost === 'file') clearLock(s.f.penpot)
  if (lost === 'browser') clearBrowserLock(s.fileId)
}

/** The plugin closes, or the tab is reloaded, and the plugin is opened again. */
async function reopen(s) {
  s.f.control.failOn = null
  s.f.penpot.waitForSave = () => Promise.resolve()
  s.options.failSaveVersion = false
  s.readable?.()
  s.f.setActivePage(s.p1.id)
  reset()
  s.connect((type, payload) => dispatchClientQuery(type, payload))
  await checkLock()
}

const lost = (reason = 'lost') => ({ success: false, payload: { reason } })
const closed = () => { throw new Error('closed') }

// each: which message it meets, and what happens to it. `go` is the plugin
const ENDINGS = {
  'nothing in the way': ['none', (s, go) => go()],
  'an agent turn at the start': ['begin', async (s, go) => { beginTurn({ label: 'x', turnId: 't' }); return go() }],
  'an agent turn at the repair': ['step', async (s, go) => { beginTurn({ label: 'x', turnId: 't' }); return go() }],
  'a fix at the start': ['begin', () => lost('fix')],
  'a fix at the repair': ['step', () => lost('fix')],
  'Stop': ['begin', async (s, go) => { const r = await go(); stopRun(); return r }],
  'another page': ['begin', async (s, go) => { const r = await go(); s.f.setActivePage(s.p2.id); return r }],
  'the request lost': ['step', () => lost()],
  'the answer lost': ['step', async (s, go) => { await go(); return lost() }],
  'the answer to the start lost': ['begin', async (s, go) => { await go(); return lost() }],
  'a time-out': ['step', () => ({ success: false, payload: { outcomeUnknown: true } })],
  'the save failed': ['begin', async (s, go) => { s.f.penpot.waitForSave = () => Promise.reject(new Error('no')); return go() }],
  'the version failed': ['begin', async (s, go) => { s.options.failSaveVersion = true; return go() }],
  'the plugin closed before the repair': ['step', (s) => { s.dead = true; closed() }],
  'the plugin closed after the repair': ['step', async (s, go) => { await go(); s.dead = true; closed() }],
  'a reload after the start': ['begin', async (s, go) => { await go(); s.dead = true; closed() }],
  'an error in the plugin': ['step', async (s, go) => { s.f.control.failOn = () => true; const r = await go(); s.f.control.failOn = null; return r }],
}

/** The transport of a run with one ending: `at` picks the message it meets. */
const ending = (s, name, at) => {
  const [, act] = ENDINGS[name]
  let done = false
  return async (type, payload) => {
    if (s.dead) closed()
    const go = () => dispatchClientQuery(type, payload)
    if (done || !at(type, payload)) return go()
    done = true
    const reply = await act(s, go)
    resetTurnState()
    return reply
  }
}

/** Continue, and whether the question the user answered had said that a layer moved and stays. */
async function answer() {
  const said = !!$dsMove.get().notice?.text.includes('is not where it was before the move')
  await continueMove()
  return said
}

async function holds(s, run, kept = false) {
  await reopen(s)
  // what the user has read and chosen is not damage (FR-3.2)
  if (s.whole(kept)) return null
  const asked = $dsMove.get().notice?.kind === 'interrupted' && (!!readLock(s.f.penpot) || !!readBrowserLock(s.fileId))
  return asked && !endedRuns().includes(run) ? null : 'silent'
}

const CELLS = ['todo', 'moving', 'checked'].flatMap((st) => Object.keys(FAULTS).flatMap((fault) => ['none', 'file', 'browser']
  .filter((gone) => broken(st, fault, gone)).map((gone) => [st, fault, gone])))

/** A run that was cut after both components were moved, and what was broken then. */
async function left(st, fault, gone) {
  const s = scene(fault === 'tracks')
  const run = (await dispatchClientQuery(T.MOVE_BEGIN, { fromPanel: true, label: 'before', units: s.units.map((id) => ({ id, homeId: s.home })) })).payload.runId
  for (const id of s.units) {
    const state = (await dispatchClientQuery(T.READ_DS, { part: 'units', ids: [id], homeIds: [], from: 0 })).payload.units[0]
    await dispatchClientQuery(T.MOVE_UNIT, { fromPanel: true, runId: run, target: { id, type: 'layer' }, expects: { ...state, homeId: s.home, mates: [] } })
  }
  resetMove()
  say(s, st, gone)
  FAULTS[fault](s)
  return { s, run }
}

describe('SRS-36 FR-1.4 the table of endings', () => {
  it.each(Object.keys(ENDINGS))('SRS-36 FR-1.4: a repair that ends with %s leaves the design whole or asks', async (name) => {
    const [when] = ENDINGS[name]
    const bad = []
    for (const [st, fault, gone] of CELLS) {
      const { s, run } = await left(st, fault, gone)
      s.connect(ending(s, name, (type) => type === (when === 'begin' ? T.MOVE_BEGIN : T.MOVE_MEND)))
      await checkLock()
      const kept = await answer()
      const why = await holds(s, run, kept)
      if (why) bad.push(`${st} ${fault} lost:${gone} ${why}`)
    }
    expect(bad).toEqual([])
  })

  // the damage comes while the run is on, and the run ends at the next component
  const RUN_ENDINGS = ['nothing in the way', 'an agent turn at the repair', 'a fix at the repair', 'Stop', 'another page',
    'the request lost', 'the answer lost', 'a time-out', 'the plugin closed before the repair', 'the plugin closed after the repair',
    'an error in the plugin']

  it.each(RUN_ENDINGS)('SRS-36 FR-1.4: a run that ends with %s after something broke leaves the design whole or asks', async (name) => {
    const bad = []
    for (const [st, fault, gone] of CELLS) {
      const s = scene(fault === 'tracks', { apart: true })
      let run
      let moves = 0
      // 'Stop' and 'another page' meet a plugin message here, not the start
      const end = ending(s, name, () => true)
      s.connect(async (type, payload) => {
        if (type !== T.MOVE_UNIT || (moves += 1) < 2) {
          const reply = await (s.dead ? closed() : dispatchClientQuery(type, payload))
          if (type === T.MOVE_BEGIN) run = reply.payload.runId
          return reply
        }
        say(s, st, gone)
        FAULTS[fault](s)
        return end(type, payload)
      })
      await makePlan()
      approve()
      await startRun()
      const why = await holds(s, run)
      if (why) bad.push(`${st} ${fault} lost:${gone} ${why}`)
    }
    expect(bad).toEqual([])
  })
})

// FR-3.2: the user moved another layer of the screen. Continue finishes: once the question says so, the layer stays
const MOVED = 'neighbor in Checkout is not where it was before the move. Continue keeps it where it is now.'
const PARENTS = {
  grid: {
    move: (s, id) => { s.f.record(id).layoutCell = { row: 3, column: 2, rowSpan: 1, columnSpan: 1 } },
    at: (s, id) => JSON.stringify(s.shape(id).layoutCell),
  },
  flex: { move: (s, id) => { s.f.record(id).width += 60 }, at: (s, id) => s.shape(id).width },
  plain: { move: (s, id) => { s.f.record(id).x += 300 }, at: (s, id) => s.shape(id).x },
}

describe('SRS-36 FR-3.2 another layer was moved', () => {
  // what stopped the first component: its copy is missing, its check did not come, or it had not moved yet
  const cases = Object.keys(PARENTS).flatMap((kind) => [1, 2].flatMap((rest) => ['copy missing', 'unchecked', 'not moved']
    .map((cut) => [kind, rest, cut])))

  it.each(cases)('SRS-36 FR-3.2, FR-4.2: %s screen, %i left, %s: Continue finishes', async (kind, rest, cut) => {
    reset()
    localStorage.clear()
    const s = moveFile()
    s.f.penpot.currentFile.setSharedPluginData('penpot-ai-wizard', 'ds.home',
      JSON.stringify({ v: 1, home: { pageId: s.p1.id, boardId: s.home } }))
    const screen = s.screen(kind)
    const units = ['Button / A', 'Button / B', 'Button / C'].slice(0, 1 + rest).map((name) => s.main(screen, name))
    const other = s.inside(screen, 'rect', { name: 'neighbor', ...(kind === 'plain' && { y: 400 }) })
    if (kind === 'grid') {
      s.f.record(screen).grid.rows.push({ type: 'flex', value: 1 })
      for (const [i, id] of [...units, other].entries()) s.f.record(id).layoutCell = { row: 1 + Math.floor(i / 2), column: 1 + (i % 2), rowSpan: 1, columnSpan: 1 }
    }
    s.f.layout()
    const copies = (i) => s.kids(screen).filter((id) => id !== units[i] && s.shape(id).component?.()?.id === s.componentOf(units[i]).id)
    const run = (await dispatchClientQuery(T.MOVE_BEGIN, { fromPanel: true, label: 'before', units: units.map((id) => ({ id, homeId: s.home })) })).payload.runId
    const state = (await dispatchClientQuery(T.READ_DS, { part: 'units', ids: [units[0]], homeIds: [], from: 0 })).payload.units[0]
    if (cut !== 'not moved') await dispatchClientQuery(T.MOVE_UNIT, { fromPanel: true, runId: run, target: { id: units[0], type: 'layer' }, expects: { ...state, homeId: s.home, mates: [] } })
    resetMove()
    const lock = readLock(s.f.penpot)
    lock.units[0].st = 'moving'
    writeLock(s.f.penpot, lock)
    if (cut === 'copy missing') s.shape(copies(0)[0]).remove()
    PARENTS[kind].move(s, other)
    s.f.layout()
    const stands = PARENTS[kind].at(s, other)
    __setDsMoveTransport((type, payload) => dispatchClientQuery(type, payload))
    __setDsHomeTransport((type, payload) => dispatchClientQuery(type, payload))
    await checkLock()
    let presses = 0
    const asked = []
    while ($dsMove.get().notice?.kind === 'interrupted' && presses < 4) {
      asked.push($dsMove.get().notice.text)
      presses += 1
      await continueMove()
    }
    expect(presses).toBe(cut === 'copy missing' ? 2 : 1)
    expect(asked.at(-1)).toContain(MOVED)
    expect(units.map((id, i) => [s.shape(id).parent.id === s.home, copies(i).length])).toEqual(units.map(() => [true, 1]))
    expect(PARENTS[kind].at(s, other)).toEqual(stands)
    expect(readLock(s.f.penpot)).toBeNull()
    expect(await checkLock()).toBe(false)
  })
})
