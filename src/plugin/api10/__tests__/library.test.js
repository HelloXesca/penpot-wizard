import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createFakePenpot10 } from '../testing/fakePenpot10'
import { runGated } from '../gate'
import { resetTurnState } from '../turnState'
import { libraryHandlers } from '../library'
import { connectedLibraries } from '../common'
import { API10_QUERY_TYPES as Q } from '../queryTypes'
import { toolsLibrary } from '@/assets/tools/toolsLibrary'

let fake
beforeEach(() => {
  fake = createFakePenpot10()
  globalThis.penpot = fake.penpot
  resetTurnState()
})
afterEach(() => {
  delete globalThis.penpot
})

const call = (type, payload) => runGated(type, payload, libraryHandlers[type].run, libraryHandlers[type].gate)

describe('connected libraries (FR-3.2)', () => {
  it('lists available libraries and connects one', async () => {
    const r = await call(Q.GET_AVAILABLE_LIBRARIES, {})
    expect(r.payload.libraries).toEqual([{ id: 'lib-shared', name: 'Shared UI', connected: false, colors: 3, components: 5, typographies: 2 }])
    const c = await call(Q.CONNECT_LIBRARY, { libraryId: 'lib-shared' })
    expect(c.success).toBe(true)
    expect(c.payload.library).toMatchObject({ id: 'lib-shared', name: 'Shared UI' })
    expect((await call(Q.GET_AVAILABLE_LIBRARIES, {})).payload.libraries[0].connected).toBe(true)
    expect((await call(Q.CONNECT_LIBRARY, { libraryId: 'lib-shared' })).payload.alreadyConnected).toBe(true)
    expect((await call(Q.CONNECT_LIBRARY, { libraryId: 'nope' })).success).toBe(false)
  })
})

describe('library colours (FR-3.3, FR-4.6, FR-4.8)', () => {
  it('creates colours, reads them back, and reuses equal ones on retry', async () => {
    const colors = [{ name: 'Primary', path: 'Brand', color: '#1e66f5' }, { name: 'Danger', color: '#E5484D', opacity: 0.8 }]
    const r = await call(Q.CREATE_LIBRARY_COLORS, { colors })
    expect(r.success).toBe(true)
    expect(r.payload.colors.map((c) => [c.name, c.path, c.color, c.status])).toEqual([['Primary', 'Brand', '#1E66F5', 'created'], ['Danger', '', '#E5484D', 'created']])
    const again = await call(Q.CREATE_LIBRARY_COLORS, { colors })
    expect(again.payload.colors.map((c) => c.status)).toEqual(['reused', 'reused'])
    expect(fake.colorsRaw).toHaveLength(2)
    const upd = await call(Q.CREATE_LIBRARY_COLORS, { colors: [{ name: 'Primary', path: 'Brand', color: '#000000' }], replaceExisting: true })
    expect(upd.payload.colors[0]).toMatchObject({ status: 'updated', color: '#000000' })
    expect(fake.history).toMatchObject({ begun: 3, finished: 3 })
  })

  it('refuses the whole call when any colour is invalid, listing every problem', async () => {
    const r = await call(Q.CREATE_LIBRARY_COLORS, { colors: [{ name: 'Ok', color: '#123456' }, { name: 'Bad', color: 'blue' }, { name: '', color: '#000' }, { name: 'Ok', color: '#123456' }] })
    expect(r.success).toBe(false)
    expect(r.payload.problems).toHaveLength(3)
    expect(r.message).toMatch(/"blue" is not a hex colour/)
    expect(r.message).toMatch(/listed twice/)
    expect(fake.colorsRaw).toHaveLength(0)
  })

  it('refuses more than 50 colours', async () => {
    const colors = Array.from({ length: 51 }, (_, i) => ({ name: `c${i}`, color: '#000000' }))
    expect((await call(Q.CREATE_LIBRARY_COLORS, { colors })).message).toMatch(/At most 50 colours/)
  })

  it('modify-library-color changes and reads back', async () => {
    const id = (await call(Q.CREATE_LIBRARY_COLORS, { colors: [{ name: 'A', color: '#111111' }] })).payload.colors[0].id
    const r = await call(Q.MODIFY_LIBRARY_COLOR, { colorId: id, color: '#222222', name: 'B' })
    expect(r.payload.color).toMatchObject({ name: 'B', color: '#222222' })
    expect((await call(Q.MODIFY_LIBRARY_COLOR, { colorId: id, color: 'red' })).success).toBe(false)
    expect((await call(Q.MODIFY_LIBRARY_COLOR, { colorId: 'nope', name: 'x' })).message).toMatch(/not found/)
  })
})

