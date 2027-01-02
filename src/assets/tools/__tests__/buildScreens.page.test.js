// SRS-34 §5: after the user opens another page, no script of a screen draws on it. The real run-script tool,
// plugin engine, script runner and message gate; only the message bridge and the Drawers are stand-ins.
// @covers SRS-34 FR-8.7
import { installStorage } from '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('@/utils/pluginUtils', async (importOriginal) => ({
  ...(await importOriginal()),
  sendMessageToPlugin: async (type, payload) => {
    const { handleScriptRun } = await import('@/plugin/script/scriptRunner')
    if (type === 'SCRIPT_CAPS') return { success: true, payload: { evaluator: 'function', ctorTamed: true } }
    if (type === 'SCRIPT_RUN') return handleScriptRun(payload)
    const { dispatchClientQuery } = await import('@/plugin/dispatch')
    return dispatchClientQuery(type, payload)
  },
}))

// first: the tool modules and the stores import each other; the app reaches them through the tools store
import '@/stores/toolsStore'
import { createFakePenpot10 } from '@/plugin/api10/testing/fakePenpot10'
import { beginTurn, resetTurnState } from '@/plugin/api10/turnState'
import { buildScreens } from '../buildScreensTool'
import { createCodeModeTools } from '../codeModeTools'
import { scriptableTools } from '../scriptableTools'
import { configureScriptRunner } from '@/plugin/script/scriptRunner'
import { createLimiter } from '@/utils/screenBuild'
import { resetTurnBudget } from '@/stores/turnBudget'
import { startStreaming, addToolCall, getToolCallById, resetUserStop } from '@/stores/streamingMessageStore'

const [runScriptTool] = createCodeModeTools({})
const draw = 'const r = penpot.createRectangle(); penpot.currentPage.getShapeById(BOARD)?.appendChild(r); return r.id'

beforeEach(() => {
  installStorage()
  globalThis.penpot = createFakePenpot10().penpot
  resetTurnBudget()
  resetTurnState()
  resetUserStop()
  startStreaming('m1', 'penpot-wizard')
  addToolCall({ toolCallId: 'call-1', toolName: 'build-screens', state: 'started' })
  beginTurn({ label: 'x', turnId: 1 })
})
afterEach(() => { delete globalThis.penpot })

describe('SRS-34: another page opened during a build', () => {
  it('a script of a screen is refused, nothing lands on the new page, and its Drawer is ended', async () => {
    const first = penpot.currentPage
    const replies = []
    const aborted = []
    const result = await buildScreens(
      { style: 's', screens: ['1 Home', '2 Pay'].map((name) => ({ name, width: 390, height: 844, content: 'c' })) },
      { toolCallId: 'call-1' },
      {
        places: createLimiter(1),
        runDrawer: async ({ query, screenPage, abortSignal }) => {
          const script = () => runScriptTool.function(
            { code: draw.replace('BOARD', JSON.stringify(query.board.id)) },
            { toolCallId: `s${replies.length}`, abortSignal, experimental_context: { screenPage } },
          )
          if (query.screen.name === '1 Home') {
            replies.push(await script())
            await penpot.openPage(penpot.createPage())
          }
          replies.push(await script())
          await new Promise((r) => setTimeout(r, 5))
          aborted.push(abortSignal.aborted)
          return 'report'
        },
      },
    )
    const reason = `The user opened another page. This screen is on page "${first.name}", so nothing was drawn.`
    expect(replies[0].success).toBe(true)
    for (const reply of replies.slice(1)) expect(reply.error).toEqual({ type: 'Aborted', message: reason })
    expect(aborted).toEqual([true, true])
    expect(Array.from(penpot.currentPage.root.children)).toEqual([])
    expect(result.payload.screens.map((s) => [s.status, s.reason])).toEqual(Array(2).fill(['failed', reason]))
    expect(getToolCallById('call-1:0').state).toBe('error')
  })

  it('a script that belongs to no screen runs on whatever page is open', async () => {
    await penpot.openPage(penpot.createPage())
    const reply = await runScriptTool.function({ code: 'penpot.createRectangle(); return 1' }, { toolCallId: 's' })
    expect(reply.success).toBe(true)
    expect(Array.from(penpot.currentPage.root.children)).toHaveLength(1)
  })
})

