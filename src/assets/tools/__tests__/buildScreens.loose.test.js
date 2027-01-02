// SRS-42 AC-3, AC-5, AC-10: loose parts with the real build-screens, run-script, check-layout, script runner and gate;
// only the message bridge and the Drawers are stand-ins.
// @covers SRS-42 FR-1.1 FR-1.5 FR-1.6 FR-1.7 FR-3.2
import { installStorage } from '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const sent = vi.hoisted(() => [])
vi.mock('@/utils/pluginUtils', async (importOriginal) => ({
  ...(await importOriginal()),
  sendMessageToPlugin: async (type, payload) => {
    sent.push({ type, payload })
    const { handleScriptRun } = await import('@/plugin/script/scriptRunner')
    if (type === 'SCRIPT_CAPS') return { success: true, payload: { evaluator: 'function', ctorTamed: true } }
    if (type === 'SCRIPT_RUN') return handleScriptRun(payload)
    // the messages that plugin.js itself answers, for the QuickJS engine
    if (type === 'SCRIPT_MADE') {
      const { noteMade } = await import('@/plugin/script/undoSession')
      noteMade(payload)
      return { success: true }
    }
    if (type === 'SCRIPT_BEGIN' || type === 'SCRIPT_END') {
      const { beginSession, endSession, madeInside, configureUndoSession } = await import('@/plugin/script/undoSession')
      const { beginRun, endRun } = await import('@/plugin/textFit')
      if (type === 'SCRIPT_BEGIN') {
        configureUndoSession({ getPenpot: () => globalThis.penpot }) // drops any session, so only here
        beginRun()
        return { success: true, payload: beginSession(payload) }
      }
      const inner = madeInside(payload.runId)
      return { success: true, payload: { ...endSession(payload), ...endRun(payload.madeIds, 'ok', payload.boardId, inner) } }
    }
    const { dispatchClientQuery } = await import('@/plugin/dispatch')
    return dispatchClientQuery(type, payload)
  },
}))

// first: the tool modules and the stores import each other; the app reaches them through the tools store
import '@/stores/toolsStore'
import { createFakePenpot10 } from '@/plugin/api10/testing/fakePenpot10'
import { beginTurn, resetTurnState } from '@/plugin/api10/turnState'
import { beginTouched, resetTouched } from '@/plugin/api10/touched'
import { buildScreens } from '../buildScreensTool'
import { createCodeModeTools } from '../codeModeTools'
import { functionTools } from '../functionTools'
import { scriptableTools } from '../scriptableTools'
import { configureScriptRunner } from '@/plugin/script/scriptRunner'
import { createLimiter } from '@/utils/screenBuild'
import { resetTurnBudget } from '@/stores/turnBudget'
import { startStreaming, addToolCall, resetUserStop } from '@/stores/streamingMessageStore'
import { ClientQueryType } from '@/types/types'
import { z } from 'zod'
import { sendMessageToPlugin } from '@/utils/pluginUtils'
import { runScript, createMutex } from '@/codeMode/runScript'
import { createEngineRegistry } from '@/codeMode/engines/selectEngine'
import { createQuickjsEngine } from '@/codeMode/engines/quickjsEngine'

const [runScriptTool] = createCodeModeTools({})
const checkLayout = functionTools.find((t) => t.id === 'check-layout')

beforeEach(() => {
  installStorage()
  globalThis.penpot = createFakePenpot10().penpot
  configureScriptRunner({ tools: scriptableTools })
  resetTurnBudget()
  resetTurnState()
  resetTouched()
  resetUserStop()
  sent.length = 0
  startStreaming('m1', 'penpot-wizard')
  addToolCall({ toolCallId: 'call-1', toolName: 'build-screens', state: 'started' })
  beginTurn({ label: 'x', turnId: 1 })
  beginTouched({ turnId: 1 })
})
afterEach(() => { delete globalThis.penpot })

const icons = (board, count, name) => `
  const b = penpot.currentPage.getShapeById(${JSON.stringify(board)});
  b.appendChild(penpot.createRectangle());
  for (let i = 0; i < ${count}; i += 1) {
    const r = penpot.createRectangle(); r.name = ${JSON.stringify(name)} + i; r.x = b.x + 10; r.y = b.y + 10 * i; r.resize(8, 8);
  }
  return b.id`
