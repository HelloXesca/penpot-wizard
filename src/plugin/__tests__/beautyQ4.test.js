import { describe, it, expect } from 'vitest'
import { lintDesign } from '../beautyLint'
import { offGrid } from '../beautyRules/b9Consistency'
import { rhythmTargets, tooMany } from '../beautyRules/q4Rhythm'
import { board, page, path, rect, solid, text } from './beautyFixtures'
import { bare } from './beautyP4Fixtures'
import { applyQFix, shiftTree } from './srs17Fixtures'

const q4 = (tree) => lintDesign(tree, { rules: ['Q-4'] })
const scr = (children, extra) => page([board('S', 0, 0, 400, 800, children, { name: 'Home', ...extra })])
const R = (id, x, y, w = 100, h = 40) => rect(id, x, y, w, h)
// rects p0..pn 100 wide, h high, the first at y0, each next one `gap` below the previous
function col(gaps, x = 16, y0 = 20, h = 40, prefix = '') {
  let y = y0
  const out = [R(`${prefix}p0`, x, y, 100, h)]
  gaps.forEach((g, i) => {
    y += h + g
    out.push(R(`${prefix}p${i + 1}`, x, y, 100, h))
  })
  return out
}
const cardT = (gaps, extra) => scr([board('K', 40, 40, 300, 500, col(gaps, 56, 56), { name: 'Card', fills: [solid('#f2f2f2')], ...extra })])
const dys = (f) => f.fix.moves.map((m) => [m.shapeId, m.dy])

describe('SRS-17 FR-5.2 numbers of the Lean model', () => {
  it('SRS-17 FR-5.2 tooMany follows the Lean witnesses', () => {
    expect(tooMany(1, 4, [4, 12, 16, 20, 27, 42])).toBe(true)
    expect(tooMany(1, 4, [8, 16, 16, 24])).toBe(false)
    expect(tooMany(1, 5, [4, 12, 16, 20, 27, 42])).toBe(true)
    expect(tooMany(1, 5, [8, 16, 24, 32, 40])).toBe(false)
    expect(tooMany(1, 1, [16, 16, 16])).toBe(false)
    expect(offGrid(4, 27, 0.05)).toBe(true)
    for (let k = 1; k <= 5; k += 1) expect(offGrid(4, 8 * k, 0.05)).toBe(false)
  })
  it('SRS-17 FR-5.4 rhythmTargets: scale values, at least 8, at most the limit of different values', () => {
    expect(rhythmTargets([20, 12, 4, 16, 42], 4, 8)).toEqual([24, 16, 8, 16, 40])
    expect(new Set(rhythmTargets([8, 16, 24, 32, 40], 4, 8)).size).toBeLessThanOrEqual(4)
  })
})

