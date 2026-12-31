// SRS-34 FR-10: edits by goal.
import { describe, it, expect } from 'vitest'
import { findNode, rect, solid } from '../../plugin/__tests__/beautyFixtures'
import { applyWrites } from '../fixCopy'
import { AMOUNTS, GOALS, designValues, goalResultText, pickEdit, possibleEdits, wentRightWay } from '../goalEdits'
import { goalScreen, mapTree, scr } from './fixFixtures'

const CASES = {
  'more-space': ['card1'],
  'less-space': ['card2'],
  bigger: ['title1'],
  smaller: ['title1'],
  stronger: ['sub1'],
  quieter: ['title1'],
}
const LESS = ['less-space', 'smaller', 'quieter']
const pick = (tree, request, opts = {}) => pickEdit(tree, request, { lintOptions: {}, budgetMs: 60000, ...opts })
const values = designValues(goalScreen())

describe('SRS-34 AC-23 the goals', () => {
  for (const [goal, shapeIds] of Object.entries(CASES)) {
    for (const amount of Object.keys(AMOUNTS)) {
      it(`SRS-34 AC-23: ${goal} ${amount} goes the right way`, () => {
        const tree = goalScreen()
        const picked = pick(tree, { shapeIds, goal, amount })
        expect(picked.status, picked.why).toBe('ok')
        const after = applyWrites(tree, picked.writes)
        expect(wentRightWay(picked.edit, goal, tree, after)).toBe(true)
        expect(LESS.includes(goal) ? picked.edit.ratio < 1 : picked.edit.ratio > 1).toBe(true)
        expect(picked.score[0]).toBeLessThanOrEqual(picked.base[0])
        expect(picked.score[1]).toBeLessThanOrEqual(picked.base[1])
      })
    }
  }

  it('SRS-34 AC-23: line-up goes the right way', () => {
    const tree = goalScreen()
    const picked = pick(tree, { shapeIds: ['box', 'box2', 'box3'], goal: 'line-up' })
    expect(picked.status, picked.why).toBe('ok')
    expect(wentRightWay(picked.edit, 'line-up', tree, tree)).toBe(false)
    expect(wentRightWay(picked.edit, 'line-up', tree, applyWrites(tree, picked.writes))).toBe(true)
    const one = pick(tree, { shapeIds: ['box2'], goal: 'line-up' })
    expect(one.status, one.why).toBe('ok')
    expect(one.writes.map((w) => w.id)).toEqual(['box2'])
    expect(GOALS).toContain('line-up')
  })

  it('SRS-34 AC-23: a-lot changes at least as much as clearly, clearly as a-little', () => {
    for (const [goal, shapeIds] of Object.entries(CASES)) {
      const [little, clearly, lot] = Object.keys(AMOUNTS).map((amount) => Math.abs(Math.log(pick(goalScreen(), { shapeIds, goal, amount }).edit.ratio)))
      expect(clearly, goal).toBeGreaterThanOrEqual(little)
      expect(lot, goal).toBeGreaterThanOrEqual(clearly)
    }
  })

  it('SRS-34 AC-23: every value written is a value of the design', () => {
    const tree = goalScreen()
    const texts = [...values.textColours, ...values.surfaceColours]
    for (const [goal, shapeIds] of [...Object.entries(CASES), ['more-space', ['row']], ['bigger', ['box']], ['quieter', ['box']]]) {
      const { edits } = possibleEdits(tree, { shapeIds, goal }, values)
      expect(edits.length, goal).toBeGreaterThan(0)
      for (const e of edits) {
        const allowed = { gap: values.spacing, pad: values.spacing, children: values.spacing, fs: values.textSizes, fw: values.weights, fill: texts, size: values.heights.rectangle }
        expect(allowed[e.kind], e.kind).toContain(e.value)
      }
    }
    expect(values.spacing).toEqual(expect.arrayContaining([12, 16, 24]))
  })

  it('SRS-34 AC-23: an edit that adds a layout error or a warning is not taken; the next nearest is', () => {
    const tree = goalScreen()
    const best = pick(tree, { shapeIds: ['sub1'], goal: 'bigger', amount: 'a-lot' })
    const { edits } = possibleEdits(tree, { shapeIds: ['sub1'], goal: 'bigger', amount: 'a-lot' }, values)
    const nearest = [...edits].sort((a, b) => a.distance - b.distance)[0]
    // a lint that warns as soon as the nearest size is used
    const lint = (t) => ({ findings: findNode(t, 'sub1')?.fontSize === nearest.value ? [{ key: 'x', level: 'warning', excess: 1 }] : [] })
    const other = pick(tree, { shapeIds: ['sub1'], goal: 'bigger', amount: 'a-lot' }, { lint })
    expect(best.status).toBe('ok')
    expect(other.status).toBe('ok')
    expect(other.edit.value).not.toBe(nearest.value)
    expect(other.edit.distance).toBeGreaterThan(nearest.distance)
  })

  it('SRS-34 AC-23: nearest amount first, then best score, then smallest change', () => {
    const tree = goalScreen()
    const shapeIds = ['card1']
    const { edits } = possibleEdits(tree, { shapeIds, goal: 'more-space', amount: 'a-little' }, values)
    const near = Math.min(...edits.map((e) => e.distance))
    const quiet = () => ({ findings: [] })
    const picked = pick(tree, { shapeIds, goal: 'more-space', amount: 'a-little' }, { lint: quiet, layout: () => ({ issues: [] }) })
    const group = edits.filter((e) => e.distance - near <= 0.01)
    expect(picked.edit.distance).toBeLessThanOrEqual(near + 0.01)
    expect(picked.edit.change).toBe(Math.min(...group.map((e) => e.change)))
    // with a hint on one of them, the other one of the same distance wins
    if (group.length > 1) {
      const hinted = (t) => ({ findings: findNode(t, 'card1')[group[0].kind === 'gap' ? 'rowGap' : 'paddingTop'] === group[0].value ? [{ key: 'h', level: 'hint' }] : [] })
      expect(pick(tree, { shapeIds, goal: 'more-space', amount: 'a-little' }, { lint: hinted, layout: () => ({ issues: [] }) }).edit.kind).not.toBe(group[0].kind)
    }
  })

  it('SRS-34 AC-23: alike changes the repeated parts too, and leaves a protected one out', () => {
    const base = goalScreen()
    const same = mapTree(base, (n) => {
      if (n.id !== 'card2' && n.id !== 'card3') return n
      const [first] = base.children[0].children
      const y = n.id === 'card2' ? 240 : 480
      const move = (node) => ({ ...node, id: node.id.replace('1', n.id.at(-1)), y: node.y - first.y + y, children: node.children.map(move) })
      return { ...move(first), name: n.name }
    })
    const request = { shapeIds: ['title1'], goal: 'bigger', amount: 'a-little', alike: true }
    const picked = pick(same, request)
    expect(picked.writes.map((w) => w.id).sort()).toEqual(['title1', 'title2', 'title3'])
    expect(picked.edit.also).toBe(2)
    expect(new Set(picked.writes.map((w) => w.fs)).size).toBe(1)
    const protectedOne = mapTree(same, (n) => (n.id === 'title3' ? { ...n, tokens: ['fontSize'] } : n))
    expect(pick(protectedOne, request).writes.map((w) => w.id).sort()).toEqual(['title1', 'title2'])
    expect(pick(same, { ...request, alike: false }).writes).toHaveLength(1)
  })

  it('SRS-34 AC-23: nothing fits writes nothing and says why', () => {
    const tree = goalScreen()
    const locked = pick(tree, { shapeIds: ['title1'], goal: 'bigger' }, { locked: new Set(['title1']) })
    expect(locked).toMatchObject({ status: 'nothing', why: 'protected', writes: [] })
    const inLayout = pick(tree, { shapeIds: ['title1', 'sub1'], goal: 'more-space' })
    expect(inLayout).toMatchObject({ status: 'nothing', why: 'in-layout', container: 'Card 1', writes: [] })
    const one = pick(tree, { shapeIds: ['sub1'], goal: 'line-up' })
    expect(one).toMatchObject({ status: 'nothing', why: 'in-layout' })
    const flat = scr([rect('a', 16, 20, 100, 40), rect('b', 16, 76, 100, 40)])
    expect(pick(flat, { shapeIds: ['a', 'b'], goal: 'more-space' })).toMatchObject({ status: 'nothing', why: 'nothing-fits', writes: [] })
    expect(pick(flat, { shapeIds: ['zz'], goal: 'bigger' })).toMatchObject({ status: 'nothing', why: 'gone' })
    let t = 0
    expect(pick(tree, { shapeIds: ['card1'], goal: 'more-space' }, { budgetMs: 1, now: () => (t += 10) })).toMatchObject({ status: 'nothing', why: 'time' })
  })

  it('SRS-34 AC-23: at most 400 possible edits', () => {
    const many = scr(Array.from({ length: 150 }, (_, i) => rect(`r${i}`, 16, 20 + i * 4, 100, 10 + (i % 24), { fills: [solid(`#${(i * 4000 + 4096).toString(16).padStart(6, '0')}`)] })))
    const { edits } = possibleEdits(many, { shapeIds: many.children[0].children.map((c) => c.id), goal: 'bigger' }, designValues(many))
    expect(edits).toHaveLength(400)
  })

  it('SRS-34 AC-23: the result has at most 500 characters and lists no shapes', () => {
    const name = 'A very long name of a shape that goes on and on until it has eighty characters!!'
    const text = goalResultText({ status: 'applied', goal: 'bigger', amount: 'a-lot', change: { kind: 'fs', label: 'the font size', name, old: 16, value: 24, others: 0, also: 30 } })
    expect(text.length).toBeLessThanOrEqual(500)
    expect(text).toContain('16 to 24')
    expect(text).toContain('30 alike')
    expect(text).not.toContain(name)
    for (const why of ['in-layout', 'protected', 'not-better', 'changed', 'nothing-fits']) {
      const said = goalResultText({ status: 'unchanged', why, goal: 'bigger', amount: 'a-lot', name: name.repeat(9), container: name.repeat(9) })
      expect(said.length).toBeLessThanOrEqual(500)
      expect(said.startsWith('Nothing')).toBe(true)
    }
  })
})
