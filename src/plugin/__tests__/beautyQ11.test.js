// SRS-28 rule Q-11, merged surfaces: detection (AC-1), exemptions (AC-2), the fix (AC-3), the scope of a check (AC-8) and cost (AC-9).
import { describe, it, expect } from 'vitest'
import { lintDesign, neededFields } from '../beautyLint'
import { buildLintTree } from '../beautyTree'
import { board, fakePenpot, findNode, group, mapTree, page, rect, rng, solid, text } from './beautyFixtures'
import { shiftTree } from './srs17Fixtures'
import { AT, G, W, applyFix28, band, box, card, cardKids, flat, keyset, lint, randomCardOnBand, scr, userCase } from './srs28Fixtures'

const SIDES = ['top', 'bottom', 'left', 'right']
const DIM = { top: ['shorter', 'taller', 'above'], bottom: ['shorter', 'taller', 'below'], left: ['narrower', 'wider', 'left of'], right: ['narrower', 'wider', 'right of'] }
const WHERE = { top: 'above it', bottom: 'below it', left: 'to its left', right: 'to its right' }
const OTHER = ['Q-2', 'Q-5', 'Q-6', 'Q-11', 'Q-12']
const sidesOf = (f) => f.measured.sides.map((s) => s.side)
const summary = (tree) => lint(tree).map((f) => `${f.shapes[0].id} ${sidesOf(f).join('+')}`)
const one = (tree) => {
  const found = lint(tree)
  expect(found).toHaveLength(1)
  return found[0]
}
/** Is the text within 0.05 px of that edge of the shape? */
const onEdge = (tree, textId, shapeId, side) => {
  const t = findNode(tree, textId)
  const u = findNode(tree, shapeId)
  const d = { left: t.x - u.x, right: u.x + u.width - t.x - t.width, top: t.y - u.y, bottom: u.y + u.height - t.y - t.height }[side]
  return Math.abs(d) <= 0.05
}
/** Does the text lie past the band's end, on a side where the card stuck out? It sat on white there, not on its band. */
const stuckOut = (tree, f, textId) => f.measured.sides.some((s) => {
  if (s.how !== 'overhang' && s.by <= s.gap) return false
  const t = findNode(tree, textId)
  const band = findNode(tree, 'B')
  return { left: t.x < band.x, right: t.x + t.width > band.x + band.width, top: t.y < band.y, bottom: t.y + t.height > band.y + band.height }[s.side]
})
/**
 * FR-3.4, the one finding a fix may bring up: a Q-12 on the card for a text that already sat on an edge of the card that
 * could not be seen there (the merged edge, or a side of the part that stuck out of the band). Now it can.
 */
const revealed = (tree, f, g, before) => {
  const card = f.shapes[0].id
  if (g.rule !== 'Q-12' || g.container.id !== card) return false
  const told = (id, side) => before.some((b) => b.rule === 'Q-12' && b.container.id === card && b.shapes.some((s) => s.id === id) && b.measured.sides.includes(side))
  const after = applyFix28(tree, f.fix)
  return g.shapes.every((t) => {
    const flushOn = g.measured.sides.filter((side) => onEdge(after, t.id, card, side))
    // each text, on each side: it was on that edge before the fix, and it was either told so or could not be seen there
    return flushOn.length > 0 && flushOn.every((side) => onEdge(tree, t.id, card, side) && (told(t.id, side) || sidesOf(f).includes(side) || stuckOut(tree, f, t.id)))
  })
}
/** FR-3.4: with the fix applied the card's finding is gone and Q-2, Q-5, Q-6, Q-11 and Q-12 report nothing new. */
const fixHolds = (tree, f) => {
  const after = applyFix28(tree, f.fix)
  // a touching finding on the same shape is another one: it is checked below, as any other that was there before
  expect(lint(after).filter((g) => g.measured.kind === f.measured.kind && g.shapes[0].id === f.shapes[0].id)).toEqual([])
  const before = lint(tree, OTHER)
  const known = keyset(before)
  const fresh = lint(after, OTHER).filter((g) => !known.has([...keyset([g])][0]))
  expect(fresh.filter((g) => !revealed(tree, f, g, before)).map((g) => g.message), f.fix.text).toEqual([])
  return after
}
/** A card (x, y, w, h) whose second text ends 16 px from its bottom. */
const low = (x, y, w, h) => board('K', x, y, w, h, [text('t1', x + 16, y + 16, 100, 20), text('t2', x + 16, y + h - 36, 150, 20)], { name: 'Card', fills: [solid(W)] })
/** A card whose second text is right-aligned and ends 16 px from its right edge. */
const wide = (x, y, w, h) => board('K', x, y, w, h, [text('t1', x + 16, y + 16, 100, 20), text('t2', x + w - 136, y + 48, 120, 20, { align: 'right' })], { name: 'Card', fills: [solid(W)] })
const stroke = (color, opacity = 1) => ({ strokes: [{ color, opacity, width: 1 }] })
const panel = (id, x, y, w, h, extra = {}) => [rect(id, x, y, w, h, { fills: [solid(W)], ...extra }), text(`t-${id}`, x + 16, y + 16, 50, 20)]

