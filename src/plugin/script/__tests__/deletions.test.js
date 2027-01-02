// @vitest-environment node
// SRS-38 AC-1 to AC-4 (the steps that do not wait for the trial) and SRS-39 AC-1.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createFakePenpot10 } from '../../api10/testing/fakePenpot10'
import { createScriptRunner, handleScriptRun, configureScriptRunner } from '../scriptRunner'
import { beginSession, endSession, configureUndoSession, abandonAll, noteMade } from '../undoSession'
import { beginRun, endRun } from '../../textFit'
import { z } from 'zod'
import { createQuickjsEngine } from '@/codeMode/engines/quickjsEngine'
import { createPluginEngine } from '@/codeMode/engines/pluginEngine'
import { runScript, createMutex } from '@/codeMode/runScript'
import { createEngineRegistry } from '@/codeMode/engines/selectEngine'
import { addOwn, isOwn, takeRefused } from '../protected'
import { dispatchClientQuery } from '../../dispatch'
import { resetTurnState, beginTurn, noteRollback } from '../../api10/turnState'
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
  ask('duplicate-tokens-set', T.DUPLICATE_TOKENS_SET, { setId: z.string() }),
  // while the call waits, someone else works: the user, and a chat tool of another agent
  {
    id: 'others-work',
    inputSchema: z.object({ boardId: z.string().optional() }),
    function: async ({ boardId }) => {
      await null
      const local = fake.penpot.library.local
      if (boardId) local.createComponent([fake.penpot.currentPage.getShapeById(boardId)])
      else {
        local.tokens.addSet({ name: 'by a colleague' })
        await dispatchClientQuery(T.CREATE_TOKENS_SET, { name: 'by another agent', tokens: [] })
      }
      return { success: true, payload: {} }
    },
  },
  ask('flatten-shapes', T.FLATTEN_SHAPES, { shapeIds: z.array(z.string()) }),
  ask('modify-tokens-set', T.MODIFY_TOKENS_SET, { setId: z.string(), tokensToRemove: z.array(z.string()).optional(), tokensToModify: z.array(z.any()).optional() }),
]

