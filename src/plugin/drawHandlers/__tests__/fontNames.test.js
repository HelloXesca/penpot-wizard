// SRS-10 FR-1.6, FR-6.3 (part 6.33): a font is looked up by its whole name, whatever its case.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createFakePenpot10 } from '../../api10/testing/fakePenpot10'
import { setParamsToShape } from '../helpers'
import { handleModifyTextRange } from '../shapeHandlers'
import { findFont } from '../../api10/library'

let fake
beforeEach(() => {
  fake = createFakePenpot10()
  globalThis.penpot = fake.penpot
})
afterEach(() => {
  delete globalThis.penpot
})

const write = (params) => {
  const text = fake.penpot.createText('Hi')
  setParamsToShape(text, params)
  return text
}

describe('font names', () => {
  it('a missing weight of "Inter" names Inter and its own weights, not Inter Tight', () => {
    expect(() => write({ fontFamily: 'Inter', fontWeight: '450' })).toThrow(/^Font "Inter" has no 450 normal variant\. Available: 400 normal.*700 /)
    expect(() => write({ fontFamily: 'inter', fontWeight: '450' })).toThrow(/^Font "Inter" /)
  })

  it('"inter" gives Inter', () => {
    expect(write({ fontFamily: 'inter' }).fontFamily).toBe('Inter')
    const heavy = write({ fontFamily: 'inter', fontWeight: '500' })
    expect([heavy.fontFamily, heavy.fontVariantId]).toEqual(['Inter', '500'])
  })

  it('"Inter" 500 is as before', () => {
    const heavy = write({ fontFamily: 'Inter', fontWeight: '500' })
    expect([heavy.fontFamily, heavy.fontVariantId]).toEqual(['Inter', '500'])
  })

  it('an unknown font is written as typed, as before', () => {
    expect(write({ fontFamily: 'Nope Sans' }).fontFamily).toBe('Nope Sans')
  })
})

describe('two fonts of one name', () => {
  const inter = { name: 'Inter', fontId: 'gfont-inter' }
  const upper = { name: 'INTER', fontId: 'custom-1' }
  it.each([[[inter, upper]], [[upper, inter]]])('the exact name first, then any case (%#)', (list) => {
    const has = (n) => list.filter((f) => f.name.toLowerCase().includes(n.toLowerCase()))
    globalThis.penpot = { fonts: { all: list, findAllByName: has, findByName: (n) => has(n)[0] ?? null } }
    expect(findFont('Inter')).toBe(inter)
    expect(findFont('INTER')).toBe(upper)
    expect(findFont('inter')).toBe(list[0])
  })
})

describe('modify-text-range, and a font given by id', () => {
  it('writes the font\'s own name and reads that back', () => {
    const shape = { id: 't', type: 'text', characters: 'Hello', fontFamily: 'Roboto' }
    shape.getRange = () => new Proxy({}, { set: (_, k, v) => { shape[k] = v; return true } })
    globalThis.penpot = { fonts: fake.penpot.fonts, currentPage: { getShapeById: () => shape } }
    const r = handleModifyTextRange({ shapeId: 't', start: 0, end: 2, props: { fontFamily: 'inter' } })
    expect(r.success, r.message).toBe(true)
    expect(shape.fontFamily).toBe('Inter')
  })

  it('a font read back in Penpot\'s short form is applied, another font is not', () => {
    const source = { name: 'Source Sans Pro', fontId: 'sourcesanspro' }
    let takes = true
    const shape = { id: 't', type: 'text', characters: 'Hello', fontFamily: 'Roboto' }
    shape.getRange = () => new Proxy({}, { set: () => { if (takes) shape.fontFamily = 'sourcesanspro'; return true } })
    globalThis.penpot = {
      fonts: { all: [source], findAllByName: () => [source], findByName: () => source },
      currentPage: { getShapeById: () => shape },
    }
    const apply = () => handleModifyTextRange({ shapeId: 't', start: 0, end: 5, props: { fontFamily: 'Source Sans Pro' } })
    const r = apply()
    expect(r.success, r.message).toBe(true)
    takes = false
    shape.fontFamily = 'Roboto'
    expect(apply().success).toBe(false)
  })

  it('a weight is checked against the font of fontId, not the old font of the text', () => {
    const text = fake.penpot.createText('Hi')
    setParamsToShape(text, { fontFamily: 'Roboto' })
    text.fontId = 'gfont-roboto'
    setParamsToShape(text, { fontId: 'gfont-inter', fontWeight: '500' })
    expect([text.fontId, text.fontVariantId]).toEqual(['gfont-inter', '500'])
    expect(() => setParamsToShape(text, { fontId: 'gfont-roboto', fontWeight: '500' })).toThrow(/^Font "Roboto" has no 500/)
  })
})
