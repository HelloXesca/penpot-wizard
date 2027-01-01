// SRS-34 FR-10: edits by goal.
import { describe, it, expect } from 'vitest'
import { board, findNode, page, rect, solid, text } from '../../plugin/__tests__/beautyFixtures'
import { applyWrites } from '../fixCopy'
import { damageOf, fadedOf, harmful } from '../fixGuard'
import { runAdjust } from '../fixRun'
import { ClientQueryType as T } from '../../types/types'
import { AMOUNTS, GOALS, designValues, goalResultText, pickEdit, possibleEdits, wentRightWay } from '../goalEdits'
import { flex, goalScreen, mapTree, scr } from './fixFixtures'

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
    for (const why of ['in-layout', 'protected', 'not-better', 'harm', 'in-group', 'changed', 'nothing-fits']) {
      const said = goalResultText({ status: 'unchanged', why, goal: 'bigger', amount: 'a-lot', name: name.repeat(9), container: name.repeat(9) })
      expect(said.length).toBeLessThanOrEqual(500)
      expect(said.startsWith('Nothing')).toBe(true)
    }
  })
})

describe('SRS-34 AC-23 shapes alike and several shapes', () => {
  const twins = (gapB) => {
    const card = (id, y, gap) => board(id, 20, y, 200, 100, [rect(`${id}a`, 30, y + 10, 100, 20), rect(`${id}b`, 30, y + 30 + gap, 100, 20)], flex({ rowGap: gap, paddingTop: 10, paddingLeft: 10 }))
    const holder = (id, y, gap) => board(`w${id}`, 20, y, 200, 100, [card(id, y, gap)])
    return scr([holder('k1', 20, 12), holder('k2', 140, gapB), board('k3', 20, 300, 200, 200, [rect('m', 30, 310, 100, 20)], flex({ rowGap: 24 })), board('k4', 20, 520, 200, 200, [rect('n', 30, 530, 100, 20)], flex({ rowGap: 16 }))])
  }

  it('SRS-34 AC-23: a twin with another old value is left alone', () => {
    const got = pick(twins(24), { shapeIds: ['k1'], goal: 'more-space', alike: true })
    expect(got.status).toBe('ok')
    expect(got.writes.map((w) => w.id)).not.toContain('k2')
    expect(pick(twins(12), { shapeIds: ['k1'], goal: 'more-space', alike: true }).writes.map((w) => w.id)).toContain('k2')
  })

  it('SRS-34 AC-23: more space between two small shapes that lie close: the gap asked for is no harm, all else is', () => {
    const tree = twins(12)
    const got = pick(tree, { shapeIds: ['k1'], goal: 'more-space' })
    expect(got.writes).toEqual([expect.objectContaining({ id: 'k1', gap: expect.any(Array) })])
    const damage = damageOf(tree, applyWrites(tree, got.writes), { targets: new Set(['k1']) })
    expect(damage.map((d) => `${d.kind} ${d.side}`)).toEqual(['apart gap k1b'])
    expect(harmful(damage, got.edit)).toEqual([])
    const other = [{ kind: 'apart', id: 'k1a', side: 'x k1b' }, { kind: 'apart', id: 'k1a', side: 'gap m' }, { kind: 'overlap', id: 'k1a', side: 'k1b' }, { kind: 'apart', id: 'k2a', side: 'gap k2b' }]
    expect(harmful(other, got.edit)).toEqual(other)
    // a shape outside the card, close under it, keeps its distance
    const near = twins(12)
    findNode(near, 'wk1').children.push(rect('below', 30, 124, 100, 10))
    findNode(near, 'wk1').height = 120
    const kept = pick(near, { shapeIds: ['k1'], goal: 'more-space' })
    if (kept.status === 'ok') expect(harmful(damageOf(near, applyWrites(near, kept.writes), { targets: new Set(kept.writes.map((w) => w.id)) }), kept.edit)).toEqual([])
  })

  it('SRS-34 AC-23: the check after writing keeps that gap too', async () => {
    let tree = twins(12)
    let next
    const send = async (type, payload) => {
      if (type === T.LINT_DESIGN) return { success: true, payload: { tree, pageBackground: '#ffffff', libraryColours: [], scope: { pageId: 'p1' } } }
      if (type === T.PLAN_WRITE) tree = next
      return { success: true, payload: { status: type === T.PLAN_WRITE ? 'written' : payload.keep ? 'kept' : 'back' } }
    }
    const result = await runAdjust({ shapeIds: ['k1'], goal: 'more-space', veto: (read, picked) => { next = applyWrites(read, picked.writes); return null } }, { send })
    expect(result.status, result.why).toBe('applied')
  })

  it('SRS-34 AC-23: a twin that would get weaker on its own background is left alone', () => {
    const card = (id, y, back) => board(id, 20, y, 200, 60, [text(`${id}t`, 30, y + 10, 100, 20, { fills: [solid('#777777')] })], { fills: [solid(back)] })
    const tree = scr([card('k1', 20, '#ffffff'), card('k2', 140, '#000000'), text('ink', 20, 300, 100, 20, { fontSize: 30, fills: [solid('#444444')] })])
    const got = pick(tree, { shapeIds: ['k1t'], goal: 'stronger', alike: true })
    expect(got.status).toBe('ok')
    expect(got.writes.map((w) => w.id)).toEqual(['k1t'])
  })

  it('SRS-34 AC-23: several shapes are all changed, and one that cannot be is named', () => {
    const tree = goalScreen()
    findNode(tree, 'body2').component = true
    const got = pick(tree, { shapeIds: ['sub1', 'body2', 'title3'], goal: 'bigger' })
    expect(got.status).toBe('ok')
    expect(got.writes.map((w) => w.id).sort()).toEqual(['sub1', 'title3'])
    expect(got.skipped).toEqual([{ name: 'body2', why: 'protected' }])
    const after = applyWrites(tree, got.writes)
    expect(wentRightWay(got.edit, 'bigger', tree, after)).toBe(true)
    expect(wentRightWay(got.edit, 'bigger', tree, applyWrites(tree, got.writes.slice(0, 1)))).toBe(false)
    const said = goalResultText({ status: 'applied', goal: 'bigger', amount: 'clearly', change: got.edit, skipped: got.skipped })
    expect(said).toContain('and 1 more')
    expect(said).toContain('Not changed: "body2"')
    expect(said.length).toBeLessThanOrEqual(500)
  })
})

