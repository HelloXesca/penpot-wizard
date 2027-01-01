import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createFakePenpot10 } from '../testing/fakePenpot10'
import { runGated } from '../gate'
import { beginTurn, resetTurnState } from '../turnState'
import { designSystemHandlers } from '../designSystem'
import { libraryHandlers } from '../library'
import { API10_QUERY_TYPES as Q } from '../queryTypes'
import { toolsDesignSystem } from '@/assets/tools/toolsDesignSystem'

let fake
beforeEach(() => {
  fake = createFakePenpot10()
  globalThis.penpot = fake.penpot
  resetTurnState()
})
afterEach(() => {
  delete globalThis.penpot
})

const all = { ...designSystemHandlers, ...libraryHandlers }
const call = (type, payload) => runGated(type, payload, all[type].run, all[type].gate)

function rect(fill, extra = {}) {
  const r = fake.penpot.createRectangle()
  r.fills = [{ fillColor: fill, fillOpacity: 1 }]
  Object.assign(r, extra)
  return r
}

function text(chars, family, size, weight = '400') {
  const t = fake.penpot.createText(chars)
  t.fontFamily = family
  t.fontSize = String(size)
  t.fontWeight = weight
  t.lineHeight = '1.2'
  return t
}

describe('get-colors (FR-11.1)', () => {
  it('lists colours with counts and shapes, without merging', async () => {
    rect('#1E66F5'); rect('#1e66f5'); rect('#1E66F6')
    const r = await call(Q.GET_COLORS, {})
    expect(r.payload.colors.map((c) => [c.color, c.uses])).toEqual([['#1E66F5', 2], ['#1E66F6', 1]])
  })
  it('reads another page, a selection and shapeIds', async () => {
    const p2 = fake.pages()[1].id
    fake.shapeOn(p2, 'rect', { fills: [{ fillColor: '#00FF00' }] })
    expect((await call(Q.GET_COLORS, { scope: { pageId: p2 } })).payload.colors[0].color).toBe('#00FF00')
    const a = rect('#111111')
    rect('#222222')
    fake.penpot.selection = [a]
    expect((await call(Q.GET_COLORS, { scope: { selection: true } })).payload.colors.map((c) => c.color)).toEqual(['#111111'])
    expect((await call(Q.GET_COLORS, { scope: { shapeIds: [a.id] } })).payload.colors).toHaveLength(1)
    fake.penpot.selection = []
    expect((await call(Q.GET_COLORS, { scope: { selection: true } })).message).toMatch(/Nothing is selected/)
  })
})

describe('extract-design-system (FR-4.2)', () => {
  it('merges close colours and counts text styles, spacing and radii', async () => {
    rect('#1E66F5', { borderRadius: 8 }); rect('#1E66F6', { borderRadius: 8 }); rect('#E5484D')
    text('a', 'Inter', 16); text('b', 'Inter', 16); text('c', 'Inter', 32, '700')
    const b = fake.penpot.createBoard()
    Object.defineProperty(fake.record(b.id), 'flex', { value: { rowGap: 16, columnGap: 16, topPadding: 24 }, enumerable: true })
    const r = await call(Q.EXTRACT_DESIGN_SYSTEM, { mergeDistance: 2 })
    expect(r.success).toBe(true)
    expect(r.payload.palette[0]).toMatchObject({ uses: 2, mergedFrom: [expect.any(String)] })
    expect(r.payload.palette[0].proposedName).toMatch(/^blue\./)
    expect(r.payload.palette).toHaveLength(2)
    expect(r.payload.textStyles[0]).toMatchObject({ fontFamily: 'Inter', fontSize: '16', uses: 2, proposedName: 'text.16' })
    expect(r.payload.spacing.map((s) => [s.value, s.uses])).toEqual([[16, 2], [24, 1]])
    expect(r.payload.radii).toEqual([expect.objectContaining({ value: 8, uses: 2, proposedName: 'radius.8' })])
    expect(fake.history.begun).toBe(0)
  })
})

