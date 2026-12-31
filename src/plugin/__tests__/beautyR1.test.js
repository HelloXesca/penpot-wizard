// SRS-26 R-1 "Colour not linked".
import { describe, it, expect } from 'vitest'
import { lintDesign } from '../beautyLint'
import { effectOf, LINT_EFFECTS } from '../../assets/findingTexts'
import { FOLLOW_UP_SET } from '../../assets/judgeQuestions'
import { board, mapTree, page, rect, solid, text } from './beautyFixtures'

const RED = '#d92d20'
const lib = (id, extra = {}) => ({ type: 'colour', id, libraryId: 'acme', libraryName: 'Acme DS', local: false, name: 'Danger / Red', color: RED, opacity: 1, ...extra })
const own = lib('own', { libraryId: 'me', libraryName: 'this file', local: true })
const token = { type: 'token', id: 't', libraryId: 'me', libraryName: 'this file', local: true, name: 'color.danger', color: RED, opacity: 1 }
const fill = (extra = {}, o) => solid(RED.toUpperCase(), o, extra)
const box = (id, extra = {}) => rect(id, 0, 0, 100, 40, { fills: [fill()], ...extra })

const run = (nodes, { colours = [lib('c')], tokens = [] } = {}) =>
  lintDesign(page(nodes), { rules: ['R-1', 'B-9'], reuse: { colours, tokens } })
const r1 = (nodes, o) => run(nodes, o).findings.filter((f) => f.rule === 'R-1')

