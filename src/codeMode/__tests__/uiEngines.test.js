// @vitest-environment node
// SRS-34 AC-9: the same scripts with `ui` through the REAL runScript on both engines, with the real
// create, import and read tools, dispatched in realm over the fake Penpot of SRS-10.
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
import { selectApiTools } from '../agentMode.js'
import { buildFunctionNames } from '../naming.js'
import { setUiSet } from '../uiHelpers.js'

const LIMITS = { timeoutMs: 10000, maxSyncSliceMs: 1000, layoutWaitMs: 100, saveWaitMs: 100 }
const DRAWER_IDS = scriptableTools.map((t) => t.id).filter((id) => id !== 'import-svg')

beforeAll(async () => {
  expect((await createQuickjsEngine({ getTools: () => scriptableTools }).probe()).ok).toBe(true)
}, 30000)

afterEach(() => { delete globalThis.penpot })

function rig() {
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
  return { fake, registry }
}

async function run(engine, code, { ui = true, onError, limits, apiToolIds = DRAWER_IDS, textHeight } = {}) {
  const { fake, registry } = rig()
  if (textHeight !== undefined) {
    // Penpot measures a new text later: 1 at first
    const create = fake.penpot.createText
    fake.penpot.createText = (words) => {
      const text = create(words)
      fake.record(text.id).height = 1
      if (textHeight) setTimeout(() => { fake.record(text.id).height = textHeight }, 40)
      return text
    }
  }
  const config = { engine, apiToolIds, limits: { ...LIMITS, ...limits } }
  const names = buildFunctionNames(scriptableTools.map((t) => t.id))
  const apiFnNames = selectApiTools(config).map((t) => names.get(t.id))
  const before = fake.penpot.currentPage.findShapes().length
  const r = await runScript({ code, onError, ui, agentCodeMode: config, deps: { registry, mutex: createMutex(), debug() {}, apiFnNames } })
  const shapes = fake.penpot.currentPage.findShapes()
  const byId = new Map(shapes.map((s) => [s.id, s]))
  const list = shapes.map((s) => ({
    type: s.type, name: s.name, parent: byId.get(s.parent?.id)?.name ?? null, x: s.x, y: s.y,
    width: s.width, height: s.height, fills: s.fills, text: s.characters ?? null,
  }))
  return { r, list, made: shapes.length - before }
}

const SCREEN = `const screen = await ui.frame(null, { x: 10, y: 20, width: 390, height: 844, fill: "#ffffff", name: "Screen" });
const card = await ui.frame(screen, { x: 16, y: 96, width: 358, height: 120, layout: "column", gap: 8, padding: 12, name: "Card" });
await ui.box(card, { x: 4, y: 8, width: 40, height: 20, fill: "#0f766e", radius: 4, name: "Chip" });
const t = await ui.text(card, "Total balance", { x: 16, y: 16, width: 200, size: 14, color: "#64748b", name: "Label" });
for (const [i, size] of [16, 24, 48].entries()) await ui.icon(screen, "home", { x: 20 + i * 60, y: 20, size, color: "#7c3aed" });
return t;`