const inside = (screenPage) => ({ toolCallId: 's', experimental_context: { screenPage } })

async function build(counts) {
  const replies = []
  const checks = []
  const boards = []
  const result = await buildScreens(
    { style: 's', screens: counts.map((_, i) => ({ name: `${i + 1} Screen`, width: 390, height: 844, content: 'c' })) },
    { toolCallId: 'call-1' },
    {
      places: createLimiter(1),
      runDrawer: async ({ query, screenPage }) => {
        const i = replies.length
        boards.push(query.board.id)
        // the second Drawer leaves its icon over the board of the first
        const over = i === 1 ? boards[0] : query.board.id
        const code = i === 1
          ? icons(over, counts[i], `icon-${i}-`).replace('b.appendChild(penpot.createRectangle());', `penpot.currentPage.getShapeById(${JSON.stringify(query.board.id)}).appendChild(penpot.createRectangle());`)
          : icons(over, counts[i], `icon-${i}-`)
        replies.push(await runScriptTool.function({ code }, { ...inside(screenPage), toolCallId: `s${i}` }))
        checks.push(await checkLayout.function({ shapeId: query.board.id }, inside(screenPage)))
        return 'report'
      },
    },
  )
  return { result, replies, checks, boards }
}

describe('SRS-42 AC-10: two Drawers in one turn', () => {
  it('SRS-42 FR-1.5, FR-1.7: each reply names its own icon and board, their checks none, the end check both', async () => {
    const { result, replies, checks, boards } = await build([1, 1])
    for (const [i, reply] of replies.entries()) {
      expect(reply.success, JSON.stringify(reply.error)).toBe(true)
      expect(reply.loose).toContain(`"icon-${i}-0"`)
      expect(reply.loose).not.toContain(`"icon-${1 - i}-0"`)
      expect(reply.loose).toContain(`not in your board "${i + 1} Screen" (${boards[i]})`)
      expect(reply.loose).not.toContain(boards[1 - i])
    }
    expect(checks.map((c) => c.payload.issues.filter((x) => x.type === 'loose-part'))).toEqual([[], []])
    const [first, second] = result.payload.screens
    // both icons lie over the first board
    expect(first.loose.map((p) => p.name)).toEqual(['icon-0-0', 'icon-1-0'])
    expect(first.loose.every((p) => p.id)).toBe(true)
    expect(first.layout.warnings).toBeGreaterThanOrEqual(2)
    expect(first.looseAdvice).toMatch(/into the screen they belong to/)
    expect(second.loose).toBeUndefined()
  })

  it('SRS-42 FR-1.7: 7 loose parts: 5 named and 2 more', async () => {
    const { result } = await build([7])
    expect(result.payload.screens[0].loose).toHaveLength(5)
    expect(result.payload.screens[0].looseMore).toBe(2)
    expect(result.payload.screens[0].layout.warnings).toBeGreaterThanOrEqual(7)
  })
})

