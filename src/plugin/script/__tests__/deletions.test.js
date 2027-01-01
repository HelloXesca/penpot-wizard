// @vitest-environment node
// SRS-38 AC-1 to AC-4 (the steps that do not wait for the trial) and SRS-39 AC-1.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createFakePenpot10 } from '../../api10/testing/fakePenpot10'
import { createScriptRunner } from '../scriptRunner'
import { beginSession, endSession, configureUndoSession } from '../undoSession'
import { beginRun, endRun } from '../../textFit'
import { z } from 'zod'
import { createQuickjsEngine } from '@/codeMode/engines/quickjsEngine'
import { createPluginEngine } from '@/codeMode/engines/pluginEngine'
import { runScript, createMutex } from '@/codeMode/runScript'
import { createEngineRegistry } from '@/codeMode/engines/selectEngine'
import { takeRefused } from '../protected'
import { dispatchClientQuery } from '../../dispatch'
import { resetTurnState } from '../../api10/turnState'
import { prepareScript } from '@/codeMode/prepareScript'
import { ClientQueryType as T } from '@/types/types'

let fake
let ids
beforeEach(() => {
  fake = createFakePenpot10()
  globalThis.penpot = fake.penpot
  resetTurnState()
  takeRefused()
  const local = fake.penpot.library.local
  const board = fake.penpot.createBoard()
  board.name = 'Button'
  const comp = local.createComponent([board])
  const original = comp.mainInstance()
  const holder = fake.penpot.createBoard()
  holder.name = 'Holder'
  holder.appendChild(original)
  const set = local.tokens.addSet({ name: 'brand', active: true })
  set.addToken({ type: 'color', name: 'ink', value: '#000000' })
  local.tokens.addTheme({ group: 'mode', name: 'Dark' })
  ids = { original: original.id, holder: holder.id, set: set.id }
})
afterEach(() => { delete globalThis.penpot })

// api.* as the chat tools: one request each
const ask = (id, type, shape) => ({ id, inputSchema: z.object(shape), function: (input) => dispatchClientQuery(type, input) })
const apiTools = () => [
  ask('create-component', T.CREATE_COMPONENT, { shapeIds: z.array(z.string()) }),
  ask('delete-shape', T.DELETE_SHAPE, { shapeId: z.string() }),
  ask('modify-tokens-set', T.MODIFY_TOKENS_SET, { setId: z.string(), tokensToRemove: z.array(z.string()) }),
]

async function run(code) {
  const prepared = prepareScript(code)
  const reply = await createScriptRunner({ tools: apiTools() }).handleScriptRun({
    runId: 'run', source: prepared.source, lineOffset: prepared.lineOffset, surface: 'both', onError: 'keep',
    limits: { timeoutMs: 2000, maxSyncSliceMs: 500, layoutWaitMs: 200, saveWaitMs: 200 },
  })
  return reply.payload
}

const lib = 'penpot.library.local'
const shape = (id) => `penpot.currentPage.getShapeById(${JSON.stringify(id)})`
const there = () => {
  const local = fake.penpot.library.local
  return [local.components.length, local.tokens.sets.length, local.tokens.sets[0]?.tokens.length,
    local.tokens.themes.length, !!fake.penpot.currentPage.getShapeById(ids.original)]
}

