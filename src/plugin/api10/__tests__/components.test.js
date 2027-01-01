import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createFakePenpot10 } from '../testing/fakePenpot10'
import { runGated } from '../gate'
import { resetTurnState, beginTurn } from '../turnState'
import { componentHandlers } from '../components'
import { API10_QUERY_TYPES as Q } from '../queryTypes'
import { handleGetShape } from '../../mainHandlers'
import { toolsComponents } from '@/assets/tools/toolsComponents'
import { createApiFacade } from '../../script/apiFacade'

let fake
const call = (type, payload) => runGated(type, payload, componentHandlers[type].run, componentHandlers[type].gate)

beforeEach(() => {
  fake = createFakePenpot10()
  globalThis.penpot = fake.penpot
  resetTurnState()
})
afterEach(() => {
  delete globalThis.penpot
})

const board = (name) => {
  const b = fake.penpot.createBoard()
  b.name = name
  return b
}
const textIn = (parent, name, chars = 'x') => {
  const t = fake.penpot.createText(chars)
  t.name = name
  parent.appendChild(t)
  return t
}
async function component(name) {
  const b = board(name)
  textIn(b, 'Label', 'Click')
  const r = await call(Q.CREATE_COMPONENT, { shapeIds: [b.id], name })
  expect(r.success).toBe(true)
  return r.payload
}
async function buttonSet() {
  const a = await component('Button / Default')
  const b = await component('Button / Hover')
  const r = await call(Q.CREATE_VARIANT_SET, {
    componentIds: [a.componentId, b.componentId],
    properties: [{ name: 'State', values: { [a.componentId]: 'Default', [b.componentId]: 'Hover' } }],
  })
  expect(r.success, r.message).toBe(true)
  return { a, b, set: r.payload }
}

describe('create, modify, duplicate, delete, restore (FR-3.7)', () => {
  it('create-component splits "Group / Name" and returns the main instance', async () => {
    const c = await component('Card / Product')
    expect(c).toMatchObject({ name: 'Product', path: 'Card' })
    expect(fake.record(c.mainInstanceId).isMain).toBe(true)
    expect(fake.history).toMatchObject({ open: 0 })
  })

  it('create-component refuses shapes on another page', async () => {
    const other = fake.shapeOn(fake.pages()[1].id, 'board', { name: 'Far' })
    beginTurn({})
    const r = await call(Q.CREATE_COMPONENT, { shapeIds: [other], name: 'X' })
    expect(r.message).toMatch(/is on page "Page 2"/)
  })

  it('modify, duplicate, delete with checkpoint, restore', async () => {
    beginTurn({ label: 'tidy components' })
    const c = await component('Chip')
    expect((await call(Q.MODIFY_COMPONENT, { componentId: c.componentId, path: 'Tags', annotation: 'Use for filters' })).payload)
      .toMatchObject({ path: 'Tags', annotation: 'Use for filters' })
    const d = await call(Q.DUPLICATE_COMPONENT, { componentId: c.componentId, name: 'Chip copy' })
    expect(d.payload.name).toBe('Chip copy')
    const del = await call(Q.DELETE_COMPONENT, { componentId: c.componentId })
    expect(del.success).toBe(true)
    expect(fake.versionsRaw).toHaveLength(1)
    const lib = await call(Q.GET_LIBRARY, { include: ['deletedComponents', 'components'] })
    expect(lib.payload.deletedComponents.map((x) => x.id)).toEqual([c.componentId])
    expect((await call(Q.RESTORE_COMPONENT, { componentId: c.componentId })).success).toBe(true)
    expect(fake.components().find((x) => x.id === c.componentId).deleted).toBe(false)
  })

  it('reports a read-back failure when Penpot ignores the rename', async () => {
    const c = await component('Chip')
    const raw = fake.components().find((x) => x.id === c.componentId)
    Object.defineProperty(raw, 'name', { get: () => 'Chip', set: () => {}, configurable: true })
    const r = await call(Q.MODIFY_COMPONENT, { componentId: c.componentId, name: 'Pill' })
    expect(r).toMatchObject({ success: false, payload: { readBack: true } })
    expect(r.message).toBe('Penpot did not apply the component name "Pill".')
  })
})

