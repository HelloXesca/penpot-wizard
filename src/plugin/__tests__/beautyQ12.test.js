// SRS-28 rule Q-12, text on the card's edge: detection (AC-4), exemptions (AC-5) and the fix (AC-6).
import { describe, it, expect } from 'vitest'
import { board, group, page, rect, rng, solid, text } from './beautyFixtures'
import { G, W, applyFix28, keyset, lint, randomTextCard, scr } from './srs28Fixtures'

const q12 = (tree, opts) => lint(tree, ['Q-12'], opts)
const sidesOf = (f) => f.measured.sides.join('+')
const one = (tree) => {
  const found = q12(tree)
  expect(found).toHaveLength(1)
  return found[0]
}
const OTHER = ['Q-2', 'Q-5', 'Q-6', 'Q-11']
/** FR-5.4: with the fix applied Q-12 is gone on that surface and Q-2, Q-5, Q-6 and Q-11 report nothing new. */
const fixHolds = (tree, f) => {
  const after = applyFix28(tree, f.fix)
  expect(q12(after).filter((g) => g.container.id === f.container.id)).toEqual([])
  const before = keyset(lint(tree, OTHER))
  expect([...keyset(lint(after, OTHER))].filter((k) => !before.has(k))).toEqual([])
}
const T = (id, x, y, w, h = 20, extra = {}) => text(id, x, y, w, h, { characters: id, ...extra })
/** A grey card `K` at (100, 100), 300 x 200. */
const K = (kids, extra = {}) => scr([board('K', 100, 100, 300, 200, kids, { name: 'Card', fills: [solid(G)], ...extra })])
const inside = () => [T('a', 116, 116, 100), T('b', 116, 148, 150)]
const atLeft = () => [T('Title', 100, 116, 100), T('Body', 100, 148, 150)]

describe('SRS-28 AC-4 Q-12 detection', () => {
  it('SRS-28 AC-4 FR-4.1 FR-4.5 two texts at the left edge: one warning that lists both', () => {
    const f = one(K(atLeft()))
    expect(f).toMatchObject({ rule: 'Q-12', level: 'warning', container: { id: 'K' }, limit: 8 })
    expect(f.shapes.map((s) => s.id)).toEqual(['Title', 'Body'])
    expect(f.message).toBe('2 texts touch the left edge of "Card": "Title" and "Body"')
    expect(f.measured).toEqual({ kind: 'flush', sides: ['left'], texts: 2, lo: 8, margin: 16 })
  })

  it('SRS-28 AC-4 FR-4.2 the other edges', () => {
    expect(sidesOf(one(K([T('a', 116, 100, 100), T('b', 116, 132, 150)])))).toBe('top')
    const corner = one(K([T('a', 100, 100, 100), T('b', 100, 132, 150)]))
    expect(sidesOf(corner)).toBe('left+top')
    expect(corner.message).toContain('left and top edges of "Card"')
    const price = one(K([T('Price', 300, 116, 100, 20, { align: 'right' }), T('b', 116, 148, 150)]))
    expect([sidesOf(price), price.message]).toEqual(['right', '"Price" touches the right edge of "Card"'])
    expect(sidesOf(one(K([T('a', 116, 116, 100), T('b', 116, 280, 150)])))).toBe('bottom')
  })

  it('SRS-28 AC-4 FR-4.1 the surface: a sibling rectangle, the card through an unframed wrapper, a button', () => {
    const flat = one(scr([rect('bg', 100, 100, 300, 200, { name: 'Card bg', fills: [solid(G)] }), T('a', 100, 116, 100), T('b', 116, 148, 150)]))
    expect(flat.container.id).toBe('bg')
    const wrapped = one(K([board('w', 100, 116, 200, 60, atLeft(), { name: 'Stack', fills: [], opaque: false, clip: false }), rect('o', 316, 250, 20, 20)]))
    expect(wrapped.container.id).toBe('K')
    const button = one(scr([board('btn', 100, 100, 120, 40, [T('Buy', 100, 110, 60)], { name: 'Button', fills: [solid('#1f6fd1')] })]))
    expect([sidesOf(button), button.measured.margin]).toEqual(['left', 8])
  })

  it('SRS-28 AC-4 FR-4.2 one distance, one rule: Q-12 on the edge, Q-2 near it, Q-6 outside', () => {
    const at = (d, extra) => lint(K([T('a', 100 + d, 116, 100, 20, extra), T('b', 116, 148, 150)]), ['Q-12', 'Q-2', 'Q-6']).map((f) => f.rule)
    expect(at(0)).toEqual(['Q-12'])
    expect(at(0.05)).toEqual(['Q-12'])
    expect(at(0.25)).toEqual(['Q-2'])
    expect(at(4)).toEqual(['Q-2'])
    expect(at(-0.06, { textBounds: { x: 99.94, y: 116, width: 90, height: 20 } })).toEqual(['Q-6'])
    expect(at(16)).toEqual([])
  })

  it('SRS-28 AC-4 FR-4.2 a wrapping paragraph is reported on the right only when its measured lines end near the edge', () => {
    const para = (textBounds) => K([T('p', 116, 116, 284, 40, { growType: 'fixed', textBounds })])
    expect(sidesOf(one(para({ x: 116, y: 116, width: 280, height: 40 })))).toBe('right')
    expect(q12(para({ x: 116, y: 116, width: 200, height: 40 }))).toEqual([])
    expect(q12(para(null))).toEqual([])
  })
})

