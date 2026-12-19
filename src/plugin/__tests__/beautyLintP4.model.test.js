// SRS-15 AC-5, model-based test for B-5 to B-11 (FR-12 to FR-17, FR-19.3, FR-19.4, FR-20).
// Random cases (seeded, reproducible) run on the REAL lintDesign, and the theorems of specs/lean/srs15
// (TypeScale, Proximity, Balance, Hue, Consistency, Align, Units) are checked on the results.
// The oracles below are written from the Lean definitions, not imported from the rules.
// Bounds: SEED 0x5E154, CASES = 300 per property; sizes in 1/10 px (8 to 48 px); gaps and weights are whole numbers; coordinates are
// multiples of 0.25 px; hues from 0 to 359 on HSV colours with s = v = 0.8; cases closer than 2 degrees to the hue tolerance are drawn
// again. Evidence, not proof.
// Not checked here (unit tests instead, see section 10.2 of the SRS): FR-12.3 to FR-12.5, B-7 down, FR-16.5, FR-17, the copies merge.
import { afterAll, describe, expect, it } from 'vitest'
import { lintDesign } from '../beautyLint'
import { angle, clash } from '../beautyRules/hue'
import { applyFix, board, group, mapTree, page, rect, rng, solid, text } from './beautyFixtures'
import { bare, card, filled, hsvHex, image } from './beautyP4Fixtures'

const SEED = 0x5e154
const CASES = 300
const stats = {}
const count = (name, fired) => {
  stats[name] ??= { fired: 0, quiet: 0 }
  stats[name][fired ? 'fired' : 'quiet'] += 1
}
const witnessed = (name) => {
  expect(stats[name].fired, `${name} fired`).toBeGreaterThan(20)
  expect(stats[name].quiet, `${name} quiet`).toBeGreaterThan(20)
}
afterAll(() => {
  // eslint-disable-next-line no-console
  console.log(`SRS-15 P4 model test: seed 0x${SEED.toString(16)}, ${CASES} cases per property, fired/quiet ${JSON.stringify(stats)}`)
})

const lint = (tree, rules, opts = {}) => lintDesign(tree, { rules, ...opts })
const only = (res, rule, pred = () => true) => res.findings.filter((f) => f.rule === rule && pred(f))
const pick = (r, list) => list[Math.floor(r() * list.length)]
const int = (r, lo, hi) => lo + Math.floor(r() * (hi - lo + 1))
const scale = (tree, k) => mapTree(tree, (n) => ({ ...n, x: n.x * k, y: n.y * k, width: n.width * k, height: n.height * k }))

// ------------------------------------------------------------------ B-5, Lean TypeScale
const tooClose = (a, b) => a !== b && 100 * a < 115 * b && 100 * b < 115 * a
const sizesTree = (a10, b10) => page([bare('S', 0, 0, 800, 600, [text('ta', 20, 20, 100, 30, { fontSize: a10 / 10, growType: 'fixed' }), text('tb', 20, 80, 100, 30, { fontSize: b10 / 10, growType: 'fixed' })], { name: 'Home' })])
const closeFindings = (tree) => only(lint(tree, ['B-5']), 'B-5', (f) => f.measured.ratio !== undefined)
function sizeCase(r) {
  const a = int(r, 80, 480)
  const b = r() < 0.5 ? Math.max(80, Math.min(480, Math.round(a * (0.85 + r() * 0.3)))) : int(r, 80, 480)
  return [a, b]
}

