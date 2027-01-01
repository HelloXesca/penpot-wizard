// @vitest-environment node
// SRS-40 FR-2, AC-2: the result names the texts that do not fit their own box, in both script engines and in the tools.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { z } from 'zod'
import { createFakePenpot10 } from '../api10/testing/fakePenpot10'
import { dispatchClientQuery } from '../dispatch'
import { createScriptRunner } from '../script/scriptRunner'
import { beginSession, endSession, configureUndoSession } from '../script/undoSession'
import { beginRun, endRun } from '../textFit'
import { resetTurnState } from '../api10/turnState'
import { prepareScript } from '@/codeMode/prepareScript'
import { createQuickjsEngine } from '@/codeMode/engines/quickjsEngine'
import { createPluginEngine } from '@/codeMode/engines/pluginEngine'
import { runScript, createMutex } from '@/codeMode/runScript'
import { createEngineRegistry } from '@/codeMode/engines/selectEngine'
import { ClientQueryType as T } from '@/types/types'

let fake
let newText
beforeEach(() => {
  fake = createFakePenpot10()
  newText = fake.penpot.createText
  globalThis.penpot = fake.penpot
  resetTurnState()
})
afterEach(() => { delete globalThis.penpot })

// a text of half its size per letter that wraps at its width, unless it grows in width
function text({ words = 'Own style text', size = '20', width = 150, height = 24, growType = 'auto-width', name = 'Title', measured = true } = {}) {
  const t = newText(words)
  Object.assign(fake.record(t.id), { fontSize: size, width, height, growType, name })
  const rec = fake.record(t.id)
  Object.defineProperty(rec, 'textBounds', {
    get: () => {
      if (!measured) return undefined
      const line = rec.characters.length * rec.fontSize * 0.5
      const lines = rec.growType === 'auto-width' ? 1 : Math.ceil(line / rec.width)
      return { x: rec.x, y: rec.y, width: Math.min(line, rec.growType === 'auto-width' ? line : rec.width), height: lines * rec.fontSize * 1.2 }
    },
  })
  return t
}

async function onPlugin(code) {
  const prepared = prepareScript(code)
  const reply = await createScriptRunner({ tools: [] }).handleScriptRun({
    runId: 'run', source: prepared.source, lineOffset: prepared.lineOffset, surface: 'penpot', onError: 'keep',
    limits: { timeoutMs: 2000, maxSyncSliceMs: 500, layoutWaitMs: 200, saveWaitMs: 200 },
  })
  expect(reply.success, reply.message).toBe(true)
  return reply.payload
}

const byId = (id) => `const s = penpot.currentPage.getShapeById(${JSON.stringify(id)});\n`

