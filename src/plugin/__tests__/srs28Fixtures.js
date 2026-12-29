// Builders and helpers for the tests of the card guardrails Q-11 and Q-12 (SRS-28). Pure.
import { lintDesign } from '../beautyLint'
import { board, findNode, mapTree, page, rect, solid, text } from './beautyFixtures'
import { applyQFix } from './srs17Fixtures'

export const W = '#ffffff'
export const G = '#f2f2f2'

/** An 800 x 1000 screen named Home, white by default. */
export const scr = (kids, extra = {}) => page([board('S', 0, 0, 800, 1000, kids, { name: 'Home', ...extra })])
/** A full-width grey band, board `B`. */
export const band = (kids, y = 200, h = 400, extra = {}) => board('B', 0, y, 800, h, kids, { name: 'Band', fills: [solid(G)], ...extra })
/** A grey band that does not reach the screen's sides: 100..700 x 200..600. */
export const box = (kids, extra = {}) => board('B', 100, 200, 600, 400, kids, { name: 'Band', fills: [solid(G)], ...extra })

export const cardKids = (x, y) => [
  text('t1', x + 16, y + 16, 100, 20, { characters: 'Title' }),
  text('t2', x + 16, y + 48, 150, 20, { characters: 'Body' }),
]
/** A white card, board `K`, with two texts 16 px in. */
export const card = (x, y, w, h, extra = {}) => board('K', x, y, w, h, cardKids(x, y), { name: 'Card', fills: [solid(W)], ...extra })
/** The same drawn flat: a rectangle `K` and the texts as its later siblings. */
export const flat = (x, y, w, h, extra = {}) => [rect('K', x, y, w, h, { name: 'Card', fills: [solid(W)], ...extra }), ...cardKids(x, y)]

/** The card flush with one edge of `box`, on that side. */
export const AT = { top: [200, 200, 300, 200], bottom: [200, 300, 300, 300], left: [100, 300, 300, 200], right: [400, 300, 300, 200] }
export const userCase = (side, extra) => scr([box([card(...AT[side], extra)])])

export const lint = (tree, rules = ['Q-11'], opts = {}) => lintDesign(tree, { rules, pageBackground: '#e8e9ea', ...opts }).findings

/** applyQFix, plus what Penpot does to a text made narrower: a right-aligned line follows the right edge, a centred one half of it. */
export function applyFix28(tree, fix) {
  return mapTree(applyQFix(tree, fix), (n) => {
    const old = n.type === 'text' && n.textBounds ? findNode(tree, n.id) : null
    if (!old || old.width === n.width) return n
    const k = n.align === 'right' ? 1 : n.align === 'center' ? 0.5 : 0
    return { ...n, textBounds: { ...n.textBounds, x: n.textBounds.x + k * (n.width - old.width) } }
  })
}

/** Rule, shapes and message of each finding: to compare two lints of one design. */
export const keyset = (findings) => new Set(findings.map((f) => `${f.rule}|${f.shapes.map((s) => s.id).join()}|${f.message}`))

const pick = (r, list) => list[Math.floor(r() * list.length)]

/**
 * A random design for Q-11: a band at a random place, a card at a random distance from each of its
 * four edges, random paddings, drawn flat or nested, neighbours below and beside.
 */
