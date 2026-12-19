import { describe, it, expect } from 'vitest'
import { parseHex, toHex, hexToLab, deltaE2000, deltaEHex, mergePalette, proposeColorName, proposeColorNames } from '../colorMath'

describe('colour math (FR-4.2)', () => {
  it('parses #RGB and #RRGGBB, rejects the rest', () => {
    expect(parseHex('#fff')).toEqual({ r: 255, g: 255, b: 255 })
    expect(parseHex('1e66f5')).toEqual({ r: 30, g: 102, b: 245 })
    expect(parseHex('#12345')).toBe(null)
    expect(toHex({ r: 30, g: 102, b: 245 })).toBe('#1E66F5')
  })

  it('matches the CIEDE2000 reference values (Sharma et al. test data)', () => {
    expect(deltaE2000({ L: 50, a: 2.6772, b: -79.7751 }, { L: 50, a: 0, b: -82.7485 })).toBeCloseTo(2.0425, 4)
    expect(deltaE2000({ L: 50, a: 0, b: 0 }, { L: 50, a: -1, b: 2 })).toBeCloseTo(2.3669, 4)
    expect(deltaE2000({ L: 50, a: -1.3802, b: -84.2814 }, { L: 50, a: 0, b: -82.7485 })).toBeCloseTo(1.0, 4)
    expect(deltaE2000({ L: 2.0776, a: 0.0795, b: -1.135 }, { L: 0.9033, a: -0.0636, b: -0.5514 })).toBeCloseTo(0.9082, 4)
  })

  it('white is L 100 and equal colours differ by 0', () => {
    expect(hexToLab('#FFFFFF').L).toBeCloseTo(100, 2)
    expect(deltaEHex('#1E66F5', '#1e66f5')).toBe(0)
    expect(deltaEHex('#1E66F5', 'nope')).toBe(Infinity)
  })

  it('merges near-identical colours into the most used one', () => {
    const merged = mergePalette([
      { color: '#1E66F5', uses: 3, shapeIds: ['a'] },
      { color: '#1E66F6', uses: 5, shapeIds: ['b'] },
      { color: '#E5484D', uses: 1, shapeIds: ['c'] },
    ], 2)
    expect(merged).toHaveLength(2)
    expect(merged[0]).toMatchObject({ color: '#1E66F6', uses: 8, merged: ['#1E66F5'] })
    expect(merged[0].shapeIds.sort()).toEqual(['a', 'b'])
    expect(mergePalette([{ color: '#1E66F5', uses: 1, shapeIds: [] }, { color: '#1E66F6', uses: 1, shapeIds: [] }], 0)).toHaveLength(2)
  })

  it('proposes token-style names, unique', () => {
    expect(proposeColorName('#FFFFFF')).toBe('neutral.50')
    expect(proposeColorName('#111111')).toBe('neutral.900')
    expect(proposeColorName('#1E66F5')).toMatch(/^blue\.\d00$/)
    expect(proposeColorName('#E5484D')).toMatch(/^red\./)
    expect(proposeColorNames(['#FFFFFF', '#FEFEFE'])).toEqual(['neutral.50', 'neutral.50-2'])
  })
})
