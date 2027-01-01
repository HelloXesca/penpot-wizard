// SRS-23 FR-1.10 and FR-1.2: the plugin read of the open file's assets, against the fake Penpot.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { handleReadProjectAssets, noteProjectWrite, setWriteNotifier, MAX_ITEMS_PER_PART } from '../projectAssets'
import { dispatchClientQuery } from '../dispatch'
import { createFakePenpot10 } from '../api10/testing/fakePenpot10'
import { ClientQueryType } from '../../types/types'

const saved = globalThis.penpot
afterEach(() => { globalThis.penpot = saved })

function fakeFile() {
  const fake = createFakePenpot10({ revn: () => 12 })
  globalThis.penpot = fake.penpot
  const lib = fake.penpot.library.local
  const make = (name) => {
    const board = fake.penpot.createBoard()
    board.name = name
    return lib.createComponent([board])
  }
  const single = make('Form / Date picker')
  single.annotation = 'Also called: calendar'
  const a = make('Button / S')
  const b = make('Button / M')
  a.transformInVariant()
  const raw = fake.components()
  // b joins the set of a, as Penpot's combine does
  const first = raw.find((c) => c.id === a.id)
  const second = raw.find((c) => c.id === b.id)
  second.variantSetId = first.variantSetId
  second.path = first.path
  second.variantProps = { ...first.variantProps }
  fake.variantSets()[0].componentIds.push(b.id)
  fake.colorsRaw.push({ id: 'col-1', name: 'Primary', path: 'Brand', color: '#ff0000', opacity: 1 })
  fake.colorsRaw.push({ id: 'col-2', name: 'Fade', path: '', gradient: { type: 'linear', stops: [{ color: '#000000', offset: 0 }] } })
  fake.typographiesRaw.push({ id: 'typo-1', name: 'H1', path: 'Heading', fontFamily: 'Inter', fontSize: '32' })
  fake.tokenSetsRaw.push({ id: 'set-1', name: 'light', active: true, tokens: [{ id: 'tok-1', name: 'color.a', type: 'color', value: '#fff' }] })
  return { fake, ids: [single.id, a.id, b.id] }
}

describe('SRS-23 FR-1.10: the plugin read', () => {
  it('SRS-23 FR-1.10: reads all four parts, each variant once', () => {
    const { fake, ids } = fakeFile()
    const out = handleReadProjectAssets({}, fake.penpot)
    expect(out.success).toBe(true)
    const { file, parts, truncated } = out.payload
    expect(file).toEqual({ id: 'file-1', name: 'Test file', revn: 12 })
    expect(parts.components.items.map((c) => c.id)).toEqual(ids)
    expect(parts.components.items[0]).toMatchObject({ path: 'Form', name: 'Date picker', note: 'Also called: calendar', set: null, props: null })
    expect(parts.components.items[1].set).toBe(parts.components.items[2].set)
    expect(parts.components.items[1].props).not.toBeNull()
    expect(parts.colors.items[0]).toEqual({ id: 'col-1', path: 'Brand', name: 'Primary', color: '#ff0000', opacity: 1, gradient: null, image: false })
    expect(parts.colors.items[1].gradient).toEqual({ type: 'linear', stops: [{ color: '#000000', opacity: 1, offset: 0 }] })
    expect(parts.typographies.items).toEqual([{ id: 'typo-1', path: 'Heading', name: 'H1', fontFamily: 'Inter', fontSize: '32', fontWeight: '', fontStyle: '', lineHeight: '', letterSpacing: '', textTransform: 'none' }])
    expect(parts.tokens.items).toEqual([{ set: 'light', id: 'tok-1', name: 'color.a', type: 'color', value: '#fff' }])
    expect(truncated).toEqual([])
    expect(() => structuredClone(out)).not.toThrow()
  })

  it('SRS-23 AC-8 (FR-1.2): the read writes nothing and the revision number stays', async () => {
    const { fake } = fakeFile()
    fake.calls.length = 0
    const begun = fake.history.begun
    const out = await dispatchClientQuery(ClientQueryType.READ_PROJECT_ASSETS, { fromPanel: true })
    expect(out.success).toBe(true)
    expect(fake.calls).toEqual([])
    expect(fake.history.begun).toBe(begun)
    expect(fake.penpot.currentFile.revn).toBe(12)
  })

  it('SRS-23 FR-1.10: a list Penpot does not give fails that part only', () => {
    const { fake } = fakeFile()
    const lib = fake.penpot.library.local
    const pp = { currentFile: fake.penpot.currentFile, library: { local: { components: lib.components, colors: null, typographies: lib.typographies, tokens: lib.tokens } } }
    const { parts } = handleReadProjectAssets({}, pp).payload
    expect(parts.colors.error).toMatch(/no list for colors/)
    expect(parts.components.items).toHaveLength(3)
    expect(parts.tokens.items).toHaveLength(1)
  })

  it('SRS-23 FR-1.10: mainInstance is never called', () => {
    const mainInstance = vi.fn()
    const c = { id: 'c', name: 'n', path: '', annotation: null, isVariant: () => false, mainInstance }
    const pp = { currentFile: { id: 'f', name: 'F', revn: 1 }, library: { local: { components: [c], colors: [], typographies: [], tokens: { sets: [] } } } }
    expect(handleReadProjectAssets({}, pp).payload.parts.components.items).toHaveLength(1)
    expect(mainInstance).not.toHaveBeenCalled()
  })

  it('SRS-23 FR-1.10: each part stops at 20,000 items and says so', () => {
    const many = (make) => Array.from({ length: MAX_ITEMS_PER_PART + 5 }, (_, i) => make(i))
    const pp = {
      currentFile: { id: 'f', name: 'F', revn: 1 },
      library: {
        local: {
          components: many((i) => ({ id: `c${i}` })),
          colors: many((i) => ({ id: `k${i}` })),
          typographies: [],
          tokens: { sets: [{ name: 's', tokens: many((i) => ({ id: `t${i}`, value: {} })) }] },
        },
      },
    }
    const { parts, truncated } = handleReadProjectAssets({}, pp).payload
    expect(truncated).toEqual(['components', 'colors', 'tokens'])
    expect(parts.components.items).toHaveLength(MAX_ITEMS_PER_PART)
    expect(parts.tokens.items[0].value).toBe('{}')
  })

  it('SRS-23 FR-1.10: with no file open the parts are empty', () => {
    const { parts, file } = handleReadProjectAssets({}, { currentFile: null }).payload
    expect(file.id).toBe('')
    expect(Object.values(parts).map((p) => p.items)).toEqual([[], [], [], []])
  })
})