describe('replace-color (FR-4.4, Spike S-6)', () => {
  it('replaces hex with hex, ignoring case', async () => {
    const a = rect('#e5484d')
    const r = await call(Q.REPLACE_COLOR, { from: { hex: '#E5484D' }, to: { hex: '#123456' } })
    expect(r.success).toBe(true)
    expect(r.payload.changed).toBe(1)
    expect(fake.record(a.id).fills[0].fillColor).toBe('#123456')
  })

  it('links shapes to a library colour with asFill/asStroke (replaceColor would do nothing)', async () => {
    const lib = await call(Q.CREATE_LIBRARY_COLORS, { colors: [{ name: 'Danger', color: '#E5484D' }] })
    const libId = lib.payload.colors[0].id
    const a = rect('#FF0000')
    const s = fake.penpot.createRectangle()
    s.strokes = [{ strokeColor: '#FF0000', strokeOpacity: 1, strokeWidth: 3 }]
    const r = await call(Q.REPLACE_COLOR, { from: { hex: '#FF0000' }, to: { libraryColorId: libId } })
    expect(r.success).toBe(true)
    expect(fake.record(a.id).fills[0]).toMatchObject({ fillColor: '#E5484D', fillColorRefId: libId })
    expect(fake.record(s.id).strokes[0]).toMatchObject({ strokeColor: '#E5484D', strokeColorRefId: libId, strokeWidth: 3 })
  })

  it('unlinks a library colour to a raw hex', async () => {
    const libId = (await call(Q.CREATE_LIBRARY_COLORS, { colors: [{ name: 'X', color: '#E5484D' }] })).payload.colors[0].id
    const a = fake.penpot.createRectangle()
    a.fills = [fake.penpot.library.local.colors[0].asFill()]
    const r = await call(Q.REPLACE_COLOR, { from: { libraryColorId: libId }, to: { hex: '#000000' } })
    expect(r.success).toBe(true)
    expect(fake.record(a.id).fills[0].fillColorRefId).toBeUndefined()
    expect(fake.record(a.id).fills[0].fillColor).toBe('#000000')
  })

  it('takes a checkpoint above 50 shapes and refuses when it cannot', async () => {
    for (let i = 0; i < 51; i += 1) rect('#ABCDEF')
    beginTurn({ label: 'recolour' })
    const r = await call(Q.REPLACE_COLOR, { from: { hex: '#ABCDEF' }, to: { hex: '#000000' } })
    expect(r.success).toBe(true)
    expect(fake.versionsRaw).toHaveLength(1)

    fake = createFakePenpot10({ failSaveVersion: true })
    globalThis.penpot = fake.penpot
    resetTurnState()
    for (let i = 0; i < 51; i += 1) rect('#ABCDEF')
    const refused = await call(Q.REPLACE_COLOR, { from: { hex: '#ABCDEF' }, to: { hex: '#000000' } })
    expect(refused.success).toBe(false)
    expect(refused.message).toMatch(/Could not save a version before replace-color/)
    expect(fake.penpot.shapesColors(fake.penpot.currentPage.root.children)[0].color).toBe('#ABCDEF')
  })

  it('refuses another page and bad colours', async () => {
    const p2 = fake.pages()[1].id
    expect((await call(Q.REPLACE_COLOR, { scope: { pageId: p2 }, from: { hex: '#000' }, to: { hex: '#fff' } })).message).toMatch(/is not open/)
    const far = fake.shapeOn(p2, 'rect')
    expect((await call(Q.REPLACE_COLOR, { scope: { shapeIds: [far] }, from: { hex: '#000' }, to: { hex: '#fff' } })).message).toMatch(/is on page "Page 2"/)
    expect((await call(Q.REPLACE_COLOR, { from: { hex: 'red' }, to: { libraryColorId: 'nope' } })).payload.problems).toHaveLength(2)
  })
})

