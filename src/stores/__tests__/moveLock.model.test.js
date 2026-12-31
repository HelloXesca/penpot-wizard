// SRS-36 AC-1: the model specs/quint/srs36_interrupted_moves.qnt followed on the real store, handlers and kind, in
// seeded walks on a fake file; MODEL_RUNS for more of them. A reload during a unit is the file as Penpot can have saved
// it: the unit not begun, done but unchecked, the main still in its screen, or the screen without its copy (part 6.9).
import './beautyMemoryStorage'
import { describe, it, expect, afterEach, vi } from 'vitest'
import {
  $dsMove, approve, checkLock, continueMove, ignoreMove, makePlan, startRun, stopRun, __setDsMoveTransport, resetDsMoveStoreForTests,
} from '../dsMoveStore.js'
import { __setDsHomeTransport, resetDsHomeStoreForTests } from '../dsHomeStore.js'
import { dispatchClientQuery } from '../../plugin/dispatch.js'
import { resetMove } from '../../plugin/moveHandlers.js'
import { clearLock, mark, readLock } from '../../plugin/moveLockFile.js'
import { readBrowserLock, clearBrowserLock } from '../../utils/moveLockStorage.js'
import { ClientQueryType as T } from '../../types/types.js'
import { moveFile } from '../../plugin/__tests__/moveFixtures.js'
import { setRelocationBuilt } from '../../utils/relocationSwitch.js'

setRelocationBuilt(true)

const sabotage = vi.hoisted(() => ({ browser: false }))
vi.mock('../../utils/moveLockStorage.js', async (original) => {
  const real = await original()
  return { ...real, writeBrowserLock: (...args) => !sabotage.browser && real.writeBrowserLock(...args) }
})

const RUNS = Number(process.env.MODEL_RUNS ?? 300)
const STEPS = 40

const random = (seed) => {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6D2B79F5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), a | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function reset() {
  resetDsMoveStoreForTests()
  resetDsHomeStoreForTests()
  resetMove()
}

