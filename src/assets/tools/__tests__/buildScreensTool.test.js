// SRS-34 FR-8: the build-screens tool with the real stores, limiter, queue and board handler; the plugin
// and the Drawers are stand-ins.
// @covers SRS-34 FR-8.1 FR-8.2 FR-8.3 FR-8.5 FR-8.6 FR-8.7 FR-8.8 FR-8.9
import { installStorage } from '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
// first: the tool modules and the stores import each other; the app reaches them through the tools store
import '@/stores/toolsStore'
import { createFakePenpot10 } from '@/plugin/api10/testing/fakePenpot10'
import { handleScreenBoards } from '@/plugin/screenBoards'
import { dispatchClientQuery } from '@/plugin/dispatch'
import { beginTurn, resetTurnState } from '@/plugin/api10/turnState'
import { buildScreens, buildScreensTool } from '../buildScreensTool'
import { createLimiter, MAX_DRAWERS } from '@/utils/screenBuild'
import { resetTurnBudget, takeTurnBudget, TURN_LIMITS } from '@/stores/turnBudget'
import {
  startStreaming, addToolCall, getToolCallById, createAbortController, requestUserStop, resetUserStop,
} from '@/stores/streamingMessageStore'
import { runScript, createMutex } from '@/codeMode/runScript'
import { ClientQueryType } from '@/types/types'

let fake
let sent
let controller

beforeEach(() => {
  installStorage()
  fake = createFakePenpot10()
  globalThis.penpot = fake.penpot
  sent = []
  resetTurnBudget()
  resetTurnState()
  resetUserStop()
  startStreaming('m1', 'penpot-wizard')
  controller = createAbortController()
  addToolCall({ toolCallId: 'call-1', toolName: 'build-screens', state: 'started' })
})
afterEach(() => { delete globalThis.penpot })

const send = async (type, payload) => {
  sent.push({ type, payload })
  if (type === ClientQueryType.SCREEN_BOARDS) return handleScreenBoards(payload)
  if (type === ClientQueryType.GET_FILE_TREE) return dispatchClientQuery(type, payload)
  return { success: true, payload: { counts: { errors: 0, warnings: 1 } } }
}

const screens = (n) => Array.from({ length: n }, (_, i) => ({
  name: `${i + 1} Screen`, width: 390, height: 844, content: `content ${i + 1}`,
}))

const draw = (boardId) => fake.penpot.currentPage.getShapeById(boardId).appendChild(fake.penpot.createRectangle())

/** A Drawer that draws in its board and reports. */
const drawing = async ({ query }) => { draw(query.board.id); return 'report' }

/** Drawers that wait for the test: end(i) or fail(i) by screen number. */
function held() {
  const open = new Map()
  const seen = []
  let peak = 0
  let running = 0
  const run = vi.fn((args) => new Promise((resolve, reject) => {
    const n = Number(args.query.screen.name.split(' ')[0])
    seen.push(args)
    running += 1
    peak = Math.max(peak, running)
    const done = () => { running -= 1; open.delete(n) }
    args.abortSignal.addEventListener('abort', () => {
      if (open.has(n)) { done(); reject(Object.assign(new Error('aborted'), { name: 'AbortError' })) }
    })
    open.set(n, {
      end: () => { done(); draw(args.query.board.id); resolve('report') },
      fail: (message) => { done(); reject(new Error(message)) },
    })
  }))
  return { run, seen, open, peak: () => peak }
}

const tick = () => new Promise((r) => setTimeout(r, 0))
const until = async (cond) => { for (let i = 0; i < 200 && !cond(); i += 1) await tick() }

const run = (input, deps, options = {}) => buildScreens(input, { toolCallId: 'call-1', ...options }, {
  send, places: createLimiter(MAX_DRAWERS), ...deps,
})
const child = (i, call = 'call-1') => getToolCallById(`${call}:${i}`)
const names = () => Array.from(penpot.currentPage.root.children).map((s) => s.name)

describe('the input', () => {
  const ok = (value) => buildScreensTool.inputSchema.safeParse(value).success
  it('AC-14: 2 to 8 screens with different names', () => {
    expect(ok({ style: 's', screens: screens(2) })).toBe(true)
    expect(ok({ style: 's', screens: screens(8) })).toBe(true)
    expect(ok({ style: 's', screens: screens(1) })).toBe(false)
    expect(ok({ style: 's', screens: screens(9) })).toBe(false)
    const twice = screens(2)
    twice[1].name = twice[0].name.toUpperCase()
    const r = buildScreensTool.inputSchema.safeParse({ style: 's', screens: twice })
    expect(r.error.issues[0].message).toBe('Two screens have the same name.')
  })
})

