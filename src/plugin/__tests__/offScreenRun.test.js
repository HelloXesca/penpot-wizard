// @vitest-environment node
// SRS-43 AC-2: a script of both engines names what it left outside its screen, also when it fails.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { z } from 'zod'
import { createFakePenpot10 } from '../api10/testing/fakePenpot10'
import { dispatchClientQuery } from '../dispatch'
import { createScriptRunner } from '../script/scriptRunner'
import { beginSession, endSession, configureUndoSession, madeInside } from '../script/undoSession'
import { beginFitTurn, beginRun, endRun } from '../textFit'
import { beginMoves, endMoves, noteMove } from '../offScreen'
import { resetTurnState } from '../api10/turnState'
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
  beginFitTurn(`run${++turn}`) // a screen is named once in a turn
  home = fake.shapeOn(fake.activePageId(), 'board', { name: 'Home', x: 0, y: 0, width: 390, height: 844 })
  icon = fake.childOf(home, 'rect', { name: 'Icon', x: 139, y: 787, width: 24, height: 24 })
})
afterEach(() => { delete globalThis.penpot })

const run = (engine, code, registry) => runScript({
  code,
  agentCodeMode: { engine, limits: { timeoutMs: 5000, maxSyncSliceMs: 500, layoutWaitMs: 100, saveWaitMs: 100 } },
  deps: { registry, mutex: createMutex(), debug() {} },
})

function onPlugin(code) {
  const runner = createScriptRunner({ tools: [] })
  const send = async (type, payload) => (type === 'SCRIPT_RUN' ? runner.handleScriptRun(payload) : { success: true, payload: { evaluator: 'function' } })
  const registry = createEngineRegistry({ onProbe() {}, onFallback() {} })
  registry.register(createPluginEngine({ send }))
  return run('plugin', code, registry)
}

function onQuickjs(code, tools) {
  configureUndoSession({ getPenpot: () => fake.penpot })
  const send = async (type, payload) => {
    if (type === 'SCRIPT_BEGIN') { beginRun(); return { success: true, payload: beginSession(payload) } }
    if (type === 'SCRIPT_END') {
      const inner = madeInside(payload.runId)
      return { success: true, payload: { ...endSession(payload), ...endRun(payload.madeIds, 'ok', undefined, inner) } }
    }
    return dispatchClientQuery(type, payload)
  }
  const modify = {
    id: 'modify-rectangle',
    inputSchema: z.object({ shapeId: z.string(), parentY: z.number() }),
    function: ({ shapeId, parentY }) => send(T.MODIFY_SHAPE, { shapeId, propertiesToModify: { parentY } }),
  }
  const registry = createEngineRegistry({ onProbe() {}, onFallback() {} })
  registry.register(createQuickjsEngine({ send, getTools: () => tools ?? [modify] }))
  return run('quickjs', code, registry)
}

const NOTE = (id) => `Now wholly outside the board "Home" (390 x 844), which hides what is outside it: "Icon" (${id}) at 139, 1567. Move each back unless it is meant.`
const byId = (id) => `const s = penpot.currentPage.getShapeById(${JSON.stringify(id)});\n`

describe('SRS-43 AC-2: the plugin engine', () => {
  it('names the part after a raw write, and after a script that fails after it', async () => {
    const r = await onPlugin(byId(icon) + 's.parentY = 1567; return 1')
    expect(r.success, JSON.stringify(r.error)).toBe(true)
    expect(r.place).toBe(NOTE(icon))
    fake.record(icon).y = 787
    const failed = await onPlugin(byId(icon) + 's.y = 1567; throw new Error("no")')
    expect(failed.success).toBe(false)
    expect(failed.place).toBe(NOTE(icon))
  })

  it('says nothing when the part stays on the screen', async () => {
    expect((await onPlugin(byId(icon) + 's.y = 700')).place).toBeUndefined()
  })

  it('is judged at the end: moved out and back is quiet', async () => {
    expect((await onPlugin(byId(icon) + 's.y = 1567; s.y = 787')).place).toBeUndefined()
  })
})

describe('SRS-43 AC-2: a script that groups a part and moves the group', () => {
  it('names the part', async () => {
    const r = await onPlugin(`const g = penpot.group([penpot.currentPage.getShapeById(${JSON.stringify(icon)})]); g.parentY = 780; return 1`) // the fake's new group starts at 0, 0
    expect(r.success, JSON.stringify(r.error)).toBe(true)
    expect(r.place).toBe(NOTE(icon))
  })
})