describe('SRS-28 AC-1 Q-11 detection', () => {
  it.each(SIDES)('SRS-28 AC-1 FR-2.2 the card ends where its band ends, on the %s edge', (side) => {
    const f = one(userCase(side))
    const [smaller, larger, where] = DIM[side]
    expect(f).toMatchObject({ rule: 'Q-11', level: 'warning', container: { id: 'B' } })
    expect(f.shapes.map((s) => s.id)).toEqual(['K'])
    expect(f.measured).toEqual({ kind: 'merged', sides: [{ side, how: 'flush', overhang: 0, gap: 16, by: 16 }], colour: W })
    expect(f.limit).toBe(16)
    expect(f.excess).toBe(1)
    expect(f.message).toBe(`"Card" merges with the area ${where} "Band": they touch and have the same colour`)
    expect(f.fix.text).toBe(`Make "Card" 16 px ${smaller} or "Band" 16 px ${larger}, to leave 16 px of "Band" ${WHERE[side]}`)
  })

  const OVER = { top: [200, 180, 300, 220], bottom: [200, 300, 300, 320], left: [80, 300, 320, 200], right: [400, 300, 320, 200] }
  it.each(SIDES)('SRS-28 AC-1 FR-2.2 the card sticks 20 px out of its band on the %s edge; clipped it reads as flush', (side) => {
    const f = one(scr([box([card(...OVER[side])], { clip: false })]))
    expect(f.measured.sides).toEqual([{ side, how: 'overhang', overhang: 20, gap: 16, by: 36 }])
    expect(f.message).toBe('"Card" sticks 20 px out of "Band" onto an area of its own colour')
    const clipped = one(scr([box([card(...OVER[side])])]))
    expect(clipped.measured.sides).toEqual([{ side, how: 'flush', overhang: 0, gap: 16, by: 36 }])
  })

  it('SRS-28 AC-1 FR-2.7 a card in the corner of its band gives one finding with both sides', () => {
    const br = one(scr([box([card(400, 300, 300, 300)])]))
    expect(sidesOf(br).join('+')).toBe('right+bottom')
    expect(sidesOf(br)).toEqual(['right', 'bottom'])
    expect(br.message).toBe('"Card" merges with what is next to it at the right and bottom: they touch and have the same colour')
    expect(br.fix.text).toBe('Make "Card" 16 px narrower and 16 px shorter, to leave 16 px to its right and 16 px below it (or make "Band" 16 px wider and 16 px taller)')
    expect(sidesOf(one(scr([box([card(100, 200, 300, 200)])]))).join('+')).toBe('left+top')
  })

  it('SRS-28 AC-1 FR-2.7 two opposite edges', () => {
    const tb = one(scr([box([card(200, 200, 300, 400)])]))
    expect(sidesOf(tb).join('+')).toBe('top+bottom')
    expect(tb.fix.text).toContain('32 px shorter')
    expect(sidesOf(one(scr([box([card(100, 300, 600, 200)])]))).join('+')).toBe('left+right')
  })

  it('SRS-28 AC-1 FR-2.3 a full-width card in a full-width band, nested and flat', () => {
    for (const draw of [(x, y, w, h) => scr([band([card(x, y, w, h)], 200, 400, { clip: false })]), (x, y, w, h) => scr([rect('B', 0, 200, 800, 400, { name: 'Band', fills: [solid(G)] }), ...flat(x, y, w, h)])]) {
      expect(summary(draw(0, 300, 800, 300))).toEqual(['K bottom'])
      expect(summary(draw(0, 200, 800, 300))).toEqual(['K top'])
      expect(summary(draw(0, 200, 800, 400))).toEqual(['K top+bottom'])
      expect(summary(draw(0, 300, 800, 320))).toEqual(['K bottom'])
    }
  })

  it('SRS-28 AC-1 FR-2.3 a card at the screen edge', () => {
    expect(summary(scr([band([card(0, 300, 300, 300)])]))).toEqual(['K bottom'])
    expect(summary(scr([board('B', 0, 200, 600, 400, [card(0, 300, 600, 300)], { name: 'Band', fills: [solid(G)] })]))).toEqual(['K right+bottom'])
  })

  it('SRS-28 AC-1 FR-2.3 three rows that fill a full-width band: the first reports its top, the last its bottom', () => {
    const row = (id, y, h) => board(id, 0, y, 800, h, [text(`t-${id}`, 16, y + 16, 50, 20)], { fills: [solid(W)] })
    expect(summary(scr([band([row('r1', 200, 130), row('r2', 330, 140), row('r3', 470, 130)])]))).toEqual(['r1 top', 'r3 bottom'])
  })

  it('SRS-28 AC-1 FR-2.2 a neighbour of the card\'s colour that shares no edge', () => {
    const below = one(scr([card(100, 300, 300, 200), board('N', 0, 500, 800, 60, [text('n1', 16, 516, 80, 20)], { name: 'Footer', fills: [solid(W)] })], { fills: [solid(G)] }))
    expect(below.measured.sides).toEqual([{ side: 'bottom', how: 'neighbour', overhang: 0, gap: 16, by: 16 }])
    expect(below.container.id).toBe('N')
    expect(below.message).toBe('"Card" merges with "Footer" below it: they touch and have the same colour')
    expect(below.fix.text).toBe('Make "Card" 16 px shorter, to leave 16 px between them')
    const right = one(scr([card(100, 300, 300, 200), board('N', 400, 100, 60, 800, [text('n1', 416, 116, 40, 20)], { name: 'Panel', fills: [solid(W)] })], { fills: [solid(G)] }))
    expect([sidesOf(right).join('+'), right.measured.sides[0].how, right.container.id]).toEqual(['right', 'neighbour', 'N'])
  })

  it('SRS-28 AC-1 FR-2.1 a flat drawing: band, card and texts as siblings', () => {
    const B = rect('B', 100, 200, 600, 400, { name: 'Band', fills: [solid(G)] })
    expect(summary(scr([B, ...flat(200, 300, 300, 300)]))).toEqual(['K bottom'])
    expect(summary(scr([B, ...flat(400, 300, 300, 300)]))).toEqual(['K right+bottom'])
  })

  it('SRS-28 AC-1 FR-1.5 #f7f7f7 under a white card is a band, #fefefe is not', () => {
    const on = (fill) => lint(scr([box([card(...AT.bottom)], { fills: [solid(fill)] })]))
    expect(on('#f7f7f7')).toHaveLength(1)
    expect(on('#fefefe')).toEqual([])
  })

  it('SRS-28 AC-1 FR-2.2 the limit: 0.25 px before the band\'s end is reported, 0.5 px and 16 px are not', () => {
    const at = (end) => lint(scr([box([card(200, 300, 300, end - 300)])])).length
    expect([600, 599.75, 599.5, 584].map(at)).toEqual([1, 1, 0, 0])
  })
})

