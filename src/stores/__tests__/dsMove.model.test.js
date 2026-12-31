// SRS-25 AC-1 (relocation on one page): the module srs25_one_page of the Quint model followed on the real store,
// handlers and kind. Seeded walks on a fake file; MODEL_RUNS for more of them. Not followed here: the question after an
// interruption (moveLock.model.test.js) and a unit that cannot be put back (its own tests), as the model reaches a
// half-done unit only between pages.
// The walks with `ways` add one step the model has not: the user takes a way out (FR-5.11), which moves the home
// between the two pages.
import { describe, it, expect, afterEach, vi } from 'vitest'
import { $dsMove, approve, makePlan, startRun, stopRun, cancelPlan, takeWayOut, __setDsMoveTransport, resetDsMoveStoreForTests } from '../dsMoveStore.js'
import { __setDsHomeTransport, resetDsHomeStoreForTests } from '../dsHomeStore.js'
import { $streamingMessage } from '../streamingMessageStore.js'
import { dispatchClientQuery } from '../../plugin/dispatch.js'
import { moveHandlers, resetMove } from '../../plugin/moveHandlers.js'
import { moveUnit } from '../../plugin/moveKind.js'
import { beginTurn, resetTurnState } from '../../plugin/api10/turnState.js'
import { ClientQueryType as T, PluginMessageType } from '../../types/types.js'
import { moveFile } from '../../plugin/__tests__/moveFixtures.js'
import { setRelocationBuilt } from '../../utils/relocationSwitch.js'

// SRS-25 §9.4: built and switched off; on for these tests
setRelocationBuilt(true)

const sabotage = vi.hoisted(() => ({ reduce: null, plan: null, save: false }))
vi.mock('../../utils/dsMove.js', async (original) => {
  const real = await original()
  return {
    ...real,
    runReducer: (s, e) => sabotage.reduce?.(s, e, real.runReducer) ?? real.runReducer(s, e),
    buildPlan: (args) => (sabotage.plan ? sabotage.plan(real.buildPlan(args), args) : real.buildPlan(args)),
  }
})
vi.mock('../../plugin/api10/versions.js', async (original) => {
  const real = await original()
  return { ...real, handleSaveVersion: (p) => (sabotage.save ? { success: true, payload: { label: p.label } } : real.handleSaveVersion(p)) }
})

const RUNS = Number(process.env.MODEL_RUNS ?? 300)
const STEPS = 40
const kind = { ...moveUnit }
const runs = { begin: moveHandlers[T.MOVE_BEGIN].run, unit: moveHandlers[T.MOVE_UNIT].run }

const random = (seed) => {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6D2B79F5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), a | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const post = (type, payload) => window.dispatchEvent(new MessageEvent('message', { data: { type, payload } }))

function reset() {
  resetDsMoveStoreForTests()
  resetDsHomeStoreForTests()
  resetMove()
  resetTurnState()
  $streamingMessage.set(null)
}

afterEach(() => {
  Object.assign(sabotage, { reduce: null, plan: null, save: false })
  Object.assign(moveUnit, kind)
  moveHandlers[T.MOVE_BEGIN].run = runs.begin
  moveHandlers[T.MOVE_UNIT].run = runs.unit
  reset()
  delete globalThis.penpot
})

/** Component 1 in a screen on the home's page, 2 and 3 in screens of another page (`two`: 2 on the home's too), 4 at home. */
function world(two) {
  const s = moveFile()
  s.f.penpot.currentFile.setSharedPluginData('penpot-ai-wizard', 'ds.home',
    JSON.stringify({ v: 1, home: { pageId: s.p1.id, boardId: s.home } }))
  const screens = [s.screen('flex'), two ? s.screen('flex') : s.board('Second', {}, s.p2.id), s.board('Third', {}, s.p2.id)]
  const mains = [...screens.map((id, i) => s.main(id, `Button / ${i + 1}`)), s.main(s.home, 'Button / 4')]
  const far = s.board('Uses', {}, s.p2.id)
  const comps = mains.map((main, i) => {
    const component = s.componentOf(main)
    const copy = component.instance()
    s.shape(far).appendChild(copy)
    return { n: i + 1, main, id: component.id, screen: screens[i] ?? null, far: copy.id, here: i === 0 || (two && i === 1) }
  })
  return { ...s, comps }
}