describe('SRS-15 AC-5 model-based: Lean theorems hold on lintDesign (B-5)', () => {
  it('TypeScale.tooClose, equal_quiet, symmetric, clear_step_quiet', () => {
    const r = rng(SEED)
    for (let i = 0; i < CASES; i += 1) {
      const [a, b] = sizeCase(r)
      const expected = tooClose(a, b)
      count('b5', expected)
      expect(closeFindings(sizesTree(a, b)).length, `${a} ${b}`).toBe(expected ? 1 : 0)
      expect(closeFindings(sizesTree(b, a)).length, `swapped ${a} ${b}`).toBe(expected ? 1 : 0)
      if (a === b || 115 * Math.min(a, b) <= 100 * Math.max(a, b)) expect(closeFindings(sizesTree(a, b))).toEqual([])
    }
    witnessed('b5')
  })
  it('TypeScale.scale_invariant', () => {
    const r = rng(SEED + 1)
    for (let i = 0; i < CASES; i += 1) {
      const [a, b] = sizeCase(r)
      const k = pick(r, [2, 3])
      count('b5-scale', tooClose(a, b))
      expect(closeFindings(sizesTree(k * a, k * b)).length > 0).toBe(tooClose(a, b))
    }
    witnessed('b5-scale')
  })
  it('FR-12.2 fix: setting the larger text to fix.value removes the finding', () => {
    const r = rng(SEED + 2)
    let fixed = 0
    for (let i = 0; i < CASES; i += 1) {
      const [a, b] = sizeCase(r)
      const tree = sizesTree(a, b)
      const f = closeFindings(tree)[0]
      if (!f) continue
      fixed += 1
      expect(f.fix.shapeId).toBe(a > b ? 'ta' : 'tb')
      expect(closeFindings(mapTree(tree, (n) => (n.id === f.fix.shapeId ? { ...n, fontSize: f.fix.value } : n)))).toEqual([])
    }
    expect(fixed).toBeGreaterThan(20)
  })
})

// ------------------------------------------------------------------ B-6, Lean Proximity
const rowTree = (n, inside, between) =>
  page([bare('S', 0, 0, 1000, 600, Array.from({ length: n }, (_, i) => card(`c${i}`, 20 + i * (120 + between), 20, { gap: inside, extra: { name: `Card ${i}` } })), { name: 'Row' })])
const proxLevel = (tree) => {
  const fs = only(lint(tree, ['B-6']), 'B-6')
  expect(fs.length).toBeLessThanOrEqual(1)
  return fs[0]?.level ?? null
}
const proxOracle = (inside, between) => (between < inside ? 'warning' : between < 2 * inside ? 'hint' : null)

describe('SRS-15 AC-5 model-based: Lean theorems hold on lintDesign (B-6)', () => {
  it('Proximity.attached, weak, not_both, clear_quiet', () => {
    const r = rng(SEED + 3)
    for (let i = 0; i < CASES; i += 1) {
      const inside = 2 * int(r, 2, 12)
      const between = 2 * int(r, 1, 30)
      const expected = proxOracle(inside, between)
      count('b6', expected !== null)
      expect(proxLevel(rowTree(int(r, 2, 4), inside, between)), `${inside} ${between}`).toBe(expected)
    }
    witnessed('b6')
  })
  it('Proximity.wider_between_monotone', () => {
    const r = rng(SEED + 4)
    for (let i = 0; i < 100; i += 1) {
      const inside = 2 * int(r, 3, 12)
      const wide = 2 * int(r, 1, inside / 2 - 1 || 1)
      if (!(wide < inside)) continue
      count('b6-mono', true)
      expect(proxLevel(rowTree(3, inside, wide))).toBe('warning')
      for (let b = 2; b <= wide; b += 2) expect(proxLevel(rowTree(3, inside, b))).toBe('warning')
    }
    expect(stats['b6-mono'].fired).toBeGreaterThan(20)
  })
  it('Proximity.scale_invariant', () => {
    const r = rng(SEED + 5)
    for (let i = 0; i < CASES; i += 1) {
      const inside = 2 * int(r, 2, 12)
      const between = 2 * int(r, 1, 30)
      const tree = rowTree(3, inside, between)
      const k = pick(r, [2, 4])
      count('b6-scale', proxOracle(inside, between) !== null)
      expect(proxLevel(scale(tree, k))).toBe(proxOracle(inside, between))
    }
    witnessed('b6-scale')
  })
})

// ------------------------------------------------------------------ B-7, Lean Balance
const W = 300
const leafCase = (r) => {
  const n = int(r, 2, 5)
  return Array.from({ length: n }, (_, i) => {
    const wi = 2 * int(r, 1, 20)
    return { id: `l${i}`, wi, cx: int(r, wi / 2, W - wi / 2), w: 5 * wi }
  })
}
const leafNode = (l) => image(l.id, l.cx - l.wi / 2, 95, l.wi, 10)
const balTree = (leaves, nest) => page([board('B', 0, 0, W, 200, nest ? nest(leaves.map(leafNode)) : leaves.map(leafNode), { name: 'Hero' })])
const moment = (ls) => ls.reduce((s, l) => s + l.w * (2 * l.cx - W), 0)
const xHint = (res) => only(res, 'B-7', (f) => f.measured.axis === 'x')
const mirrorLeaves = (ls) => ls.map((l) => ({ ...l, id: l.id + 'm', cx: W - l.cx }))
const nestRandom = (r) => {
  const go = (nodes) => {
    if (nodes.length < 3 || r() < 0.3) return nodes.length >= 2 && r() < 0.5 ? [group(`g${int(r, 0, 1e6)}`, nodes)] : nodes
    const cut = int(r, 1, nodes.length - 1)
    return [...go(nodes.slice(0, cut)), ...go(nodes.slice(cut))]
  }
  return go
}