describe('SRS-28 AC-2 Q-11 exemptions', () => {
  const quiet = (tree) => expect(lint(tree)).toEqual([])
  /** One finding, of the touching kind. */
  const touch = (tree) => {
    const f = one(tree)
    expect(f.measured.kind).toBe('touching')
    return f
  }

  it('SRS-28 AC-2 FR-2.7 three or four merged edges (a split layout)', () => {
    quiet(scr([box([card(100, 300, 600, 300)])]))
    quiet(scr([box([card(100, 200, 600, 400)])]))
  })

  it('SRS-28 AC-2 FR-2.3 plain full-width sections', () => {
    quiet(scr([...panel('hdr', 0, 0, 800, 100, { fills: [solid(G)] }), ...panel('body', 0, 100, 800, 500)]))
    quiet(scr([board('body', 0, 100, 800, 900, [text('tb', 16, 116, 50, 20)], { name: 'Body', fills: [solid(W)] })], { fills: [solid(G)] }))
    const sec = (id, y, h, fill) => board(id, 0, y, 800, h, [text(`t-${id}`, 16, y + 16, 50, 20)], { fills: [solid(fill)] })
    quiet(scr([sec('s1', 0, 300, W), sec('s2', 300, 300, G), sec('s3', 600, 400, W)]))
    quiet(scr([card(0, 700, 800, 300)], { fills: [solid(G)] }))
  })

  it('SRS-28 AC-2 FR-2.1 a wrapper on its own colour', () => {
    const sec = (inner) => scr([board('Sec', 100, 200, 600, 400, [inner], { name: 'Section', fills: [solid(W)] })], { fills: [solid(G)] })
    expect(lint(sec(card(100, 200, 300, 200))).filter((f) => f.shapes[0].id === 'K')).toEqual([])
    expect(lint(sec(card(100, 200, 600, 200))).filter((f) => f.shapes[0].id === 'K')).toEqual([])
  })

  it('SRS-28 AC-2 FR-2.1 too small, the screen itself, a rectangle that holds nothing', () => {
    quiet(scr([box([card(200, 520, 300, 80)])]))
    quiet(scr([box([card(620, 300, 80, 200)])]))
    quiet(scr([box([board('Button', 200, 540, 160, 60, [text('bt', 250, 560, 48, 20)], { fills: [solid(W)] })])]))
    quiet(page([board('S', 0, 0, 800, 1000, [text('h', 16, 16, 50, 20)], { name: 'Home', fills: [solid(W)] })]))
    quiet(scr([box([rect('K', ...AT.bottom, { fills: [solid(W)] })])]))
  })

  it('SRS-28 AC-2 FR-2.4 stacked rows and columns of the same size: no card merges with a band, the two touch', () => {
    touch(scr([...panel('a', 100, 100, 300, 200), ...panel('b', 100, 300, 300, 200)], { fills: [solid(G)] }))
    touch(scr([...panel('a', 100, 200, 300, 300), ...panel('b', 400, 200, 300, 300)], { fills: [solid(G)] }))
  })

  it('SRS-28 AC-11 FR-8.1 peers that are cards are one touching finding, not quiet (D-10)', () => {
    const grey = (kids) => scr(kids, { fills: [solid(G)] })
    touch(grey([...panel('a', 100, 200, 300, 300), ...panel('b', 400, 200, 300, 200)]))
    touch(grey([...panel('a', 100, 200, 300, 300), ...panel('b', 400, 300, 300, 200)]))
    touch(grey([...panel('a', 100, 100, 300, 200), ...panel('b', 100, 300, 500, 200)]))
    const cells = [0, 1, 2].flatMap((r) => [0, 1, 2].flatMap((c) => panel(`c${r}${c}`, 100 + c * 200, 100 + r * 100, 200, 100)))
    expect(touch(grey(cells)).shapes).toHaveLength(9)
    expect(touch(grey([0, 1, 2].map((r) => board(`row${r}`, 100, 100 + r * 100, 600, 100, [0, 1, 2].map((c) => board(`c${r}${c}`, 100 + c * 200, 100 + r * 100, 200, 100, [text(`t${r}${c}`, 116 + c * 200, 116 + r * 100, 50, 20)], { fills: [solid(W)] })), { fills: [] })))).shapes).toHaveLength(9)
  })

  it('SRS-28 AC-2 FR-2.9 a peer that is not a card is quiet', () => {
    // 80 px high: not a card
    quiet(scr([...panel('a', 100, 200, 300, 80), ...panel('b', 400, 200, 300, 80)], { fills: [solid(G)] }))
  })

  it('SRS-28 AC-2 FR-2.9 shapes that touch and are not peers give one finding', () => {
    const count = (kids) => lint(scr(kids, { fills: [solid(G)] })).length
    expect(count([...panel('a', 100, 200, 300, 300), ...panel('b', 400, 250, 300, 200)])).toBe(1)
    expect(count([...panel('a', 100, 100, 200, 200), ...panel('b', 100, 300, 700, 400)])).toBe(1)
    expect(count([...panel('a', 100, 200, 200, 150), ...panel('b', 300, 200, 300, 600)])).toBe(1)
  })

  it('SRS-28 AC-2 FR-2.5 a line at the seam, past the card or in its last pixel', () => {
    const line = { fills: [solid('#dddddd')] }
    quiet(scr([box([card(...AT.bottom)]), rect('ln', 100, 600, 600, 1, line)]))
    quiet(scr([box([board('K', ...AT.bottom, [...cardKids(200, 300), rect('ln', 200, 599, 300, 1, line)], { name: 'Card', fills: [solid(W)] })])]))
    quiet(scr([box([card(...AT.right)]), rect('ln', 700, 200, 1, 400, line)]))
    quiet(scr([box([board('K', ...AT.right, [...cardKids(400, 300), rect('ln', 699, 300, 1, 200, line)], { name: 'Card', fills: [solid(W)] })])]))
  })

  it('SRS-28 AC-2 FR-2.6 a stroke or a shadow separates', () => {
    quiet(userCase('bottom', stroke('#cccccc')))
    quiet(userCase('bottom', { shadows: [{ inner: false }] }))
    quiet(userCase('bottom', { shadows: [{ inner: true }] }))
    quiet(scr([box([card(...AT.bottom)], stroke('#cccccc'))]))
    quiet(scr([card(100, 300, 300, 200), board('N', 0, 500, 800, 300, [text('n1', 16, 516, 80, 20)], { name: 'Footer', fills: [solid(W)], ...stroke('#cccccc') })], { fills: [solid(G)] }))
    expect(lint(userCase('bottom', stroke(W)))).toHaveLength(1)
    expect(lint(userCase('bottom', stroke('#cccccc', 0.05)))).toHaveLength(1)
  })

  it('SRS-28 AC-2 FR-1.3 what is not a plain colour', () => {
    quiet(scr([box([card(...AT.bottom)], { fills: [{ kind: 'gradient' }] })]))
    quiet(scr([box([card(...AT.bottom)]), rect('img', 100, 600, 600, 40, { fills: [{ kind: 'image' }] })]))
    quiet(scr([box([card(...AT.bottom)], { blendMode: 'multiply' })]))
    quiet(scr([box([{ ...group('g', [card(...AT.bottom)]), rotation: 30 }])]))
  })

  it('SRS-28 AC-2 FR-2.3 a shape drawn after the card is not its band', () => {
    quiet(scr([card(100, 300, 300, 300), rect('o', 0, 500, 150, 100, { fills: [solid(G)] })]))
  })

  it('SRS-28 AC-2 FR-2.1 a tab that merges into its panel', () => {
    quiet(scr([board('tab', 100, 260, 120, 40, [text('tt', 130, 270, 48, 20)], { name: 'Tab', fills: [solid(W)] }), board('P', 100, 300, 600, 300, [text('pt', 116, 340, 80, 20)], { name: 'Panel', fills: [solid(W)] })], { fills: [solid(G)] }))
  })

  it('SRS-28 AC-2 FR-2.8 a board card with a background rectangle of its box gives one finding', () => {
    const K = board('K', ...AT.bottom, [rect('bg', ...AT.bottom, { fills: [solid(W)] }), ...cardKids(200, 300)], { name: 'Card', fills: [solid(W)] })
    expect(lint(scr([box([K])]))).toHaveLength(1)
  })

  it('SRS-28 AC-2 FR-1.3 at most 200 cards are looked at, and a screen not read in full is skipped', () => {
    const many = Array.from({ length: 250 }, (_, i) => {
      const x = (i % 5) * 400; const y = Math.floor(i / 5) * 400
      return board(`B${i}`, x, y, 380, 380, [board(`K${i}`, x + 40, y + 40, 300, 340, [text(`t${i}`, x + 56, y + 56, 100, 20)], { fills: [solid(W)] })], { fills: [solid(G)] })
    })
    const found = lintDesign(page([board('S', 0, 0, 2000, 20000, many, { name: 'Home', fills: [solid(W)] })]), { rules: ['Q-11'] }).findings
    expect(found.length).toBeGreaterThan(0)
    expect(found.length).toBeLessThanOrEqual(200)
    quiet(scr([box([card(...AT.bottom)]), rect('x', 0, 900, 10, 10, { cut: 'time' })]))
  })
})

