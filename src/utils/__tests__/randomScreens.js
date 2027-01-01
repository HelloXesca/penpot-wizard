// Seeded phone screens with small mistakes, and a judge of what a change did to them. The judge knows only what the
// screen was drawn to be (which shape holds which side of which surface) and what anyone sees: off the screen, new
// overlaps, cut letters, things alike that stop being alike, things that stood in one line. It must not use any notion
// of the code under test.
import { board, rect, ellipse, text, page, rng } from '../../plugin/__tests__/beautyFixtures'

const W = 390
const H = 844
const LETTER = 0.56
const look = (colour) => ({ fills: [{ kind: 'solid', color: colour, opacity: 1 }] })
const CARD = look('#eceef6')
const FIELD = look('#f4f5f8')
const ACTION = look('#2233aa')

/** One screen: { tree, specs, lines, alikes }. */
export function screen(seed) {
  const r = rng(seed)
  const pick = (a) => a[Math.floor(r() * a.length)]
  const jit = (p, m) => (r() < p ? Math.round((r() * 2 - 1) * m) : 0)
  const flat = r() < 0.7
  const P = pick([16, 20, 24])
  const kids = []
  const specs = [] // { id, kind, on, hx, hy, ox, oy }: where the designer put a shape on its surface
  const lines = [] // { a, b, axis }: two shapes with one middle
  const alikes = [] // ids that are drawn alike
  let n = 0
  const next = () => `c${(n += 1)}`

  const T = (id, x, y, s, fs, align = 'left', colour = '#1a1a1a', boxw = null, extra = {}) => {
    const w = s.length * fs * LETTER
    const h = Math.round(fs * 1.25)
    const bw = boxw ?? w
    const bx = align === 'right' ? x + w - bw : align === 'center' ? x + w / 2 - bw / 2 : x
    return text(id, bx, y, bw, h, { characters: s, charCount: s.length, fontSize: fs, align, growType: boxw ? 'fixed' : 'auto-width', textBounds: { x, y, width: w, height: h }, ...look(colour), ...extra })
  }
  const textW = (s, fs) => s.length * fs * LETTER
  /** Puts a shape of w x h on `card` by the sides it holds, off by (jx, jy), and notes what was meant. */
  const put = (list, card, id, kind, w, h, hx, ox, hy, oy, make, jx = 0, jy = 0) => {
    const x = hx === 'l' || hx === 's' ? card.x + ox : hx === 'r' ? card.x + card.w - ox - w : card.x + (card.w - w) / 2
    const y = hy === 't' ? card.y + oy : hy === 'b' ? card.y + card.h - oy - h : card.y + (card.h - h) / 2
    const node = make(x + jx, y + jy)
    list.push(node)
    specs.push({ id, kind, on: card.id, hx, ox, hy, oy })
    return node
  }
  /** A card and what lies on it, as a board or flat beside it. */
  const surface = (list, c, inner, extra) => {
    if (flat) list.push(rect(c.id, c.x, c.y, c.w, c.h, extra), ...inner)
    else list.push(board(c.id, c.x, c.y, c.w, c.h, inner, extra))
  }
  const label = (list, b, s, fs, jx, jy, colour = '#ffffff') =>
    put(list, b, `${b.id}t`, 'label', textW(s, fs), Math.round(fs * 1.25), 'c', 0, 'c', 0, (x, y) => T(`${b.id}t`, x, y, s, fs, 'center', colour), jx, jy)
  const button = (list, b, s, fs = 14, jx = jit(0.2, 3), jy = jit(0.3, 4)) => {
    const inner = []
    label(inner, b, s, fs, jx, jy)
    surface(list, b, inner, { ...ACTION, borderRadius: 8, name: 'Button' })
  }

  const parts = {
    rows(y) {
      const count = pick([3, 4]); const h = pick([56, 64, 72]); const gap = pick([8, 12])
      const icon = r() < 0.7; const trail = pick(['price', 'chev', 'toggle', 'none']); const badge = r() < 0.35; const sub = r() < 0.5
      const ids = []
      for (let i = 0; i < count; i += 1) {
        const j = jit(0.35, 12)
        const c = { id: next(), x: P + j, y: y + jit(0.15, 3), w: W - 2 * P - 2 * j, h }
        if (r() < 0.15) c.w = W - 2 * P
        ids.push(c.id)
        const inner = []
        const tx = icon ? 56 : 16
        if (icon) put(inner, c, `${c.id}i`, 'icon', 24, 24, 'l', 16, 'c', 0, (x, yy) => ellipse(`${c.id}i`, x, yy, 24, 24, look('#5544dd')), jit(0.1, 2), jit(0.2, 3))
        if (sub) {
          put(inner, c, `${c.id}t`, 'text', 0, 18, 'l', tx, 't', h / 2 - 19, (x, yy) => T(`${c.id}t`, x, yy, 'Coffee shop', 14), jit(0.15, 3))
          put(inner, c, `${c.id}s`, 'text', 0, 15, 'l', tx, 't', h / 2 + 2, (x, yy) => T(`${c.id}s`, x, yy, 'Yesterday', 12, 'left', '#555555'), jit(0.15, 3))
        } else {
          put(inner, c, `${c.id}t`, 'text', 0, 18, 'l', tx, 'c', 0, (x, yy) => T(`${c.id}t`, x, yy, 'Coffee shop', 14), jit(0.15, 3), jit(0.2, 3))
          if (icon) lines.push({ a: `${c.id}i`, b: `${c.id}t`, axis: 'y' })
        }
        if (trail === 'price') put(inner, c, `${c.id}p`, 'price', textW('$12.00', 14), 18, 'r', 16, 'c', 0, (x, yy) => T(`${c.id}p`, x, yy, '$12.00', 14, 'right', '#1a1a1a', 70), jit(0.1, 3))
        if (trail === 'chev') put(inner, c, `${c.id}p`, 'chevron', 16, 16, 'r', 16, 'c', 0, (x, yy) => rect(`${c.id}p`, x, yy, 16, 16, look('#333333')), jit(0.1, 2))
        if (trail === 'toggle') put(inner, c, `${c.id}p`, 'switch', 44, 24, 'r', 16, 'c', 0, (x, yy) => rect(`${c.id}p`, x, yy, 44, 24, { ...look('#22aa66'), borderRadius: 12 }))
        if (r() < 0.3) put(inner, c, `${c.id}d`, 'divider', c.w - tx, 1, 'r', 0, 'b', 0, (x, yy) => rect(`${c.id}d`, x, yy, c.w - tx, 1, look('#cccccc')))
        const over = []
        if (badge && i === 0) put(over, c, `${c.id}b`, 'badge', 16, 16, 'r', -6, 't', -6, (x, yy) => ellipse(`${c.id}b`, x, yy, 16, 16, look('#dd0000')))
        surface(kids, c, inner, { ...CARD, borderRadius: 12 })
        kids.push(...over)
        y += h + gap
      }
      alikes.push(ids)
      return y
    },
    tiles(y) {
      const w = pick([72, 76]); const g = (W - 2 * P - 4 * w) / 3; const word = pick(['Send', 'Statements', 'Request']); const dot = r() < 0.5
      const ids = []
      for (let i = 0; i < 4; i += 1) {
        const c = { id: next(), x: P + i * (w + g) + jit(0.25, 7), y: y + jit(0.15, 3), w, h: 80 }
        ids.push(c.id)
        const inner = []
        put(inner, c, `${c.id}i`, 'icon', 24, 24, 'c', 0, 't', 16, (x, yy) => rect(`${c.id}i`, x, yy, 24, 24, look('#5544dd')), jit(0.15, 3))
        put(inner, c, `${c.id}t`, 'text', textW(word, 12), 15, 'c', 0, 'b', 14, (x, yy) => T(`${c.id}t`, x, yy, word, 12, 'center', '#1a1a1a', 80), jit(0.15, 3))
        surface(kids, c, inner, { ...CARD, borderRadius: 16 })
        if (dot && r() < 0.5) put(kids, c, `${c.id}b`, 'badge', 16, 16, 'r', -5, 't', -5, (x, yy) => ellipse(`${c.id}b`, x, yy, 16, 16, look('#dd0000')))
      }
      alikes.push(ids)
      return y + 96
    },
    chips(y, big = false) {
      const h = big ? pick([32, 36, 40, 48]) : pick([24, 28, 32])
      let x = P
      for (let i = 0; i < (big ? 2 : 3); i += 1) {
        const s = pick(['Buy', 'Cancel', 'New']); const fs = big ? 14 : 12
        const c = { id: next(), x, y: y + jit(0.15, 2), w: Math.round(textW(s, fs) + 32), h }
        const inner = []
        label(inner, c, s, fs, jit(0.2, 3), jit(0.35, 4))
        surface(kids, c, inner, { ...ACTION, borderRadius: 8, name: big ? 'Button' : 'Chip' })
        x += c.w + 12
      }
      return y + h + 20
    },
    buttons(y) {
      return parts.chips(y, true)
    },
    hero(y, dark = true) {
      const j = jit(0.5, 12)
      const c = { id: next(), x: P + j, y, w: W - 2 * P - 2 * j, h: pick([140, 200]) }
      kids.push(rect(c.id, c.x, c.y, c.w, c.h, { ...(dark ? look('#22304a') : CARD), borderRadius: 16 }))
      const colour = dark ? '#ffffff' : '#1a1a1a'
      put(kids, c, `${c.id}h`, 'text', textW('Spring sale', 18), 23, 'l', 20, 't', 20, (x, yy) => T(`${c.id}h`, x, yy, 'Spring sale', 18, 'left', colour), jit(0.2, 3))
      put(kids, c, `${c.id}x`, 'text', textW('All the new things', 14), 18, 'l', 20, 't', 50, (x, yy) => T(`${c.id}x`, x, yy, 'All the new things', 14, 'left', colour), jit(0.2, 3))
      const b = { id: `${c.id}B`, w: 96, h: pick([32, 40, 44]) }
      b.x = c.x + 20
      b.y = c.y + c.h - 20 - b.h
      specs.push({ id: b.id, kind: 'button', on: c.id, hx: 'l', ox: 20, hy: 'b', oy: 20 })
      button(kids, b, 'Shop')
      if (r() < 0.5) put(kids, c, `${c.id}m`, 'picture', 64, 64, 'r', 20, 't', 20, (x, yy) => rect(`${c.id}m`, x, yy, 64, 64, look('#ddaa44')))
      return y + c.h + 16
    },
    panel(y) {
      return parts.hero(y, false)
    },
    dialog(y) {
      const c = { id: next(), x: P + jit(0.4, 8), y, w: 0, h: 180 }
      c.w = W - 2 * c.x
      const inner = []
      put(inner, c, `${c.id}h`, 'text', textW('Delete file?', 18), 23, 'l', 24, 't', 24, (x, yy) => T(`${c.id}h`, x, yy, 'Delete file?', 18), jit(0.25, 6))
      put(inner, c, `${c.id}x`, 'text', textW('This cannot be undone.', 14), 18, 'l', 24, 't', 60, (x, yy) => T(`${c.id}x`, x, yy, 'This cannot be undone.', 14), jit(0.25, 6))
      const h = pick([32, 40]); const ok = { id: `${c.id}o`, w: 96, h }; const no = { id: `${c.id}n`, w: 96, h }
      ok.x = c.x + c.w - 24 - ok.w; no.x = ok.x - 12 - no.w
      ok.y = no.y = c.y + c.h - 24 - h
      specs.push({ id: ok.id, kind: 'button', on: c.id, hx: 'r', ox: 24, hy: 'b', oy: 24 }, { id: no.id, kind: 'button', on: c.id, hx: 'r', ox: 132, hy: 'b', oy: 24 })
      button(inner, no, 'Cancel')
      button(inner, ok, 'Delete')
      alikes.push([ok.id, no.id])
      surface(kids, c, inner, { ...CARD, borderRadius: 20 })
      return y + c.h + 16
    },
    fields(y) {
      const h = pick([44, 48, 56]); const ids = []
      for (let i = 0; i < 2; i += 1) {
        const c = { id: next(), x: P + jit(0.25, 6), y: y + jit(0.2, 3), w: W - 2 * P, h }
        ids.push(c.id)
        const inner = []
        put(inner, c, `${c.id}i`, 'icon', 20, 20, 'l', 16, 'c', 0, (x, yy) => rect(`${c.id}i`, x, yy, 20, 20, look('#777777')), jit(0.15, 3), jit(0.2, 3))
        put(inner, c, `${c.id}t`, 'text', textW('Your email', 14), 18, 'l', 48, 'c', 0, (x, yy) => T(`${c.id}t`, x, yy, 'Your email', 14, 'left', '#666666'), jit(0.15, 3), jit(0.2, 3))
        lines.push({ a: `${c.id}i`, b: `${c.id}t`, axis: 'y' })
        surface(kids, c, inner, { ...FIELD, borderRadius: 8, name: 'Input' })
        y += h + 12
      }
      alikes.push(ids)
      return y + 8
    },
    columns(y) {
      const g = pick([12, 16]); const w = (W - 2 * P - g) / 2; const ids = []
      for (let i = 0; i < 2; i += 1) {
        const c = { id: next(), x: P + i * (w + g) + jit(0.25, 5), y: y + jit(0.2, 4), w, h: 96 }
        ids.push(c.id)
        const inner = []
        put(inner, c, `${c.id}t`, 'text', textW('Balance', 12), 15, 'l', 16, 't', 16, (x, yy) => T(`${c.id}t`, x, yy, 'Balance', 12, 'left', '#555555'), jit(0.2, 5))
        put(inner, c, `${c.id}v`, 'text', textW('$1,200', 22), 28, 'l', 16, 't', 40, (x, yy) => T(`${c.id}v`, x, yy, '$1,200', 22), jit(0.2, 5))
        put(inner, c, `${c.id}g`, 'bar', w - 32, 6, 's', 16, 'b', 12, (x, yy) => rect(`${c.id}g`, x, yy, w - 32, 6, look('#22aa66')))
        surface(kids, c, inner, { ...CARD, borderRadius: 12 })
      }
      alikes.push(ids)
      return y + 112
    },
    nested(y) {
      const c = { id: next(), x: P + jit(0.4, 10), y, w: 0, h: 168 }
      c.w = W - 2 * c.x
      const inner = []
      put(inner, c, `${c.id}h`, 'text', textW('This week', 16), 20, 'l', 16, 't', 16, (x, yy) => T(`${c.id}h`, x, yy, 'This week', 16), jit(0.25, 6))
      const ids = []
      for (let i = 0; i < 2; i += 1) {
        const d = { id: `${c.id}r${i}`, x: c.x + 16 + jit(0.25, 6), y: c.y + 44 + i * 56, w: c.w - 32, h: 48 }
        ids.push(d.id)
        specs.push({ id: d.id, kind: 'inner card', on: c.id, hx: 's', ox: 16, hy: 't', oy: 44 + i * 56 })
        const row = []
        put(row, d, `${d.id}t`, 'text', textW('Visits', 14), 18, 'l', 12, 'c', 0, (x, yy) => T(`${d.id}t`, x, yy, 'Visits', 14), jit(0.15, 3), jit(0.2, 3))
        put(row, d, `${d.id}v`, 'price', textW('348', 14), 18, 'r', 12, 'c', 0, (x, yy) => T(`${d.id}v`, x, yy, '348', 14, 'right'), jit(0.1, 3))
        surface(inner, d, row, { ...look('#ffffff'), borderRadius: 8 })
      }
      alikes.push(ids)
      surface(kids, c, inner, { ...CARD, borderRadius: 16 })
      return y + c.h + 16
    },
    tabsTop(y) {
      const w = (W - 2 * P) / 3; const on = Math.floor(r() * 3); const j = jit(0.4, 4)
      const track = { id: next(), x: P, y, w: W - 2 * P, h: 40 }
      kids.push(rect(track.id, track.x, track.y, track.w, track.h, { ...FIELD, borderRadius: 10 }))
      const ids = []
      ;['All', 'Open', 'Done'].forEach((s, i) => {
        const tab = { id: `${track.id}k${i}`, x: P + i * w, y: y + 4, w, h: 32 }
        if (i === on) kids.push(rect(`${tab.id}p`, tab.x + 2, tab.y, w - 4, 32, { ...look('#ffffff'), borderRadius: 8 }))
        const tw = textW(s, 12)
        kids.push(T(`${tab.id}t`, tab.x + (w - tw) / 2, tab.y + 8 + (i === on ? j : 0), s, 12, 'center', '#1a1a1a', null, i === on ? { fontWeight: 700 } : {}))
        specs.push({ id: `${tab.id}t`, kind: 'tab', still: true })
        ids.push(`${tab.id}t`)
      })
      alikes.push(ids)
      return y + 56
    },
    flex(y) {
      const c = { id: next(), x: P + jit(0.4, 10), y: y + jit(0.2, 3), w: 0, h: pick([56, 64]) }
      c.w = W - 2 * c.x
      const pad = pick([8, 12, 16]); const gap = pick([8, 12])
      const mid = c.y + c.h / 2
      const inner = [
        ellipse(`${c.id}i`, c.x + pad, mid - 16, 32, 32, look('#5544dd')),
        T(`${c.id}t`, c.x + pad + 32 + gap, mid - 9, 'Anna Smith', 14),
        rect(`${c.id}p`, c.x + pad + 32 + gap + textW('Anna Smith', 14) + gap, mid - 12, 48, 24, { ...ACTION, borderRadius: 6 }),
      ]
      kids.push(board(c.id, c.x, c.y, c.w, c.h, inner, { ...CARD, borderRadius: 12, layout: 'flex', dir: 'row', alignItems: 'center', justifyContent: 'start', rowGap: 0, columnGap: gap, paddingTop: 0, paddingBottom: 0, paddingLeft: pad, paddingRight: pad }))
      specs.push({ id: `${c.id}i`, kind: 'icon', on: c.id, hx: 'l', ox: pad, hy: 'c', oy: 0 })
      lines.push({ a: `${c.id}i`, b: `${c.id}t`, axis: 'y' }, { a: `${c.id}t`, b: `${c.id}p`, axis: 'y' })
      return y + c.h + 16
    },
  }

  kids.push(T('title', P, 40, pick(['Accounts', 'Messages', 'Today']), 28))
  let y = 100
  const sections = pick([1, 2, 2])
  for (let q = 0; q < sections; q += 1) y = parts[pick(['rows', 'tiles', 'chips', 'hero', 'panel', 'buttons', 'dialog', 'fields', 'columns', 'nested', 'tabsTop', 'flex'])](y) + 12
  const S = { id: 'S', x: 0, y: 0, w: W, h: H }
  if (r() < 0.5) put(kids, S, 'fab', 'float', 56, 56, 'r', P, 'b', 100, (x, yy) => rect('fab', x, yy, 56, 56, { ...look('#dd3355'), borderRadius: pick([28, 16]) }))
  if (r() < 0.5) {
    kids.push(rect('bar', 0, H - 80, W, 80, look('#f4f4f4')))
    const w = W / 4
    const bold = r() < 0.5 ? Math.floor(r() * 4) : -1
    const words = []
    for (let i = 0; i < 4; i += 1) {
      const tw = textW('Home', 12)
      kids.push(rect(`bi${i}`, i * w + w / 2 - 12, H - 66, 24, 24, look('#555555')), T(`bt${i}`, i * w + w / 2 - tw / 2, H - 36, 'Home', 12, 'center', '#333333', null, i === bold ? { fontWeight: 700 } : {}))
      specs.push({ id: `bi${i}`, kind: 'tab', still: true }, { id: `bt${i}`, kind: 'tab', still: true })
      lines.push({ a: `bi${i}`, b: `bt${i}`, axis: 'x' })
      words.push(`bt${i}`)
    }
    alikes.push(words)
  }
  return { tree: page([board('S', 0, 0, W, H, kids, look('#ffffff'))]), specs, lines, alikes }
}