describe('library typographies (FR-3.5)', () => {
  it('creates a typography with the right font variant', async () => {
    const r = await call(Q.CREATE_LIBRARY_TYPOGRAPHIES, { typographies: [{ name: 'H1', path: 'Headings', fontFamily: 'Inter', fontWeight: 700, fontSize: 32, lineHeight: 1.2 }] })
    expect(r.success).toBe(true)
    expect(r.payload.typographies[0]).toMatchObject({ name: 'H1', path: 'Headings', fontFamily: 'Inter', fontWeight: '700', fontSize: '32', lineHeight: '1.2', status: 'created' })
    expect(fake.typographiesRaw[0].fontVariantId).toBe('700')
  })

  it('refuses an unknown font with close matches, and a missing weight', async () => {
    const r = await call(Q.CREATE_LIBRARY_TYPOGRAPHIES, { typographies: [{ name: 'T', fontFamily: 'Inter Display', fontSize: 16 }, { name: 'U', fontFamily: 'Roboto', fontWeight: 300, fontSize: 16 }] })
    expect(r.success).toBe(false)
    expect(r.message).toMatch(/Font "Inter Display" not found. Close matches: Inter/)
    expect(r.message).toMatch(/font "Roboto" has no 300 normal variant. It has: 400 normal/)
    expect(fake.typographiesRaw).toHaveLength(0)
  })

  it('modify-library-typography changes size and font', async () => {
    const id = (await call(Q.CREATE_LIBRARY_TYPOGRAPHIES, { typographies: [{ name: 'Body', fontFamily: 'Inter', fontSize: 16 }] })).payload.typographies[0].id
    const r = await call(Q.MODIFY_LIBRARY_TYPOGRAPHY, { typographyId: id, fontFamily: 'Roboto', fontSize: 18 })
    expect(r.payload.typography).toMatchObject({ fontFamily: 'Roboto', fontSize: '18' })
  })
})

describe('apply-typography (FR-3.6)', () => {
  it('applies to whole texts and ranges, refuses non-texts', async () => {
    const id = (await call(Q.CREATE_LIBRARY_TYPOGRAPHIES, { typographies: [{ name: 'Body', fontFamily: 'Inter', fontSize: 16 }] })).payload.typographies[0].id
    const t = fake.penpot.createText('Hello world')
    const rect = fake.penpot.createRectangle()
    const r = await call(Q.APPLY_TYPOGRAPHY, { typographyId: id, shapeIds: [t.id], ranges: [{ shapeId: t.id, start: 0, end: 5 }] })
    expect(r.success).toBe(true)
    expect(fake.record(t.id)).toMatchObject({ fontFamily: 'Inter', fontSize: '16' })
    expect(fake.record(t.id).rangeTypos).toEqual([{ start: 0, end: 5, id }])
    const bad = await call(Q.APPLY_TYPOGRAPHY, { typographyId: id, shapeIds: [rect.id] })
    expect(bad.message).toMatch(/is a rectangle, not a text/)
    const range = await call(Q.APPLY_TYPOGRAPHY, { typographyId: id, ranges: [{ shapeId: t.id, start: 3, end: 50 }] })
    expect(range.message).toMatch(/outside text/)
    expect((await call(Q.APPLY_TYPOGRAPHY, { typographyId: 'nope', shapeIds: [t.id] })).message).toMatch(/not found/)
  })

  it('reports a typography that Penpot did not apply (FR-1.8)', async () => {
    const id = (await call(Q.CREATE_LIBRARY_TYPOGRAPHIES, { typographies: [{ name: 'Body', fontFamily: 'Inter', fontSize: 16 }] })).payload.typographies[0].id
    const t = fake.penpot.createText('Hi')
    const typo = fake.penpot.library.local.typographies[0]
    const orig = typo.applyToText
    // a Penpot that ignores the call
    Object.defineProperty(fake.penpot.library.local, 'typographies', { get: () => [new Proxy(typo, { get: (o, k) => (k === 'applyToText' ? () => {} : k === 'id' ? id : o[k]) })] })
    const r = await call(Q.APPLY_TYPOGRAPHY, { typographyId: id, shapeIds: [t.id] })
    expect(r.success).toBe(false)
    expect(r.payload.readBack).toBe(true)
    expect(orig).toBeTypeOf('function')
  })
})

