// SRS-34 FR-9.4: the contrast check of damageOf keeps the answer without a shortcut, a comparison of every text of the
// whole page, for the plan (one guard for many candidates) and for the check after writing (no guard). A text is read
// on whatever lies under it, whichever top board holds that. The first test shares textContrasts with the code, so it
// is no independent proof; the second paints the page with code of its own. Seeded random edits; bounded testing.
// @covers SRS-34 FR-9.4 AC-21
import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'
import { board, page, rect, rng, solid, text } from '../../plugin/__tests__/beautyFixtures'
import { textContrasts } from '../../plugin/beautyLint'
import { applyWrites, indexTree } from '../fixCopy'
import { damageOf, filled, guardOf } from '../fixGuard'
import { pickEdit } from '../goalEdits'

const DIR = path.join(path.dirname(new URL(import.meta.url).pathname), 'fixScreens')
const find = (json) => (json?.tree ? json : find(json?.payload ?? json?.result))
const saved = () => fs.readdirSync(DIR).filter((f) => f.endsWith('.json')).sort()
  .map((f) => find(JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'))))
const FILLS = ['#ffffff', '#eeeeee', '#dddddd', '#bbbbbb', '#999999', '#888888', '#555555', '#222222', '#000000', '#3366cc', '#99bbee']

/** The top boards as plain rectangles under their former children. */
const opened = (tree) => ({
  ...tree,
  children: tree.children.flatMap((b) => (b.children?.length ? [{ ...b, type: 'rectangle', layout: undefined, children: [] }, ...b.children] : [b])),
})

/** Loose shapes, and boards with and without a fill, all over one another. */
function random(seed) {
  const r = rng(seed)
  const int = (n) => Math.floor(r() * n)
  const fill = () => [solid(FILLS[int(FILLS.length)])]
  const shape = (id) => {
    const [x, y] = [int(300), int(300)]
    return r() < 0.5 ? text(`t${id}`, x, y, 100, 20, { fills: fill() }) : rect(`r${id}`, x, y, 40 + int(200), 30 + int(150), { fills: fill() })
  }
  const loose = Array.from({ length: 3 + int(5) }, (_, i) => shape(`${seed}-${i}`))
  const boards = Array.from({ length: int(4) }, (_, k) => board(`b${seed}-${k}`, int(200), int(200), 250, 200,
    Array.from({ length: 1 + int(3) }, (_, i) => shape(`${seed}-${k}-${i}`)), { fills: r() < 0.5 ? fill() : [] }))
  return page([...loose, ...boards])
}

/** A write of one or two shapes: a colour, a place, a size or a font size. */
function edit(r, shapes) {
  const int = (n) => Math.floor(r() * n)
  const one = () => {
    const n = shapes[int(shapes.length)]
    const kind = int(n.type === 'text' ? 4 : 3)
    if (kind === 0 && n.fills?.[0]) return { id: n.id, fill: FILLS[int(FILLS.length)] }
    if (kind === 1) return { id: n.id, x: n.x + int(161) - 80, y: n.y + int(161) - 80 }
    if (kind === 3) return { id: n.id, fs: Math.max(8, n.fontSize + int(17) - 8) }
    return { id: n.id, w: Math.max(4, n.width + int(201) - 100), h: Math.max(4, n.height + int(121) - 60) }
  }
  return r() < 0.7 ? [one()] : [one(), one()]
}

const reference = (base, after, asked, bg) => {
  const was = textContrasts(base, bg, { every: true })
  return [...textContrasts(after, bg)].filter(([id, ratio]) => !asked.has(id) && ratio < was.get(id)).map(([id]) => id).sort()
}

// the reviewer's own reading of a page, with no code of the project: what lies under the middle of each text, painted
// back to front; a text over something that cannot be told (an image, a curve, a turned shape) is left out
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
const lum = (c) => c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
  .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0)
const mix = (top, under, a) => top.map((v, i) => v * a + under[i] * (1 - a))
const holds = (b, x, y) => x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height
function painted(tree, bg) {
  const items = []
  const walk = (n, opacity, clips, root) => {
    if (n.hidden) return
    const o = opacity * (root ? 1 : n.opacity ?? 1)
    if (!root) items.push({ n, o, clips })
    for (const c of n.children ?? []) walk(c, o, !root && n.type === 'board' && n.clip !== false ? [...clips, n] : clips, false)
  }
  walk(tree, 1, [], true)
  const out = new Map()
  items.forEach(({ n, o }, at) => {
    if (n.type !== 'text' || n.fills?.length !== 1 || !n.fills[0].color) return
    const [x, y] = [n.x + n.width / 2, n.y + n.height / 2]
    let under = rgb(bg)
    let known = true
    for (const k of items.slice(0, at)) {
      if (k.n.type === 'text' || k.n.type === 'group' || !holds(k.n, x, y) || k.clips.some((q) => !holds(q, x, y))) continue
      for (const f of [...(k.n.fills ?? [])].reverse()) {
        if (!f.color) { known = false; continue }
        const a = (f.opacity ?? 1) * k.o
        if (a >= 0.999) known = true
        under = mix(rgb(f.color), under, a)
      }
      if (['path', 'boolean', 'svg-raw', 'image', 'ellipse'].includes(k.n.type) || k.n.rotation) known = false
    }
    if (!known) return
    const [p, q] = [lum(mix(rgb(n.fills[0].color), under, (n.fills[0].opacity ?? 1) * o)), lum(under)]
    const large = n.fontSize >= 24 || ((n.fontWeight ?? 400) >= 700 && n.fontSize >= 18.66)
    out.set(n.id, { ratio: (Math.max(p, q) + 0.05) / (Math.min(p, q) + 0.05), need: large ? 3 : 4.5 })
  })
  return out
}

describe('SRS-34 FR-9.4 contrast over the whole page', () => {
  it('SRS-34 AC-21: a second reading of the page, with code of its own, finds the same texts', { timeout: 600000 }, () => {
    const trees = [
      ...saved().map((p) => ({ tree: p.tree, bg: p.pageBackground ?? '#eeeeee', n: 60 })),
      ...Array.from({ length: 300 }, (_, i) => ({ tree: random(9100 + i), bg: '#ffffff', n: 10 })),
    ]
    const r = rng(77)
    const count = { edits: 0, worse: 0 }
    const differ = []
    trees.forEach(({ tree, bg, n }, at) => {
      const shapes = [...indexTree(tree).values()].filter((v) => v.parent && !v.node.hidden && Number.isFinite(v.node.x)).map((v) => v.node)
      if (!shapes.length) return
      const was = painted(tree, bg)
      for (let i = 0; i < n; i += 1) {
        const writes = edit(r, shapes)
        const asked = filled(writes)
        const after = applyWrites(tree, writes)
        const damage = damageOf(tree, after, { targets: new Set(writes.map((w) => w.id)), asked, pageBackground: bg })
        const got = new Set(damage.filter((d) => d.kind === 'contrast').map((d) => d.id))
        if (damage.length > got.size) continue
        const now = painted(after, bg)
        count.edits += 1
        // a hundredth of rounding on each side is no difference
        const want = [...now].filter(([id, v]) => !asked.has(id) && v.ratio < v.need - 0.011 && v.ratio < was.get(id)?.ratio - 0.011).map(([id]) => id)
        if (want.length) count.worse += 1
        const missed = want.filter((id) => !got.has(id))
        const extra = [...got].filter((id) => !want.includes(id) && was.get(id)?.ratio - now.get(id)?.ratio > 0.03)
        if (missed.length || extra.length) differ.push([at, i, writes, missed, extra])
      }
    })
    process.stdout.write(`== contrast, second reading ${JSON.stringify(count)}, ${differ.length} differences\n`)
    expect(differ.slice(0, 5)).toEqual([])
    expect(count.worse).toBeGreaterThan(50)
  })


  it('SRS-34 AC-21: the plan and the check after writing answer as the whole page does', { timeout: 600000 }, () => {
    const screens = saved()
    const trees = [
      ...screens.map((p) => ({ tree: p.tree, bg: p.pageBackground, n: 25 })),
      ...screens.map((p) => ({ tree: opened(p.tree), bg: p.pageBackground, n: 25 })),
      ...Array.from({ length: 300 }, (_, i) => ({ tree: random(3400 + i), bg: '#ffffff', n: 8 })),
    ]
    const r = rng(34)
    const count = { edits: 0, worse: 0, compared: 0 }
    const differ = []
    trees.forEach(({ tree, bg, n }, at) => {
      const shapes = [...indexTree(tree).values()].filter((v) => v.parent && !v.node.hidden && Number.isFinite(v.node.x)).map((v) => v.node)
      if (!shapes.length) return
      const guard = guardOf(tree)
      for (let i = 0; i < n; i += 1) {
        const writes = edit(r, shapes)
        const after = applyWrites(tree, writes)
        const asked = filled(writes)
        const want = reference(tree, after, asked, bg)
        const options = { targets: new Set(writes.map((w) => w.id)), asked, pageBackground: bg }
        count.edits += 1
        if (want.length) count.worse += 1
        for (const [where, damage] of [['plan', damageOf(tree, after, { ...options, guard })], ['check', damageOf(tree, after, options)]]) {
          const got = damage.filter((d) => d.kind === 'contrast').map((d) => d.id).sort()
          // with other harm the change is refused anyway and contrast is not asked
          if (damage.length > got.length) continue
          count.compared += 1
          if (got.join() !== want.join()) differ.push([at, i, where, got, want])
        }
      }
    })
    process.stdout.write(`== contrast ${JSON.stringify(count)}, ${differ.length} differences\n`)
    expect(differ.slice(0, 5)).toEqual([])
    expect(count.edits).toBeGreaterThanOrEqual(1000)
    expect(count.worse).toBeGreaterThan(100)
  })

  // the two cases of the review: "stronger" on a card whose text belongs to no top shape of the card
  const swatches = ['#dddddd', '#eeeeee', '#bbbbbb', '#223355', '#112244'].map((f, i) => rect(`s${i}`, 900 + i * 60, 900, 40, 40, { fills: [solid(f)] }))
  const card = () => rect('card', 100, 100, 300, 200, { fills: [solid('#dddddd')] })
  const label = () => text('label', 120, 120, 120, 20, { fills: [solid('#888888')] })
  it.each([
    ['a loose card and a loose text', () => page([card(), label(), ...swatches])],
    ['a card in one board and a text in another over it', () => page([
      board('A', 50, 50, 600, 600, [card()]), board('B', 110, 110, 200, 100, [label()], { fills: [] }), ...swatches,
    ])],
  ])('SRS-34 AC-21: %s: no edit of the card is taken that makes the text harder to read', (name, make) => {
    for (const goal of ['stronger', 'quieter']) {
      const tree = make()
      const got = pickEdit(tree, { shapeIds: ['card'], goal, amount: 'clearly' }, { lintOptions: { pageBackground: '#ffffff' }, budgetMs: Infinity, now: () => 0 })
      if (got.status === 'ok') expect(reference(tree, applyWrites(tree, got.writes), filled(got.writes), '#ffffff'), goal).toEqual([])
      if (goal === 'stronger') expect(got.refusedBy?.contrast).toBeGreaterThan(0)
    }
    expect(damageOf(make(), applyWrites(make(), [{ id: 'card', fill: '#bbbbbb' }])).map((d) => d.kind)).toEqual(['contrast'])
  })
})