describe('SRS-15 AC-5 model-based: Lean theorems hold on lintDesign (B-7)', () => {
  it('Balance.offBalance, flagged_sound', () => {
    const r = rng(SEED + 6)
    for (let i = 0; i < CASES; i += 1) {
      const ls = leafCase(r)
      const sumW = ls.reduce((s, l) => s + l.w, 0)
      const m = moment(ls)
      const expected = Math.abs(m) > 2 * 0.05 * W * sumW
      count('b7', expected)
      const fs = xHint(lint(balTree(ls), ['B-7']))
      expect(fs.length > 0, JSON.stringify(ls)).toBe(expected)
      if (expected) expect(fs[0].measured.side).toBe(m < 0 ? 'left' : 'right')
    }
    witnessed('b7')
  })
  it('Balance.moment_mirror, mirror_same_verdict', () => {
    const r = rng(SEED + 7)
    for (let i = 0; i < CASES; i += 1) {
      const ls = leafCase(r)
      const a = xHint(lint(balTree(ls), ['B-7']))
      const b = xHint(lint(balTree(ls.map((l) => ({ ...l, cx: W - l.cx })), null), ['B-7']))
      count('b7-mirror', a.length > 0)
      expect(b.length).toBe(a.length)
      if (a.length) expect(b[0].measured.side).toBe(a[0].measured.side === 'left' ? 'right' : 'left')
    }
    witnessed('b7-mirror')
  })
  it('Balance.symmetric_design_quiet', () => {
    const r = rng(SEED + 8)
    for (let i = 0; i < CASES; i += 1) {
      const base = leafCase(r).slice(0, 3)
      const ls = [...base, ...mirrorLeaves(base)]
      count('b7-sym', false)
      expect(xHint(lint(balTree(ls), ['B-7']))).toEqual([])
    }
  })
  it('Balance.summary_append, moment_eq_summary, whole_from_parts: random nestings give equal scores and findings', () => {
    const r = rng(SEED + 9)
    for (let i = 0; i < CASES; i += 1) {
      const ls = leafCase(r)
      const flat = lint(balTree(ls), ['B-7'])
      const nested = lint(balTree(ls, nestRandom(r)), ['B-7'])
      const sumW = ls.reduce((s, l) => s + l.w, 0)
      const s1 = flat.units.find((u) => u.role === 'screen').scores['B-7']
      const s2 = nested.units.find((u) => u.role === 'screen').scores['B-7']
      count('b7-nest', xHint(flat).length > 0)
      expect(s2.weight).toBe(sumW)
      expect(s1.weight).toBe(sumW)
      expect(s2.x).toBeCloseTo(((moment(ls) / (2 * W * sumW)) * 100), 1)
      expect(s2.x).toBeCloseTo(s1.x, 6)
      const screenHints = (res) => xHint(res).filter((f) => f.owner.name === 'Hero')
      expect(screenHints(nested).length).toBe(screenHints(flat).length)
    }
    witnessed('b7-nest')
  })
})