describe('SRS-34 FR-8.2: the boards first', () => {
  it('AC-14: no Drawer starts before the board message has answered', async () => {
    let answer
    const runDrawer = vi.fn(drawing)
    const call = run({ style: 's', screens: screens(2) }, {
      runDrawer,
      send: async (type, payload) => {
        if (type === ClientQueryType.SCREEN_BOARDS && !payload.removeEmpty) await new Promise((r) => { answer = r })
        return send(type, payload)
      },
    })
    await until(() => !!answer)
    await tick()
    expect(runDrawer).not.toHaveBeenCalled()
    answer()
    expect((await call).success).toBe(true)
    expect(runDrawer).toHaveBeenCalledTimes(2)
  })

  it('AC-14: when the boards cannot be made nothing starts and the tool says why', async () => {
    const runDrawer = vi.fn()
    const r = await run({ style: 's', screens: screens(2) }, {
      runDrawer, send: async () => ({ success: false, message: 'No page is open.' }),
    })
    expect(r).toEqual({
      success: false,
      message: 'No screen was started: the boards could not be made. No page is open.',
      payload: { error: 'boards' },
    })
    expect(runDrawer).not.toHaveBeenCalled()
    expect(getToolCallById('call-1').toolCalls).toBeUndefined()
  })
})

describe('SRS-34 FR-8.3: the Drawers', () => {
  it('AC-15: with 8 screens never more than 4 Drawers', async () => {
    const drawers = held()
    const call = run({ style: 's', screens: screens(8) }, { runDrawer: drawers.run })
    await until(() => drawers.open.size === 4)
    await tick()
    expect(drawers.run).toHaveBeenCalledTimes(4)
    expect(child(7).state).toBe('pending')
    while (drawers.run.mock.calls.length < 8 || drawers.open.size) {
      drawers.open.values().next().value?.end()
      await tick()
    }
    expect((await call).message).toBe('8 of 8 screens built.')
    expect(drawers.peak()).toBe(4)
  })

  it('AC-15: two calls at once share the 4 places, and their boards do not overlap', async () => {
    const drawers = held()
    const places = createLimiter(MAX_DRAWERS)
    addToolCall({ toolCallId: 'call-2', toolName: 'build-screens', state: 'started' })
    const calls = [
      run({ style: 's', screens: screens(3) }, { runDrawer: drawers.run, places }),
      buildScreens({ style: 's', screens: screens(3).map((s, i) => ({ ...s, name: `${i + 4} Screen` })) },
        { toolCallId: 'call-2' }, { send, places, runDrawer: drawers.run }),
    ]
    await until(() => drawers.open.size === 4)
    await tick()
    expect(drawers.open.size).toBe(4)
    while (drawers.run.mock.calls.length < 6 || drawers.open.size) {
      drawers.open.values().next().value?.end()
      await tick()
    }
    const results = await Promise.all(calls)
    expect(results.map((r) => r.success)).toEqual([true, true])
    expect(drawers.peak()).toBe(4)
    const xs = Array.from(penpot.currentPage.root.children).map((b) => b.x).sort((a, b) => a - b)
    expect(new Set(xs).size).toBe(6)
    xs.slice(1).forEach((x, i) => expect(x - xs[i]).toBeGreaterThanOrEqual(450))
  })

  it('AC-15: each Drawer takes one call of the budget; with 2 left, 2 screens start', async () => {
    for (let i = 0; i < TURN_LIMITS.delegations - 2; i += 1) takeTurnBudget('delegations')
    const runDrawer = vi.fn(drawing)
    const r = await run({ style: 's', screens: screens(4) }, { runDrawer })
    expect(runDrawer).toHaveBeenCalledTimes(2)
    expect(r.message).toBe('2 of 4 screens built. 2 failed.')
    expect(r.payload.screens.slice(2).map((s) => s.reason)).toEqual(Array(2).fill('No calls to other agents are left in this message.'))
  })

  it('AC-15: a refused delegation (too deep) fails the screens, with the reason, and starts no Drawer', async () => {
    const runDrawer = vi.fn(drawing)
    const r = await run({ style: 's', screens: screens(2) }, { runDrawer }, {
      experimental_context: { delegationChain: ['penpot-wizard', 'planner', 'designer', 'web-projects-director'] },
    })
    expect(runDrawer).not.toHaveBeenCalled()
    expect(r.payload.screens[0]).toMatchObject({ status: 'failed', reason: expect.stringMatching(/Delegation limit reached/) })
    expect(r.success).toBe(false)
  })

  it('FR-8.3: a Drawer gets the style, its content, its board id and the other names', async () => {
    const runDrawer = vi.fn(drawing)
    await run({ style: 'dark', screens: screens(3) }, { runDrawer }, {
      experimental_context: { modelId: 'm1', turnContext: ['<project-assets/>'] },
    })
    const [args] = runDrawer.mock.calls[1]
    expect(args).toMatchObject({
      id: 'drawer', parentToolCallId: 'call-1:1', modelId: 'm1', turnContext: ['<project-assets/>'],
      delegationChain: ['penpot-wizard', 'drawer'], failOnStreamError: true, failWhenCut: true,
    })
    expect(args.query).toMatchObject({
      style: 'dark', screen: { name: '2 Screen', content: 'content 2' }, otherScreens: ['1 Screen', '3 Screen'],
    })
    expect(JSON.stringify(args.query)).not.toContain('content 3')
    expect(args.query.board.id).toBe(child(1).input.boardId)
    expect(args).not.toHaveProperty('selection')
  })

  it('FR-8.9: its page block names its own board only', async () => {
    const runDrawer = vi.fn(drawing)
    await run({ style: 's', screens: screens(3) }, { runDrawer })
    const [args] = runDrawer.mock.calls[0]
    expect(args.page).toContain(`(id ${args.query.board.id})`)
    expect(args.page).toContain('2 other boards are on the page')
    expect(args.page).not.toContain('2 Screen')
    expect(args.page).not.toContain('Free place')
  })
})

