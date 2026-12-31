// SRS-34 FR-9.4: the copy of the lint tree, writes on it and its score.
import { describe, it, expect } from 'vitest'
import { board, findNode, page, rect, solid, text } from '../../plugin/__tests__/beautyFixtures'
import { searchResults } from '../../plugin/__tests__/srs17Fixtures'
import { lintDesign } from '../../plugin/beautyLint'
import { applyWrites, better, indexTree, regionTree, regionsOf, scoreOf, scoreRegion } from '../fixCopy'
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
    expect(findNode(copy, 't')).toMatchObject({ fontSize: 32, fontWeight: 700, width: 80, textBounds: { width: 160, height: 40 } })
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
