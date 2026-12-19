import { describe, it, expect } from 'vitest'
import { analyseBoard, analysePng, createBoardAnalyser, RANGES } from '../boardAnalysis'
import { ClientQueryType } from '../../types/types'

const px = (w, h, fn) => {
  const data = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const [r, g, b, a = 255] = fn(x, y)
      data.set([r, g, b, a], (y * w + x) * 4)
    }
  }
  return { data, width: w, height: h }
}
const WHITE = [255, 255, 255]
const BLACK = [0, 0, 0]
const check = (r, id) => r.checks.find((c) => c.id === id)

describe('SRS-15 AC-15 board analysis', () => {
  it('a white 4 x 4 board: no balance, no colour, one palette colour; whitespace above 0.7 is outside the range', () => {
    const r = analyseBoard(px(4, 4, () => WHITE))
    // all 16 pixels are in one bin: background #ffffff, every pixel within 28 of it, no luminance difference, no edges
    expect(r).toMatchObject({ background: '#ffffff', whitespace: 1, balance: { x: 0, y: 0 }, colourfulness: 0, complexity: 0, contrast: 1, harmony: { hues: [], worst: 0, pair: null }, step: 1, pixels: 16 })
    expect(r.palette).toEqual([{ color: '#ffffff', share: 1 }])
    expect(check(r, 'whitespace').ok).toBe(false)
    expect(check(r, 'contrast').ok).toBe(false)
  })
  it('left half black, right half white: background is the lowest bin, balance +0.25, complexity 0.5', () => {
    // bins tie at 4 pixels... 8 pixels, 4 each; the lowest bin (black) is the background. weights: white pixels, L diff 1,
    // at x centres 2.5/4 and 3.5/4 -> mean 0.75 -> +0.25; y centres 0.25 and 0.75 -> 0. Sobel: columns 1 and 2 give 4/4 = 1 > 0.35.
    const r = analyseBoard(px(4, 2, (x) => (x < 2 ? BLACK : WHITE)))
    expect(r.background).toBe('#000000')
    expect(r).toMatchObject({ whitespace: 0.5, balance: { x: 0.25, y: 0 }, colourfulness: 0, complexity: 0.5, contrast: 21 })
    expect(r.palette).toEqual([{ color: '#000000', share: 0.5 }, { color: '#ffffff', share: 0.5 }])
    expect(check(r, 'balance').ok).toBe(false)
    expect(check(r, 'contrast').ok).toBe(true)
  })
  it('pure red and pure blue: colourfulness 272.62 and a triadic pair', () => {
    // rg: 255, 0 -> mean 127.5, sd 127.5; yb: 127.5, -255 -> mean -63.75, sd 191.25
    // sqrt(127.5^2 + 191.25^2) = 229.854; 0.3 * sqrt(127.5^2 + 63.75^2) = 42.765
    const r = analyseBoard(px(2, 1, (x) => (x ? [0, 0, 255] : [255, 0, 0])))
    expect(r.colourfulness).toBeCloseTo(272.62, 1)
    expect(r.harmony).toMatchObject({ hues: [0, 240], worst: 0 })
    expect(r.palette).toHaveLength(2)
    expect(check(r, 'colourfulness').ok).toBe(false)
    expect(check(r, 'harmony').ok).toBe(true)
  })
  it('1 percent is not above 1 percent', () => {
    const r = analyseBoard(px(10, 10, (x, y) => (x === 3 && y === 3 ? [255, 0, 0] : WHITE)))
    expect(r.palette).toHaveLength(1)
  })
  it('blends transparent pixels over the backdrop', () => {
    const r = analyseBoard(px(4, 4, () => [0, 0, 0, 0]), { backdrop: '#e8e9ea' })
    expect(r.background).toBe('#e8e9ea')
    expect(r.whitespace).toBe(1)
  })
  it('throws on a wrong length and decodes through an injected decode', async () => {
    expect(() => analyseBoard({ data: new Uint8Array(7), width: 2, height: 1 })).toThrow('Bad image data')
    const seen = []
    const r = await analysePng({ 0: 1, 1: 2 }, { decode: async (bytes) => { seen.push(bytes); return px(2, 2, () => WHITE) } })
    expect(r.background).toBe('#ffffff')
    expect(seen[0]).toBeInstanceOf(Uint8Array)
    expect([...seen[0]]).toEqual([1, 2])
  })
  it('a 1024 x 768 picture is sampled every second pixel and takes under a second', () => {
    const big = px(1024, 768, (x, y) => [(x * 7) % 256, (y * 3) % 256, (x + y) % 256])
    const t0 = Date.now()
    const r = analyseBoard(big)
    expect(Date.now() - t0).toBeLessThan(1000)
    expect(r.step).toBe(2)
    expect(r.pixels).toBe(1024 * 768)
  })
  it('shows pale text on a gradient in the contrast number (FR-18.3)', () => {
    const pale = px(64, 32, (x, y) => (y >= 12 && y < 20 && x >= 8 && x < 56 ? [200, 200, 200] : [255 - x, 255 - x, 255]))
    const r = analyseBoard(pale)
    expect(r.contrast).toBeLessThan(4.5)
    expect(check(r, 'contrast').ok).toBe(false)
    expect(Object.keys(RANGES)).toHaveLength(6)
  })
})

describe('SRS-15 AC-15 board analyser adapter (FR-18.4)', () => {
  it('exports the unit with RENDER_PREVIEW at 1024 and returns the store shape', async () => {
    const calls = []
    const send = async (type, payload) => { calls.push([type, payload]); return { success: true, payload: { data: new Uint8Array([1, 2, 3]) } } }
    const analyse = createBoardAnalyser({ send, decode: async () => px(4, 4, () => WHITE) })
    const r = await analyse({ id: 'u1', name: 'Home', role: 'screen' })
    expect(calls).toEqual([[ClientQueryType.RENDER_PREVIEW, { shapeId: 'u1', maxSize: 1024, fromPanel: true }]])
    expect(r.values.map((v) => v.id)).toEqual(['whitespace', 'balance', 'colourfulness', 'complexity', 'harmony', 'contrast'])
    for (const v of r.values) expect(v).toEqual({ id: v.id, label: expect.any(String), value: expect.any(Number), range: expect.any(String), ok: expect.any(Boolean) })
    expect(r.values.find((v) => v.id === 'whitespace')).toMatchObject({ range: '0.25 to 0.7', value: 1, ok: false })
    expect(r.values.find((v) => v.id === 'balance').range).toBe('at most 0.05')
    expect(r.note).toContain('4 x 4')
  })
  it('rejects when the export fails', async () => {
    const analyse = createBoardAnalyser({ send: async () => ({ success: false, payload: { error: 'no export' } }) })
    await expect(analyse({ id: 'u1', name: 'Home' })).rejects.toThrow('no export')
  })
})

describe('SRS-15 AC-15 analyser on a page', () => {
  it('refuses the page root with a clear error', async () => {
    const analyse = createBoardAnalyser({ send: async () => ({ success: true, payload: { data: new Uint8Array(1) } }) })
    await expect(analyse({ id: 'p', name: 'Page', role: 'page' })).rejects.toThrow('Analyse works on boards and groups, not on the page')
  })
})
