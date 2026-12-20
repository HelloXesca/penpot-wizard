// Builders and helpers for the tests of the quality rules Q-1 to Q-10 (SRS-17). Pure.
import { lintDesign, RULE_IDS } from '../beautyLint'
import { board, mapTree, page, rect, solid, text } from './beautyFixtures'

export const Q_RULES = RULE_IDS.filter((id) => id.startsWith('Q-'))
export const qLint = (tree, rules = Q_RULES, opts = {}) => lintDesign(tree, { rules, ...opts })

/** Every node moved by (dx, dy); textBounds too. */
export const shiftTree = (tree, dx, dy) =>
  mapTree(tree, (n) => ({
    ...n,
    x: n.x + dx,
    y: n.y + dy,
    ...(n.textBounds ? { textBounds: { ...n.textBounds, x: n.textBounds.x + dx, y: n.textBounds.y + dy } } : {}),
  }))

const FLIP = { left: 'right', right: 'left' }

/** The tree mirrored about the vertical centre line of its root. */
export function mirrorTree(tree) {
  const cx = tree.x + tree.width / 2
  return mapTree(tree, (n) => ({
    ...n,
    x: 2 * cx - (n.x + n.width),
    ...(n.type === 'text' && FLIP[n.align] ? { align: FLIP[n.align] } : {}),
    ...(n.textBounds ? { textBounds: { ...n.textBounds, x: 2 * cx - (n.textBounds.x + n.textBounds.width) } } : {}),
    ...(n.paddingLeft !== undefined || n.paddingRight !== undefined ? { paddingLeft: n.paddingRight, paddingRight: n.paddingLeft } : {}),
  }))
}

/** A new tree with the fix applied: the moves (with width and height; a moved text takes its textBounds along), or the top-level dx, dy, width, height of the fix. */
export function applyQFix(tree, fix) {
  const moves = fix.moves ?? (fix.dx || fix.dy ? [{ shapeId: fix.shapeId, dx: fix.dx ?? 0, dy: fix.dy ?? 0 }] : [])
  const byId = new Map(moves.map((m) => [m.shapeId, m]))
  const go = (n, ox, oy) => {
    const m = byId.get(n.id)
    const dx = ox + (m?.dx ?? 0)
    const dy = oy + (m?.dy ?? 0)
    const size = m ?? (n.id === fix.shapeId ? fix : {})
    return {
      ...n,
      x: n.x + dx,
      y: n.y + dy,
      ...(n.textBounds && (dx || dy) ? { textBounds: { ...n.textBounds, x: n.textBounds.x + dx, y: n.textBounds.y + dy } } : {}),
      ...(typeof size.width === 'number' ? { width: size.width } : {}),
      ...(typeof size.height === 'number' ? { height: size.height } : {}),
      children: n.children.map((c) => go(c, dx, dy)),
    }
  }
  return go(tree, 0, 0)
}

const T = (id, name, characters, x, y, w, h, extra = {}) => text(id, x, y, w, h, { name, characters, charCount: characters.length, ...extra })
const R = (id, name, x, y, w, h, extra = {}) => rect(id, x, y, w, h, { name, ...extra })
const F = (id, name, x, y, w, h, color, children, extra = {}) => board(id, x, y, w, h, children, { name, fills: [solid(color)], ...extra })