describe('SRS-42 AC-3, AC-5: the chat tool, scripts, and FR-8.13', () => {
  const screen = () => {
    const board = penpot.createBoard()
    board.name = 'Home'
    board.resize(390, 844)
    return board
  }
  const leave = (code) => runScriptTool.function({ code }, { toolCallId: 's' })
  const loose = 'const r = penpot.createRectangle(); r.name = "chart"; r.x = 10; r.y = 10; r.resize(8, 8)'

  it('SRS-42 FR-1.6: check-layout of an agent names a part of this turn; api.checkLayout in a script does not', async () => {
    const board = screen()
    await leave(loose)
    const own = await checkLayout.function({ shapeId: board.id }, { toolCallId: 'c' })
    expect(own.payload.issues.map((x) => [x.type, x.shape.name])).toContainEqual(['loose-part', 'chart'])
    expect(own.message).toContain('Repair each loose-part unless meant.')
    const page = await checkLayout.function({}, { toolCallId: 'c' })
    expect(page.payload.issues.map((x) => x.type)).toContain('loose-part')
    sent.length = 0
    const inScript = await leave(`return await api.checkLayout({ shapeId: ${JSON.stringify(board.id)} })`)
    expect(inScript.success, JSON.stringify(inScript.error)).toBe(true)
    expect(JSON.stringify(inScript.result)).not.toContain('loose-part')
    expect(sent.some((m) => m.type === ClientQueryType.CHECK_LAYOUT && m.payload.loose)).toBe(false)
  })

  it('SRS-42 FR-1.1, FR-1.2: the reply names it with the board below; put in, nothing', async () => {
    const board = screen()
    const reply = await leave(loose)
    expect(reply.loose).toMatch(new RegExp(`^"chart" \\([^)]+\\) lies on the page over board "Home" \\(${board.id}\\)\\. Put it into`))
    const put = await leave(`${loose}; penpot.currentPage.getShapeById(${JSON.stringify(board.id)}).appendChild(r)`)
    expect(put.loose).toBeUndefined()
    const failed = await leave(`${loose}; throw new Error('x')`)
    expect([failed.success, /"chart"/.test(failed.loose)]).toEqual([false, true])
  })

  it('SRS-42 FR-3.2: after a failed script of a Drawer nothing that FR-8.13 removed is named', async () => {
    const board = screen()
    const reply = await runScriptTool.function({ code: `${loose}; throw new Error('x')` },
      inside({ id: penpot.currentPage.id, board: { id: board.id, name: 'Home' }, refused: () => 'x' }))
    expect(reply.success).toBe(false)
    expect(reply.loose).toBeUndefined()
    expect(Array.from(penpot.currentPage.root.children)).toHaveLength(1)
  })
})

describe('SRS-42 AC-1: the QuickJS engine, api.* only', () => {
  // the create and modify tools send through a function that the mock cannot replace: stand-ins with the same messages
  const through = (id, input, send, createsShapes) => ({
    id, ...(createsShapes && { createsShapes }), inputSchema: z.object(input).passthrough(), function: send,
  })
  const tools = () => [
    through('create-rectangle', {}, (params) => sendMessageToPlugin(ClientQueryType.DRAW_SHAPE, { shapeType: 'rectangle', params }), ['shape']),
    through('modify-rectangle', {}, (args) => sendMessageToPlugin(ClientQueryType.MODIFY_SHAPE, args)),
    scriptableTools.find((t) => t.id === 'import-svg'),
  ]
  const leave = (code) => {
    const registry = createEngineRegistry({ onProbe() {}, onFallback() {} })
    registry.register(createQuickjsEngine({ send: sendMessageToPlugin, getTools: tools }))
    return runScript({ code, agentCodeMode: { engine: 'quickjs' }, deps: { registry, mutex: createMutex(), debug() {} } })
  }
  const make = 'const r = (await api.createRectangle({ name: "chart", x: 10, y: 10, width: 8, height: 8 })).shape'
  const home = () => {
    const board = penpot.createBoard()
    board.name = 'Home'
    board.resize(390, 844)
    return board
  }

  it('SRS-42 FR-1.1, FR-1.4: names it with the way of the modify tool; with parentId nothing', async () => {
    const board = home()
    const reply = await leave(`${make}; return r`)
    expect(reply.success, JSON.stringify(reply.error)).toBe(true)
    expect(reply.loose, JSON.stringify(reply)).toContain(`lies on the page over board "Home" (${board.id})`)
    expect(reply.loose).toContain('parentId of its modify tool')
    expect(reply.loose).not.toContain('appendChild')
    const put = await leave(`${make.replace('chart', 'donut')}; await api.modifyRectangle({ shapeId: r.id, propertiesToModify: { parentId: ${JSON.stringify(board.id)} } })`)
    expect(put.success, JSON.stringify(put.error)).toBe(true)
    expect(put.loose).toBeUndefined()
  }, 30000)

  it('SRS-42 FR-1.1: an imported SVG with layers inside it is named', async () => {
    home()
    // Penpot gives a group with layers; the fake gives an empty one
    penpot.createShapeFromSvg = () => penpot.group([penpot.createRectangle(), penpot.createRectangle()])
    const reply = await leave('return await api.importSvg({ svg: \'<svg width="20" height="20"><rect width="20" height="20" fill="#000000"/></svg>\', name: "donut", x: 10, y: 10 })')
    expect(reply.success, JSON.stringify(reply.error)).toBe(true)
    expect(reply.loose, JSON.stringify(reply)).toContain('"donut"')
  }, 30000)
})