describe('SRS-17 AC-3 Q-4 spacing rhythm', () => {
  it('SRS-17 AC-3 SRS-17 FR-5.2: five gaps on a screen are a hint, with the message and the fix', () => {
    const r = q4(scr(col([8, 16, 24, 32, 40])))
    expect(r.findings).toHaveLength(1)
    const f = r.findings[0]
    expect(f.level).toBe('hint')
    expect(f.owner.id).toBe('S')
    expect(f.shapes.map((s) => s.id)).toEqual(['p0', 'p1', 'p2', 'p3', 'p4', 'p5'])
    expect(f.message).toBe('"Home" uses 5 vertical gaps: 8, 16, 24, 32 and 40 px')
    expect(f.measured).toMatchObject({ kind: 'rhythm', k: 5, gaps: [8, 16, 24, 32, 40], targets: [16, 16, 24, 32, 40] })
    expect(f.limit).toBe(4)
    expect(f.fix.text).toBe('Use a spacing scale such as 8, 16, 24 and 32 px')
    expect(f.fix.moves).toEqual(['p1', 'p2', 'p3', 'p4', 'p5'].map((shapeId) => ({ shapeId, dx: 0, dy: 8 })))
  })

  it('SRS-17 AC-3 SRS-17 FR-5.2: near cases on each side of each limit', () => {
    expect(q4(scr(col([8, 16, 24, 32]))).findings).toEqual([])
    expect(q4(scr(col([8, 9, 16, 24, 32]))).findings.filter((f) => f.measured.kind === 'rhythm')).toEqual([])
    const five = q4(scr(col([8, 9.25, 16, 24, 32]))).findings
    expect(five).toHaveLength(1)
    expect(five[0].measured).toMatchObject({ kind: 'rhythm', k: 5 })
    expect(q4(cardT([8, 16, 24])).findings).toEqual([])
    const c = q4(cardT([8, 16, 24, 32])).findings
    expect(c).toHaveLength(1)
    expect(c[0].message).toBe('"Card" uses 4 vertical gaps: 8, 16, 24 and 32 px')
    expect(c[0].owner.id).toBe('K')
    const sec = (gaps) => page([board('S', 0, 0, 800, 800, [bare('sec', 20, 20, 700, 700, col(gaps, 40, 40), { name: 'Section' })], { name: 'Home' })])
    expect(q4(sec([8, 16, 24, 32])).findings).toEqual([])
    expect(q4(sec([8, 16, 24, 32, 40])).findings).toHaveLength(1)
  })

  it('SRS-17 AC-3 SRS-17 FR-5.4: the targets are on the 8 px scale, at least 8 px, in the order of the column', () => {
    const f = q4(scr(col([20, 12, 4, 16, 42]))).findings[0]
    expect(f.message).toBe('"Home" uses 5 vertical gaps: 4, 12, 16, 20 and 42 px')
    expect(f.measured.column).toEqual([20, 12, 4, 16, 42])
    expect(f.measured.targets).toEqual([24, 16, 8, 16, 40])
    expect(dys(f)).toEqual([['p1', 4], ['p2', 8], ['p3', 12], ['p4', 12], ['p5', 10]])
  })

  it('SRS-17 AC-3 SRS-17 FR-5.4: applying the fix leaves no Q-4 finding', () => {
    const trees = [scr(col([8, 16, 24, 32, 40])), scr(col([20, 12, 4, 16, 42])), cardT([8, 16, 24, 32]), cardT([8, 16, 24, 32, 12])]
    for (const tree of trees) {
      const f = q4(tree).findings[0]
      expect(f).toBeTruthy()
      expect(q4(applyQFix(tree, f.fix)).findings).toEqual([])
    }
    const c4 = q4(cardT([8, 16, 24, 32])).findings[0]
    expect(c4.fix.height).toBe(508)
    expect(c4.fix.values).toEqual([16, 24, 32])
    expect(q4(cardT([8, 16, 24, 32, 12])).findings[0].fix.height).toBe(512)
  })

  it('SRS-17 AC-3 SRS-17 FR-5.3: a gap off the 4 px grid is a hint when most gaps are on it', () => {
    const tree = scr(col([16, 16, 10]))
    const r = q4(tree)
    expect(r.findings).toHaveLength(1)
    const f = r.findings[0]
    expect(f.message).toBe('"Home" has a vertical gap off the 4 px grid: 10 px')
    expect(f.measured).toMatchObject({ kind: 'grid', offGrid: [10], grid: 4, targets: [16, 16, 12] })
    expect(f.limit).toBe(4)
    expect(f.excess).toBe(0.5)
    expect(f.fix.text).toBe('Use multiples of 4 px: 12 px')
    expect(f.fix.moves).toEqual([{ shapeId: 'p3', dx: 0, dy: 2 }])
    expect(q4(applyQFix(tree, f.fix)).findings).toEqual([])
    const t2 = scr(col([16, 16, 16, 16, 27, 26]))
    const g = q4(t2).findings[0]
    expect(g.message).toBe('"Home" has vertical gaps off the 4 px grid: 26 and 27 px')
    expect(g.measured.targets).toEqual([16, 16, 16, 16, 28, 28])
    expect(g.fix.text).toBe('Use multiples of 4 px: 28 px')
    expect(q4(applyQFix(t2, g.fix)).findings).toEqual([])
  })

  it('SRS-17 AC-3 SRS-17 FR-5.3: near cases: half or fewer on the grid, and gaps within eps', () => {
    expect(q4(scr(col([16, 10, 10]))).findings).toEqual([])
    expect(q4(scr(col([16, 16, 10, 10]))).findings).toEqual([])
    expect(q4(scr(col([16, 16, 16.04]))).findings).toEqual([])
    expect(q4(scr(col([16, 16, 16.25]))).findings.map((f) => f.measured.kind)).toEqual(['grid'])
  })

  it('SRS-17 FR-5.1: at least 3 parts in the column; touching parts give no gap; the largest column is used', () => {
    expect(q4(scr(col([10]))).findings).toEqual([])
    const t = q4(scr(col([0, 16, 16, 10]))).findings[0]
    expect(t.measured.column).toEqual([0, 16, 16, 10])
    expect(t.measured.targets).toEqual([16, 16, 12])
    const two = scr([...col([8, 16, 24, 32, 40]), ...col([8, 8], 200, 20, 40, 'z')])
    const f = q4(two).findings[0]
    expect(f.shapes.map((s) => s.id)).toEqual(['p0', 'p1', 'p2', 'p3', 'p4', 'p5'])
    const zs = f.fix.moves.filter((m) => m.shapeId.startsWith('z'))
    expect(zs.map((m) => [m.shapeId, m.dy])).toEqual([['zp1', 8], ['zp2', 8]])
  })

  it('SRS-17 FR-5.1 SRS-17 FR-1.4: in a flex column the gap counts once, and the fix names the gap', () => {
    const kids = () => [...col([10, 10, 10, 10]), { ...R('a1', 16, 276), absolute: true }, { ...R('a2', 16, 340), absolute: true }]
    const f = q4(scr(kids(), { layout: 'flex', dir: 'column', rowGap: 10 })).findings
    expect(f).toHaveLength(1)
    expect(f[0].message).toBe('"Home" has a vertical gap off the 4 px grid: 10 px')
    expect(f[0].fix.action).toBe('gap')
    expect(f[0].fix.text).toBe('Set the gap of "Home" to 12 px')
    expect(f[0].fix.moves).toBeUndefined()
    expect(q4(scr(kids())).findings).toEqual([])
    expect(q4(scr(col([8, 16, 24, 32, 40]), { layout: 'flex', dir: 'column', rowGap: 8 })).findings).toEqual([])
  })

  it('SRS-17 AC-3 SRS-17 NFR-4: translation changes nothing', () => {
    const tree = scr(col([8, 16, 24, 32, 40]))
    const a = q4(tree).findings[0]
    const b = q4(shiftTree(tree, 137.25, -48.5)).findings[0]
    expect([b.key, b.message]).toEqual([a.key, a.message])
  })

  it('SRS-17 FR-1.2: units with fewer than 2 parts, icons and controls are not judged', () => {
    expect(q4(scr([R('a', 16, 20)])).findings).toEqual([])
    const ic = board('ic', 16, 100, 24, 24, [path('g1', 18, 102, 20, 4), path('g2', 18, 108, 20, 4), path('g3', 18, 120, 20, 4), path('g4', 18, 140, 20, 4)], { name: 'Icon', fills: [] })
    expect(q4(scr([ic, R('z', 16, 300)])).findings).toEqual([])
    const btn = bare('btn', 100, 400, 120, 40, [rect('bi', 108, 412, 16, 16), text('bt', 140, 410, 60, 20)], { name: 'Button' })
    expect(q4(page([btn])).findings).toEqual([])
  })

  it('SRS-17 NFR-2: a unit with more than 200 parts is not judged', () => {
    const gaps = (k) => Array.from({ length: k - 1 }, (_, i) => [8, 16, 24, 32, 40][i % 5])
    const tall = (k) => page([board('S', 0, 0, 400, 20000, col(gaps(k), 16, 0, 4), { name: 'Home' })])
    expect(q4(tall(201)).findings).toEqual([])
    expect(q4(tall(200)).findings).toHaveLength(1)
  })

  it('SRS-17 NFR-3: the same tree twice, and its JSON copy, give equal findings', () => {
    const tree = scr(col([8, 16, 24, 32, 40]))
    expect(q4(tree)).toEqual(q4(tree))
    expect(q4(JSON.parse(JSON.stringify(tree)))).toEqual(q4(tree))
  })
})
