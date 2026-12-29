// SRS-28 rule Q-11, the touching kind (AC-11): cards of one colour that touch, one finding per cluster, and its fix.
import { describe, it, expect } from 'vitest'
import { lintDesign, neededFields } from '../beautyLint'
import { buildLintTree } from '../beautyTree'
import { board, fakePenpot, findNode, mapTree, page, rect, rng, solid, text } from './beautyFixtures'
import { G, W, applyFix28, keyset, lint, randomTouching, randomRunInBand, scr } from './srs28Fixtures'

const DARK = { fills: [solid('#333333')] }
const stroke = (color) => ({ strokes: [{ color, opacity: 1, width: 1 }] })
/** A card board with one text, 16 px in. */
const C = (id, x, y, w = 200, h = 100, extra = {}) => board(id, x, y, w, h, [text(`t-${id}`, x + 16, y + 16, 60, 20)], { name: id, fills: [solid(W)], ...extra })
const grey = (kids) => scr(kids, { fills: [solid(G)] })
const all = (tree) => lint(tree)
const touching = (tree) => all(tree).filter((f) => f.measured.kind === 'touching')
const ids = (f) => f.shapes.map((s) => s.id)
const one = (tree) => {
  const found = all(tree)
  expect(found.map((f) => f.measured.kind)).toEqual(['touching'])
  return found[0]
}
const quiet = (tree) => expect(touching(tree)).toEqual([])
const OTHER = ['Q-2', 'Q-5', 'Q-6', 'Q-11', 'Q-12']

/** Is the text within 0.05 px of that edge of the card? */
const flushOn = (tree, textId, cardId) => {
  const t = findNode(tree, textId)
  const u = findNode(tree, cardId)
  return [t.x - u.x, u.x + u.width - t.x - t.width, t.y - u.y, u.y + u.height - t.y - t.height].some((d) => Math.abs(d) <= 0.05)
}
/** Apply the fix of a touching finding: the cluster is gone, and nothing new is reported but a Q-12 the seam hid. */
const holds = (tree, f) => {
  const after = applyFix28(tree, f.fix)
  const inCluster = new Set(ids(f))
  expect(touching(after).filter((g) => ids(g).some((id) => inCluster.has(id))), f.fix.text).toEqual([])
  const before = keyset(lint(tree, OTHER))
  const fresh = lint(after, OTHER).filter((g) => !before.has([...keyset([g])][0]))
  const revealed = (g) => g.rule === 'Q-12' && inCluster.has(g.container.id) && g.shapes.every((t) => flushOn(tree, t.id, g.container.id))
  expect(fresh.filter((g) => !revealed(g)).map((g) => g.message), f.fix.text).toEqual([])
  return after
}

describe('SRS-28 AC-11 touching cards: detection', () => {
  it('SRS-28 AC-11 FR-8.1 FR-8.4 two stacked cards: one finding that lists both, with the common parent', () => {
    const f = one(grey([C('A', 100, 100), C('B', 100, 200)]))
    expect(f).toMatchObject({ rule: 'Q-11', level: 'warning', container: { id: 'S' }, measured: { kind: 'touching', cards: 2, axis: 'y', gap: 16, colour: W }, limit: 16 })
    expect(ids(f)).toEqual(['A', 'B'])
    expect(f.message).toBe('"A" and "B" touch and have the same colour, so they look like one card')
  })

  it('SRS-28 AC-11 FR-8.1 side by side, different sizes, a part of the seam, rounded corners, different parents', () => {
    expect(one(grey([C('A', 100, 100), C('B', 300, 100)])).measured.axis).toBe('x')
    expect(ids(one(grey([C('A', 100, 100, 200, 300), C('B', 300, 150, 400, 90)])))).toEqual(['A', 'B'])
    expect(ids(one(grey([C('A', 100, 100, 200, 300), C('B', 300, 300, 200, 200)])))).toEqual(['A', 'B'])
    one(grey([C('A', 100, 100, 200, 100, { borderRadius: 12 }), C('B', 100, 200, 200, 100, { borderRadius: 12 })]))
    const wrap = (id, kid, y) => board(id, 100, y, 200, 100, [kid], { fills: [], opaque: false, clip: false })
    const f = one(grey([wrap('p', C('A', 100, 100), 100), wrap('q', C('B', 100, 200), 200)]))
    expect([f.container.id, ids(f)]).toEqual(['S', ['A', 'B']])
  })

  it('SRS-28 AC-11 FR-8.1 cards drawn as rectangles', () => {
    const flatCard = (id, y) => [rect(id, 100, y, 200, 100, { fills: [solid(W)] }), text(`t-${id}`, 116, y + 16, 60, 20)]
    expect(ids(one(grey([...flatCard('A', 100), ...flatCard('B', 200)])))).toEqual(['A', 'B'])
  })

  it('SRS-28 AC-11 FR-8.4 a stack of 6 and a 3x3 grid give one finding each', () => {
    const stack = one(grey([0, 1, 2, 3, 4, 5].map((i) => C(`c${i}`, 100, 100 + i * 100))))
    expect(stack.message).toBe('6 cards touch and have the same colour, so they look like one: "c0", "c1", "c2" and 3 more')
    const grid = one(grey([0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => C(`c${r}${c}`, 100 + c * 200, 100 + r * 100)))))
    expect([grid.measured.cards, grid.measured.axis]).toEqual([9, 'xy'])
  })

  it('SRS-28 AC-11 FR-8.4 two groups that do not touch are two findings; the order of the shapes does not change the key', () => {
    const kids = [C('A', 100, 100), C('B', 100, 200), C('X', 400, 500), C('Y', 400, 600)]
    expect(touching(grey(kids))).toHaveLength(2)
    const key = (list) => one(grey(list)).key
    expect(key([C('B', 100, 200), C('A', 100, 100)])).toBe(key([C('A', 100, 100), C('B', 100, 200)]))
  })
})

