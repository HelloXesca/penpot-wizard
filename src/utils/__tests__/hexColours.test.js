// SRS-31 FR-31.1: the matching rules, with the examples of specs/lean/srs31.
import { describe, it, expect } from 'vitest'
import { findHexColours } from '../hexColours'

const found = (text, options) => findHexColours(text, options).map((c) => c.hex)

describe('SRS-31 AC-31.1 to AC-31.3: findHexColours', () => {
  it('SRS-31 AC-31.1: finds the 15 codes of the message, in order', () => {
    const text = `Warm Gel: #FFB3C7, #FFD59A, #FFF3D6, #BFE7FF, #6B6B6B
Candy Volume: #FF7AD9, #8A7CFF, #6BE3FF, #FFE58F, #1F1F1F
Soft Clay: #EAC7B2, #F5E8D8, #C7D3C2, #A7C4E0, #3B3B3B`
    expect(found(text)).toEqual([
      'FFB3C7', 'FFD59A', 'FFF3D6', 'BFE7FF', '6B6B6B',
      'FF7AD9', '8A7CFF', '6BE3FF', 'FFE58F', '1F1F1F',
      'EAC7B2', 'F5E8D8', 'C7D3C2', 'A7C4E0', '3B3B3B',
    ])
  })

  it('SRS-31 AC-31.2: finds 3, 4, 6 and 8 digits next to punctuation', () => {
    expect(found('(#fff) #000000. #FFB3C780 #f0a8')).toEqual(['fff', '000000', 'FFB3C780', 'f0a8'])
    expect(found('#333', { code: true })).toEqual(['333'])
  })

  it('SRS-31 AC-31.3: finds nothing in issue numbers, wrong lengths and words', () => {
    expect(found('issue #123, order #12345678, PR #4021')).toEqual([])
    expect(found('#FFB3C #FFB3C7A #add-button page#abc /#abc &#abc ##abc #abc_d #ggg #')).toEqual([])
    expect(found('a_#abc')).toEqual([])
  })

  it('SRS-31 AC-31.3: judges the neighbours outside the text', () => {
    expect(found('#abc', { prev: 'x' })).toEqual([])
    expect(found('#abc', { next: 'y' })).toEqual([])
    expect(found('#abc', { prev: '(', next: ')' })).toEqual(['abc'])
    expect(found('a#abc', { prev: ' ' })).toEqual([])
  })

  it('SRS-31 FR-31.1.2: only ASCII letters block a code', () => {
    expect(found('é#abc')).toEqual(['abc'])
  })

  it('SRS-31 FR-31.2.1: gives the position of the #', () => {
    expect(findHexColours('a #fff b #000000')).toEqual([{ index: 2, hex: 'fff' }, { index: 9, hex: '000000' }])
  })

  it('SRS-31 NFR-31.4: scans 20,000 characters with 200 codes in under 10 ms', () => {
    const text = 'Use #FFB3C7 here. '.padEnd(100, 'lorem ipsum ').repeat(200)
    expect(text).toHaveLength(20000)
    expect(findHexColours(text)).toHaveLength(200)
    const times = Array.from({ length: 30 }, () => {
      const start = performance.now()
      findHexColours(text)
      return performance.now() - start
    })
    expect(Math.min(...times)).toBeLessThan(10)
  })
})
