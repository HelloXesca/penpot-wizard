// SRS-34 FR-9.4: the copy of the lint tree, writes on it and its score.
import { describe, it, expect } from 'vitest'
import { board, findNode, group, page, rect, solid, text } from '../../plugin/__tests__/beautyFixtures'
import { searchResults } from '../../plugin/__tests__/srs17Fixtures'
import { lintDesign } from '../../plugin/beautyLint'
import { applyWrites, better, indexTree, regionTree, regionsOf, scoreOf, scoreRegion, surfacesOf } from '../fixCopy'
import { damageOf } from '../fixGuard'
import { flex, scr } from './fixFixtures'

const nested = () => scr([
  board('K', 40, 40, 300, 200, [
    text('t', 56, 56, 80, 20, { textBounds: { x: 56, y: 56, width: 80, height: 20 } }),
    rect('r', 56, 100, 40, 40, { borderRadius: 4 }),
  ], { fills: [solid('#f2f2f2')] }),
])

describe('SRS-34 AC-19 writes on the copy', () => {
  it('SRS-34 AC-19: a move shifts the shape, its text bounds and everything below it', () => {
    const copy = applyWrites(nested(), [{ id: 'K', x: 50, y: 60 }])
    expect(findNode(copy, 'K')).toMatchObject({ x: 50, y: 60 })
    expect(findNode(copy, 't')).toMatchObject({ x: 66, y: 76, textBounds: { x: 66, y: 76, width: 80, height: 20 } })
    expect(findNode(copy, 'r')).toMatchObject({ x: 66, y: 120 })
  })

  it('SRS-34 AC-19: a size, a radius, a font size, a weight and a colour change that field only', () => {
    const copy = applyWrites(nested(), [{ id: 'r', w: 60, h: 30, r: 8, fill: '#112233' }, { id: 't', fs: 32, fw: 700 }])
    expect(findNode(copy, 'r')).toMatchObject({ x: 56, y: 100, width: 60, height: 30, borderRadius: 8, fills: [{ color: '#112233', opacity: 1 }] })
    expect(findNode(copy, 't')).toMatchObject({ fontSize: 32, fontWeight: 700, width: 160, height: 40, textBounds: { width: 160, height: 40 } })
    expect(copy.unmodelled).toBeUndefined()
  })

  it('SRS-34 AC-19: a gap and a padding place the children of a simple flex again; a board that hugged grows', () => {
    const kids = [rect('a', 60, 60, 100, 20), rect('b', 60, 90, 100, 20)]
    const hug = () => scr([board('K', 40, 40, 140, 90, kids, flex({ rowGap: 10, paddingTop: 20, paddingBottom: 20, paddingLeft: 20, paddingRight: 20 }))])
    const gap = applyWrites(hug(), [{ id: 'K', gap: [24, 0] }])
    expect(findNode(gap, 'b')).toMatchObject({ y: 104 })
    expect(findNode(gap, 'K')).toMatchObject({ height: 104, width: 140 })
    const pad = applyWrites(hug(), [{ id: 'K', pad: [8, 8, 8, 8] }])
    expect(findNode(pad, 'a')).toMatchObject({ x: 48, y: 48 })
    expect(findNode(pad, 'b')).toMatchObject({ x: 48, y: 78 })
    expect(findNode(pad, 'K')).toMatchObject({ width: 116, height: 66 })
    const row = applyWrites(scr([board('K', 40, 40, 300, 40, [rect('a', 40, 40, 50, 40), rect('b', 90, 40, 50, 40)], flex({ dir: 'row', alignItems: 'center' }))]), [{ id: 'K', gap: [0, 16] }])
    expect(findNode(row, 'b')).toMatchObject({ x: 106, y: 40 })
    expect(findNode(row, 'K')).toMatchObject({ width: 300 })
  })

  it('SRS-34 AC-19: a layout the copy cannot model is marked', () => {
    const kids = () => [rect('a', 60, 60, 100, 20), rect('b', 60, 90, 100, 20)]
    for (const extra of [{ justifyContent: 'center' }, { dir: 'column-reverse' }, { layout: 'grid' }, { dir: 'row' }]) {
      const tree = scr([board('K', 40, 40, 140, 90, kids(), flex(extra))])
      expect(applyWrites(tree, [{ id: 'K', gap: [8, 8] }]).unmodelled, JSON.stringify(extra)).toBe(true)
    }
  })

  it('SRS-34 AC-19: the start tree is never changed', () => {
    const tree = searchResults()
    const before = structuredClone(tree)
    applyWrites(tree, [{ id: 'card1', x: 30 }, { id: 'title', fs: 40, fill: '#ff0000' }, { id: 'sr', pad: [1, 1, 1, 1] }])
    expect(tree).toEqual(before)
  })
})