const inScreen = (w, c) => w.shape(c.main)?.parent.id === c.screen
const copiesIn = (w, c) => (c.screen ? w.kids(c.screen).filter((id) => id !== c.main && w.shape(id).component?.()?.id === c.id) : [])

const homeNow = (w) => JSON.parse(w.f.penpot.currentFile.getSharedPluginData('penpot-ai-wizard', 'ds.home')).home
const pageOf = (w, id) => w.f.penpot.currentFile.pages.find((p) => p.getShapeById(id))?.id
/** The COMPONENTS board of the second page, or null while there is none. */
const secondBoard = (w) => w.f.penpot.currentFile.pages.find((p) => p.id === w.p2.id).root.children.find((s) => s.name === 'COMPONENTS')?.id ?? null

/** The invariants of one_page_inv, read from the file and from the log of writes. */
function broken(w, log) {
  const out = []
  const record = JSON.parse(w.record() ?? 'null')
  for (const c of w.comps) {
    // the home of the moment: a way out changes it
    const here = !!c.screen && pageOf(w, c.screen) === homeNow(w).pageId
    const main = w.shape(c.main)
    const whole = main && main.component?.()?.id === c.id && w.shape(c.far)?.component?.()?.id === c.id
    if (!whole) {
      out.push('none_lost')
      continue
    }
    const copies = copiesIn(w, c)
    if (c.screen && !inScreen(w, c) && !copies.length && !log.userGone.has(c.n)) out.push('no_hole')
    if (here && inScreen(w, c) && copies.length) out.push('same_page_whole')
    if (c.screen && inScreen(w, c) && copies.length && record?.c !== c.id) out.push('half_is_recorded')
    if (copies.length > 1 || (c.n === 4 && main.parent.id !== w.home)) out.push('idempotent')
    if (c.screen && pageOf(w, c.main) !== pageOf(w, c.screen)) out.push('other_page_left')
    // a unit that was moved while its page was the home's stays where it is after a way out
    if (c.screen && !log.ways && !here && (!inScreen(w, c) || copies.length || record?.c === c.id)) out.push('other_page_left')
  }
  return [...out, ...log.oops]
}