describe('SRS-34 AC-23 several shapes: time, twins and groups', () => {
  const screen = (k, extra = []) => board(`s${k}`, 500 * k, 0, 400, 800, [
    // of different widths: of equal ones, the check takes back a change of some of them (`unlike`)
    ...Array.from({ length: 6 }, (_, i) => text(`t${k}-${i}`, 500 * k + 20, 20 + 40 * i, 200 + i, 20, { fontSize: 14 })),
    text(`h${k}`, 500 * k + 20, 300, 200, 30, { fontSize: 18 }), ...extra,
  ])

  it('SRS-34 AC-23: when the time is up the other shapes are named without being tried', () => {
    const tree = page(Array.from({ length: 10 }, (_, k) => screen(k)))
    let now = 0
    let lints = 0
    const lint = () => { lints += 1; now += 25; return { findings: [] } }
    const got = pick(tree, { shapeIds: ['t0-0', 't0-1', 't0-2', 't0-3', 't0-4'], goal: 'bigger' }, { lint, layout: () => ({ issues: [] }), now: () => now, budgetMs: 300 })
    expect(got.status).toBe('ok')
    expect(got.skipped.map((s) => s.why)).toContain('time')
    // the regions are scored once, then only the one an edit is in
    expect(lints).toBeLessThan(40)
  })

  it('SRS-34 AC-23: the region scores are not worked out again for each shape', () => {
    const tree = page(Array.from({ length: 10 }, (_, k) => screen(k)))
    let lints = 0
    const got = pick(tree, { shapeIds: ['t0-0', 't0-1', 't0-2'], goal: 'bigger' }, { lint: () => { lints += 1; return { findings: [] } }, layout: () => ({ issues: [] }) })
    expect(got.skipped).toEqual([])
    expect(lints).toBeLessThan(20)
  })

  it('SRS-34 AC-23: a shape already changed or asked for is not a twin', () => {
    const card = (id, y) => board(`w${id}`, 20, y, 200, 100, [board(id, 20, y, 200, 100, [rect(`${id}a`, 30, y + 10, 100, 20), rect(`${id}b`, 30, y + 38, 100, 20)], flex({ rowGap: 8, paddingTop: 10, paddingRight: 10, paddingBottom: 10, paddingLeft: 10 }))])
    const tree = scr([card('c1', 20), card('c2', 140), card('c3', 260),
      board('k', 20, 400, 200, 200, [rect('m', 30, 410, 100, 20)], flex({ rowGap: 12 })), board('l', 20, 620, 100, 100, [rect('o', 30, 630, 50, 20)], flex({ rowGap: 18 }))])
    const got = pick(tree, { shapeIds: ['c1', 'c2'], goal: 'more-space', alike: true })
    expect(got.status).toBe('ok')
    const gapOf = (id) => got.writes.filter((w) => w.id === id).map((w) => w.gap)
    expect(gapOf('c1')).toHaveLength(1)
    expect(gapOf('c3')).toEqual(gapOf('c1'))
    expect(got.writes.map((w) => w.id).sort()).toEqual(['c1', 'c2', 'c3'])
    const ids = got.edit.parts.flatMap((p) => p.ids)
    expect(ids).toEqual([...new Set(ids)])
    expect(got.edit.also).toBe(1)
  })

  it('SRS-34 AC-23: a padding twin must have the same value on each side that is written', () => {
    const card = (id, y, pads) => board(`w${id}`, 20, y, 200, 100, [board(id, 20, y, 200, 100, [rect(`${id}a`, 36, y + 16, 100, 20)], flex(pads))])
    const all = (v) => ({ paddingTop: v, paddingRight: v, paddingBottom: v, paddingLeft: v })
    const tree = scr([card('c1', 20, all(16)), card('c2', 140, { ...all(16), paddingTop: 8, paddingBottom: 24 }),
      board('k', 20, 400, 200, 200, [rect('m', 44, 424, 100, 20)], flex(all(24)))])
    const got = pick(tree, { shapeIds: ['c1'], goal: 'more-space', alike: true })
    expect(got.status).toBe('ok')
    expect(got.writes.map((w) => w.id)).toEqual(['c1'])
  })

  it('SRS-34 AC-23: a group and a shape inside it are not changed in one plan', () => {
    const inner = text('in', 20, 340, 100, 20, { fontSize: 14 })
    const g = { ...rect('g', 20, 340, 100, 20), type: 'group', fills: [], children: [inner] }
    const tree = page([screen(0, [{ ...g, height: 30 }]), screen(1, [{ ...g, id: 'g2', name: 'g2', x: 520, children: [{ ...inner, id: 'in2', x: 520 }, { ...inner, id: 'in3', x: 640 }] }])])
    const got = pick(tree, { shapeIds: ['g2', 'in2'], goal: 'bigger' })
    const ids = got.writes.map((w) => w.id)
    expect(ids.includes('g2') && ids.includes('in2')).toBe(false)
  })
})