describe('get-library (FR-3.1)', () => {
  it('lists every variant component, the variant sets and a token summary', async () => {
    const { a, b, set } = await buttonSet()
    await component('Icon / Star')
    fake.penpot.library.local.tokens.addSet({ name: 'core', active: true })
    const r = await call(Q.GET_LIBRARY, {})
    // the library lists one component per set (S-4); the tool adds the others
    expect(fake.penpot.library.local.components).toHaveLength(2)
    expect(r.payload.components).toHaveLength(3)
    expect(r.payload.components.map((c) => c.id)).toEqual(expect.arrayContaining([a.componentId, b.componentId]))
    const hover = r.payload.components.find((c) => c.id === b.componentId)
    expect(hover).toMatchObject({ variantSetId: set.variantSetId, variantProps: { State: 'Hover' }, mainInstancePageId: fake.pages()[0].id })
    expect(r.payload.variantSets).toEqual([expect.objectContaining({ id: set.variantSetId, properties: ['State'], values: { State: ['Default', 'Hover'] } })])
    expect(r.payload.tokens.sets).toEqual([{ id: expect.any(String), name: 'core', active: true, tokenCount: 0 }])
  })

  it('filters by pathPrefix and caps lists', async () => {
    await component('Icon / Star')
    await component('Icon / Heart')
    await component('Badge')
    const r = await call(Q.GET_LIBRARY, { include: ['components'], pathPrefix: 'icon', limit: 1 })
    expect(r.payload.components).toHaveLength(1)
    expect(r.payload.truncated).toEqual({ components: 2 })
    expect(r.payload.colors).toBeUndefined()
  })

  it('refuses a library that is not connected', async () => {
    expect((await call(Q.GET_LIBRARY, { libraryId: 'nope' })).message).toMatch(/not connected/)
  })
})

describe('create-variant-set (FR-3.12, Spike S-4)', () => {
  it('combines mains, names properties and sets values', async () => {
    const { a, b, set } = await buttonSet()
    expect(set.properties).toEqual([{ name: 'State', values: ['Default', 'Hover'] }])
    expect(set.components.map((c) => [c.componentId, c.values.State]).sort()).toEqual([[a.componentId, 'Default'], [b.componentId, 'Hover']].sort())
  })

  it('handles two properties from three-level paths', async () => {
    const ids = []
    for (const n of ['Btn / Primary / Small', 'Btn / Primary / Large', 'Btn / Ghost / Small']) ids.push((await component(n)).componentId)
    const r = await call(Q.CREATE_VARIANT_SET, {
      componentIds: ids,
      properties: [
        { name: 'Kind', values: { [ids[0]]: 'Primary', [ids[1]]: 'Primary', [ids[2]]: 'Ghost' } },
        { name: 'Size', values: { [ids[0]]: 'S', [ids[1]]: 'L', [ids[2]]: 'S' } },
      ],
    })
    expect(r.success, r.message).toBe(true)
    expect(r.payload.properties.map((p) => p.name)).toEqual(['Kind', 'Size'])
  })

  it('preflight refuses what Penpot would silently ignore, and writes nothing', async () => {
    const a = await component('A')
    const one = await call(Q.CREATE_VARIANT_SET, { componentIds: [a.componentId], properties: [{ name: 'P', values: { [a.componentId]: 'x' } }] })
    expect(one.message).toMatch(/at least 2 different components/)
    const { a: inSet } = await buttonSet()
    const b = await component('B')
    const again = await call(Q.CREATE_VARIANT_SET, {
      componentIds: [inSet.componentId, b.componentId],
      properties: [{ name: 'P', values: { [inSet.componentId]: '1', [b.componentId]: '2' } }],
    })
    expect(again.message).toMatch(/already in a variant set/)
    const missing = await call(Q.CREATE_VARIANT_SET, {
      componentIds: [a.componentId, b.componentId], properties: [{ name: 'P', values: { [a.componentId]: '1' } }],
    })
    expect(missing.message).toMatch(/no value for 1 component/)
    const dup = await call(Q.CREATE_VARIANT_SET, {
      componentIds: [a.componentId, b.componentId], properties: [{ name: 'P', values: { [a.componentId]: '1', [b.componentId]: '1' } }],
    })
    expect(dup.message).toMatch(/same values/)
    expect(fake.variantSets()).toHaveLength(1)
  })

  it('refuses mains on different pages', async () => {
    const a = await component('A')
    await fake.penpot.openPage(fake.pages()[1].id)
    const b = await component('B')
    const r = await call(Q.CREATE_VARIANT_SET, {
      componentIds: [a.componentId, b.componentId], properties: [{ name: 'P', values: { [a.componentId]: '1', [b.componentId]: '2' } }],
    })
    expect(r.message).toMatch(/different pages \(Page 1, Page 2\)/)
  })

  it('opens the mains\' page first and says so', async () => {
    const a = await component('A')
    const b = await component('B')
    fake.setActivePage(fake.pages()[1].id)
    beginTurn({})
    const r = await call(Q.CREATE_VARIANT_SET, {
      componentIds: [a.componentId, b.componentId], properties: [{ name: 'P', values: { [a.componentId]: '1', [b.componentId]: '2' } }],
    })
    expect(r.success, r.message).toBe(true)
    expect(r.payload.openedPage).toEqual({ id: fake.pages()[0].id, name: 'Page 1', from: fake.pages()[1].id })
    expect(r.message).toMatch(/Opened page "Page 1" first/)
  })

  it('SRS-37 FR-7.1: a failure after the page was opened says which page', async () => {
    const a = await component('A')
    const b = await component('B')
    fake.setActivePage(fake.pages()[1].id)
    fake.penpot.createVariantFromComponents = () => null
    const r = await call(Q.CREATE_VARIANT_SET, {
      componentIds: [a.componentId, b.componentId], properties: [{ name: 'P', values: { [a.componentId]: '1', [b.componentId]: '2' } }],
    })
    expect(r.success).toBe(false)
    expect(r.payload.openedPage).toMatchObject({ id: fake.pages()[0].id, from: fake.pages()[1].id })
  })

  it('reports success: false when Penpot returns null', async () => {
    const a = await component('A')
    const b = await component('B')
    fake.penpot.createVariantFromComponents = () => null
    const r = await call(Q.CREATE_VARIANT_SET, {
      componentIds: [a.componentId, b.componentId], properties: [{ name: 'P', values: { [a.componentId]: '1', [b.componentId]: '2' } }],
    })
    expect(r.success).toBe(false)
    expect(r.message).toMatch(/did not combine the components/)
  })
})