export function randomCardOnBand(r) {
  const bx = pick(r, [0, 100, 100]); const bw = pick(r, [800 - bx, 500, 600]); const by = 200; const bh = pick(r, [300, 400])
  const off = () => pick(r, [-20, 0, 0, 16, 40, 100])
  const x0 = bx + off(); const y0 = by + off(); const x1 = bx + bw - off(); const y1 = by + bh - off()
  const p = () => pick(r, [0, 8, 16, 40, 80]) // 0: a text on the card's edge
  const pl = p(); const pt = p(); const pr = p(); const pb = p()
  const kids = [text('t1', x0 + pl, y0 + pt, 100, 20), text('t2', x1 - pr - 120, y1 - pb - 20, 120, 20, { align: 'right' })]
  const isFlat = r() < 0.4
  const fill = pick(r, [W, W, W, '#fefefe', '#f7f7f7'])
  const extra = r() < 0.08 ? { strokes: [{ color: '#cccccc', opacity: 1, width: 1 }] } : {}
  const next = []
  if (r() < 0.4) next.push(board('N', pick(r, [0, 100]), by + bh + pick(r, [0, 8, 20, 60, 200]), pick(r, [800, 300]), 100, [], { name: 'Next', fills: [solid(pick(r, [W, G]))] }))
  if (r() < 0.4 && bx + bw < 780) next.push(board('M', bx + bw + pick(r, [0, 8, 20, 60]), pick(r, [100, 200]), 60, pick(r, [300, 600]), [], { name: 'Side', fills: [solid(pick(r, [W, G]))] }))
  const screenFill = pick(r, [W, W, G])
  const K = { name: 'Card', fills: [solid(fill)], ...extra }
  const top = isFlat
    ? [rect('B', bx, by, bw, bh, { name: 'Band', fills: [solid(G)] }), rect('K', x0, y0, x1 - x0, y1 - y0, K), ...kids, ...next]
    : [board('B', bx, by, bw, bh, [board('K', x0, y0, x1 - x0, y1 - y0, kids, K)], { name: 'Band', fills: [solid(G)], clip: r() < 0.5 }), ...next]
  return scr(top, { fills: [solid(screenFill)] })
}

/** A random design for Q-12: a grey card (board or rectangle) with texts at, near or away from its edges. */
export function randomTextCard(r) {
  const kx = 100; const ky = 100; const kw = pick(r, [200, 300]); const kh = pick(r, [60, 120, 200])
  const n = 1 + Math.floor(r() * 3)
  const kids = []
  let y = ky + pick(r, [0, 0, 8, 16])
  for (let j = 0; j < n; j += 1) {
    const tw = pick(r, [60, 150, kw, kw - 16])
    const align = pick(r, ['left', 'left', 'right', 'center'])
    const x = pick(r, [kx, kx, kx + 16, kx + kw - tw, kx + kw - tw - 16].filter((v) => v >= kx && v + tw <= kx + kw))
    const growType = pick(r, ['auto-width', 'fixed', 'auto-height'])
    const textBounds = r() < 0.5 ? { x: x + (align === 'left' ? 0 : align === 'right' ? 10 : 5), y, width: tw - 10, height: 20 } : null
    kids.push(text(`t${j}`, x, y, tw, 20, { align, growType, textBounds, characters: `T${j}` }))
    y += 20 + pick(r, [8, 12, 16])
  }
  if (r() < 0.3) kids.push(rect('av', kx + kw - 40, ky + 16, 24, 24))
  const isFlat = r() < 0.3
  const wrapper = !isFlat && r() < 0.3
  const inner = wrapper
    ? [board('w', kx, ky, kw, Math.min(kh, y - ky), kids, { name: 'Stack', fills: [], opaque: false, clip: false }), rect('dot', kx + kw - 30, ky + kh - 30, 10, 10)]
    : kids
  const below = r() < 0.5 ? [rect('nb', 100, ky + kh + pick(r, [8, 16, 40]), 100, 40)] : []
  // sometimes a white card on a grey band that it stands on wholly or in part
  const onBand = r() < 0.4
  const under = onBand ? [rect('B', kx + pick(r, [-40, 0, 20]), ky - pick(r, [-20, 0, 40]), pick(r, [200, 300, 400]), pick(r, [kh, kh + 16, kh + 40, kh + 80]), { name: 'Band', fills: [solid(G)] })] : []
  const K = { name: 'Card', fills: [solid(onBand ? W : G)] }
  return scr(isFlat
    ? [...under, rect('K', kx, ky, kw, kh, K), ...kids, ...below]
    : [...under, board('K', kx, ky, kw, kh, inner, { ...K, clip: r() < 0.5 }), ...below])
}