describe('SRS-34 FR-11.3 a named edge', () => {
  it('SRS-34 AC-23: line-up with line left only offers the left line', () => {
    const tree = goalScreen()
    const all = possibleEdits(tree, { shapeIds: ['box', 'box2', 'box3'], goal: 'line-up' }, values).edits
    expect(new Set(all.map((e) => e.label)).size).toBeGreaterThan(1)
    const left = possibleEdits(tree, { shapeIds: ['box', 'box2', 'box3'], goal: 'line-up', line: 'left' }, values).edits
    expect(left.length).toBeGreaterThan(0)
    expect(new Set(left.map((e) => e.label))).toEqual(new Set(['left']))
    // one under the other: side by side, a common left edge would lay them on each other (`overlap`)
    const column = scr([rect('box', 40, 20, 100, 40), rect('box2', 60, 120, 100, 48), rect('box3', 80, 240, 80, 60)])
    const picked = pick(column, { shapeIds: ['box', 'box2', 'box3'], goal: 'line-up', line: 'left' })
    expect(picked.status === 'ok' ? picked.edit.label : 'none').toBe('left')
  })
})

describe('SRS-34 FR-10.3 no edit harms a shape on its surface', () => {
  it('SRS-34 FR-10.3: a text is not made so wide that it reaches its card edge', () => {
    const sized = (x, w) => scr([rect('card', 40, 100, 300, 120), text('t', x, 130, w, 20, { fontSize: 16, textBounds: { x, y: 130, width: w, height: 20 } }), text('ink', 40, 400, 100, 30, { fontSize: 24 })])
    expect(pick(sized(60, 100), { shapeIds: ['t'], goal: 'bigger' }).status).toBe('ok')
    expect(pick(sized(60, 250), { shapeIds: ['t'], goal: 'bigger' })).toMatchObject({ status: 'nothing', writes: [] })
  })
})