const twoBoards = () => page([
  board('A', 0, 0, 400, 800, [rect('a1', 16, 20, 100, 40), rect('a2', 17, 90, 100, 40)], { name: 'A' }),
  board('B', 500, 0, 400, 800, [rect('b1', 516, 20, 100, 40), rect('b2', 517, 90, 100, 40)], { name: 'B' }),
])

describe('SRS-34 FR-9.4 the score', () => {
  it('SRS-34 FR-9.4: the score puts layout errors before warnings before hints, and skips ignored keys', () => {
    expect(better([0, 9, 9], [1, 0, 0])).toBe(true)
    expect(better([0, 1, 9], [0, 2, 0])).toBe(true)
    expect(better([0, 1, 1], [0, 1, 2])).toBe(true)
    expect(better([0, 1, 1], [0, 1, 1])).toBe(false)
    const tree = twoBoards()
    const all = scoreOf(tree)
    const warning = all.regions[0].findings.find((f) => f.level === 'warning')
    expect(scoreOf(tree, { skipKeys: new Set([warning.key]) }).score[1]).toBe(all.score[1] - 1)
    const covered = scr([text('t', 16, 20, 100, 20), rect('o', 0, 0, 200, 60)])
    expect(scoreOf(covered).score[0]).toBeGreaterThan(0)
  })

  it('SRS-34 FR-9.4: a region tree gives the findings a read of that board gives', () => {
    const tree = twoBoards()
    const [a, b] = tree.children
    const stubbed = { ...b, scope: 'context', unread: true, children: [] }
    delete stubbed.isPage
    const read = { ...tree, scope: 'chain', children: [a, stubbed] }
    expect(regionsOf(tree).map((r) => r.id)).toEqual(['A', 'B'])
    expect(regionsOf(read).map((r) => r.id)).toEqual(['A'])
    expect(lintDesign(regionTree(tree, 'A')).findings).toEqual(lintDesign(read).findings)
    expect(indexTree(regionTree(tree, 'A')).has('b1')).toBe(false)
  })

  it('SRS-34 FR-9.4: the sum over regions changes only in the region written', () => {
    const tree = twoBoards()
    const before = scoreOf(tree)
    const copy = applyWrites(tree, [{ id: 'a2', x: 16 }])
    expect(copy.children[1]).toBe(tree.children[1])
    const after = scoreOf(copy)
    expect(after.regions[1].score).toEqual(before.regions[1].score)
    expect(scoreRegion(copy, 'A').score[1]).toBe(before.regions[0].score[1] - 1)
    expect(after.score[1]).toBe(before.score[1] - 1)
  })
})

describe('SRS-34 AC-19 a font size on the copy', () => {
  const one = (growType, align, extra = {}) => scr([text('t', 100, 100, 100, 20, { growType, align, fontSize: 10, textBounds: { x: 100, y: 100, width: 60, height: 12 }, ...extra })])
  const after = (tree) => applyWrites(tree, [{ id: 't', fs: 15 }])

  it('SRS-34 FR-9.4: the box grows as the text does', () => {
    expect(findNode(after(one('auto-width', 'left')), 't')).toMatchObject({ width: 150, height: 30, textBounds: { x: 100, width: 90, height: 18 } })
    expect(findNode(after(one('auto-height', 'left')), 't')).toMatchObject({ width: 100, height: 30 })
    expect(findNode(after(one('fixed', 'center')), 't')).toMatchObject({ width: 100, height: 20, textBounds: { x: 85, width: 90 } })
    expect(findNode(after(one('fixed', 'right')), 't')).toMatchObject({ textBounds: { x: 70, width: 90 } })
  })

  it('SRS-34 FR-9.4: a text that would wrap in its box is not worked out', () => {
    expect(after(one('fixed', 'left', { textBounds: { x: 100, y: 100, width: 80, height: 12 } })).unmodelled).toBe(true)
    expect(after(one('fixed', 'left')).unmodelled).toBeUndefined()
  })
})