/** SRS-17 §1, AC-1: the Search Results screen with its numbers. */
export function searchResults() {
  const card1 = F('card1', 'Card 1', 2, 244, 385, 123, '#f7f8fa', [
    R('c1-avatar', 'Avatar', 18, 260, 48, 48),
    T('c1-name', 'Dr. Ana Ruiz', 'Dr. Ana Ruiz', 78, 260, 150, 22),
    T('c1-spec', 'Cardiologist', 'Cardiologist', 78, 286, 120, 18, { fontSize: 14 }),
    T('c1-price', '$80', '$80', 331, 260, 40, 22, { align: 'right' }),
    F('pill', 'Time pill', 18, 316, 160, 36, '#e8f0fe', [
      T('pill-day', 'Today,', 'Today,', 28, 325, 52, 18, { fontSize: 14 }),
      T('pill-time', '2:30 PM', '2:30 PM', 62, 325, 60, 18, { fontSize: 14 }),
    ]),
  ])
  const card2 = F('card2', 'Card 2', 2, 409, 385, 123, '#f7f8fa', [
    R('c2-avatar', 'Avatar', 18, 424, 48, 48),
    T('c2-name', 'Dr. Li Wei', 'Dr. Li Wei', 78, 424, 150, 22),
    T('c2-spec', 'Cardiologist', 'Cardiologist', 78, 450, 120, 18, { fontSize: 14 }),
  ])
  return page([
    F('sr', 'Search Results', 0, 0, 390, 844, '#ffffff', [
      T('title', 'Find a doctor', 'Find a doctor', 22, 60, 200, 32, { fontSize: 24 }),
      T('subtitle', 'Cardiologists near you', 'Cardiologists near you', 22, 104, 240, 20, { fontSize: 14 }),
      F('search', 'Search field', 35, 144, 320, 48, '#f1f3f5', [T('search-t', 'Search doctors', 'Search doctors', 51, 158, 120, 20)]),
      F('chip', 'Sort chip', 22, 208, 72, 32, '#eef1f5', [T('chip-t', 'Sort', 'Sort', 42, 214, 32, 20, { align: 'center' })]),
      T('count', '12 doctors found', '12 doctors found', 238, 214, 130, 20, { align: 'right' }),
      card1,
      card2,
      F('map', 'View map button', 35, 559, 320, 48, '#1f6fd1', [T('map-t', 'View map', 'View map', 163, 573, 64, 20, { align: 'center', fills: [solid('#ffffff')] })]),
    ]),
  ])
}

/** SRS-17 AC-2: the same screen with the numbers put right. */
export function searchResultsClean() {
  const card1 = F('card1', 'Card 1', 16, 268, 358, 132, '#f7f8fa', [
    R('c1-avatar', 'Avatar', 32, 284, 48, 48),
    T('c1-name', 'Dr. Ana Ruiz', 'Dr. Ana Ruiz', 92, 284, 150, 22),
    T('c1-spec', 'Cardiologist', 'Cardiologist', 92, 310, 120, 18, { fontSize: 14 }),
    T('c1-price', '$80', '$80', 318, 284, 40, 22, { align: 'right' }),
    F('pill', 'Time pill', 32, 340, 160, 44, '#e8f0fe', [T('pill-t', 'Today, 2:30 PM', 'Today, 2:30 PM', 58, 352, 108, 20, { fontSize: 14, align: 'center' })]),
  ])
  const card2 = F('card2', 'Card 2', 16, 416, 358, 80, '#f7f8fa', [
    R('c2-avatar', 'Avatar', 32, 432, 48, 48),
    T('c2-name', 'Dr. Li Wei', 'Dr. Li Wei', 92, 432, 150, 22),
    T('c2-spec', 'Cardiologist', 'Cardiologist', 92, 458, 120, 18, { fontSize: 14 }),
  ])
  return page([
    F('sr', 'Search Results', 0, 0, 390, 844, '#ffffff', [
      T('title', 'Find a doctor', 'Find a doctor', 16, 60, 200, 32, { fontSize: 24 }),
      T('subtitle', 'Cardiologists near you', 'Cardiologists near you', 16, 100, 240, 20, { fontSize: 14 }),
      F('search', 'Search field', 16, 144, 358, 48, '#f1f3f5', [T('search-t', 'Search doctors', 'Search doctors', 32, 158, 120, 20)]),
      F('chip', 'Sort chip', 16, 208, 72, 44, '#eef1f5', [T('chip-t', 'Sort', 'Sort', 36, 220, 32, 20, { align: 'center' })]),
      T('count', '12 doctors found', '12 doctors found', 244, 220, 130, 20, { align: 'right' }),
      card1,
      card2,
      F('map', 'View map button', 16, 520, 358, 48, '#1f6fd1', [T('map-t', 'View map', 'View map', 163, 534, 64, 20, { align: 'center', fills: [solid('#ffffff')] })]),
    ]),
  ])
}
