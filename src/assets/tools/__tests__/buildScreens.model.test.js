// The model of specs/quint/srs34_parallel_build.qnt walked on the real code: seeded walks of up to 40 steps,
// with the model's bounds (4 screens, 3 places, 2 scripts per screen, 0 to 6 calls of the budget left). Real:
// buildScreens, createLimiter, createMutex, runScript, the turn budget, checkDelegation and the board handler on
// a fake page. Driven by the test: the Drawers, the script engine and whether a board can be counted. The invariants
// are those of the model.
// @covers SRS-34 FR-8.2 FR-8.3 FR-8.4 FR-8.5 FR-8.6 FR-8.7 FR-8.8
import { installStorage } from '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest'
// first: the tool modules and the stores import each other; the app reaches them through the tools store
import '@/stores/toolsStore'
import { createFakePenpot10 } from '@/plugin/api10/testing/fakePenpot10'
import { handleScreenBoards, SCREEN_GAP } from '@/plugin/screenBoards'
import { dispatchClientQuery } from '@/plugin/dispatch'
import { buildScreens } from '../buildScreensTool'
import { createLimiter } from '@/utils/screenBuild'
import { runScript, createMutex } from '@/codeMode/runScript'
import { resetTurnBudget, takeTurnBudget, getTurnBudgetUse, TURN_LIMITS } from '@/stores/turnBudget'
import { startStreaming, addToolCall, finalizeStreaming, resetUserStop, getToolCallById } from '@/stores/streamingMessageStore'
import { ClientQueryType } from '@/types/types'

const N = 4
const PLACES = 3
const MAX_SCRIPTS = 2
const STEPS = 40
const WALKS = 300

const rng = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647
const flush = async () => { for (let i = 0; i < 3; i += 1) await vi.advanceTimersByTimeAsync(0) }
const seen = { threeAtOnce: false, twoWaiting: false, allDone: false, mixed: false, stoppedKeeps: false, noBudget: false, unreadDone: false, unreadEmpty: false, unreadStuck: false }