describe('SRS-28 AC-3 Q-11 fix', () => {
  it('SRS-28 AC-3 FR-3.2 the gap is the card\'s inset on the opposite side when it is 8 to 64 px, else 16', () => {
    const bottom = one(scr([box([card(200, 240, 300, 360)])]))
    expect([bottom.measured.sides[0].gap, bottom.measured.sides[0].by]).toEqual([40, 40])
    expect(bottom.fix.text).toContain('40 px')
    expect(one(scr([box([card(140, 300, 560, 200)])])).measured.sides[0]).toMatchObject({ side: 'right', gap: 40, by: 40 })
  })

  it.each([
    ['bottom', { dx: 0, dy: 0, height: 284 }],
    ['top', { dx: 0, dy: 16, height: 184 }],
    ['right', { dx: 0, dy: 0, width: 284 }],
    ['left', { dx: 16, dy: 0, width: 284 }],
  ])('SRS-28 AC-3 FR-3.3 make the card smaller on the %s edge', (side, move) => {
    const tree = userCase(side)
    const f = one(tree)
    expect(f.fix).toMatchObject({ action: 'resize', shapeId: 'K', moves: [{ shapeId: 'K', ...move }] })
    fixHolds(tree, f)
  })

  it('SRS-28 AC-3 FR-3.3 two edges: one move on the card', () => {
    const corner = scr([box([card(400, 300, 300, 300)])])
    expect(one(corner).fix.moves).toEqual([{ shapeId: 'K', dx: 0, dy: 0, width: 284, height: 284 }])
    fixHolds(corner, one(corner))
    const both = scr([box([card(200, 200, 300, 400)])])
    expect(one(both).fix.moves).toEqual([{ shapeId: 'K', dx: 0, dy: 16, height: 368 }])
    fixHolds(both, one(both))
  })

  it('SRS-28 AC-3 FR-3.3 make the band larger when the content is tight', () => {
    const bottom = scr([box([low(...AT.bottom)])])
    expect(one(bottom).fix).toMatchObject({ shapeId: 'B', height: 416, moves: [{ shapeId: 'B', dx: 0, dy: 0, height: 416 }] })
    fixHolds(bottom, one(bottom))
    const right = scr([box([wide(...AT.right)])])
    expect(one(right).fix).toMatchObject({ shapeId: 'B', width: 616, moves: [{ shapeId: 'B', dx: 0, dy: 0, width: 616 }] })
    fixHolds(right, one(right))
  })

  it('SRS-28 AC-3 FR-3.3 mixed: the card gets shorter and the band wider', () => {
    const tree = scr([box([wide(400, 300, 300, 300)])])
    const f = one(tree)
    expect(f.fix.moves).toEqual([{ shapeId: 'B', dx: 0, dy: 0, width: 616 }, { shapeId: 'K', dx: 0, dy: 0, height: 284 }])
    fixHolds(tree, f)
  })

  it('SRS-28 AC-3 FR-3.3 blocked: no moves, and the text still names the options', () => {
    const next = rect('N', 0, 610, 800, 100, { fills: [solid(G)] })
    const f = one(scr([box([low(...AT.bottom)]), next]))
    expect(f.fix.action).toBe('none')
    expect(f.fix.moves).toBeUndefined()
    expect(f.fix.text).toBe('Make "Card" 16 px shorter or "Band" 16 px taller, to leave 16 px of "Band" below it')
    const two = one(scr([box([low(400, 300, 300, 300)]), next])).fix
    expect([two.action, two.moves]).toEqual(['none', undefined])
  })

  it.each([
    [[200, 300, 300, 300], 'Set the bottom padding of "Band" to 16 px'],
    [[400, 300, 300, 200], 'Set the right padding of "Band" to 16 px'],
    [[400, 300, 300, 300], 'Set the right and bottom padding of "Band" to 16 px'],
  ])('SRS-28 AC-3 FR-3.3 a card placed by a flex layout, at %j', (at, wanted) => {
    const f = one(scr([box([card(...at)], { layout: 'flex', dir: 'row', paddingTop: 100, paddingLeft: at[0] - 100 })]))
    expect(f.fix).toMatchObject({ action: 'padding', shapeId: 'B', value: 16, text: wanted })
    expect(f.fix.moves).toBeUndefined()
  })

  it('SRS-28 AC-3 FR-3.3 on the low side the band is not grown by moves', () => {
    expect(one(scr([box([low(200, 200, 300, 200)])])).fix.action).toBe('none')
  })

  it('SRS-28 AC-3 FR-3.4 random designs: every fix with moves clears the finding and adds no other', () => {
    const r = rng(0x5e28b)
    let withMoves = 0; let textOnly = 0
    const variants = {}
    for (let i = 0; i < 2000; i += 1) {
      const tree = randomCardOnBand(r)
      for (const f of lint(tree)) {
        if (f.measured.kind === 'touching') continue // the touching kind has its own generator (beautyQ11Touching)
        const v = sidesOf(f).join('+'); variants[v] = (variants[v] ?? 0) + 1
        if (!f.fix.moves) { textOnly += 1; continue }
        withMoves += 1
        fixHolds(tree, f)
      }
    }
    // eslint-disable-next-line no-console
    console.log(`SRS-28 Q-11 random fix: ${withMoves} with moves, ${textOnly} text only, ${JSON.stringify(variants)}`)
    expect(withMoves).toBeGreaterThan(100)
    for (const v of ['left', 'right', 'top', 'bottom', 'left+right', 'left+top', 'left+bottom', 'right+top', 'right+bottom', 'top+bottom']) expect(variants[v], v).toBeGreaterThan(0)
  }, 30000)

  it('SRS-28 AC-3 NFR-4 a moved design keeps its keys, and nesting keeps the finding', () => {
    const tree = userCase('bottom')
    expect(lint(shiftTree(tree, 137.25, -48.5)).map((f) => f.key)).toEqual(lint(tree).map((f) => f.key))
    const nested = scr([board('sec', 0, 100, 800, 700, [box([card(...AT.bottom)])], { name: 'Wrap', fills: [solid(W)] })])
    expect(lint(nested).map((f) => [f.key, f.message])).toEqual(lint(tree).map((f) => [f.key, f.message]))
  })

  it('SRS-28 AC-3 NFR-6 a design turned a quarter gives the same findings with the sides turned', () => {
    const turn = (tree) => mapTree(tree, (n) => ({ ...n, x: n.y, y: n.x, width: n.height, height: n.width }))
    const TURNED = { left: 'top', top: 'left', right: 'bottom', bottom: 'right' }
    const next = rect('N', 0, 610, 800, 100, { fills: [solid(G)] })
    for (const tree of [userCase('bottom'), userCase('top'), scr([box([card(400, 300, 300, 300)])]), scr([box([card(200, 300, 300, 320)], { clip: false })]), scr([box([card(...AT.bottom)]), next])]) {
      const want = lint(tree).map((f) => f.measured.sides.map((s) => ({ ...s, side: TURNED[s.side] })).sort((a, b) => a.side.localeCompare(b.side)))
      const got = lint(turn(tree)).map((f) => [...f.measured.sides].sort((a, b) => a.side.localeCompare(b.side)))
      expect(got).toEqual(want)
    }
  })
})

