// SRS-36 AC-1: the model specs/quint/srs36_interrupted_moves.qnt followed on the real store, handlers and kind, in
// seeded walks on a fake file, in a flex or a grid screen, also where the run makes the home board; MODEL_RUNS for more
// of them. The user adds and moves copies of their own and moves a main home by hand, somebody else changes a neighbour,
// Penpot takes a move back and the tab is reloaded while its copy waits, a Continue is refused or stopped before its
// repair, some screens hold a variant set, and the browser can be ahead of the file. A reload during a unit is the file as Penpot can have saved
// it: the unit not begun, done but unchecked, the main still in its screen, or the screen without its copy (part 6.9).
// Part 6.15: screens also without a layout or in a row that closes up. Between an interruption and an answer somebody
// moves, turns or resizes a screen, widens, deletes or adds a layer, or resizes a copy or an original. Then a question
// without Continue writes nothing on Continue, Go back puts back for sure or is not offered, and a question with
// Continue ends in one click. Part 6.15b: somebody also changes what is inside a copy or an original: no edited copy is
// ever removed, and no version is offered over an edit made while the move stood open.
import './beautyMemoryStorage'
import { describe, it, expect, afterEach, vi } from 'vitest'
import {
  $dsMove, approve, checkLock, continueMove, ignoreMove, makePlan, putBack, startRun, stopRun, takeWayOut,
  __setDsMoveTransport, resetDsMoveStoreForTests,
} from '../dsMoveStore.js'
import { __setDsHomeTransport, resetDsHomeStoreForTests } from '../dsHomeStore.js'
import { dispatchClientQuery } from '../../plugin/dispatch.js'
import { resetMove } from '../../plugin/moveHandlers.js'
import { clearLock, mark, readLock } from '../../plugin/moveLockFile.js'
import { readBrowserLock, clearBrowserLock, writeBrowserLock } from '../../utils/moveLockStorage.js'
import { ClientQueryType as T } from '../../types/types.js'
import { moveFile } from '../../plugin/__tests__/moveFixtures.js'
import { inside } from '../../utils/moveLock.js'
import { setRelocationBuilt } from '../../utils/relocationSwitch.js'

setRelocationBuilt(true)

