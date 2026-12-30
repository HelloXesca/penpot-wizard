import { describe, expect, it } from 'vitest'
import { commonColour, inkBox } from '../checkSteps.js'

// A picture of w x h transparent pixels with some of them painted: { 'x,y': [r, g, b, a] }.
const picture = (width, height, painted = {}) => {
  const rgba = new Uint8ClampedArray(width * height * 4)
  for (const [at, colour] of Object.entries(painted)) {
    const [x, y] = at.split(',').map(Number)
    rgba.set(colour, (y * width + x) * 4)
  }
  return { rgba, width, height }
}

describe('SRS-15 L-1, L-6: inkBox', () => {
  it('SRS-15 L-6: gives the first and last painted pixel, the last one exclusive', () => {
    expect(inkBox(picture(6, 5, { '1,2': [0, 0, 0, 255], '4,3': [0, 0, 0, 255] }))).toEqual({ x0: 1, y0: 2, x1: 5, y1: 4 })
  })

  it('SRS-15 L-6: leaves out pixels below the alpha limit, and an empty picture has no box', () => {
    const p = picture(4, 4, { '0,0': [0, 0, 0, 20], '2,2': [0, 0, 0, 200] })
    expect(inkBox(p)).toEqual({ x0: 2, y0: 2, x1: 3, y1: 3 })
    expect(inkBox(p, 10)).toEqual({ x0: 0, y0: 0, x1: 3, y1: 3 })
    expect(inkBox(picture(3, 3))).toBeNull()
  })
})

describe('SRS-15 L-4: commonColour', () => {
  it('SRS-15 L-4: gives the most common opaque colour inside the box only', () => {
    const p = picture(4, 2, {
      '0,0': [255, 0, 0, 255], '1,0': [255, 0, 0, 255], '0,1': [255, 0, 0, 255], '1,1': [0, 0, 0, 255],
      '2,0': [0, 0, 255, 255], '3,0': [0, 0, 255, 255], '2,1': [0, 0, 255, 255], '3,1': [0, 0, 255, 255],
    })
    expect(commonColour(p, { x0: 0, y0: 0, x1: 2, y1: 2 })).toMatchObject({ r: 255, g: 0, b: 0 })
  })

  it('SRS-15 L-4: gives nothing when no pixel is opaque', () => {
    expect(commonColour(picture(2, 2), { x0: 0, y0: 0, x1: 2, y1: 2 })).toBeNull()
  })
})