/**
 * A random design for the touching kind: a run of cards down or across (sometimes a grid), drawn as boards or
 * rectangles, with random sizes and gaps of 0, on a grey screen; in a layout, in a box, or with shapes around.
 */
export function randomTouching(r) {
  const down = r() < 0.5
  const n = 2 + Math.floor(r() * 3)
  const isLayout = r() < 0.2
  const isFlat = !isLayout && r() < 0.3
  const cross = isLayout ? 200 : pick(r, [160, 200])
  const kids = []
  let at = 100
  for (let i = 0; i < n; i += 1) {
    const len = pick(r, [90, 120, 200])
    const w = down ? cross : len; const h = down ? len : cross
    const x = down ? 100 + (isLayout ? 0 : pick(r, [0, 0, 40])) : at
    const y = down ? at : 100 + (isLayout ? 0 : pick(r, [0, 0, 40]))
    const inside = pick(r, [0, 16, 16])
    const held = [text(`t${i}`, x + inside, y + 16, 60, 20), ...(r() < 0.3 ? [text(`u${i}`, x + 16, y + h - 20 - pick(r, [0, 16, 40]), 60, 20)] : [])]
    const K = { name: `c${i}`, fills: [solid(W)] }
    if (isFlat) kids.push(rect(`c${i}`, x, y, w, h, K), ...held)
    else kids.push(board(`c${i}`, x, y, w, h, held, { ...K, clip: r() < 0.5 }))
    at += len
  }
  const end = at
  if (isLayout) return scr([board('P', 100, 100, down ? 240 : end - 100, down ? end - 100 : 240, kids, { name: 'Stack', fills: [], opaque: false, clip: false, layout: 'flex', dir: down ? 'column' : 'row' })], { fills: [solid(G)] })
  if (!isFlat && r() < 0.15) kids.push(board('side', down ? 100 + cross : 100, down ? 100 : 100 + cross, 90, 90, [], { name: 'side', fills: [solid(W)] }))
  const room = pick(r, [0, 4, 8, 16, 40, 200])
  const around = r()
  // a box that holds the run, with more or less room at its end
  if (around < 0.3) return scr([board('P', 90, 90, down ? 260 : end - 90 + room, down ? end - 90 + room : 260, kids, { name: 'Box', fills: [solid(G)], clip: r() < 0.5 })], { fills: [solid(G)] })
  if (around < 0.5) kids.unshift(rect('bg', 90, 90, down ? 260 : end - 90 + room, down ? end - 90 + room : 260, { name: 'Band', fills: [solid('#dddddd')] }))
  else if (around < 0.7) kids.push(rect('next', down ? 100 : end + room, down ? end + room : 100, 100, 40, { fills: [solid(pick(r, [W, '#333333']))] }))
  return scr(kids, { fills: [solid(G)] })
}

/** A random row or stack of touching cards in a grey band, with a margin of 0, 16 or 40 px to each of its edges. */
export function randomRunInBand(r) {
  const down = r() < 0.5
  const n = 2 + Math.floor(r() * 3)
  const len = pick(r, [120, 200])
  const cross = pick(r, [160, 200])
  const w = down ? cross : len; const h = down ? len : cross
  const m = () => pick(r, [0, 16, 40])
  const [l, t, ri, b] = [m(), m(), m(), m()]
  const cards = Array.from({ length: n }, (_, i) => {
    const x = 100 + (down ? 0 : i * w); const y = 100 + (down ? i * h : 0)
    return board(`c${i}`, x, y, w, h, [text(`t${i}`, x + 16, y + 16, 60, 20)], { name: `c${i}`, fills: [solid(W)] })
  })
  const size = [(down ? w : n * w) + l + ri, (down ? n * h : h) + t + b]
  return scr([board('band', 100 - l, 100 - t, ...size, cards, { name: 'Band', fills: [solid(G)], clip: r() < 0.5 })])
}