describe('library tools', () => {
  it('have short descriptions and valid schemas', () => {
    expect(toolsLibrary.map((t) => t.id)).toEqual(['get-available-libraries', 'connect-library', 'create-library-colors', 'modify-library-color', 'create-library-typographies', 'modify-library-typography', 'apply-typography'])
    for (const t of toolsLibrary) expect(t.description.length).toBeLessThan(600)
    expect(toolsLibrary[2].inputSchema.safeParse({ colors: [{ name: 'a', color: '#fff' }] }).success).toBe(true)
  })
})

describe('the open file listed as its own library (FR-3.2)', () => {
  // Penpot 2.20.2 can list the open file in library.connected.
  const selfEntry = { id: 'file-1', name: 'Local file', colors: [], typographies: [], components: [] }
  const other = { id: 'lib-other', name: 'Other', colors: [], typographies: [], components: [] }
  beforeEach(() => {
    fake = createFakePenpot10({
      connected: [selfEntry, other],
      availableLibraries: [{ id: 'file-1', name: 'Local file', numColors: 0, numComponents: 0, numTypographies: 0 }],
    })
    globalThis.penpot = fake.penpot
  })

  it('SRS-10 FR-3.2: connect-library refuses the open file\'s own id', async () => {
    expect(fake.penpot.library.local.id).toBe('file-1')
    const r = await call(Q.CONNECT_LIBRARY, { libraryId: 'file-1' })
    expect(r.success).toBe(false)
    expect(r.message).toMatch(/That is the open file itself.*get-library without libraryId/)
  })
  it('SRS-10 FR-3.2: get-available-libraries does not list the open file', async () => {
    const { libraries } = (await call(Q.GET_AVAILABLE_LIBRARIES, {})).payload
    expect(libraries.map((l) => l.id)).toEqual(['lib-other'])
  })
  it('SRS-10 FR-3.2: connectedLibraries leaves out the open file and keeps the others', () => {
    expect(connectedLibraries()).toEqual([other])
  })
})

describe('get-available-libraries (SRS-23 FR-2.10)', () => {
  // Real Penpot: availableLibraries() holds only what is not connected.
  it('SRS-23 FR-2.10 reports connected libraries as connected, also after connect-library', async () => {
    fake = createFakePenpot10({ availableLibraries: [{ id: 'lib-shared', name: 'Shared UI', numColors: 3, numComponents: 5, numTypographies: 2 }] })
    globalThis.penpot = fake.penpot
    const list = async (payload = {}) => (await call(Q.GET_AVAILABLE_LIBRARIES, payload)).payload.libraries
    expect(await list()).toEqual([{ id: 'lib-shared', name: 'Shared UI', connected: false, colors: 3, components: 5, typographies: 2 }])
    await call(Q.CONNECT_LIBRARY, { libraryId: 'lib-shared' })
    expect(await fake.penpot.library.availableLibraries()).toEqual([])
    expect(await list()).toEqual([{ id: 'lib-shared', name: 'Shared UI', connected: true, colors: 0, components: 0, typographies: 0 }])
    expect(await list({ namesOnly: true })).toEqual([{ id: 'lib-shared', name: 'Shared UI', connected: true }])
  })
})

describe('library names (FR-4.6)', () => {
  it('SRS-10 FR-4.6: a colour or typography name with a blank last part is refused and nothing is created', async () => {
    const c = await call(Q.CREATE_LIBRARY_COLORS, { colors: [{ name: 'Brand / ', color: '#000000' }] })
    expect(c.success).toBe(false)
    expect(c.message).toMatch(/a name is required/)
    const t = await call(Q.CREATE_LIBRARY_TYPOGRAPHIES, { typographies: [{ name: 'Text /', fontFamily: 'Inter', fontSize: 16 }] })
    expect(t.success).toBe(false)
    expect(t.message).toMatch(/a name is required/)
    expect(fake.colorsRaw).toHaveLength(0)
    expect(fake.typographiesRaw).toHaveLength(0)
  })
  it('SRS-10 FR-4.6: modify-library-color writes the name without outer spaces', async () => {
    const id = (await call(Q.CREATE_LIBRARY_COLORS, { colors: [{ name: 'A', color: '#111111' }] })).payload.colors[0].id
    const r = await call(Q.MODIFY_LIBRARY_COLOR, { colorId: id, name: '  B  ' })
    expect(r.success, r.message).toBe(true)
    expect(fake.colorsRaw[0].name).toBe('B')
  })
})