describe('switch-variant (FR-3.13)', () => {
  it('switches a copy, keeps its shape id, and refuses missing combinations', async () => {
    const { a, b } = await buttonSet()
    const placed = await call(Q.PLACE_COMPONENT, { componentId: a.componentId })
    const id = placed.payload.instanceId
    const r = await call(Q.SWITCH_VARIANT, { shapeId: id, values: { State: 'Hover' } })
    expect(r.success, r.message).toBe(true)
    expect(r.payload).toMatchObject({ shapeId: id, componentId: b.componentId })
    const bad = await call(Q.SWITCH_VARIANT, { shapeId: id, values: { State: 'Pressed' } })
    expect(bad.message).toBe('No variant has State=Pressed. Existing combinations: State=Default; State=Hover.')
    expect((await call(Q.SWITCH_VARIANT, { shapeId: id, values: { Size: 'L' } })).message).toMatch(/Unknown variant property "Size"/)
  })

  it('refuses mains and plain shapes (Penpot would do nothing)', async () => {
    const { a } = await buttonSet()
    expect((await call(Q.SWITCH_VARIANT, { shapeId: a.mainInstanceId, values: { State: 'Hover' } })).message).toMatch(/is a main component/)
    const r = fake.penpot.createRectangle()
    expect((await call(Q.SWITCH_VARIANT, { shapeId: r.id, values: { State: 'Hover' } })).message).toMatch(/not a component instance/)
  })

  it('reads back: a switch Penpot ignores is reported', async () => {
    const { a } = await buttonSet()
    const id = (await call(Q.PLACE_COMPONENT, { componentId: a.componentId })).payload.instanceId
    const shape = fake.penpot.currentPage.getShapeById(id)
    // Fake gap patch: make the instance ignore both switch and swap
    const rec = fake.record(id)
    const realComp = rec.componentId
    Object.defineProperty(rec, 'componentId', { get: () => realComp, set: () => {}, configurable: true })
    const r = await call(Q.SWITCH_VARIANT, { shapeId: shape.id, values: { State: 'Hover' } })
    expect(r).toMatchObject({ success: false, payload: { readBack: true } })
  })
})