/** One walk. Returns the first broken invariant, and notes what the walk reached. */
async function walk(seed, reached, { approves = true, deaf = false, two = false, ways = false } = {}) {
  reset()
  const next = random(seed)
  const chance = (p) => next() < p
  const w = world(two)
  const log = { oops: [], userGone: new Set(), ways }
  let seen = new Set()
  let turn = false
  let dead = false
  let failed = false
  let version = false
  let failedBefore = false

  const user = {
    edit: () => {
      const c = w.comps[Math.floor(next() * 3)]
      const component = w.shape(c.main)?.component?.()
      if (component) component.name = `${component.name.split(' v')[0]} v${Math.floor(next() * 9)}`
    },
    deleteCopy: () => {
      const c = w.comps[Math.floor(next() * 3)]
      const [copy] = copiesIn(w, c)
      if (!copy) return
      w.shape(copy).remove()
      if (!inScreen(w, c)) log.userGone.add(c.n)
    },
    turn: () => {
      turn = true
      beginTurn({ label: 'x', turnId: `t${seed}` })
      if (!deaf) $streamingMessage.set({ isStreaming: true })
    },
    endTurn: () => {
      turn = false
      resetTurnState()
      $streamingMessage.set(null)
    },
  }
  const duringRun = () => {
    if (chance(0.1)) user.edit()
    else if (chance(0.06)) stopRun()
    else if (chance(0.08)) user.turn()
    else if (chance(0.07)) {
      w.f.setActivePage(w.p2.id)
      post(PluginMessageType.PAGE_CHANGE, { pageId: w.p2.id })
    } else if (chance(0.04)) dead = true
    // Penpot ignores the move of this unit
    w.f.control.ignore = chance(0.2)
      ? (name, id) => name === 'appendChild' && w.comps.some((c) => c.main === id && w.shape(id).parent.id === c.screen)
      : null
  }

  const transport = async (type, payload) => {
    if (dead) throw new Error('closed')
    if (type === T.MOVE_UNIT) duringRun()
    if (dead) throw new Error('closed')
    const c = type === T.MOVE_UNIT ? w.comps.find((x) => x.main === payload.target.id) : null
    const name = c && w.shape(c.main)?.component?.()?.name
    const wasTurn = turn
    // no write takes a unit to another page than its screen's
    const across = c && pageOf(w, payload.expects.homeId) !== pageOf(w, c.screen)
    const versions = w.f.versionsRaw.length
    const reply = await dispatchClientQuery(type, payload)
    if (type === T.MOVE_BEGIN && reply.success) {
      version = w.f.versionsRaw.length > versions
      failed = false
    }
    if (c && reply.success) {
      const { fixed = [], failed: bad = [] } = reply.payload
      if (failed && (fixed.length || bad.length)) log.oops.push('stops_on_failure')
      if (fixed.length) {
        if (across) log.oops.push('other_page_left')
        if (ways && c.n > 1) reached.add('moved on the second page')
        if (!seen.has(`${c.id}|${name}`)) log.oops.push('writes_approved')
        if (!version) log.oops.push('version_first')
        if (wasTurn) log.oops.push('no_write_in_turn')
        if (c.n === 1 && copiesIn(w, c).length === 1) reached.add('moved')
        if (failedBefore) reached.add('moved after a failure')
      }
      if (reply.payload.skipped?.length) reached.add('skipped')
      if (bad.length) {
        failed = true
        failedBefore = true
      }
    }
    // the user is back on the page of the home between two runs, mostly
    if (type === T.MOVE_END) w.f.control.ignore = null
    return reply
  }
  __setDsMoveTransport(transport)
  __setDsHomeTransport((type, payload) => dispatchClientQuery(type, payload))

  const wayOut = async () => {
    const second = homeNow(w).pageId === w.p1.id
    await takeWayOut({ way: 'board', pageId: second ? w.p2.id : w.p1.id, boardId: second ? secondBoard(w) : w.home })
    if ($dsMove.get().state === 'planned') {
      seen = new Set()
      reached.add('planned a board to be made')
    }
    if (homeNow(w).pageId === w.p2.id) reached.add('home on the second page')
  }

  for (let i = 0; i < STEPS; i += 1) {
    if (ways && chance(0.12)) await wayOut()
    const at = next()
    if (at < 0.08) user.edit()
    else if (at < 0.14) user.deleteCopy()
    else if (at < 0.18) user.turn()
    else if (at < 0.3) user.endTurn()
    else if (at < 0.48) {
      await makePlan()
      if ($dsMove.get().state === 'planned') seen = new Set()
    } else if (at < 0.64) {
      approve()
      const { state, plan } = $dsMove.get()
      if (state === 'approved') seen = new Set(plan.units.filter((u) => u.on).map((u) => `${u.componentIds[0]}|${u.state.name}`))
    } else if (at < 0.66) {
      cancelPlan()
    } else if (at < 0.92) {
      if (!approves || $dsMove.get().state === 'approved') {
        w.f.setActivePage(w.p1.id)
        await startRun()
        const { state, run } = $dsMove.get()
        if (state === 'failed' && !run.stuck) reached.add('stopped by a failure')
        if (state === 'paused') reached.add(`paused by a ${run.reason}`)
        if ((state === 'done' || (state === 'failed' && !run.stuck)) && w.comps.some((c) => c.screen && inScreen(w, c) && copiesIn(w, c).length)) log.oops.push('no_leftover')
      }
    } else {
      w.f.setActivePage(w.p1.id)
    }
    if (dead) {
      // the plugin was closed: what was in memory is gone, the file stays
      reached.add('closed inside a run')
      reset()
      __setDsMoveTransport(transport)
      __setDsHomeTransport((type, payload) => dispatchClientQuery(type, payload))
      dead = false
      turn = false
    }
    const bad = broken(w, log)
    if (bad.length) return bad[0]
  }
  return null
}

/** The first walk that breaks something, or null when none of `count` does. */
async function first(count, options, reached = new Set()) {
  for (let seed = 1; seed <= count; seed += 1) {
    const bad = await walk(seed, reached, options)
    if (bad) return bad
  }
  return null
}

