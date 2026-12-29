import { describe, it, expect } from 'vitest'
import { lintDesign } from '../beautyLint'
import { board, page, rect, solid, text } from './beautyFixtures'
import { bare } from './beautyP4Fixtures'
import { applyQFix, mirrorTree, shiftTree } from './srs17Fixtures'

const q2 = (tree, opts) => lintDesign(tree, { rules: ['Q-2'], ...opts })
const scr = (children, extra) => page([board('S', 0, 0, 400, 800, children, { name: 'Home', ...extra })])
const R = (id, x, y, w = 100, h = 40) => rect(id, x, y, w, h)
// a card 200 x 120 at (100, 100) with a second rect so that it has 2 parts
const card = (children, extra) => scr([board('K', 100, 100, 200, 120, [...children, R('k2', 116, 180, 40, 20)], { name: 'Card', fills: [solid('#f2f2f2')], ...extra })])
const rects16 = [R('p', 16, 200), R('q', 16, 300)]
// the wide cases need three parts at 16, or the tie with the part's own two margins goes to the topmost part
const rects16x3 = [...rects16, R('r', 16, 400)]

describe('SRS-17 AC-3 Q-2 too close to the edge', () => {
  it('SRS-17 AC-3 SRS-17 FR-3.2: a part 2 px from the edge is a warning, with the message and the fix', () => {
    const r = q2(scr([R('a', 2, 100), ...rects16]))
    expect(r.findings).toHaveLength(1)
    const f = r.findings[0]
    expect(f.message).toBe('"a" is 2 px from the left edge of "Home"')
    expect(f.shapes.map((s) => s.id)).toEqual(['a'])
    expect(f.container.id).toBe('S')
    expect(f.owner.id).toBe('S')
    expect(f.measured.sides).toEqual([{ side: 'left', d: 2 }])
    expect(f.limit).toBe(8)
    expect(f.fix.text).toBe('Move it to 16 px from the edge, or make it touch the edge')
    expect(f.fix.moves).toEqual([{ shapeId: 'a', dx: 14, dy: 0 }])
  })

  it('SRS-17 AC-3 SRS-17 FR-3.2: near cases on each side of each limit', () => {
    const n = (kids) => q2(scr([...kids, ...rects16])).findings.length
    expect(n([R('a', 7.75, 100)])).toBe(1)
    expect(n([R('a', 8, 100)])).toBe(0)
    expect(n([R('a', 0, 100)])).toBe(0)
    expect(n([R('a', 0.04, 100)])).toBe(0)
    expect(n([R('a', 0.25, 100)])).toBe(1)
    expect(n([R('a', 100, 3)])).toBe(1)
    expect(n([R('a', 100, 757)])).toBe(1)
    expect(n([R('a', 297, 100)])).toBe(1)
  })

  it('SRS-17 AC-3 SRS-17 FR-3.2: 4 px inside a control, 8 px elsewhere', () => {
    const btn = (dx) => scr([board('btn', 100, 100, 120, 40, [rect('ic', 100 + dx, 112, 16, 16), text('bt', 130, 110, 60, 20)], { name: 'Button', fills: [solid('#1f6fd1')] })])
    expect(q2(btn(3.75)).findings).toHaveLength(1)
    expect(q2(btn(4)).findings).toEqual([])
    expect(q2(card([R('a', 105, 130, 60, 20)])).findings).toHaveLength(1)
  })

  it('SRS-17 AC-3 SRS-17 FR-3.3: one finding per part names every crowded side; a wide part is moved and resized', () => {
    const r = q2(scr([rect('w', 2, 100, 395, 60), ...rects16x3]))
    expect(r.findings).toHaveLength(1)
    expect(r.findings[0].message).toBe('"w" is 2 px from the left edge and 3 px from the right edge of "Home"')
    expect(r.findings[0].fix.moves).toEqual([{ shapeId: 'w', dx: 14, dy: 0, width: 368 }])
  })

  it('SRS-17 AC-3 SRS-17 FR-3.4: m is the unit\'s most used margin when it is at least lo, else lo', () => {
    expect(q2(scr([R('a', 3, 100), R('p', 24, 200), R('q', 24, 300)])).findings[0].fix.text).toBe('Move it to 24 px from the edge, or make it touch the edge')
    expect(q2(scr([R('a', 3, 100), R('b', 150, 200)])).findings[0].fix.text).toBe('Move it to 8 px from the edge, or make it touch the edge')
    const six = q2(scr([R('a', 6, 100), R('b', 6, 200), R('c', 6, 300)]))
    expect(six.findings).toHaveLength(3)
    expect(six.findings.every((f) => f.fix.text === 'Move it to 8 px from the edge, or make it touch the edge')).toBe(true)
  })

  it('SRS-17 AC-3 SRS-17 FR-3.1: unframed units, backgrounds and a text\'s free edge are not checked', () => {
    const unframed = scr([bare('K', 100, 100, 200, 120, [R('a', 102, 110, 40, 20), R('b', 150, 180, 40, 20)], { name: 'Card' })])
    expect(q2(unframed).findings).toEqual([])
    const bg = scr([board('K', 100, 100, 200, 120, [rect('bg', 102, 102, 196, 116), R('a', 130, 130, 40, 20), R('b', 190, 170, 40, 20)], { name: 'Card', fills: [] })])
    expect(q2(bg).findings.filter((f) => f.shapes.some((s) => s.id === 'bg'))).toEqual([])
    const tRight = card([text('t', 140, 110, 157, 20)])
    expect(q2(tRight).findings).toEqual([])
    const tLeft = card([text('t', 103, 110, 60, 20)])
    expect(q2(tLeft).findings).toHaveLength(1)
  })

  it('SRS-17 AC-3 SRS-17 FR-3.4: applying the fix leaves no Q-2 finding', () => {
    const trees = [
      scr([R('a', 2, 100), ...rects16]),
      scr([rect('w', 2, 100, 395, 60), ...rects16x3]),
      scr([R('a', 2, 100, 388), ...rects16]),
      scr([R('a', 2, 100, 100), R('p', 16, 200), R('q', 16, 300)], {}),
    ]
    for (const tree of trees) {
      const f = q2(tree).findings[0]
      expect(f, JSON.stringify(tree.children[0].children[0])).toBeTruthy()
      expect(q2(applyQFix(tree, f.fix)).findings).toEqual([])
    }
    const shrink = scr([R('a', 2, 100, 388), ...rects16])
    const m = q2(shrink).findings[0].fix.moves[0]
    expect(m).toMatchObject({ dx: 14, width: 374 })
  })

  it('SRS-17 FR-1.4 Q-2 measures layout-managed parts and names the padding', () => {
    const kids = [R('a', 104, 110, 60, 20), R('b', 104, 150, 60, 20)]
    const tree = scr([board('K', 100, 100, 200, 120, kids, { name: 'Card', fills: [solid('#f2f2f2')], layout: 'flex', dir: 'column', alignItems: 'start', paddingLeft: 4 })])
    const r = q2(tree)
    expect(r.findings.length).toBeGreaterThan(0)
    for (const f of r.findings) {
      expect(f.fix.action).toBe('padding')
      expect(f.fix.text).toBe('Set the left padding of "Card" to 8 px, or to 0')
    }
  })

  it('SRS-17 AC-3 SRS-17 NFR-4: translation keeps the keys; mirroring swaps left and right', () => {
    const tree = scr([rect('w', 2, 100, 395, 60), ...rects16x3])
    const base = q2(tree).findings
    const shifted = q2(shiftTree(tree, 137.25, -48.5)).findings
    expect(shifted.map((f) => [f.key, f.message])).toEqual(base.map((f) => [f.key, f.message]))
    expect(q2(mirrorTree(tree)).findings[0].message).toBe('"w" is 3 px from the left edge and 2 px from the right edge of "Home"')
  })
})

