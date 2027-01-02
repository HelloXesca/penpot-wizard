// @vitest-environment node
// SRS-3 FR-5.4 (part 6.31): a run that opens another page never deletes or counts the user's layers.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { z } from 'zod'
import { prepareScript } from '@/codeMode/prepareScript'
import { createFakePenpot10 } from '../../api10/testing/fakePenpot10'
import { componentHandlers } from '../../api10/components'
import { dispatchClientQuery } from '../../dispatch'
import { runGated } from '../../api10/gate'
import { resetTurnState } from '../../api10/turnState'
import { API10_QUERY_TYPES as Q } from '../../api10/queryTypes'
import { createScriptRunner } from '../scriptRunner'
import { configureUndoSession, beginSession, endSession, abandonAll, noteMade } from '../undoSession'
import { beginRun, endRun } from '../../textFit'

let fake
let pageA
let pageC
let combine // the create-variant-set arguments
let user // a layer of the user on page C

const call = (type, payload) => runGated(type, payload, componentHandlers[type].run, componentHandlers[type].gate)

async function component(name) {
  const b = fake.penpot.createBoard()
  b.name = name
  return (await call(Q.CREATE_COMPONENT, { shapeIds: [b.id], name })).payload.componentId
}

const rect = (name) => {
  const r = fake.penpot.createRectangle()
  r.name = name
  return r.id
}

beforeEach(async () => {
  fake = createFakePenpot10()
  globalThis.penpot = fake.penpot
  resetTurnState()
  ;[pageA, pageC] = fake.pages().map((p) => p.id)
  fake.setActivePage(pageC)
  const ids = [await component('B / One'), await component('B / Two')]
  combine = { componentIds: ids, properties: [{ name: 'P', values: { [ids[0]]: '1', [ids[1]]: '2' } }] }
  user = rect('user layer')
  fake.setActivePage(pageA)
})
afterEach(() => {
  abandonAll()
  delete globalThis.penpot
})

const tool = (id, fn) => ({ id, inputSchema: z.object({}).passthrough(), function: fn })
const query = (id, type, createsShapes) => ({ ...tool(id, (a) => dispatchClientQuery(type, a)), createsShapes })
const tools = () => [
  query('create-variant-set', Q.CREATE_VARIANT_SET),
  query('open-page', Q.OPEN_PAGE),
  query('create-page', Q.CREATE_PAGE),
  query('clone-shape', 'CLONE_SHAPE', ['shape']),
  query('import-svg', Q.IMPORT_SVG, ['shape']),
  query('place-component', Q.PLACE_COMPONENT),
  query('create-mask', Q.CREATE_MASK),
  query('flatten-shapes', Q.FLATTEN_SHAPES),
  query('create-component', Q.CREATE_COMPONENT),
  query('convert-to-board', 'CONVERT_SHAPES_TO_BOARD'),
  query('convert-to-component', Q.CREATE_COMPONENT),
  // somebody draws inside this shape while the script runs
  tool('user-draws', async ({ inside }) => {
    const r = fake.penpot.createRectangle()
    fake.penpot.currentPage.getShapeById(inside).appendChild(r)
    return { success: true, payload: { drawn: r.id } }
  }),
  // the user opens another page by hand
  tool('user-switches', async ({ pageId }) => (fake.setActivePage(pageId), { success: true, payload: {} })),
]

async function run(code, onError = 'rollback') {
  const prepared = prepareScript(code)
  const res = await createScriptRunner({ tools: tools() }).handleScriptRun({
    runId: 'r', source: prepared.source, prefixLines: prepared.prefixLines, surface: 'both', onError,
  })
  return res.payload
}

const alive = (id) => { try { return !!fake.record(id) } catch { return false } }
const names = (pageId) => {
  const open = fake.activePageId()
  fake.setActivePage(pageId)
  const out = fake.penpot.currentPage.findShapes().map((s) => s.name)
  fake.setActivePage(open)
  return out
}

const combineCode = () => `await api.createVariantSet(${JSON.stringify(combine)});`
const take = (id) => `const b = penpot.createBoard(); b.name = 'made'; b.appendChild(penpot.currentPage.getShapeById('${id}'));`