afterEach(() => {
  sabotage.browser = false
  reset()
  delete globalThis.penpot
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

/** One walk. Returns the first broken invariant, and notes what the walk reached. */
async function walk(seed, reached, spoil = {}) {
  reset()
  localStorage.clear()
  const next = random(seed)
  const chance = (p) => next() < p
  const s = moveFile()
  const fileId = s.f.penpot.currentFile.id
  s.f.penpot.currentFile.setSharedPluginData('penpot-ai-wizard', 'ds.home',
    JSON.stringify({ v: 1, home: { pageId: s.p1.id, boardId: s.home } }))
  const screen = s.screen('flex')
  const mains = [1, 2, 3].map((n) => s.main(screen, `Button / ${n}`))
  const components = mains.map((id) => s.componentOf(id))
  let session = 0
  Object.defineProperty(s.f.penpot, 'currentUser', { configurable: true, get: () => ({ sessionId: `s-${session}` }) })
  // the browser frees the lock of a tab that was reloaded
  const tabs = new Set()
  vi.stubGlobal('navigator', {
    locks: {
      request: async (name, run) => { tabs.add(name); await run(); tabs.delete(name) },
      query: async () => ({ held: [...tabs].map((name) => ({ name })) }),
    },
  })
  let now = 1_000_000
  vi.spyOn(Date, 'now').mockImplementation(() => now)

  const copies = (i) => s.kids(screen).filter((id) => id !== mains[i] && s.shape(id).component?.()?.id === components[i].id)
  const inScreen = (i) => s.shape(mains[i]).parent.id === screen
  const half = (i) => (inScreen(i) ? copies(i).length > 0 : copies(i).length === 0)
  const damaged = () => mains.some((_, i) => half(i))
  const locked = () => !!readLock(s.f.penpot) || !!readBrowserLock(fileId)
  const oops = []
  let told = false
  let losses = 0
  let dead = false
  let before = []

  /** What Penpot had saved of the unit in flight when the tab was reloaded. */
  const asSaved = (id, index) => {
    const i = mains.indexOf(id)
    if (inScreen(i)) return
    const kind = ['whole', 'untouched', 'extra', 'missing'][Math.floor(next() * 4)]
    if (kind === 'untouched' || kind === 'extra') {
      s.shape(screen).appendChild(s.shape(id))
      s.shape(id).setParentIndex(index)
    }
    // back in its screen at its old place; beside a copy it is the copy that was not laid out yet (part 6.9)
    if (kind === 'untouched' || kind === 'extra') Object.assign(s.f.record(id), { x: 0, y: 0 })
    if (kind === 'untouched' || kind === 'missing') copies(i).forEach((c) => s.shape(c).remove())
    if (kind === 'untouched') mark(s.f.penpot, id, 'todo')
    else mark(s.f.penpot, id, 'moving')
    reached.add(`reloaded with a unit ${kind}`)
  }

  const transport = async (type, payload) => {
    if (dead) throw new Error('closed')
    // the id of a run is made of the time, so no two begin at the same one
    if (type === T.MOVE_BEGIN) now += 1
    if (type === T.MOVE_UNIT) {
      if (!locked()) oops.push('lock_first')
      // Penpot ignores the move of this unit, and it is put back
      s.f.control.ignore = chance(0.15) ? (name, id) => name === 'appendChild' && s.shape(id).parent.id === screen && mains.includes(id) : null
      if (chance(0.06)) stopRun()
    }
    const atEnd = type === T.MOVE_END && !payload.clear
    if (type === T.MOVE_END && spoil.early) payload = { ...payload, clear: true }
    const ofRun = atEnd ? readLock(s.f.penpot)?.units.map((u) => mains.indexOf(u.id)) ?? [] : []
    const index = type === T.MOVE_UNIT ? s.shape(payload.target.id).parentIndex : 0
    const reply = await dispatchClientQuery(type, payload)
    s.f.control.ignore = null
    if (type === T.READ_DS && spoil.noCopy && reply.payload.reads) {
      for (const [id, read] of Object.entries(reply.payload.reads)) {
        const u = (payload.lock ?? reply.payload.file).units.find((x) => x.id === id)
        read.copies = read.main?.parent === u.h ? [{ id: u.copy ?? 'any', box: u.box, i: u.i, cell: u.cell }] : []
        read.kids = []
        read.count = -1
      }
    }
    if (type === T.MOVE_BEGIN && reply.success) {
      told = false
      // damage that two lost locks made silent is not this run's, unless it continues it
      before = payload.resume ? [] : mains.map((_, i) => i).filter(half)
      if (!damaged()) losses = 0
    }
    if (reply.payload.cleared && ofRun.some((i) => half(i) && !before.includes(i))) oops.push('cleared_when_checked')
    if (type === T.MOVE_UNIT && chance(0.08)) {
      asSaved(payload.target.id, index)
      dead = true
      throw new Error('closed')
    }
    // the answer gets lost and the unit is half done: the run ends and the panel goes on
    if (type === T.MOVE_UNIT && chance(0.04)) {
      asSaved(payload.target.id, index)
      throw new Error('lost')
    }
    return reply
  }
  const connect = () => {
    __setDsMoveTransport(transport)
    __setDsHomeTransport((type, payload) => dispatchClientQuery(type, payload))
  }
  connect()

  const reload = async () => {
    reset()
    connect()
    tabs.clear()
    session += 1
    dead = false
    if (spoil.noFile) clearLock(s.f.penpot)
    if (chance(0.25) && readLock(s.f.penpot)) {
      clearLock(s.f.penpot)
      losses += 1
    } else if (chance(0.25) && readBrowserLock(fileId)) {
      clearBrowserLock(fileId)
      losses += 1
    }
    await checkLock()
    if ($dsMove.get().notice?.kind === 'interrupted' && damaged()) reached.add('a question about damage')
  }

  for (let step = 0; step < STEPS; step += 1) {
    const at = next()
    if (at < 0.3) {
      await makePlan()
      approve()
      await startRun()
    } else if (at < 0.45) {
      const asked = $dsMove.get().notice?.kind === 'interrupted'
      await continueMove()
      if (asked && !damaged()) reached.add('continued')
    } else if (at < 0.52) {
      if ($dsMove.get().notice?.kind === 'interrupted') {
        told = true
        await ignoreMove()
        reached.add('ignored')
        // the user repairs by hand what was left, so that the walk goes on
        mains.forEach((id, i) => {
          if (!half(i)) return
          if (inScreen(i)) copies(i).forEach((c) => s.shape(c).remove())
          else s.shape(screen).appendChild(components[i].instance())
        })
        await s.f.penpot.waitForLayoutUpdate()
      }
    } else if (at < 0.6) {
      // another move, past the store: the plugin holds it back while the lock of the file is there. That of the
      // browser is the store's to judge
      const block = !!readLock(s.f.penpot) && ($dsMove.get().notice?.kind === 'interrupted' || damaged())
      now += 1
      const begun = await dispatchClientQuery(T.MOVE_BEGIN, { label: 'v', units: [], fromPanel: true })
      if (begun.success) {
        if (block) oops.push('no_second_move')
        await dispatchClientQuery(T.MOVE_END, { runId: begun.payload.runId, fromPanel: true })
      }
    } else if (at < 0.75) {
      await reload()
    } else if (at < 0.85) {
      now += 180_000
      await checkLock()
    }
    if (dead) await reload()
    if (oops.length) return oops[0]
    const kind = $dsMove.get().notice?.kind
    if (damaged() && losses <= 1 && !told && !['interrupted', 'other'].includes(kind)) return 'never_silent'
    if (kind === 'interrupted') {
      const still = mains.map((_, i) => inScreen(i))
      if (!damaged() && (still.every(Boolean) || still.every((x) => !x))) return 'no_false_alarm'
      if (!locked()) return 'question_keeps_lock'
    }
  }
  return null
}

async function first(count, spoil, reached = new Set()) {
  for (let seed = 1; seed <= count; seed += 1) {
    const bad = await walk(seed, reached, spoil)
    if (bad) return bad
  }
  return null
}

describe('SRS-36 the model of an interrupted move, on the real code', () => {
  it('AC-1 (FR-1.1, FR-1.2, FR-1.4, FR-2.2, FR-2.3, FR-3.1): every invariant holds after every step, and the walks are not empty', async () => {
    const reached = new Set()
    expect(await first(RUNS, {}, reached)).toBeNull()
    expect([...reached].sort()).toEqual([
      'a question about damage', 'continued', 'ignored', 'reloaded with a unit extra', 'reloaded with a unit missing',
      'reloaded with a unit untouched', 'reloaded with a unit whole',
    ])
  }, 600000)

  it.each([
    ['no lock in the browser', 'never_silent', () => { sabotage.browser = true }, {}],
    ['no lock in the file after a reload', 'never_silent', () => {}, { noFile: true }],
    ['a verdict that does not look at the copy', 'never_silent', () => {}, { noCopy: true }],
    ['locks that go with a unit unchecked', 'cleared_when_checked', () => {}, { early: true }],
  ])('AC-1: with %s the walks break %s', async (_name, invariant, set, spoil) => {
    set()
    expect(await first(RUNS, spoil)).toBe(invariant)
  }, 600000)

  it('AC-1 (FR-3.1): a plugin that lets another move start beside a lock breaks no_second_move', async () => {
    const moveLockFile = await import('../../plugin/moveLockFile.js')
    const { moveHandlers } = await import('../../plugin/moveHandlers.js')
    const real = moveHandlers[T.MOVE_BEGIN].run
    moveHandlers[T.MOVE_BEGIN].run = (payload, ctx) => {
      if (!payload.resume) moveLockFile.clearLock(globalThis.penpot)
      return real(payload, ctx)
    }
    try {
      expect(await first(RUNS, {})).toBe('no_second_move')
    } finally {
      moveHandlers[T.MOVE_BEGIN].run = real
    }
  }, 600000)
})
