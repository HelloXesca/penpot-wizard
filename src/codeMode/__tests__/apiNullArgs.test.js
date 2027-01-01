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
  const { shape } = await create({ ...args, fills: [{ fillColorGradient: gradient }], strokes: [{ strokeColor: "#222222", strokeWidth: 2 }], shadows: [{ blur: 4, "offset-x": 2, color: { color: "#000000", opacity: 0.2 } }] });
  const read = (await api.getShape({ shapeId: shape.id })).shape;
  const empty = (list) => list.map((p) => ({ fillColor: null, fillOpacity: null, fillImage: null, strokeColorRefFile: null, strokeColorRefId: null, strokeColorGradient: null, ...p }));
  const stops = (list) => list.map((p) => p.fillColorGradient ? { ...p, fillColorGradient: { ...p.fillColorGradient, stops: p.fillColorGradient.stops.map((s) => ({ opacity: null, ...s })) } } : p);
  await modify({ shapeId: shape.id, propertiesToModify: { fills: stops(empty(read.fills)), strokes: empty(read.strokes), shadows: read.shadows.map((s) => ({ ...s, color: { id: null, gradient: null, ...s.color } })) } });
  const after = (await api.getShape({ shapeId: shape.id })).shape;
  out.push({ before: [read.name, read.fills, read.strokes, read.shadows], after: [after.name, after.fills, after.strokes, after.shadows] });
}
return out;`

// Calls that would do more, or something else, if an empty field were left out of them.
const modify = (props) => `api.modifyRectangle({ shapeId: id, propertiesToModify: ${props} })`
const GOOD_STOPS = '[{ color: "#4f46e5", offset: 0 }, { color: "#06b6d4", offset: 1 }]'
const gradient = (over = '') => `{ type: "linear", startX: 0, startY: 0, endX: 1, endY: 1, width: 1, stops: ${GOOD_STOPS}${over} }`
const BAD_GRADIENTS = {
  'no stops': gradient(', stops: null'),
  'an empty stop': gradient(', stops: [null]'),
  'a stop without colour': gradient(', stops: [{ color: null, offset: 0 }]'),
  'a stop without offset': gradient(', stops: [{ color: "#000000", offset: null }]'),
  'a stop at NaN': gradient(', stops: [{ color: "#000000", offset: NaN }]'),
  'no start': gradient(', startX: null'),
  'an empty gradient': '{ type: null, stops: null }',
}
const REFUSED = {
  'scope null': 'api.replaceColor({ from: { hex: "#111111" }, to: { hex: "#ff0000" }, scope: null })',
  'scope.shapeIds null': 'api.replaceColor({ from: { hex: "#111111" }, to: { hex: "#ff0000" }, scope: { shapeIds: null } })',
  'boardId null': 'api.setRulerGuides({ boardId: null, removeAll: true })',
  'parentId null': 'api.createRectangle({ parentId: null, width: 5, height: 5 })',
  'characters null': 'api.createText({ characters: null })',
  'characters NaN': 'api.createText({ characters: NaN })',
  'properties null': modify('null'),
  'properties NaN': modify('NaN'),
  'fills null': modify('{ fills: null }'),
  'fills [null]': modify('{ fills: [null] }'),
  'fills [NaN]': modify('{ fills: [NaN] }'),
  'layoutChild NaN': modify('{ layoutChild: NaN }'),
  'opacity NaN': modify('{ opacity: NaN }'),
  'fill without colour': modify('{ fills: [{ fillColor: null, fillOpacity: 0.5 }] }'),
  'fill of nothing': modify('{ fills: [{ fillColor: null, fillColorGradient: null, libraryColorId: null }] }'),
  'fill colour NaN': modify('{ fills: [{ fillColor: NaN }] }'),
  'fill opacity NaN': modify('{ fills: [{ fillColor: "#ff0000", fillOpacity: NaN }] }'),
  'stroke without colour': modify('{ strokes: [{ strokeColor: null, strokeWidth: 2 }] }'),
  'stroke without width': modify('{ strokes: [{ strokeColor: "#ff0000", strokeWidth: null }] }'),
  'stroke of nothing': modify('{ strokes: [{ strokeColor: null, strokeWidth: null }] }'),
  'stroke width Infinity': modify('{ strokes: [{ strokeColor: "#ff0000", strokeWidth: Infinity }] }'),
  'shadow colour null': modify('{ shadows: [{ color: null }] }'),
  'shadow all null': modify('{ shadows: [{ blur: null, color: null, style: null }] }'),
  'shadow without colour': modify('{ shadows: [{ style: "drop-shadow", blur: 4, color: null }] }'),
  'shadow with no colour field': modify('{ shadows: [{ blur: 4, style: null }] }'),
  'shadow hex null': modify('{ shadows: [{ color: { color: null } }] }'),
  'shadow colour of nothing': modify('{ shadows: [{ blur: 4, color: { color: null, gradient: null, opacity: 1 } }] }'),
  'shadow blur null': modify('{ shadows: [{ blur: null, color: { color: "#ff0000" } }] }'),
  'shadow offset null': modify('{ shadows: [{ "offset-x": null, color: { color: "#ff0000" } }] }'),
  'shadow blur NaN': modify('{ shadows: [{ blur: NaN, color: { color: "#ff0000" } }] }'),
  'shadow hex NaN': modify('{ shadows: [{ color: { color: NaN } }] }'),
  'shadows [NaN]': modify('{ shadows: [NaN] }'),
  ...Object.fromEntries(Object.entries(BAD_GRADIENTS).flatMap(([name, g]) => [
    [`fill gradient with ${name}`, modify(`{ fills: [{ fillColor: null, fillColorGradient: ${g} }] }`)],
    [`stroke gradient with ${name}`, modify(`{ strokes: [{ strokeColorGradient: ${g}, strokeWidth: 1 }] }`)],
    [`shadow gradient with ${name}`, modify(`{ shadows: [{ color: { gradient: ${g} } }] }`)],
  ])),
}

// The same places with an empty field that can go: the item keeps what it is about.
const ACCEPTED = {
  'fill colour beside an empty gradient': '{ fills: [{ fillColor: "#ff0000", fillColorGradient: null, fillOpacity: null, fillColorRefId: null }] }',
  'fill gradient beside an empty colour': `{ fills: [{ fillColor: null, fillColorGradient: ${gradient()} }] }`,
  'stop without opacity': `{ fills: [{ fillColorGradient: ${gradient(', stops: [{ color: "#000000", offset: 0, opacity: null }]')} }] }`,
  'stroke colour beside an empty gradient': '{ strokes: [{ strokeColor: "#ff0000", strokeWidth: 2, strokeColorGradient: null, strokeOpacity: null }] }',
  'stroke gradient beside an empty colour': `{ strokes: [{ strokeColor: null, strokeColorGradient: ${gradient()}, strokeWidth: 2 }] }`,
  'shadow colour beside empty fields': '{ shadows: [{ style: null, blur: 4, color: { color: "#ff0000", gradient: null, opacity: null, id: null } }] }',
  'shadow gradient beside an empty colour': `{ shadows: [{ blur: 4, color: { color: null, gradient: ${gradient()} } }] }`,
}

const WITH_SHAPE = `const id = (await api.createRectangle({ width: 10, height: 10, fills: [{ fillColor: "#111111" }], strokes: [{ strokeColor: "#222222", strokeWidth: 1 }], shadows: [{ blur: 2, color: { color: "#333333" } }] })).shape.id;
const see = async () => { const s = (await api.getShape({ shapeId: id })).shape; return JSON.stringify([s.fills, s.strokes, s.shadows]); };
const before = await see();`
const tried = (call) => `${WITH_SHAPE}
let error = "ran";
try { await ${call}; } catch (e) { error = e.message; }
return [error, before === await see(), before];`

describe('SRS-34 FR-6.1: empty fields of api arguments', () => {
  for (const engine of ['plugin', 'quickjs']) {
    it(`SRS-34 FR-6.1: a shape that was read goes back unchanged [${engine}]`, async () => {
      const r = await run(engine, ROUND_TRIP)
      expect(r.error).toBeUndefined()
      expect(r.result).toHaveLength(3)
      for (const { before, after } of r.result) expect(after).toEqual(before)
      for (const { before: [, fills, strokes, shadows] } of r.result) expect([fills.length, strokes.length, shadows.length]).toEqual([1, 1, 1])
    })

    it(`SRS-34 NFR-5: for an agent off the list the same shape is refused, as before [${engine}]`, async () => {
      const r = await run(engine, ROUND_TRIP, { dropEmpty: false })
      expect(r.error.type).toBe('ApiValidationError')
      for (const [type, payload] of r.sent) if (type === 'SCRIPT_RUN') expect(payload).not.toHaveProperty('dropEmpty')
    })

    it(`SRS-34 NFR-5: nowhere else is an empty or a wrong value let through [${engine}]`, async () => {
      for (const [name, call] of Object.entries(REFUSED)) {
        const r = await run(engine, tried(call))
        const [error, same, before] = r.result ?? []
        expect(error, name).toMatch(/invalid arguments|"[^"]*" is (NaN|Infinity)/)
        expect(same, name).toBe(true)
        expect(before, name).toMatch(/#111111.*#222222.*#333333/)
      }
    })

    it(`SRS-34 FR-6.1: an empty field beside what the item is about is left out [${engine}]`, async () => {
      for (const [name, props] of Object.entries(ACCEPTED)) {
        const r = await run(engine, tried(modify(props)))
        expect(r.result?.slice(0, 2), name).toEqual(['ran', false])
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

  it('SRS-34 NFR-5: in QuickJS a NaN is refused only where empty fields are left out', async () => {
    const call = modify('{ layoutChild: { maxWidth: NaN } }')
    const off = await run('quickjs', tried(call), { dropEmpty: false })
    expect(off.result[0]).toBe('ran') // as before: JSON writes null, which here means no limit
    const on = await run('quickjs', tried(call))
    expect(on.result[0]).toContain('"maxWidth" is NaN')
  })

  it('SRS-34 FR-6.1: a shadow loses its empty fields, its colour too', () => {
    const shapeId = '11111111-1111-4111-8111-111111111111'
    const args = { shapeId, propertiesToModify: { shadows: [{ blur: 4, style: null, color: { color: '#000000', id: null } }] } }
    const data = parseToolArgs(tool('modify-rectangle'), 'modifyRectangle', args, { dropEmpty: true })
    expect(data.propertiesToModify.shadows).toEqual([{ blur: 4, color: { color: '#000000' } }])
    expect(args.propertiesToModify.shadows[0].style).toBeNull() // the script's object is not changed
  })
})

describe('SRS-10 FR-1.11: a misspelt or unset value is not a success', () => {
  const rect = (fill) => `api.createRectangle({ width: 5, height: 5, fills: [${fill}] })`
  const CALLS = {
    'fill with a misspelt key': [rect('{ colorId: "x" }'), /A fill needs/],
    'fill with opacity only': [rect('{ fillOpacity: 0.5 }'), /A fill needs/],
    'libraryColorId unset': [rect('{ libraryColorId: undefined }'), /libraryColorId is given and undefined/],
    'libraryColorId unset beside a colour': [rect('{ fillColor: "#111111", libraryColorId: undefined }'), /libraryColorId is given and undefined/],
    'typographyId unset': ['api.createText({ characters: "Hi", typographyId: undefined })', /typographyId is given and undefined/],
    'override fill with a library id only': ['api.placeComponent({ componentId: "c", overrides: [{ layer: "bg", fills: [{ libraryColorId: "x" }] }] })', /needs fillColor/],
    'override fill with a misspelt key': ['api.placeComponent({ componentId: "c", overrides: [{ layer: "bg", fills: [{ colorId: "x" }] }] })', /needs fillColor/],
    'replace-color with shapeIds beside scope': ['api.replaceColor({ shapeIds: ["x"], from: { hex: "#111111" }, to: { hex: "#222222" } })', /shapeIds/],
    'override fill with a library id and a colour': ['api.placeComponent({ componentId: "c", overrides: [{ layer: "bg", fills: [{ libraryColorId: "x", fillColor: "#111111" }] }] })', /libraryColorId/],
    'promote-to-library with shapeIds beside scope': ['api.promoteToLibrary({ shapeIds: ["x"], colors: [{ name: "A", color: "#111111" }] })', /shapeIds/],
    'typographyId unset in a change': ['api.modifyText({ shapeId: "x", propertiesToModify: { typographyId: undefined } })', /typographyId is given and undefined/],
  }
  for (const engine of ['plugin', 'quickjs']) {
    it(`is refused [${engine}]`, async () => {
      for (const [name, [call, message]] of Object.entries(CALLS)) {
        const r = await run(engine, `return await ${call};`)
        expect(r.error?.message, name).toMatch(message)
        expect(r.error?.message, name).not.toMatch(/JSON-serialisable/)
      }
    })

    it(`libraryId: undefined means the local library [${engine}]`, async () => {
      const r = await run(engine, 'return await api.createRectangle({ width: 5, height: 5, fills: [{ fillColor: "#111111", libraryId: undefined }] });')
      expect(r.error).toBeUndefined()
    })
  }
})