describe('a script that opens another page', () => {
  it('keeps the user layer it moved into its board, and says so', async () => {
    const r = await run(`${combineCode()} penpot.createEllipse(); ${take(user)} throw new Error('boom');`)
    expect(r.ok).toBe(false)
    expect(alive(user)).toBe(true)
    // the board, and the variant container the api call made
    expect(r.undo.rollbackFailures).toHaveLength(2)
    expect(r.logs.join('\n')).toContain('it contains ' + user)
    expect(names(pageC)).not.toContain('ellipse 1')
  })

  it('counts only what it made', async () => {
    const r = await run(`${combineCode()} penpot.createRectangle(); penpot.createBoard();`)
    expect(r.ok, r.error?.message).toBe(true)
    expect(r.createdShapeIds).not.toContain(user)
    // the two shapes, and the variant container the api call made
    expect(r.createdShapeIds.length).toBeLessThanOrEqual(3)
  })

  it('two page changes: the user layers of the third page are theirs too', async () => {
    const d = fake.penpot.createPage().id
    fake.setActivePage(d)
    const other = rect('user layer on d')
    fake.setActivePage(pageA)
    const r = await run(`${combineCode()} await api.openPage({ pageId: '${d}' }); ${take(other)} throw new Error('boom');`)
    expect(r.error.message).toContain('boom')
    expect(alive(other)).toBe(true)
    expect(alive(user)).toBe(true)
    expect(r.createdShapeIds).not.toContain(other)
    expect(r.createdShapeIds).not.toContain(user)
  })

  it('back on the first page: keeps what it took there; a shape on a page that is not open is named', async () => {
    const mine = rect('user layer on a')
    const r = await run(`${combineCode()} const c = penpot.createRectangle(); await api.openPage({ pageId: '${pageA}' }); ${take(mine)} throw new Error('boom');`)
    expect(alive(mine)).toBe(true)
    expect(alive(user)).toBe(true)
    expect(r.createdShapeIds).not.toContain(user)
    // Penpot ignores a removal on a page that is not open (SRS-10 S-2): both are reported,
    // and the variant container the api call made
    expect(r.undo.rollbackFailures).toHaveLength(3)
    expect(r.logs.join('\n')).toMatch(/which is not open/)
  })

  it('a page that did not exist before: everything made there goes', async () => {
    const r = await run(`const p = await api.createPage({ name: 'New' }); await api.openPage({ pageId: p.pageId }); const b = penpot.createBoard(); b.appendChild(penpot.createRectangle()); throw new Error('boom');`)
    expect(r.error.message).toContain('boom')
    expect(r.undo.rollbackFailures).toEqual([])
    const added = fake.pages().find((p) => p.name === 'New')
    expect(names(added.id)).toEqual([])
    expect(r.createdShapeIds).toHaveLength(2)
  })

  it('a page the user opened by hand: nothing there counts as made', async () => {
    const r = await run(`await api.userSwitches({ pageId: '${pageC}' }); ${take(user)} throw new Error('boom');`)
    expect(alive(user)).toBe(true)
    expect(r.createdShapeIds).toHaveLength(1)
    expect(r.undo.rollbackFailures).toHaveLength(1)
  })
})

describe('a layer somebody else draws during the run', () => {
  it('stays, is named and is not listed as created', async () => {
    const r = await run(`const b = penpot.createBoard(); const u = await api.userDraws({ inside: b.id }); console.log('drawn', u.drawn); throw new Error('boom');`)
    const drawn = r.logs.join(' ').match(/drawn (\S+)/)[1]
    expect(alive(drawn)).toBe(true)
    expect(r.createdShapeIds).toHaveLength(1)
    expect(r.undo.rollbackFailures).toHaveLength(1)
    expect(r.logs.join(' ')).toContain('it contains ' + drawn)
  })
})

describe('penpot.flatten', () => {
  const fail = async (code) => {
    const r = await run(`${code} throw new Error('boom');`)
    expect(r.error.message).toContain('boom')
    return r
  }

  it('keeps what it made out of a layer of the user, also inside a board of the script', async () => {
    const mine = rect('user layer on a')
    const r = await fail(`const b = penpot.createBoard(); const [p] = penpot.flatten([penpot.currentPage.getShapeById('${mine}')]); b.appendChild(p);`)
    expect(names(pageA)).toContain('user layer on a')
    expect(r.undo.rollbackFailures).toHaveLength(2)
    expect(r.logs.join(' ')).toContain('made from layers the script did not create')
  })

  it('also when the user layer is inside a group of the script', async () => {
    const mine = rect('user layer on a')
    await fail(`const g = penpot.group([penpot.currentPage.getShapeById('${mine}')]); penpot.flatten([g]);`)
    expect(fake.penpot.currentPage.findShapes().filter((s) => s.type === 'path')).toHaveLength(1)
  })

  it('deletes what it made out of the script\'s own', async () => {
    const r = await fail(`penpot.flatten([penpot.createRectangle(), penpot.createEllipse()]);`)
    expect(r.undo.rollbackFailures).toEqual([])
    expect(names(pageA)).toEqual([])
  })
})