describe('SRS-28 AC-5 Q-12 exemptions', () => {
  const quiet = (tree) => expect(q12(tree)).toEqual([])
  const white = (extra) => scr([board('K', 100, 100, 300, 200, [T('a', 100, 116, 100), T('b', 116, 148, 150)], { name: 'Card', fills: [solid(W)], ...extra })])

  it('SRS-28 AC-5 FR-4.2 a free end of a line', () => {
    quiet(K([T('a', 300, 116, 100), T('b', 116, 148, 150)]))
    quiet(K([T('a', 100, 116, 300, 20, { align: 'center', growType: 'fixed' }), T('b', 116, 148, 150)]))
  })

  it('SRS-28 AC-5 FR-4.3 an edge that is not seen', () => {
    quiet(white())
    expect(q12(white({ strokes: [{ color: '#cccccc', opacity: 1, width: 1 }] }))).toHaveLength(1)
    expect(q12(white({ shadows: [{ inner: false }] }))).toHaveLength(1)
  })

  it('SRS-28 AC-5 FR-4.3 the edge of the surface is the screen\'s edge', () => {
    quiet(scr([board('bar', 0, 0, 800, 100, [T('a', 0, 40, 100)], { name: 'Bar', fills: [solid(G)] })]))
  })

  it('SRS-28 AC-5 FR-4.1 no surface: straight on a screen, or rotated', () => {
    quiet(scr([T('a', 0, 116, 100)]))
    // (a text inside an icon cannot be built: a shape with a text is never an icon, designUnits.js)
    quiet(K([T('a', 100, 116, 100, 20, { rotation: 30 }), T('b', 116, 148, 150)]))
  })

  it('SRS-28 AC-5 FR-4.4 a label that fills the height of a control is normal', () => {
    quiet(scr([board('chip', 100, 100, 80, 20, [T('Tag', 110, 100, 60)], { name: 'Chip', fills: [solid('#1f6fd1')] })]))
    const tall = one(K([T('a', 116, 100, 100, 200, { growType: 'auto-height' })]))
    expect(sidesOf(tall)).toBe('top+bottom')
  })

  it('SRS-28 AC-5 FR-4.4 a label that touches only the bottom of a control is reported there', () => {
    const chip = board('chip', 100, 100, 80, 30, [T('Tag', 110, 110, 60, 20, { verticalAlign: 'bottom' })], { name: 'Chip', fills: [solid('#1f6fd1')] })
    expect(sidesOf(one(scr([chip])))).toBe('bottom')
  })

  it('SRS-28 AC-5 FR-4.2 a fixed text box centred in its height, not measured: the top is not known', () => {
    quiet(K([T('a', 116, 100, 100, 200, { growType: 'fixed', verticalAlign: 'center' })]))
  })

  it('SRS-28 AC-5 FR-1.3 at most 300 texts are looked at', () => {
    const texts = Array.from({ length: 400 }, (_, i) => T(`t${i}`, 100, 100 + i * 2, 50, 2))
    const f = one(scr([board('K', 100, 100, 300, 800, texts, { name: 'Card', fills: [solid(G)] })]))
    expect(f.measured.texts).toBe(300)
  })
})

