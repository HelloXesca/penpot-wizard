// SRS-15 AC-24 (FR-21.2, S-7): the plugin records the shapes the agent created or changed in
// this turn, from every write path, and nothing the user does by hand.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createFakePenpot10 } from '../testing/fakePenpot10'
import { runGated } from '../gate'
import { beginTurn, endTurn, resetTurnState } from '../turnState'
import { handleTurnChanges, kindOf, collectIds, beforeRequest, afterRequest, noteScriptWrite, noteScriptCreated } from '../touched'
import { API10_HANDLERS } from '../index'
import { LEGACY_GATE } from '../legacyGate'
import { dispatchClientQuery } from '../../dispatch'
import { ClientQueryType as T } from '@/types/types'

let fake
beforeEach(() => {
  fake = createFakePenpot10()
  globalThis.penpot = fake.penpot
  resetTurnState()
})
afterEach(() => {
  delete globalThis.penpot
  resetTurnState()
})

const page = () => fake.penpot.currentPage
const rootId = () => page().root.id
const mk = (type = 'rect', parentId = rootId()) => {
  const shape = fake.penpot.createRectangle()
  if (type !== 'rect') throw new Error('only rect')
  const parent = page().getShapeById(parentId)
  if (parent && parent.id !== shape.parent?.id) parent.appendChild(shape)
  return shape
}
const changes = () => handleTurnChanges().payload
const begin = (turnId = 1, rootTurnId) => beginTurn({ label: 'x', turnId, rootTurnId, review: rootTurnId != null })

describe('SRS-15 AC-24 the classification table is complete', () => {
  it('every gated write type has a kind, and the gate meta of no other type says "write"', () => {
    const gated = new Map()
    for (const [type, e] of Object.entries(API10_HANDLERS)) gated.set(type, e.gate ?? {})
    for (const [type, meta] of Object.entries(LEGACY_GATE)) gated.set(type, meta)
    const missing = []
    for (const [type, meta] of gated) {
      const writes = meta.pageWrite || meta.undo || meta.destructive
      if (writes && !kindOf(type)) missing.push(type)
    }
    // ADD_IMAGE has no gate meta of its own (it is a write all the same)
    expect(kindOf(T.ADD_IMAGE)).toBe('c')
    expect(kindOf(T.RESTORE_VERSION)).toContain('g')
    expect(missing).toEqual([])
  })

  it('read requests have no kind', () => {
    for (const ty of [T.GET_SHAPE, T.LINT_DESIGN, T.LOOK_AT, T.CHECK_LAYOUT, T.GET_CURRENT_PAGE]) expect(kindOf(ty)).toBeUndefined()
  })
})

describe('SRS-15 AC-24 requests through the gate', () => {
  it('DRAW_SHAPE: the new shape is created and its parent is recorded', async () => {
    begin()
    const r = await dispatchClientQuery(T.DRAW_SHAPE, { shapeType: 'rectangle', params: { name: 'a' } })
    expect(r.success).toBe(true)
    const id = r.payload.shape.id
    expect(changes().createdIds).toContain(id)
    expect(changes().parentIds).toContain(rootId())
    expect(changes().changedIds).not.toContain(id)
  })

  it('MODIFY_SHAPE: the shape is changed (not created) and its parent is recorded', async () => {
    const s = mk()
    begin()
    const r = await dispatchClientQuery(T.MODIFY_SHAPE, { shapeId: s.id, propertiesToModify: { name: 'b' } })
    expect(r.success).toBe(true)
    expect(changes().changedIds).toEqual([s.id])
    expect(changes().createdIds).toEqual([])
    expect(changes().parentIds).toEqual([rootId()])
  })

  it('CLONE_SHAPE: the copy is created, the source is not changed', async () => {
    const s = mk()
    begin()
    const r = await dispatchClientQuery(T.CLONE_SHAPE, { shapeId: s.id })
    expect(r.success).toBe(true)
    expect(changes().createdIds).toContain(r.payload.shape.id)
    expect(changes().createdIds).not.toContain(s.id)
  })

  it('CREATE_GROUP: the group is created and the children are changed', async () => {
    const a = mk()
    const b = mk()
    begin()
    const r = await dispatchClientQuery(T.CREATE_GROUP, { shapeIds: [a.id, b.id] })
    expect(r.success).toBe(true)
    expect(changes().createdIds).toContain(r.payload.group.id)
    expect(changes().changedIds).toEqual(expect.arrayContaining([a.id, b.id]))
  })

  it('DELETE_SHAPE: the parent is read before the delete', async () => {
    const s = mk()
    begin()
    await dispatchClientQuery(T.DELETE_SHAPE, { shapeId: s.id })
    expect(page().getShapeById(s.id)).toBeFalsy()
    expect(changes().parentIds).toContain(rootId())
    expect(changes().changedIds).toContain(s.id)
  })

  it('UNGROUP_SHAPE: the children and the parent change', async () => {
    const a = mk()
    const b = mk()
    const g = fake.penpot.group([a, b])
    begin()
    const r = await dispatchClientQuery(T.UNGROUP_SHAPE, { groupId: g.id })
    expect(r.success).toBe(true)
    expect(changes().changedIds).toEqual(expect.arrayContaining([g.id, a.id, b.id]))
    expect(changes().parentIds).toContain(rootId())
  })

  it('a failed handler records its targets and no created ids', async () => {
    const s = mk()
    begin()
    const r = await runGated('X', { shapeId: s.id }, async () => ({ success: false, message: 'no', payload: { id: 'zzz', shapeId: s.id } }), { pageWrite: true, undo: true })
    expect(r.success).toBe(false)
    expect(changes().changedIds).toEqual([s.id])
    expect(changes().createdIds).toEqual([])
  })
})

