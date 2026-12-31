// SRS-23 FR-2.8, D-11 (AC-17): the check of the connected libraries, inside Penpot.
import { describe, it, expect, vi } from 'vitest'
import { handleLibraryCheck, hashOf, MAX_REPLY_CHARS } from '../projectLibraries.js'
import { readLibraryParts } from '../projectAssets.js'

const component = (extra = {}) => ({
  id: 'c1', path: 'Form', name: 'Button', annotation: 'note', isVariant: () => true,
  variants: { id: 'set1', variantComponents: () => [] }, variantProps: { Size: 'S' }, ...extra,
})
const items = () => ({
  components: [component()],
  colors: [{ id: 'k1', path: '', name: 'Accent', color: '#ff0000', opacity: 1, gradient: { type: 'linear', stops: [{ color: '#000000', opacity: 1, offset: 0 }] } }],
  typographies: [{ id: 't1', path: '', name: 'H1', fontFamily: 'Inter', fontSize: '32' }],
  tokens: { sets: [{ name: 'light', tokens: [{ id: 'o1', name: 'space', type: 'number', value: '4' }] }] },
})
const library = (id, name = `Lib ${id}`, content = items()) => ({ id, name, ...content })
const penpot = (connected) => ({ currentFile: { id: 'file', name: 'F', revn: 3 }, library: { local: { id: 'file' }, connected } })
const check = async (connected, known) => (await handleLibraryCheck({ known }, penpot(connected))).payload

describe('SRS-23 FR-2.8: the hash', () => {
  const read = (lib) => ({ name: lib.name, ...readLibraryParts(lib) })
  it('SRS-23 FR-2.8 every field of every item that is read changes the hash', () => {
    const base = read(library('l'))
    const hash = hashOf(base).hash
    let fields = 0
    for (const [part, { items: list }] of Object.entries(base.parts)) {
      expect(list.length, part).toBeGreaterThan(0)
      for (const key of Object.keys(list[0])) {
        const changed = structuredClone(base)
        changed.parts[part].items[0][key] = `${JSON.stringify(list[0][key])}!`
        expect(hashOf(changed).hash, `${part}.${key}`).not.toBe(hash)
        fields += 1
      }
    }
    expect(fields).toBeGreaterThan(20)
    expect(hashOf({ ...base, name: 'other' }).hash).not.toBe(hash)
  })

  it.each([
    ['a renamed component', (l) => { l.components[0] = component({ name: 'Btn' }) }],
    ['an edited note', (l) => { l.components[0] = component({ annotation: 'new' }) }],
    ['a changed colour', (l) => { l.colors[0].color = '#00ff00' }],
    ['a changed token', (l) => { l.tokens.sets[0].tokens[0].value = '8' }],
  ])('SRS-23 AC-17(3) %s is sent again', async (_name, change) => {
    const lib = library('l')
    const first = await check([lib])
    const known = { l: first.libraries.l.source.hash }
    expect((await check([lib], known)).libraries.l).toEqual({ same: true })
    change(lib)
    expect((await check([lib], known)).libraries.l.source.hash).not.toBe(known.l)
  })
})

describe('SRS-23 FR-2.8: the check', () => {
  it('SRS-23 FR-2.8 the open file in the connected list is skipped', async () => {
    const own = library('file')
    const out = await check([own, library('l')])
    expect(out.connected).toEqual([{ id: 'l', name: 'Lib l' }])
    expect(Object.keys(out.libraries)).toEqual(['l'])
    expect(out.file).toEqual({ id: 'file', name: 'F', revn: 3 })
  })

  it('SRS-23 FR-2.8 a failing part or library does not stop the others', async () => {
    const bad = { ...library('b'), get colors() { throw new Error('no colours') } }
    const worse = { id: 'w', name: 'W', get components() { throw new Error('gone') } }
    Object.defineProperty(worse, 'colors', { value: [] })
    const out = await check([bad, worse, library('l')])
    expect(out.libraries.b.source.parts.colors).toEqual({ error: 'no colours' })
    expect(out.libraries.w.source.parts.components).toEqual({ error: 'gone' })
    expect(out.libraries.l.source.parts.colors.items).toHaveLength(1)
  })

  it.each([
    ['null', penpot(null)],
    ['undefined', penpot(undefined)],
    ['throwing', { currentFile: {}, library: { local: { id: 'file' }, get connected() { throw new Error('no') } } }],
    ['without the id of the open file', { currentFile: {}, library: { local: {}, connected: [] } }],
  ])('SRS-23 FR-2.8 a connected list that is %s is a failed check, not no libraries', async (_name, pp) => {
    expect((await handleLibraryCheck({}, pp)).success).toBe(false)
  })

  it('SRS-23 FR-2.8 main shapes are never asked for', async () => {
    const mainInstance = vi.fn()
    await check([library('l', 'L', { ...items(), components: [component({ mainInstance })] })])
    expect(mainInstance).not.toHaveBeenCalled()
  })

  it('SRS-23 FR-2.8 a reply over the size limit leaves the rest for later, and the known ones are still answered', async () => {
    const big = (id) => library(id, id, { ...items(), components: [component({ annotation: 'x'.repeat(MAX_REPLY_CHARS) })] })
    const out = await check([big('a'), big('b')])
    expect(out.libraries.a.source).toBeDefined()
    expect(out.libraries.b).toEqual({ later: true })
    const next = await check([big('a'), big('b')], { a: out.libraries.a.source.hash })
    expect(next.libraries.a).toEqual({ same: true })
    expect(next.libraries.b.source).toBeDefined()
  })
})