describe('SRS-40 AC-2 the script of the plugin engine', () => {
  it('names the text, the pixels, and that it stopped growing', async () => {
    const t = text()
    const out = await onPlugin(byId(t.id) + 's.fontSize = "28"; s.resize(s.width, 34)')
    expect(out.textFit).toEqual([{ id: t.id, name: 'Title', overH: 34, stoppedGrowing: true }])
    expect(out.textFitNote).toContain('"Title" (34 px too tall)')
    expect(out.textFitNote).toContain('growType')
  })

  it('says nothing when growType is set again', async () => {
    const t = text()
    const out = await onPlugin(byId(t.id) + 's.fontSize = "28"; s.resize(s.width, 34); s.growType = "auto-width"')
    expect(out.textFit).toBeUndefined()
  })

  it('says nothing for a fixed box that still fits', async () => {
    const t = text({ growType: 'fixed', height: 60 })
    expect((await onPlugin(byId(t.id) + 's.fontSize = "18"')).textFit).toBeUndefined()
  })

  it('names a growing text made fixed also when the words fit', async () => {
    const t = text()
    const out = await onPlugin(byId(t.id) + 's.resize(200, 60)')
    expect(out.textFit).toEqual([{ id: t.id, name: 'Title', stoppedGrowing: true }])
  })

  it('a text the script made is named only if it does not fit', async () => {
    text() // not touched
    const make = (height) => `const a = penpot.createText("Own style text"); a.growType = "auto-width"; a.resize(150, ${height}); a.growType = "fixed";`
    let made
    fake.penpot.createText = (words) => {
      made = text({ words, name: 'Made', size: '20' })
      return made
    }
    expect((await onPlugin(make(60))).textFit).toBeUndefined()
    const out = await onPlugin(make(10))
    expect(out.textFit).toEqual([{ id: made.id, name: 'Made', overH: 14 }])
  })

  it('measures 50 texts at most and says so', async () => {
    const ids = Array.from({ length: 51 }, () => text({ growType: 'fixed' }).id)
    const out = await onPlugin(`for (const id of ${JSON.stringify(ids)}) penpot.currentPage.getShapeById(id).fontSize = "28"`)
    expect(out.textFit).toHaveLength(50)
    expect(out.textFitMore).toBe(1)
    expect(out.textFitNote).toContain('1 more texts were not measured')
  })

  it('a text without a measure, and a wait that runs out, are "not measured"', async () => {
    const t = text({ measured: false })
    const out = await onPlugin(byId(t.id) + 's.fontSize = "28"')
    expect(out.textFit).toEqual([{ id: t.id, name: 'Title', notMeasured: true }])
    expect(out.textFitNote).toContain('Not measured')
    const u = text()
    fake.penpot.waitForLayoutUpdate = () => Promise.reject(new Error('too late'))
    expect((await onPlugin(byId(u.id) + 's.fontSize = "28"')).textFit).toEqual([{ id: u.id, name: 'Title', notMeasured: true }])
  })
})

describe('SRS-40 AC-2 the script of the QuickJS engine', () => {
  it('passes the report of SCRIPT_END on, with the texts api.* changed', async () => {
    const t = text({ growType: 'fixed' })
    configureUndoSession({ getPenpot: () => fake.penpot })
    const send = async (type, payload) => {
      if (type === 'SCRIPT_BEGIN') { beginRun(); return { success: true, payload: beginSession(payload) } }
      if (type === 'SCRIPT_END') return { success: true, payload: { ...endSession(payload), ...endRun(payload.madeIds) } }
      return dispatchClientQuery(type, payload)
    }
    const modify = {
      id: 'modify-text',
      inputSchema: z.object({ shapeId: z.string(), fontSize: z.string() }),
      function: ({ shapeId, fontSize }) => send(T.MODIFY_SHAPE, { shapeId, propertiesToModify: { fontSize } }),
    }
    const registry = createEngineRegistry({ onProbe() {}, onFallback() {} })
    registry.register(createQuickjsEngine({ send, getTools: () => [modify] }))
    const r = await runScript({
      code: `const r = await api.modifyText({ shapeId: ${JSON.stringify(t.id)}, fontSize: "28" });\nreturn r`,
      agentCodeMode: { engine: 'quickjs', limits: { timeoutMs: 5000, maxSyncSliceMs: 500 } },
      deps: { registry, mutex: createMutex(), debug() {} },
    })
    expect(r.success, JSON.stringify(r.error)).toBe(true)
    expect(r.textFit).toEqual([{ id: t.id, name: 'Title', overH: 44 }])
    expect(r.textFitNote).toContain('44 px too tall')
    expect(JSON.stringify(r.result)).not.toContain('do not fit') // the run measures at its end, not the tool inside it
  }, 30000)
})