// ---------------------------------------------------------------- the judge

const FAR = 2
const ink = (n) => (n.type === 'text' && n.textBounds ? n.textBounds : n)
const middle = (n, axis) => (axis === 'x' ? ink(n).x + ink(n).width / 2 : ink(n).y + ink(n).height / 2)
const meet = (a, b) => Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 1 && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 1
const cut = (n) => n.type === 'text' && n.growType === 'fixed' && !!n.textBounds && (n.textBounds.width > n.width + 1 || n.textBounds.height > n.height + 1)

function shapes(tree) {
  const out = new Map()
  const walk = (node, above) => {
    if (node.id !== 'page' && node.id !== 'S') out.set(node.id, { node, above })
    for (const c of node.children ?? []) walk(c, [...above, node.id])
  }
  walk(tree, [])
  return out
}

/** How far a shape is from where it was meant to be, per axis. */
function off(spec, map) {
  const b = ink(map.get(spec.id).node)
  const s = spec.on === 'S' ? { x: 0, y: 0, width: W, height: H } : map.get(spec.on).node
  const x = {
    l: () => b.x - s.x - spec.ox,
    r: () => s.x + s.width - b.x - b.width - spec.ox,
    c: () => b.x + b.width / 2 - (s.x + s.width / 2),
    s: () => Math.max(Math.abs(b.x - s.x - spec.ox), Math.abs(s.x + s.width - b.x - b.width - spec.ox)),
  }[spec.hx]()
  const y = { t: () => b.y - s.y - spec.oy, b: () => s.y + s.height - b.y - b.height - spec.oy, c: () => b.y + b.height / 2 - (s.y + s.height / 2) }[spec.hy]()
  return [Math.abs(x), Math.abs(y)]
}