describe('place-component (FR-3.9, FR-3.10)', () => {
  it('places with parent, position, variant and overrides; reports unmatched and ambiguous layers', async () => {
    const { a, b } = await buttonSet()
    const parent = board('Screen')
    const r = await call(Q.PLACE_COMPONENT, {
      componentId: a.componentId, parentId: parent.id, x: 40, y: 50, name: 'Sign up',
      variant: { State: 'Hover' },
      overrides: [{ layer: 'Label', characters: 'Sign up' }, { layer: 'Nope', visible: false }],
    })
    expect(r.success, r.message).toBe(true)
    expect(r.payload).toMatchObject({ componentId: b.componentId, parentId: parent.id, unmatchedOverrides: ['Nope'] })
    expect(r.payload.appliedOverrides).toEqual([{ layer: 'Label', shapeId: expect.any(String), changed: ['characters'] }])
    expect(fake.record(r.payload.appliedOverrides[0].shapeId).characters).toBe('Sign up')
    expect(fake.record(r.payload.instanceId)).toMatchObject({ x: 40, y: 50, name: 'Sign up' })

    const c = board('Twin')
    textIn(c, 'Label')
    textIn(c, 'Label')
    const twin = (await call(Q.CREATE_COMPONENT, { shapeIds: [c.id], name: 'Twin' })).payload
    const amb = await call(Q.PLACE_COMPONENT, { componentId: twin.componentId, overrides: [{ layer: 'Label', characters: 'x' }] })
    expect(amb.payload.ambiguousOverrides[0]).toMatchObject({ layer: 'Label' })
    expect(amb.payload.ambiguousOverrides[0].matches).toHaveLength(2)
  })

  it('refuses deleted components and bad input before writing anything', async () => {
    const c = await component('Gone')
    await call(Q.DELETE_COMPONENT, { componentId: c.componentId })
    const plain = await component('Plain')
    const before = fake.penpot.currentPage.findShapes({}).length
    const r = await call(Q.PLACE_COMPONENT, { componentId: c.componentId })
    expect(r.message).toMatch(/Component "Gone" was deleted. Restore it with restore-component/)
    const v = await call(Q.PLACE_COMPONENT, { componentId: plain.componentId, variant: { State: 'x' } })
    expect(v.message).toMatch(/not in a variant set/)
    expect(fake.penpot.currentPage.findShapes({}).length).toBe(before)
  })

  it('removes the instance when a later step fails (rollback)', async () => {
    const c = await component('Card')
    const r = await call(Q.PLACE_COMPONENT, { componentId: c.componentId, overrides: [{ layer: 'Label', fills: [{ fillColor: '#000000' }] }] })
    expect(r.success).toBe(true)
    // a text override on a non-text layer fails mid-run
    const b = board('Box')
    const inner = fake.penpot.createRectangle()
    inner.name = 'Bg'
    b.appendChild(inner)
    const box = (await call(Q.CREATE_COMPONENT, { shapeIds: [b.id], name: 'Box' })).payload
    const count = fake.penpot.currentPage.findShapes({}).length
    const bad = await call(Q.PLACE_COMPONENT, { componentId: box.componentId, overrides: [{ layer: 'Bg', characters: 'x' }] })
    expect(bad.success).toBe(false)
    expect(bad.payload.removed).toEqual([expect.objectContaining({ kind: 'instance' })])
    expect(fake.penpot.currentPage.findShapes({}).length).toBe(count)
  })
})

describe('manage-instance (FR-3.11)', () => {
  it('push-to-main says so when Penpot takes the change back', async () => {
    const a = await component('A')
    const id = (await call(Q.PLACE_COMPONENT, { componentId: a.componentId })).payload.instanceId
    fake.penpot.waitForSave = () => Promise.reject(new Error('Changes were rolled back'))
    const out = await call(Q.MANAGE_INSTANCE, { shapeId: id, action: 'push-to-main' })
    expect(out.success).toBe(false)
    expect(out.message).toContain('took the change back')
    fake.penpot.waitForSave = () => Promise.resolve()
    expect((await call(Q.MANAGE_INSTANCE, { shapeId: id, action: 'push-to-main' })).success).toBe(true)
  })

  it('detaches, swaps and refuses mains', async () => {
    const a = await component('A')
    const b = await component('B')
    const id = (await call(Q.PLACE_COMPONENT, { componentId: a.componentId })).payload.instanceId
    const sw = await call(Q.MANAGE_INSTANCE, { shapeId: id, action: 'swap', componentId: b.componentId })
    expect(sw.payload.componentId).toBe(b.componentId)
    expect((await call(Q.MANAGE_INSTANCE, { shapeId: id, action: 'reset-overrides' })).success).toBe(true)
    expect((await call(Q.MANAGE_INSTANCE, { shapeId: id, action: 'push-to-main' })).success).toBe(true)
    expect((await call(Q.MANAGE_INSTANCE, { shapeId: id, action: 'detach' })).success).toBe(true)
    expect(fake.record(id).componentId).toBe(null)
    expect((await call(Q.MANAGE_INSTANCE, { shapeId: a.mainInstanceId, action: 'detach' })).message).toMatch(/is the main of its component/)
    await call(Q.DELETE_COMPONENT, { componentId: a.componentId })
    const id2 = fake.penpot.createRectangle().id
    expect((await call(Q.MANAGE_INSTANCE, { shapeId: id2, action: 'detach' })).message).toMatch(/not a component instance/)
  })
})