async function run(code, onError = 'keep') {
  const prepared = prepareScript(code)
  const reply = await createScriptRunner({ tools: apiTools() }).handleScriptRun({
    runId: 'run', source: prepared.source, lineOffset: prepared.lineOffset, surface: 'both', onError,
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
        if (type === 'SCRIPT_MADE') { noteMade(payload); return { success: true } }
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
    expect(r.refusedDeletions, JSON.stringify(r)).toEqual([{ kind: 'layer', id: ids.original, name: 'Button', tool: 'delete-shape', agents: ['drawer', 'modifier', 'component-builder'] }])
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

describe('SRS-38 FR-1.4: nothing of others becomes own', () => {
  const names = () => fake.penpot.library.local.tokens.sets.map((x) => x.name)
  const change = (mod) => `await api.modifyTokensSet({ setId: ${JSON.stringify(ids.set)}, tokensToModify: [${JSON.stringify(mod)}] });`
  const first = `${lib}.tokens.sets[0].tokens[0]`

  it.each([
    ['renamed and made again', { name: 'ink', newName: 'x', value: '#000000' }],
    ['made again', { name: 'ink', value: '#010101' }],
    ['renamed', { name: 'ink', newName: 'x' }],
  ])('a token of the user %s by the script is still the user\'s', async (_, mod) => {
    const out = await run(`${change(mod)} ${first}.remove()`)
    expect(out.refusedDeletions?.[0]).toMatchObject({ kind: 'token' })
    expect(there()[2]).toBe(1)
  })

  it('a token of the script keeps being its own when made again, and when renamed', async () => {
    const out = await run(`const s = ${lib}.tokens.addSet({ name: 'tmp' }); s.addToken({ type: 'color', name: 'q', value: '#111111' });
      await api.modifyTokensSet({ setId: s.id, tokensToModify: [{ name: 'q', newName: 'r', value: '#222222' }] });
      await api.modifyTokensSet({ setId: s.id, tokensToRemove: ['r'] }); s.remove(); return 1`)
    expect(out.error).toBeUndefined()
    expect(out.refusedDeletions).toBeUndefined()
  })

  it('an api call that waits takes nothing of what a raw call made from the original meanwhile', async () => {
    for (const code of [
      `await Promise.all([api.createComponent({ shapeIds: [${JSON.stringify(ids.original)}] }), api.duplicateTokensSet({ setId: ${JSON.stringify(ids.set)} })]);`,
      `const p = api.duplicateTokensSet({ setId: ${JSON.stringify(ids.set)} }); ${lib}.createComponent([${shape(ids.original)}]); await p;`,
    ]) {
      const out = await run(`${code} ${shape(ids.original)}.remove()`)
      expect(out.refusedDeletions?.[0]).toMatchObject({ kind: 'layer', id: ids.original })
    }
    expect(there()[4]).toBe(true)
  })

  it('a set that the user or another agent added while a call waited stays', async () => {
    const out = await run(`await api.othersWork({});
      for (const s of ${lib}.tokens.sets.slice(1)) { try { s.remove() } catch (e) {} }`)
    expect(out.refusedDeletions?.map((r) => r.name)).toEqual(['by a colleague', 'by another agent'])
    expect(names()).toEqual(['brand', 'by a colleague', 'by another agent'])
  })

  it('a variant the script adds to its own set is its own (addVariant)', async () => {
    const out = await run(`const c = ${lib}.createComponent([penpot.createBoard()]); c.transformInVariant(); c.variants.addVariant();
      const all = c.variants.variantComponents(); all[all.length - 1].remove(); return all.length`)
    expect(out.error).toBeUndefined()
    expect(out.result).toBe(2) // refused before this repair: addVariant gives nothing back
    expect(out.refusedDeletions).toBeUndefined()
  })
})

describe('SRS-38 FR-1.4: the own list ends with its run', () => {
  it('after a rollback, which may still delete the run\'s own component', async () => {
    const out = await run(`const b = penpot.createBoard(); const c = ${lib}.createComponent([b]); console.log('own', c.id, b.id); throw new Error('boom')`, 'rollback')
    const [, comp, board] = out.logs.join(' ').match(/own (\S+) (\S+)/)
    expect(out.undo.rollbackFailures).toEqual([])
    expect(fake.penpot.currentPage.getShapeById(board)).toBeFalsy()
    expect(isOwn(comp)).toBe(false)
  })

  it('also when the watchdog closes the session', () => {
    vi.useFakeTimers()
    configureUndoSession({ getPenpot: () => fake.penpot })
    beginRun()
    beginSession({ runId: 'q', watchdogMs: 10 })
    addOwn(['x'])
    expect(isOwn('x')).toBe(true)
    vi.advanceTimersByTime(20)
    vi.useRealTimers()
    expect(isOwn('x')).toBe(false)
    abandonAll()
  })
})

describe('SRS-3 FR-5.4 with SRS-38: a rollback keeps a layer that someone else made a component of', () => {
  it('plugin engine', async () => {
    const out = await run(`const b = penpot.createBoard(); console.log('board', b.id); await api.othersWork({ boardId: b.id }); throw new Error('boom')`, 'rollback')
    const board = out.logs.join(' ').match(/board (\S+)/)[1]
    expect(fake.penpot.currentPage.getShapeById(board)).toBeTruthy()
    expect(out.undo.rollbackFailures).toEqual([board])
    expect(out.logs.join(' ')).toContain('which the script did not make')
  })

  it('QuickJS path', () => {
    configureUndoSession({ getPenpot: () => fake.penpot })
    beginRun()
    beginSession({ runId: 'q' })
    const board = fake.penpot.createBoard()
    noteMade({ runId: 'q', type: 'CREATE_BOARD', input: {}, payload: {} })
    fake.penpot.library.local.createComponent([board])
    const out = endSession({ runId: 'q', deleteShapeIds: [board.id] })
    endRun()
    expect(out.deleteFailures).toEqual([{ id: board.id, error: expect.stringContaining('which the script did not make') }])
    expect(fake.penpot.currentPage.getShapeById(board.id)).toBeTruthy()
  })
})

const loose = { safeParse: (data) => ({ success: true, data }) }
const custom = (id, fn, more = {}) => ({ id, inputSchema: loose, function: fn, ...more })
const chat = (id, type) => custom(id, (input) => dispatchClientQuery(type, input))

async function runIn(engine, code, tools, onError = 'keep', timeoutMs = 5000) {
  const engines = {
    plugin: () => {
      const runner = createScriptRunner({ tools })
      return createPluginEngine({ send: async (type, payload) => (type === 'SCRIPT_RUN' ? runner.handleScriptRun(payload) : { success: true, payload: { evaluator: 'function' } }) })
    },
    quickjs: () => {
      configureUndoSession({ getPenpot: () => fake.penpot })
      return createQuickjsEngine({ getTools: () => tools, send: async (type, payload) => {
        if (type === 'SCRIPT_BEGIN') { beginRun(); return { success: true, payload: beginSession(payload) } }
        if (type === 'SCRIPT_MADE') { noteMade(payload); return { success: true } }
        if (type === 'SCRIPT_END') return { success: true, payload: { ...endSession(payload), ...endRun(payload.madeIds) } }
        return dispatchClientQuery(type, payload)
      } })
    },
  }
  const registry = createEngineRegistry({ onProbe() {}, onFallback() {} })
  registry.register(engines[engine]())
  return runScript({ code, onError, agentCodeMode: { engine, onError, limits: { timeoutMs, maxSyncSliceMs: 500 } }, deps: { registry, mutex: createMutex(), debug() {} } })
}

describe.each(['plugin', 'quickjs'])('SRS-38 FR-1.4: the own list lives as long as its run (%s)', (engine) => {
  it('a call that answers after the run adds nothing, and the chat asks before deleting the original', async () => {
    let release
    let done
    const gate = new Promise((r) => { release = r })
    const finished = new Promise((r) => { done = r })
    let board
    const slow = custom('slow-make', async () => {
      const b = fake.penpot.createBoard()
      board = b.id
      const reply = await dispatchClientQuery(T.CREATE_COMPONENT, { shapeIds: [b.id] })
      await gate
      setTimeout(done, 20)
      // a handler that answers late with what it made
      return { ...reply, payload: { ...reply.payload, madeIds: [reply.payload.componentId] } }
    })
    await runIn(engine, 'api.slowMake({}); await null; return 1', [slow])
    release()
    await finished
    const made = fake.penpot.library.local.components.at(-1)
    expect(made.mainInstance().id).toBe(board)
    expect(isOwn(made.id)).toBe(false)
    const del = await dispatchClientQuery(T.DELETE_SHAPE, { shapeId: board })
    expect(del.success).toBe(false)
    takeRefused()
  }, 30000)

  it('what a call of the run made can be deleted in the same run', async () => {
    const newBoard = custom('new-board', async () => {
      const b = fake.penpot.createBoard()
      return { success: true, payload: { shape: { id: b.id } } }
    }, { createsShapes: ['shape'] })
    const r = await runIn(engine, `const id = (await api.newBoard({})).shape.id; await api.createComponent({ shapeIds: [id] });
      await api.deleteShape({ shapeId: id }); return 1`, [newBoard, chat('create-component', T.CREATE_COMPONENT), chat('delete-shape', T.DELETE_SHAPE)])
    expect(r.error).toBeUndefined()
    expect(r.refusedDeletions).toBeUndefined()
  }, 30000)

  it('what a failed call left behind is the run\'s own', async () => {
    const half = custom('half-made', async () => {
      const token = fake.penpot.library.local.tokens.sets[0].addToken({ type: 'color', name: 'half', value: '#111111' })
      return { success: false, message: 'read-back mismatch', payload: { madeIds: [token.id] } }
    })
    const r = await runIn(engine, `try { await api.halfMade({}) } catch (e) {}
      await api.modifyTokensSet({ setId: ${JSON.stringify(ids.set)}, tokensToRemove: ['half'] }); return 1`, [half, chat('modify-tokens-set', T.MODIFY_TOKENS_SET)])
    expect(r.error).toBeUndefined()
    expect(fake.penpot.library.local.tokens.sets[0].tokens.map((t) => t.name)).toEqual(['ink'])
  }, 30000)
})

describe.each(['plugin', 'quickjs'])('SRS-38 FR-1.4: a call that answers while a failed run still waits for it (%s)', (engine) => {
  it.each([
    ['an error', "api.slowMake({ id }); throw new Error('boom')", 5000, 600],
    ['a timeout', 'await api.slowMake({ id })', 1000, 1600],
  ])('after %s the rollback deletes the board of the script', async (_, rest, timeoutMs, delay) => {
    let board
    const newBoard = custom('new-board', async () => {
      const b = fake.penpot.createBoard()
      board = b.id
      return { success: true, payload: { shape: { id: b.id } } }
    }, { createsShapes: ['shape'] })
    const slow = custom('slow-make', async ({ id }) => {
      await new Promise((r) => { setTimeout(r, delay) })
      return dispatchClientQuery(T.CREATE_COMPONENT, { shapeIds: [id] })
    })
    const r = await runIn(engine, `const id = (await api.newBoard({})).shape.id; ${rest}`, [newBoard, slow], 'rollback', timeoutMs)
    expect(r.error, JSON.stringify(r)).toBeTruthy()
    expect(fake.penpot.library.local.components.length).toBeGreaterThan(1)
    expect(fake.penpot.currentPage.getShapeById(board)).toBeFalsy()
  }, 30000)
})

describe.each(['plugin', 'quickjs'])('SRS-38 FR-1.4: the noted ids do not go back to the script (%s)', (engine) => {
  it('neither in a result nor in the payload of an error', async () => {
    const ok = custom('ok-make', async () => ({ success: true, payload: { a: 1, madeIds: ['x'], madeInside: ['y'] } }))
    const bad = custom('bad-make', async () => ({ success: false, message: 'no', payload: { b: 2, madeIds: ['x'] } }))
    const r = await runIn(engine, 'const a = await api.okMake({}); try { await api.badMake({}) } catch (e) { return [a, e.payload] }', [ok, bad])
    expect(r.result, JSON.stringify(r.error)).toEqual([{ a: 1 }, { b: 2 }])
  }, 30000)
})

describe('SRS-38: repairs after the third review', () => {
  it('an own token set that holds a token someone else added is not removed', async () => {
    const other = custom('others-token', async () => {
      fake.penpot.library.local.tokens.sets[1].addToken({ type: 'color', name: 'theirs', value: '#111111' })
      return { success: true, payload: {} }
    })
    const r = await runIn('plugin', `const s = ${lib}.tokens.addSet({ name: 'tmp' }); s.addToken({ type: 'color', name: 'q', value: '#111111' });
      await api.othersToken({}); s.remove()`, [other])
    expect(r.error.message).toContain('holds a token that the script did not make')
    expect(fake.penpot.library.local.tokens.sets).toHaveLength(2)
  }, 30000)

  it('a group the script made around an original of the user is ungrouped by the rollback', async () => {
    const out = await run(`const g = penpot.group([${shape(ids.original)}]); console.log('group', g.id); throw new Error('boom')`, 'rollback')
    const group = out.logs.join(' ').match(/group (\S+)/)[1]
    expect(fake.penpot.currentPage.getShapeById(group)).toBeFalsy()
    expect(fake.penpot.currentPage.getShapeById(ids.original)).toBeTruthy()
    expect(out.undo.rollbackFailures).toEqual([])
  })

  it('a layer that someone else adds while the tool still waits is not taken as made', async () => {
    let added
    const slow = custom('place-component', async () => {
      const b = fake.penpot.createBoard()
      await null
      const c = fake.penpot.createRectangle()
      b.appendChild(c)
      added = c.id
      return { success: true, payload: { instanceId: b.id, shape: { id: b.id } } }
    }, { createsShapes: ['shape'] })
    await runIn('plugin', 'await api.placeComponent({}); throw new Error("boom")', [slow], 'rollback')
    expect(fake.penpot.currentPage.getShapeById(added)).toBeTruthy()
  }, 30000)

  it('two tokens of one name: refused when any of them is not the run\'s own', async () => {
    const set = fake.penpot.library.local.tokens.sets[0]
    const other = set.addToken({ type: 'color', name: 'q', value: '#111111' })
    other.name = 'ink'
    beginRun()
    addOwn([set.tokens[0].id]) // the one that is found first
    const reply = await dispatchClientQuery(T.MODIFY_TOKENS_SET, { setId: ids.set, tokensToRemove: ['ink'] })
    endRun()
    expect(reply.success).toBe(false)
    expect(set.tokens).toHaveLength(2)
    takeRefused()
  })

  it('addVariant on a plain component is left to Penpot', async () => {
    const out = await run(`${lib}.createComponent([penpot.createBoard()]).addVariant(); return 1`)
    expect(out.error?.message ?? '').not.toContain('variantComponents')
  })
})

// FR-1.2 and FR-1.4: a removal is judged by what would go with it at that moment
describe('SRS-38: what would go along stays', () => {
  const mine = () => `const b = penpot.createBoard(); b.name = 'Mine'; const c = ${lib}.createComponent([b]);`
  const moved = () => shape(ids.original)
  const WAYS = [
    ['the script\'s component, the original moved into it', () => `${mine()} c.mainInstance().appendChild(${moved()}); c.remove()`],
    ['the script\'s component, the original two layers down', () => `${mine()} const d = penpot.createBoard(); d.appendChild(${moved()}); c.mainInstance().appendChild(d); c.remove()`],
    ['the script\'s component found again in the library', () => `${mine()} c.mainInstance().appendChild(${moved()}); ${lib}.components.find((x) => x.id === c.id).remove()`],
    ['a component made by api.*', () => `const b = penpot.createBoard(); const r = await api.createComponent({ shapeIds: [b.id] });
      const c = ${lib}.components.find((x) => x.mainInstance().id === b.id); c.mainInstance().appendChild(${moved()}); c.remove()`],
    ['the main of the script\'s component', () => `${mine()} c.mainInstance().appendChild(${moved()}); c.mainInstance().remove()`],
    ['a group of the script', () => `const g = penpot.group([penpot.createRectangle()]); g.appendChild(${moved()}); g.remove()`],
    ['api.deleteShape on the script\'s main', () => `${mine()} c.mainInstance().appendChild(${moved()}); await api.deleteShape({ shapeId: b.id })`],
  ]
  it.each(WAYS)('%s', async (_, code) => {
    const out = await run(code(), 'keep')
    expect(out.refusedDeletions?.length).toBeGreaterThan(0)
    expect(fake.penpot.currentPage.getShapeById(ids.original)).toBeTruthy()
    expect(fake.penpot.library.local.components.length).toBeGreaterThan(0)
  })

  it('the refusal names the original and the tool that asks, with the card for both', async () => {
    const out = await run(`${mine()} c.mainInstance().appendChild(${moved()}); try { c.remove() } catch (e) { return [e.message, b.id] }`)
    const [message, main] = out.result
    expect(message).toContain('holds the original of "Button"')
    expect(message).toContain(`delete-shape itself, not in a script, with shapeId "${main}"`)
  })

  it('the script removes the main of its own component and then the component', async () => {
    const out = await run(`${mine()} c.mainInstance().remove(); c.remove(); return 1`)
    expect(out.error).toBeUndefined()
    expect(out.refusedDeletions).toBeUndefined()
  })

  it('the script\'s component whose main cannot be read stays', async () => {
    const local = fake.penpot.library.local
    const create = local.createComponent.bind(local)
    local.createComponent = (shapes) => {
      const c = create(shapes)
      return Object.defineProperty(c, 'mainInstance', { value: () => { throw new Error('unreadable') } })
    }
    const out = await run(`${mine()} c.remove()`)
    expect(out.refusedDeletions).toMatchObject([{ kind: 'component', name: 'Mine' }])
  })

  const holdsOne = 'is or holds the original of the component "Button"'
  it.each([
    ['detach() on an original', () => `${shape(ids.original)}.detach()`, 'detached'],
    ['flatten of an original', () => `penpot.flatten([${shape(ids.original)}])`, 'flattened'],
    ['flatten of a layer that holds one', () => `penpot.flatten([penpot.createRectangle(), ${shape(ids.holder)}])`, 'flattened'],
    ['api.flattenShapes', () => `await api.flattenShapes({ shapeIds: ['${ids.holder}'] })`, 'flattened'],
  ])('%s is refused before it runs', async (_, code, done) => {
    const out = await run(`try { ${code()} } catch (e) { return e.message }`)
    expect(out.result).toContain(`was not ${done}`)
    expect(out.result).toContain(holdsOne)
    expect(out.refusedDeletions).toEqual([{ kind: 'component', id: expect.any(String), name: 'Button', tool: 'delete-component' }])
    expect(fake.calls.filter((c) => /detach|flatten/.test(c))).toEqual([])
  })

  it('the chat tool flatten-shapes refuses it too, also with approved', async () => {
    const reply = await dispatchClientQuery(T.FLATTEN_SHAPES, { shapeIds: [ids.holder], approved: true })
    expect(reply.success).toBe(false)
    expect(reply.message).toContain(holdsOne)
    expect(fake.penpot.currentPage.getShapeById(ids.original)).toBeTruthy()
  })

  it('ordinary layers, copies and what is inside an original are flattened and detached as before', async () => {
    const out = await run(`const c = ${lib}.components[0].instance(); c.detach();
      penpot.flatten([penpot.createRectangle()]); ${shape(ids.original)}.appendChild(penpot.createRectangle());
      penpot.flatten([${shape(ids.original)}.children[0]]); return 1`)
    expect(out.refusedDeletions).toBeUndefined()
  })
})

// SRS-38 FR-2.2, SRS-10 FR-12.3, SRS-42 FR-1.1: one answer holds all three
describe('a script answer with a refused deletion, a waiting notice and a loose part', () => {
  const send = async (type, payload) => (type === 'SCRIPT_RUN' ? handleScriptRun(payload)
    : { success: true, message: 'ok', payload: { evaluator: 'function', fetchRemoved: true, undoBlock: true, waitForSave: true } })
  const run = (code) => runScript({ code, agentCodeMode: { engine: 'plugin' }, deps: { sendMessageToPlugin: send } })
  const CODE = `const r = penpot.createRectangle(); r.name = "chart"; r.x = 10; r.y = 10; r.resize(8, 8)
    try { penpot.library.local.components[0].remove() } catch {}`

  beforeEach(() => {
    beginTurn({})
    configureScriptRunner({ tools: apiTools(), getPenpot: () => globalThis.penpot })
    const home = fake.penpot.createBoard()
    home.name = 'Home'
    home.resize(390, 844)
  })
  afterEach(() => resetTurnState())

  it.each([
    ['detach()', (id) => `penpot.currentPage.getShapeById('${id.original}').detach()`],
    ['flatten', (id) => `penpot.flatten([penpot.currentPage.getShapeById('${id.original}')])`],
    ['api.flattenShapes', (id) => `await api.flattenShapes({ shapeIds: ['${id.holder}'] })`],
  ])('a refused %s sends the agent to a copy or to the user, not to api.*', async (_, code) => {
    const out = await run(code(ids))
    expect(out.error.hint).toBe('Do not try this another way: work on a copy of the component, or ask the user.')
  })

  it.each([['success', ''], ['failure', '\nthrow new Error("boom")']])('on %s', async (_, end) => {
    noteRollback()
    const out = await run(CODE + end)
    expect(out.success).toBe(!end)
    expect(out.refusedDeletions).toMatchObject([{ kind: 'component', name: 'Button' }])
    expect(out.notice).toMatch(/Penpot undid recent changes/)
    expect(JSON.stringify(out.loose)).toContain('chart')
  })

  it('in a run that Penpot took back: the refusal and the notice, no loose part and no id', async () => {
    noteRollback()
    const create = fake.penpot.createRectangle.bind(fake.penpot)
    let made
    fake.penpot.createRectangle = () => (made = create())
    fake.penpot.waitForSave = () => { made.remove(); return Promise.reject(Object.assign(new Error('refused'), { code: 'rolled-back' })) }
    const out = await run(CODE)
    expect(out.success).toBe(false)
    expect(out.refusedDeletions).toMatchObject([{ kind: 'component', name: 'Button' }])
    expect(out.error.message).toMatch(/Penpot undid recent changes/)
    expect(out.loose).toBeUndefined()
    expect(out.createdShapeIds).toEqual([])
  })
})
