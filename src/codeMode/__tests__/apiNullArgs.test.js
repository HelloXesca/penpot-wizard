// @vitest-environment node
// SRS-34 FR-6.1: what api.getShape returns can be written back: empty fields of the arguments of
// api.* are left out before they are checked, on both engines, with the real tools.
import { describe, it, expect, vi, beforeAll, afterEach } from 'vitest'

vi.mock('@/utils/pluginUtils', () => import('@/plugin/inRealmPluginUtils'))

import { z } from 'zod'
import { runScript, createMutex } from '../runScript.js'
import { createEngineRegistry } from '../engines/selectEngine.js'
import { createPluginEngine } from '../engines/pluginEngine.js'
import { createQuickjsEngine } from '../engines/quickjsEngine.js'
import { createScriptRunner } from '@/plugin/script/scriptRunner'
import { configureUndoSession, beginSession, endSession } from '@/plugin/script/undoSession'
import { createFakePenpot10 } from '@/plugin/api10/testing/fakePenpot10'
import { scriptableTools } from '@/assets/tools/scriptableTools'
import { resetTurnState } from '@/plugin/api10/turnState'
import { parseToolArgs, NULL_FIELDS } from '../facadeCore.js'
import { selectApiTools } from '../agentMode.js'
import { buildFunctionNames } from '../naming.js'

const LIMITS = { timeoutMs: 10000, maxSyncSliceMs: 1000, layoutWaitMs: 100, saveWaitMs: 100 }
const tool = (id) => scriptableTools.find((t) => t.id === id)

beforeAll(async () => {
  expect((await createQuickjsEngine({ getTools: () => scriptableTools }).probe()).ok).toBe(true)
}, 30000)

afterEach(() => { delete globalThis.penpot })

async function run(engine, code) {
  const fake = createFakePenpot10({ uuids: true, readable: true })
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
  const config = { engine, limits: LIMITS }
  const names = buildFunctionNames(scriptableTools.map((t) => t.id))
  const apiFnNames = selectApiTools(config).map((t) => names.get(t.id))
  return runScript({ code, agentCodeMode: config, deps: { registry, mutex: createMutex(), debug() {}, apiFnNames } })
}

// A shape with a gradient and a stroke, read, given the empty fields Penpot reports, and written back.
const ROUND_TRIP = `const gradient = { type: "linear", startX: 0, startY: 0, endX: 1, endY: 1, width: 1, stops: [{ color: "#4f46e5", offset: 0 }, { color: "#06b6d4", offset: 1 }] };
const make = [
  [api.createRectangle, api.modifyRectangle, { name: "R", width: 40, height: 20 }],
  [api.createEllipse, api.modifyEllipse, { name: "E", width: 40, height: 20 }],
  [api.createText, api.modifyText, { name: "T", characters: "Hi", growType: "auto-width" }],
];
const out = [];
for (const [create, modify, args] of make) {
  const { shape } = await create({ ...args, fills: [{ fillColorGradient: gradient }], strokes: [{ strokeColor: "#222222", strokeWidth: 2 }] });
  const read = (await api.getShape({ shapeId: shape.id })).shape;
  const empty = (list) => list.map((p) => ({ fillColor: null, fillOpacity: null, strokeColorRefFile: null, strokeColorRefId: null, strokeColorGradient: null, ...p }));
  await modify({ shapeId: shape.id, propertiesToModify: { name: null, opacity: undefined, fills: empty(read.fills), strokes: empty(read.strokes) } });
  const after = (await api.getShape({ shapeId: shape.id })).shape;
  out.push({ before: [read.name, read.fills, read.strokes], after: [after.name, after.fills, after.strokes] });
}
return out;`

describe('SRS-34 FR-6.1: empty fields of api arguments', () => {
  for (const engine of ['plugin', 'quickjs']) {
    it(`SRS-34 FR-6.1: a shape that was read goes back unchanged [${engine}]`, async () => {
      const r = await run(engine, ROUND_TRIP)
      expect(r.error).toBeUndefined()
      expect(r.result).toHaveLength(3)
      for (const { before, after } of r.result) expect(after).toEqual(before)
      for (const { before: [, fills, strokes] } of r.result) expect([fills.length, strokes.length]).toEqual([1, 1])
    })

    it(`SRS-34 NFR-5: a wrong value that is not empty is still refused [${engine}]`, async () => {
      for (const width of ['"wide"', 'NaN', 'Infinity']) {
        const r = await run(engine, `await api.createRectangle({ width: ${width}, height: 10, name: null });`)
        expect(r.error.type, width).toBe('ApiValidationError')
      }
    })
  }

  it('SRS-34 NFR-5: a required field that is empty is still missing', () => {
    expect(() => parseToolArgs(tool('modify-rectangle'), 'modifyRectangle', { shapeId: null })).toThrow(/shapeId/)
  })

  it('SRS-34 NFR-5: where null is a value it stays one', () => {
    const shapeId = '11111111-1111-4111-8111-111111111111'
    const limits = { maxWidth: null, minHeight: null }
    const data = parseToolArgs(tool('modify-rectangle'), 'modifyRectangle', { shapeId, propertiesToModify: { layoutChild: limits } })
    expect(data.propertiesToModify.layoutChild).toEqual(limits)
    expect(parseToolArgs(tool('rotate-shape'), 'rotateShape', { shapeId, angle: 1, center: null }).center).toBeNull()
  })

  // a schema that starts to take null somewhere else must be named in NULL_FIELDS
  it('SRS-34 NFR-5: every field of a scriptable tool that takes null is left alone', () => {
    const found = new Set()
    for (const t of scriptableTools) {
      const root = z.toJSONSchema(t.inputSchema, { io: 'input', unrepresentable: 'any' })
      const walk = (node, keys, seen) => {
        if (!node || typeof node !== 'object') return
        if (node.$ref) {
          if (!seen.has(node.$ref)) walk(node.$ref === '#' ? root : root.$defs[node.$ref.split('/').pop()], keys, new Set([...seen, node.$ref]))
          return
        }
        const alts = node.anyOf || node.oneOf || node.allOf
        const anything = !alts && ['type', 'enum', 'const', 'properties', 'items'].every((k) => node[k] === undefined)
        if (anything || [].concat(node.type ?? []).includes('null') || node.enum?.includes(null) || node.const === null) {
          if (!keys.some((k) => NULL_FIELDS.includes(k))) found.add(`${t.id} ${keys.join('.')}`)
        }
        for (const alt of alts || []) walk(alt, keys, seen)
        for (const [k, v] of Object.entries(node.properties || {})) walk(v, [...keys, k], seen)
        for (const v of [node.items, node.additionalProperties, ...(node.prefixItems || [])]) walk(v, keys, seen)
      }
      walk(root, [], new Set())
    }
    expect([...found]).toEqual([])
  })
})