describe('SRS-15 AC-24 every write path, with a stub handler', () => {
  const run = (type, payload, result) =>
    runGated(type, payload, async () => ({ success: true, message: 'ok', payload: result }), { pageWrite: true, undo: true })

  it.each([
    ['CREATE_BOOLEAN', 'cx'], ['FLATTEN_SHAPES', 'cx'], ['ALIGN_SHAPES', 'm'], ['APPLY_TOKENS', 'm'], ['REPLACE_COLOR', 'm'],
    ['PLACE_COMPONENT', 'c'], ['CREATE_COMPONENT', 'c'], ['REMOVE_MASK', 'x'],
  ])('%s is kind %s', (type, kind) => {
    expect(kindOf(type)).toBe(kind)
  })

  it('REPLACE_COLOR: the ids in changedShapeIds are changed', async () => {
    const a = mk()
    const b = mk()
    begin()
    await run('REPLACE_COLOR', {}, { changedShapeIds: [a.id, b.id] })
    expect(changes().changedIds).toEqual(expect.arrayContaining([a.id, b.id]))
  })

  it('ALIGN_SHAPES and APPLY_TOKENS record their shapeIds', async () => {
    const a = mk()
    const b = mk()
    begin()
    await run('ALIGN_SHAPES', { shapeIds: [a.id, b.id] }, {})
    await run('APPLY_TOKENS', { shapeId: a.id }, {})
    expect(changes().changedIds).toEqual(expect.arrayContaining([a.id, b.id]))
  })

  it('PLACE_COMPONENT: the new instance is created', async () => {
    const a = mk()
    begin()
    await run('PLACE_COMPONENT', {}, { instance: { id: a.id } })
    expect(changes().createdIds).toEqual([a.id])
  })

  it('CREATE_BOOLEAN: the result is created, the operands change and their parents are noted', async () => {
    const a = mk()
    const b = mk()
    const bool = mk()
    begin()
    await run('CREATE_BOOLEAN', { shapeIds: [a.id, b.id] }, { shape: { id: bool.id } })
    expect(changes().createdIds).toContain(bool.id)
    expect(changes().changedIds).toEqual(expect.arrayContaining([a.id, b.id]))
    expect(changes().parentIds).toContain(rootId())
  })

  it.each(['MODIFY_COMPONENT', 'RESTORE_VERSION', 'MODIFY_TOKENS_SET', 'MODIFY_LIBRARY_COLOR', 'MODIFY_PAGE'])('%s sets the global flag with its name as reason', async (type) => {
    begin()
    await run(type, {}, {})
    expect(changes().global).toBe(true)
    expect(changes().reasons).toEqual([type])
  })

  it('a type nobody classified is tracked as a modification when the gate says it writes', async () => {
    const a = mk()
    begin()
    await run('NEW_WRITE_TYPE', { shapeId: a.id }, {})
    expect(changes().changedIds).toEqual([a.id])
  })

  it('a type nobody classified and without write meta is not tracked', async () => {
    const a = mk()
    begin()
    await runGated('NEW_READ_TYPE', { shapeId: a.id }, async () => ({ success: true, payload: {} }), {})
    expect(changes().changedIds).toEqual([])
  })

  it('no-shape-change types record nothing', async () => {
    begin()
    await run('CREATE_PAGE', {}, { id: rootId() })
    expect(changes()).toMatchObject({ changedIds: [], createdIds: [], global: false })
  })
})