describe('SRS-38 FR-1: a script deletes nothing protected', () => {
  const ROWS = [
    ['a component', () => `${lib}.components[0].remove()`, 'component', 'delete-component'],
    ['a token set', () => `${lib}.tokens.sets[0].remove()`, 'token set', 'remove-tokens-set'],
    ['a token theme', () => `${lib}.tokens.themes[0].remove()`, 'token theme', 'delete-token-theme'],
    ['a token', () => `${lib}.tokens.sets[0].tokens[0].remove()`, 'token', 'modify-tokens-set'],
    ['a kept function', () => `const r = ${lib}.tokens.sets[0].remove; r()`, 'token set', 'remove-tokens-set'],
    ['the original by mainInstance()', () => `${lib}.components[0].mainInstance().remove()`, 'layer', 'delete-shape'],
    ['the original found on the page', () => `${shape(ids.original)}.remove()`, 'layer', 'delete-shape'],
    ['a layer that holds the original', () => `${shape(ids.holder)}.remove()`, 'layer', 'delete-shape'],
    ['a page', () => 'penpot.currentPage.remove()', 'page', 'delete-page'],
  ]

  it.each(ROWS)('%s stays, and the result says so also when the script caught it', async (_, code, kind, tool) => {
    const before = there()
    const out = await run(`try { ${code()} } catch (e) { return e.message }`)
    expect(out.result).toContain(tool)
    expect(out.refusedDeletions).toEqual([{ kind, id: expect.any(String), name: expect.any(String), tool }])
    expect(out.result).toContain('itself, not in a script, with ')
    // a token goes by its name in its set, the rest by their id
    expect(out.result).toContain(kind === 'token' ? `setId "${ids.set}" and tokensToRemove ["ink"]` : `"${out.refusedDeletions[0].id}"`)
    expect(there()).toEqual(before)
  })

  it('an ordinary layer goes, and what the script made itself goes', async () => {
    const out = await run(`const r = penpot.createRectangle(); r.remove();
      const b = penpot.createBoard(); const c = ${lib}.createComponent([b]); c.mainInstance().remove();
      const s = ${lib}.tokens.addSet({ name: 'tmp' }); s.addToken({ type: 'color', name: 'x', value: '#111111' }).remove(); s.remove();
      ${lib}.tokens.addTheme({ group: 'g', name: 't' }).remove(); return 1`)
    expect(out.error).toBeUndefined()
    expect(out.refusedDeletions).toBeUndefined()
  })

  it('the next script cannot delete what an earlier one made', async () => {
    await run(`const s = ${lib}.tokens.addSet({ name: 'tmp' })`)
    const out = await run(`${lib}.tokens.sets[1].remove()`)
    expect(out.refusedDeletions).toEqual([{ kind: 'token set', id: expect.any(String), name: 'tmp', tool: 'remove-tokens-set' }])
  })

  it('a board of the script with the original of the user moved into it stays', async () => {
    const out = await run(`const b = penpot.createBoard(); b.appendChild(${shape(ids.original)}); b.remove()`)
    expect(out.refusedDeletions?.[0]).toMatchObject({ kind: 'layer', tool: 'delete-shape' })
  })

  it('an object of an unknown kind is refused', async () => {
    fake.penpot.library.local.tokens.later = { name: 'new thing', remove: () => { throw new Error('ran') } }
    const out = await run(`${lib}.tokens.later.remove()`)
    expect(out.refusedDeletions).toEqual([{ kind: 'object', id: undefined, name: 'new thing', tool: null }])
    expect(out.error.message).toContain('the user can do it in Penpot')
  })
})

describe('SRS-38 FR-1.4: what is own, by raw calls and by api.*', () => {
  it('a component made from an original of the user is not own, nor one from a layer that holds it', async () => {
    for (const given of [ids.original, ids.holder]) {
      const out = await run(`const c = ${lib}.createComponent([${shape(given)}]); c.mainInstance().remove()`)
      expect(out.refusedDeletions?.[0]).toMatchObject({ kind: 'layer' })
    }
    expect(fake.penpot.currentPage.getShapeById(ids.original)).toBeTruthy()
    const viaApi = await run(`const r = await api.createComponent({ shapeIds: [${JSON.stringify(ids.holder)}] });
      ${shape(ids.holder)}.remove()`)
    expect(viaApi.refusedDeletions?.[0]).toMatchObject({ kind: 'layer' })
  })

  it('a set or a token added under a name of the user is not own', async () => {
    const out = await run(`const s = ${lib}.tokens.addSet({ name: 'brand' });
      const t = ${lib}.tokens.sets[0].addToken({ type: 'color', name: 'ink', value: '#222222' });
      try { t.remove() } catch (e) {} s.remove()`)
    expect(out.refusedDeletions?.map((r) => r.kind)).toEqual(['token', 'token set'])
  })

  it('made by api.*, removed by a raw call, and the other way round', async () => {
    const out = await run(`const a = penpot.createBoard(); const made = await api.createComponent({ shapeIds: [a.id] });
      ${lib}.components[1].mainInstance().remove();
      const b = penpot.createBoard(); const c = ${lib}.createComponent([b]);
      await api.deleteShape({ shapeId: c.mainInstance().id });
      ${lib}.tokens.sets[0].addToken({ type: 'color', name: 'mine', value: '#333333' });
      await api.modifyTokensSet({ setId: ${JSON.stringify(ids.set)}, tokensToRemove: ['mine'] }); return 1`)
    expect(out.error).toBeUndefined()
    expect(out.refusedDeletions).toBeUndefined()
    expect(fake.penpot.library.local.tokens.sets[0].tokens.map((t) => t.name)).toEqual(['ink'])
  })

  it('two originals of one name give two entries, each with its id', async () => {
    const board = fake.penpot.createBoard()
    board.name = 'Button'
    const other = fake.penpot.library.local.createComponent([board]).mainInstance()
    const out = await run(`for (const id of ${JSON.stringify([ids.original, other.id])}) {
      try { penpot.currentPage.getShapeById(id).remove() } catch (e) {} }`)
    expect(out.refusedDeletions.map((r) => r.id)).toEqual([ids.original, other.id])
  })
})