describe('SRS-28 AC-6 Q-12 fix', () => {
  it('SRS-28 AC-6 FR-5.2 the margin is the card\'s own when it is 8 to 32 px, else 16', () => {
    const at = (m) => one(K([T('a', 100, 116, 100), T('b', 100 + m, 148, 150), T('c', 100 + m, 180, 150)])).measured.margin
    expect(at(24)).toBe(24)
    expect(at(64)).toBe(16)
    expect(one(K(atLeft())).measured.margin).toBe(16)
  })

  it('SRS-28 AC-6 FR-5.3 left: the texts move right', () => {
    const tree = K(atLeft())
    const f = one(tree)
    expect(f.fix).toMatchObject({ action: 'inset', shapeId: 'Title', value: 16, moves: [{ shapeId: 'Title', dx: 16, dy: 0 }, { shapeId: 'Body', dx: 16, dy: 0 }], text: 'Leave 16 px between the text and the left edge of "Card"' })
    fixHolds(tree, f)
  })

  it('SRS-28 AC-6 FR-5.3 top moves the content down, and the card grows when needed; bottom makes the card taller', () => {
    const top = K([T('a', 116, 100, 100), T('b', 116, 132, 150)])
    expect(one(top).fix.moves).toEqual([{ shapeId: 'a', dx: 0, dy: 16 }, { shapeId: 'b', dx: 0, dy: 16 }])
    fixHolds(top, one(top))
    const full = K([T('a', 116, 100, 100), T('b', 116, 264, 150)])
    expect(one(full).fix.moves[0]).toEqual({ shapeId: 'K', dx: 0, dy: 0, height: 216 })
    fixHolds(full, one(full))
    const bottom = K([T('a', 116, 116, 100), T('b', 116, 280, 150)])
    expect(one(bottom).fix.moves).toEqual([{ shapeId: 'K', dx: 0, dy: 0, height: 216 }])
    fixHolds(bottom, one(bottom))
  })

  it('SRS-28 AC-6 FR-5.3 a text in a wrapper: the wrapper moves', () => {
    const tree = K([board('w', 100, 116, 200, 60, atLeft(), { name: 'Stack', fills: [], opaque: false, clip: false }), rect('o', 316, 250, 20, 20)])
    expect(one(tree).fix.moves).toEqual([{ shapeId: 'w', dx: 16, dy: 0 }])
    fixHolds(tree, one(tree))
  })

  it('SRS-28 AC-6 FR-5.3 no room to move: a one-line text gets narrower, a wrapping one gets text only', () => {
    const narrow = K([T('a', 100, 116, 300, 20, { growType: 'fixed', textBounds: { x: 100, y: 116, width: 120, height: 20 } })])
    expect(one(narrow).fix.moves).toEqual([{ shapeId: 'a', dx: 16, dy: 0, width: 284 }])
    fixHolds(narrow, one(narrow))
    const wraps = one(K([T('a', 100, 116, 300, 40, { growType: 'fixed', textBounds: { x: 100, y: 116, width: 280, height: 40 } })]))
    expect(wraps.fix.moves).toBeUndefined()
    expect(wraps.fix.text).toContain('(move the content in, or make "Card" larger)')
  })

  it('SRS-28 AC-6 FR-5.3 a layout: its padding, on the card or on the wrapper', () => {
    const card = one(K([T('a', 100, 100, 100), T('b', 100, 132, 150)], { layout: 'flex', dir: 'column' }))
    expect(card.fix).toEqual({ action: 'padding', shapeId: 'K', value: 16, text: 'Set the left and top padding of "Card" to 16 px' })
    const wrap = one(K([board('w', 100, 116, 200, 60, atLeft(), { name: 'Stack', fills: [], opaque: false, clip: false, layout: 'flex', dir: 'column' }), rect('o', 316, 250, 20, 20)]))
    expect(wrap.fix).toEqual({ action: 'padding', shapeId: 'w', value: 16, text: 'Set the left padding of "Stack" to 16 px' })
  })

  it('SRS-28 AC-6 FR-5.3 no move that would land on another text', () => {
    const f = one(K([T('a', 100, 116, 100), T('b', 208, 116, 150)]))
    expect(f.fix.moves).toBeUndefined()
  })

  it('SRS-28 AC-6 FR-5.4 random designs: every fix with moves clears the finding and adds no other', () => {
    const r = rng(0x5e28a)
    let withMoves = 0; let textOnly = 0
    for (let i = 0; i < 1000; i += 1) {
      const tree = randomTextCard(r)
      for (const f of q12(tree)) {
        if (!f.fix.moves) { textOnly += 1; continue }
        withMoves += 1
        fixHolds(tree, f)
      }
    }
    // eslint-disable-next-line no-console
    console.log(`SRS-28 Q-12 random fix: ${withMoves} with moves, ${textOnly} text only`)
    expect(withMoves).toBeGreaterThan(100)
  }, 30000)

  it('SRS-28 AC-6 FR-7.1 a finding on a text is stale while the layout is pending', () => {
    expect(q12(K(atLeft()), { layoutStale: true })[0].stale).toBe(true)
    expect(one(K(atLeft())).stale).toBeUndefined()
    expect(one(page([board('S', 0, 0, 800, 1000, [board('K', 100, 100, 300, 200, atLeft(), { name: 'Card', fills: [solid(G)] })], { name: 'Home' })])).stale).toBeUndefined()
  })

  it('SRS-28 AC-6 the fixture for quiet cards gives nothing', () => {
    expect(q12(K(inside()))).toEqual([])
  })
})