describe('SRS-15 AC-24 what is not recorded', () => {
  it('nothing outside a turn', async () => {
    const s = mk()
    await dispatchClientQuery(T.MODIFY_SHAPE, { shapeId: s.id, propertiesToModify: { name: 'b' } })
    expect(changes().changedIds).toEqual([])
  })

  it('nothing for a request from the panel', async () => {
    const s = mk()
    begin()
    await dispatchClientQuery(T.MODIFY_SHAPE, { shapeId: s.id, propertiesToModify: { name: 'b' }, fromPanel: true })
    expect(changes().changedIds).toEqual([])
  })

  it('nothing for read requests', async () => {
    const s = mk()
    begin()
    await dispatchClientQuery(T.GET_SHAPE, { shapeId: s.id })
    await dispatchClientQuery(T.GET_TURN_CHANGES, {})
    expect(changes()).toMatchObject({ changedIds: [], createdIds: [], parentIds: [] })
  })

  it('nothing for a request the page guard refuses', async () => {
    const s = mk()
    begin()
    const other = fake.pages()[1].id
    fake.setActivePage(other)
    const r = await dispatchClientQuery(T.MODIFY_SHAPE, { shapeId: s.id, propertiesToModify: { name: 'b' } })
    expect(r.success).toBe(false)
    expect(changes().changedIds).toEqual([])
  })

  it('a change the user makes by hand during the turn is not recorded', async () => {
    const s = mk()
    begin()
    s.x = 500 // the user drags a shape
    mk() // the user adds a shape
    expect(changes()).toMatchObject({ changedIds: [], createdIds: [], parentIds: [] })
  })
})

describe('SRS-15 AC-24 turn life cycle', () => {
  it('a new turn resets, the same rootTurnId keeps (review turn), TURN_END keeps the sets readable', async () => {
    const s = mk()
    begin(1)
    await dispatchClientQuery(T.MODIFY_SHAPE, { shapeId: s.id, propertiesToModify: { name: 'b' } })
    expect(changes()).toMatchObject({ rootTurnId: 1, active: true })
    endTurn({ turnId: 1 })
    expect(changes()).toMatchObject({ active: false, changedIds: [s.id] })
    begin(2, 1) // the review turn
    expect(changes()).toMatchObject({ rootTurnId: 1, active: true, changedIds: [s.id] })
    endTurn({ turnId: 2 })
    begin(3) // the next user message
    expect(changes()).toMatchObject({ rootTurnId: 3, changedIds: [] })
  })

  it('SRS-15 AC-24: a user turn with a rootTurnId that is already known (a reloaded panel) does not inherit the old ids', () => {
    beginTurn({ label: 'x', turnId: 1, rootTurnId: 'a:1' })
    noteScriptCreated(['old'])
    beginTurn({ label: 'x', turnId: 1, rootTurnId: 'a:1' }) // no review flag
    expect(changes().createdIds).toEqual([])
    noteScriptCreated(['mine'])
    beginTurn({ label: 'x', turnId: 2, rootTurnId: 'a:1', review: true })
    expect(changes().createdIds).toEqual(['mine'])
  })

  it('SRS-15 AC-24: a parentId of a create request is not a changed shape; only the new shape and its direct parent count', async () => {
    const board = mk()
    begin()
    const r = await dispatchClientQuery(T.DRAW_SHAPE, { shapeType: 'rectangle', params: { parentId: board.id } })
    expect(r.success).toBe(true)
    expect(changes().changedIds).not.toContain(board.id)
    expect(changes().createdIds).toContain(r.payload.shape.id)
    expect(changes().parentIds).toContain(board.id)
  })

  it('a different rootTurnId resets', () => {
    begin(1)
    noteScriptCreated(['a'])
    begin(2, 7)
    expect(changes()).toMatchObject({ rootTurnId: 7, createdIds: [] })
  })

  it('a late TURN_END of an older turn changes nothing', () => {
    begin(1)
    begin(2)
    endTurn({ turnId: 1 })
    expect(changes().active).toBe(true)
  })
})

