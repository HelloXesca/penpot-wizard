// @vitest-environment node
// What api.importSvg creates is a created shape like any other: listed, counted against the limit and
// removed by a rollback. On both engines, with the real tool over the fake Penpot.
import { describe, it, expect, vi, beforeAll, afterEach } from 'vitest'

vi.mock('@/utils/pluginUtils', () => import('@/plugin/inRealmPluginUtils'))

import { runScript, createMutex } from '../runScript.js'
import { createEngineRegistry } from '../engines/selectEngine.js'
import { createPluginEngine } from '../engines/pluginEngine.js'
import { createQuickjsEngine } from '../engines/quickjsEngine.js'
import { createScriptRunner } from '@/plugin/script/scriptRunner'
import { configureUndoSession, beginSession, endSession } from '@/plugin/script/undoSession'
import { createFakePenpot10 } from '@/plugin/api10/testing/fakePenpot10'
import { scriptableTools } from '@/assets/tools/scriptableTools'
import { resetTurnState } from '@/plugin/api10/turnState'

beforeAll(async () => {
  expect((await createQuickjsEngine({ getTools: () => scriptableTools }).probe()).ok).toBe(true)
}, 30000)

afterEach(() => { delete globalThis.penpot })

async function run(engine, code, onError) {
  const fake = createFakePenpot10()
  globalThis.penpot = fake.penpot
  resetTurnState()
  configureUndoSession({ getPenpot: () => fake.penpot })
  const runner = createScriptRunner({ tools: scriptableTools, caps: { evaluator: 'function' } })
  const send = async (type, payload) => {
    if (type === 'SCRIPT_CAPS') return { success: true, payload: { evaluator: 'function', fetchRemoved: true, undoBlock: true, waitForSave: true } }
    if (type === 'SCRIPT_RUN') return runner.handleScriptRun(payload)
    if (type === 'SCRIPT_ABORT') return runner.handleScriptAbort(payload)
    if (type === 'SCRIPT_BEGIN') return { success: true, payload: beginSession(payload) }
    if (type === 'SCRIPT_END') return { success: true, payload: endSession(payload) }
    throw new Error('unexpected ' + type)
  }
  const registry = createEngineRegistry({ onProbe() {}, onFallback() {} })
  registry.register(createPluginEngine({ send }))
  registry.register(createQuickjsEngine({ send, getTools: () => scriptableTools }))
  const before = fake.penpot.currentPage.findShapes().length
  const limits = { timeoutMs: 10000, layoutWaitMs: 100, saveWaitMs: 100 }
  const r = await runScript({ code, onError, agentCodeMode: { engine, limits }, deps: { registry, mutex: createMutex(), debug() {} } })
  return { r, left: fake.penpot.currentPage.findShapes().length - before }
}

const SVG = `await api.importSvg({ svg: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><path d="M0 0h10v10z"/></svg>', name: 'mark' });`

describe('SRS-10 FR-6: api.importSvg in the ledger of a script', () => {
  for (const engine of ['plugin', 'quickjs']) {
    it(`lists what it created and a rollback removes it (${engine})`, async () => {
      const kept = await run(engine, SVG)
      expect(kept.r.error).toBeUndefined()
      expect(kept.r.createdShapeIds).toHaveLength(1)
      const back = await run(engine, `${SVG}\nthrow new Error("x");`, 'rollback')
      expect(back.r.undo.rolledBack).toBe(true)
      expect(back.left).toBe(0)
    })
  }
})