describe('SRS-28 AC-5 Q-12 controls whose label fills the height', () => {
  const chip = (h, extra, y = 100, th = h) => scr([board('chip', 100, 100, 80, h, [T('Tag', 110, y, 60, th, extra)], { name: 'Chip', fills: [solid('#1f6fd1')] })])

  it('SRS-28 AC-5 FR-4.4 a fixed label that is not measured, in a chip or a button, at any vertical align', () => {
    for (const verticalAlign of ['top', 'center', 'bottom']) {
      expect(q12(chip(20, { growType: 'fixed', verticalAlign }))).toEqual([])
      expect(q12(chip(40, { growType: 'fixed', verticalAlign }))).toEqual([])
    }
  })

  it('SRS-28 AC-5 FR-4.4 a label that touches one of the two edges is still reported; so are its measured lines that fill the chip', () => {
    expect(one(chip(40, { growType: 'fixed' }, 100, 20)).measured.sides).toEqual(['top'])
    expect(q12(chip(20, { growType: 'fixed', textBounds: { x: 110, y: 100, width: 60, height: 20 } }, 100, 24))).toEqual([])
  })
})

describe('SRS-28 AC-4 Q-12 each condition, with its control', () => {
  const grey = { fills: [solid(G)] }
  const sibling = (extra) => K([rect('bg', 100, 110, 200, 40, { ...grey, ...extra }), T('a', 100, 116, 100), T('b', 116, 160, 150)])

  it('SRS-28 AC-4 FR-4.1 a sibling rectangle is a surface only when it is straight and has a frame', () => {
    expect(q12(sibling({ fills: [solid('#dddddd')] })).map((f) => f.container.id)).toEqual(['bg'])
    expect(one(sibling({ rotation: 30 })).container.id).toBe('K')
    expect(one(sibling({ fills: [] })).container.id).toBe('K')
  })

  it.each(['right', 'center'])('SRS-28 AC-4 FR-4.2 a %s-aligned paragraph is flush on the left only when its lines come near the edge', (align) => {
    const para = (x) => K([T('p', 100, 116, 200, 40, { align, growType: 'fixed', textBounds: { x, y: 116, width: 80, height: 40 } })])
    expect(sidesOf(one(para(102)))).toBe('left')
    expect(q12(para(180))).toEqual([])
  })

  it('SRS-28 AC-4 FR-1.3 a screen not read in full, a shape not read beside the edge, a surface outside a screen', () => {
    const base = K(atLeft())
    expect(q12(base)).toHaveLength(1)
    expect(q12(K([...atLeft(), rect('x', 300, 260, 10, 10, { cut: 'time' })]))).toEqual([])
    const beside = (extra) => scr([board('N', 0, 100, 100, 200, [], extra), board('K', 100, 100, 300, 200, atLeft(), { name: 'Card', fills: [solid(G)] })])
    expect(q12(beside({ fills: [solid(W)], unread: true }))).toHaveLength(1)
    expect(q12(beside({ fills: [], unread: true }))).toEqual([])
    expect(q12(page([rect('bg', 100, 100, 300, 200, grey), ...atLeft()]))).toEqual([])
    // a surface in a group drawn straight on the page is on no screen
    expect(q12(page([group('g', [rect('bg', 100, 100, 300, 200, grey), ...atLeft()])]))).toEqual([])
  })

  it('SRS-28 AC-6 FR-5.3 a card placed by a layout is not moved in', () => {
    const tree = scr([board('L', 0, 0, 800, 600, [board('K', 100, 100, 300, 200, atLeft(), { name: 'Card', ...grey })], { layout: 'flex', dir: 'column', fills: [solid(W)] })])
    expect(one(tree).fix.moves).toBeUndefined()
  })

  it('SRS-28 AC-6 FR-5.3 a text placed absolutely in a layout card gets no padding advice', () => {
    const tree = K([T('a', 100, 116, 100, 20, { absolute: true }), T('b', 116, 148, 150)], { layout: 'flex', dir: 'column' })
    const f = one(tree)
    expect(f.fix.action).toBe('inset')
    expect(f.fix.text).toContain('Leave 16 px between the text and the left edge of "Card"')
  })

  it('SRS-28 AC-6 FR-5.3 an auto-width text is not made narrower', () => {
    const narrow = (growType) => one(K([T('a', 100, 116, 300, 20, { growType, textBounds: { x: 100, y: 116, width: 120, height: 20 } })])).fix.moves
    expect(narrow('fixed')).toHaveLength(1)
    expect(narrow('auto-width')).toBeUndefined()
  })

  const low = (kids = []) => [T('a', 116, 116, 100), T('b', 116, 280, 150), ...kids]
  const cardAt = (y) => board('K', 100, y, 300, 200, [T('a', 116, y + 16, 100), T('b', 116, y + 180, 150)], { name: 'Card', ...grey })

  it('SRS-28 AC-6 FR-5.3 a card that stands partly on a band is not made to end on or past the band\'s end', () => {
    const tree = (x, h) => scr([rect('B', 100, 200, 600, h, { name: 'Band', fills: [solid(G)] }), rect('K', x, 216, 300, 268, { name: 'Card', fills: [solid(W)] }), T('a', 120, 256, 100), T('b', 120, 464, 120)])
    for (const x of [80, 116]) {
      // the taller card would end at 500: on the band's end, 7 px before it, or past it
      for (const h of [300, 307, 290]) expect(one(tree(x, h)).fix.moves).toBeUndefined()
      const clear = tree(x, 308)
      expect(one(clear).fix.moves).toHaveLength(1)
      fixHolds(clear, one(clear))
    }
    // a badge over the top of the card: drawn after it, the card does not stand on it; drawn before it, it does
    const badge = rect('badge', 340, 200, 60, 30, { fills: [solid('#333333')] })
    const K80 = rect('K', 80, 216, 300, 268, { name: 'Card', ...grey })
    const texts = [T('a', 120, 256, 100), T('b', 120, 464, 120)]
    expect(one(scr([K80, badge, ...texts])).fix.moves).toHaveLength(1)
    expect(one(scr([badge, K80, ...texts])).fix.moves).toBeUndefined()
    // a band that the card does not stand on, far above it, does not count
    expect(one(scr([rect('B', 100, 0, 600, 100, grey), rect('K', 80, 216, 300, 268, { name: 'Card', ...grey }), T('a', 120, 256, 100), T('b', 120, 464, 120)])).fix.moves).toHaveLength(1)
  })

  it('SRS-28 AC-6 FR-5.3 the card gets taller only with room in its parent and below', () => {
    expect(one(scr([cardAt(100)])).fix.moves).toHaveLength(1)
    expect(one(scr([cardAt(780)])).fix.moves).toBeUndefined()
    expect(one(scr([cardAt(784)])).fix.moves).toBeUndefined()
    const next = (y) => scr([board('K', 100, 100, 300, 200, low(), { name: 'Card', ...grey }), rect('nb', 100, y, 100, 40)])
    expect(one(next(316)).fix.moves).toBeUndefined()
    expect(one(next(340)).fix.moves).toHaveLength(1)
  })

  it('SRS-28 AC-6 FR-5.4 the card is not made to end where its band ends: the two would merge (Q-11)', () => {
    const inBand = (h) => scr([board('B', 100, 200, 600, h, [board('K', 200, 300, 300, 284, [T('a', 216, 316, 100), T('b', 216, 564, 150)], { name: 'Card', fills: [solid(W)] })], { name: 'Band', ...grey })])
    const flatBand = (h) => scr([rect('B', 100, 200, 600, h, grey), rect('K', 200, 300, 300, 284, { fills: [solid(W)] }), T('a', 216, 316, 100), T('b', 216, 564, 150)])
    for (const draw of [inBand, flatBand]) {
      expect(q12(draw(400))[0].fix.moves).toBeUndefined()
      const roomy = draw(440)
      const f = one(roomy)
      expect(f.fix.moves).toHaveLength(1)
      fixHolds(roomy, f)
    }
  })
})