describe('SRS-28 AC-11 touching cards: quiet, with controls', () => {
  const pair = (a = {}, b = {}) => [C('A', 100, 100, 200, 100, a), C('B', 100, 200, 200, 100, b)]

  it('SRS-28 AC-11 FR-8.2 the facing edges meet within 1 px', () => {
    one(grey(pair()))
    one(grey([C('A', 100, 100), C('B', 100, 200.5)]))
    quiet(grey([C('A', 100, 100), C('B', 100, 201.25)]))
    quiet(grey([C('A', 100, 100), C('B', 100, 190)])) // overlapping: not edge to edge
    quiet(grey([C('A', 100, 100), C('B', 300, 200)])) // only a corner
    quiet(grey([C('A', 100, 100), C('B', 299.5, 200)]))
  })

  it('SRS-28 AC-11 FR-8.2 the same colour', () => {
    one(grey(pair({}, { fills: [solid('#fdfdfd')] })))
    quiet(grey(pair({}, { fills: [solid('#f7f7f7')] })))
  })

  it.each([150, 200, 250])('SRS-28 AC-11 FR-8.2 a mark of another colour at %i along the seam stops it', (x) => {
    const two = [C('A', 100, 100), C('B', 100, 200)]
    for (const y of [199, 200]) {
      one(grey([...two, rect('m', 105, y, 20, 1, DARK)]))
      quiet(grey([...two, rect('m', x - 5, y, 10, 1, DARK)]))
    }
  })

  it('SRS-28 AC-11 FR-8.2 a gap wider than a hair that shows the screen', () => {
    const two = [C('A', 100, 100), C('B', 100, 200.75)]
    quiet(grey(two))
    // the same gap with the cards' colour behind it
    one(grey([rect('behind', 100, 190, 200, 20, { fills: [solid(W)] }), ...two]))
  })

  it('SRS-28 AC-11 FR-8.2 unknown paint at the seam', () => {
    quiet(grey([...pair(), rect('img', 100, 195, 200, 10, { fills: [{ kind: 'image' }] })]))
  })

  it('SRS-28 AC-11 FR-8.2 a stroke or a drop shadow of another shape at the seam, and of a card itself', () => {
    const lid = (extra, h = 10) => [...pair(), rect('lid', 100, 200 - h, 200, h, { fills: [solid(W)], ...extra })]
    one(grey(lid({})))
    quiet(grey(lid(stroke('#cccccc'))))
    quiet(grey(lid({ shadows: [{ inner: false }] })))
    one(grey(lid({ shadows: [{ inner: true }] })))
    // the stroke of a shape that does not end at the seam says nothing about it
    one(grey([...pair(), rect('over', 100, 150, 200, 100, { fills: [solid(W)], ...stroke('#cccccc') })]))
    quiet(grey(pair(stroke('#cccccc'))))
    quiet(grey(pair({}, { shadows: [{ inner: false }] })))
  })

  it('SRS-28 AC-11 FR-8.1 anything of 80 px or less is not a card', () => {
    one(grey([C('A', 100, 100, 200, 81), C('B', 100, 181, 200, 81)]))
    quiet(grey([C('A', 100, 100, 200, 80), C('B', 100, 180, 200, 81)]))
    quiet(grey([C('A', 100, 100, 80, 200), C('B', 180, 100, 200, 200)]))
  })

  it('SRS-28 AC-11 FR-8.1 wrappers on their own colour, and cards on the white they are drawn in', () => {
    quiet(scr(pair()))
    quiet(grey([board('P', 50, 50, 400, 300, pair(), { fills: [solid(W)] })]))
  })

  it('SRS-28 AC-11 FR-8.1 a card and a shape it holds, or its background', () => {
    const K = board('K', 100, 100, 200, 200, [rect('bg', 100, 100, 200, 200, { fills: [solid(W)] }), rect('top', 100, 100, 200, 100, { fills: [solid(W)] }), text('t', 116, 116, 60, 20)], { fills: [solid(W)] })
    quiet(grey([K]))
    expect(ids(one(grey([K, C('L', 100, 300)])))).toEqual(['K', 'L'])
  })

  it('SRS-28 AC-11 FR-8.3 full-width page sections and full-height panels', () => {
    quiet(grey([C('a', 0, 100, 800, 200), C('b', 0, 300, 800, 200)]))
    one(grey([C('a', 10, 100, 780, 200), C('b', 10, 300, 780, 200)]))
    quiet(grey([C('a', 100, 0, 200, 1000), C('b', 300, 0, 200, 1000)]))
    one(grey([C('a', 100, 10, 200, 980), C('b', 300, 10, 200, 980)]))
  })

  it('SRS-28 AC-11 FR-8.3 app chrome: two shapes on the screen\'s edges', () => {
    quiet(grey([C('Side', 0, 0, 200, 900), C('Top', 200, 0, 600, 100)]))
    // only one of the two on the edge: a card against a sidebar
    one(grey([C('Side', 0, 0, 200, 900), C('card', 200, 200, 300, 100)]))
    one(grey([C('card', 100, 200, 300, 100), C('Side', 400, 0, 400, 900)]))
  })

  it('SRS-28 AC-11 FR-8.3 the cluster must look like cards: another colour outside on two sides', () => {
    // on a white screen, each card covers its own grey: it stands on another colour, but nothing outside differs
    const gr = (id, x, y, w, h) => rect(id, x, y, w, h, { fills: [solid(G)] })
    const inBox = (extra) => scr([gr('ua', 100, 100, 200, 100), gr('ub', 100, 200, 200, 100), ...pair(), ...extra])
    quiet(inBox([]))
    quiet(inBox([gr('n', 100, 60, 200, 40)]))
    one(inBox([gr('n', 100, 60, 200, 40), gr('s', 100, 300, 200, 40)]))
    one(inBox([gr('w', 60, 100, 40, 200), gr('e', 300, 100, 40, 200)]))
    // the card's own colour outside does not count
    quiet(inBox([gr('n', 100, 60, 200, 40), rect('s', 100, 300, 200, 40, { fills: [solid(W)] })]))
  })

  it('SRS-28 AC-11 FR-8.1 a screen not read in full is skipped, and two screens do not touch', () => {
    quiet(grey([...pair(), rect('x', 0, 900, 10, 10, { cut: 'time' })]))
    const screen = (id, y, kid) => board(id, 0, y, 800, 200, [kid], { fills: [solid(G)] })
    quiet(page([screen('s1', 0, C('A', 100, 100)), screen('s2', 200, C('B', 100, 200))]))
  })

  it('SRS-28 AC-11 FR-1.3 at most 200 cards are looked at', () => {
    const many = Array.from({ length: 220 }, (_, i) => C(`c${i}`, 100 + (i % 2) * 200, 100 + Math.floor(i / 2) * 100))
    expect(one(page([board('S', 0, 0, 800, 20000, many, { fills: [solid(G)] })])).measured.cards).toBe(200)
  })
})