describe('SRS-25 the model of a move on one page, on the real code', () => {
  it('AC-1 (FR-5.3 to FR-5.9, FR-5.11): every invariant holds after every step, and the walks are not empty', async () => {
    const reached = new Set()
    expect(await first(RUNS, {}, reached)).toBeNull()
    expect([...reached].sort()).toEqual([
      'closed inside a run', 'moved', 'moved after a failure', 'paused by a page', 'paused by a stop', 'paused by a turn', 'skipped',
      'stopped by a failure',
    ])
  }, 600000)

  const approvedAtOnce = (s, e, real) => {
    if (e.type !== 'planned') return null
    const planned = real(s, e)
    return { ...planned, state: 'approved', approvedId: planned.plan.id }
  }
  const after = (run) => { moveHandlers[T.MOVE_UNIT].run = run }

  it.each([
    ['the store starts without approval', 'writes_approved', () => { sabotage.reduce = approvedAtOnce }, { approves: false }],
    ['a new plan keeps the approval', 'writes_approved', () => {
      let approved = false
      sabotage.reduce = (s, e, real) => {
        approved ||= e.type === 'approve'
        return approved ? approvedAtOnce(s, e, real) : null
      }
    }],
    ['"same" is always true', 'writes_approved', () => { moveUnit.same = () => true }],
    ['the kind waits between the copy and the move', 'same_page_whole', () => {
      moveUnit.write = (target, pp, args, expects, made) => {
        made.copy = pp.currentPage.getShapeById(target.id).component().instance()
        pp.currentPage.getShapeById(expects.parentId).appendChild(made.copy)
      }
      moveUnit.wrote = () => true
      moveUnit.settle = (target, pp, args, expects, made, go) => {
        if (!go) return 'skipped'
        pp.currentPage.getShapeById(expects.homeId).appendChild(pp.currentPage.getShapeById(target.id))
        return 'fixed'
      }
    }],
    // with one unit on the page no run has a second write, so this walk has two
    ['the run goes on after a failure', 'stops_on_failure', () => { sabotage.reduce = (s, e) => (e.type === 'unit-failed' ? s : null) }, { two: true }],
    ['the main is removed and rebuilt', 'none_lost', () => {
      moveUnit.write = (target, pp) => pp.currentPage.getShapeById(target.id).remove()
      moveUnit.wrote = () => true
      moveUnit.settle = () => 'fixed'
    }],
    ['MOVE_BEGIN ignores the version', 'version_first', () => { sabotage.save = true }],
    ['the handlers are deaf to the turn', 'no_write_in_turn', () => {
      after((payload, ctx) => runs.unit(payload, { ...ctx, turn: () => ({ active: false }) }))
      moveHandlers[T.MOVE_BEGIN].run = (payload, ctx) => runs.begin(payload, { ...ctx, turn: () => ({ active: false }) })
    }, { deaf: true }],
  ])('AC-1: with %s the walks break %s', async (_name, invariant, set, options) => {
    set()
    expect(await first(RUNS, options)).toBe(invariant)
  }, 600000)

  it('AC-14 (FR-5.11): the invariants hold while ways out move the home between the two pages', async () => {
    const reached = new Set()
    expect(await first(RUNS, { ways: true }, reached)).toBeNull()
    expect([...reached]).toEqual(expect.arrayContaining(['planned a board to be made', 'home on the second page', 'moved on the second page', 'moved']))
  }, 600000)

  it('AC-1 (FR-5.7): with two units on the page a run stops at the failure', async () => {
    expect(await first(RUNS, { two: true })).toBeNull()
  }, 600000)

  it('AC-1 (FR-5.11): a plan that lists a unit of another page still leaves it where it is', async () => {
    sabotage.plan = (plan, { states }) => {
      const other = plan.left.filter((u) => u.why === 'other-page')
      const units = other.map((u) => {
        const state = states.find((s) => s.id === u.id)
        return {
          id: u.id, componentIds: state.componentIds, name: u.name, family: 'Button', from: u.where,
          to: { pageId: u.where.pageId, boardId: plan.units[0]?.to.boardId ?? 'none' }, copies: 0, kind: state.kind, lands: 'flow', on: true, state,
        }
      })
      return { ...plan, units: [...plan.units, ...units], left: plan.left.filter((u) => !other.includes(u)), pages: [...new Map([...plan.units, ...units].map((u) => [u.from.pageId, u.from])).values()] }
    }
    expect(await first(Math.min(RUNS, 60), {})).toBeNull()
  }, 600000)
})
