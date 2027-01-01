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
  // the Drawer asks for nothing: 'keep' is what a script gets without onError
  const fails = "const r = penpot.createRectangle(); throw new Error('Value not valid')"

  it('leaves nothing on the page, outside its board or inside', async () => {
    const screenPage = { id: penpot.currentPage.id, refused: () => 'x' }
    for (const onError of [undefined, 'keep']) {
      const reply = await runScriptTool.function({ code: fails, onError }, { toolCallId: 's', experimental_context: { screenPage } })
      expect(reply.success).toBe(false)
      expect(Array.from(penpot.currentPage.root.children)).toEqual([])
    }
  })

  it('a script that belongs to no screen keeps what it made', async () => {
    const reply = await runScriptTool.function({ code: fails }, { toolCallId: 's' })
    expect(reply.success).toBe(false)
    expect(Array.from(penpot.currentPage.root.children)).toHaveLength(1)
  })
})