describe('SRS-28 AC-11 touching cards and the finding for one card', () => {
  const band = (kids) => scr([board('B', 100, 200, 600, 400, kids, { name: 'Band', fills: [solid(G)], clip: false })])
  const kinds = (tree) => all(tree).map((f) => `${f.measured.kind} ${ids(f).join()}${f.measured.sides ? ` ${f.measured.sides.map((s) => s.side).join('+')}` : ''}`).sort()

  it('SRS-28 AC-11 FR-8.5 between two cards there is no "neighbour" finding', () => {
    expect(kinds(grey([C('A', 100, 300, 300, 200), C('N', 0, 500, 800, 300)]))).toEqual(['touching A,N'])
  })

  it('SRS-28 AC-11 FR-8.5 cards of a cluster that merge into the area past their band keep that finding', () => {
    // two cards stacked, the lower one ending where the band ends
    expect(kinds(band([C('A', 200, 300, 300, 150), C('c', 200, 450, 300, 150)]))).toEqual(['merged c bottom', 'touching A,c'])
  })

  it('SRS-28 AC-11 FR-8.5 a seam between two cards is reported once', () => {
    // on a grey screen: A ends where its darker band ends, and c starts there
    const at = (kids) => grey([board('B', 100, 200, 600, 400, [C('A', 200, 400, 300, 200)], { name: 'Band', fills: [solid('#dddddd')], clip: false }), ...kids])
    expect(kinds(at([C('c', 100, 600, 700, 200)]))).toEqual(['touching A,c'])
    // without c the finding for A is there
    expect(kinds(grey([board('B', 100, 200, 600, 400, [C('A', 200, 400, 300, 200)], { name: 'Band', fills: [solid('#dddddd')], clip: false }), rect('n', 100, 600, 700, 60, { fills: [solid(W)] })]))).toEqual(['merged A bottom'])
  })

  it('SRS-28 AC-11 FR-8.5 cards that overlap are not "touching": the finding for one card stays', () => {
    const found = kinds(grey([C('A', 100, 300, 300, 200), C('N', 50, 450, 500, 200)]))
    expect(found.some((k) => k.startsWith('merged'))).toBe(true)
    expect(found.some((k) => k.startsWith('touching'))).toBe(false)
  })
})