/** What is worse on `after` than on the screen as it was: [kind, id, detail]. Empty: nothing. */
export function judge({ tree, specs, lines, alikes }, after) {
  const a = shapes(tree)
  const b = shapes(after)
  const out = []
  for (const s of specs) {
    if (s.still) {
      const [u, v] = [a.get(s.id).node, b.get(s.id).node]
      if (Math.abs(middle(u, 'x') - middle(v, 'x')) > FAR || Math.abs(middle(u, 'y') - middle(v, 'y')) > 4) out.push(['tab moved', s.id, `${Math.round(middle(u, 'x'))},${Math.round(middle(u, 'y'))} to ${Math.round(middle(v, 'x'))},${Math.round(middle(v, 'y'))}`])
      continue
    }
    const [was, now] = [off(s, a), off(s, b)]
    ;['x', 'y'].forEach((axis, i) => {
      if (now[i] > was[i] + FAR) out.push([`${s.kind} ${axis} ${axis === 'x' ? s.hx : s.hy}`, s.id, `off ${was[i].toFixed(1)} to ${now[i].toFixed(1)}`])
    })
  }
  for (const l of lines) {
    const was = Math.abs(middle(a.get(l.a).node, l.axis) - middle(a.get(l.b).node, l.axis))
    const now = Math.abs(middle(b.get(l.a).node, l.axis) - middle(b.get(l.b).node, l.axis))
    if (now > Math.max(was, 0) + FAR) out.push(['line broken', `${l.a}/${l.b}`, `${was.toFixed(1)} to ${now.toFixed(1)}`])
  }
  for (const ids of alikes) {
    for (const key of ['width', 'height', 'fontSize']) {
      const spread = (map) => {
        const values = ids.map((id) => map.get(id).node[key] ?? 0)
        return Math.max(...values) - Math.min(...values)
      }
      // letters differ in width; a box is compared only for what is not a text
      if (a.get(ids[0]).node.type === 'text' && key !== 'fontSize') continue
      if (spread(b) > spread(a) + (key === 'fontSize' ? 0.5 : FAR)) out.push(['no longer alike', ids.join('/'), key])
    }
  }
  const ids = [...a.keys()].filter((id) => !/d$/.test(id))
  for (let i = 0; i < ids.length; i += 1) {
    const [p, q] = [a.get(ids[i]), b.get(ids[i])]
    const [u, v] = [ink(p.node), ink(q.node)]
    if ((v.x < -0.5 || v.x + v.width > W + 0.5) && u.x >= -0.5 && u.x + u.width <= W + 0.5) out.push(['off screen', ids[i], ''])
    if (!cut(p.node) && cut(q.node)) out.push(['letters cut', ids[i], ''])
    for (let j = i + 1; j < ids.length; j += 1) {
      if (p.above.includes(ids[j]) || a.get(ids[j]).above.includes(ids[i])) continue
      if (!meet(u, ink(a.get(ids[j]).node)) && meet(v, ink(b.get(ids[j]).node))) out.push(['new overlap', `${ids[i]}/${ids[j]}`, ''])
    }
  }
  return out
}
