import { describe, it, expect } from 'vitest'
import { lintDesign } from '../beautyLint'
import { buildIndex, lcp, ownerOf, rollUp } from '../designUnits'
import { board, group, page, path, rect, text } from './beautyFixtures'

const roleOf = (tree, id) => lintDesign(tree, { rules: [] }).units.find((u) => u.id === id)?.role
const unitIds = (tree) => lintDesign(tree, { rules: [] }).units.map((u) => u.id)

describe('SRS-15 AC-16 units, roles and owners', () => {
  it('makes units of the page, boards and groups with two visible children; never of texts or paths', () => {
    const one = group('one', [rect('a', 0, 0, 200, 200)], { width: 200, height: 200 })
    const two = group('two', [rect('b', 300, 0, 200, 200), rect('c', 520, 0, 200, 200)])
    const hiddenSecond = group('hid', [rect('d', 0, 400, 200, 200), rect('e', 220, 400, 200, 200, { hidden: true })], { width: 200 })
    const tree = page([board('B', 0, 0, 1000, 1000, [one, two, hiddenSecond, text('t', 0, 700, 40, 20), path('p', 0, 800, 60, 60)])])
    const ids = unitIds(tree)
    expect(ids).toEqual(expect.arrayContaining(['page', 'B', 'two']))
    expect(ids).not.toContain('one')
    expect(ids).not.toContain('hid')
    expect(ids).not.toContain('t')
    expect(ids).not.toContain('p')
  })
  it('gives roles: icon, control, page, screen, card, section', () => {
    const icon = group('icon', [path('p1', 0, 0, 10, 10), path('p2', 12, 12, 10, 10)])
    const notIcon = group('noicon', [path('p3', 100, 0, 10, 10), text('tx', 112, 0, 10, 10)])
    const control = board('ctl', 200, 0, 120, 40, [text('lbl', 240, 10, 40, 20, { align: 'center' })], { name: 'Button' })
    const card = board('card', 0, 300, 300, 200, [rect('c1', 0, 300, 100, 50), rect('c2', 0, 400, 100, 50)])
    const section = board('sec', 0, 600, 900, 400, [rect('s1', 0, 600, 100, 50)])
    const tree = page([board('screen', 0, 0, 1440, 900, [icon, notIcon, control, card, section])])
    const role = (id) => roleOf(tree, id)
    expect(role('icon')).toBe('icon')
    expect(role('noicon')).not.toBe('icon')
    expect(role('ctl')).toBe('control')
    expect(role('page')).toBe('page')
    expect(role('screen')).toBe('screen')
    expect(role('card')).toBe('card')
    expect(role('sec')).toBe('section')
  })
  it('puts a finding at the deepest unit that holds all its shapes, in any order', () => {
    const btn = board('btn', 0, 0, 120, 40, [text('a', 10, 10, 20, 10), text('b', 50, 10, 20, 10)])
    const c1 = board('c1', 0, 100, 300, 200, [text('x', 10, 110, 20, 10), rect('r1', 10, 150, 20, 10)])
    const c2 = board('c2', 400, 100, 300, 200, [text('y', 410, 110, 20, 10), rect('r2', 410, 150, 20, 10)])
    const sec1 = board('sec1', 0, 100, 800, 300, [c1, c2])
    const sec2 = board('sec2', 900, 100, 800, 300, [text('z', 910, 110, 20, 10), rect('r3', 910, 150, 20, 10)])
    const tree = page([board('screen', 0, 0, 2000, 900, [btn, sec1, sec2])])
    const idx = buildIndex(tree)
    const own = (ids) => ownerOf(idx, ids).id
    expect(own(['a', 'b'])).toBe('btn')
    expect(own(['x', 'y'])).toBe('sec1')
    expect(own(['x', 'z'])).toBe('screen')
    expect(own(['x'])).toBe('c1')
    for (const perm of [['z', 'x', 'y'], ['y', 'z', 'x'], ['x', 'y', 'z']]) expect(own(perm)).toBe('screen')
    expect(own(['nope'])).toBe('page')
    // Lean Units examples
    expect(lcp([1, 2, 5, 9], [1, 2, 6])).toEqual([1, 2])
    expect(lcp([1], [2])).toEqual([])
  })
  it('rolls findings up: owned where they are, below on each unit above', () => {
    const tree = page([board('screen', 0, 0, 1000, 900, [board('sec', 0, 0, 800, 400, [board('card', 0, 0, 300, 200, [text('a', 0, 0, 10, 10), text('b', 20, 0, 10, 10)])])])])
    const idx = buildIndex(tree)
    rollUp(idx, [{ level: 'warning', owner: { id: 'card' } }, { level: 'hint', owner: { id: 'sec' } }])
    const u = (id) => idx.unitById.get(id)
    expect(u('card').owned).toEqual({ warnings: 1, hints: 0 })
    expect(u('sec').owned).toEqual({ warnings: 0, hints: 1 })
    expect(u('sec').below).toEqual({ warnings: 1, hints: 0 })
    expect(u('screen').below).toEqual({ warnings: 1, hints: 1 })
    expect(u('page').below).toEqual({ warnings: 1, hints: 1 })
  })
  it('marks children of a layout board as managed, except absolute ones', () => {
    const tree = page([board('f', 0, 0, 300, 300, [rect('a', 0, 0, 10, 10), rect('b', 20, 0, 10, 10, { absolute: true })], { layout: 'flex', dir: 'row' })])
    const idx = buildIndex(tree)
    expect(idx.byId.get('a').managed).toBe(true)
    expect(idx.byId.get('b').managed).toBe(false)
    expect(idx.byId.get('f').managed).toBe(false)
  })
  it('counts skipped shapes by reason and does not look under a hidden parent', () => {
    const tree = page([board('S', 0, 0, 500, 500, [
      board('h', 0, 0, 100, 100, [rect('under', 0, 0, 50, 50)], { hidden: true }),
      rect('inv', NaN, 0, 10, 10),
      rect('tiny', 0, 0, 1, 1),
      group('faint', [rect('f1', 0, 0, 40, 40, { opacity: 0.02 }), rect('f2', 50, 0, 40, 40)], { opacity: 0.5 }),
      board('g', 0, 0, 200, 200, [rect('child', 0, 0, 50, 50, { opacity: 0.01 })], { opacity: 0.5 }),
      rect('rot', 300, 0, 50, 50, { rotation: 33 }),
      text('mx', 0, 300, 20, 20, { mixedUnknown: true }),
    ])])
    const idx = buildIndex(tree)
    expect(idx.skipped).toMatchObject({ hidden: 1, invalid: 1, tiny: 1, transparent: 2, rotated: 1, mixed: 1 })
    expect(idx.byId.has('under')).toBe(false)
  })
})