describe('SRS-34 FR-8.13, AC-31: a failed script of a screen', () => {
  const root = () => Array.from(penpot.currentPage.root.children)
  const ids = (shapes) => shapes.map((s) => s.id)
  let board
  beforeEach(() => {
    board = penpot.createBoard()
    board.name = 'Screen 1'
  })
  const run = (code, more = {}, screen = true, tool = runScriptTool) => tool.function(
    { code: code.replaceAll('BOARD', JSON.stringify(board.id)), ...more },
    { toolCallId: 's', ...(screen && { experimental_context: { screenPage: { id: penpot.currentPage.id, refused: () => 'x' } } }) },
  )
  const inBoard = 'penpot.currentPage.getShapeById(BOARD).appendChild'
  const part = `const kept = penpot.createRectangle(); ${inBoard}(kept)`
  const fail = "; throw new Error('Value not valid')"

  it('removes the loose shape, keeps the finished part in the board, and says so', async () => {
    const reply = await run(`${part}; const chip = penpot.createRectangle()${fail}`)
    expect(reply.success).toBe(false)
    expect(ids(root())).toEqual([board.id])
    expect(board.children).toHaveLength(1)
    expect(reply.createdShapeIds).toEqual(ids(Array.from(board.children)))
    expect(reply.error.hint).toMatch(/Removed 1 shape\(s\) this script left loose on the page \(ids: [^,)]+\)\. The rest of what it made is still there/)
    expect(reply.error.hint).not.toContain(board.children[0].id)
    expect(reply.undo.rolledBack).toBe(false)
  })

  it('a part that was replaced before the failure stays replaced', async () => {
    const old = penpot.createRectangle()
    board.appendChild(old)
    const reply = await run(`penpot.currentPage.getShapeById(${JSON.stringify(old.id)}).remove(); ${part}${fail}`)
    expect(ids(Array.from(board.children))).toEqual(reply.createdShapeIds)
    expect(board.children).toHaveLength(1)
    expect(reply.error.hint).not.toContain('Removed')
  })

  it('a loose board of the script goes with what it holds', async () => {
    const reply = await run(`const card = penpot.createBoard(); card.appendChild(penpot.createRectangle())${fail}`)
    expect(ids(root())).toEqual([board.id])
    expect(reply.createdShapeIds).toEqual([])
  })

  it("the user's layers, another agent's, and a loose shape that holds one of them stay", async () => {
    const mine = penpot.createRectangle()
    const theirs = penpot.createRectangle()
    const reply = await run(`const card = penpot.createBoard(); card.appendChild(penpot.currentPage.getShapeById(${JSON.stringify(theirs.id)}))${fail}`)
    expect(root()).toHaveLength(3)
    expect(ids(root())).toEqual(expect.arrayContaining([board.id, mine.id, ...reply.createdShapeIds]))
    expect(reply.createdShapeIds).toHaveLength(1)
    expect(reply.error.hint).not.toContain('Removed')
  })

  it('a loose main component stays, and so does a loose board that holds one', async () => {
    const make = 'const main = penpot.createBoard(); const c = penpot.library.local.createComponent([main])'
    const alone = await run(`${make}; ${inBoard}(c.instance())${fail}`)
    expect(ids(root())).toHaveLength(2)
    expect(board.children).toHaveLength(1)
    const held = await run(`const card = penpot.createBoard(); const m = penpot.createBoard(); card.appendChild(m); penpot.library.local.createComponent([m])${fail}`)
    expect(ids(root())).toHaveLength(3)
    for (const reply of [alone, held]) expect(reply.error.hint).not.toContain('Removed')
  })

  it('a copy that place-component left loose goes; the one in the board and its main stay', async () => {
    const main = penpot.createRectangle()
    const { id: componentId } = penpot.library.local.createComponent([main])
    const before = ids(root())
    // the default runner of this file has no single tools, as before plugin.js configures it
    configureScriptRunner({ tools: scriptableTools, caps: { evaluator: 'function' } })
    const [withPlace] = createCodeModeTools({ codeMode: { apiToolIds: ['place-component'] } })
    const reply = await run(`await api.placeComponent({ componentId: ${JSON.stringify(componentId)}, parentId: BOARD })
await api.placeComponent({ componentId: ${JSON.stringify(componentId)} })${fail}`, {}, true, withPlace)
    expect(ids(root())).toEqual(before)
    expect(board.children).toHaveLength(1)
    expect(reply.createdShapeIds[0]).toBe(board.children[0].id) // then what is inside that copy
    expect(reply.error.hint).toMatch(/Removed 1 shape/)
  })

  it('the hint counts what was removed and names ten', async () => {
    const reply = await run(`for (let i = 0; i < 12; i += 1) penpot.createRectangle()${fail}`)
    expect(reply.error.hint).toContain('Removed 12 shape(s)')
    expect(reply.error.hint.match(/first ten ids: ([^)]*)\)/)[1].split(', ')).toHaveLength(10)
  })

  it('is one undo step with what the script made', async () => {
    const calls = []
    const { history } = penpot
    const [begin, finish] = [history.undoBlockBegin.bind(history), history.undoBlockFinish.bind(history)]
    history.undoBlockBegin = () => { calls.push('begin'); return begin() }
    history.undoBlockFinish = (id) => { calls.push(`finish with ${root().length} on the page`); return finish(id) }
    await run(`penpot.createRectangle()${fail}`)
    expect(calls).toEqual(['begin', 'finish with 1 on the page'])
  })

  it('also after the time limit and after Stop', async () => {
    const { handleScriptRun, handleScriptAbort } = await import('@/plugin/script/scriptRunner')
    const source = 'return (async () => { penpot.createRectangle(); await utils.sleep(5000) })()'
    const payload = { source, pageId: penpot.currentPage.id, onError: 'keep', surface: 'penpot' }
    const late = await handleScriptRun({ ...payload, runId: 't', limits: { timeoutMs: 100 } })
    expect(late.payload.error.name).toBe('Timeout')
    const running = handleScriptRun({ ...payload, runId: 'a' })
    await new Promise((r) => setTimeout(r, 50))
    handleScriptAbort({ runId: 'a' })
    const stopped = await running
    expect(stopped.payload.error.name).toBe('Aborted')
    for (const { payload: p } of [late, stopped]) expect([p.looseRemoved.length, p.createdShapeIds]).toEqual([1, []])
    expect(ids(root())).toEqual([board.id])
  })

  it('a script that belongs to no screen keeps what it made', async () => {
    const reply = await run(`penpot.createRectangle()${fail}`, {}, false)
    expect(root()).toHaveLength(2)
    expect(reply.createdShapeIds).toHaveLength(1)
  })

  it('onError rollback still takes everything back', async () => {
    const reply = await run(`${part}; penpot.createRectangle()${fail}`, { onError: 'rollback' })
    expect(ids(root())).toEqual([board.id])
    expect(board.children).toHaveLength(0)
    expect(reply.undo.rolledBack).toBe(true)
  })
})
