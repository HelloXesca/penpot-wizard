import { describe, it, expect } from 'vitest'
import { lintDesign } from '../beautyLint'
import { applyFix, board, page, rect } from './beautyFixtures'

const b3 = (tree, opts = {}) => lintDesign(tree, { rules: ['B-3'], ...opts })
const screen = (children, extra) => page([board('S', 0, 0, 3000, 3000, children, extra)])
// cards 100 wide with the given gaps between them
function row(gaps, { y = 50, w = 100, h = 60 } = {}) {
  const out = [rect('c0', 20, y, w, h)]
  let x = 20 + w
  gaps.forEach((g, i) => {
    x += g
    out.push(rect(`c${i + 1}`, x, y, w, h))
    x += w
  })
  return out
}

describe('SRS-15 AC-4 B-3 almost even spacing', () => {
  it('reports gaps 16, 16, 19 with the value 16 as the fix', () => {
    const r = b3(screen(row([16, 16, 19])))
    expect(r.findings).toHaveLength(1)
    const f = r.findings[0]
    expect(f.measured).toMatchObject({ axis: 'x', gaps: [16, 16, 19], tol: 4 })
    expect(f.fix).toMatchObject({ action: 'spacing', value: 16 })
    expect(f.message).toBe('Gaps between the 4 rectangles in "S" are 16, 16 and 19 px')
    expect(f.fix.text).toBe('Use 16 px for all, or a flex layout with that gap')
    expect(f.fix.moves).toEqual([{ shapeId: 'c3', dx: -3, dy: 0 }])
  })
  it('is quiet for even, within-eps, far apart gaps and for two cards', () => {
    expect(b3(screen(row([16, 16, 16]))).findings).toEqual([])
    expect(b3(screen(row([16, 16.03, 16]))).findings).toEqual([])
    expect(b3(screen(row([16, 16, 48]))).findings).toEqual([])
    expect(b3(screen(row([19]))).findings).toEqual([])
  })
  it('finds a column, and one uneven row of a grid once', () => {
    const colTree = screen([8, 8, 10].reduce((acc, g, i) => {
      const prev = acc[acc.length - 1]
      return [...acc, rect(`r${i + 1}`, 20, prev.y + prev.height + g, 100, 40)]
    }, [rect('r0', 20, 20, 100, 40)]))
    const c = b3(colTree)
    expect(c.findings).toHaveLength(1)
    expect(c.findings[0].measured.axis).toBe('y')
    const grid = [row([16, 16], { y: 20 }), row([16, 16], { y: 100 }).map((s) => ({ ...s, id: 'b' + s.id })), row([16, 19], { y: 180 }).map((s) => ({ ...s, id: 'c' + s.id }))].flat()
    const g = b3(screen(grid))
    expect(g.findings).toHaveLength(1)
    expect(g.findings[0].measured.gaps).toEqual([16, 19])
  })
  it('ignores a background behind the row and staggered cards, flex children and big parents', () => {
    const bg = rect('bg', 0, 0, 800, 200)
    expect(b3(screen([bg, ...row([16, 16, 19])])).findings).toHaveLength(1)
    const stagger = [rect('a', 20, 20, 100, 20), rect('b', 136, 60, 100, 20), rect('c', 252, 100, 100, 20), rect('d', 371, 140, 100, 20)]
    expect(b3(screen(stagger)).findings).toEqual([])
    expect(b3(screen(row([16, 16, 19]), { layout: 'flex', dir: 'row' })).findings).toEqual([])
    const many = Array.from({ length: 201 }, (_, i) => rect(`r${i}`, i * 5, 0, 4, 4))
    expect(b3(screen(many)).skipped.tooManyChildren).toBe(1)
  })
  it('applying the fix moves leaves no finding', () => {
    const tree = screen(row([16, 16, 19]))
    expect(b3(applyFix(tree, b3(tree).findings[0].fix)).findings).toEqual([])
  })
})