describe('SRS-28 AC-11 touching cards that also end on their band\'s edge: both findings at once', () => {
  const G2 = { name: 'Band', fills: [solid(G)] }
  const inBand = (cards, box = [0, 100, 800, 500], extra = {}) => scr([board('band', ...box, cards, { ...G2, ...extra })])
  const found = (tree) => all(tree).map((f) => `${f.measured.kind} ${ids(f).join()} ${f.measured.sides?.map((s) => s.side).join('+') ?? ''}`.trim()).sort()
  const row = (n, y = 400) => Array.from({ length: n }, (_, i) => C(`c${i}`, 100 + i * 200, y, 200, 200))
  /** Apply the first fix with moves, lint again, and go on until nothing is left. */
  const settle = (tree) => {
    let t = tree
    for (let i = 0; i < 12; i += 1) {
      const next = all(t).find((f) => f.fix.moves)
      if (!next) break
      t = applyFix28(t, next.fix)
    }
    return all(t)
  }

  it.each([2, 3])('SRS-28 AC-11 FR-8.5 a row of %i flush at the bottom: every card and the row', (n) => {
    const tree = inBand(row(n))
    expect(found(tree)).toEqual([...row(n).map((c) => `merged ${c.id} bottom`), `touching ${row(n).map((c) => c.id).join()}`])
    expect(settle(tree)).toEqual([])
  })

  it('SRS-28 AC-11 FR-8.5 a row of 4 whose fixes have no room: each card is still reported', () => {
    expect(found(inBand(row(4)))).toEqual(['merged c0 bottom', 'merged c1 bottom', 'merged c2 bottom', 'merged c3 bottom', 'touching c0,c1,c2,c3'])
  })

  it.each([
    ['right', [100, 100, 500, 800], 400],
    ['left', [300, 100, 500, 800], 300],
  ])('SRS-28 AC-11 FR-8.5 a stack of 3 flush at the %s of its band: the middle one too', (side, box, x) => {
    const tree = inBand([0, 1, 2].map((i) => C(`c${i}`, x, 200 + i * 100)), box)
    expect(found(tree)).toEqual([`merged c0 ${side}`, `merged c1 ${side}`, `merged c2 ${side}`, 'touching c0,c1,c2'])
  })

  it('SRS-28 AC-11 FR-8.5 a row in an unframed wrapper, and a flex row', () => {
    const wrap = (extra) => inBand([board('w', 100, 400, 400, 200, row(2), { fills: [], opaque: false, clip: false, ...extra })])
    for (const tree of [wrap({}), wrap({ layout: 'flex', dir: 'row' })]) expect(found(tree)).toEqual(['merged c0 bottom', 'merged c1 bottom', 'touching c0,c1'])
    expect(settle(wrap({}))).toEqual([])
  })

  it('SRS-28 AC-11 FR-8.3 cards that end on their band on three sides still look like cards by the notch of a shorter one', () => {
    const cards = [C('a', 100, 100, 200, 160), C('b', 300, 100, 200, 200), C('c', 500, 100, 200, 160)]
    expect(found(inBand(cards, [100, 60, 600, 240]))).toContain('touching a,b,c')
    expect(found(inBand([C('a', 100, 100, 200, 200), C('b', 300, 100, 200, 200), C('c', 500, 100, 200, 200)], [100, 60, 600, 240]))).not.toContain('touching a,b,c')
  })

  it('SRS-28 AC-11 FR-8.5 a side with a touching card is no edge, whatever their sizes', () => {
    // m is narrower than half of the cards above and below it, so neither is its peer
    const tree = inBand([C('a', 100, 200, 500, 100), C('m', 400, 300, 200, 100), C('z', 100, 400, 500, 100)], [0, 184, 600, 332])
    expect(found(tree)).toEqual(['merged a right', 'merged m right', 'merged z right', 'touching a,m,z'])
  })

  it('SRS-28 AC-11 FR-2.7 a touching card does not turn another side that cannot be told into a seen one', () => {
    // K ends on its band at the right and the bottom; a mark in its last pixel stops the right side
    const tree = (extra) => scr([rect('band', 100, 200, 500, 400, { name: 'Band', fills: [solid(G)] }), C('P', 200, 300, 100, 300), C('K', 300, 300, 300, 300), ...extra])
    const ofK = (t) => all(t).filter((f) => f.measured.kind === 'merged' && f.shapes[0].id === 'K')
    expect(ofK(tree([]))).toHaveLength(1)
    expect(ofK(tree([rect('mark', 599, 440, 1, 20, DARK)]))).toEqual([])
  })

  it('SRS-28 AC-3 FR-3.2 a card that would be left 80 px or less is not the advice', () => {
    const low = (h, extra = {}) => all(inBand([C('a', 100, 600 - h, 200, h)], undefined, extra))[0].fix
    expect(low(97).text).toBe('Make "a" 16 px shorter or "Band" 16 px taller, to leave 16 px of "Band" below it')
    expect(low(96)).toMatchObject({ action: 'resize', shapeId: 'band', text: 'Make "Band" 16 px taller, to leave 16 px of "Band" below it' })
    // a band that cannot grow: no moves, and the text still does not offer the smaller card
    const stuck = all(scr([board('band', 0, 100, 800, 500, [C('a', 100, 504, 200, 96)], { ...G2 }), rect('next', 0, 610, 800, 100, DARK)]))[0].fix
    expect(stuck).toEqual({ action: 'none', text: 'Make "Band" 16 px taller, to leave 16 px of "Band" below it' })
  })

  const kinds = (tree) => all(tree).map((f) => `${ids(f).join()} ${f.measured.kind} ${f.measured.sides?.map((x) => `${x.side} ${x.how}`).join() ?? ''}`.trim()).sort()

  it('SRS-28 AC-11 FR-8.5 an edge beside a narrower card is classed past it', () => {
    const found_ = all(inBand([C('a', 100, 100, 200, 100), C('b', 100, 200, 300, 100)], [100, 84, 316, 232]))
    expect(found_.map((f) => f.message)).toContain('"b" merges with the area left of "Band": they touch and have the same colour')
  })

  // found by comparing variants of the lookup on random designs: [band, cards as x, y, w, h], an image, the screen's colour
  it.each([
    ['only past a card that reaches the edge from before it', [100, 100, 516, 300], [[100, 200, 100, 300], [200, 300, 200, 400], [400, 100, 200, 400]], [[100, 395]], W,
      ['c0 merged left flush,bottom overhang', 'c2 merged top flush,bottom overhang', 'c2,c0,c1 touching']],
    ['only past a card that goes on to the edge', [140, 140, 420, 176], [[100, 300, 200, 200], [300, 100, 200, 300], [500, 100, 100, 100]], [], W,
      ['c1 merged top overhang,bottom overhang', 'c1,c2,c0 touching', 'c2 merged right overhang,top overhang']],
    ['past the whole run, not one card', [84, 140, 176, 676], [[200, 100, 200, 200], [200, 300, 400, 100], [200, 400, 200, 200], [200, 600, 100, 200]], [], W,
      ['c0 merged right overhang,top overhang', 'c0,c1,c2,c3 touching', 'c3 merged right overhang']],
  ])('SRS-28 AC-11 FR-8.5 the band is looked for %s', (_, band, cards, images, fill, expected) => {
    const [x, y, w, h] = band
    const tree = scr([board('band', x, y, w, h, [], { ...G2, clip: false }), ...cards.map((c, i) => C(`c${i}`, ...c)), ...images.map(([ix, iy]) => rect('img', ix, iy, 20, 20, { fills: [{ kind: 'image' }] }))], { fills: [solid(fill)] })
    expect(kinds(tree)).toEqual(expected)
  })

  it('SRS-28 AC-11 FR-8.5 a partner that goes on past the band, or ends before the edge', () => {
    expect(found(inBand([C('a', 100, 400, 200, 200), C('b', 300, 400, 200, 220)], undefined, { clip: false }))).toContain('merged a bottom')
    expect(found(inBand([C('a', 100, 400, 200, 200), C('b', 300, 400, 200, 150)]))).toEqual(['merged a bottom', 'touching a,b'])
  })
})