describe('SRS-40 AC-2 the result of run-script with the plugin engine', () => {
  it('holds the report of the run', async () => {
    const t = text({ growType: 'fixed' })
    const runner = createScriptRunner({ tools: [] })
    const send = async (type, payload) => (type === 'SCRIPT_RUN' ? runner.handleScriptRun(payload) : { success: true, payload: { evaluator: 'function' } })
    const registry = createEngineRegistry({ onProbe() {}, onFallback() {} })
    registry.register(createPluginEngine({ send }))
    const r = await runScript({
      code: byId(t.id) + 's.fontSize = "28"; return 1',
      agentCodeMode: { engine: 'plugin', limits: { timeoutMs: 5000, maxSyncSliceMs: 500 } },
      deps: { registry, mutex: createMutex(), debug() {} },
    })
    expect(r.success, JSON.stringify(r.error)).toBe(true)
    expect(r.engine).toBe('plugin')
    expect(r.textFit).toEqual([{ id: t.id, name: 'Title', overH: 44 }])
    expect(r.textFitNote).toContain('44 px too tall')
  })
})

// the bounds of real letters, measured in Penpot (AC-5), on the real measuring
describe('SRS-40 FR-2.1 fits is judged by the lines', () => {
  const run = async ({ size, lineHeight, height, bounds, width = 119, wide = 105, growType = 'fixed', name = 'Title', extra = {} }) => {
    const t = newText('Own style text')
    Object.assign(fake.record(t.id), {
      name, fontSize: '16', lineHeight, width, height, growType, textBounds: { x: 0, y: 0, width: wide, height: bounds }, ...extra,
    })
    const reply = await dispatchClientQuery(T.MODIFY_SHAPE, { shapeId: t.id, propertiesToModify: { fontSize: String(size) } })
    expect(reply.success, reply.message).toBe(true)
    return reply
  }

  it.each([
    [20, '1.2', 24, 26], [28, '1.2', 34, 36], [28, '1', 28, 36], [24, '1.5', 36, 31],
  ])('%s px at %s in a box of %s with bounds %s: quiet', async (size, lineHeight, height, bounds) => {
    expect((await run({ size, lineHeight, height, bounds })).payload.textFit).toBeUndefined()
  })

  it.each([
    [28, '1.2', 34, 69.6, 34], [20, '1', 24, 46, 16], [20, '1.5', 60, 86, 26],
  ])('%s px at %s in a box of %s with bounds %s: named', async (size, lineHeight, height, bounds, overH) => {
    expect((await run({ size, lineHeight, height, bounds })).payload.textFit).toMatchObject([{ overH }])
  })

  it('a word wider than its box is named, unless the box grows in width', async () => {
    const long = { size: 20, lineHeight: '1.2', height: 24, bounds: 26, wide: 140 }
    expect((await run({ ...long, growType: 'auto-height' })).payload.textFit).toMatchObject([{ overW: 21 }])
    expect((await run({ ...long, growType: 'auto-width' })).payload.textFit).toBeUndefined()
  })

  it('a hidden text, or one in a hidden layer, is not named', async () => {
    const over = { size: 28, lineHeight: '1.2', height: 34, bounds: 69.6 }
    expect((await run({ ...over, extra: { hidden: true } })).payload.textFit).toBeUndefined()
  })

  it('long names are cut, and only the first few are listed', async () => {
    const over = { lineHeight: '1.2', height: 34, bounds: 69.6 }
    const ids = []
    for (let i = 0; i < 17; i += 1) {
      const t = newText('Own style text')
      Object.assign(fake.record(t.id), { name: `Text ${i} ${'x'.repeat(60)}`, width: 119, fontSize: '20', growType: 'fixed', ...over, textBounds: { x: 0, y: 0, width: 100, height: over.bounds } })
      ids.push(t.id)
    }
    const out = await onPlugin(`for (const id of ${JSON.stringify(ids)}) penpot.currentPage.getShapeById(id).fontSize = "28"`)
    expect(out.textFit).toHaveLength(17)
    expect(out.textFitNote).toContain(' and 12 more')
    expect(Math.max(...out.textFit.map((x) => x.name.length))).toBe(40)
    expect(out.textFitNote.length).toBeLessThan(450)
    const end = await dispatchClientQuery(T.TURN_END, {})
    expect(end.payload).toMatchObject({ more: 12 })
    expect(end.payload.names).toHaveLength(5)
    expect(end.payload.names[0].length).toBeLessThanOrEqual(40)
  })

  it('a text whose weight, font or line height the user changed since is not named at the end of the turn', async () => {
    for (const key of ['fontWeight', 'fontFamily', 'lineHeight']) {
      await dispatchClientQuery(T.TURN_BEGIN, { turnId: key })
      const { payload } = await run({ size: 28, lineHeight: '1.2', height: 34, bounds: 69.6 })
      expect(payload.textFit).toHaveLength(1)
      fake.record(payload.textFit[0].id)[key] = '2'
      expect((await dispatchClientQuery(T.TURN_END, { turnId: key })).payload?.names).toBeUndefined()
    }
  })
})