describe('the ordinary path leaves nothing', () => {
  const clean = async (code) => {
    const before = names(pageC).length
    fake.setActivePage(pageC)
    const r = await run(`${code} throw new Error('boom');`)
    expect(r.error.message).toContain('boom')
    expect(r.undo.rollbackFailures).toEqual([])
    expect(names(pageC)).toHaveLength(before)
  }
  const own = `const s = penpot.createBoard(); s.appendChild(penpot.createRectangle()); s.appendChild(penpot.createText('hi'));`

  it('a clone with children, by the raw call and by the api', async () => {
    await clean(`${own} const a = penpot.createBoard(); a.appendChild(s.clone()); await api.cloneShape({ shapeId: s.id });`)
  })
  it('an SVG, by both', async () => {
    await clean(`const b = penpot.createBoard(); b.appendChild(penpot.createShapeFromSvg('<svg/>')); await api.importSvg({ name: 'i', svg: '<svg><rect width="1" height="1"/></svg>' });`)
  })
  it('a component copy, by the raw call and by the api, and a group', async () => {
    await clean(`const b = penpot.createBoard(); const c = penpot.library.local.components[0]; b.appendChild(c.instance()); await api.placeComponent({ componentId: '${combine.componentIds[0]}', parentId: b.id }); b.appendChild(penpot.group([penpot.createEllipse()]));`)
  })
})

describe('the QuickJS engine path (SCRIPT_BEGIN / SCRIPT_END)', () => {
  const session = async (steps) => {
    configureUndoSession({ getPenpot: () => fake.penpot })
    beginSession({ runId: 'q' })
    const ids = await steps()
    return endSession({ runId: 'q', deleteShapeIds: ids })
  }
  const boardWith = (id) => {
    const b = fake.penpot.createBoard()
    b.appendChild(fake.penpot.currentPage.getShapeById(id))
    return b.id
  }

  it('keeps the user layer on the same page', async () => {
    const mine = rect('user layer on a')
    let made
    const out = await session(async () => [(made = boardWith(mine))])
    expect(alive(mine)).toBe(true)
    expect(out.deleteFailures).toEqual([{ id: made, error: expect.stringContaining('it contains ' + mine) }])
  })

  it('a copy with children goes; a layer drawn in it meanwhile stays', async () => {
    const source = fake.penpot.createBoard()
    source.appendChild(fake.penpot.createRectangle())
    const copy = async () => {
      const res = await dispatchClientQuery('CLONE_SHAPE', { shapeId: source.id })
      noteMade({ runId: 'q', type: 'CLONE_SHAPE', input: { shapeId: source.id }, payload: res.payload })
      return res.payload.shape.id
    }
    const clean = await session(async () => [await copy()])
    expect(clean.deleteFailures).toEqual([])
    let drawn
    const kept = await session(async () => {
      const id = await copy()
      drawn = fake.penpot.createRectangle().id
      fake.penpot.currentPage.getShapeById(id).appendChild(fake.penpot.currentPage.getShapeById(drawn))
      return [id]
    })
    expect(alive(drawn)).toBe(true)
    expect(kept.deleteFailures).toHaveLength(1)
  })

  it('names a group it ungroups', async () => {
    const mine = rect('user layer on a')
    let g
    const out = await session(async () => [(g = fake.penpot.group([fake.penpot.currentPage.getShapeById(mine)]).id)])
    expect(alive(mine)).toBe(true)
    expect(out.ungrouped).toEqual([g])
  })

  it('keeps it on a page the run opened, and deletes the rest there', async () => {
    let made
    const out = await session(async () => {
      await dispatchClientQuery(Q.OPEN_PAGE, { pageId: pageC })
      const plain = fake.penpot.createRectangle().id
      return [plain, (made = boardWith(user))]
    })
    expect(alive(user)).toBe(true)
    expect(out.deleted).toHaveLength(1)
    expect(out.deleteFailures.map((f) => f.id)).toEqual([made])
  })

  it('does not report a shape on a page that is not open as deleted', async () => {
    let plain
    const out = await session(async () => {
      plain = fake.penpot.createRectangle().id
      await dispatchClientQuery(Q.OPEN_PAGE, { pageId: pageC })
      return [plain]
    })
    expect(alive(plain)).toBe(true)
    expect(out.deleted).toEqual([])
    expect(out.deleteFailures[0].error).toMatch(/which is not open/)
  })
})

// the wrappers a script makes around its own layers (second review of 6.31)
const WRAPPERS = [
  ['create-mask', 'createMask', (ids) => ({ shapeIds: ids })],
  ['create-component', 'createComponent', (ids) => ({ shapeIds: ids, name: 'C' })],
  ['convert-to-component', 'convertToComponent', (ids) => ({ shapeIds: ids, name: 'C' })],
  ['convert-to-board', 'convertToBoard', (ids) => ({ shapeIds: ids, name: 'W' })],
]
const typeOf = { 'create-mask': 'CREATE_MASK', 'create-component': 'CREATE_COMPONENT', 'convert-to-component': 'CREATE_COMPONENT', 'convert-to-board': 'CONVERT_SHAPES_TO_BOARD' }