describe('SRS-28 AC-11 touching cards: more of what keeps them apart', () => {
  it('SRS-28 AC-11 FR-8.2 a card of another colour with a strip of the first card\'s colour at its edge', () => {
    const B = (fill) => board('B', 100, 200, 200, 100, [rect('strip', 100, 200, 200, 10, { fills: [solid(W)] })], { fills: [solid(fill)] })
    one(grey([C('A', 100, 100), B(W)]))
    quiet(grey([C('A', 100, 100), B('#333333')]))
  })

  it('SRS-28 AC-11 FR-8.1 a card and a card inside it that hangs below it', () => {
    const inner = C('B', 100, 200)
    one(grey([C('A', 100, 100), inner]))
    quiet(grey([board('A', 100, 100, 200, 100, [inner], { fills: [solid(W)], clip: false })]))
  })

  it('SRS-28 AC-11 FR-8.5 two cards that are not a cluster and see the same seam give one finding', () => {
    // a dot on the seam, where the seam is sampled: A and B are not a touching pair, and both see each other
    const tree = scr([board('band', 0, 60, 600, 320, [C('A', 100, 100), C('B', 140, 200), rect('dot', 177, 197, 6, 6, DARK)], { fills: [solid(G)] })])
    expect(all(tree).map((f) => f.measured.kind)).toEqual(['merged'])
  })

  it('SRS-28 AC-11 FR-1.3 the checked cards are looked at before the others', () => {
    const others = Array.from({ length: 200 }, (_, i) => C(`o${i}`, 1000 + (i % 4) * 300, 100 + Math.floor(i / 4) * 200, 200, 100, { scope: 'context' }))
    const mine = board('b', 0, 100, 800, 300, [C('K', 200, 200, 300, 200)], { fills: [solid(G)] })
    expect(all(page([board('S', 0, 0, 2400, 12000, [...others, mine], { fills: [solid(W)] })]))).toHaveLength(1)
  })
})

