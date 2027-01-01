// @vitest-environment node
// SRS-38 AC-3 for the agents that work by script (SRS-34 FR-6.1): the guard refuses, and the question
// can still be asked with a tool they have.
import './beautyMemoryStorage'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createFakePenpot10 } from '@/plugin/api10/testing/fakePenpot10'
import { resetTurnState } from '@/plugin/api10/turnState'
import { createScriptRunner } from '@/plugin/script/scriptRunner'
import { beginSession, endSession, configureUndoSession, noteMade } from '@/plugin/script/undoSession'
import { beginRun, endRun } from '@/plugin/textFit'
import { dispatchClientQuery } from '@/plugin/dispatch'
import { createQuickjsEngine } from '@/codeMode/engines/quickjsEngine'
import { takeRefused } from '@/plugin/script/protected'
import { prepareScript } from '@/codeMode/prepareScript'
import { resolveCodeModeConfig } from '@/codeMode/config'
import { CODE_MODE_AGENTS, codeModeOf, resolveAgentToolset, selectApiTools } from '@/codeMode/agentMode'
import { modifierAgent } from '@/assets/agents/modifierAgent'
import { componentBuilderAgent } from '@/assets/agents/componentBuilderAgent'

vi.mock('@/utils/pluginUtils', () => import('@/plugin/inRealmPluginUtils'))

const { initializeTools, getToolById } = await import('@/stores/toolsStore')
const { $pendingApprovals, respondToApproval, declineAllApprovals } = await import('@/stores/approvalStore')

let fake
let original
beforeEach(async () => {
  fake = createFakePenpot10()
  globalThis.penpot = fake.penpot
  resetTurnState()
  takeRefused()
  declineAllApprovals()
  const board = fake.penpot.createBoard()
  board.name = 'Button'
  original = fake.penpot.library.local.createComponent([board]).mainInstance().id
  await initializeTools()
})
afterEach(() => { declineAllApprovals(); delete globalThis.penpot })

async function run(agent, code) {
  const config = resolveCodeModeConfig(codeModeOf(agent))
  const prepared = prepareScript(code)
  const reply = await createScriptRunner({ tools: selectApiTools(config).map((t) => ({ ...t, inputSchema: { safeParse: (data) => ({ success: true, data }) } })) }).handleScriptRun({
    runId: 'run', source: prepared.source, lineOffset: prepared.lineOffset, surface: config.surface, onError: 'keep',
    limits: { timeoutMs: 2000, maxSyncSliceMs: 500, layoutWaitMs: 200, saveWaitMs: 200 },
  })
  return reply.payload
}

describe.each([modifierAgent, componentBuilderAgent])('SRS-38 with scripts on: $id', (agent) => {
  const there = () => !!fake.penpot.currentPage.getShapeById(original)

  it('a script cannot delete an original, by the raw call or by api, and deletes an ordinary layer', async () => {
    expect(CODE_MODE_AGENTS).toContain(agent.id)
    const plain = fake.penpot.createRectangle().id
    const out = await run(agent, `try { penpot.currentPage.getShapeById('${original}').remove() } catch (e) {}
      try { await api.deleteShape({ shapeId: '${original}' }) } catch (e) {}
      await api.deleteShape({ shapeId: '${plain}' }); return 1`)
    expect(out.error).toBeUndefined()
    expect(out.refusedDeletions).toEqual([{ kind: 'layer', id: original, name: 'Button', tool: 'delete-shape' }])
    expect(there()).toBe(true)
    expect(fake.penpot.currentPage.getShapeById(plain)).toBeFalsy()
  })

  it('has the tool the refusal names, and that tool asks on a card', async () => {
    expect(resolveAgentToolset(agent).toolIds).toContain('delete-shape')
    const call = getToolById('delete-shape').instance.execute({ shapeId: original }, { toolCallId: 't' })
    await vi.waitFor(() => expect($pendingApprovals.get()).toHaveLength(1))
    expect(there()).toBe(true)
    respondToApproval($pendingApprovals.get()[0].id, true)
    expect((await call).success).toBe(true)
    expect(there()).toBe(false)
  })
})

// SRS-3 FR-5.4: the copy that a failed script placed on the page is the script's own.
describe.each(['plugin', 'quickjs'])('a failed script that placed a copy (%s)', (engine) => {
  const tools = () => selectApiTools(codeModeOf(modifierAgent)).map((t) => ({ ...t, inputSchema: { safeParse: (data) => ({ success: true, data }) } }))
  const fail = async (code) => {
    if (engine === 'plugin') {
      const prepared = prepareScript(code)
      const reply = await createScriptRunner({ tools: tools() }).handleScriptRun({
        runId: 'run', source: prepared.source, lineOffset: prepared.lineOffset, surface: 'api', onError: 'rollback',
        limits: { timeoutMs: 2000, maxSyncSliceMs: 500, layoutWaitMs: 200, saveWaitMs: 200 },
      })
      return reply.payload
    }
    configureUndoSession({ getPenpot: () => fake.penpot })
    return createQuickjsEngine({ getTools: tools, send: async (type, payload) => {
      if (type === 'SCRIPT_BEGIN') { beginRun(); return { success: true, payload: beginSession(payload) } }
      if (type === 'SCRIPT_MADE') { noteMade(payload); return { success: true } }
      if (type === 'SCRIPT_END') return { success: true, payload: { ...endSession(payload), ...endRun(payload.madeIds) } }
      return dispatchClientQuery(type, payload)
    } }).run({ runId: 'q', code, prepared: prepareScript(code), onError: 'rollback', limits: { timeoutMs: 5000, maxSyncSliceMs: 500 } })
  }
  const componentId = () => fake.penpot.library.local.components[0].id
  const layers = () => fake.penpot.currentPage.findShapes().length

  it('takes the copy back', async () => {
    fake.penpot.currentPage.getShapeById(original).appendChild(fake.penpot.createRectangle())
    const before = layers()
    const out = await fail(`await api.placeComponent({ componentId: '${componentId()}' }); throw new Error('boom')`)
    expect(JSON.stringify(out.error)).toContain('boom')
    expect(out.undo.rollbackFailures).toEqual([])
    expect(layers()).toBe(before)
  }, 30000)
})