describe('modify-variant-set (FR-3.14)', () => {
  it('adds, renames and removes properties, adds a variant and sets values', async () => {
    const { set } = await buttonSet()
    const add = await call(Q.MODIFY_VARIANT_SET, { variantSetId: set.variantSetId, addProperty: { name: 'Size', defaultValue: 'M' } })
    expect(add.payload.properties).toEqual(['State', 'Size'])
    expect(add.payload.values.Size).toEqual(['M'])
    const ren = await call(Q.MODIFY_VARIANT_SET, { variantSetId: set.variantSetId, renameProperty: { from: 'Size', to: 'Scale' } })
    expect(ren.payload.properties).toEqual(['State', 'Scale'])
    const v = await call(Q.MODIFY_VARIANT_SET, { variantSetId: set.variantSetId, addVariant: { values: { State: 'Pressed' } } })
    expect(v.payload.newComponentId).toEqual(expect.any(String))
    expect(v.payload.values.State.sort()).toEqual(['Default', 'Hover', 'Pressed'])
    const rm = await call(Q.MODIFY_VARIANT_SET, { variantSetId: set.variantSetId, removeProperty: 'Scale' })
    expect(rm.payload.properties).toEqual(['State'])
    expect((await call(Q.MODIFY_VARIANT_SET, { variantSetId: set.variantSetId, removeProperty: 'State' })).message).toMatch(/at least one property/)
    expect((await call(Q.MODIFY_VARIANT_SET, { variantSetId: 'nope', removeProperty: 'x' })).message).toMatch(/not found/)
  })
})

describe('get-shape instance data (FR-3.8) and any-page reads (FR-2.7)', () => {
  it('returns componentId, isMainInstance, isCopy and variantValues', async () => {
    const { a } = await buttonSet()
    const id = (await call(Q.PLACE_COMPONENT, { componentId: a.componentId })).payload.instanceId
    const r = handleGetShape({ shapeId: id })
    expect(r.payload.shape).toMatchObject({ componentId: a.componentId, isMainInstance: false, isCopy: true, variantValues: { State: 'Default' }, libraryId: 'file-1' })
    expect(handleGetShape({ shapeId: a.mainInstanceId }).payload.shape).toMatchObject({ isMainInstance: true, isCopy: false })
    const plain = fake.penpot.createRectangle()
    expect(handleGetShape({ shapeId: plain.id }).payload.shape.componentId).toBeUndefined()
  })
  it('reads a shape on another page and says so', () => {
    const far = fake.shapeOn(fake.pages()[1].id, 'rect', { name: 'Far' })
    const r = handleGetShape({ shapeId: far })
    expect(r.success).toBe(true)
    expect(r.payload).toMatchObject({ pageId: fake.pages()[1].id, pageName: 'Page 2', onOpenPage: false })
  })
})

describe('tool definitions', () => {
  it('have short descriptions and the expected ids', () => {
    expect(toolsComponents.map((t) => t.id)).toEqual([
      'get-library', 'create-component', 'modify-component', 'duplicate-component', 'delete-component', 'restore-component',
      'place-component', 'manage-instance', 'create-variant-set', 'switch-variant', 'modify-variant-set',
    ])
    for (const t of toolsComponents) expect(t.description.length, t.id).toBeLessThan(600)
  })
})