beforeAll(() => {
  installStorage()
  vi.useFakeTimers()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterAll(() => {
  delete globalThis.penpot
  vi.useRealTimers()
  vi.restoreAllMocks()
})

async function walk(seed) {
  const random = rng(seed * 7919 + 1)
  const pick = (list) => list[Math.floor(random() * list.length)]
  const fake = createFakePenpot10()
  globalThis.penpot = fake.penpot
  // Penpot may ignore the removal of some boards
  const stuck = new Set() // screen indexes whose empty board stays
  let ignores = () => false
  fake.control.ignore = (name, id) => name === 'remove' && ignores(id)
  // something already on the page, so the row starts at a different place
  const origin = pick([0, 500, 3000])
  if (origin) {
    const r = penpot.createRectangle()
    r.x = origin - 200 - 100
  }
  const before = Array.from(penpot.currentPage.root.children).map((s) => s.id)

  resetTurnBudget()
  resetUserStop()
  // as the model's stepNoTrouble: nothing fails, nobody stops
  const calm = seed % 10 === 0
  const budget = calm ? 6 : Math.floor(random() * 7)
  for (let i = 0; i < TURN_LIMITS.delegations - budget; i += 1) takeTurnBudget('delegations')
  startStreaming('m', 'penpot-wizard')
  addToolCall({ toolCallId: 'c', toolName: 'build-screens', state: 'started' })

  const mutex = createMutex()
  const stop = new AbortController()
  const workers = new Map() // screen index -> stand-in Drawer
  const running = [] // engine runs in flight
  const asks = [] // scripts in the order they were asked
  const broken = [] // invariants seen broken inside the engine
  let unreadable = false // the count asked for next finds no board
  const boards = () => Array.from(penpot.currentPage.root.children).filter((s) => !before.includes(s.id))
  const ended = (i) => workers.get(i)?.ended
  const active = () => [...workers.values()].filter((w) => !w.ended)

  const engine = {
    id: 'plugin',
    prepareMode: 'instrument',
    probe: async () => ({ ok: true }),
    run: (request) => new Promise((resolve) => {
      const ask = asks.find((a) => a.id === request.runId)
      // noted, not asserted here: runScript would swallow the failure
      if (stop.signal.aborted) broken.push('inv_stop: a script started after Stop')
      if (ended(ask.screen)) broken.push('inv_no_ghost: a script of a Drawer that ended')
      if (asks.slice(0, asks.indexOf(ask)).some((a) => !a.started && !a.signal.aborted)) broken.push('inv_fifo')
      ask.started = true
      const run = { screen: ask.screen }
      const end = (outcome) => {
        const at = running.indexOf(run)
        if (at < 0) return
        running.splice(at, 1)
        resolve(outcome)
      }
      run.end = () => {
        const board = penpot.currentPage.getShapeById(workers.get(ask.screen).board)
        board.appendChild(penpot.createRectangle())
        workers.get(ask.screen).drawn += 1
        end({ ok: true })
      }
      // the plugin cancels a script whose signal aborts
      request.signal.addEventListener('abort', () => end({ ok: false, error: { name: 'Aborted', message: 'cancelled' } }), { once: true })
      running.push(run)
    }),
  }

  const runDrawer = (args) => new Promise((resolve, reject) => {
    const i = Number(args.query.screen.name.split(' ')[1])
    // noted, not asserted here: the tool would take the failure as the Drawer's
    if (stop.signal.aborted) broken.push('inv_stop: a Drawer started after Stop')
    if (!boards().some((b) => b.id === args.query.board.id)) broken.push('inv_framed')
    workers.set(i, {
      i, board: args.query.board.id, signal: args.abortSignal, ended: false, drawn: 0, asked: 0, pending: 0, outcome: null,
      finish(outcome, cannotCount = false) {
        unreadable = cannotCount
        this.ended = true
        this.outcome = stop.signal.aborted ? 'stopped' : outcome
        if (outcome === 'fail') reject(new Error('the provider failed'))
        else resolve('report')
      },
    })
  })

  ignores = (id) => {
    const w = [...workers.values()].find((x) => x.board === id)
    if (!w || random() >= 0.3) return false
    stuck.add(w.i)
    return true
  }

  let result
  const tool = buildScreens({
    style: 's',
    screens: Array.from({ length: N }, (_, i) => ({ name: `Screen ${i}`, width: pick([390, 768, 1440]), height: 844, content: 'c' })),
  }, { toolCallId: 'c', abortSignal: stop.signal }, {
    send: async (type, payload) => {
      if (type === ClientQueryType.SCREEN_BOARDS) return handleScreenBoards(payload)
      if (type === ClientQueryType.GET_FILE_TREE) {
        return unreadable ? { success: true, payload: { pages: [] } } : dispatchClientQuery(type, payload)
      }
      return { success: true, payload: { counts: { errors: 0, warnings: 0 } } }
    },
    queue: async (fn, signal) => {
      const release = await mutex.acquire(signal)
      if (release === 'aborted') return { aborted: true }
      try { return await fn() } finally { release() }
    },
    places: createLimiter(PLACES),
    runDrawer,
  }).then((r) => { result = r })

  const scriptResults = []
  const actions = (drain) => {
    const list = []
    for (const w of active()) {
      if (w.asked < MAX_SCRIPTS && w.pending === 0 && (!drain || calm)) {
        const ask = () => {
          w.asked += 1
          w.pending += 1
          const id = `${w.i}:${w.asked}`
          asks.push({ id, screen: w.i, signal: w.signal, started: false })
          scriptResults.push(runScript({
            code: 'return 1', signal: w.signal, toolCallId: id, deps: { mutex, engines: [engine], debug() {} },
          }).then((r) => { w.pending -= 1; return r }))
        }
        list.push(ask, ask, ask)
      }
      if (w.pending === 0 && (drain || random() < 0.4) && (!calm || w.drawn)) {
        list.push(() => w.finish('done'), () => w.finish('done'), () => w.finish('done', true))
      }
      if (!calm && (random() < 0.12 || drain)) list.push(() => w.finish('fail'))
    }
    for (const run of running) list.push(run.end)
    if (!calm && !drain && !stop.signal.aborted && random() < 0.08) list.push(() => stop.abort())
    // a long wait, so a time limit on the queue would show
    if (!drain && random() < 0.1) list.push(() => vi.advanceTimersByTimeAsync(10_000))
    return list
  }

  const check = () => {
    expect(broken).toEqual([])
    const row = boards().sort((a, b) => a.x - b.x)
    row.slice(1).forEach((b, i) => expect(b.x - (row[i].x + row[i].width), 'inv_apart').toBeGreaterThanOrEqual(SCREEN_GAP))
    expect(active().length, 'inv_limit').toBeLessThanOrEqual(PLACES)
    expect(workers.size, 'inv_budget').toBeLessThanOrEqual(budget)
    expect(getTurnBudgetUse().delegations).toBeLessThanOrEqual(TURN_LIMITS.delegations)
    expect(running.length, 'inv_one_script').toBeLessThanOrEqual(1)
    for (const w of active()) {
      if (!stop.signal.aborted) expect(w.signal.aborted, 'inv_alone').toBe(false)
      expect(row.some((b) => b.id === w.board), 'inv_framed').toBe(true)
    }
    for (const run of running) expect(ended(run.screen), 'inv_no_ghost').toBe(false)
    for (const w of workers.values()) {
      if (w.outcome !== 'done') continue
      const { state } = getToolCallById(`c:${w.i}`)
      w.unread ||= !result && state === 'started'
      // a drawn screen is never shown as failed, also while it waits for the removal
      if (w.drawn && !stop.signal.aborted) {
        expect(state, 'inv_drawn_done').not.toBe('error')
        if (result) expect(result.payload.screens[w.i].status, 'inv_drawn_done').toBe('done')
      }
    }
    seen.threeAtOnce ||= active().length === 3
    seen.twoWaiting ||= mutex.pending() >= 2
  }

  await flush()
  check()
  for (let step = 0; step < STEPS && !result; step += 1) {
    const list = actions(false)
    if (!list.length) break
    await pick(list)()
    await flush()
    check()
  }
  for (let step = 0; step < 100 && !result; step += 1) {
    const list = actions(true)
    if (list.length) await pick(list)()
    await flush()
    check()
  }
  expect(result, 'inv_all: the tool returns').toBeDefined()
  await tool
  const scripts = await Promise.all(scriptResults)
  expect(scripts.filter((r) => r.error?.type === 'Busy'), 'inv_never_busy').toEqual([])

  const screens = result.payload.screens
  expect(screens, 'inv_all: one result per screen').toHaveLength(N)
  expect(active(), 'inv_all: every Drawer ended').toEqual([])
  const left = new Set(boards().map((b) => b.id))
  screens.forEach((screen, i) => {
    const w = workers.get(i)
    const drawn = w?.drawn ?? 0
    expect(['done', 'failed', 'stopped']).toContain(screen.status)
    if (screen.status === 'done') expect(drawn, 'inv_done_drawn').toBeGreaterThan(0)
    expect(screen.boardId === null, 'inv_clean').toBe(drawn === 0 && !stuck.has(i))
    if (screen.boardId) expect(left.has(screen.boardId), 'inv_keep').toBe(true)
    // what happened to this Drawer alone decides its result
    // an unchecked screen is stopped by a Stop that comes before the removal answered
    if (w?.outcome === 'done') {
      expect(screen.status, 'inv_alone').toBe(w.unread && stop.signal.aborted ? 'stopped' : drawn ? 'done' : 'failed')
    }
    if (w?.outcome === 'fail') expect(screen.status, 'inv_alone').toBe('failed')
    if (w?.outcome === 'stopped') expect(screen.status, 'inv_stop').toBe('stopped')
    // never started: no budget left (failed, also if Stop came later), or Stop
    if (!w) expect(stop.signal.aborted && workers.size < budget ? ['stopped'] : ['failed', 'stopped']).toContain(screen.status)
    if (!w && !stop.signal.aborted) expect(screen.status).toBe('failed')
  })
  expect(left.size, 'inv_clean').toBe(screens.filter((s) => s.boardId).length)

  seen.allDone ||= screens.every((s) => s.status === 'done')
  seen.mixed ||= screens.some((s) => s.status === 'done') && screens.some((s) => s.status === 'failed')
  seen.stoppedKeeps ||= stop.signal.aborted && left.size > 0 && left.size < N
  seen.noBudget ||= budget < N && workers.size === budget
  for (const w of workers.values()) {
    seen.unreadDone ||= !!w.unread && screens[w.i].status === 'done'
    seen.unreadEmpty ||= !!w.unread && screens[w.i].status === 'failed' && !w.drawn
    seen.unreadStuck ||= !!w.unread && stuck.has(w.i)
  }
  finalizeStreaming()
}

describe('SRS-34 FR-8: the model on the real code', () => {
  it(`holds its invariants in ${WALKS} walks and reaches its witnesses`, async () => {
    for (let seed = 1; seed <= WALKS; seed += 1) {
      try {
        await walk(seed)
      } catch (error) {
        error.message = `walk ${seed}: ${error.message}`
        throw error
      }
    }
    expect(seen).toEqual({ threeAtOnce: true, twoWaiting: true, allDone: true, mixed: true, stoppedKeeps: true, noBudget: true, unreadDone: true, unreadEmpty: true, unreadStuck: true })
  }, 120_000)
})
