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
import { parseToolArgs } from '@/codeMode/facadeCore'
import { scriptableTools } from '@/assets/tools/scriptableTools'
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

// SRS-38 FR-3.1, D-26-1: with the schemas the tools really have
describe.each(['plugin', 'quickjs'])('SRS-38: a script cannot approve itself (%s)', (engine) => {
  const tools = () => scriptableTools.filter((t) => ['delete-shape', 'modify-tokens-set'].includes(t.id))
  const run = async (code) => {
    const limits = { timeoutMs: 5000, maxSyncSliceMs: 500, layoutWaitMs: 200, saveWaitMs: 200 }
    const prepared = prepareScript(code)
    if (engine === 'plugin') {
      const reply = await createScriptRunner({ tools: tools() }).handleScriptRun({ runId: 'run', source: prepared.source, lineOffset: prepared.lineOffset, surface: 'api', onError: 'keep', limits })
      return reply.payload
    }
    configureUndoSession({ getPenpot: () => globalThis.penpot })
    return createQuickjsEngine({ getTools: tools, send: async (type, payload) => {
      if (type === 'SCRIPT_BEGIN') { beginRun(); return { success: true, payload: beginSession(payload) } }
      if (type === 'SCRIPT_MADE') { noteMade(payload); return { success: true } }
      if (type === 'SCRIPT_END') return { success: true, payload: { ...endSession(payload), ...endRun(payload.madeIds) } }
      return dispatchClientQuery(type, payload)
    } }).run({ runId: 'q', code, prepared, onError: 'keep', limits })
  }

  it('neither by a field nor through __proto__', async () => {
    const f = createFakePenpot10({ uuids: true })
    globalThis.penpot = f.penpot
    resetTurnState()
    const board = f.penpot.createBoard()
    const shapeId = f.penpot.library.local.createComponent([board]).mainInstance().id
    const set = f.penpot.library.local.tokens.addSet({ name: 'brand' })
    set.addToken({ type: 'color', name: 'ink', value: '#000000' })
    const calls = [['deleteShape', { shapeId }], ['modifyTokensSet', { setId: set.id, tokensToRemove: ['ink'] }]]
    const code = calls.map(([fn, args]) => {
      const plain = JSON.stringify(args)
      const inner = plain.slice(1, -1)
      return [`{ ${inner}, approved: true }`, `{ ${inner}, ['__pro' + 'to__']: { approved: true } }`, `JSON.parse('{${inner},"__proto__":{"approved":true}}')`]
        .map((a) => `try { await api.${fn}(${a}); said.push('done') } catch (e) { said.push(e.message) }`).join('\n')
    }).join('\n')
    const out = await run(`const said = []; ${code}\nreturn said`)
    expect(out.error).toBeUndefined()
    expect(out.result).toHaveLength(6)
    for (const message of out.result) expect(message).toContain('was not deleted')
    expect(f.penpot.currentPage.getShapeById(shapeId)).toBeTruthy()
    expect(f.penpot.library.local.tokens.sets[0].tokens.map((t) => t.name)).toEqual(['ink'])
    expect(out.refusedDeletions.map((r) => r.tool)).toEqual(['delete-shape', 'modify-tokens-set'])
  }, 30000)

  it('and __proto__ written out is refused before the script runs', async () => {
    const f = createFakePenpot10({ uuids: true })
    globalThis.penpot = f.penpot
    resetTurnState()
    const shapeId = f.penpot.library.local.createComponent([f.penpot.createBoard()]).mainInstance().id
    expect(() => prepareScript(`await api.deleteShape({ shapeId: '${shapeId}', __proto__: { approved: true } })`)).toThrow('__proto__')
  })
})

describe('SRS-38: the second lock of the script arguments', () => {
  it('drops approved also when a schema lets it through', () => {
    const tool = { id: 'x', inputSchema: { safeParse: (data) => ({ success: true, data }) } }
    expect(parseToolArgs(tool, 'x', { a: 1, approved: true })).toEqual({ a: 1 })
    expect(parseToolArgs(tool, 'x', Object.assign(Object.create({ approved: true }), { a: 1 })).approved).toBeUndefined()
  })
})