describe('SRS-28 AC-8 Q-11 and the scope of a check', () => {
  const need = neededFields(['Q-11', 'Q-12'])
  const SCOPES = [['page', { scope: 'page' }, []], ['shapeIds of the card', { shapeIds: ['K'] }, []], ['selection of the card', {}, ['K']], ['shapeIds of the screen', { shapeIds: ['S'] }, []]]
  const run = (tree, opts, selection) => {
    const fake = fakePenpot(tree, { selection })
    const built = buildLintTree(fake.penpot, { need, ...opts })
    return lintDesign(built.root, { rules: ['Q-11'], pageBackground: built.pageBackground }).findings.map((f) => `${f.key} ${f.message}`)
  }
  const all = (tree) => SCOPES.map(([, opts, selection]) => run(tree, opts, selection))
  /** The user's case on a grey screen with a white section `N` right under the band. */
  const under = (extra = {}, kids = [text('n', 16, 616, 50, 20)]) => scr([band([card(100, 300, 300, 300)]), board('N', 0, 600, 800, 100, kids, { name: 'Next', fills: [solid(W)], ...extra })], { fills: [solid(G)] })

  it('SRS-28 AC-8 FR-1.3 the same finding, with the same key, at every scope', () => {
    for (const tree of [scr([band([card(100, 300, 300, 300)])]), under()]) {
      const found = all(tree)
      expect(found[0]).toHaveLength(1)
      for (const f of found) expect(f).toEqual(found[0])
    }
  })

  it('SRS-28 AC-8 FR-1.4 a stroke or a drop shadow of the section under the band is read at every scope', () => {
    const strokes = [{ strokeColor: '#cccccc', strokeOpacity: 1, strokeWidth: 1 }]
    const shadows = [{ style: 'drop-shadow', blur: 8, offsetY: 2, color: { color: '#000000', opacity: 0.2 } }]
    for (const raw of [{}, { strokes }, { shadows }]) {
      // the card touches the section from above
      const tree = scr([card(100, 300, 300, 300), board('N', 0, 600, 800, 100, [text('n', 16, 616, 50, 20)], { name: 'Next', fills: [solid(W)], raw })], { fills: [solid(G)] })
      // without the stroke or the shadow the card merges with the section
      for (const f of all(tree)) expect(f).toHaveLength(Object.keys(raw).length ? 0 : 1)
    }
  })

  it('SRS-28 AC-8 FR-1.3 a section without a solid fill gives no finding with the card as target', () => {
    const tree = under({ fills: [{ kind: 'gradient' }] })
    expect(run(tree, { shapeIds: ['K'] }, [])).toEqual([])
  })

  it('SRS-28 AC-8 FR-1.3 the check on one shape can report what the page check does not (SRS-28 section 11, limitation 2)', () => {
    const tree = under({}, [rect('cover', 0, 600, 800, 20, { fills: [solid('#333333')] })])
    expect(run(tree, { scope: 'page' }, [])).toEqual([])
    expect(run(tree, { shapeIds: ['K'] }, [])).toHaveLength(1)
  })
})

describe('SRS-28 AC-9 Q-11 cost', () => {
  it('SRS-28 AC-9 NFR-2 250 candidate cards on a screen of about 4,000 shapes take under 50 ms', () => {
    const bands = Array.from({ length: 250 }, (_, i) => {
      const x = (i % 5) * 400; const y = Math.floor(i / 5) * 400
      const kids = Array.from({ length: 12 }, (_, j) => text(`t${i}_${j}`, x + 56, y + 56 + j * 22, 100, 20))
      return board(`B${i}`, x, y, 380, 380, [board(`K${i}`, x + 40, y + 40, 300, 340, [...kids, rect(`r${i}`, x + 200, y + 60, 40, 40)], { fills: [solid(W)] })], { fills: [solid(G)] })
    })
    const tree = page([board('S', 0, 0, 2000, 20000, bands, { name: 'Home', fills: [solid(W)] })])
    let best = Infinity
    for (let k = 0; k < 5; k += 1) {
      const start = performance.now()
      lintDesign(tree, { rules: ['Q-11', 'Q-12'] })
      best = Math.min(best, performance.now() - start)
    }
    // eslint-disable-next-line no-console
    console.log(`SRS-28 Q-11 and Q-12 on 250 cards: ${best.toFixed(1)} ms`)
    expect(best).toBeLessThan(50)
  }, 30000)
})