// ------------------------------------------------------------------ B-8, Lean Hue
const hueOracle = (hex) => {
  const [r, g, b] = [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16))
  const hi = Math.max(r, g, b)
  const span = hi - Math.min(r, g, b)
  const sector = hi === r ? ((g - b) / span + 6) % 6 : hi === g ? (b - r) / span + 2 : (r - g) / span + 4
  const raw = (60 * sector + 360) % 360
  return { hue: Math.round(raw) % 360, frac: Math.abs((raw % 1) - 0.5) }
}
const devOracle = (d) => (d <= 30 ? 0 : Math.min(d - 30, Math.abs(d - 120), Math.abs(d - 150), Math.abs(d - 180)))
const angleOracle = (a, b) => Math.min((a - b + 720) % 360, (b - a + 720) % 360)
const halves = (c1, c2) => page([bare('S', 0, 0, 800, 600, [filled('l', 0, 0, 400, 600, c1), filled('r', 400, 0, 400, 600, c2)], { name: 'Home' })])
const harmonyHints = (tree) => only(lint(tree, ['B-8']), 'B-8').length
function hueCase(r, force) {
  for (;;) {
    const h1 = int(r, 0, 359)
    const h2 = force === 'near' ? (h1 + int(r, -28, 28) + 360) % 360 : int(r, 0, 359)
    const [c1, c2] = [hsvHex(h1, 0.8, 0.8), hsvHex(h2, 0.8, 0.8)]
    const [o1, o2] = [hueOracle(c1), hueOracle(c2)]
    const dev = devOracle(angleOracle(o1.hue, o2.hue))
    if (o1.frac < 0.02 || o2.frac < 0.02 || Math.abs(dev - 10) < 2) continue
    return { h1, h2, c1, c2, dev }
  }
}

describe('SRS-15 AC-5 model-based: Lean theorems hold on lintDesign (B-8)', () => {
  it('Hue.angle_symmetric, angle_le_180, clash_symmetric, analogous_quiet: exhaustive on 360 x 360', () => {
    for (let a = 0; a < 360; a += 1) {
      for (let b = 0; b < 360; b += 1) {
        const d = angle(a, b)
        if (d !== angle(b, a) || d > 180 || d !== angleOracle(a, b)) expect.fail(`angle ${a} ${b}`)
        if (clash(10, a, b) !== clash(10, b, a)) expect.fail(`clash ${a} ${b}`)
        if (d <= 30 && (clash(0, a, b) || clash(10, a, b))) expect.fail(`analogous ${a} ${b}`)
      }
    }
  })
  it('Hue.rotate_invariant on hue.js', () => {
    const r = rng(SEED + 10)
    for (let i = 0; i < CASES; i += 1) {
      const [a, b, k] = [int(r, 0, 359), int(r, 0, 359), int(r, 0, 359)]
      expect(angle((a + k) % 360, (b + k) % 360)).toBe(angle(a, b))
      expect(clash(10, (a + k) % 360, (b + k) % 360)).toBe(clash(10, a, b))
    }
  })
  it('Hue.clash on trees: the verdict, the rotation, the swap', () => {
    const r = rng(SEED + 11)
    for (let i = 0; i < CASES; i += 1) {
      const c = hueCase(r)
      const expected = c.dev > 10
      count('b8', expected)
      expect(harmonyHints(halves(c.c1, c.c2)) > 0, `${c.h1} ${c.h2}`).toBe(expected)
      expect(harmonyHints(halves(c.c2, c.c1)) > 0).toBe(expected)
      const k = int(r, 1, 359)
      const [d1, d2] = [hsvHex((c.h1 + k) % 360, 0.8, 0.8), hsvHex((c.h2 + k) % 360, 0.8, 0.8)]
      const [o1, o2] = [hueOracle(d1), hueOracle(d2)]
      const dev = devOracle(angleOracle(o1.hue, o2.hue))
      if (o1.frac >= 0.02 && o2.frac >= 0.02 && Math.abs(dev - 10) >= 2) expect(harmonyHints(halves(d1, d2)) > 0).toBe(expected)
    }
    witnessed('b8')
  })
  it('Hue.analogous_quiet on trees', () => {
    const r = rng(SEED + 12)
    for (let i = 0; i < CASES; i += 1) {
      const c = hueCase(r, 'near')
      count('b8-near', false)
      expect(harmonyHints(halves(c.c1, c.c2))).toBe(0)
    }
  })
})

// ------------------------------------------------------------------ B-9, Lean Consistency and Align
const radiusTree = (a, b) => page([bare('S', 0, 0, 600, 300, [rect('a', 10, 10, 100, 60, { borderRadius: a }), rect('b', 130, 10, 100, 60, { borderRadius: b })], { name: 'Home' })])
const radiusFindings = (tree, opts) => only(lint(tree, ['B-9'], opts), 'B-9', (f) => f.measured.values)
const colourFindings = (a, b, opts) => only(lint(page([bare('S', 0, 0, 600, 300, [filled('a', 0, 0, 100, 100, a), filled('b', 130, 0, 100, 100, b)], { name: 'Home' })]), ['B-9'], opts), 'B-9', (f) => f.variant === undefined && f.measured.maxChannelDiff !== undefined)
const hex2 = (c) => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('')
const flexPad = (id, x, p) => bare(id, x, 0, 200, 100, [], { layout: 'flex', dir: 'row', paddingTop: p, paddingRight: p, paddingBottom: p, paddingLeft: p })
const gridFindings = (v, opts) => only(lint(page([bare('S', 0, 0, 1000, 300, [flexPad('a', 0, 8), flexPad('b', 220, 16), flexPad('c', 440, 24), flexPad('d', 660, v)], { name: 'Home' })]), ['B-9'], opts), 'B-9', (f) => f.message.includes('grid'))