describe('SRS-28 AC-11 touching cards: the fix', () => {
  const flex = (kids, extra) => grey([board('P', 100, 100, 600, 600, kids, { name: 'Stack', fills: [], opaque: false, layout: 'flex', ...extra })])

  it('SRS-28 AC-11 FR-8.6 a flex column, a flex row and a grid with gap 0: set the gap', () => {
    const col = one(flex([C('A', 100, 100), C('B', 100, 200)], { dir: 'column', rowGap: 0 }))
    expect(col.fix).toEqual({ action: 'gap', shapeId: 'P', value: 16, text: 'Set the row gap of "Stack" to 16 px' })
    expect(one(flex([C('A', 100, 100), C('B', 300, 100)], { dir: 'row' })).fix.text).toBe('Set the column gap of "Stack" to 16 px')
    const grid = one(flex([C('A', 100, 100), C('B', 300, 100), C('c', 100, 200), C('d', 300, 200)], { layout: 'grid' }))
    expect(grid.fix).toMatchObject({ action: 'gap', shapeId: 'P', value: 16, text: 'Set the row and column gaps of "Stack" to 16 px' })
  })

  it('SRS-28 AC-11 FR-8.6 a gap that is already large enough, or a card placed absolutely: no layout advice', () => {
    expect(one(flex([C('A', 100, 100), C('B', 100, 200)], { dir: 'column', rowGap: 16 })).fix.action).toBe('none')
    expect(one(flex([C('A', 100, 100), C('B', 100, 200, 200, 100, { absolute: true })], { dir: 'column' })).fix.action).not.toBe('gap')
  })

  it('SRS-28 AC-11 FR-8.6 free placement: move the later cards by a cumulative gap', () => {
    const tree = grey([C('A', 100, 100), C('B', 100, 200), C('c', 100, 300)])
    const f = one(tree)
    expect(f.fix).toMatchObject({ action: 'move', value: 16, moves: [{ shapeId: 'B', dx: 0, dy: 16 }, { shapeId: 'c', dx: 0, dy: 32 }], text: 'Leave 16 px between the cards (move 2 cards down)' })
    const after = holds(tree, f)
    expect(findNode(after, 'c').y).toBe(332)
    expect(all(after)).toEqual([])
    const side = one(grey([C('A', 100, 100), C('B', 300.5, 100)]))
    expect(side.fix).toMatchObject({ moves: [{ shapeId: 'B', dx: 15.5, dy: 0 }], text: 'Leave 16 px between them (move "B" 15.5 px right)' })
  })

  it('SRS-28 AC-11 FR-8.6 a rectangle card takes what it holds along', () => {
    const flatCard = (id, y) => [rect(id, 100, y, 200, 100, { fills: [solid(W)] }), text(`t-${id}`, 116, y + 16, 60, 20)]
    const tree = grey([...flatCard('A', 100), ...flatCard('B', 200)])
    expect(one(tree).fix.moves.map((m) => m.shapeId)).toEqual(['B', 't-B'])
    holds(tree, one(tree))
  })

  it('SRS-28 AC-11 FR-8.6 the gap the siblings already use, when it is 8 to 64 px', () => {
    const at = (g) => one(grey([C('A', 100, 100), C('B', 100, 200), C('x', 100, 300 + g, 200, 80), C('y', 100, 380 + 2 * g, 200, 80)])).measured.gap
    expect([at(24), at(8), at(64), at(7), at(65)]).toEqual([24, 8, 64, 16, 16])
  })

  // a band that ends where the lower card ends leaves no room to move
  const tight = (cards, extra = {}) => scr([board('P', 100, 100, 200, 200, cards, { name: 'Box', fills: [solid(G)], ...extra })], { fills: [solid(G)] })

  it('SRS-28 AC-11 FR-8.6 no room to move: shorten the cards', () => {
    const tree = tight([C('A', 100, 100), C('B', 100, 200)])
    const f = touching(tree)[0]
    expect(f.fix).toMatchObject({ action: 'resize', shapeId: 'A', height: 84, moves: [{ shapeId: 'A', dx: 0, dy: 0, height: 84 }], text: 'Leave 16 px between them (make "A" 16 px shorter)' })
    holds(tree, f)
  })

  it('SRS-28 AC-11 FR-8.6 no room to move and no room in the card: text only', () => {
    const full = (id, y) => board(id, 100, y, 200, 100, [text(`t-${id}`, 116, y + 16, 60, 20), text(`u-${id}`, 116, y + 64, 60, 20)], { fills: [solid(W)] })
    expect(touching(tight([full('A', 100), full('B', 200)]))[0].fix).toEqual({ action: 'none', text: 'Leave 16 px between them' })
    // a card of 85 px would stop being a card; a gap of more than half of it is never cut
    expect(touching(tight([C('A', 100, 100, 200, 85), C('B', 100, 185, 200, 115)]))[0].fix.action).toBe('none')
  })

  it('SRS-28 AC-11 FR-8.6 cards that touch on both axes: text only', () => {
    expect(one(grey([C('A', 100, 100), C('B', 300, 100), C('c', 100, 200)])).fix.action).toBe('none')
  })

  it.each([
    ['a shape ahead that would come too close', rect('n', 100, 310, 200, 20, DARK)],
    ['a shape drawn over the card', rect('n', 280, 290, 40, 20, DARK)],
  ])('SRS-28 AC-11 FR-8.6 %s: no move', (_, other) => {
    const cards = [C('A', 100, 100), C('B', 100, 200)]
    expect(one(grey(cards)).fix.action).toBe('move')
    expect(one(grey([...cards, other])).fix.action).not.toBe('move')
  })

  it('SRS-28 AC-11 FR-8.6 what the card stands on, and what holds it, must go on 8 px past it', () => {
    const cards = () => [C('A', 100, 100), C('B', 100, 200)]
    const on = (h) => grey([rect('bg', 90, 90, 220, h, DARK), ...cards()])
    expect([one(on(233)).fix.action, one(on(234)).fix.action]).not.toContain(undefined)
    expect(one(on(234)).fix.action).toBe('move')
    expect(one(on(233)).fix.action).not.toBe('move')
    const holder = (h, clip, fills) => grey([board('H', 90, 90, 220, h, cards(), { fills, clip, opaque: false })])
    for (const [clip, fills] of [[true, []], [false, [solid('#333333')]]]) {
      expect(one(holder(234, clip, fills)).fix.action).toBe('move')
      expect(one(holder(233, clip, fills)).fix.action).not.toBe('move')
    }
    expect(one(holder(210, false, [])).fix.action).toBe('move')
  })

  it('SRS-28 AC-11 FR-8.6 a card placed by a layout is not moved or cut', () => {
    const inFlex = (id, y) => board(`f${id}`, 100, y, 200, 100, [C(id, 100, y)], { fills: [], opaque: false, clip: false, layout: 'flex' })
    expect(one(grey([inFlex('A', 100), inFlex('B', 200)])).fix.action).toBe('none')
  })

  const column = () => [C('A', 100, 100), C('B', 100, 200)]
  const action = (kids) => touching(grey(kids))[0].fix.action

  it('SRS-28 AC-11 FR-8.6 a card that hangs partly off a surface: text only', () => {
    expect(action([rect('bg', 90, 90, 220, 300, DARK), ...column()])).toBe('move')
    expect(action([rect('bg', 150, 90, 300, 300, DARK), ...column()])).toBe('none')
    // drawn after the cards, or wholly inside a card, it is not something they hang off
    expect(action([...column(), rect('far', 500, 90, 20, 20, DARK)])).toBe('move')
  })

  it('SRS-28 AC-11 FR-8.6 no move puts another shape side by side with a card, or makes their side longer', () => {
    // beside the run, touching B by its corner only: the move would give the two a shared side
    expect(action([...column(), C('side', 300, 300, 100, 60)])).not.toBe('move')
    // already side by side with B for 20 px: the move would make it 36
    expect(action([...column(), rect('side', 300, 280, 100, 60, DARK)])).not.toBe('move')
    // as long before as after
    expect(action([...column(), rect('side', 300, 240, 100, 20, DARK)])).toBe('move')
  })

  it('SRS-28 AC-11 FR-8.6 what a card hides stays hidden', () => {
    const under = (y) => rect('h', 120, y, 40, 20, DARK)
    expect(action([under(260), ...column()])).toBe('move')
    expect(action([under(205), ...column()])).not.toBe('move')
    // drawn over the card and not part of it
    expect(action([C('A', 100, 100), board('B', 100, 200, 200, 100, [], { fills: [solid(W)] }), under(260)])).not.toBe('move')
  })

  it('SRS-28 AC-11 FR-8.6 a shortened card keeps 8 px to what is drawn on it', () => {
    const held = (y, h = 20) => [C('A', 100, 100), rect('mark', 120, y, 40, h, DARK), C('B', 100, 200)]
    const cut = (kids) => touching(tight(kids))[0].fix.action
    // A would end at 184
    expect([cut(held(156)), cut(held(157))]).toEqual(['resize', 'none'])
    // a text whose box, not only its line, would stick out
    const note = text('note', 120, 150, 60, 36, { textBounds: { x: 120, y: 150, width: 60, height: 20 } })
    expect(cut([C('A', 100, 100), note, C('B', 100, 200)])).toBe('none')
  })

  it('SRS-28 AC-11 FR-8.6 a board that was not read is not shortened', () => {
    expect(touching(tight([C('A', 100, 100), C('B', 100, 200)]))[0].fix.action).toBe('resize')
    expect(touching(tight([board('A', 100, 100, 200, 100, [], { fills: [solid(W)], unread: true }), C('B', 100, 200)]))[0].fix.action).toBe('none')
  })

  it('SRS-28 AC-11 FR-8.6 a shape drawn over a card stops the move, however far it goes on', () => {
    expect(action([...column(), rect('n', 250, 280, 40, 80, DARK)])).not.toBe('move')
    expect(action([...column(), rect('n', 100, 500, 200, 20, DARK)])).toBe('move') // far ahead
  })

  it('SRS-28 AC-11 FR-8.6 a badge over the start of a card does not stop its shortening', () => {
    expect(touching(tight([C('A', 100, 100), rect('badge', 80, 80, 40, 40, DARK), C('B', 100, 200)]))[0].fix.action).toBe('resize')
  })

  it('SRS-28 AC-11 FR-8.6 a card cut off by its holder is not shortened', () => {
    // B is drawn first, so what A hides under it is only seen in A's own box
    const under = (h) => tight([C('B', 100, 200), board('w', 100, 100, 200, 100, [C('A', 100, 100, 200, h)], { fills: [], opaque: false, clip: true })])
    expect(touching(under(100))[0].fix.action).toBe('resize')
    expect(touching(under(250))[0].fix.action).toBe('none') // the cut would end where A is not seen
  })

  it('SRS-28 AC-11 FR-8.6 a second run finds nothing more to do', () => {
    const tree = grey([C('A', 100, 100), C('B', 100, 200)])
    const after = holds(tree, one(tree))
    expect(all(after)).toEqual([])
  })

  it('SRS-28 AC-11 FR-8.6 random clusters: every fix clears the finding and adds no other', () => {
    const r = rng(0x5e28c)
    const count = { gap: 0, move: 0, resize: 0, none: 0 }
    for (let i = 0; i < 2000; i += 1) {
      const tree = randomTouching(r)
      for (const f of touching(tree)) {
        count[f.fix.action] += 1
        if (f.fix.action === 'gap') {
          // the layout places its cards again: push each one by the gap times its place
          const P = findNode(tree, f.fix.shapeId)
          const at = P.dir === 'row' ? 'x' : 'y'
          const order = P.children.map((c) => c.id)
          const moves = P.children.map((c) => ({ shapeId: c.id, dx: at === 'x' ? order.indexOf(c.id) * f.fix.value : 0, dy: at === 'y' ? order.indexOf(c.id) * f.fix.value : 0 }))
          holds(mapTree(tree, (n) => (n.id === P.id ? { ...n, rowGap: 0, columnGap: 0 } : n)), { ...f, fix: { moves, text: f.fix.text } })
        } else if (f.fix.moves) holds(tree, f)
      }
    }
    // eslint-disable-next-line no-console
    console.log(`SRS-28 Q-11 random touching: ${JSON.stringify(count)}`)
    for (const k of Object.keys(count)) expect(count[k], k).toBeGreaterThan(20)
  }, 60000)

  it('SRS-28 AC-11 FR-8.5 FR-8.6 random rows and stacks in a band: applying the fixes one by one ends with no Q-11, and no fix adds one', () => {
    const r = rng(0x5e28d)
    const stats = { fixes: 0, merged: 0, left: 0 }
    for (let i = 0; i < 1000; i += 1) {
      let tree = randomRunInBand(r)
      for (let step = 0; step < 12; step += 1) {
        const before = all(tree)
        const f = before.find((g) => g.fix.moves)
        if (!f) { if (before.length) stats.left += 1; break }
        stats.fixes += 1
        if (f.measured.kind === 'merged') stats.merged += 1
        const after = applyFix28(tree, f.fix)
        const key = (g) => `${g.measured.kind} ${ids(g).sort().join()}`
        const known = new Set(before.map(key))
        const added = all(after).filter((g) => !known.has(key(g))).map((g) => `${g.message} after ${f.fix.text} in ${JSON.stringify(tree)}`)
        expect(added).toEqual([])
        tree = after
      }
    }
    // eslint-disable-next-line no-console
    console.log(`SRS-28 Q-11 runs in a band: ${JSON.stringify(stats)}`)
    expect(stats.merged).toBeGreaterThan(100)
  }, 60000)
})

