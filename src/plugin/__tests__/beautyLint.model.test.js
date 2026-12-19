// SRS-15 AC-5, model-based test for B-1 to B-4 and FR-19.4.
// Random cases (seeded, reproducible) run on the REAL lintDesign, and the theorems of
// specs/lean/srs15 (Centre, Align, Spacing, Contrast, Units) are checked on the results.
// The oracles below are written from the Lean definitions, not imported from the rules.
// Bounds: SEED 0x5E15, CASES = 300 per property (600 for threshold_monotone / darker_text_still_passes); coordinates are multiples of 0.25 px in 0..2000
// (exact in floats); cases closer than 1e-6 to a threshold are drawn again. Evidence, not proof.
// Not checked here: rotation of hues, scaling (rules of P4), and B-1's 1.5 band beyond the oracle's
// `band` parameter (the unit tests of beautyB1 cover it).
import { describe, it, expect } from 'vitest'
import { lintDesign } from '../beautyLint'
import { buildIndex, lcp, ownerOf } from '../designUnits'
import { applyFix, board, mapTree, page, rect, rng, solid, text } from './beautyFixtures'

const SEED = 0x5e15
const CASES = 300
const q = (v) => Math.round(v * 4) / 4
const stats = {}
const count = (name, fired) => {
  stats[name] ??= { fired: 0, quiet: 0 }
  stats[name][fired ? 'fired' : 'quiet'] += 1
}
const witnessed = (name) => {
  expect(stats[name].fired, `${name} fired`).toBeGreaterThan(20)
  expect(stats[name].quiet, `${name} quiet`).toBeGreaterThan(20)
}

const mirror = (tree) => mapTree(tree, (n) => ({ ...n, x: -(n.x + n.width) }))
const shift = (tree, dx, dy) => mapTree(tree, (n) => ({ ...n, x: n.x + dx, y: n.y + dy }))
const lint = (tree, rules, opts = {}) => lintDesign(tree, { rules, ...opts })
const keys = (r) => r.findings.map((f) => f.key).sort()

// ------------------------------------------------------------------ B-1
const offCentre = (tol, l, rr, band) => l >= 0 && rr >= 0 && Math.abs(l - rr) > tol && l <= band * rr && rr <= band * l

function b1Case(r) {
  for (;;) {
    const W = q(40 + r() * 440)
    const H = 2 * (10 + Math.floor(r() * 31))
    const th = 2 * (2 + Math.floor(r() * (H / 2 - 2)))
    const tol = Math.max(1, 0.02 * W)
    const mode = Math.floor(r() * 5)
    let l
    let tw = q(8 + r() * (W * 0.6))
    if (mode === 0) l = q(-10 + r() * (W - tw + 20))
    else if (mode === 1) l = q((W - tw) / 2 + (r() * 2 - 1) * tol * 0.9)
    else if (mode === 2) {
      l = q(2 + r() * 10)
      tw = q(W - l - (3 * l + 1 + r() * 10))
    } else if (mode === 3) l = -q(1 + r() * 20)
    else l = q((W - tw) / 2 + (r() < 0.5 ? -1 : 1) * tol * (1.1 + r() * 2))
    const rr = W - tw - l
    if (tw < 4 || Math.abs(Math.abs(l - rr) - tol) < 1e-6 || Math.abs(l - 3 * rr) < 1e-6 || Math.abs(rr - 3 * l) < 1e-6) continue
    const x0 = q(r() * 1000)
    const y0 = q(r() * 1000)
    const t = text('t', x0 + l, y0 + (H - th) / 2, tw, th, { align: 'center' })
    return { W, H, tol, l, rr, mode, tree: page([board('Button', x0, y0, W, H, [t])]) }
  }
}
const xFindings = (res) => res.findings.filter((f) => f.rule === 'B-1' && f.measured.axis === 'x')