describe('component names (FR-3.7)', () => {
  it('SRS-10 FR-3.7: create-component refuses a blank or "/"-only name and creates nothing', async () => {
    const b = board('Card')
    for (const name of ['', '   ', ' / ', 'Button / ']) {
      const r = await call(Q.CREATE_COMPONENT, { shapeIds: [b.id], name })
      expect(r.success, JSON.stringify(name)).toBe(false)
      expect(r.message).toMatch(/a name is required/)
    }
    expect(fake.penpot.library.local.components).toHaveLength(0)
  })
  it('SRS-10 FR-3.7: modify-component and duplicate-component refuse a blank name and change nothing', async () => {
    const c = await component('Chip')
    for (const name of ['  ', ' / ']) {
      const m = await call(Q.MODIFY_COMPONENT, { componentId: c.componentId, name, annotation: 'no' })
      const d = await call(Q.DUPLICATE_COMPONENT, { componentId: c.componentId, name })
      expect([m.success, d.success]).toEqual([false, false])
    }
    const [only, ...rest] = fake.penpot.library.local.components
    expect(rest).toHaveLength(0)
    expect(only.name).toBe('Chip')
    expect(only.annotation).not.toBe('no')
    const ok = await call(Q.MODIFY_COMPONENT, { componentId: c.componentId, name: '  Tag  ' })
    expect(ok.success, ok.message).toBe(true)
    expect(only.name).toBe('Tag')
  })
  it('SRS-10 FR-3.7: a component in another library is still named when connected lists the open file', async () => {
    const dead = { id: 'x1', name: 'Remote', path: '' }
    fake = createFakePenpot10({
      connected: [
        { id: 'file-1', name: 'Local file', components: [] },
        { id: 'lib-other', name: 'Other', components: [dead] },
      ],
    })
    globalThis.penpot = fake.penpot
    const r = await call(Q.MODIFY_COMPONENT, { componentId: 'x1', name: 'New' })
    expect(r.message).toBe('Component "Remote" is in library "Other", not in "Local file". Pass libraryId "lib-other".')
  })
})

describe('component notes hold at most 300 characters (SRS-23 FR-4.1, AC-11, D-9)', () => {
  const stored = (id) => fake.penpot.library.local.components.find((c) => c.id === id)

  it('saves 300 characters and reads them back in full', async () => {
    const c = await component('Select')
    const note = 'n'.repeat(300)
    const r = await call(Q.MODIFY_COMPONENT, { componentId: c.componentId, annotation: note })
    expect(r.payload.annotation).toBe(note)
    expect(r.payload.noteTooLong).toBeUndefined()
  })

  it('create-component refuses 301 and creates nothing', async () => {
    const b = board('Select')
    const before = fake.penpot.library.local.components.length
    const r = await call(Q.CREATE_COMPONENT, { shapeIds: [b.id], name: 'Select', annotation: 'n'.repeat(301) })
    expect(r.success).toBe(false)
    expect(r.message).toContain('301 characters')
    expect(fake.penpot.library.local.components).toHaveLength(before)
  })

  it('modify-component refuses 301 and changes no name, path or note', async () => {
    const c = await component('Form / Select')
    await call(Q.MODIFY_COMPONENT, { componentId: c.componentId, annotation: 'old' })
    const r = await call(Q.MODIFY_COMPONENT, { componentId: c.componentId, name: 'New', path: 'Other', annotation: 'n'.repeat(301) })
    expect(r.success).toBe(false)
    expect(r.message).toContain('301 characters')
    expect(stored(c.componentId)).toMatchObject({ name: 'Select', path: 'Form', annotation: 'old' })
  })

  // Penpot cannot store such a note; the fake can (D-9).
  it('tells about a stored long note, lets it be shortened and refuses to save it long', async () => {
    const c = await component('Select')
    stored(c.componentId).annotation = 'n'.repeat(412)
    const renamed = await call(Q.MODIFY_COMPONENT, { componentId: c.componentId, name: 'Picker' })
    expect(renamed.success).toBe(true)
    expect(renamed.payload.noteTooLong).toBe(412)
    expect(renamed.message).toContain('412 characters')
    expect((await call(Q.MODIFY_COMPONENT, { componentId: c.componentId, annotation: 'n'.repeat(301) })).success).toBe(false)
    const shortened = await call(Q.MODIFY_COMPONENT, { componentId: c.componentId, annotation: 'n'.repeat(300) })
    expect(shortened.success).toBe(true)
    expect(shortened.payload.noteTooLong).toBeUndefined()
  })
})

