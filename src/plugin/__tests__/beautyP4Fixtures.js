// Builders for the tests of B-5 to B-11 (SRS-15). Pure.
import { hsvToRgb, toHex } from '../colourMath'
import { board, group, page, path, rect, solid, text } from './beautyFixtures'

export const hsvHex = (h, s, v) => toHex(hsvToRgb({ h, s, v }))
export const lintOnly = (lintDesign, tree, rules, opts = {}) => lintDesign(tree, { rules, ...opts })
export const bare = (id, x, y, w, h, children = [], extra = {}) => board(id, x, y, w, h, children, { fills: [], opaque: false, clip: false, ...extra })
export const filled = (id, x, y, w, h, color, extra = {}) => rect(id, x, y, w, h, { fills: [solid(color)], ...extra })
export const image = (id, x, y, w, h, extra = {}) => rect(id, x, y, w, h, { fills: [{ kind: 'image' }], content: true, ...extra })

/** A card: a bare board with `parts` stacked texts, `gap` apart, each `th` high. */
export function card(id, x, y, { w = 120, gap = 12, th = 20, titles = ['Title', 'Body', 'Price'], extra = {}, textExtra = {} } = {}) {
  const kids = titles.map((t, i) => text(`${id}-${i}`, x + 10, y + 10 + i * (th + gap), w - 20, th, { characters: t, charCount: t.length, growType: 'fixed', ...textExtra }))
  const h = 20 + titles.length * th + (titles.length - 1) * gap
  return bare(id, x, y, w, h, kids, extra)
}

/** Deep copy with a suffix on every id, as a component copy (componentRoot) of `componentId`. */
export function copyOf(node, suffix, { componentId = 'cmp', main = false, name } = {}) {
  const go = (n, root) => ({
    ...n,
    id: n.id + suffix,
    ...(name && root ? { name } : {}),
    ...(root ? { component: main ? 'main' : 'copy', componentRoot: true, componentId } : {}),
    children: (n.children ?? []).map((c) => go(c, false)),
  })
  return go(node, true)
}

/** A 24 px icon board with a glyph path of `gw` x `gh`, `dx` and `dy` from its centred position. */
export function icon(id, x, y, { size = 24, gw = 14, gh = 14, dx = 0, dy = 0, stroke } = {}) {
  const g = path(`${id}-g`, x + (size - gw) / 2 + dx, y + (size - gh) / 2 + dy, gw, gh, stroke ? { strokes: [{ color: '#222222', opacity: 1, width: stroke }] } : {})
  return board(id, x, y, size, size, [g, path(`${id}-h`, x + (size - gw) / 2 + dx, y + (size - gh) / 2 + dy, gw, gh)], { name: id, fills: [], opaque: false, clip: false })
}

export { group }

/** A random integer from lo to hi, from the generator `r`. */
export const int = (r, lo, hi) => lo + Math.floor(r() * (hi - lo + 1))

/** SRS-15 NFR-5: a design with nothing to fix for B-5 to B-11 (also used by SRS-17 NFR-5). */
export const cleanDesign = (r) => {
  const w = 2 * int(r, 40, 60)
  const g = 2 * int(r, 4, 10)
  const wt = (w - 20) * 20
  const centre = (70 * 800 + (90 + g) * wt) / (800 + wt)
  const cards = [0, 1, 2].map((i) => {
    const x = 40 + i * (w + 80)
    return bare(`c${i}`, x, 40, w, Math.round(2 * (centre - 40)), [filled(`r${i}`, x + w / 2 - 20, 60, 40, 20, '#1f6fd1'), text(`t${i}`, x + 10, 80 + g, w - 20, 20, { fontSize: 16, growType: 'fixed', align: 'center', characters: 'Label', fills: [solid('#1f6fd1')] })], { name: `Card ${i}` })
  })
  return page([bare('S', 0, 0, 240 + 3 * w, Math.round(2 * centre), cards, { name: 'Home' })])
}