describe('SRS-28 AC-2 Q-11 page chrome and wrappers', () => {
  const panelAt = (id, x, y, w, h) => board(id, x, y, w, h, [text(`t-${id}`, x + 16, y + 16, 80, 20)], { name: id, fills: [solid(W)] })
  const shell = (kids) => page([board('S', 0, 0, 1440, 900, kids, { name: 'App', fills: [solid(G)] })])

  it('SRS-28 AC-2 FR-2.9 an app shell: a sidebar and a top bar on the screen\'s edges are meant to touch', () => {
    const card = board('K', 264, 88, 400, 200, cardKids(264, 88), { name: 'Card', fills: [solid(W)] })
    expect(lint(shell([panelAt('Topbar', 0, 0, 1440, 64), panelAt('Sidebar', 0, 64, 240, 836), card]))).toEqual([])
    expect(lint(shell([panelAt('Sidebar', 0, 0, 240, 900), panelAt('Topbar', 240, 0, 1200, 88)]))).toEqual([])
  })

  it('SRS-28 AC-2 FR-2.9 a card that is not on the screen\'s edge and touches a full-width section still reports', () => {
    expect(summary(scr([card(100, 300, 300, 200), panelAt('Footer', 0, 500, 800, 60)], { fills: [solid(G)] }))).toEqual(['K bottom'])
    // a section that is a card itself: the two touch
    expect(lint(scr([card(100, 300, 300, 200), panelAt('Footer', 0, 500, 800, 300)], { fills: [solid(G)] })).map((f) => f.measured.kind)).toEqual(['touching'])
    // nor does it help that only the card is on the edge
    expect(lint(scr([card(0, 200, 300, 300), panelAt('Block', 300, 250, 60, 300)], { fills: [solid(G)] })).length).toBe(1)
  })

  const HERO = {
    top: [[0, 0, 800, 300], [200, 240, 300, 140]],
    bottom: [[0, 500, 800, 500], [200, 420, 300, 140]],
    left: [[0, 0, 300, 1000], [240, 400, 140, 300]],
    right: [[500, 0, 300, 1000], [420, 400, 140, 300]],
  }
  it.each(SIDES)('SRS-28 AC-1 FR-2.1 a white card more than half out of a dark hero at its %s edge is a card', (side) => {
    const [hero, at] = HERO[side]
    const found = lint(scr([rect('hero', ...hero, { fills: [solid('#222222')] }), card(...at)]))
    expect(found.filter((f) => f.shapes[0].id === 'K')).toHaveLength(1)
  })

  it('SRS-28 AC-2 FR-2.1 the centre counts for the wrapper check too', () => {
    // grey blocks under the two bottom corners; the middle of every edge is on white
    const corners = [rect('cl', 150, 500, 100, 100, { fills: [solid(G)] }), rect('cr', 450, 500, 100, 100, { fills: [solid(G)] })]
    const middle = rect('middle', 300, 420, 100, 60, { fills: [solid('#333333')] })
    expect(summary(scr([...corners, card(200, 300, 300, 300)]))).toEqual([])
    expect(summary(scr([...corners, middle, card(200, 300, 300, 300)]))).toEqual(['K top+bottom'])
  })
})

describe('SRS-28 AC-2 Q-11 each condition of an edge, with its control', () => {
  const B = rect('B', 100, 200, 600, 400, { name: 'Band', fills: [solid(G)] })
  const onCard = (tree) => summary(tree).filter((s) => s.startsWith('K '))
  const reports = (tree, sides = 'bottom') => expect(onCard(tree)).toEqual([`K ${sides}`])
  const quiet = (tree) => expect(onCard(tree)).toEqual([])
  const dark = { fills: [solid('#333333')] }
  const over = (kids, extra = []) => scr([...extra, box([card(200, 300, 300, 320), ...kids], { clip: false })])
  const under = (extra) => rect('M', 200, 610, 300, 100, { fills: [solid(W)], ...extra })

  it('SRS-28 AC-2 FR-2.1 a rectangle is a card only when it holds a later sibling, and only when it is a target', () => {
    reports(scr([B, ...flat(200, 300, 300, 300)]))
    quiet(scr([B, flat(200, 300, 300, 300)[0]]))
    quiet(scr([B, flat(200, 300, 300, 300)[0], rect('far', 700, 900, 20, 20)])) // drawn before another shape, but holding none
    quiet(scr([B, ...flat(200, 300, 300, 300, { scope: 'context' })]))
  })

  it('SRS-28 AC-2 FR-2.9 a peer faces the card at the seam', () => {
    // the shape past the card starts 10 px after the seam: not a peer, although it has the card's width
    reports(over([], [under()]))
  })

  it('SRS-28 AC-2 FR-2.6 a stroke separates only at the seam', () => {
    reports(over([], [under(stroke('#cccccc'))]))
    quiet(over([], [rect('M', 0, 600, 800, 100, { fills: [solid(W)], ...stroke('#cccccc') })]))
  })

  it('SRS-28 AC-2 FR-2.6 an inner shadow of the band does not separate', () => {
    reports(scr([box([card(...AT.bottom)], { shadows: [{ inner: true }] })]))
    quiet(scr([box([card(...AT.bottom)], { shadows: [{ inner: false }] })]))
  })

  it('SRS-28 AC-2 FR-2.3 the band is drawn before the card and overlaps it', () => {
    const l = (w) => rect('l', 0, 500, w, 100, { fills: [solid(G)] })
    const r = rect('r', 450, 500, 150, 100, { fills: [solid(G)] })
    const middle = rect('mid', 300, 420, 100, 60, dark) // not a wrapper
    const K = card(200, 300, 300, 300)
    reports(scr([l(250), r, middle, K]), 'top+bottom')
    quiet(scr([l(250), middle, K, r]))
    // beside the card and touching it, but not under it
    quiet(scr([l(200), r, middle, K]))
  })

  it('SRS-28 AC-2 FR-2.3 a covered band does not go on past the seam', () => {
    const strip = rect('w', 100, 500, 600, 200, { fills: [solid(W)] })
    const covered = (h) => scr([rect('U', 100, 250, 600, h, { fills: [solid(G)] }), strip, card(0, 300, 800, 200)])
    reports(covered(250))
    quiet(covered(400))
  })

  it('SRS-28 AC-2 FR-2.3 a covered band is under all three inner samples', () => {
    const under3 = (x, w) => scr([rect('U', x, 300, w, 300, { fills: [solid(G)] }), card(0, 300, 800, 300)])
    reports(under3(0, 800), 'top+bottom')
    quiet(under3(300, 500))
    quiet(under3(0, 500))
  })

  it('SRS-28 AC-2 FR-1.3 an unknown colour beside the edge', () => {
    const gradient = (x, y, h) => rect('gr', x, y, 50, h, { fills: [{ kind: 'gradient' }] })
    reports(userCase('bottom'))
    quiet(scr([box([card(...AT.bottom), gradient(150, 580, 20)])]))
    reports(over([]))
    quiet(over([], [gradient(150, 605, 10)]))
  })

  it('SRS-28 AC-2 FR-2.3 on both sides the band differs from the card at the seam', () => {
    const left = rect('pl', 150, 550, 50, 50, { fills: [solid(W)] })
    const patched = (kids) => scr([box([left, ...kids, card(...AT.bottom)])])
    reports(patched([]))
    quiet(patched([rect('pr', 500, 540, 20, 20, { fills: [solid(W)] })]))
  })

  it.each([
    ['before the seam at a quarter', 270, 599],
    ['before the seam in the middle', 345, 599],
    ['before the seam at three quarters', 420, 599],
    ['past the card at a quarter', 270, 600],
    ['past the card in the middle', 345, 600],
    ['past the card at three quarters', 420, 600],
  ])('SRS-28 AC-2 FR-2.2 a mark %s stops the edge', (_, x, y) => {
    reports(scr([box([card(...AT.bottom)]), rect('mark', 215, y, 10, 1, dark)]))
    quiet(scr([box([card(...AT.bottom)]), rect('mark', x, y, 10, 1, dark)]))
  })

  it('SRS-28 AC-2 FR-2.3 an edge with a band on one side and the card\'s colour all along the other is not merged', () => {
    const grey = (id, x, y) => rect(id, x, y, 600, 100, { fills: [solid(G)] })
    quiet(scr([grey('m1', 100, 300), grey('m0', 400, 200), card(200, 200, 500, 300)]))
  })

  it('SRS-28 AC-2 FR-2.9 one shape on the screen\'s edge is not page chrome', () => {
    const block = (x) => board('P', x, 250, 60, 300, [text('tp', x + 16, 266, 40, 20)], { name: 'Block', fills: [solid(W)] })
    // the card is on the left edge of the screen, the block it touches is not on any
    expect(lint(scr([card(0, 200, 300, 300), block(300)], { fills: [solid(G)] }))).toHaveLength(1)
    // the other way round: only the block is on the screen's edge
    expect(lint(scr([card(200, 200, 300, 300), block(500)], { fills: [solid(G)] }))).toHaveLength(1)
  })

  it('SRS-28 AC-2 FR-2.8 one finding for two cards that merge into each other', () => {
    // each one's colour goes on past the other's end; they share no edge, so they are not peers
    const two = scr([...panel('a', 100, 200, 300, 400), ...panel('b', 400, 250, 300, 400)], { fills: [solid(G)] })
    expect(lint(two)).toHaveLength(1)
  })

  it('SRS-28 AC-2 FR-2.8 one finding for one seam, also when two cards share it', () => {
    const shared = scr([box([rect('low', 200, 420, 300, 180, { fills: [solid(W)] }), card(...AT.bottom), text('lt', 216, 560, 50, 20)])])
    expect(lint(shared)).toHaveLength(1)
  })
})