const sabotage = vi.hoisted(() => ({ browser: false, alwaysPasses: false, resizes: false, blindInside: false }))
// a comparison that finds every copy like its original
vi.mock('../../plugin/replaceKind.js', async (original) => {
  const real = await original()
  return { ...real, sameInside: (copy, main) => sabotage.blindInside || real.sameInside(copy, main) }
})
// a check that passes whatever it finds
vi.mock('../../utils/moveLock.js', async (original) => {
  const real = await original()
  return {
    ...real,
    verdictsOf: (lock, reads, saved, laid) => {
      const out = real.verdictsOf(lock, reads, saved, laid)
      return laid && sabotage.alwaysPasses ? { ...out, [laid]: { state: 'finished', left: [] } } : out
    },
  }
})
// a Go back that also resizes the original
vi.mock('../../plugin/moveKind.js', async (original) => {
  const real = await original()
  return {
    ...real,
    returnMain: (pp, target, made) => {
      real.returnMain(pp, target, made)
      const main = sabotage.resizes && pp.currentPage.getShapeById(target.id)
      if (main) main.resize(main.width + 1, main.height)
    },
  }
})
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
  Object.assign(sabotage, { browser: false, alwaysPasses: false, resizes: false, blindInside: false })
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
  const row = seed % 2 === 0
  const s = moveFile({ row })
  const fileId = s.f.penpot.currentFile.id
  // at times there is no home yet, and the run makes its board
  let noHome = chance(0.2)
  if (noHome) s.shape(s.home).remove()
  else {
    s.f.penpot.currentFile.setSharedPluginData('penpot-ai-wizard', 'ds.home',
      JSON.stringify({ v: 1, home: { pageId: s.p1.id, boardId: s.home } }))
  }
  const grid = chance(0.4)
  if (grid) reached.add('a grid screen')
  const plain = !grid && chance(0.35)
  if (plain) reached.add('a screen without layout')
  const screen = s.screen((grid && 'grid') || (plain && 'plain') || 'flex')
  // wide, so that a row that grows keeps its copies inside
  s.f.record(screen).width = 2000
  if (row && !grid && !plain) {
    s.f.record(screen).flex.dir = 'row'
    reached.add('a row that closes up')
  }
  // a layer before the components; in a plain screen the places are kept from its corner
  const title = grid ? null : s.inside(screen, 'rect', { name: 'title', x: 400, y: 10, width: 40, height: 40 })
  const mains = [1, 2, 3].map((n) => s.main(screen, `Button / ${n}`, { x: 20, y: 100 * n }))
  if (grid) mains.forEach((id, i) => Object.assign(s.shape(id).layoutCell, { row: 1 + Math.floor(i / 2), column: 1 + (i % 2) }))
  const neighbour = s.inside(screen, 'rect', { name: 'neighbour', x: 400, y: 400 })
  if (grid) s.f.record(neighbour).layoutCell = { row: 2, column: 2, rowSpan: 1, columnSpan: 1 }
  s.f.layout()
  const components = mains.map((id) => s.componentOf(id))
  // at times a variant set too, which leaves no copy
  let set = null
  if (!grid && chance(0.4)) {
    const parts = ['Chip / A', 'Chip / B'].map((name) => s.main(screen, name))
    set = s.f.penpot.createVariantFromComponents(parts.map((id) => s.shape(id))).id
    s.shape(screen).appendChild(s.shape(set))
    if (plain) Object.assign(s.f.record(set), { x: 200, y: 300 })
    s.f.layout()
    reached.add('a variant set')
  }
  // the mains the user moved home: they are finished (FR-2.3)
  const byHand = new Set()
  let lostFile = false
  // a main moved home while the question stands: it is judged anew only at the next look
  let old = false
  // the copies the user placed: no run may take one away
  const users = new Set()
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
  const ours = (i) => copies(i).filter((id) => !users.has(id))
  const inScreen = (i) => s.shape(mains[i]).parent.id === screen
  const half = (i) => (inScreen(i) ? ours(i).length > 0 : !byHand.has(i) && copies(i).length === 0)
  const damaged = () => mains.some((_, i) => half(i))
  // where a layer stands in the screen: in a plain one it is put back there
  const spotOf = (id) => [s.f.record(id).x - s.f.record(screen).x, s.f.record(id).y - s.f.record(screen).y]
  const spots = Object.fromEntries([...mains, set].filter(Boolean).map((id) => [id, spotOf(id)]))
  // the screen as Penpot has it after the user put something back
  const putIn = (shape, cell, spot) => {
    s.f.layout()
    if (grid) s.shape(screen).grid.appendChild(shape, cell.row, cell.column)
    else s.shape(screen).appendChild(shape)
    if (plain) Object.assign(shape, { parentX: spot[0], parentY: spot[1] })
    s.f.layout()
  }
  // what the walk put somewhere: the screen, and the size of the layers that are no component
  const put = { at: [s.f.record(screen).x, s.f.record(screen).y], widths: {} }
  const layers = [title, neighbour].filter(Boolean)
  layers.forEach((id) => { put.widths[id] = s.f.record(id).width })
  const userMoved = new Set()
  // the copies somebody edited inside, with what they wrote; and whether an edit was made beside an open move
  const edits = new Map()
  let editedOpen = false
  const locked = () => !!readLock(s.f.penpot) || !!readBrowserLock(fileId)
  const oops = []
  let told = false
  let losses = 0
  let dead = false
  let before = []
  let touched = false
  // somebody changed the neighbour while a unit was in progress or broken: nobody can tell that from our doing
  let blurred = false
  const inProgress = () => [readLock(s.f.penpot), readBrowserLock(fileId)].some((l) => l?.units.some((u) => u.st === 'moving'))
  const change = () => {
    // a broken unit is written `moving` when its run is continued, so its neighbours are compared from then on
    blurred ||= inProgress() || (damaged() && !!(readLock(s.f.penpot) || readBrowserLock(fileId)))
    s.f.record(neighbour).width += 10
    put.widths[neighbour] += 10
    reached.add('somebody else changed a neighbour')
  }
  const blur = () => { blurred ||= inProgress() || (damaged() && !!(readLock(s.f.penpot) || readBrowserLock(fileId))) }
  const turn = (id) => {
    const rec = s.f.record(id)
    rec.rotation = ((rec.rotation ?? 0) + 15) % 360
    rec.childIds.forEach(turn)
  }
  /** FR-4.7: one change of a screen, of a layer in it, or of a copy or an original of the run. */
  let frameChanged = false
  const fillsOf = (id) => JSON.stringify(s.f.record(s.kids(id)[0]).fills)
  /** One value inside the copy of a run, or inside an original: no size changes. */
  const editInside = (i, original) => {
    const id = original ? mains[i] : ours(i)[0]
    if (!id || !s.shape(id) || !s.kids(id).length) return
    s.f.record(s.kids(id)[0]).fills = [{ fillColor: `#${String(Math.floor(next() * 1e6)).padStart(6, '0')}` }]
    const unit = readLock(s.f.penpot)?.units.find((u) => u.id === mains[i])
    // an edit of an original is no edit of the copies made of it later: only what is a copy now is followed
    if (!original) edits.set(id, fillsOf(id))
    if (unit && (original || unit.copy === id)) editedOpen = true
    reached.add(original ? 'the user edited inside an original' : 'the user edited inside a copy')
  }
  const byHandChange = () => {
    // the edits inside are a walk of their own kind: without them a walk draws as before
    const what = Math.floor(next() * (spoil.edits ? 9 : 7))
    const i = Math.floor(next() * mains.length)
    blur()
    if (what > 6) {
      frameChanged = false
      editInside(i, what === 8)
      return
    }
    frameChanged = what === 0 || what === 3 || what === 4
    if (what === 1 && title && s.shape(title) && s.f.record(title).width < 200) {
      s.f.record(title).width += 60
      put.widths[title] += 60
      reached.add('a layer before was widened')
    } else if (what === 2 && title && s.shape(title)) {
      s.shape(title).remove()
      reached.add('a layer before was deleted')
    } else if (what === 3) {
      turn(screen)
      reached.add('the user turned a screen')
    } else if (what === 4) {
      s.f.record(screen).width += 100
      reached.add('the user resized a screen')
    } else if (what === 5) {
      s.inside(screen, 'rect', { x: 500, y: 500, width: 10, height: 10 })
      reached.add('the user added a layer')
    } else if (what === 6 && s.shape(mains[i])) {
      const id = ours(i)[0] ?? mains[i]
      s.f.record(id).width += 10
      reached.add(id === mains[i] ? 'the user resized an original' : 'the user resized a copy')
    } else {
      s.shape(screen).parentX += 3000
      s.shape(screen).parentY += 100
      put.at = [s.f.record(screen).x, s.f.record(screen).y]
      reached.add('the user moved a screen')
    }
    s.f.layout()
  }
  // after a change by hand the user may answer with nothing else in the way
  let calm = false
  const writes = () => s.f.calls.filter((c) => /^(set:|shape\.|component\.|flex\.|grid\.)/.test(c))

  const cells = () => Object.assign(s.kids(screen).map((id) => [id, { ...s.f.record(id).layoutCell }]),
    { columns: s.f.record(screen).grid.columns.length })
  /** The main is back in its screen, and the other layers are where they were: putting it there pushed them. */
  const goBackTo = (id, index, cell, others) => {
    putIn(s.shape(id), cell, spots[id])
    s.shape(id).setParentIndex(index)
    for (const [k, was] of others.filter(([k]) => s.shape(k)?.parent?.id === screen)) {
      Object.assign(s.f.record(k).layoutCell, was)
      delete s.f.record(k).drawn
    }
    if (grid) s.f.record(screen).grid.columns.length = others.columns
    s.f.layout()
  }
  /** What Penpot had saved of the unit in flight when the tab was reloaded. */
  const asSaved = (id, index, cell, others) => {
    // a variant set: back in its screen, or half done
    if (id === set) {
      if (s.shape(set).parent.id === screen) return
      if (chance(0.5)) {
        goBackTo(set, index, cell, others)
        mark(s.f.penpot, set, 'todo', { copy: null })
      } else mark(s.f.penpot, set, 'moving')
      return
    }
    const i = mains.indexOf(id)
    if (inScreen(i)) return
    const kind = ['whole', 'untouched', 'extra', 'missing'][Math.floor(next() * 4)]
    if (kind === 'untouched' || kind === 'missing') ours(i).forEach((c) => { edits.delete(c); s.shape(c).remove() })
    if (kind === 'untouched' || kind === 'extra') {
      goBackTo(id, index, cell, others)
      // back in its screen at its old place; beside a copy it is the copy that was not laid out yet (part 6.9)
      // a row lays it out at once, and without a copy there is nothing left to lay out
      if (!grid && !plain && !row && kind === 'extra') Object.assign(s.shape(id), { x: 0, y: 0 })
    }
    if (kind === 'untouched') mark(s.f.penpot, id, 'todo', { copy: null })
    else mark(s.f.penpot, id, 'moving')
    // the browser heard of the check and the file was saved before it
    const browser = readBrowserLock(fileId)
    if (kind === 'missing' && browser && chance(0.5)) {
      browser.units.find((u) => u.id === id).st = 'checked'
      writeBrowserLock(fileId, browser, browser.rest)
      reached.add('the browser ahead of the file')
    }
    reached.add(`reloaded with a unit ${kind}`)
  }

  const transport = async (type, payload) => {
    if (dead) throw new Error('closed')
    if (calm && !(spoil.noFrame && type === T.READ_DS)) {
      if (type === T.MOVE_MEND && spoil.neighbour) s.f.record(neighbour).width += 1
      if (type === T.MOVE_MEND && spoil.keeps && !payload.back) s.f.control.ignore = (name) => name === 'remove'
      const answer = await dispatchClientQuery(type, payload)
      s.f.control.ignore = null
      return answer
    }
    // the id of a run is made of the time, so no two begin at the same one
    if (type === T.MOVE_BEGIN) now += 1
    // a Continue that is refused or stopped before its repair
    if ((type === T.MOVE_MEND || (type === T.MOVE_BEGIN && payload.resume)) && chance(0.15)) {
      reached.add('a repair refused')
      if (type === T.MOVE_MEND) return { success: false, payload: { reason: 'turn' } }
      if (chance(0.5)) return { success: false, payload: { reason: 'fix' } }
      const reply = await dispatchClientQuery(type, payload)
      stopRun()
      return reply
    }
    if (type === T.MOVE_UNIT) {
      if (!locked()) oops.push('lock_first')
      // Penpot ignores the move of this unit, and it is put back
      s.f.control.ignore = chance(0.15) ? (name, id) => name === 'appendChild' && s.shape(id).parent.id === screen && mains.includes(id) : null
      if (chance(0.06)) stopRun()
      if (chance(0.08)) change()
    }
    const older = type === T.MOVE_UNIT && inProgress()
    const atEnd = type === T.MOVE_END && !payload.clear
    if (type === T.MOVE_END && spoil.early) payload = { ...payload, clear: true }
    const ofRun = atEnd ? readLock(s.f.penpot)?.units.map((u) => mains.indexOf(u.id)).filter((i) => i >= 0) ?? [] : []
    const index = type === T.MOVE_UNIT ? s.shape(payload.target.id).parentIndex : 0
    const cell = type === T.MOVE_UNIT && grid && s.shape(payload.target.id).layoutCell
    const at = cell ? { row: cell.row, column: cell.column } : null
    const others = type === T.MOVE_UNIT && grid ? cells() : []
    if (type === T.MOVE_MEND && spoil.keeps && !payload.back) s.f.control.ignore = (name) => name === 'remove'
    const reply = await dispatchClientQuery(type, payload)
    if (type === T.MOVE_MEND && spoil.neighbour) s.f.record(neighbour).width += 1
    s.f.control.ignore = null
    if (type === T.MOVE_UNIT && !older && reply.payload.why?.[payload.target.id]?.startsWith('rest')) oops.push('not_ours')
    // Penpot takes the move back and the copy stays; the tab is reloaded before the plugin can remove it
    if (type === T.MOVE_UNIT && reply.payload.fixed?.length && reply.payload.copyId && chance(0.08)) {
      goBackTo(payload.target.id, index, at, others)
      reached.add('reloaded while a copy waits')
      dead = true
      throw new Error('closed')
    }
    if (type === T.READ_DS && spoil.noCopy && reply.payload.reads) {
      for (const [id, read] of Object.entries(reply.payload.reads)) {
        const u = (payload.lock ?? reply.payload.file).units.find((x) => x.id === id)
        read.copies = read.main?.parent === u.h ? [{ id: u.copy ?? 'any', box: u.box, i: u.i, cell: u.cell }] : []
        read.kids = (payload.lock ?? reply.payload.file).rest?.[u.p]?.kids ?? reply.payload.file?.rest?.[u.p]?.kids ?? []
      }
    }
    // the panel does not look at where a screen stands
    if (type === T.READ_DS && spoil.noFrame && reply.payload.reads) {
      const lock = payload.lock ?? reply.payload.file
      for (const u of lock.units) {
        const kept = lock.rest?.[u.p] ?? reply.payload.file?.rest?.[u.p]
        if (kept && reply.payload.reads[u.id]) reply.payload.reads[u.id].f = kept.f
      }
    }
    if (type === T.MOVE_BEGIN && reply.success) {
      told = false
      // damage that two lost locks made silent is not this run's, unless it continues it
      before = payload.resume ? [] : mains.map((_, i) => i).filter(half)
      if (!damaged()) losses = 0
    }
    // as never_silent: after both locks were lost nothing can be said of what was there
    if (reply.payload.cleared && losses <= 1 && ofRun.some((i) => half(i) && !before.includes(i))) oops.push('cleared_when_checked')
    if (type === T.MOVE_UNIT && chance(0.08)) {
      asSaved(payload.target.id, index, at, others)
      dead = true
      throw new Error('closed')
    }
    // the answer gets lost and the unit is half done: the run ends and the panel goes on
    if (type === T.MOVE_UNIT && chance(0.04)) {
      asSaved(payload.target.id, index, at, others)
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
    old = false
    if (spoil.noFile) clearLock(s.f.penpot)
    lostFile ||= !!spoil.noFile
    if (chance(0.25) && readLock(s.f.penpot)) {
      clearLock(s.f.penpot)
      losses += 1
      lostFile = true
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
      if (noHome) await takeWayOut({ way: 'board', pageId: s.p1.id, boardId: null })
      else await makePlan()
      approve()
      await startRun()
      if (noHome && s.f.penpot.currentFile.getSharedPluginData('penpot-ai-wizard', 'ds.home')) {
        noHome = false
        s.home = JSON.parse(s.f.penpot.currentFile.getSharedPluginData('penpot-ai-wizard', 'ds.home')).home.boardId
        reached.add('a home made by the run')
      }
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
          if (inScreen(i)) ours(i).forEach((c) => { edits.delete(c); s.shape(c).remove() })
          else putIn(components[i].instance(), { row: 1 + Math.floor(i / 2), column: 1 + (i % 2) }, spots[mains[i]])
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
    } else if (at < 0.9) {
      // the user adds a copy of a component that no run has begun, or moves a copy of one that is done
      const i = Math.floor(next() * mains.length)
      const units = [readLock(s.f.penpot), readBrowserLock(fileId)].map((l) => l?.units.find((u) => u.id === mains[i]))
      if (inScreen(i) && !copies(i).length && units.every((u) => !u || (u.st === 'todo' && !u.copy))) {
        const copy = components[i].instance()
        // in a grid it pushes a layer on
        blurred ||= inProgress()
        s.shape(screen).appendChild(copy)
        s.f.layout()
        users.add(copy.id)
        touched = true
        reached.add('the user added a copy')
      } else if (!inScreen(i) && !locked() && ours(i).length) {
        s.shape(ours(i)[0]).x += 50
        userMoved.add(ours(i)[0])
        touched = true
        reached.add('the user moved a copy')
      }
    } else if (at < 0.92) change()
    else if (at < 0.97) {
      byHandChange()
      await checkLock()
      const notice = () => $dsMove.get().notice
      // a screen that moved, turned or changed its size is not as it was left, whatever is half done on it
      if (frameChanged && damaged() && !losses && !lostFile && notice()?.kind === 'interrupted' && notice().can.go) return 'hands_off_changed'
      if (chance(0.7) && notice()?.kind === 'interrupted') {
        calm = true
        const { can } = notice()
        if (can.go) {
          await continueMove()
          if (notice()?.kind === 'interrupted') return 'continue_ends'
          reached.add('continued after a change by hand')
        } else {
          s.f.calls.length = 0
          await continueMove()
          if (writes().length) return 'hands_off_changed'
          reached.add('a question without Continue')
          if (can.back) {
            await putBack()
            if (notice()?.kind === 'interrupted' && /can't confirm its place/.test(notice().text)) return 'go_back_sure'
            reached.add('put back after a change by hand')
          }
        }
        calm = false
      }
    } else if (!noHome) {
      // the user moves a main home by hand that no run has begun
      const i = Math.floor(next() * mains.length)
      const units = [readLock(s.f.penpot), readBrowserLock(fileId)].map((l) => l?.units.find((u) => u.id === mains[i]))
      if (inScreen(i) && !copies(i).length && units.every((u) => !u || (u.st === 'todo' && !u.copy))) {
        s.shape(s.home).appendChild(s.shape(mains[i]))
        s.f.layout()
        byHand.add(i)
        old ||= $dsMove.get().notice?.kind === 'interrupted'
        touched = true
        reached.add('the user moved a main home')
      }
    }
    if (dead) await reload()
    calm = false
    if (oops.length) return oops[0]
    if ([...edits].some(([id, fills]) => !s.shape(id) || fillsOf(id) !== fills)) return 'edited_kept'
    if (!locked()) editedOpen = false
    if (editedOpen && $dsMove.get().notice?.kind === 'interrupted' && $dsMove.get().notice.can.restore) return 'no_restore_over_edit'
    if ([...users].some((id) => !s.shape(id))) return 'user_copy_kept'
    // what the walk put somewhere is there still
    const moved = s.f.record(screen).x !== put.at[0] || s.f.record(screen).y !== put.at[1]
    if (moved || layers.some((id) => s.shape(id) && s.f.record(id).width !== put.widths[id])) return 'hands_off'
    // with no question and no lock, no copy of a run lies outside its screen
    const box = (id) => [s.shape(id).x, s.shape(id).y, s.shape(id).width, s.shape(id).height]
    if (!locked() && !told && !lostFile && !losses && $dsMove.get().notice?.kind !== 'interrupted'
      && mains.some((_, i) => !inScreen(i) && ours(i).some((id) => !userMoved.has(id) && !inside(box(id), box(screen))))) return 'inside_when_done'
    // with the lock of the file never lost, no copy is added for what the user moved
    if (!lostFile && [...byHand].some((i) => copies(i).length)) return 'no_copy_for_hand'
    const kind = $dsMove.get().notice?.kind
    if (damaged() && losses <= 1 && !told && !['interrupted', 'other'].includes(kind)) return 'never_silent'
    if (kind === 'interrupted') {
      const still = mains.map((_, i) => inScreen(i)).filter((_, i) => !byHand.has(i))
      if (set) still.push(s.shape(set).parent.id === screen)
      // without the lock of the file, what the user added or moved cannot be told from damage
      // the run's copy gone and only the user's left in the screen is rightly asked about
      const onlyUsers = mains.some((_, i) => !inScreen(i) && !byHand.has(i) && copies(i).length && !ours(i).length)
      if (!spoil.blind && !damaged() && !onlyUsers && !blurred && !old && !(touched && losses) && (still.every(Boolean) || still.every((x) => !x))) return 'no_false_alarm'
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
    expect(await first(RUNS, { edits: true }, reached)).toBeNull()
    expect([...reached].sort()).toEqual([
      'a grid screen', 'a home made by the run', 'a question about damage', 'continued', 'ignored', 'reloaded while a copy waits',
      'reloaded with a unit extra', 'reloaded with a unit missing', 'reloaded with a unit untouched', 'reloaded with a unit whole',
      'somebody else changed a neighbour', 'the browser ahead of the file',
      'a question without Continue', 'put back after a change by hand', 'the user turned a screen', 'the user resized a screen',
      'the user added a layer', 'the user resized an original', 'the user resized a copy',
      'a repair refused', 'a variant set', 'the user added a copy', 'the user moved a copy', 'the user moved a main home',
      'a screen without layout', 'a row that closes up', 'the user moved a screen', 'a layer before was widened',
      'a layer before was deleted', 'continued after a change by hand',
      'the user edited inside a copy', 'the user edited inside an original',
    ].sort())
  }, 600000)

  it.each([
    ['no lock in the browser', 'never_silent', () => { sabotage.browser = true }, {}],
    ['no lock in the file after a reload', 'never_silent', () => {}, { noFile: true }],
    ['a verdict that does not look at the copy', 'never_silent', () => {}, { noCopy: true }],
    ['locks that go with a unit unchecked', 'cleared_when_checked', () => {}, { early: true }],
    ['a verdict that does not see a screen move', 'hands_off_changed', () => {}, { noFrame: true, blind: true }],
    ['a check that always passes', 'cleared_when_checked', () => { sabotage.alwaysPasses = true }, { keeps: true }],
    ['a Go back that resizes the original', 'go_back_sure', () => { sabotage.resizes = true }, {}],
    ['a repair that writes a neighbour', 'hands_off', () => {}, { neighbour: true }],
    ['a comparison that sees nothing inside a copy', 'edited_kept', () => { sabotage.blindInside = true }, { edits: true }],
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