describe('SRS-34 FR-8.5 to FR-8.8: failures, Stop, the result', () => {
  it('AC-16: one Drawer throws, the others end as done, and only its child is marked', async () => {
    const r = await run({ style: 's', screens: screens(3) }, {
      runDrawer: async (args) => {
        if (args.query.screen.name === '2 Screen') throw new Error('Rate limit reached')
        return drawing(args)
      },
    })
    expect(r.success).toBe(true)
    expect(r.message).toBe('2 of 3 screens built. 1 failed.')
    expect(r.payload.screens.map((s) => s.status)).toEqual(['done', 'failed', 'done'])
    expect(r.payload.screens[1]).toMatchObject({ reason: 'Rate limit reached', boardId: null })
    expect([0, 1, 2].map((i) => child(i).state)).toEqual(['success', 'error', 'success'])
    expect(child(1).output.message).toBe('Rate limit reached')
    expect(getToolCallById('call-1').state).toBe('started')
  })

  it('AC-16: after Stop no Drawer starts, the waiting ones are stopped and each screen has a result', async () => {
    const drawers = held()
    const call = run({ style: 's', screens: screens(8) }, { runDrawer: drawers.run }, { abortSignal: controller.signal })
    await until(() => drawers.open.size === 4)
    drawers.open.get(1).end()
    await until(() => drawers.run.mock.calls.length === 5)
    requestUserStop()
    // said at once, before the tool has ended
    expect([1, 2, 3, 4, 5, 6, 7].map((i) => child(i).output.payload.status)).toEqual(Array(7).fill('stopped'))
    const r = await call
    expect(drawers.run).toHaveBeenCalledTimes(5)
    expect(r).toMatchObject({ success: false, message: 'Stopped by the user. 1 of 8 screens built.' })
    expect(r.payload.screens.map((s) => s.status)).toEqual(['done', ...Array(7).fill('stopped')])
    expect(names()).toEqual(['1 Screen'])
    expect(r.payload.screens[0]).toMatchObject({ boardId: expect.any(String), layout: null })
    expect(sent.some((m) => m.type === ClientQueryType.CHECK_LAYOUT)).toBe(false)
  })

  it('AC-16: Stop while the boards are being made: no Drawer starts and the boards go', async () => {
    const runDrawer = vi.fn(drawing)
    const r = await run({ style: 's', screens: screens(2) }, {
      runDrawer,
      send: async (type, payload) => {
        const answer = await send(type, payload)
        if (!payload.removeEmpty) requestUserStop()
        return answer
      },
    }, { abortSignal: controller.signal })
    expect(runDrawer).not.toHaveBeenCalled()
    expect(r.payload.screens.map((s) => s.status)).toEqual(['stopped', 'stopped'])
    expect(names()).toEqual([])
    expect(child(1).output.payload.status).toBe('stopped')
  })

  it('AC-16: a turn stopped before the call creates nothing', async () => {
    requestUserStop()
    const r = await run({ style: 's', screens: screens(2) }, { runDrawer: vi.fn() })
    expect(r).toEqual({ success: false, message: 'The user stopped this turn.' })
    expect(sent).toEqual([])
  })

  it('AC-16: a script of a Drawer that failed leaves the queue', async () => {
    const mutex = createMutex()
    const release = await mutex.acquire()
    const engine = { id: 'plugin', prepareMode: 'instrument', probe: async () => ({ ok: true }), run: vi.fn() }
    let script
    await run({ style: 's', screens: screens(2) }, {
      runDrawer: async (args) => {
        if (args.query.screen.name !== '1 Screen') return drawing(args)
        script = runScript({ code: 'return 1', signal: args.abortSignal, deps: { mutex, engines: [engine], debug() {} } })
        throw new Error('provider failed')
      },
    })
    expect((await script).error.type).toBe('Aborted')
    expect(mutex.pending()).toBe(0)
    release()
    expect(engine.run).not.toHaveBeenCalled()
  })

  it('AC-16: the signal of a Drawer that ended well is aborted too', async () => {
    const runDrawer = vi.fn(drawing)
    await run({ style: 's', screens: screens(2) }, { runDrawer })
    expect(runDrawer.mock.calls.map(([a]) => a.abortSignal.aborted)).toEqual([true, true])
  })

  it('AC-16: a board with nothing in it is removed and its screen is failed, a drawn one stays', async () => {
    const r = await run({ style: 's', screens: screens(3) }, {
      runDrawer: async (args) => {
        if (args.query.screen.name === '2 Screen') return 'I drew nothing'
        if (args.query.screen.name === '3 Screen') { draw(args.query.board.id); throw new Error('boom') }
        return drawing(args)
      },
    })
    expect(r.payload.screens[1]).toEqual({ name: '2 Screen', status: 'failed', boardId: null, layout: null, reason: 'Nothing was drawn inside its board.' })
    expect(r.payload.screens[2]).toMatchObject({ status: 'failed', boardId: expect.any(String), reason: 'boom' })
    expect(r.payload.emptyBoardsRemoved).toBe(1)
    expect(names()).toEqual(['1 Screen', '3 Screen'])
    expect(child(1).state).toBe('error')
  })

  it('AC-16: one result per screen, with its board id and the layout check', async () => {
    const r = await run({ style: 's', screens: screens(2) }, { runDrawer: drawing })
    expect(r.payload.screens).toEqual([0, 1].map((i) => ({
      name: `${i + 1} Screen`, status: 'done', boardId: child(i).input.boardId, layout: { errors: 0, warnings: 1 },
    })))
    // the report stays in the chat and is not part of the answer
    expect(child(0).output.payload.report).toBe('report')
    expect(JSON.stringify(r)).not.toContain('report')
  })

  // the plugin as in the panel: every message passes the real gate
  const gated = async (type, payload) => {
    sent.push({ type, payload })
    if (type === ClientQueryType.CHECK_LAYOUT) return { success: false, message: 'Shape not found' }
    return dispatchClientQuery(type, payload)
  }

  it('AC-16: when another page is opened during the build, a screen is done only if its board holds something', async () => {
    const first = penpot.currentPage.id
    beginTurn({ label: 'x', turnId: 1 })
    const r = await run({ style: 's', screens: screens(3) }, {
      send: gated,
      runDrawer: async (args) => {
        if (args.query.screen.name === '1 Screen') draw(args.query.board.id)
        if (args.query.screen.name === '3 Screen') {
          const other = penpot.createPage()
          await penpot.openPage(other)
          return 'I drew nothing'
        }
        return 'report'
      },
    })
    expect(penpot.currentPage.id).not.toBe(first)
    expect(sent.find((m) => m.payload.removeEmpty)).toBeDefined()
    expect(r.message).toBe('1 of 3 screens built. 2 failed. 2 empty boards were left on the page.')
    expect(r.payload.screens.map((x) => x.status)).toEqual(['done', 'failed', 'failed'])
    expect(r.payload.screens[1]).toMatchObject({ reason: 'Nothing was drawn inside its board.', boardId: expect.any(String) })
    expect(r.payload.emptyBoardsRemoved).toBe(0)
  })

  it('AC-16: when the removal times out and the boards cannot be read, no screen is called done', async () => {
    const r = await run({ style: 's', screens: screens(2) }, {
      runDrawer: drawing,
      send: async (type, payload) => {
        if (payload.removeEmpty || type === ClientQueryType.GET_FILE_TREE) {
          return { success: false, message: 'The plugin did not answer in time.' }
        }
        return send(type, payload)
      },
    })
    expect(r.success).toBe(false)
    for (const x of r.payload.screens) {
      expect(x).toMatchObject({ status: 'failed', reason: 'Could not be checked: The plugin did not answer in time.', boardId: expect.any(String) })
    }
    expect(child(0).state).toBe('error')
  })

  it('AC-16: when only the removal times out, a drawn screen stays done', async () => {
    const r = await run({ style: 's', screens: screens(2) }, {
      runDrawer: drawing,
      send: async (type, payload) => (payload.removeEmpty ? { success: false, message: 'timeout' } : gated(type, payload)),
    })
    expect(r.message).toBe('2 of 2 screens built.')
  })

  it('AC-16: a board whose layers were cut off by the time limit, or that is missing, cannot be checked', async () => {
    const r = await run({ style: 's', screens: screens(2) }, {
      runDrawer: drawing,
      send: async (type, payload) => {
        if (payload.removeEmpty) return { success: false, message: 'refused' }
        if (type !== ClientQueryType.GET_FILE_TREE) return send(type, payload)
        const boards = Array.from(penpot.currentPage.root.children)
        return { success: true, payload: { pages: [{ id: penpot.currentPage.id, children: [{ id: boards[0].id, children: [], childrenTruncated: true }] }] } }
      },
    })
    expect(r.payload.screens.map((x) => x.reason)).toEqual(Array(2).fill('Could not be checked: the board was not read.'))
  })

  it('FR-8.9: a screen is Done only once its board is seen to hold something, and is not taken back', async () => {
    const states = []
    const r = await run({ style: 's', screens: screens(3) }, {
      runDrawer: async ({ query }) => {
        const n = Number(query.screen.name.split(' ')[0])
        if (n !== 2) draw(query.board.id)
        return 'report'
      },
      send: async (type, payload) => {
        states.push([0, 1, 2].map((i) => getToolCallById(`call-1:${i}`)?.state))
        return send(type, payload)
      },
    })
    expect(r.payload.screens.map((x) => x.status)).toEqual(['done', 'failed', 'done'])
    expect(states.map((s) => s[1])).not.toContain('success')
    // the first screen is Done before the boards are cleared: progress shows early
    const clearing = sent.findIndex((m) => m.payload.removeEmpty)
    expect(states[clearing][0]).toBe('success')
  })

  it('AC-16: a Drawer that ends in AbortError without a Stop has failed', async () => {
    const r = await run({ style: 's', screens: screens(2) }, {
      runDrawer: async () => { throw Object.assign(new Error('the connection was aborted'), { name: 'AbortError' }) },
    })
    expect(r.payload.screens.map((x) => [x.status, x.reason])).toEqual(Array(2).fill(['failed', 'the connection was aborted']))
  })

  it('AC-16: the removal names the page of the boards', async () => {
    await run({ style: 's', screens: screens(2) }, { runDrawer: drawing })
    const removal = sent.find((m) => m.payload.removeEmpty)
    expect(removal.payload.pageId).toBe(penpot.currentPage.id)
  })
})

