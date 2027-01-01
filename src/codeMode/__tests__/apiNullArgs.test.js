// @vitest-environment node
// SRS-34 FR-6.1: the fills, strokes and shadows that api.getShape returns can be written back by an
// agent on CODE_MODE_AGENTS, on both engines, with the real tools. Nothing else is let through.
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
import { parseToolArgs } from '../facadeCore.js'
import { selectApiTools } from '../agentMode.js'
import { buildFunctionNames } from '../naming.js'

const LIMITS = { timeoutMs: 10000, maxSyncSliceMs: 1000, layoutWaitMs: 100, saveWaitMs: 100 }
const tool = (id) => scriptableTools.find((t) => t.id === id)

beforeAll(async () => {
  expect((await createQuickjsEngine({ getTools: () => scriptableTools }).probe()).ok).toBe(true)
}, 30000)

afterEach(() => { delete globalThis.penpot })

async function run(engine, code, { dropEmpty = true } = {}) {
  const fake = createFakePenpot10({ uuids: true, readable: true })
  globalThis.penpot = fake.penpot
  resetTurnState()
  configureUndoSession({ getPenpot: () => fake.penpot })
  const runner = createScriptRunner({ tools: scriptableTools, caps: { evaluator: 'function' } })
  const sent = []
  const send = async (type, payload) => {
    sent.push([type, payload])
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
  const r = await runScript({ code, dropEmpty, agentCodeMode: config, deps: { registry, mutex: createMutex(), debug() {}, apiFnNames } })
  return { ...r, sent }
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
  const empty = (list) => list.map((p) => ({ fillColor: null, fillOpacity: null, fillImage: null, strokeColorRefFile: null, strokeColorRefId: null, strokeColorGradient: null, ...p }));
  const stops = (list) => list.map((p) => p.fillColorGradient ? { ...p, fillColorGradient: { ...p.fillColorGradient, stops: p.fillColorGradient.stops.map((s) => ({ opacity: null, ...s })) } } : p);
  await modify({ shapeId: shape.id, propertiesToModify: { fills: stops(empty(read.fills)), strokes: empty(read.strokes) } });
  const after = (await api.getShape({ shapeId: shape.id })).shape;
  out.push({ before: [read.name, read.fills, read.strokes], after: [after.name, after.fills, after.strokes] });
}
return out;`

// Calls that would do more, or something else, if an empty field were left out of them.
const REFUSED = {
  'scope null': 'api.replaceColor({ from: { hex: "#111111" }, to: { hex: "#ff0000" }, scope: null })',
  'scope.shapeIds null': 'api.replaceColor({ from: { hex: "#111111" }, to: { hex: "#ff0000" }, scope: { shapeIds: null } })',
  'boardId null': 'api.setRulerGuides({ boardId: null, removeAll: true })',
  'parentId null': 'api.createRectangle({ parentId: null, width: 5, height: 5 })',
  'fills null': 'api.modifyRectangle({ shapeId: id, propertiesToModify: { fills: null } })',
  'properties null': 'api.modifyRectangle({ shapeId: id, propertiesToModify: null })',
  'characters null': 'api.createText({ characters: null })',
  'characters NaN': 'api.createText({ characters: NaN })',
  'empty fill item': 'api.modifyRectangle({ shapeId: id, propertiesToModify: { fills: [{ fillColor: null, fillOpacity: 0.5 }] } })',
  'empty stroke item': 'api.modifyRectangle({ shapeId: id, propertiesToModify: { strokes: [{ strokeColor: null, strokeWidth: null }] } })',
  'NaN in a fill': 'api.modifyRectangle({ shapeId: id, propertiesToModify: { fills: [{ fillColor: "#ff0000", fillOpacity: NaN }] } })',
  'Infinity in a stroke': 'api.modifyRectangle({ shapeId: id, propertiesToModify: { strokes: [{ strokeColor: "#ff0000", strokeWidth: Infinity }] } })',
}
const withShape = (call) => `const id = (await api.createRectangle({ width: 10, height: 10, fills: [{ fillColor: "#111111" }] })).shape.id;
let error = "ran";
try { await ${call}; } catch (e) { error = e.message; }
return [error, (await api.getShape({ shapeId: id })).shape.fills];`

describe('SRS-34 FR-6.1: empty fields of api arguments', () => {
  for (const engine of ['plugin', 'quickjs']) {
    it(`SRS-34 FR-6.1: a shape that was read goes back unchanged [${engine}]`, async () => {
      const r = await run(engine, ROUND_TRIP)
      expect(r.error).toBeUndefined()
      expect(r.result).toHaveLength(3)
      for (const { before, after } of r.result) expect(after).toEqual(before)
      for (const { before: [, fills, strokes] } of r.result) expect([fills.length, strokes.length]).toEqual([1, 1])
    })

    it(`SRS-34 NFR-5: for an agent off the list the same shape is refused, as before [${engine}]`, async () => {
      const r = await run(engine, ROUND_TRIP, { dropEmpty: false })
      expect(r.error.type).toBe('ApiValidationError')
      for (const [type, payload] of r.sent) if (type === 'SCRIPT_RUN') expect(payload).not.toHaveProperty('dropEmpty')
    })

    it(`SRS-34 NFR-5: nowhere else is an empty or a wrong value let through [${engine}]`, async () => {
      for (const [name, call] of Object.entries(REFUSED)) {
        const r = await run(engine, withShape(call))
        expect(r.result?.[0], name).toMatch(/invalid arguments/)
        expect(r.result[1], name).toEqual([{ fillColor: '#111111' }])
      }
    })

    it(`SRS-34 NFR-5: a looped object and a tree are refused at once [${engine}]`, async () => {
      const looped = 'const o = {}; o.a = o; o.b = o; await api.modifyRectangle({ shapeId: o, propertiesToModify: { fills: [o] } });'
      const tree = 'const make = (p, d) => { const s = { id: "x", parent: p }; s.children = d ? [make(s, d - 1), make(s, d - 1)] : []; return s; }; await api.deleteShape({ shapeId: make(null, 12) });'
      const board = 'const b = penpot.createBoard(); for (let i = 0; i < 8; i++) b.appendChild(penpot.createRectangle()); await api.modifyBoard({ shapeId: b, propertiesToModify: { name: "x" } });'
      for (const code of engine === 'plugin' ? [looped, tree, board] : [looped, tree]) {
        const started = Date.now()
        const r = await run(engine, code)
        expect(r.error?.message, code).toMatch(/invalid arguments|JSON-serialisable/)
        expect(Date.now() - started, code).toBeLessThan(2000)
      }
    })
  }

  it('SRS-34 FR-6.1: a shadow loses its empty fields, its colour too', () => {
    const shapeId = '11111111-1111-4111-8111-111111111111'
    const args = { shapeId, propertiesToModify: { shadows: [{ blur: 4, spread: null, color: { color: '#000000', id: null } }] } }
    const data = parseToolArgs(tool('modify-rectangle'), 'modifyRectangle', args, { dropEmpty: true })
    expect(data.propertiesToModify.shadows).toEqual([{ blur: 4, color: { color: '#000000' } }])
    expect(args.propertiesToModify.shadows[0].spread).toBeNull() // the script's object is not changed
  })
})
