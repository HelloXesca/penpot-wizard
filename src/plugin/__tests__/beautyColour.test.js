import { describe, it, expect } from 'vitest'
import {
  blend, composite, contrast, contrastThreshold, hsvToRgb, hueAngle, isLargeText, nearestPassingColour,
  parseColour, passes, rgbToHsv, toHex,
} from '../colourMath'

const W = { r: 255, g: 255, b: 255 }
const K = { r: 0, g: 0, b: 0 }
const c = (hex) => parseColour(hex)

describe('SRS-15 AC-13 colour math', () => {
  it('black on white is 21 : 1; the 4.5 line sits between #767676 and #777777', () => {
    expect(contrast(K, W)).toBeCloseTo(21, 5)
    expect(contrast(W, K)).toBeCloseTo(21, 5)
    expect(contrast(c('#767676'), W)).toBeGreaterThanOrEqual(4.5)
    expect(passes(4.5, c('#767676'), W)).toBe(true)
    expect(contrast(c('#777777'), W)).toBeLessThan(4.5)
    expect(passes(4.5, c('#777777'), W)).toBe(false)
    expect(passes(3, c('#777777'), W)).toBe(true)
  })
  it('large text starts at 24 px, or 18.66 px in bold', () => {
    expect(isLargeText(24, 400)).toBe(true)
    expect(isLargeText(18.66, 700)).toBe(true)
    expect(isLargeText(18.6, 700)).toBe(false)
    expect(isLargeText(23.9, 400)).toBe(false)
    expect(contrastThreshold(24, 400)).toBe(3)
    expect(contrastThreshold(16, 400)).toBe(4.5)
  })
  it('blends in sRGB and composites layers bottom first', () => {
    expect(toHex(blend(W, 0.5, K))).toBe('#808080')
    // 50% red over 50% blue over white: blue first, then red
    const base = composite(W, [{ colour: { r: 0, g: 0, b: 255 }, alpha: 0.5 }, { colour: { r: 255, g: 0, b: 0 }, alpha: 0.5 }])
    expect(base.r).toBeCloseTo(191.25, 6)
    expect(base.g).toBeCloseTo(63.75, 6)
    expect(base.b).toBeCloseTo(127.5, 6)
  })
  it('round trips HSV for primaries and greys', () => {
    for (const hex of ['#ff0000', '#00ff00', '#0000ff', '#ffff00', '#00ffff', '#ff00ff', '#000000', '#808080', '#ffffff']) {
      expect(toHex(hsvToRgb(rgbToHsv(c(hex))))).toBe(hex)
    }
    expect(hueAngle(350, 10)).toBe(20)
    expect(hueAngle(0, 180)).toBe(180)
  })
  it('parses colours and rejects the rest', () => {
    expect(c('#ABC')).toEqual({ r: 170, g: 187, b: 204 })
    expect(c('336699')).toEqual({ r: 51, g: 102, b: 153 })
    for (const bad of ['red', '#12', null, 'mixed', undefined, 5]) expect(parseColour(bad)).toBeNull()
  })
  it('finds the nearest passing colour in the same hue', () => {
    const n = nearestPassingColour(c('#999999'), W, 4.5)
    expect(n.kind).toBe('same-hue')
    expect(passes(4.5, c(n.colour), W)).toBe(true)
    expect(c(n.colour).r).toBeLessThan(0x99)
    for (const [bg, hex] of [[W, '#3366ff'], [K, '#223355']]) {
      const blue = c(hex)
      const r = nearestPassingColour(blue, bg, 4.5)
      expect(passes(4.5, c(r.colour), bg)).toBe(true)
      const hsv = rgbToHsv(c(r.colour))
      if (hsv.v >= 0.2) {
        expect(hueAngle(hsv.h, rgbToHsv(blue).h)).toBeLessThanOrEqual(3)
        expect(Math.abs(hsv.s - rgbToHsv(blue).s)).toBeLessThanOrEqual(0.03)
      }
    }
    expect(passes(4.5, c(nearestPassingColour(c('#ffee00'), W, 4.5).colour), W)).toBe(true)
  })
  it('falls back to black or white when no value passes', () => {
    const grey = { r: 128, g: 128, b: 128 }
    const n = nearestPassingColour(c('#888888'), grey, 4.5, 0.3)
    expect(['black', 'white']).toContain(n.kind)
    const rb = contrast(blend(K, 0.3, grey), grey)
    const rw = contrast(blend(W, 0.3, grey), grey)
    expect(n.ratio).toBeCloseTo(Math.max(rb, rw), 6)
  })
})