// A count that cannot be read says nothing about the screen: the removal of the empty boards decides.
describe('SRS-34 FR-8.7, FR-8.8: a board that cannot be counted', () => {
  const page = () => penpot.currentPage.id
  const tree = (children) => ({ success: true, payload: { pages: [{ id: page(), children }] } })
  const notFound = () => tree([])
  const cutOff = () => tree(Array.from(penpot.currentPage.root.children, (b) => ({ id: b.id, children: [], childrenTruncated: true })))
  const noAnswer = () => ({ success: false, message: 'The plugin did not answer in time.' })
  /** The plugin, with its own answer to the reading of the file and, if given, to the removal. */
  const blind = ({ read = notFound, removal } = {}) => async (type, payload) => {
    if (type === ClientQueryType.GET_FILE_TREE) { sent.push({ type, payload }); return read() }
    if (removal && payload.removeEmpty) { sent.push({ type, payload }); return removal(payload) }
    return send(type, payload)
  }
  const secondDrawsNothing = async (args) => (args.query.screen.name === '2 Screen' ? 'report' : drawing(args))
  const reads = () => sent.filter((m) => m.type === ClientQueryType.GET_FILE_TREE)

  it.each([
    ['the board is not in the answer', notFound],
    ['its layers were cut off by the time', cutOff],
    ['the read got no answer', noAnswer],
  ])('AC-16: %s and the removal keeps the boards: every drawn screen is done', async (_, read) => {
    const r = await run({ style: 's', screens: screens(3) }, { runDrawer: drawing, send: blind({ read }) })
    expect(r.message).toBe('3 of 3 screens built.')
    expect(r.payload.screens.map((x) => x.status)).toEqual(['done', 'done', 'done'])
    expect([0, 1, 2].map((i) => child(i).state)).toEqual(['success', 'success', 'success'])
    expect(child(0).output.payload.report).toBe('report')
  })

  it('AC-16 FR-8.8: a board the removal took away is failed as empty', async () => {
    const r = await run({ style: 's', screens: screens(3) }, { runDrawer: secondDrawsNothing, send: blind() })
    expect(r.payload.screens.map((x) => x.status)).toEqual(['done', 'failed', 'done'])
    expect(r.payload.screens[1]).toMatchObject({ reason: 'Nothing was drawn inside its board.', boardId: null })
    expect(r.payload.emptyBoardsRemoved).toBe(1)
    expect(names()).toEqual(['1 Screen', '3 Screen'])
  })

  it('FR-8.9: no row is closed before the removal has answered', async () => {
    const states = () => [0, 1, 2].map((i) => child(i)?.state)
    let atRemoval
    const plugin = blind()
    await run({ style: 's', screens: screens(3) }, {
      runDrawer: secondDrawsNothing,
      send: async (type, payload) => {
        const reply = await plugin(type, payload)
        if (payload.removeEmpty) { await tick(); atRemoval = states() }
        return reply
      },
    })
    expect(atRemoval).toEqual(['started', 'started', 'started'])
    expect(states()).toEqual(['success', 'error', 'success'])
  })

  it('AC-16 FR-8.6: Stop while a screen is unchecked: it is stopped at once and its board stays', async () => {
    const drawers = held()
    const call = run({ style: 's', screens: screens(2) }, { runDrawer: drawers.run, send: blind() }, { abortSignal: controller.signal })
    await until(() => drawers.open.size === 2)
    drawers.open.get(1).end()
    await until(() => reads().length === 1)
    await tick()
    expect(child(0).state).toBe('started')
    requestUserStop()
    expect(child(0).output.payload.status).toBe('stopped')
    const r = await call
    expect(r).toMatchObject({ success: false, message: 'Stopped by the user. 0 of 2 screens built.' })
    expect(r.payload.screens.map((s) => s.status)).toEqual(['stopped', 'stopped'])
    expect(names()).toEqual(['1 Screen'])
  })

  it('AC-16 FR-8.6: Stop while the removal runs does not call an unchecked screen done', async () => {
    const plugin = blind()
    const r = await run({ style: 's', screens: screens(2) }, {
      runDrawer: drawing,
      send: async (type, payload) => {
        const reply = await plugin(type, payload)
        if (payload.removeEmpty) requestUserStop()
        return reply
      },
    }, { abortSignal: controller.signal })
    expect(r.payload.screens.map((s) => s.status)).toEqual(['stopped', 'stopped'])
    expect([0, 1].map((i) => child(i).output.payload.status)).toEqual(['stopped', 'stopped'])
  })

  it('AC-16: the removal fails and the read after it counts: that count decides', async () => {
    let n = 0
    const r = await run({ style: 's', screens: screens(3) }, {
      runDrawer: secondDrawsNothing,
      send: blind({
        read: () => (++n === 1 ? notFound() : dispatchClientQuery(ClientQueryType.GET_FILE_TREE, { maxDepth: 1 })),
        removal: () => ({ success: false, message: 'refused' }),
      }),
    })
    expect(r.payload.screens.map((s) => s.status)).toEqual(['done', 'failed', 'done'])
    expect(r.payload.screens[1]).toMatchObject({ reason: 'Nothing was drawn inside its board.', boardId: expect.any(String) })
    expect(r.payload.emptyBoardsLeft).toBe(1)
  })

  it('AC-16: a removal that names the board in neither list leaves it unchecked', async () => {
    const r = await run({ style: 's', screens: screens(2) }, {
      runDrawer: drawing,
      send: blind({ removal: () => ({ success: true, payload: { removed: [], kept: [] } }) }),
    })
    expect(r.payload.screens.map((s) => s.reason)).toEqual(Array(2).fill('Could not be checked: the board was not read.'))
  })

  it.each([
    ['readable', undefined],
    ['unreadable', notFound],
  ])('AC-16 FR-8.8: an empty board that stayed is failed and counted (count %s)', async (_, read) => {
    fake.control.ignore = (name) => name === 'remove'
    const plugin = read ? blind({ read }) : send
    const r = await run({ style: 's', screens: screens(2) }, { runDrawer: secondDrawsNothing, send: plugin })
    expect(r.payload.screens.map((s) => s.status)).toEqual(['done', 'failed'])
    expect(r.payload.screens[1]).toMatchObject({ reason: 'Nothing was drawn inside its board.', boardId: expect.any(String) })
    expect(r.payload).toMatchObject({ emptyBoardsRemoved: 0, emptyBoardsLeft: 1 })
    expect(child(1).state).toBe('error')
  })

  it.each([
    ['ends well', () => 'report'],
    ['fails', () => { throw new Error('boom') }],
  ])('FR-8.7: a deleted board is said to be gone, also when its Drawer %s', async (_, after) => {
    const r = await run({ style: 's', screens: screens(2) }, {
      runDrawer: async (args) => {
        if (args.query.screen.name === '1 Screen') return drawing(args)
        penpot.currentPage.getShapeById(args.query.board.id).remove()
        return after(args)
      },
    })
    expect(r.payload.screens[1]).toMatchObject({
      status: 'failed', boardId: null,
      reason: 'Its board is gone: it was deleted during the build. Do not draw it again unless the user asks.',
    })
    expect(r.payload.emptyBoardsRemoved).toBe(0)
    expect(child(1).output.message).toMatch(/^Its board is gone/)
  })

  it('FR-8.7: the director is told to look before it draws an unchecked screen again', async () => {
    const r = await run({ style: 's', screens: screens(2) }, {
      runDrawer: drawing, send: blind({ removal: () => ({ success: false, message: 'refused' }) }),
    })
    expect(r.message).toBe('0 of 2 screens built. 2 failed. A screen that could not be checked may be drawn: '
      + 'look at its board, or ask the user, before sending it to a Drawer again.')
  })

  it('FR-8.9 FR-8.6: Stop during the layout checks: no unchecked row is left drawing', async () => {
    const plugin = blind()
    let atCheck
    await run({ style: 's', screens: screens(3) }, {
      runDrawer: drawing,
      send: async (type, payload) => {
        if (type === ClientQueryType.CHECK_LAYOUT && !atCheck) {
          requestUserStop()
          atCheck = [0, 1, 2].map((i) => child(i).state)
        }
        return plugin(type, payload)
      },
    }, { abortSignal: controller.signal })
    expect(atCheck).toEqual(['success', 'success', 'success'])
  })

  it('FR-8.4: the read of one board has 3 s, and after one that cannot count there is no other', async () => {
    const drawers = held()
    const call = run({ style: 's', screens: screens(3) }, {
      runDrawer: drawers.run, send: blind({ removal: () => ({ success: false, message: 'refused' }) }),
    })
    await until(() => drawers.open.size === 3)
    for (const n of [1, 2, 3]) {
      drawers.open.get(n).end()
      await tick()
      await tick()
    }
    await call
    expect(reads().map((m) => m.payload.readBudgetMs)).toEqual([3000, 8000])
    expect(sent.findIndex((m) => m.payload.removeEmpty)).toBeLessThan(sent.indexOf(reads()[1]))
  })

  it('FR-8.4: a count that can be read is read for every screen', async () => {
    await run({ style: 's', screens: screens(3) }, { runDrawer: drawing })
    expect(reads().map((m) => m.payload.readBudgetMs)).toEqual([3000, 3000, 3000])
  })
})