describe('SRS-34 FR-10.3 one list of harm for the plan and the check (AC-21, AC-23)', () => {
  const label = (id, y, fontSize, more = {}) => text(id, 20, y, 200, fontSize * 1.25, {
    fontSize, lineHeight: 1.25, growType: 'auto-height', fills: [solid('#111111')],
    textBounds: { x: 20, y, width: 80, height: fontSize * 1.25 }, ...more,
  })
  // sizes of the design the edit can take, far from the two lines
  const far = [17, 19, 24].map((s, i) => label(`s${s}`, 300 + i * 60, s))
  const screen = (...shapes) => page([board('S', 0, 0, 400, 800, [...shapes, ...far])])
  const bigger = (tree) => pick(tree, { shapeIds: ['name'], goal: 'bigger', amount: 'clearly' })

  it('SRS-34 AC-23: a text that would close in on the line under it takes the next size', () => {
    const got = bigger(screen(label('name', 20, 16), label('status', 45, 12)))
    expect(got.status, got.why).toBe('ok')
    expect(got.edit.value).toBe(17)
  })

  it('SRS-34 AC-23: a heading that would lie over what is under it is not made that big', () => {
    const tree = screen(label('name', 20, 16), rect('card', 20, 45, 200, 60, { fills: [solid('#dddddd')] }))
    const got = bigger(tree)
    const under = got.writes.length ? applyWrites(tree, got.writes) : tree
    const name = findNode(under, 'name')
    expect(name.y + name.height).toBeLessThanOrEqual(45)
    expect(got.edit?.value ?? 16).toBeLessThan(24)
  })

  it('SRS-34 AC-23: equal texts that are all asked for are changed together (FR-10.1)', () => {
    const tree = page([board('S', 0, 0, 400, 800, [...[20, 60, 100].map((y, i) => label(`t${i}`, y, 14)), ...far])])
    const got = pick(tree, { shapeIds: ['t0', 't1', 't2'], goal: 'bigger', amount: 'clearly' })
    expect(got.status, got.why).toBe('ok')
    expect(got.writes.map((w) => [w.id, w.fs])).toEqual([['t0', 19], ['t1', 19], ['t2', 19]])
    expect(goalResultText({ status: 'applied', change: got.edit })).toBe('Done: the font size of "t0" and 2 more, 14 to 19.')
    // two of three would be unlike the third: the check after writing would take it back
    expect(pick(tree, { shapeIds: ['t0', 't1'], goal: 'bigger', amount: 'clearly' }).status).toBe('nothing')
  })

  it('SRS-34 AC-21: no file of src/utils but fixGuard.js names kinds of harm', async () => {
    const fs = await import('node:fs')
    const dir = `${new URL(import.meta.url).pathname.replace(/__tests__\/[^/]*$/, '')}`
    const named = fs.readdirSync(dir).filter((f) => f.endsWith('.js') && f !== 'fixGuard.js')
      .filter((f) => /'bleed'|'outside',|'overlap',/.test(fs.readFileSync(dir + f, 'utf8')))
    expect(named).toEqual([])
  })
})