describe('SRS-15 AC-5 model-based: Lean theorems hold on lintDesign (B-9)', () => {
  it('Align.exact_quiet, below_eps_quiet, far_quiet, symmetric through Consistency.nearValue (radii)', () => {
    const r = rng(SEED + 13)
    const noise = () => pick(r, [0, 0, 0, 0.04, 0.06, -0.04, 0.1])
    for (let i = 0; i < CASES; i += 1) {
      const a = 2 + 0.25 * int(r, 0, 40) + noise()
      const b = r() < 0.3 ? a + noise() : 2 + 0.25 * int(r, 0, 40) + noise()
      const diff = Math.abs(a - b)
      if (Math.abs(diff - 0.05) < 1e-6 || Math.abs(diff - 1) < 1e-6) continue
      const expected = diff > 0.05 && diff <= 1
      count('b9-radii', expected)
      expect(radiusFindings(radiusTree(a, b)).length, `${a} ${b}`).toBe(expected ? 1 : 0)
      expect(radiusFindings(radiusTree(b, a)).length).toBe(expected ? 1 : 0)
    }
    witnessed('b9-radii')
  })
  it('Consistency.nearColour, colour_exact_quiet, colour_symmetric', () => {
    const r = rng(SEED + 14)
    for (let i = 0; i < CASES; i += 1) {
      const c = [int(r, 20, 230), int(r, 20, 230), int(r, 20, 230)]
      const d = c.map((v) => (r() < 0.15 ? v : v + int(r, -12, 12)))
      const expected = hex2(c) !== hex2(d) && c.every((v, k) => Math.abs(v - d[k]) <= 6)
      count('b9-colour', expected)
      expect(colourFindings(hex2(c), hex2(d)).length, `${hex2(c)} ${hex2(d)}`).toBe(expected ? 1 : 0)
      expect(colourFindings(hex2(d), hex2(c)).length).toBe(expected ? 1 : 0)
    }
    witnessed('b9-colour')
  })
  it('Consistency.offGrid, grid8_on_grid4', () => {
    const r = rng(SEED + 15)
    for (let i = 0; i < CASES; i += 1) {
      const v = int(r, 1, 40)
      const expected = v % 4 !== 0
      count('b9-grid', expected)
      expect(gridFindings(v).length, `${v}`).toBe(expected ? 1 : 0)
      if (gridFindings(v, { tolerances: { b9: { grid: 8 } } }).length === 0) expect(gridFindings(v)).toEqual([])
    }
    witnessed('b9-grid')
  })
})

// ------------------------------------------------------------------ FR-19.4, Lean Units.owner_*
function randomTree(r) {
  let n = 0
  const make = (depth) => {
    const id = `u${n++}`
    const kids = depth >= 3 || r() < 0.25 ? [] : Array.from({ length: int(r, 2, 3) }, () => make(depth + 1))
    return { id, kids }
  }
  return make(0)
}
const leavesOf = (t) => (t.kids.length ? t.kids.flatMap(leavesOf) : [t])
const pathTo = (t, id, acc = []) => {
  const here = [...acc, t.id]
  if (t.id === id) return here
  for (const k of t.kids) {
    const p = pathTo(k, id, here)
    if (p) return p
  }
  return null
}
const toNode = (t, hosts, shuffle) => {
  const own = hosts[t.id] ? [filled(`rect-${t.id}`, 0, 0, 20, 20, hosts[t.id])] : []
  const kids = t.kids.map((k) => toNode(k, hosts, shuffle))
  return bare(t.id, 0, 0, 400, 400, [...own, ...(shuffle ? [...kids].reverse() : kids)], { name: t.id })
}