describe('SRS-26 AC-14: a new component with the name of an existing one (FR-6.4)', () => {
  const remote = { id: 'r1', name: 'Button', path: '' }
  const useLibraries = (...libs) => {
    fake = createFakePenpot10({ connected: libs })
    globalThis.penpot = fake.penpot
  }
  const create = (name) => call(Q.CREATE_COMPONENT, { shapeIds: [board(name).id], name })

  it('AC-14 (FR-6.4): create-component with a name of this file still creates it and adds the note and ids', async () => {
    const first = await component('Actions / Button')
    const r = await create('Actions / Button')
    expect(r.success).toBe(true)
    expect(r.message).toBe('Component "Actions / Button" created. A component with this name exists: Actions / Button (Local file). Use place-component if it fits.')
    expect(r.payload.sameName).toEqual({ componentId: first.componentId, libraryId: fake.penpot.library.local.id })
    expect(r.payload.componentId).not.toBe(first.componentId)
    expect(fake.penpot.library.local.components).toHaveLength(2)
  })

  it('AC-14 (FR-6.4): the same for a component of a connected library, with its libraryId', async () => {
    useLibraries({ id: 'lib-ds', name: 'Acme DS', components: [remote] })
    const r = await create('Button')
    expect(r.message).toContain('A component with this name exists: Button (Acme DS). Use place-component if it fits.')
    expect(r.payload.sameName).toEqual({ componentId: 'r1', libraryId: 'lib-ds' })
  })

  it('AC-14 (FR-6.4): duplicate-component adds the note; with a new free name it does not', async () => {
    const first = await component('Chip')
    const same = await call(Q.DUPLICATE_COMPONENT, { componentId: first.componentId })
    expect(same.success, same.message).toBe(true)
    expect(same.message).toContain('A component with this name exists: Chip (Local file).')
    expect(same.payload.sameName).toEqual({ componentId: first.componentId, libraryId: fake.penpot.library.local.id })
    const free = await call(Q.DUPLICATE_COMPONENT, { componentId: first.componentId, name: 'Tag' })
    expect(free.success, free.message).toBe(true)
    expect(free.message).not.toContain('A component with this name exists')
    expect(free.payload.sameName).toBeUndefined()
  })

  it('AC-14 (FR-6.4): convert-to-component (the alias, no name) gets the note', async () => {
    await component('Box')
    const r = await componentHandlers[Q.CREATE_COMPONENT].run({ shapeIds: [board('Box').id] })
    expect(r.message).toContain('A component with this name exists: Box (Local file).')
  })

  it('AC-14 (FR-6.4): another path or name gives no note, and the new one is not compared with itself', async () => {
    await component('Actions / Button')
    for (const name of ['Form / Button', 'Button', 'Actions / Link']) {
      const r = await create(name)
      expect(r.message, name).toBe(`Component "${name}" created.`)
      expect(r.payload.sameName).toBeUndefined()
    }
  })

  it('AC-14 (FR-6.4): a library whose components cannot be read does not fail the creation', async () => {
    useLibraries(
      { id: 'lib-bad', name: 'Broken', get components() { throw new Error('unreadable') } },
      { id: 'lib-ds', name: 'Acme DS', components: [remote] },
    )
    const r = await create('Button')
    expect(r.success, r.message).toBe(true)
    expect(r.payload.sameName).toEqual({ componentId: 'r1', libraryId: 'lib-ds' })
  })

  it('AC-14 (FR-6.4): an unreadable list of connected libraries does not fail the creation', async () => {
    const first = await component('Chip')
    Object.defineProperty(fake.penpot.library, 'connected', { get() { throw new Error('unreadable') } })
    const r = await create('Chip')
    expect(r.success, r.message).toBe(true)
    expect(r.payload.sameName).toEqual({ componentId: first.componentId, libraryId: fake.penpot.library.local.id })
  })

  it('AC-14 (FR-6.4): a script sees the ids in the result of api.createComponent', async () => {
    const first = await component('Chip')
    const def = toolsComponents.find((t) => t.id === 'create-component')
    const api = createApiFacade({
      tools: [{ ...def, function: (args) => call(Q.CREATE_COMPONENT, args) }],
      ledger: { add() {}, ids: () => [], countOp() {} },
      guard: { checkNow() {} },
    })
    const r = await api.createComponent({ shapeIds: [board('Chip').id], name: 'Chip' })
    expect(r.sameName).toEqual({ componentId: first.componentId, libraryId: fake.penpot.library.local.id })
  })
})
