// SRS-10 FR-1.6, FR-6.3 (part 6.33): a font is looked up by its whole name, whatever its case.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createFakePenpot10 } from '../../api10/testing/fakePenpot10'
import { setParamsToShape } from '../helpers'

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