describe('SRS-34 FR-9.4 the safety check', () => {
  const card = () => scr([
    rect('card', 40, 100, 300, 120),
    rect('dot', 56, 144, 32, 32),
    text('word', 104, 150, 100, 20),
    rect('strip', 40, 100, 300, 8),
    rect('low', 40, 300, 300, 40),
    text('mid', 140, 310, 100, 20),
  ])
  const damage = (writes, tree = card()) => damageOf(tree, applyWrites(tree, writes)).map((d) => `${d.kind} ${d.id} ${d.side}`)

  it('SRS-34 FR-9.4: a shape lies on the smallest painted sibling below it, else on its parent, else higher', () => {
    const surfaces = surfacesOf(card())
    expect([surfaces.get('dot'), surfaces.get('word'), surfaces.get('mid'), surfaces.get('card')]).toEqual(['card', 'card', 'low', 'S'])
    expect(surfaces.has('S')).toBe(false)
    const grouped = scr([rect('card', 40, 100, 300, 120), group('G', [rect('a', 56, 120, 20, 20)])])
    expect(surfacesOf(grouped).get('a')).toBe('card')
  })

  it('SRS-34 FR-9.4: each kind of damage', () => {
    expect(damage([{ id: 'dot', x: 44 }])).toContain('edge dot left')
    expect(damage([{ id: 'word', x: 50 }])).toEqual(['edge word left', 'anchor word left', 'apart dot gap word', 'overlap word dot'])
    expect(damage([{ id: 'card', x: 95 }])).toContain('edge word left')
    expect(damage([{ id: 'mid', x: 150 }])).toEqual(['centre mid x'])
    expect(damage([{ id: 'strip', w: 280 }])).toEqual(['centre strip x', 'anchor strip right', 'bleed strip left right'])
    expect(damage([{ id: 'strip', y: 104 }])).toEqual(['bleed strip top'])
  })

  it('SRS-34 FR-9.4: no damage for what moves together, for a step inside the limit or for no write', () => {
    expect(damage([])).toEqual([])
    expect(damage([{ id: 'dot', x: 58 }])).toEqual([])
    expect(damage(['card', 'dot', 'word', 'strip'].map((id) => ({ id, x: findNode(card(), id).x - 20 })))).toEqual([])
  })
})