describe('SRS-15 AC-24 caps', () => {
  it('more than 3000 ids set overflow and keep 3000', () => {
    begin()
    const ids = Array.from({ length: 3100 }, (_, i) => `i${i}`)
    noteScriptCreated(ids)
    expect(changes().createdIds).toHaveLength(3000)
    expect(changes().overflow).toBe(true)
  })

  it('collectIds takes the known keys, never parentId, and stops at depth 4 and 500 nodes', () => {
    expect(collectIds({ id: 'a', parentId: 'p', shape: { id: 'b' }, shapeIds: ['c'], changedShapeIds: ['d'] }).sort()).toEqual(['a', 'b', 'c', 'd'])
    expect(collectIds({ a: { b: { c: { d: { e: { id: 'deep' } } } } } })).toEqual([])
    const wide = { list: Array.from({ length: 800 }, (_, i) => ({ id: `w${i}` })) }
    expect(collectIds(wide).length).toBeLessThanOrEqual(500)
  })

  it('beforeRequest and afterRequest never throw on garbage', () => {
    begin()
    expect(() => afterRequest('DRAW_SHAPE', null, { success: true, payload: { id: 5 } }, { kind: 'c', parents: [null], children: [] })).not.toThrow()
    expect(() => beforeRequest('MODIFY_SHAPE', { shapeId: 'nope' }, {})).not.toThrow()
  })
})

describe('SRS-15 AC-24 raw script writes (noteScriptWrite)', () => {
  it('an owner shape is changed once with its parent; a main instance sets global', () => {
    const s = mk()
    begin()
    noteScriptWrite({ owner: s, key: 'name', args: null, path: 'penpot.currentPage.x' })
    expect(changes()).toMatchObject({ changedIds: [s.id], parentIds: [rootId()], global: false })
    const main = { id: 'm1', type: 'board', parent: { id: 'pp' }, isComponentMainInstance: () => true }
    noteScriptWrite({ owner: main, key: 'x', args: null, path: 'p' })
    expect(changes()).toMatchObject({ global: true, reasons: ['script:main'] })
  })

  it('shape arguments are changed; ungroup also marks the children', () => {
    const a = mk()
    const b = mk()
    const g = fake.penpot.group([a, b])
    begin()
    noteScriptWrite({ owner: null, key: 'ungroup', args: [g], path: 'penpot' })
    expect(changes().changedIds).toEqual(expect.arrayContaining([g.id, a.id, b.id]))
    expect(changes().global).toBe(false) // a write on the root is not a global one
  })

  it('a write that belongs to no shape (library, tokens) sets global; selection does not', () => {
    begin()
    noteScriptWrite({ owner: null, key: 'createColor', args: [], path: 'penpot.library.local' })
    expect(changes()).toMatchObject({ global: true, reasons: ['script:library'] })
    resetTurnState()
    begin(2)
    noteScriptWrite({ owner: null, key: 'x', args: null, path: 'penpot.selection' })
    expect(changes().global).toBe(false)
  })

  it('does nothing outside a turn and never throws', () => {
    noteScriptWrite({ owner: { id: 'a', type: 'rect' }, key: 'x', args: null, path: 'p' })
    expect(changes().changedIds).toEqual([])
    begin()
    expect(() => noteScriptWrite(null)).not.toThrow()
    expect(() => noteScriptWrite({ owner: { get id() { throw new Error('x') } }, key: 'a', args: [1], path: 3 })).not.toThrow()
  })
})

