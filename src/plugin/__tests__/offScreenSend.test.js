// SRS-43 FR-1.1, AC-2, SRS-44 FR-2: a script of both engines names the part through the real way to the plugin:
// both engines send with sendMessageToPlugin, and only the window between panel and plugin is a stand-in.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { z } from 'zod'
import { createFakePenpot10 } from '../api10/testing/fakePenpot10'
import { dispatchClientQuery } from '../dispatch'
import { createScriptRunner } from '../script/scriptRunner'
import { beginSession, endSession, configureUndoSession, madeInside } from '../script/undoSession'
import { beginFitTurn, beginRun, endRun } from '../textFit'
import { resetTurnState } from '../api10/turnState'
import { sendMessageToPlugin } from '@/utils/pluginUtils'
import { functionTools } from '@/assets/tools/functionTools'
import { createQuickjsEngine } from '@/codeMode/engines/quickjsEngine'
import { createPluginEngine } from '@/codeMode/engines/pluginEngine'
import { runScript, createMutex } from '@/codeMode/runScript'
import { createEngineRegistry } from '@/codeMode/engines/selectEngine'
import { ClientQueryType as T } from '@/types/types'

let fake
let home
let icon
let turn = 0
beforeEach(() => {
  fake = createFakePenpot10()
  globalThis.penpot = fake.penpot
  resetTurnState()
  beginFitTurn(`send${++turn}`)
  configureUndoSession({ getPenpot: () => fake.penpot })
  home = fake.shapeOn(fake.activePageId(), 'board', { name: 'Home', x: 0, y: 0, width: 390, height: 844 })
  icon = fake.childOf(home, 'rect', { name: 'Icon', x: 139, y: 787, width: 24, height: 24 })
  const runner = createScriptRunner({ tools: [] })
  // the plugin's side of the window, as plugin.js answers
  const answer = async (type, payload) => {
    if (type === 'SCRIPT_CAPS') return { success: true, payload: { evaluator: 'function' } }
    if (type === 'SCRIPT_RUN') return runner.handleScriptRun(payload)
    if (type === 'SCRIPT_BEGIN') { beginRun(); return { success: true, payload: beginSession(payload) } }
    if (type === 'SCRIPT_END') {
      const inner = madeInside(payload.runId)
      return { success: true, payload: { ...endSession(payload), ...endRun(payload.madeIds, 'ok', undefined, inner) } }
    }
    if (type === 'SCRIPT_MADE') return { success: true }
    return dispatchClientQuery(type, payload)
  }
  vi.spyOn(window.parent, 'postMessage').mockImplementation(async ({ messageId, type, payload }) => {
    const reply = JSON.parse(JSON.stringify(await answer(type, payload)))
    window.dispatchEvent(new MessageEvent('message', { data: { source: 'penpotWizardPlugin', messageId, ...reply } }))
  })
})
afterEach(() => {
  vi.restoreAllMocks()
  delete globalThis.penpot
})

const modify = {
  id: 'modify-rectangle',
  inputSchema: z.object({ shapeId: z.string(), parentY: z.number() }),
  function: ({ shapeId, parentY }) => sendMessageToPlugin(T.MODIFY_SHAPE, { shapeId, propertiesToModify: { parentY } }),
}
const run = (engine, code) => {
  const registry = createEngineRegistry({ onProbe() {}, onFallback() {} })
  registry.register(createPluginEngine())
  registry.register(createQuickjsEngine({ getTools: () => [modify] }))
  return runScript({
    code,
    agentCodeMode: { engine, limits: { timeoutMs: 5000, maxSyncSliceMs: 500, layoutWaitMs: 100, saveWaitMs: 100 } },
    deps: { registry, mutex: createMutex(), debug() {} },
  })
}
const NOTE = () => `Now wholly outside the board "Home" (390 x 844), which hides what is outside it: "Icon" (${icon}) at 139, 1567. Move each back unless it is meant.`

describe('SRS-43 AC-2: the note reaches the result of run-script through sendMessageToPlugin', () => {
  it('the plugin engine', async () => {
    const r = await run('plugin', `penpot.currentPage.getShapeById(${JSON.stringify(icon)}).parentY = 1567; return 1`)
    expect(r.success, JSON.stringify(r.error)).toBe(true)
    expect(r.engine).toBe('plugin')
    expect(r.place).toBe(NOTE())
  })

  it('the QuickJS engine', async () => {
    const r = await run('quickjs', `await api.modifyRectangle({ shapeId: ${JSON.stringify(icon)}, parentY: 1567 }); return 1`)
    expect(r.success, JSON.stringify(r.error)).toBe(true)
    expect(r.engine).toBe('quickjs')
    expect(r.place).toBe(NOTE())
  }, 30000)
})

describe('SRS-43 FR-1.4, FR-1.2: the tools, through sendMessageToPlugin', () => {
  it('check-layout of an agent names again what the turn left', async () => {
    await sendMessageToPlugin(T.MODIFY_SHAPE, { shapeId: icon, propertiesToModify: { parentY: 1567 } })
    const check = functionTools.find((t) => t.id === 'check-layout')
    const r = await check.function({ shapeId: home }, {})
    expect(r.payload.issues.filter((i) => i.type === 'off-screen').map((i) => i.shape.id)).toEqual([icon])
  })

  it('a new group gives no parentX hint: its numbers are the group\'s', async () => {
    const r = await sendMessageToPlugin(T.CREATE_GROUP, { shapeIds: [icon], parentX: 139, parentY: 1567 })
    expect(r.payload.placeNote).toContain('Now wholly outside the board "Home"')
    expect(r.payload.placeNote).not.toContain('parentX')
  })
})