describe.each(WRAPPERS)('an ordinary failed script that used %s on its own layers', (id, fn, args) => {
  const count = () => names(pageA).length

  it('leaves nothing (plugin engine)', async () => {
    const r = await run(`const b = penpot.createBoard(); const x = penpot.createRectangle(); const y = penpot.createEllipse(); b.appendChild(x); b.appendChild(y); await api.${fn}(${JSON.stringify(args(['X', 'Y'])).replace('"X"', 'x.id').replace('"Y"', 'y.id')}); throw new Error('boom');`)
    expect(r.error.message).toContain('boom')
    expect(r.undo.rollbackFailures).toEqual([])
    expect(count()).toBe(0)
  })

  it('leaves nothing (QuickJS path)', async () => {
    configureUndoSession({ getPenpot: () => fake.penpot })
    beginRun() // as SCRIPT_BEGIN in plugin.js
    beginSession({ runId: 'q' })
    const b = fake.penpot.createBoard()
    const ids = [rect('x'), rect('y')]
    ids.forEach((i) => b.appendChild(fake.penpot.currentPage.getShapeById(i)))
    const input = args(ids)
    const res = await dispatchClientQuery(typeOf[id], input)
    expect(res.success, res.message).toBe(true)
    noteMade({ runId: 'q', type: typeOf[id], input, payload: res.payload })
    const out = endSession({ runId: 'q', deleteShapeIds: [b.id, ...ids] })
    endRun()
    expect(out.deleteFailures).toEqual([])
    expect(count()).toBe(0)
  })
})

describe('a layer that a wrapper tool only answers with is not the script\'s', () => {
  it.each([['convert-to-board', 'convertToBoard'], ['create-component', 'createComponent']])('%s of one user board, moved into a script board', async (id, fn) => {
    const mine = fake.penpot.createBoard().id
    const r = await run(`const b = penpot.createBoard(); b.appendChild(penpot.currentPage.getShapeById('${mine}')); await api.${fn}({ shapeIds: ['${mine}'], name: 'N' }); await api.${fn}({ shapeIds: ['${mine}'], name: 'N' }); throw new Error('boom');`)
    expect(r.error.message).toContain('boom')
    expect(alive(mine)).toBe(true)
  })
})

describe('what a rollback leaves in place is named', () => {
  it('a mask at the top level, and a flattened path', async () => {
    const r = await run(`const x = penpot.createRectangle(); const y = penpot.createEllipse(); const z = penpot.createRectangle(); await api.createMask({ shapeIds: [x.id, y.id] }); const f = await api.flattenShapes({ shapeIds: [z.id] }); console.log('path', f.pathIds[0]); throw new Error('boom');`)
    expect(r.error.message).toContain('boom')
    const path = r.logs.join(' ').match(/path (\S+)/)[1]
    expect(r.undo.rollbackFailures).toContain(path)
    expect(r.undo.rollbackFailures).toHaveLength(names(pageA).length)
    expect(r.logs.join(' ')).toContain('a tool made it')
  })

  it('the same through the QuickJS path, with nothing else to delete', async () => {
    const z = rect('z')
    configureUndoSession({ getPenpot: () => fake.penpot })
    beginSession({ runId: 'q' })
    const res = await dispatchClientQuery(Q.FLATTEN_SHAPES, { shapeIds: [z] })
    noteMade({ runId: 'q', type: Q.FLATTEN_SHAPES, input: { shapeIds: [z] }, payload: res.payload })
    const out = endSession({ runId: 'q', deleteShapeIds: [] })
    expect(out.deleteFailures.map((f) => f.id)).toEqual(res.payload.pathIds)
  })

  it('a component wrapper that stays (plugin engine)', async () => {
    const r = await run(`const x = penpot.createRectangle(); const y = penpot.createEllipse(); const c = await api.createComponent({ shapeIds: [x.id, y.id], name: 'C' }); console.log('main', c.mainInstanceId); throw new Error('boom');`)
    expect(r.error.message).toContain('boom')
    const main = r.logs.join(' ').match(/main (\S+)/)[1]
    expect(r.undo.rollbackFailures).toEqual([main])
  })

  it('a board wrapper that stays (QuickJS path)', async () => {
    const ids = [rect('x'), rect('y')]
    const input = { shapeIds: ids, name: 'W' }
    configureUndoSession({ getPenpot: () => fake.penpot })
    beginSession({ runId: 'q' })
    const res = await dispatchClientQuery('CONVERT_SHAPES_TO_BOARD', input)
    noteMade({ runId: 'q', type: 'CONVERT_SHAPES_TO_BOARD', input, payload: res.payload })
    const out = endSession({ runId: 'q', deleteShapeIds: ids })
    expect(out.deleteFailures.map((f) => f.id)).toEqual([res.payload.board.id])
  })
})