describe('SRS-28 AC-11 touching cards: scope, both kinds, B-3', () => {
  const need = neededFields(['Q-11', 'Q-12'])
  const run = (tree, opts) => {
    const built = buildLintTree(fakePenpot(tree).penpot, { need, ...opts })
    return lintDesign(built.root, { rules: ['Q-11'], pageBackground: built.pageBackground }).findings.map((f) => `${f.key} ${f.message}`)
  }

  it('SRS-28 AC-11 FR-8.4 the same finding, with the same key, when one card of the cluster is checked', () => {
    const tree = grey([C('A', 100, 100), C('B', 100, 200), C('c', 100, 300)])
    const page_ = run(tree, { scope: 'page' })
    expect(page_).toHaveLength(1)
    for (const shapeIds of [['A'], ['B'], ['c'], ['S']]) expect(run(tree, { shapeIds }), shapeIds[0]).toEqual(page_)
    // a shape away from the cluster: the cluster is not reported
    expect(run(grey([C('A', 100, 100), C('B', 100, 200), C('far', 500, 600)]), { shapeIds: ['far'] })).toEqual([])
  })

  it('SRS-28 AC-11 FR-8.5 both kinds in one design', () => {
    const tree = scr([board('band', 0, 0, 800, 400, [C('A', 100, 200, 200, 200)], { fills: [solid(G)] }), board('low', 0, 500, 800, 400, [C('B', 100, 600), C('c', 100, 700)], { fills: [solid(G)] })])
    expect(all(tree).map((f) => `${f.measured.kind} ${ids(f).join()}`).sort()).toEqual(['merged A', 'touching B,c'])
  })

  // three blocks 200 wide, one above the other on grey, with the given gaps between them
  const stack = (gaps, extra = () => ({}), { h = 100, kids = [], fill = G, x = 100, w = 200 } = {}) => {
    let y = 100
    const rows = [0, ...gaps].map((g, i) => {
      y += (i ? h : 0) + g
      return board(`r${i}`, x, y, w, h, [], { fills: [solid(W)], ...extra(i) })
    })
    return scr([...rows, ...kids], { fills: [solid(fill)] })
  }
  const b3 = (tree, rules = ['B-3', 'Q-11']) => lintDesign(tree, { rules, pageBackground: '#e8e9ea' }).findings.filter((f) => f.rule === 'B-3').map((f) => f.fix.value)

  it('SRS-28 AC-11 FR-8.7 B-3 does not advise making two touching cards of one colour touch', () => {
    expect(b3(stack([0, 0, 3]))).toEqual([16])
    expect(b3(stack([0, 3]))).toEqual([16])
  })

  it('SRS-28 AC-11 FR-8.7 B-3 keeps its advice when Q-11 does not run', () => {
    expect(b3(stack([0, 0, 3]), ['B-3'])).toEqual([0])
  })

  it('SRS-28 AC-11 FR-8.7 B-3 keeps a gap that is not 0', () => {
    expect(b3(stack([12, 12, 14]))).toEqual([12])
    expect(b3(stack([0, 3, 3]))).toEqual([3])
  })

  it.each([
    ['full-width sections', stack([0, 0, 3], undefined, { x: 0, w: 800 })],
    ['white on white', stack([0, 0, 3], undefined, { fill: W })],
    ['a stroke of their own', stack([0, 0, 3], () => ({ strokes: [{ color: '#888888', opacity: 1, width: 1 }] }))],
    ['a shadow', stack([0, 0, 3], () => ({ shadows: [{}] }))],
    ['lines at the seams', stack([0, 0, 3], undefined, { kids: [rect('l1', 100, 199.5, 200, 1, DARK), rect('l2', 100, 299.5, 200, 1, DARK)] })],
    ['rectangles that hold nothing', scr([0, 100, 203].map((y, i) => rect(`r${i}`, 100, 100 + y, 200, 100, { fills: [solid(W)] })), { fills: [solid(G)] })],
    ['other colours', stack([0, 0, 3], (i) => ({ fills: [solid(i % 2 ? '#333333' : W)] }))],
    ['rows of 60 px', stack([0, 0, 3], undefined, { h: 60 })],
  ])('SRS-28 AC-11 FR-8.7 B-3 control: %s', (_, tree) => {
    expect(all(tree).filter((f) => f.measured.kind === 'touching')).toEqual([])
    expect(b3(tree)).toEqual([0])
  })
})

describe('SRS-28 AC-9 touching cards: cost', () => {
  it('SRS-28 AC-9 NFR-2 200 touching cards on one screen take under 100 ms', () => {
    const kids = Array.from({ length: 200 }, (_, i) => C(`c${i}`, 100 + (i % 4) * 200, 100 + Math.floor(i / 4) * 100))
    const tree = page([board('S', 0, 0, 1000, 6000, kids, { fills: [solid(G)] })])
    let best = Infinity
    for (let k = 0; k < 5; k += 1) {
      const start = performance.now()
      lintDesign(tree, { rules: ['Q-11'] })
      best = Math.min(best, performance.now() - start)
    }
    // eslint-disable-next-line no-console
    console.log(`SRS-28 Q-11 on 200 touching cards: ${best.toFixed(1)} ms`)
    expect(best).toBeLessThan(100)
  }, 30000)
})