describe('SRS-28 AC-7 Q-2 does not advise putting a text on the edge', () => {
  const fix = (kids, extra) => q2(card(kids, extra)).findings[0].fix.text

  it('SRS-28 AC-7 FR-6 a text near the edge', () => {
    expect(fix([text('a', 103, 130, 60, 20)])).toBe('Move it to 16 px from the edge')
  })

  it('SRS-28 AC-7 FR-6 an unframed group with a text on that side', () => {
    const group = bare('g', 103, 130, 80, 20, [text('a', 103, 130, 60, 20), rect('d', 170, 130, 13, 20)])
    expect(fix([group])).toBe('Move it to 16 px from the edge')
  })

  it('SRS-28 AC-7 FR-6 a framed inner card with its text inside keeps the advice', () => {
    const inner = board('in', 103, 116, 120, 52, [text('a', 119, 132, 60, 20)], { fills: [solid('#dddddd')] })
    expect(fix([inner])).toBe('Move it to 16 px from the edge, or make it touch the edge')
  })

  it('SRS-28 AC-7 FR-6 a managed text: no padding of 0', () => {
    expect(fix([text('a', 104, 130, 60, 20)], { layout: 'flex', dir: 'column' })).toBe('Set the left padding of "Card" to 16 px')
  })
})