describe('SRS-26 R-1', () => {
  it('AC-7: an unlinked fill with the hex of a library colour is found', () => {
    const [f] = r1([box('a')])
    expect(f).toMatchObject({ level: 'warning', shapes: [{ id: 'a' }], measured: { property: 'fill', index: 0, color: RED }, asset: { id: 'c', libraryId: 'acme' } })
  })

  it('AC-7: opacity 0.011 apart is not; 0.01 apart is', () => {
    expect(r1([box('a', { fills: [fill({}, 0.989)] })])).toEqual([])
    expect(r1([box('a', { fills: [fill({}, 0.99)] })])).toHaveLength(1)
  })

  it('AC-7: a linked fill, a fill with a token, a hidden layer, a layer inside a copy, a gradient and a mixed text are not reported', () => {
    const nodes = [
      box('linked', { fills: [{ kind: 'solid', color: RED, opacity: 1, refId: 'x' }] }),
      box('token', { tokens: ['fill'] }),
      box('hidden', { hidden: true }),
      board('copy', 0, 0, 200, 200, [box('inner')], { component: 'copy', fills: [] }),
      box('gradient', { fills: [{ kind: 'gradient' }] }),
      text('mixed', 0, 100, 40, 20, { mixed: true, fills: [fill()] }),
    ]
    const r = run(nodes)
    expect(r.findings.filter((f) => f.rule === 'R-1')).toEqual([])
    expect(r.skipped.reuseNotChecked).toBe(2)
  })

  it('AC-7: a stroke is found with its index, and a token on the stroke colour hides it', () => {
    const stroke = { color: RED, opacity: 1, width: 1, i: 2 }
    const [f] = r1([box('a', { fills: [], strokes: [stroke] })])
    expect(f.measured).toMatchObject({ property: 'stroke', index: 2 })
    expect(r1([box('a', { fills: [], strokes: [stroke], tokens: ['strokeColor'] })])).toEqual([])
    expect(r1([box('a', { fills: [], strokes: [{ ...stroke, refId: 'r' }] })])).toEqual([])
  })

  it('AC-7: two library colours with one value: this file is the asset, the other is in choices', () => {
    const [f] = r1([box('a')], { colours: [own, lib('c')] })
    expect(f.asset.id).toBe('own')
    expect(f.asset.choices.map((c) => c.id)).toEqual(['c'])
  })

  it('AC-7: a token and a library colour give one pick without choices, by what the page uses more', () => {
    const [library] = r1([box('a'), box('l', { fills: [{ kind: 'solid', color: '#000000', opacity: 1, refId: 'z' }] })], { tokens: [token] })
    expect(library.asset).toMatchObject({ type: 'colour', id: 'c' })
    expect(library.asset.choices).toBeUndefined()
    const [tok] = r1([box('a'), box('t', { fills: [], tokens: ['fill'] })], { tokens: [token] })
    expect(tok.asset).toMatchObject({ type: 'token', id: 't' })
    expect(r1([box('a')], { colours: [], tokens: [token] })[0].asset.type).toBe('token')
  })

  it('AC-7 (FR-2.2): the key changes with the value and with the property', () => {
    const key = (node, colours) => r1([node], { colours })[0].key
    const a = key(box('a'))
    expect(key(box('a', { fills: [{ kind: 'solid', color: '#000000', opacity: 1 }] }), [lib('k', { color: '#000000' })])).not.toBe(a)
    expect(key(box('a', { fills: [], strokes: [{ color: RED, opacity: 1, width: 1, i: 0 }] }))).not.toBe(a)
    expect(key(box('a'))).toBe(a)
  })

  it('AC-7 (FR-2.3): the message names the asset with its library', () => {
    expect(r1([box('a')])[0].message).toBe('#D92D20 is the same as Danger / Red (Acme DS) but is not linked to it')
    expect(r1([box('a')], { colours: [], tokens: [token] })[0].message).toBe('#D92D20 is the same as token color.danger but is not linked to it')
  })

  it('AC-7 (FR-2.5): its effect has at most 90 characters and it is never asked for its impact', () => {
    expect(effectOf({ rule: 'R-1' })).toBe('When the library colour changes, this layer keeps the old one.')
    expect(LINT_EFFECTS['R-1'].length).toBeLessThanOrEqual(90)
    expect(FOLLOW_UP_SET.impact.never).toContain('R-1')
  })

  it('AC-8: exactly equal gives R-1 and no B-9; 1 step apart gives B-9 and no R-1', () => {
    const nodes = (b) => [board('S', 0, 0, 400, 400, [box('a'), box('b', { x: 120, fills: [{ kind: 'solid', color: b, opacity: 1 }] })], { fills: [] })]
    const exact = run(nodes(RED), { colours: [lib('c')] }).findings
    expect(exact.map((f) => f.rule)).toEqual(['R-1', 'R-1'])
    const near = run(nodes('#da2d20'), { colours: [lib('c')] }).findings.filter((f) => f.rule === 'R-1')
    expect(near.map((f) => f.shapes[0].id)).toEqual(['a'])
    const withLib = lintDesign(page(nodes('#da2d20')), { rules: ['R-1', 'B-9'], reuse: { colours: [lib('c')], tokens: [] }, libraryColours: [{ id: 'c', name: 'Red', color: RED }] })
    expect(withLib.findings.filter((f) => f.rule === 'B-9')).toHaveLength(1)
  })

  it('AC-5 (FR-1.6): 400 R-1 and 10 B-4 Warnings: all 10 B-4 are listed, R-1 come after them, 300 of them, reuseCapped', () => {
    const many = Array.from({ length: 400 }, (_, i) => box(`r${i}`, { x: (i % 20) * 120, y: Math.floor(i / 20) * 60 }))
    const low = Array.from({ length: 10 }, (_, i) => text(`low${i}`, 3000, i * 40, 80, 20, { fills: [solid('#cccccc')], characters: 'Faint' }))
    const tree = mapTree(page([board('S', 0, 0, 5000, 4000, [...many, ...low], { fills: [solid('#ffffff')] })]), (n) => n)
    const r = lintDesign(tree, { rules: ['R-1', 'B-4'], reuse: { colours: [lib('c')], tokens: [] } })
    expect(r.findings.filter((f) => f.rule === 'B-4')).toHaveLength(10)
    expect(r.findings.slice(0, 10).map((f) => f.rule)).toEqual(Array(10).fill('B-4'))
    expect(r.findings.filter((f) => f.rule === 'R-1')).toHaveLength(300)
    expect(r.reuseCapped).toBe(true)
    expect(r.dropped).toBe(100)
  })
})
