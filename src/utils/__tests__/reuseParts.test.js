// SRS-26 FR-1.4, FR-1.5: signatures and strong matches.
import { describe, it, expect } from 'vitest'
import { mainIndex, matchKey, partSignature, shapeIndex, strongMatch, weakMatch } from '../reuseParts'

const solid = (color) => [{ kind: 'solid', color, opacity: 1 }]
const label = (over = {}) => ({ type: 'text', fills: solid('#111111'), fontSize: 14, fontWeight: 400, characters: 'Buy', charCount: 3, ...over })
const icon = (pathSig) => ({ type: 'path', pathSig, fills: [] })
const part = (over = {}, kids = [icon('a'), label()]) => ({ type: 'board', width: 120, height: 40, borderRadius: 4, fills: solid('#ffffff'), children: kids, ...over })
const match = (a, b) => strongMatch(partSignature(a), partSignature(b))

describe('SRS-26 part signatures', () => {
  it('AC-7 (FR-1.5): same structure, size and look is a strong match', () => {
    expect(match(part(), part({ x: 300 }))).toBe(true)
    expect(match(part({ height: 41 }), part())).toBe(true)
  })

  it('AC-7: 1.5 px higher is not', () => {
    expect(match(part({ height: 41.5 }), part())).toBe(false)
  })

  it('AC-7: a wider part with another text is, with the same text it is not', () => {
    expect(match(part({ width: 150 }, [icon('a'), label({ characters: 'Buy now', charCount: 7 })]), part())).toBe(true)
    expect(match(part({ width: 150 }), part())).toBe(false)
  })

  it('AC-7: another colour, stroke, radius, font size or weight is not', () => {
    for (const other of [
      part({ fills: solid('#000000') }),
      part({ strokes: [{ color: '#000000', opacity: 1, width: 1 }] }),
      part({ borderRadius: 8 }),
      part({}, [icon('a'), label({ fontSize: 16 })]),
      part({}, [icon('a'), label({ fontWeight: 700 })]),
    ]) expect(match(other, part())).toBe(false)
  })

  it('AC-7: two icon buttons with different icons are not a strong match', () => {
    expect(match(part({}, [icon('b'), label()]), part())).toBe(false)
  })

  it('AC-7: a part of 61 layers, one without a child and one not read in full have no signature', () => {
    const many = (n) => part({}, Array.from({ length: n }, () => icon('a')))
    expect(partSignature(many(59))).not.toBeNull()
    expect(partSignature(many(60))).toBeNull()
    expect(partSignature(part({}, []))).toBeNull()
    expect(partSignature(part({ cut: 'time' }))).toBeNull()
  })

  it('AC-7 (FR-1.4): the order of the mains is kept, so this file comes before a library', () => {
    const signature = partSignature(part())
    const index = mainIndex([{ id: 'own', signature }, { id: 'lib', signature }, { id: 'big', signature: null }])
    expect(index.get(matchKey(signature)).map((m) => m.id)).toEqual(['own', 'lib'])
  })
})

describe('SRS-26 FR-1.5 gradients', () => {
  it('AC-7: parts with other gradient stops are not alike', () => {
    const node = (color) => ({ type: 'board', width: 10, height: 10, fills: [{ kind: 'gradient', grad: ['linear', [color]] }], children: [{ type: 'rectangle', fills: [] }] })
    expect(strongMatch(partSignature(node('#000000')), partSignature(node('#ff0000')))).toBe(false)
  })
})