describe('promote-to-library (FR-4.3)', () => {
  it('creates library items and links the shapes and texts that use them', async () => {
    const a = rect('#1E66F5'); const b = rect('#1e66f5'); const other = rect('#000000')
    const t = text('Title', 'Inter', 32, '700')
    const r = await call(Q.PROMOTE_TO_LIBRARY, {
      colors: [{ name: 'Primary', path: 'Brand', color: '#1E66F5' }],
      typographies: [{ name: 'H1', fontFamily: 'Inter', fontSize: 32, fontWeight: 700 }],
    })
    expect(r.success).toBe(true)
    expect(r.payload.colors[0]).toMatchObject({ name: 'Primary', status: 'created', linkedShapes: 2 })
    expect(r.payload.typographies[0]).toMatchObject({ name: 'H1', linkedTexts: 1 })
    const libId = r.payload.colors[0].id
    for (const s of [a, b]) expect(fake.record(s.id).fills[0].fillColorRefId).toBe(libId)
    expect(fake.record(other.id).fills[0].fillColorRefId).toBeUndefined()
    expect(fake.record(t.id)).toMatchObject({ fontFamily: 'Inter', fontSize: '32', fontWeight: '700' })
    expect(fake.history).toMatchObject({ begun: 1, finished: 1 })

    const again = await call(Q.PROMOTE_TO_LIBRARY, { colors: [{ name: 'Primary', path: 'Brand', color: '#1E66F5' }], link: false })
    expect(again.payload.colors[0].status).toBe('reused')
    expect(fake.colorsRaw).toHaveLength(1)
  })

  it('writes nothing when an item is invalid', async () => {
    rect('#1E66F5')
    const r = await call(Q.PROMOTE_TO_LIBRARY, { colors: [{ name: 'P', color: '#1E66F5' }], typographies: [{ name: 'X', fontFamily: 'Nope Sans', fontSize: 12 }] })
    expect(r.success).toBe(false)
    expect(fake.colorsRaw).toHaveLength(0)
  })
})