describe('SRS-34 AC-9: ui in both engines', () => {
  it('SRS-34 AC-9: the same script gives the same shapes in both engines', async () => {
    const a = await run('plugin', SCREEN)
    const b = await run('quickjs', SCREEN)
    expect(a.r.error).toBeUndefined()
    expect(b.r.error).toBeUndefined()
    expect(b.list).toEqual(a.list)
    expect(b.r.result).toEqual(a.r.result)
    expect(a.made).toBe(7)
    expect(a.r.createdShapeIds).toHaveLength(7)
    expect(b.r.createdShapeIds).toHaveLength(7)
    const icons = a.list.filter((s) => s.name === 'icon-home')
    expect(icons.map((s) => [s.parent, s.width, s.x, s.y])).toEqual([['Screen', 16, 30, 40], ['Screen', 24, 90, 40], ['Screen', 48, 150, 40]])
  })

  for (const engine of ['plugin', 'quickjs']) {
    it(`SRS-34 AC-9: created ids, limits and rollback count ui's shapes (${engine})`, async () => {
      const four = 'const f = await ui.frame(null, {});\nawait ui.box(f);\nawait ui.icon(f, "home");\nawait ui.text(f, "a");'
      const over = await run(engine, four, { limits: { maxOps: 2 } })
      expect(over.r.error.type).toBe('LimitExceeded')
      const back = await run(engine, `${four}\nthrow new Error("x");`, { onError: 'rollback' })
      expect(back.r.undo.rolledBack).toBe(true)
      expect(back.made).toBe(0)
      const kept = await run(engine, `${four}\nthrow new Error("x");`)
      expect(kept.r.createdShapeIds).toHaveLength(4)
    })

    it(`SRS-34 AC-9: an error inside a helper points at the model's line (${engine})`, async () => {
      for (const [code, line, message] of [
        ['const a = 1;\nawait ui.box("p", { nope: 1 });', 2, 'ui.box: unknown option "nope"'],
        ['await ui.box("p", { nope: 1 });', 1, 'ui.box: unknown option "nope"'],
        ['const f = await ui.frame(null, {});\n\nawait ui.text(f, "a", { size: "big" });', 3, 'ui.text: option "size"'],
        ['const f = await ui.frame(null, {});\nawait ui.box(f, { radius: "a" });', 2, 'ui.box: option "radius"'],
        ['async function card() {\n  await ui.icon("p", "hom");\n}\nawait card();', 2, 'ui.icon: no icon "hom"'],
        ['const a = 1;\nawait ui.icon("11111111-1111-4111-8111-111111111111", "home");', 2, 'getShape'],
      ]) {
        const { r } = await run(engine, code)
        expect(r.error?.message, code).toContain(message)
        expect(r.error.line, code).toBe(line)
        expect(r.error.codeFrame, code).toBeDefined()
      }
    })

    it(`SRS-34 AC-9: the column of an error on line 1 is the model's (${engine})`, async () => {
      const { r } = await run(engine, 'ui; null.x')
      expect(r.error.line).toBe(1)
      expect(r.error.column).toBeLessThanOrEqual(10)
    })

    it(`SRS-34 AC-9: an icon goes where its frame is now (${engine})`, async () => {
      const code = 'const f = await ui.frame(null, { width: 100, height: 100, name: "F" });\nawait api.modifyBoard({ shapeId: f.id, propertiesToModify: { x: 300, y: 400 } });\nawait ui.icon(f, "home", { x: 5, y: 6 });'
      const { r, list } = await run(engine, code)
      expect(r.error).toBeUndefined()
      expect(list.filter((s) => s.name === 'icon-home').map((s) => [s.x, s.y])).toEqual([[305, 406]])
    })

    it(`SRS-34 AC-9: what a script declares does not clash with ui (${engine})`, async () => {
      for (const [code, result] of [
        ['var ui = 3;\nreturn ui', 3],
        ['var row = 1;\nfunction row() {}\nreturn typeof ui + row', 'object1'],
        ['function pick() { return ui.box }\nreturn typeof pick() // ui', 'function'],
        ['await null;\nreturn typeof ui', 'object'],
      ]) {
        const { r } = await run(engine, code)
        expect(r.error, code).toBeUndefined()
        expect(r.result, code).toBe(result)
      }
    })

    it(`SRS-34 AC-9: ui.text returns the height once Penpot has measured it (${engine})`, async () => {
      const code = 'const f = await ui.frame(null, {});\nconst t = await ui.text(f, "a", { width: 100 });\nreturn t.height'
      const later = await run(engine, code, { textHeight: 64 })
      expect(later.r.error).toBeUndefined()
      expect(later.r.result).toBe(64)
      const never = await run(engine, code, { textHeight: 0 })
      expect(never.r.error).toBeUndefined()
      expect(never.r.result).toBe(1)
    })

    it(`SRS-34 AC-9: a script with its own ui keeps it (${engine})`, async () => {
      const { r } = await run(engine, 'const ui = 1;\nreturn ui')
      expect(r.result).toBe(1)
    })

    it(`SRS-34 AC-9: an agent off the list has no ui and no import-svg (${engine})`, async () => {
      const none = await run(engine, 'return typeof ui', { ui: false })
      expect(none.r.result).toBe('undefined')
      const svg = await run(engine, 'return typeof api.importSvg', { ui: false })
      expect(svg.r.result).toBe('undefined')
    })
  }
})

describe('SRS-34 plan 6.8: the smallest set in both engines', () => {
  it('SRS-34 AC-9: U3 draws the same texts and icons in both engines', async () => {
    const code = `const { shape } = await api.createBoard({ name: "Card", x: 0, y: 0, width: 200, height: 100 });
const t = await ui.text(shape.id, "Total", { x: 8, y: 8, size: 14, name: "Label" });
await ui.icon(shape.id, "home", { x: 8, y: t.y + t.height, size: 24 });
return { keys: Object.keys(ui), height: t.height };`
    setUiSet('U3')
    try {
      const plugin = await run('plugin', code)
      const quick = await run('quickjs', code)
      expect(plugin.r.error).toBeUndefined()
      expect(plugin.r.result).toEqual({ keys: ['text', 'icon'], height: 17 })
      expect(quick.r.result).toEqual(plugin.r.result)
      expect(quick.list).toEqual(plugin.list)
    } finally {
      setUiSet('U0')
    }
  })
})