describe('SRS-25 FR-6.7 the baseline before the first asset write', () => {
  const start = (turnId = 1, extra = {}) => beginTurn({ label: 'x', turnId, rootTurnId: turnId, health: true, ...extra })
  const baseline = async () => (await dispatchClientQuery(T.READ_DS, { fromPanel: true, part: 'baseline' })).payload
  const createColor = () => dispatchClientQuery(T.CREATE_LIBRARY_COLORS, { colors: [{ name: 'Brand / Red', color: '#ff0000' }] })
  const names = (b) => b.names.parts.components.items.map((c) => c.name)

  it('AC-15 (FR-6.7): the first asset write of a turn takes the baseline, before the handler runs', async () => {
    const board = fake.penpot.createBoard()
    start()
    expect(await baseline()).toEqual({ taken: false })
    const r = await dispatchClientQuery(T.CREATE_COMPONENT, { shapeIds: [board.id], name: 'Card' })
    expect(r.success).toBe(true)
    expect(fake.penpot.library.local.components).toHaveLength(1)
    const b = await baseline()
    expect(b.taken).toBe(true)
    expect(names(b)).toEqual([])
  })

  it('AC-15: a second write takes none', async () => {
    start()
    expect((await createColor()).success).toBe(true)
    await createColor()
    expect((await baseline()).names.parts.colors.items).toEqual([])
  })

  it('AC-15: a turn without an asset write reads nothing', async () => {
    const validate = vi.spyOn(fake.penpot.currentFile, 'validate')
    start()
    await dispatchClientQuery(T.DRAW_SHAPE, { shapeType: 'rectangle', params: { name: 'a' } })
    expect(validate).not.toHaveBeenCalled()
    expect(await baseline()).toEqual({ taken: false })
  })

  it('AC-15: every registered query type is an asset write or is not, as this table says', async () => {
    const writes = [
      'CREATE_COMPONENT', 'MODIFY_COMPONENT', 'DUPLICATE_COMPONENT', 'DELETE_COMPONENT', 'RESTORE_COMPONENT',
      'CREATE_VARIANT_SET', 'MODIFY_VARIANT_SET', 'CONVERT_SHAPES_TO_COMPONENT', 'CREATE_LIBRARY_COLORS',
      'MODIFY_LIBRARY_COLOR', 'CREATE_LIBRARY_TYPOGRAPHIES', 'MODIFY_LIBRARY_TYPOGRAPHY', 'CREATE_DESIGN_SYSTEM',
      'PROMOTE_TO_LIBRARY', 'CREATE_TOKENS_SET', 'MODIFY_TOKENS_SET', 'ACTIVATE_TOKENS_SET', 'REMOVE_TOKENS_SET',
      'DUPLICATE_TOKENS_SET', 'SET_TOKENS_SOURCE', 'CREATE_TOKEN_THEME', 'MODIFY_TOKEN_THEME', 'ACTIVATE_TOKEN_THEME',
      'DELETE_TOKEN_THEME',
    ]
    const taken = []
    let turn = 0
    for (const type of Object.values(T)) {
      start((turn += 1))
      beforeRequest(type, {})
      if ((await baseline()).taken) taken.push(type)
    }
    expect(taken.sort()).toEqual([...writes].sort())
  })

  it('AC-15: a raw script write to the library takes it too', async () => {
    const takenBy = async (info) => {
      start(Math.floor(Math.random() * 1e9))
      noteScriptWrite(info)
      return (await baseline()).taken
    }
    expect(await takenBy({ owner: null, key: 'createColor', args: [], path: 'penpot.library.local' })).toBe(true)
    expect(await takenBy({ owner: null, key: 'name', args: null, path: 'penpot.library.local.colors[0]' })).toBe(true)
    expect(await takenBy({ owner: null, key: 'createVariantFromComponents', args: [[]], path: 'penpot' })).toBe(true)
    expect(await takenBy({ owner: null, key: 'asFill', args: [], path: 'penpot.library.local.colors[0]' })).toBe(false)
    expect(await takenBy({ owner: null, key: 'name', args: null, path: 'penpot.library.connected[0].colors[0]' })).toBe(false)
    expect(await takenBy({ owner: { id: 's1' }, key: 'fills', args: null, path: 'penpot.currentPage.root' })).toBe(false)
  })

  it('AC-15: the review turn keeps the baseline of its turn', async () => {
    start(1)
    await createColor()
    beginTurn({ label: 'x', turnId: 2, rootTurnId: 1, review: true, health: true })
    await createColor()
    expect((await baseline()).names.parts.colors.items).toEqual([])
    start(3)
    expect(await baseline()).toEqual({ taken: false })
  })

  it('AC-15: without health in TURN_BEGIN nothing is read', async () => {
    const validate = vi.spyOn(fake.penpot.currentFile, 'validate')
    beginTurn({ label: 'x', turnId: 1 })
    expect((await createColor()).success).toBe(true)
    expect(validate).not.toHaveBeenCalled()
    expect(await baseline()).toEqual({ taken: false })
  })
})