describe('SRS-40 AC-2 the tools', () => {
  const TOOLS = [
    ['modify-text', (id) => [T.MODIFY_SHAPE, { shapeId: id, propertiesToModify: { fontSize: '28' } }]],
    ['modify-text-range', (id) => [T.MODIFY_TEXT_RANGE, { shapeId: id, start: 0, end: 14, props: { fontSize: '28' } }]],
  ]

  it.each(TOOLS)('%s names the text that no longer fits', async (_, call) => {
    const t = text({ growType: 'fixed' })
    const [type, payload] = call(t.id)
    // the range of the fake keeps its own size
    if (type === T.MODIFY_TEXT_RANGE) fake.penpot.currentPage.getShapeById(t.id).fontSize = '28'
    const reply = await dispatchClientQuery(type, payload)
    expect(reply.success, reply.message).toBe(true)
    expect(reply.payload.textFit).toEqual([{ id: t.id, name: 'Title', overH: 44 }])
    expect(reply.message).toContain('The words do not fit the box of "Title"')
  })

  it('apply-typography names the text that no longer fits', async () => {
    const t = text({ growType: 'fixed' })
    const made = await dispatchClientQuery(T.CREATE_LIBRARY_TYPOGRAPHIES, { typographies: [{ name: 'Big', fontFamily: 'Inter', fontSize: 28 }] })
    const reply = await dispatchClientQuery(T.APPLY_TYPOGRAPHY, { typographyId: made.payload.typographies[0].id, shapeIds: [t.id] })
    expect(reply.payload.textFit).toEqual([{ id: t.id, name: 'Title', overH: 44 }])
  })

  it('apply-tokens names it for a token of the letters, not for a colour', async () => {
    const t = text({ growType: 'fixed', size: '28' }) // already too small for its words
    const set = fake.penpot.library.local.tokens.addSet({ name: 'base', active: true })
    set.addToken({ type: 'fontSizes', name: 'size.big', value: '28' })
    set.addToken({ type: 'color', name: 'ink', value: '#000000' })
    const apply = (tokenName, attr) => dispatchClientQuery(T.APPLY_TOKENS, { shapeIds: [t.id], assignments: [{ tokenName, attr }] })
    expect((await apply('ink', 'fill')).payload?.textFit).toBeUndefined()
    const reply = await apply('size.big', 'font-size')
    expect(reply.success, reply.message).toBe(true)
    expect(reply.payload.textFit).toEqual([{ id: t.id, name: 'Title', overH: 44 }])
  })

  it('a change that cannot change the room, and a text that fits, say nothing', async () => {
    const t = text({ growType: 'fixed' })
    const colour = await dispatchClientQuery(T.MODIFY_SHAPE, { shapeId: t.id, propertiesToModify: { fills: [] } })
    expect(colour.payload?.textFit).toBeUndefined()
    const ok = text({ growType: 'fixed', height: 60 })
    const size = await dispatchClientQuery(T.MODIFY_SHAPE, { shapeId: ok.id, propertiesToModify: { fontSize: '18' } })
    expect(size.payload.textFit).toBeUndefined()
  })
})
