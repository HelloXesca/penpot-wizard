import { describe, it, expect } from 'vitest'
import { looseParts } from '../looseParts.js'

let n = 0
const shape = (type, name, x, y, width, height, extra = {}, children) =>
  ({ id: name, name, type, x, y, width, height, ...(children && { children }), ...extra })
const board = (name, x = 0, y = 0, width = 390, height = 844, children = [], extra = {}) => shape('board', name, x, y, width, height, extra, children)
const icon = (name = `i${(n += 1)}`, x = 100, y = 100, extra = {}) => shape('rectangle', name, x, y, 40, 40, extra)
// the plugin finds the mains through the components, and the boards through findShapes
const penpotWith = (...kids) => {
  const all = []
  const walk = (s, parent) => {
    s.parent = parent
    all.push(s)
    for (const c of s.children ?? []) walk(c, s)
  }
  const root = { id: 'root', children: kids }
  kids.forEach((k) => walk(k, root))
  const components = all.filter((s) => s.isComponentMainInstance?.()).map((s) => ({ mainInstance: () => s }))
  return { flags: {}, currentPage: { root, findShapes: ({ type }) => all.filter((s) => s.type === type) }, library: { local: { components } } }
}
const run = (kids, ids = kids.filter((k) => k.type !== 'board').map((k) => k.id), ...rest) => looseParts(penpotWith(...kids), new Set(ids), ...rest)
const names = (...args) => run(...args).map((p) => p.name)

describe('SRS-42 FR-1: a loose part and the screens below it', () => {
  it('SRS-42 FR-1.1, FR-1.2: a part over a screen is named with it', () => {
    expect(run([board('Home'), icon('chart')])).toEqual([{ id: 'chart', name: 'chart', screens: [{ id: 'Home', name: 'Home' }], more: 0 }])
  })

  it('SRS-42 FR-1.3, FR-1.4: the upper two first, the rest counted', () => {
    // three screens that cross at one spot, none with the middle of another in it
    const [part] = run([board('A'), board('B', 200, 0), board('C', 0, 500), icon('p', 250, 600)])
    expect(part.screens).toEqual([{ id: 'C', name: 'C' }, { id: 'B', name: 'B' }])
    expect(part.more).toBe(1)
    expect(run([board('A'), board('B', 200), icon('p', 250)])[0]).toMatchObject({ more: 0 })
  })
})