describe('SRS-15 AC-5 model-based: Lean theorems hold on lintDesign (FR-19.4)', () => {
  it('Units.owner_contains, owner_deepest, owner_unique: a colour pair across two hosts is owned by their lcp, for every child order', () => {
    const r = rng(SEED + 16)
    for (let i = 0; i < CASES; i += 1) {
      let t = randomTree(r)
      while (leavesOf(t).length < 2) t = randomTree(r)
      const ls = leavesOf(t)
      const a = int(r, 0, ls.length - 1)
      let b = int(r, 0, ls.length - 1)
      if (b === a) b = (a + 1) % ls.length
      const hosts = { [ls[a].id]: '#0b4f8a', [ls[b].id]: '#0d518c' }
      const pa = pathTo(t, ls[a].id)
      const pb = pathTo(t, ls[b].id)
      let k = 0
      while (k < pa.length && k < pb.length && pa[k] === pb[k]) k += 1
      const expected = pa[k - 1]
      for (const shuffle of [false, true]) {
        const res = lint(page([toNode(t, hosts, shuffle)]), ['B-9'])
        const fs = only(res, 'B-9', (f) => f.measured.maxChannelDiff !== undefined)
        count('owner', true)
        expect(fs).toHaveLength(1)
        expect(fs[0].owner.id, `${pa} ${pb}`).toBe(expected)
      }
    }
  })
})

// ------------------------------------------------------------------ B-11, Lean Units.repeated_part_move_unit with Align.nearMiss
const repeatTree = (d, spots) => {
  const mk = (n, ty) => bare(`c${n}`, spots[n].x, spots[n].y, 200, 100, [text(`ti${n}`, spots[n].x + 16, spots[n].y + ty, 80, 20, { characters: 'Title', growType: 'fixed' }), text(`bo${n}`, spots[n].x + 16, spots[n].y + 56, 120, 20, { characters: 'Body', growType: 'fixed' })], { name: `Card ${n}` })
  return page([bare('S', 0, 0, 2000, 2000, [mk(0, 16), mk(1, 16), mk(2, 16 + d)], { name: 'Pricing' })])
}
const spotsOf = (r) => [0, 1, 2].map((i) => ({ x: i * 600 + 0.25 * int(r, 0, 400), y: 0.25 * int(r, 0, 4000) }))

describe('SRS-15 AC-5 model-based: Lean theorems hold on lintDesign (B-11)', () => {
  it('Units.repeated_part_move_unit with Align.nearMiss: the same keys wherever the cards sit, a warning exactly when the oracle says so, the fix removes it', () => {
    const r = rng(SEED + 17)
    for (let i = 0; i < CASES; i += 1) {
      const d = pick(r, [0, 0, 0.04, 0.06, -0.06]) + 0.25 * int(r, -12, 12) * (r() < 0.7 ? 1 : 0)
      const diff = Math.abs(d)
      if (Math.abs(diff - 0.05) < 1e-6 || Math.abs(diff - 2) < 1e-6) continue
      const expected = diff > 0.05 && diff <= 2
      const a = lint(repeatTree(d, spotsOf(r)), ['B-11'])
      const b = lint(repeatTree(d, spotsOf(r)), ['B-11'])
      count('b11', expected)
      expect(a.findings.length, `${d}`).toBe(expected ? 1 : 0)
      expect(a.findings.map((f) => f.key)).toEqual(b.findings.map((f) => f.key))
      if (expected) {
        const tree = repeatTree(d, spotsOf(r))
        expect(lint(applyFix(tree, lint(tree, ['B-11']).findings[0].fix), ['B-11']).findings).toEqual([])
      }
    }
    witnessed('b11')
  })
})

// ------------------------------------------------------------------ NFR-4, NFR-5
const P4 = ['B-5', 'B-6', 'B-7', 'B-8', 'B-9', 'B-10', 'B-11']
const cleanDesign = (r) => {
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

describe('SRS-15 AC-5 model-based: determinism and clean designs (NFR-4, NFR-5)', () => {
  it('the same tree twice gives equal results; clean designs give no P4 finding', () => {
    const r = rng(SEED + 18)
    for (let i = 0; i < CASES; i += 1) {
      const tree = cleanDesign(r)
      const a = lint(tree, P4)
      const b = lint(JSON.parse(JSON.stringify(tree)), P4)
      const strip = ({ ms, ...rest }) => rest
      expect(strip(b)).toEqual(strip(a))
      count('clean', a.findings.length > 0)
      expect(a.findings.map((f) => f.message)).toEqual([])
    }
  })
})
