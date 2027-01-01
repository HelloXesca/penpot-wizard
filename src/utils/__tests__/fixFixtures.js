// Trees of the SRS-34 fix engine tests: small screens that each give one kind of finding, and the 20 screens of AC-20.
import { board, button, page, rect, solid, text, mapTree } from '../../plugin/__tests__/beautyFixtures'
import { searchResultsClean } from '../../plugin/__tests__/srs17Fixtures'

export const scr = (children, extra) => page([board('S', 0, 0, 400, 800, children, { name: 'Home', ...extra })])
export const flex = (extra) => ({ layout: 'flex', dir: 'column', rowGap: 0, columnGap: 0, paddingTop: 0, paddingRight: 0, paddingBottom: 0, paddingLeft: 0, ...extra })
const R = (id, x, y, w = 100, h = 40) => rect(id, x, y, w, h)
const T = (id, x, y, w, h = 20, extra = {}) => text(id, x, y, w, h, { characters: id, ...extra })
const col = (gaps, x = 16, y0 = 20, h = 40) => {
  let y = y0
  const out = [R('p0', x, y, 100, h)]
  gaps.forEach((g, i) => {
    y += h + g
    out.push(R(`p${i + 1}`, x, y, 100, h))
  })
  return out
}
const filled = { name: 'Card', fills: [solid('#f2f2f2')] }

/** [name, rule, action, tree]: the rule reports a finding with this action. */
export const ACTION_CASES = [
  ['move', 'B-1', 'move', () => page([button('btn', { tx: 40 })])],
  ['padding of B-1', 'B-1', 'padding', () => page([board('Row', 100, 100, 80, 40, [text('t', 112, 110, 48, 20)], flex({ dir: 'row', justifyContent: 'center', alignItems: 'start', paddingLeft: 12, paddingRight: 20, paddingTop: 10, paddingBottom: 10 }))])],
  ['align', 'B-2', 'align', () => page([board('S', 0, 0, 1000, 1000, [T('Title', 24, 20, 60), T('Price', 25, 60, 60)])])],
  ['spacing', 'B-3', 'spacing', () => page([board('S', 0, 0, 3000, 3000, [rect('c0', 20, 50, 100, 60), rect('c1', 136, 50, 100, 60), rect('c2', 252, 50, 100, 60), rect('c3', 371, 50, 100, 60)])])],
  ['margin', 'Q-1', 'margin', () => scr([16, 16, 32, 64].map((x, i) => R('abcd'[i], x, 20 + i * 60)))],
  ['padding of Q-1', 'Q-1', 'padding', () => scr([16, 16, 32, 64].map((x, i) => R('abcd'[i], x, 20 + i * 60)), flex({ rowGap: 20 }))],
  ['inset', 'Q-2', 'inset', () => scr([board('K', 40, 40, 300, 200, [R('a', 42, 80), R('b', 80, 140)], filled)])],
  ['padding of Q-2', 'Q-2', 'padding', () => scr([board('K', 40, 40, 300, 200, [R('a', 42, 56), R('b', 42, 106)], { ...filled, ...flex({ paddingLeft: 2, paddingTop: 16, rowGap: 10 }) })])],
  ['height', 'Q-3', 'height', () => scr([board('K', 40, 40, 300, 123, [R('a', 56, 55, 100, 20), R('b', 56, 77, 100, 20), R('c', 56, 83, 100, 20)], filled)])],
  ['gap', 'Q-4', 'gap', () => scr([...col([10, 10, 10, 10]), R('a1', 16, 276, 100, 40), R('a2', 16, 340)].map((n) => (n.id[0] === 'a' ? { ...n, absolute: true } : n)), { layout: 'flex', dir: 'column', rowGap: 10 })],
  ['spacing of Q-4', 'Q-4', 'spacing', () => scr([board('K', 40, 40, 300, 500, col([4, 12, 16, 20, 27, 42], 56, 56), filled)])],
  ['gap of Q-5', 'Q-5', 'gap', () => scr([R('a', 16, 100), R('b', 16, 144), R('c', 16, 188)], flex({ paddingTop: 100, paddingLeft: 16, rowGap: 4 }))],
  ['move of Q-5', 'Q-5', 'move', () => scr([R('a', 16, 100), R('b', 16, 144), R('c', 16, 400)])],
  ['resize', 'Q-6', 'resize', () => scr([board('pill', 100, 100, 120, 32, [text('lb', 108, 108, 104, 16, { textBounds: { x: 108, y: 108, width: 113, height: 16 } })], { name: 'Pill', fills: [solid('#e8f0fe')] })])],
  ['separate', 'Q-6', 'separate', () => scr([T('t1', 16, 100, 100), T('t2', 60, 100, 100)])],
  ['resize of Q-9', 'Q-9', 'resize', () => page([board('S', 0, 0, 390, 844, [board('b', 16, 100, 120, 20, [text('bt', 56, 100, 40, 20, { align: 'center', characters: 'Buy' })], { name: 'Buy', fills: [solid('#1f6fd1')] })], { name: 'Home' })])],
  ['font-size', 'Q-9', 'font-size', () => page([board('S', 0, 0, 390, 844, [T('small', 16, 100, 100, 12, { fontSize: 8 })], { name: 'Home' })])],
  ['radius', 'Q-10', 'radius', () => scr([board('K', 40, 100, 300, 200, [rect('in', 48, 108, 100, 60, { borderRadius: 24 }), rect('o', 200, 250, 20, 20)], { ...filled, borderRadius: 24 })])],
  ['colour', 'B-4', 'colour', () => scr([T('t', 20, 20, 100, 20, { fills: [solid('#777777')] })])],
  ['padding of Q-12', 'Q-12', 'padding', () => scr([board('K', 100, 100, 300, 200, [T('Title', 100, 116, 100), T('Body', 100, 148, 150)], { ...filled, ...flex({ paddingTop: 16, rowGap: 12 }) })])],
]