describe('SRS-42 FR-2: what is not named, and the partner that is', () => {
  const home = (extra, children) => board('Home', 0, 0, 390, 844, children, extra)
  const found = (part, b = home(), ids) => names([b, part], ids ?? [part.id])

  it('SRS-42 FR-2.1: not made by the agent, or a group with a layer of the user', () => {
    expect(found(icon('a'), home(), [])).toEqual([])
    expect(found(icon('a'))).toEqual(['a'])
    const group = shape('group', 'g', 100, 100, 40, 40, {}, [icon('mine'), icon('theirs')])
    expect(names([home(), group], ['g', 'mine'])).toEqual([])
    expect(names([home(), group], ['g', 'mine', 'theirs'])).toEqual(['g'])
  })

  it('SRS-42 FR-2.2: beside the screens, or larger than one', () => {
    expect(found(icon('out', 400, 100))).toEqual([])
    expect(found(icon('in', 360, 100))).toEqual(['in'])
    expect(found(shape('rectangle', 'wide', 0, 100, 391, 40))).toEqual([])
    expect(found(shape('rectangle', 'fits', 0, 100, 390, 40))).toEqual(['fits'])
  })

  it('SRS-42 FR-2.3, FR-2.4: a board, a main, a hidden layer, a layer inside a loose part', () => {
    expect(found(board('dialog', 100, 100, 100, 100), home(), ['dialog'])).toEqual([])
    const main = shape('group', 'm', 100, 100, 40, 40, {}, [icon('in', 100, 100, { isComponentMainInstance: () => true })])
    expect(found(main, home(), ['m', 'in'])).toEqual([])
    expect(found(icon('h', 100, 100, { hidden: true }))).toEqual([])
    const group = shape('group', 'outer', 100, 100, 40, 40, {}, [icon('child')])
    expect(found(group, home(), ['outer', 'child'])).toEqual(['outer'])
  })

  it('SRS-42 Screen: hidden, turned, a copy or holding a main is no screen; holding a copy is', () => {
    expect(found(icon('a'), home({ hidden: true }))).toEqual([])
    expect(found(icon('a'), home({ rotation: 90 }))).toEqual([])
    expect(found(icon('a'), home({ isComponentInstance: () => true }))).toEqual([])
    expect(found(icon('a'), home({}, [board('Main', 0, 0, 50, 50, [], { isComponentMainInstance: () => true })]))).toEqual([])
    expect(found(icon('a'), home({}, [board('Copy', 0, 0, 50, 50, [], { isComponentInstance: () => true })]))).toEqual(['a'])
  })

  it('SRS-42 Screen: a checked board that holds a main, or is a copy, is still no screen', () => {
    const checked = (b) => names([b, icon('a')], ['a'], undefined, 'Home')
    expect(checked(home())).toEqual(['a'])
    expect(checked(home({}, [board('Main', 0, 0, 50, 50, [], { isComponentMainInstance: () => true })]))).toEqual([])
    expect(checked(home({ isComponentInstance: () => true }))).toEqual([])
  })

  it('SRS-42 Screen: a backdrop holds or lies under two large boards', () => {
    const inner = (name, w = 320) => board(name, 0, 0, w, 480)
    const section = (...kids) => board('Section', 0, 0, 1000, 900, kids)
    expect(found(icon('a'), section(inner('x'), inner('y')))).toEqual([])
    expect(found(icon('a'), section(inner('x')))).toEqual(['a'])
    expect(found(icon('a'), section(inner('x', 300), inner('y', 300)))).toEqual(['a'])
    // boards on the page that lie over it count too
    const over = (count) => [section(), ...[300, 600].slice(0, count).map((x) => board(`o${x}`, x, 200, 320, 480)), icon('a', 20, 20)]
    expect(names(over(2))).toEqual([])
    expect(names(over(1))).toEqual(['a'])
    // the board that is checked may hold large boards, and parts over other screens stay out
    const checked = [section(inner('x'), inner('y')), board('Other', 2000), icon('a'), icon('b', 2100)]
    expect(run(checked, ['a', 'b'], undefined, 'Section').map((p) => p.name)).toEqual(['a'])
  })

  it('SRS-42 FR-1.5: a Drawer gets its own board only, which counts whatever it holds', () => {
    const two = [board('Dash', 0, 0, 900, 900, [board('l', 0, 0, 400, 500), board('r', 420, 0, 400, 500)]), board('Other', 0, 0), icon('a')]
    expect(run(two, ['a'], 'Dash')[0].screens.map((x) => x.id)).toEqual(['Dash'])
    expect(run(two, ['a'])[0].screens.map((x) => x.id)).toEqual(['Other'])
    expect(run(two, ['a'], undefined, 'Other')[0].screens.map((x) => x.id)).toEqual(['Other'])
    // over another screen only: named, and still only its own board is given
    const away = [board('Mine', 0, 0), board('Theirs', 500, 0), icon('a', 600, 100)]
    expect(run(away, ['a'], 'Mine')).toEqual([{ id: 'a', name: 'a', screens: [{ id: 'Mine', name: 'Mine' }], more: 0 }])
  })

  it('SRS-42 FR-2.1: layers that tools made inside a part count as made, and make no part of their own', () => {
    const svg = shape('group', 'svg', 100, 100, 40, 40, {}, [icon('in')])
    expect(names([home(), svg], ['svg'])).toEqual([])
    expect(run([home(), svg, icon('other')], ['svg'], undefined, undefined, ['in', 'other']).map((p) => p.name)).toEqual(['svg'])
  })

  it('SRS-42 NFR-3: nothing is read without ids, and no screen is read inside', () => {
    let reads = 0
    const counted = (name, x) => Object.defineProperty(board(name, x), 'children', { get: () => { reads += 1; return [] } })
    const untouched = { get currentPage() { throw new Error('read') } }
    expect(looseParts(untouched, new Set())).toEqual([])
    const penpot = penpotWith(counted('far', 5000), counted('near', 0), icon('a'), icon('b'))
    reads = 0 // the helper's own walk
    expect(looseParts(penpot, new Set(['a', 'b']))).toHaveLength(2)
    expect(reads).toBe(0)
  })

  it('SRS-42 NFR-3, FR-3.1: 500 layers on the page within 50 ms, and nothing is written', () => {
    const kids = [board('Home'), ...Array.from({ length: 499 }, (_, i) => icon(`l${i}`, 10, i % 700))]
    const text = () => JSON.stringify(kids, (key, value) => (key === 'parent' ? undefined : value))
    const before = text()
    const t = performance.now()
    expect(run(kids)).toHaveLength(499)
    const ms = performance.now() - t
    process.stdout.write(`\nlooseParts, 500 layers: ${ms.toFixed(1)} ms\n`)
    expect(ms).toBeLessThan(50)
    expect(text()).toBe(before)
  })

  it('SRS-42 NFR-3: one large screen, of 4,000 layers, within 50 ms', () => {
    const group = (i) => shape('group', `g${i}`, 0, 0, 10, 10, {}, Array.from({ length: 99 }, (_, j) => icon(`g${i}-${j}`)))
    const big = board('Home', 0, 0, 390, 844, Array.from({ length: 40 }, (_, i) => group(i)))
    const t = performance.now()
    expect(run([big, icon('a')], ['a'])).toHaveLength(1)
    const ms = performance.now() - t
    process.stdout.write(`\nlooseParts, one screen of 4,000 layers: ${ms.toFixed(1)} ms\n`)
    expect(ms).toBeLessThan(50)
  })
})