describe('SRS-34 FR-9.4 a text is cut when its lines do not fit its box (SRS-17 FR-7.1)', () => {
  // bounds as Penpot gives them: as tall as the letters, 1.3 x the size, not as a line
  const words = (id, y, fontSize, height, more = {}) => text(id, 20, y, 200, height, {
    fontSize, lineHeight: 1.2, growType: 'fixed', fills: [solid('#111111')],
    textBounds: { x: 20, y, width: 80, height: Math.round(13 * fontSize) / 10 }, ...more,
  })
  const screen = (fontSize, height, other, more) => page([board('S', 0, 0, 400, 800, [words('t', 20, fontSize, height, more), words('o', 400, other, 40)])])
  const bigger = (tree) => pick(tree, { shapeIds: ['t'], goal: 'bigger', amount: 'clearly' })

  it('SRS-34 AC-21: 9 px in a box of 11 is not made 12 px: its line would hang out by 3.4 px', () => {
    expect(bigger(screen(9, 11, 12)).status).toBe('nothing')
  })

  it('SRS-34 AC-23: 14 px in a box of 24 is made 20 px: its line of 24 fits, though the letters\' bounds are 26', () => {
    const got = bigger(screen(14, 24, 20))
    expect(got.status, got.why).toBe('ok')
    expect(got.writes).toMatchObject([{ id: 't', fs: 20 }])
    // sizes mixed in the text: the size of the first letter says nothing of the lines, so the bounds count
    expect(bigger(screen(14, 24, 20, { mixedLines: true })).status).toBe('nothing')
  })
})

describe('SRS-34 FR-9.4 a fault that is there already may not grow', () => {
  const t = (id, x, y, w, h, size) => text(id, x, y, w, h, {
    fontSize: size, lineHeight: 1.2, growType: 'fixed', textBounds: { x, y, width: 60, height: Math.round(13 * size) / 10 },
  })
  const screen = (...shapes) => page([board('S', 0, 0, 400, 800, shapes)])
  const changed = (tree, edit) => {
    const after = structuredClone(tree)
    edit((id) => findNode(after, id))
    return damageOf(tree, after).map((d) => d.kind)
  }
  const size = (get, id, to) => {
    const n = get(id)
    Object.assign(n.textBounds, { width: (n.textBounds.width * to) / n.fontSize, height: Math.round(13 * to) / 10 })
    n.fontSize = to
  }

  it.each([[9, 10, 12], [9, 12, 20], [20, 20, 28], [20, 28, 36]])('SRS-34 AC-21: %i px in a box of %i is not made %i', (from, height, to) => {
    // 9 in 10: 0.8 px hangs out before, 20 in 20: 4 px; in 12 and in 28 nothing does
    const tree = screen(t('a', 20, 20, 200, height, from), t('b', 20, 400, 200, 60, to))
    expect(pick(tree, { shapeIds: ['a'], goal: 'bigger', amount: 'clearly' }).status).toBe('nothing')
  })

  it('SRS-34 AC-21: lines wider than their box may not get wider, and a smaller size is welcome', () => {
    const tree = screen(t('a', 20, 20, 50, 40, 16))
    expect(changed(tree, (get) => size(get, 'a', 20))).toContain('cut')
    expect(changed(tree, (get) => size(get, 'a', 12))).not.toContain('cut')
  })

  it('SRS-34 AC-21: two that reach into each other may not do so further', () => {
    const tree = screen(rect('a', 20, 20, 100, 40), rect('b', 20, 50, 100, 40))
    expect(changed(tree, (get) => { get('a').height = 55 })).toContain('overlap')
    expect(changed(tree, (get) => { get('a').height = 35 })).not.toContain('overlap')
    // 10 px deep, and longer along the other is no deeper
    const along = screen(rect('a', 20, 20, 100, 40), rect('b', 20, 50, 200, 40))
    expect(changed(along, (get) => { get('a').width = 150 })).not.toContain('overlap')
  })

  it('SRS-34 AC-21: a text that already fails contrast may not be made harder to read', () => {
    const tree = screen(rect('card', 20, 20, 200, 100, { fills: [solid('#ffffff')] }), text('t', 40, 40, 100, 20, { fills: [solid('#888888')] }))
    const recolour = (id, colour) => (get) => { get(id).fills[0].color = colour }
    expect(changed(tree, recolour('card', '#dddddd'))).toContain('contrast')
    expect(changed(tree, recolour('card', '#f0f0f0'))).toContain('contrast')
    expect(changed(tree, recolour('t', '#555555'))).not.toContain('contrast')
    const after = applyWrites(tree, [{ id: 't', fill: '#aaaaaa' }])
    expect(damageOf(tree, after).map((d) => d.kind)).toContain('contrast')
    expect(damageOf(tree, after, { asked: new Set(['t']) })).toEqual([])
    // one that passes may not be made to fail, and may lose contrast while it still passes
    const fine = screen(rect('card', 20, 20, 200, 100, { fills: [solid('#ffffff')] }), text('t', 40, 40, 100, 20, { fills: [solid('#555555')] }))
    expect(changed(fine, recolour('card', '#999999'))).toContain('contrast')
    expect(changed(fine, recolour('card', '#eeeeee'))).not.toContain('contrast')
  })

  it('SRS-34 AC-21: what lies wholly on a shape may grow on it', () => {
    const tree = screen(rect('a', 20, 20, 300, 300), rect('b', 60, 60, 40, 40))
    expect(changed(tree, (get) => { get('b').height = 80 })).not.toContain('overlap')
  })

  it('SRS-34 AC-21: an uneven row may not get more uneven, and may get even', () => {
    const row = (...xs) => screen(...xs.map((x, i) => rect(`r${i}`, x, 20, 40, 40)))
    const tree = row(20, 80, 143) // steps 60 and 63: almost even
    expect(changed(tree, (get) => { get('r2').x = 160 })).toContain('uneven')
    expect(changed(tree, (get) => { get('r2').x = 140 })).not.toContain('uneven')
    // steps 60 and 90 are no fault to grow
    expect(changed(row(20, 80, 170), (get) => { get('r2').x = 220 })).not.toContain('uneven')
  })
})