describe('SRS-38 AC-3: the refusals are in the result of run-script, in both engines', () => {
  const engines = {
    plugin: () => {
      const runner = createScriptRunner({ tools: apiTools() })
      return createPluginEngine({ send: async (type, payload) => (type === 'SCRIPT_RUN' ? runner.handleScriptRun(payload) : { success: true, payload: { evaluator: 'function' } }) })
    },
    quickjs: () => {
      configureUndoSession({ getPenpot: () => fake.penpot })
      const send = async (type, payload) => {
        if (type === 'SCRIPT_BEGIN') { beginRun(); return { success: true, payload: beginSession(payload) } }
        if (type === 'SCRIPT_END') return { success: true, payload: { ...endSession(payload), ...endRun(payload.madeIds) } }
        return dispatchClientQuery(type, payload)
      }
      return createQuickjsEngine({ send, getTools: apiTools })
    },
  }

  it.each(Object.keys(engines))('%s', async (engine) => {
    const registry = createEngineRegistry({ onProbe() {}, onFallback() {} })
    registry.register(engines[engine]())
    const r = await runScript({
      code: `try { await api.deleteShape({ shapeId: ${JSON.stringify(ids.original)} }) } catch (e) {} return 1`,
      agentCodeMode: { engine, limits: { timeoutMs: 5000, maxSyncSliceMs: 500 } },
      deps: { registry, mutex: createMutex(), debug() {} },
    })
    expect(r.engine).toBe(engine)
    expect(r.refusedDeletions, JSON.stringify(r)).toEqual([{ kind: 'layer', id: ids.original, name: 'Button', tool: 'delete-shape' }])
  }, 30000)
})

describe('SRS-38 FR-3.1: the tool requests refuse without the card', () => {
  it('delete-shape on a holder of an original, and modify-tokens-set that removes', async () => {
    const del = await dispatchClientQuery(T.DELETE_SHAPE, { shapeId: ids.holder })
    expect(del.success).toBe(false)
    expect(del.message).toContain('"Button"')
    const tok = await dispatchClientQuery(T.MODIFY_TOKENS_SET, { setId: ids.set, tokensToRemove: ['ink'] })
    expect(tok.success).toBe(false)
    expect(there()).toEqual([1, 1, 1, 1, true])
    expect(takeRefused().map((r) => r.tool)).toEqual(['delete-shape', 'modify-tokens-set'])
  })

  it('with the key of the card both go, and an ordinary layer goes without it', async () => {
    expect((await dispatchClientQuery(T.DELETE_SHAPE, { shapeId: ids.holder, approved: true })).success).toBe(true)
    expect((await dispatchClientQuery(T.MODIFY_TOKENS_SET, { setId: ids.set, tokensToRemove: ['ink'], approved: true })).success).toBe(true)
    const r = fake.penpot.createRectangle()
    expect((await dispatchClientQuery(T.DELETE_SHAPE, { shapeId: r.id })).success).toBe(true)
  })

  it('a value that cannot be set loses no token (FR-3.5)', async () => {
    const reply = await dispatchClientQuery(T.MODIFY_TOKENS_SET, { setId: ids.set, tokensToModify: [{ name: 'ink', type: 'nope' }] })
    expect(reply.payload.errors[0].reason).toContain('keeps its old value')
    expect(fake.penpot.library.local.tokens.sets[0].tokens.map((t) => [t.name, t.value])).toEqual([['ink', '#000000']])
  })
})

describe('SRS-39 AC-1: applyTypography in a script', () => {
  it('uses the style to put itself on a text and on a part', async () => {
    const made = await dispatchClientQuery(T.CREATE_LIBRARY_TYPOGRAPHIES, { typographies: [{ name: 'Body', fontFamily: 'Inter', fontSize: 16 }] })
    expect(made.success, made.message).toBe(true)
    const t = fake.penpot.createText('Hello world')
    const out = await run(`const s = ${lib}.typographies[0]; const t = ${shape(t.id)};
      t.applyTypography(s); t.getRange(0, 5).applyTypography(s); return 1`)
    expect(out.error).toBeUndefined()
    expect(fake.record(t.id)).toMatchObject({ fontFamily: 'Inter', fontSize: '16' })
    expect(fake.record(t.id).rangeTypos).toEqual([{ start: 0, end: 5, id: made.payload.typographies[0].id }])
  })

  it('a name that is not in the set is no reason to refuse: "not found", and the rest is done', async () => {
    const reply = await dispatchClientQuery(T.MODIFY_TOKENS_SET, { setId: ids.set, tokensToRemove: ['nope'] })
    expect(reply.success, reply.message).toBe(true)
    expect(reply.payload.errors[0].reason).toContain('not found')
    expect(takeRefused()).toEqual([])
  })

  it('a bad change onto a name that exists still loses no token (FR-3.5)', async () => {
    fake.penpot.library.local.tokens.sets[0].addToken({ type: 'color', name: 'paper', value: '#FFFFFF' })
    const reply = await dispatchClientQuery(T.MODIFY_TOKENS_SET, { setId: ids.set, tokensToModify: [{ name: 'ink', newName: 'paper', type: 'nope' }] })
    expect(reply.payload.errors[0].reason).toContain('keeps its old value')
    expect(fake.penpot.library.local.tokens.sets[0].tokens.map((t) => t.name).sort()).toEqual(['ink', 'paper'])
  })
})