describe('SRS-34 FR-9.4 centring, the side held and what hangs over', () => {
  const T = (id, x, y, w, h, extra = {}) => text(id, x, y, w, h, { textBounds: { x, y, width: w, height: h }, growType: 'fixed', ...extra })
  const damage = (tree, writes) => damageOf(tree, applyWrites(tree, writes)).map((d) => `${d.kind} ${d.id} ${d.side}`)

  it('SRS-34 FR-9.4: a move into the middle is no edge harm, though one side gets closer', () => {
    const button = scr([rect('B', 100, 100, 120, 44), T('L', 130, 110, 60, 30)])
    expect(damage(button, [{ id: 'L', y: 107 }])).toEqual([])
    expect(damage(button, [{ id: 'L', y: 114 }])).toContain('edge L bottom')
  })

  it('SRS-34 FR-9.4: a roughly middle shape that gets clearly more uneven is harm', () => {
    const badge = scr([rect('B', 100, 100, 60, 24), T('L', 112, 106, 36, 14)])
    expect(damage(badge, [{ id: 'B', h: 44 }])).toContain('centre L y')
    expect(damage(badge, [{ id: 'B', h: 44 }, { id: 'L', y: 116 }])).toEqual([])
  })

  it('SRS-34 FR-9.4: the side a shape holds to keeps its inset when its surface changes', () => {
    const row = scr([rect('card', 20, 100, 300, 80), T('price', 254, 130, 50, 20, { align: 'right' }), T('name', 36, 130, 80, 20)])
    expect(damage(row, [{ id: 'card', w: 340 }])).toEqual(['anchor price right'])
    expect(damage(row, [{ id: 'card', x: 10 }])).toContain('anchor name left')
    expect(damage(row, [{ id: 'card', w: 340 }, { id: 'price', x: 294 }])).toEqual([])
    // on an unchanged card a side moves only to centre, out of a crowded place, into line or to the card's margin
    expect(damage(row, [{ id: 'name', x: 44 }])).toEqual(['anchor name left'])
  })

  it('SRS-34 FR-9.4: a badge hangs over as far as before; nothing is pulled across its surface', () => {
    const tile = scr([rect('tile', 100, 100, 72, 72), rect('bdg', 162, 94, 16, 16)])
    expect(damage(tile, [{ id: 'bdg', x: 156 }])).toEqual(['anchor bdg right'])
    const chevron = scr([rect('card', 20, 100, 300, 80), rect('go', 280, 130, 20, 20)])
    expect(damage(chevron, [{ id: 'go', x: 40 }])).toContain('flip go x')
  })

  it('SRS-34 FR-9.4: letters, not the box, say where a text is', () => {
    const tree = scr([rect('card', 20, 100, 300, 80), text('L', 20, 130, 300, 20, { growType: 'fixed', textBounds: { x: 36, y: 130, width: 50, height: 20 } })])
    expect(damage(tree, [{ id: 'L', x: 21 }])).toEqual([])
    expect(damage(tree, [{ id: 'L', x: 10 }])).toEqual(['edge L left', 'anchor L left'])
  })
})

describe('SRS-34 FR-9.4 nothing a step touches gets worse', () => {
  const T = (id, x, y, w, h = 16, extra = {}) => text(id, x, y, w, h, { textBounds: { x, y, width: w, height: h }, growType: 'fixed', ...extra })
  const kinds = (tree, writes, targets) => damageOf(tree, applyWrites(tree, writes), { targets: targets && new Set(targets) }).map((d) => d.kind)

  it('SRS-34 FR-9.4: a label is not parted from its icon; evenly spread items stay evenly spread', () => {
    const bar = scr([rect('bar', 0, 764, 390, 80), rect('i', 37, 778, 24, 24), T('l', 35, 808, 28, 15)])
    expect(kinds(bar, [{ id: 'i', x: 16 }], ['i'])).toContain('apart')
    expect(kinds(bar, [{ id: 'l', y: 820 }], ['l'])).toContain('apart')
    const row = scr([rect('a', 16, 20, 60, 24), rect('b', 136, 20, 60, 24), rect('c', 256, 20, 60, 24)])
    expect(kinds(row, [{ id: 'c', x: 290 }], ['c'])).toContain('uneven')
  })

  it('SRS-34 FR-9.4: no new overlap, and no other size among alike shapes', () => {
    const tree = scr([rect('a', 16, 100, 300, 40), rect('b', 16, 160, 300, 40)])
    expect(kinds(tree, [{ id: 'a', y: 140 }], ['a'])).toContain('overlap')
    expect(kinds(tree, [{ id: 'a', h: 48 }], ['a'])).toContain('unlike')
  })

  it('SRS-34 FR-9.4: a side on a card moves to the card margin, not anywhere else', () => {
    const tree = scr([rect('card', 20, 100, 300, 120), T('name', 36, 116, 80, 20), rect('btn', 36, 165, 96, 36)])
    expect(kinds(tree, [{ id: 'btn', y: 168 }], ['btn'])).toEqual([])
    expect(kinds(tree, [{ id: 'btn', y: 171 }], ['btn'])).toContain('anchor')
  })

  it('SRS-34 FR-9.4: a floating square on the screen keeps its corner', () => {
    const tree = scr([rect('fab', 320, 600, 56, 56)])
    expect(kinds(tree, [{ id: 'fab', y: 570 }], ['fab'])).toContain('anchor')
  })
})