describe('SRS-28 AC-3 Q-11 each condition of a fix, with its control', () => {
  const fixOfCard = (tree) => lint(tree).find((f) => f.shapes[0].id === 'K').fix
  const flex = { layout: 'flex', dir: 'row' }
  const tight = (extra = [], boxExtra = {}) => scr([box([...extra, low(...AT.bottom)], boxExtra)])

  it('SRS-28 AC-3 FR-3.3 a padding that already leaves the gap gets text only', () => {
    const at = (paddingBottom) => fixOfCard(scr([box([card(...AT.bottom)], { ...flex, paddingBottom })])).action
    expect([at(0), at(15), at(16), at(40)]).toEqual(['padding', 'padding', 'none', 'none'])
  })

  it('SRS-28 AC-3 FR-3.3 a managed card gets padding advice only from the band that places it', () => {
    const wrapper = board('w', 100, 200, 600, 400, [card(...AT.bottom)], { ...flex, fills: [], opaque: false, clip: false })
    expect(fixOfCard(scr([box([wrapper])])).action).toBe('none')
    expect(fixOfCard(scr([box([card(200, 300, 300, 320)], { ...flex, clip: false })])).action).toBe('none')
    // two edges, the second on another band
    const q = rect('q', 100, 400, 600, 100, { fills: [solid(G)], absolute: true })
    const v = rect('v', 100, 500, 650, 100, { fills: [solid(W)], absolute: true })
    const two = scr([box([q, v, card(100, 300, 280, 200)], flex)])
    expect(lint(two).find((f) => f.shapes[0].id === 'K').measured.sides.map((s) => s.side)).toEqual(['left', 'bottom'])
    expect(fixOfCard(two).action).toBe('none')
  })

  it('SRS-28 AC-3 FR-3.3 two bands under one edge: text only', () => {
    expect(fixOfCard(userCase('bottom')).action).toBe('resize')
    expect(fixOfCard(scr([box([rect('g2', 450, 500, 150, 100, { fills: [solid(G)] }), card(...AT.bottom)])])).action).toBe('none')
  })

  it('SRS-28 AC-3 FR-3.3 a card clipped by something other than its band: text only', () => {
    const clipped = (h, clip) => scr([board('B', 100, 200, 600, h, [
      board('W', 100, 200, 600, 380, [card(200, 300, 300, 320)], { fills: [], opaque: false, clip: true }),
    ], { name: 'Band', fills: [solid(G)], clip })])
    expect(fixOfCard(clipped(380, true)).action).toBe('resize')
    expect(fixOfCard(clipped(380, false)).action).toBe('none')
    expect(fixOfCard(clipped(380.25, true)).action).toBe('none')
  })

  it('SRS-28 AC-3 FR-3.3 a band placed by a layout is not grown', () => {
    expect(fixOfCard(tight())).toMatchObject({ action: 'resize', shapeId: 'B' })
    expect(fixOfCard(scr([board('L', 0, 100, 800, 700, [box([low(...AT.bottom)])], { ...flex, fills: [solid(W)] })])).action).toBe('none')
  })

  it('SRS-28 AC-3 FR-3.3 a band grows only when its parent has room', () => {
    const at = (h) => fixOfCard(scr([board('P', 0, 100, 800, h, [box([low(...AT.bottom)])], { fills: [solid(W)] })])).action
    expect([at(508), at(520), at(524), at(516)]).toEqual(['none', 'none', 'resize', 'resize'])
  })

  it('SRS-28 AC-3 FR-3.4 a band is not grown onto a shape of its own colour', () => {
    const tree = scr([
      rect('Band', 100, 200, 600, 300, { fills: [solid(G)] }),
      board('K', 80, 300, 580, 184, [text('t1', 96, 316, 100, 20), text('t2', 494, 452, 150, 20)], { name: 'Card', fills: [solid(W)] }),
      rect('Next', 0, 500, 300, 100, { fills: [solid(G)] }),
    ])
    const f = lint(tree).find((g) => g.shapes[0].id === 'K')
    expect(f.fix.moves).toBeUndefined()
    const away = mapTree(tree, (n) => (n.id === 'Next' ? { ...n, y: 800 } : n))
    const grown = lint(away).find((g) => g.shapes[0].id === 'K')
    expect(grown.fix.shapeId).toBe('Band')
    fixHolds(away, grown)
  })

  it('SRS-28 AC-3 FR-3.4 what belongs to the band or the card, or is around the band, does not stop its growth', () => {
    const grey = (id, x, y, w, h) => rect(id, x, y, w, h, { fills: [solid(G)] })
    expect(fixOfCard(tight([grey('chip', 120, 550, 40, 20)])).shapeId).toBe('B')
    const inCard = scr([box([low(...AT.bottom), grey('tag', 210, 590, 20, 10)])])
    expect(fixOfCard(inCard).shapeId).toBe('B')
    // the card sticks out of the band, and holds a grey tag in the part that sticks out
    const tagged = board('K', 200, 300, 300, 320, [text('t1', 216, 316, 100, 20), text('t2', 216, 564, 150, 20), grey('tag', 210, 604, 20, 10)], { name: 'Card', fills: [solid(W)] })
    expect(fixOfCard(scr([box([]), tagged])).shapeId).toBe('B')
    const spill = scr([box([grey('spill', 650, 580, 100, 30), low(...AT.bottom)], { clip: false })])
    expect(fixOfCard(spill).shapeId).toBe('B')
    const around = scr([board('P', 0, 100, 800, 800, [box([low(...AT.bottom)])], { fills: [solid(W)] })], { fills: [solid(G)] })
    expect(fixOfCard(around).shapeId).toBe('B')
    expect(fixOfCard(tight([], {})).shapeId).toBe('B')
  })

  it('SRS-28 AC-3 FR-3.4 a text that sat on the merged edge is reported once the edge can be seen', () => {
    const tree = scr([box([board('K', ...AT.bottom, [text('t1', 216, 316, 100, 20), text('t2', 216, 580, 150, 20)], { name: 'Card', fills: [solid(W)] })])])
    expect(lint(tree, ['Q-12'])).toEqual([])
    const f = one(tree)
    expect(f.fix.shapeId).toBe('B')
    const after = fixHolds(tree, f)
    expect(lint(after, ['Q-12']).map((g) => g.message)).toEqual(['"t2" touches the bottom edge of "Card"'])
  })
})