describe('create-design-system (FR-4.1, FR-4.6, FR-4.7)', () => {
  const spec = {
    name: 'Acme',
    colors: [{ name: 'Primary', path: 'Brand', color: '#1E66F5' }, { name: 'Ink', color: '#111111' }],
    typographies: [{ name: 'Body', fontFamily: 'Inter', fontSize: 16 }],
    tokenSets: [
      { name: 'acme/light', tokens: [{ type: 'color', name: 'color.surface', value: '#FFFFFF' }, { type: 'borderRadius', name: 'radius.md', value: 8 }] },
      { name: 'acme/dark', active: false, tokens: [{ type: 'color', name: 'color.surface', value: '#000000', description: 'Dark surface' }] },
    ],
    themes: [
      { group: 'Mode', name: 'Light', sets: ['acme/light'], active: true },
      { group: 'Mode', name: 'Dark', sets: ['acme/dark'] },
    ],
    colorTokens: true,
  }

  it('builds everything in one undo step with the name as path prefix', async () => {
    const r = await call(Q.CREATE_DESIGN_SYSTEM, spec)
    expect(r.success).toBe(true)
    const c = r.payload.created
    expect(c.colors.map((x) => [x.path, x.name])).toEqual([['Acme / Brand', 'Primary'], ['Acme', 'Ink']])
    expect(c.typographies[0]).toMatchObject({ path: 'Acme', name: 'Body' })
    expect(c.tokenSets.map((s) => [s.name, s.tokens])).toEqual([['acme/light', 4], ['acme/dark', 1]])
    expect(fake.tokenSetsRaw[0].tokens.map((t) => t.name)).toEqual(['color.surface', 'radius.md', 'acme.brand.primary', 'acme.ink'])
    expect(fake.tokenSetsRaw[1].tokens[0].description).toBe('Dark surface')
    expect(c.themes.map((t) => [t.name, t.active])).toEqual([['Light', true], ['Dark', false]])
    expect(fake.history).toMatchObject({ begun: 1, finished: 1 })
  })

  it('activating a theme turns off the others in its group', async () => {
    fake.penpot.library.local.tokens.addSet({ name: 'old' })
    const old = fake.penpot.library.local.tokens.addTheme({ group: 'Mode', name: 'Old' })
    old.active = true
    const r = await call(Q.CREATE_DESIGN_SYSTEM, { name: 'S', tokenSets: [{ name: 's', tokens: [{ type: 'spacing', name: 'space.1', value: 4 }] }], themes: [{ group: 'Mode', name: 'New', sets: ['s'], active: true }] })
    expect(r.success).toBe(true)
    expect(fake.themesRaw.map((t) => [t.name, t.active])).toEqual([['Old', false], ['New', true]])
  })

  it('lists every problem and writes nothing (FR-4.6)', async () => {
    const r = await call(Q.CREATE_DESIGN_SYSTEM, {
      name: 'Bad',
      colors: [{ name: 'X', color: 'nope' }],
      typographies: [{ name: 'T', fontFamily: 'Comic Nope', fontSize: 10 }],
      tokenSets: [{ name: 's', tokens: [{ type: 'string', name: 'a', value: 'x' }, { type: 'color', name: 'bad name', value: '#fff' }] }],
      themes: [{ group: 'g', name: 't', sets: ['missing'] }],
    })
    expect(r.success).toBe(false)
    expect(r.payload.problems.length).toBeGreaterThanOrEqual(5)
    expect(r.message).toMatch(/type "string" is not one of/)
    expect(r.message).toMatch(/token set "missing" does not exist/)
    expect(fake.colorsRaw).toHaveLength(0)
    expect(fake.tokenSetsRaw).toHaveLength(0)
  })

  it('refuses when tokens come from another library (FR-5.6)', async () => {
    fake = createFakePenpot10({ tokensEditable: false })
    globalThis.penpot = fake.penpot
    const r = await call(Q.CREATE_DESIGN_SYSTEM, { name: 'S', tokenSets: [{ name: 's', tokens: [{ type: 'spacing', name: 'space.1', value: 4 }] }] })
    expect(r.message).toMatch(/Tokens in this file come from the library/)
  })

  it('on a failure removes what it can and reports leftovers (FR-4.7)', async () => {
    const catalog = fake.penpot.library.local.tokens
    const realAddTheme = catalog.addTheme.bind(catalog)
    Object.defineProperty(fake.penpot.library.local, 'tokens', { get: () => new Proxy(catalog, { get: (o, k) => (k === 'addTheme' ? () => { throw new Error('server said no') } : o[k]) }) })
    const r = await call(Q.CREATE_DESIGN_SYSTEM, spec)
    expect(r.success).toBe(false)
    expect(r.message).toMatch(/server said no/)
    expect(r.payload.removed.map((x) => x.kind)).toEqual(['token set', 'token set'])
    expect(r.payload.couldNotRemove.map((x) => x.kind)).toEqual(['library typography', 'library colour', 'library colour'])
    expect(r.message).toMatch(/delete them in the Assets panel/)
    expect(fake.tokenSetsRaw).toHaveLength(0)
    expect(realAddTheme).toBeTypeOf('function')
  })

  it('reuses library items on a retry (FR-4.8)', async () => {
    await call(Q.CREATE_DESIGN_SYSTEM, { name: 'A', colors: [{ name: 'P', color: '#123456' }] })
    const r = await call(Q.CREATE_DESIGN_SYSTEM, { name: 'A', colors: [{ name: 'P', color: '#123456' }] })
    expect(r.payload.created.colors[0].status).toBe('reused')
    expect(fake.colorsRaw).toHaveLength(1)
  })
})

describe('design-system tools', () => {
  it('have short descriptions and accept a full spec', () => {
    expect(toolsDesignSystem.map((t) => t.id)).toEqual(['get-colors', 'extract-design-system', 'promote-to-library', 'replace-color', 'create-design-system'])
    for (const t of toolsDesignSystem) expect(t.description.length).toBeLessThan(600)
    const cds = toolsDesignSystem.find((t) => t.id === 'create-design-system')
    expect(cds.inputSchema.safeParse({ name: 'A', tokenSets: [{ name: 's', tokens: [{ type: 'shadow', name: 'e.1', value: { color: '#000', offsetX: 0, offsetY: 1, blur: 2, spread: 0 } }] }] }).success).toBe(true)
    expect(cds.inputSchema.safeParse({ name: 'A', tokenSets: [{ name: 's', tokens: [{ type: 'string', name: 'x', value: 'y' }] }] }).success).toBe(false)
  })
})