describe('SRS-15 AC-5 model-based: Lean theorems hold on lintDesign (B-1..B-4)', () => {
  it('Centre.offCentre, flagged_sound, centred_quiet, edge_aligned_quiet, outside_quiet', () => {
    const r = rng(SEED)
    for (let i = 0; i < CASES; i += 1) {
      const c = b1Case(r)
      const fs = xFindings(lint(c.tree, ['B-1']))
      const expected = offCentre(c.tol, c.l, c.rr, 3)
      count('b1', expected)
      expect(fs.length > 0, JSON.stringify({ W: c.W, l: c.l, r: c.rr })).toBe(expected)
      if (expected) {
        expect(fs[0].excess).toBeGreaterThan(0)
        expect(Math.abs(fs[0].measured.offset - Math.abs(c.l - c.rr) / 2)).toBeLessThanOrEqual(0.06)
      }
      if (Math.abs(c.l - c.rr) <= c.tol || c.l < 0 || c.rr < 0 || c.rr > 3 * c.l || c.l > 3 * c.rr) expect(fs).toEqual([])
    }
    witnessed('b1')
  })

  it('Centre.side_symmetric, gaps_mirror, mirror_same_verdict, gaps_translate', () => {
    const r = rng(SEED + 1)
    let flagged = 0
    for (let i = 0; i < CASES; i += 1) {
      const c = b1Case(r)
      const a = xFindings(lint(c.tree, ['B-1']))
      const m = xFindings(lint(mirror(c.tree), ['B-1']))
      expect(m.length).toBe(a.length)
      if (a.length) {
        flagged += 1
        expect(m[0].measured.gaps).toEqual([...a[0].measured.gaps].reverse())
        expect(m[0].message.replace('left of', 'X').replace('right of', 'left of').replace('X', 'right of')).toBe(a[0].message)
        const dx = q(r() * 300)
        const dy = q(r() * 300)
        const t = lint(shift(c.tree, dx, dy), ['B-1'])
        expect(keys(t)).toEqual(keys(lint(c.tree, ['B-1'])))
        expect(xFindings(t)[0].message).toBe(a[0].message)
      }
    }
    expect(flagged).toBeGreaterThan(20)
  })

  it('Centre.fix_centres, fix_quiet', () => {
    const r = rng(SEED + 2)
    let applied = 0
    for (let i = 0; i < CASES; i += 1) {
      const c = b1Case(r)
      const res = lint(c.tree, ['B-1'])
      const f = xFindings(res)[0]
      if (!f) continue
      applied += 1
      expect(lint(applyFix(c.tree, f.fix), ['B-1']).findings).toEqual([])
    }
    expect(applied).toBeGreaterThan(20)
  })

  it('Centre.tol_monotone', () => {
    const r = rng(SEED + 3)
    for (let i = 0; i < CASES; i += 1) {
      const c = b1Case(r)
      const small = new Set(keys(lint(c.tree, ['B-1'])))
      const large = keys(lint(c.tree, ['B-1'], { tolerances: { b1: { hFrac: 0.04 } } }))
      for (const k of large) expect(small.has(k)).toBe(true)
    }
  })

  // ---------------------------------------------------------------- B-2
  const LEFTS = [24, 24.0004, 24.03, 24.25, 25, 26, 26.5, 40]
  const WIDTHS = [50, 71.5, 93, 120.25, 140]
  const nearMiss = (a, b) => Math.abs(a - b) > 0.05 && Math.abs(a - b) <= 2 + 1e-9
  const sameEdge = (a, b) => Math.abs(a - b) <= 0.05 + 1e-9
  const colTree = (items) => page([board('S', 0, 0, 1000, 1000, items.map((it, i) => rect(it.id, it.x, 20 + i * 40, it.w, 20)))])
  function b2Case(r, n = 2 + Math.floor(r() * 4)) {
    const items = Array.from({ length: n }, (_, i) => ({ id: `r${i}`, x: LEFTS[Math.floor(r() * LEFTS.length)], w: WIDTHS[Math.floor(r() * WIDTHS.length)] }))
    return items
  }
  const edges = (it) => [it.x, it.x + it.w / 2, it.x + it.w]
  const pairKept = (a, b) => {
    const ea = edges(a)
    const eb = edges(b)
    if (ea.some((v, k) => sameEdge(v, eb[k]))) return false
    return ea.some((v, k) => nearMiss(v, eb[k]))
  }
  const covered = (res, a, b) => res.findings.some((f) => f.rule === 'B-2' && f.shapes.some((s) => s.id === a) && f.shapes.some((s) => s.id === b))

  it('Align.nearMiss, exact_quiet, below_eps_quiet, far_quiet, symmetric, translate, mirror', () => {
    const r = rng(SEED + 4)
    for (let i = 0; i < CASES; i += 1) {
      const items = b2Case(r)
      const res = lint(colTree(items), ['B-2'])
      for (let k = 0; k + 1 < items.length; k += 1) {
        const expected = pairKept(items[k], items[k + 1])
        count('b2', expected)
        const both = covered(res, items[k].id, items[k + 1].id)
        // a chain of near-misses is split so that a group spans at most 2 px: a pair may then be
        // covered only by neighbours, but a covered pair is always a near-miss (soundness)
        if (items.length === 2) expect(both, JSON.stringify(items)).toBe(expected)
        else {
          if (both) expect(expected, JSON.stringify(items)).toBe(true)
          if (expected) expect(res.findings.some((f) => f.shapes.some((x) => x.id === items[k].id || x.id === items[k + 1].id))).toBe(true)
        }
      }
      for (const f of res.findings) expect(f.measured.max).toBeLessThanOrEqual(2)
      // symmetric: the children in the other order
      const reversed = page([board('S', 0, 0, 1000, 1000, [...colTree(items).children[0].children].reverse())])
      const sets = (x) => x.findings.map((f) => f.shapes.map((s) => s.id).sort().join(',')).sort()
      if (items.length === 2) expect(sets(lint(reversed, ['B-2']))).toEqual(sets(res))
      // translate: the same keys
      expect(keys(lint(shift(colTree(items), 120.25, 33.5), ['B-2']))).toEqual(keys(res))
      // mirror: the same pairs are covered
      const mir = lint(mirror(colTree(items)), ['B-2'])
      if (items.length === 2) expect(covered(mir, items[0].id, items[1].id)).toBe(covered(res, items[0].id, items[1].id))
    }
    witnessed('b2')
  })

  it('FR-3.4: applying the fix of a pair leaves no finding', () => {
    const r = rng(SEED + 5)
    let applied = 0
    for (let i = 0; i < CASES; i += 1) {
      const items = b2Case(r, 2)
      const tree = colTree(items)
      const f = lint(tree, ['B-2']).findings[0]
      if (!f) continue
      applied += 1
      expect(lint(applyFix(tree, f.fix), ['B-2']).findings).toEqual([])
    }
    expect(applied).toBeGreaterThan(20)
  })

  // ---------------------------------------------------------------- B-3
  const GAPS = [8, 16, 16.03, 16.25, 17, 19, 20, 24, 48]
  const INT_GAPS = [8, 16, 17, 19, 20, 24, 48]
  const uneven = (eps, tol, gaps) => {
    const hi = Math.max(...gaps)
    const lo = Math.min(...gaps)
    return hi - lo > eps && hi - lo <= tol
  }
  function rowTree(gaps, widths, y = 50) {
    const out = []
    let x = 20
    out.push(rect('c0', x, y, widths[0], 40))
    x += widths[0]
    gaps.forEach((g, i) => {
      x += g
      out.push(rect(`c${i + 1}`, x, y, widths[i + 1], 40))
      x += widths[i + 1]
    })
    return page([board('S', 0, 0, 2000, 400, out)])
  }
  function b3Case(r, set = GAPS) {
    for (;;) {
      const n = 2 + Math.floor(r() * 5) // 3 to 6 boxes
      const gaps = Array.from({ length: n - 1 }, () => set[Math.floor(r() * set.length)])
      const widths = Array.from({ length: n }, () => 30 + Math.floor(r() * 7) * 10)
      const tol = Math.max(4, 0.25 * Math.min(...gaps))
      const spread = Math.max(...gaps) - Math.min(...gaps)
      if (Math.abs(spread - tol) < 1e-6 || Math.abs(spread - 0.05) < 1e-6) continue
      return { gaps, widths, tol, tree: rowTree(gaps, widths) }
    }
  }

  it('Spacing.uneven, flagged_sound, equal_quiet, below_eps_quiet, grouped_quiet, reverse_same, gaps_translate', () => {
    const r = rng(SEED + 6)
    for (let i = 0; i < CASES; i += 1) {
      const c = b3Case(r)
      const res = lint(c.tree, ['B-3'])
      const expected = c.gaps.length >= 2 && uneven(0.05, c.tol, c.gaps)
      count('b3', expected)
      expect(res.findings.length > 0, JSON.stringify(c.gaps)).toBe(expected)
      if (expected) {
        expect(res.findings[0].measured.gaps.length).toBe(c.gaps.length)
        const mir = lint(mirror(c.tree), ['B-3'])
        expect(mir.findings).toHaveLength(1)
        // gaps are rounded to 0.1 px, so a .25 px value may round either way
        const rev = [...res.findings[0].measured.gaps].reverse()
        mir.findings[0].measured.gaps.forEach((g, k) => expect(Math.abs(g - rev[k])).toBeLessThanOrEqual(0.11))
        expect(keys(lint(shift(c.tree, 100.25, 7.75), ['B-3']))).toEqual(keys(res))
      } else {
        expect(lint(mirror(c.tree), ['B-3']).findings).toEqual([])
      }
    }
    witnessed('b3')
  })

  it('FR-4.3: applying the fix moves leaves the row quiet', () => {
    const r = rng(SEED + 7)
    let applied = 0
    for (let i = 0; i < CASES; i += 1) {
      const c = b3Case(r, INT_GAPS)
      const f = lint(c.tree, ['B-3']).findings[0]
      if (!f) continue
      applied += 1
      expect(lint(applyFix(c.tree, f.fix), ['B-3']).findings).toEqual([])
    }
    expect(applied).toBeGreaterThan(20)
  })

  // ---------------------------------------------------------------- B-4
  const lin = (c) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }
  const lum = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2])
  const ratio = (a, b) => { const x = lum(a); const y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
  const hex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')
  const threshold = (size, weight) => (size >= 24 || (weight >= 700 && size >= 18.66) ? 3 : 4.5)
  const colour = (r) => [0, 0, 0].map(() => Math.floor(r() * 256))
  const textOn = (fg, bg, size = 16, weight = 400) =>
    page([board('S', 0, 0, 300, 100, [text('t', 20, 20, 100, 20, { fills: [solid(hex(fg))], fontSize: size, fontWeight: weight })], { fills: [solid(hex(bg))] })])
  function b4Case(r) {
    for (;;) {
      const fg = colour(r)
      const bg = colour(r)
      if (r() < 0.3) { for (let k = 0; k < 3; k += 1) fg[k] = Math.max(0, Math.min(255, bg[k] + Math.floor(r() * 90) - 45)) }
      const size = [12, 16, 18.66, 24, 32][Math.floor(r() * 5)]
      const weight = r() < 0.5 ? 400 : 700
      const t = threshold(size, weight)
      if (Math.abs(ratio(fg, bg) - t) < 1e-6) continue
      return { fg, bg, size, weight, t }
    }
  }

  it('Contrast.passes, symmetric, same_colour_fails, fix', () => {
    const r = rng(SEED + 8)
    for (let i = 0; i < CASES; i += 1) {
      const c = b4Case(r)
      const res = lint(textOn(c.fg, c.bg, c.size, c.weight), ['B-4'])
      const expected = ratio(c.fg, c.bg) < c.t
      count('b4', expected)
      expect(res.findings.length > 0, JSON.stringify(c)).toBe(expected)
      expect(lint(textOn(c.bg, c.fg, c.size, c.weight), ['B-4']).findings.length > 0).toBe(expected)
      expect(lint(textOn(c.bg, c.bg, c.size, c.weight), ['B-4']).findings).toHaveLength(1)
      if (expected) expect(lint(textOn(hexToRgb(res.findings[0].fix.value), c.bg, c.size, c.weight), ['B-4']).findings).toEqual([])
    }
    witnessed('b4')
  })

  it('Contrast.threshold_monotone, larger_not_stricter, darker_text_still_passes', () => {
    const r = rng(SEED + 9)
    let darker = 0
    for (let i = 0; i < 2 * CASES; i += 1) {
      const c = b4Case(r)
      const small = lint(textOn(c.fg, c.bg, 16, 400), ['B-4']).findings.length
      const large = lint(textOn(c.fg, c.bg, 24, 400), ['B-4']).findings.length
      expect(large).toBeLessThanOrEqual(small)
      if (lum(c.fg) < lum(c.bg) && ratio(c.fg, c.bg) >= c.t) {
        darker += 1
        const dark = c.fg.map((v) => v * 0.5)
        expect(lint(textOn(dark, c.bg, c.size, c.weight), ['B-4']).findings).toEqual([])
      }
    }
    expect(darker).toBeGreaterThan(20)
  })

  // ---------------------------------------------------------------- units
  it('Units.lcp_comm, lcp_prefix_left/right, lcp_greatest', () => {
    const r = rng(SEED + 10)
    const path = () => Array.from({ length: Math.floor(r() * 6) }, () => Math.floor(r() * 3))
    const isPrefix = (p, a) => p.length <= a.length && p.every((v, k) => v === a[k])
    for (let i = 0; i < CASES; i += 1) {
      const a = path()
      const b = path()
      const p = lcp(a, b)
      expect(p).toEqual(lcp(b, a))
      expect(isPrefix(p, a) && isPrefix(p, b)).toBe(true)
      const c = path()
      if (isPrefix(c, a) && isPrefix(c, b)) expect(isPrefix(c, p)).toBe(true)
    }
  })

  it('Units.owner_contains, owner_deepest, owner_unique, and NFR-4 determinism', () => {
    const r = rng(SEED + 11)
    let multi = 0
    for (let i = 0; i < CASES; i += 1) {
      let n = 0
      const leaves = []
      const make = (depth) => {
        const kids = []
        const count = 1 + Math.floor(r() * 3)
        for (let k = 0; k < count; k += 1) {
          if (depth < 4 && r() < 0.5) kids.push(make(depth + 1))
          else { const id = `l${n++}`; leaves.push(id); kids.push(rect(id, 5 * n, 5 * n, 10, 10)) }
        }
        return board(`b${n++}`, 0, 0, 3000, 3000, kids)
      }
      const tree = page([make(0)])
      const idx = buildIndex(tree)
      const ids = Array.from({ length: Math.min(leaves.length, 2 + Math.floor(r() * 3)) }, () => leaves[Math.floor(r() * leaves.length)])
      const owner = ownerOf(idx, ids)
      const paths = ids.map((id) => idx.byId.get(id).unit.pathIds)
      for (const p of paths) expect(p.slice(0, owner.pathIds.length)).toEqual(owner.pathIds)
      for (const u of idx.units.filter((x) => x.parent === owner)) expect(paths.every((p) => p.includes(u.id))).toBe(false)
      const shuffled = [...ids].sort(() => r() - 0.5)
      expect(ownerOf(idx, shuffled).id).toBe(owner.id)
      if (new Set(ids).size > 1) multi += 1
      expect(lint(tree, undefined)).toEqual(lint(tree, undefined))
    }
    expect(multi).toBeGreaterThan(20)
  })

  it('reports its bounds', () => {
    // eslint-disable-next-line no-console
    console.log(`SRS-15 model test: seed 0x5E15, ${CASES} cases per property, witnesses ${JSON.stringify(stats)}`)
    expect(Object.keys(stats).sort()).toEqual(['b1', 'b2', 'b3', 'b4'])
  })
})

function hexToRgb(h) {
  return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
}