describe('SRS-26 weak matches', () => {
  const named = (names, over = {}, kids) => part({ name: names[0], ...over }, kids ?? [{ ...icon('a'), name: names[1] }, { ...label(), name: names[2] }])
  const main = partSignature(named(['Card', 'Icon', 'Label']))
  const weak = (p) => weakMatch(partSignature(p), main)
  const dark = { fills: solid('#000000') }

  it('AC-7 (FR-1.5): another look with equal names is weak, with other names and under 4 layers it is not', () => {
    expect(weak(named(['Card', 'Icon', 'Label'], dark))).toBe(true)
    expect(weak(named(['Box', 'Icon', 'Label'], dark))).toBe(false)
    expect(weak(part(dark, [icon('b'), label()]))).toBe(false)
  })

  it('AC-7: four layers need no equal names', () => {
    const big = (name, over) => partSignature(part({ name, ...over }, [icon('a'), label(), icon('c')]))
    expect(weakMatch(big('a', dark), big('b'))).toBe(true)
  })

  it('AC-7: a size off by 10% is weak, 10.5% is not, in width and in height', () => {
    expect(weak(named(['Card', 'Icon', 'Label'], { width: 132, height: 44 }))).toBe(true)
    expect(weak(named(['Card', 'Icon', 'Label'], { ...dark, width: 132.6 }))).toBe(false)
    expect(weak(named(['Card', 'Icon', 'Label'], { ...dark, height: 35.8 }))).toBe(false)
  })

  it('AC-7: a strong match is not weak, and two icon buttons with other icons are weak', () => {
    expect(weak(named(['Card', 'Icon', 'Label']))).toBe(false)
    const other = named(['Card', 'Icon', 'Label'], {}, [{ ...icon('b'), name: 'Icon' }, { ...label(), name: 'Label' }])
    expect(weak(other)).toBe(true)
    expect(strongMatch(partSignature(other), main)).toBe(false)
  })

  it('AC-7 (FR-1.4): the shape index keeps the order of the mains', () => {
    const index = shapeIndex([{ id: 'own', signature: main }, { id: 'lib', signature: main }, { id: 'none', signature: null }])
    expect(index.get(main.shape).map((m) => m.id)).toEqual(['own', 'lib'])
  })
})

describe('SRS-26 FR-1.5 weak matches of drawings', () => {
  const clear = [{ kind: 'solid', color: '#000000', opacity: 0 }]
  const layer = (type, name, over = {}) => ({ type, fills: solid('#000000'), name, ...over })
  const path = (sig) => layer('path', 'p', { pathSig: sig })
  const drawingOf = (kids, over = {}) => ({ type: 'group', width: 24, height: 24, name: 'icon', children: kids, ...over })
  const weak = (a, b) => weakMatch(partSignature(a), partSignature({ ...b, width: 26 }))

  it.each(['ellipse', 'rectangle'])('a %s and paths: only with equal paths', (type) => {
    const icon = (sig) => drawingOf([layer(type, 'c'), path(sig), path('x'), path('y')])
    expect(weak(icon('plus'), icon('alert'))).toBe(false)
    expect(weak(icon('plus'), icon('plus'))).toBe(true)
  })

  it('paths only: only with equal paths', () => {
    const icon = (sig) => drawingOf([path(sig), path('x'), path('y')])
    expect(weak(icon('a'), icon('b'))).toBe(false)
    expect(weak(icon('a'), icon('a'))).toBe(true)
  })

  it('no path (circles, rectangles, a chart, dots): none', () => {
    const dots = (type) => drawingOf([1, 2, 3].map((i) => layer(type, `d${i}`)))
    expect(weak(dots('ellipse'), dots('ellipse'))).toBe(false)
    expect(weak(dots('rectangle'), dots('rectangle'))).toBe(false)
  })

  it('a clear bounding rectangle, a clear frame and nested groups change nothing; an svg-raw layer is not read', () => {
    const icon = (sig) => drawingOf([layer('rectangle', 'bounds', { fills: clear }), drawingOf([path(sig), path('x')])], { type: 'board', fills: clear })
    expect(weak(icon('a'), icon('b'))).toBe(false)
    expect(weak(icon('a'), icon('a'))).toBe(true)
    const raw = drawingOf([path('a'), layer('svg-raw', 's', { pathSig: 'same' }), path('x')])
    expect(weak(raw, raw)).toBe(false)
  })

  it('an icon button with a painted background, a text, an image or a copy is no drawing', () => {
    const icon = (sig) => drawingOf([path(sig), path('x'), path('y')])
    const button = (sig) => drawingOf([icon(sig)], { type: 'board', fills: solid('#ffffff') })
    expect(weak(button('a'), button('b'))).toBe(true)
    for (const extra of [layer('text', 't', { characters: 'A', charCount: 1 }), layer('image', 'i'), layer('ellipse', 'c', { component: 'copy' })]) {
      const mixed = (sig) => drawingOf([path(sig), path('x'), extra])
      expect(weak(mixed('a'), mixed('b'))).toBe(true)
    }
  })
})