describe('SRS-23 FR-1.10: one item that cannot be read does not lose its part', () => {
  const bad = (id) => ({ id, get name() { throw new Error('gone') }, get value() { throw new Error('gone') } })
  const comp = (id, extra = {}) => ({ id, name: id, path: '', annotation: null, isVariant: () => false, ...extra })
  const read = (local) =>
    handleReadProjectAssets({}, {
      currentFile: { id: 'f', name: 'F', revn: 1 },
      library: { local: { components: [], colors: [], typographies: [], tokens: { sets: [] }, ...local } },
    }).payload

  it.each([
    ['components', { components: [comp('a'), { ...comp('x'), get annotation() { throw new Error('gone') } }, comp('b')] }],
    ['colors', { colors: [{ id: 'a' }, bad('x'), { id: 'b' }] }],
    ['typographies', { typographies: [{ id: 'a' }, bad('x'), { id: 'b' }] }],
    ['tokens', { tokens: { sets: [{ name: 's', tokens: [{ id: 'a' }, bad('x'), { id: 'b' }] }, { name: 't', tokens: null }] } }],
  ])('SRS-23 FR-1.10: %s keeps the other items and is reported as read in part', (part, local) => {
    const { parts, truncated } = read(local)
    expect(parts[part].items.map((i) => i.id)).toEqual(['a', 'b'])
    expect(truncated).toEqual([part])
  })

  it('SRS-23 FR-1.10: a set without its variants keeps the component Penpot listed', () => {
    const head = comp('head', { isVariant: () => true, variants: { id: 'set', variantComponents: () => null }, variantProps: {} })
    const { parts, truncated } = read({ components: [head, comp('b')] })
    expect(parts.components.items.map((i) => i.id)).toEqual(['head', 'b'])
    expect(truncated).toEqual(['components'])
  })
})

describe('SRS-23 step 3: the revision check and the write signal', () => {
  it('SRS-23 FR-2.9 only: "revn" gives the file and its number, and reads no asset', () => {
    fakeFile()
    const local = vi.spyOn(globalThis.penpot.library, 'local', 'get')
    const out = handleReadProjectAssets({ only: 'revn' })
    expect(out.payload).toEqual({ file: expect.objectContaining({ revn: 12 }), writing: false })
    expect(local).not.toHaveBeenCalled()
  })

  it('SRS-23 FR-2.3 one message until the next index read; a connected library is always told', () => {
    fakeFile()
    const notify = vi.fn()
    setWriteNotifier(notify)
    noteProjectWrite()
    noteProjectWrite()
    handleReadProjectAssets({ only: 'revn' })
    noteProjectWrite()
    expect(notify).toHaveBeenCalledTimes(1)
    handleReadProjectAssets({})
    noteProjectWrite()
    expect(notify).toHaveBeenCalledTimes(2)
    noteProjectWrite(true)
    expect(notify.mock.lastCall).toEqual([true])
    setWriteNotifier(null)
    noteProjectWrite(true)
    expect(notify).toHaveBeenCalledTimes(3)
  })
})