/** AC-20: the clean Search Results, 20 times, each with 4 shapes of a board moved by 2 to 5 px on one axis. */
export function movedScreens(bothAxes = false) {
  return Array.from({ length: 20 }, (_, n) => {
    let s = 1000 + n
    const next = (k) => {
      s = (s * 1664525 + 1013904223) % 2 ** 32
      return Math.floor((s / 2 ** 32) * k)
    }
    const tree = searchResultsClean()
    const inBoard = []
    const walk = (node) => {
      if (node.id !== 'page' && node.id !== 'sr') inBoard.push(node.id)
      node.children.forEach(walk)
    }
    walk(tree)
    const moves = new Map()
    while (moves.size < 4) {
      const id = inBoard[next(inBoard.length)]
      const d = () => (2 + next(4)) * (next(2) ? 1 : -1)
      moves.set(id, bothAxes ? [d(), d()] : next(2) ? [d(), 0] : [0, d()])
    }
    const shift = (node, dx, dy) => ({ ...node, x: node.x + dx, y: node.y + dy, children: node.children.map((c) => shift(c, dx, dy)) })
    const go = (node) => (moves.has(node.id)
      ? shift({ ...node, children: node.children.map(go) }, ...moves.get(node.id))
      : { ...node, children: node.children.map(go) })
    return go(tree)
  })
}

export { mapTree }

/**
 * A screen with several spacing values, text sizes, weights, heights and colours: a flex card, three texts in a row of a
 * plain board, and a second card that repeats the first.
 */
export function goalScreen() {
  const cardAt = (k, y, gap, pad) => board(`card${k}`, 40, y, 300, 2 * pad + 4 * gap + 120, [
    ['title', 28, 24, { fontSize: 24, fontWeight: 600, fills: [solid('#111111')] }],
    ['sub', 20, 0, { fontSize: 16, fills: [solid('#666666')] }],
    ['body', 20, 0, { fontSize: 14, fills: [solid('#333333')] }],
  ].reduce((list, [id, h, , extra], i) => {
    const top = i ? list[i - 1].y + list[i - 1].height + gap : y + pad
    return [...list, text(`${id}${k}`, 40 + pad, top, 200, h, extra)]
  }, []), { name: `Card ${k}`, fills: [solid('#f2f2f2')], ...flex({ rowGap: gap, paddingTop: pad, paddingBottom: pad, paddingLeft: pad, paddingRight: pad }) })
  const fit = (card) => ({ ...card, height: card.children.at(-1).y + card.children.at(-1).height + card.paddingBottom - card.y })
  const row = board('row', 40, 700, 300, 40, [
    text('one', 40, 700, 40, 20, { fontSize: 14 }),
    text('two', 92, 700, 40, 20, { fontSize: 14 }),
    text('three', 144, 700, 40, 20, { fontSize: 14 }),
  ], { name: 'Row', fills: [solid('#ffffff')] })
  return page([board('S', 0, 0, 390, 900, [
    fit(cardAt(1, 40, 8, 16)),
    fit(cardAt(2, 240, 12, 24)),
    fit(cardAt(3, 480, 16, 16)),
    row,
    text('head', 40, 4, 200, 34, { fontSize: 32, fills: [solid('#000000')] }),
    text('note', 40, 640, 200, 24, { fontSize: 20, fills: [solid('#444444')] }),
    rect('box', 40, 780, 100, 40, { fills: [solid('#3366cc')], name: 'Box' }),
    rect('box2', 160, 790, 100, 48, { fills: [solid('#99bbee')], name: 'Box 2' }),
    rect('box3', 280, 800, 80, 60, { fills: [solid('#224488')], name: 'Box 3' }),
  ], { name: 'Home' })])
}

/** Every kind of fix, for the tests of how a plan is searched and run: the panel itself allows fewer (ALLOWED_KINDS). */
export const EVERY_KIND = { has: () => true }