describe('SRS-28 Q-11 thin lines, content in a background part, large overhangs', () => {
  const wide = (kids) => page([board('S', 0, 0, 1440, 1200, kids, { name: 'Home' })])
  const grey = (id, x, y, w, h) => rect(id, x, y, w, h, { fills: [solid(G)] })
  const stepper = (h) => wide([grey('line', 0, 200, 1440, h), card(100, 120, 300, 160)])
  const timeline = (w) => {
    const K = (id, y) => board(id, 500, y, 440, 160, [text(`t-${id}`, 516, y + 16, 100, 20)], { name: id, fills: [solid(W)] })
    return wide([grey('line', 719, 0, w, 1200), K('one', 100), K('two', 300)])
  }

  it('SRS-28 AC-2 FR-2.3 a thin line behind a card is not its band: a stepper', () => {
    for (const h of [2, 8, 24]) expect(lint(stepper(h))).toEqual([])
    expect(lint(stepper(25))).toHaveLength(1)
    // one pixel under the middle of the card's bottom edge
    expect(lint(scr([grey('line', 0, 400, 800, 1), card(100, 200, 600, 201)]))).toEqual([])
  })

  it('SRS-28 AC-2 FR-2.3 a thin line behind a card is not its band: a timeline', () => {
    expect(lint(timeline(2))).toEqual([])
    expect(lint(timeline(222)).length).toBeGreaterThan(0)
  })

  it('SRS-28 AC-2 FR-2.3 a thin strip that a card covers is not its band', () => {
    const full = (y, h) => scr([grey('strip', 0, y, 800, h), card(0, 200, 800, 100)])
    expect(lint(full(298, 2))).toEqual([])
    expect(lint(full(200, 100))).toHaveLength(1)
  })

  const rowCard = (id, x) => board(id, x, 200, 272, 384, [], { name: id, fills: [solid(W)] })
  const inBand = (kids) => scr([box(kids), board('N', 0, 600, 800, 60, [], { name: 'Next', fills: [solid(G)] })])
  const bandFix = (tree) => lint(tree).find((f) => f.shapes[0].id === 'B').fix

  it('SRS-28 AC-3 FR-3.3 what a background part holds is content: the band is not shrunk onto the cards of its row', () => {
    const row = board('Row', 116, 200, 568, 384, [rowCard('a', 116), rowCard('b', 412)], { fills: [], opaque: false, clip: false })
    const tree = inBand([row])
    expect(bandFix(tree).moves).toBeUndefined()
    for (const f of lint(tree).filter((g) => g.fix.moves)) fixHolds(tree, f)
    // a background that holds nothing is not content
    expect(bandFix(inBand([rect('bg', 116, 200, 568, 384, { fills: [solid(G)] })])).moves).toEqual([{ shapeId: 'B', dx: 0, dy: 0, height: 384 }])
  })

  const hanging = (h, extra = []) => scr([box([], { clip: false }), board('K', 200, 500, 300, h, [text('t1', 216, 516, 100, 20)], { name: 'Card', fills: [solid(W)] }), ...extra])
  const fixOfK = (tree) => lint(tree).find((f) => f.shapes[0].id === 'K').fix

  it('SRS-28 AC-3 FR-3.3 a card is never cut by more than half: the band grows', () => {
    // 80 px out and a gap of 16: 96 px is half of 192 and more than half of 190
    expect(fixOfK(hanging(180)).moves).toEqual([{ shapeId: 'B', dx: 0, dy: 0, height: 496 }])
    expect(fixOfK(scr([box([]), board('K', 200, 488, 300, 192, [text('t1', 216, 504, 100, 20)], { name: 'Card', fills: [solid(W)] })])).moves).toEqual([{ shapeId: 'K', dx: 0, dy: 0, height: 96 }])
    const more = scr([box([]), board('K', 200, 489, 300, 191, [text('t1', 216, 505, 100, 20)], { name: 'Card', fills: [solid(W)] })])
    expect(fixOfK(more).shapeId).toBe('B')
  })

  it('SRS-28 AC-3 FR-3.3 a large overhang with a band that cannot grow: text only', () => {
    const fix = fixOfK(hanging(220, [rect('n', 200, 725, 300, 40, { fills: [solid('#333333')] })]))
    expect(fix.action).toBe('none')
    expect(fix.text).toContain('shorter')
  })
})