describe('SRS-43 AC-2, NFR-3: the new layers of a script at its end', () => {
  // card > tile > leaf, all on the screen but what is moved off
  const nest = (y) => {
    const card = fake.childOf(home, 'group', { name: 'Card', x: 0, y, width: 60, height: 60 })
    const tile = fake.childOf(card, 'group', { x: 0, y, width: 40, height: 40 })
    return [card, tile, fake.childOf(tile, 'rect', { x: 0, y, width: 20, height: 20 })]
  }

  it('a layer that cannot be read does not break the run, and the others are named', () => {
    const page = fake.penpot.currentPage
    const lone = fake.childOf(home, 'rect', { x: 0, y: 2000, width: 20, height: 20 })
    const [broken] = nest(3000)
    const read = page.getShapeById.bind(page)
    vi.spyOn(fake.penpot, 'currentPage', 'get').mockReturnValue(new Proxy(page, {
      get: (t, key) => (key === 'getShapeById' ? (id) => { if (id === broken) throw new Error('gone'); return read(id) } : t[key]),
    }))
    beginRun()
    const out = endRun([broken, lone])
    vi.restoreAllMocks()
    expect(out.place.off.map((o) => o.id)).toContain(lone)
  })

  it('what is inside the new groups is not walked when nothing is off the screen', () => {
    const page = fake.penpot.currentPage
    const made = nest(10)
    const read = page.getShapeById.bind(page)
    let walked = 0
    const counted = (s) => new Proxy(s, { get: (t, key) => { if (key === 'children') walked += 1; return t[key] } })
    vi.spyOn(fake.penpot, 'currentPage', 'get').mockReturnValue(new Proxy(page, {
      get: (t, key) => (key === 'getShapeById' ? (id) => counted(read(id)) : t[key]),
    }))
    beginMoves()
    expect(endMoves(made)).toEqual({})
    vi.restoreAllMocks()
    expect(walked).toBe(0)
  })

  // each read of a `children` in the walk of a group
  const walks = (ids, inner) => {
    const page = fake.penpot.currentPage
    const read = page.getShapeById.bind(page)
    let count = 0
    const counted = (s) => s && new Proxy(s, { get: (t, key) => {
      if (key === 'parent') return counted(t.parent)
      if (key !== 'children') return t[key]
      count += 1
      return Array.from(t.children ?? []).map(counted)
    } })
    vi.spyOn(fake.penpot, 'currentPage', 'get').mockReturnValue(new Proxy(page, {
      get: (t, key) => (key === 'getShapeById' ? (id) => counted(read(id)) : t[key]),
    }))
    beginMoves()
    const out = endMoves(ids, inner)
    vi.restoreAllMocks()
    return { out, count }
  }

  it('a group of 300 layers off the screen is walked once, not once for each layer', () => {
    const card = fake.childOf(home, 'group', { name: 'Card', x: 0, y: 2000, width: 60, height: 60 })
    const leaves = Array.from({ length: 299 }, () => fake.childOf(card, 'rect', { x: 0, y: 2000, width: 20, height: 20 }))
    const { out, count } = walks([card, ...leaves])
    expect(out.off.map((o) => o.id)).toEqual([card])
    expect(count).toBeLessThanOrEqual(310) // the walk, and the row of the screen
  })

  it('3 groups deep: each is walked once', () => {
    const group = (parent) => fake.childOf(parent, 'group', { x: 0, y: 2000, width: 60, height: 60 })
    const a = group(home)
    const b = group(a)
    const c = group(b)
    const leaves = Array.from({ length: 100 }, () => fake.childOf(c, 'rect', { x: 0, y: 2000, width: 20, height: 20 }))
    const { out, count } = walks([a, b, c, ...leaves])
    expect(out.off.map((o) => o.id)).toEqual([a])
    // a walks b, c and the leaves; b walks c and the leaves; c walks the leaves
    expect(count).toBeLessThanOrEqual(3 * 103)
  })

  it('a new group off the screen with only new layers is named once; with an old one, that one is named', () => {
    const [card, tile, leaf] = nest(2000)
    beginMoves()
    expect(endMoves([card, tile, leaf]).off.map((o) => o.id)).toEqual([card])
    const [g, , old] = nest(2000)
    const inner = fake.penpot.currentPage.getShapeById(g).children[0].id
    beginMoves()
    noteMove({ owner: null, key: 'group', args: [[{ id: old, bounds: { x: 0, y: 10, width: 20, height: 20 } }]] })
    expect(endMoves([g, inner]).off.map((o) => o.id)).toEqual([old])
  })
})

describe('SRS-43 AC-2: the QuickJS engine', () => {
  const call = (id) => `await api.modifyRectangle({ shapeId: ${JSON.stringify(id)}, parentY: 1567 });\n`

  it('names the part an api call moved, also when the script fails after it', async () => {
    const r = await onQuickjs(call(icon) + 'return 1')
    expect(r.success, JSON.stringify(r.error)).toBe(true)
    expect(r.place).toBe(NOTE(icon))
    fake.record(icon).y = 787
    const failed = await onQuickjs(call(icon) + 'throw new Error("no")')
    expect(failed.success).toBe(false)
    expect(failed.place).toBe(NOTE(icon))
  }, 30000)
})

describe('SRS-44 AC-2: a script of both engines names the screen it covered', () => {
  const old = () => [60, 100, 140].map((y) => fake.childOf(home, 'rect', { x: 10, y, width: 100, height: 20 }))

  it('the plugin engine', async () => {
    old()
    const r = await onPlugin(`const r = penpot.createRectangle(); r.name = "Background"; r.resize(390, 844); r.fills = [{ fillColor: "#ffffff", fillOpacity: 1 }];
      penpot.currentPage.getShapeById(${JSON.stringify(home)}).appendChild(r); return 1`)
    expect(r.success, JSON.stringify(r.error)).toBe(true)
    expect(r.place).toMatch(/^New layer "Background" \([^)]+\) covers 4 older layers of screen "Home"/)
  })

  it('the QuickJS engine', async () => {
    old()
    const draw = {
      id: 'create-board',
      createsShapes: ['shape'],
      inputSchema: z.object({ name: z.string() }),
      function: ({ name }) => dispatchClientQuery(T.DRAW_SHAPE, { shapeType: 'board', params: { name, width: 390, height: 844 } }),
    }
    const r = await onQuickjs('await api.createBoard({ name: "Day" }); return 1', [draw])
    expect(r.success, JSON.stringify(r.error)).toBe(true)
    expect(r.place).toMatch(/^New board "Day" \([^)]+\) lies over screen "Home"/)
  }, 30000)
})