describe('SRS-34 FR-10.7 AC-29 quieter and stronger make nothing disappear', () => {
  // colours for the pick to choose from: white, near white, grey and near black
  const design = ['#f5f5f5', '#999999', '#333333'].map((f, i) => rect(`s${i}`, 300 + i * 30, 300, 24, 24, { fills: [solid(f)] }))
  const screen = (...shapes) => page([board('S', 0, 0, 400, 400, [...shapes, ...design], { fills: [solid('#ffffff')] })])
  const card = (fill, more = {}) => rect('card', 40, 40, 240, 160, { fills: [solid(fill)], ...more })
  const ask = (tree, id, goal, amount = 'clearly') => pickEdit(tree, { shapeIds: [id], goal, amount }, { lintOptions: { rules: [], pageBackground: '#eeeeee' }, budgetMs: Infinity, now: () => 0 })
  const seen = (tree, got) => (got.status === 'ok' ? fadedOf(tree, applyWrites(tree, got.writes), { pageBackground: '#eeeeee' }) : [])

  it.each(['a-little', 'clearly', 'a-lot'])('SRS-34 AC-29: a grey card on a white board, quieter %s, is not turned white', (amount) => {
    const tree = screen(card('#dddddd'))
    const got = ask(tree, 'card', 'quieter', amount)
    expect(seen(tree, got)).toEqual([])
    expect(got.writes.map((w) => w.fill)).not.toContain('#ffffff')
    expect(got.refusedBy?.faded ?? 1).toBeGreaterThan(0)
  })

  it('SRS-34 AC-29: a border or a shadow that can be seen lets the card take the colour behind it', () => {
    for (const more of [{ strokes: [{ color: '#999999', opacity: 1, width: 1 }] }, { shadows: [{ type: 'drop-shadow', color: '#000000', opacity: 0.2 }] }]) {
      expect(ask(screen(card('#dddddd', more)), 'card', 'quieter').writes).toEqual([{ id: 'card', fill: '#ffffff' }])
    }
    // a border of the colour behind shows nothing
    const got = ask(screen(card('#dddddd', { strokes: [{ color: '#ffffff', opacity: 1, width: 1 }] })), 'card', 'quieter')
    expect(got.writes.map((w) => w.fill)).not.toContain('#ffffff')
  })

  it.each([['quieter', '#dddddd', '#ffffff'], ['stronger', '#dddddd', '#999999']])('SRS-34 AC-29: %s does not swallow a shape that lies on the card', (goal, from, tile) => {
    const on = rect('tile', 60, 60, 60, 60, { fills: [solid(tile)] })
    const tree = screen(card(from), on)
    const got = ask(tree, 'card', goal)
    expect(seen(tree, got)).toEqual([])
    expect(got.writes.map((w) => w.fill)).not.toContain(tile)
  })

  it('SRS-34 AC-29: also a shape of another top board over the card', () => {
    const tree = page([
      board('A', 0, 0, 400, 400, [card('#dddddd'), ...design], { fills: [solid('#333333')] }),
      board('B', 50, 50, 100, 100, [rect('tile', 60, 60, 60, 60, { fills: [solid('#999999')] })], { fills: [] }),
    ])
    const got = ask(tree, 'card', 'stronger')
    expect(seen(tree, got)).toEqual([])
    expect(got.writes.map((w) => w.fill)).not.toContain('#999999')
  })

  it('SRS-34 AC-29: a card on a drawn path is not turned into its colour', () => {
    const path = { ...rect('under', 0, 0, 400, 260, { fills: [solid('#ffffff')] }), type: 'path' }
    const tree = page([board('S', 0, 0, 400, 400, [path, card('#dddddd'), ...design], { fills: [solid('#333333')] })])
    const got = ask(tree, 'card', 'quieter')
    expect(got.writes.map((w) => w.fill)).not.toContain('#ffffff')
    expect(got.status).toBe('ok')
  })

  it('SRS-34 AC-29: a border or a shadow that cannot be seen shows nothing', () => {
    const faint = ask(screen(card('#dddddd', { strokes: [{ color: '#fcfcfc', opacity: 1, width: 1 }] })), 'card', 'quieter')
    expect(faint.writes.map((w) => w.fill)).not.toContain('#ffffff')
    // a dark card with a shadow on a nearly black board may not take the board's colour
    const shadows = [{ type: 'drop-shadow', opacity: 0.3 }]
    const dark = page([board('S', 0, 0, 400, 400, [card('#333333', { shadows }), ...['#090d1c', '#999999'].map((f, i) => rect(`s${i}`, 300 + i * 30, 300, 24, 24, { fills: [solid(f)] }))], { fills: [solid('#090d1c')] })])
    expect(ask(dark, 'card', 'quieter').writes.map((w) => w.fill)).not.toContain('#090d1c')
    // on an off-white board the shadow shows, and the card may take a colour close to it
    const light = page([board('S', 0, 0, 400, 400, [card('#dddddd', { shadows }), ...design], { fills: [solid('#f5f5f5')] })])
    expect(ask(light, 'card', 'quieter').writes).toEqual([{ id: 'card', fill: '#f5f5f5' }])
  })

  it('SRS-34 AC-29: a text asked for stays within the contrast rule, and one that fails is not made worse', () => {
    const others = ['#eeeeee', '#bbbbbb', '#555555'].map((f, i) => text(`x${i}`, 40, 100 + i * 30, 80, 20, { fills: [solid(f)] }))
    const of = (colour) => screen(text('t', 40, 40, 120, 20, { fills: [solid(colour)] }), ...others)
    const fine = ask(of('#222222'), 't', 'quieter')
    expect(fine.writes).toEqual([{ id: 't', fill: '#555555' }])
    // #888888 on white already fails (3.54 : 1): nothing is offered, and the agent takes over
    expect(ask(of('#888888'), 't', 'quieter')).toMatchObject({ status: 'nothing', why: 'nothing-fits' })
  })

  it('SRS-34 AC-29: a lighter weight does not take a text under the rule', () => {
    // 19 px: large only while bold, so 3.54 : 1 passes at 700 and fails at 400
    const tree = screen(text('t', 40, 40, 120, 24, { fontSize: 19, fontWeight: 700, fills: [solid('#888888')] }), text('w', 40, 100, 80, 20, { fontWeight: 400 }))
    expect(ask(tree, 't', 'quieter')).toMatchObject({ status: 'nothing' })
  })
})
