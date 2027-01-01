// SRS-26 R-4 "Could be a component".
import { describe, it, expect } from 'vitest'
import { lintDesign } from '../../beautyLint'
import { board, page, rect, text } from '../../__tests__/beautyFixtures'
import { card, mainOf, of, run } from '../../__tests__/beautyParts35'
import { buildSurfaceView } from '../../../utils/surfaceTree'

const none = { mains: [] }
const three = (over = {}) => [0, 1, 2].map((i) => card(`c${i}`, 16, 16 + i * 60, over))

describe('SRS-26 R-4', () => {
  it('AC-7: three alike in one screen are one finding of 3 parts; two are none', () => {
    const [f] = of(run(three(), none), 'R-4')
    expect(f).toMatchObject({ level: 'hint', message: 'These 3 parts are alike and could be one component', measured: { parts: 3 } })
    expect(f.shapes.map((s) => s.id)).toEqual(['c0', 'c1', 'c2'])
    expect(of(run(three().slice(0, 2), none), 'R-4')).toEqual([])
  })

  it('AC-7: three in three screens are none, and an instance among them does not count', () => {
    const screens = three().map((c, i) => board(`s${i}`, i * 900, 0, 800, 800, [c]))
    expect(of(lintDesign(page(screens), { rules: ['R-4'], reuse: {} }), 'R-4')).toEqual([])
    const [a, b] = three()
    expect(of(run([a, b, card('c2', 16, 200, { extra: { component: 'copy' } })], none), 'R-4')).toEqual([])
  })

  it('AC-8: parts that are strong look-alikes give R-3 and no R-4', () => {
    const r = run(three())
    expect(of(r, 'R-3')).toHaveLength(3)
    expect(of(r, 'R-4')).toEqual([])
  })

  it('AC-8 (FR-1.7): with a B-11 finding on the same parts R-4 is held back, and B-11 is reported', () => {
    const cards = [16, 76, 136].map((y, i) => card(`c${i + 1}`, 16, y))
    cards[2].children[1] = text('c3t', 56, 148, 60, 20, { characters: 'Buy', charCount: 3 })
    const r = lintDesign(page([board('screen', 0, 0, 800, 800, cards)]), { rules: ['B-11', 'R-4'], reuse: none })
    expect(of(r, 'B-11').length).toBeGreaterThan(0)
    expect(of(r, 'R-4')).toEqual([])
  })

  it('AC-8 (FR-1.7): the lint and the Diagnosis flag name the same parts', () => {
    const parts = [0, 1, 2].map((i) => board(`g${i}`, 16, 16 + i * 60, 120, 40, [text(`t${i}`, 24, 26 + i * 60, 60, 20), rect(`r${i}`, 90, 26 + i * 60, 16, 16)]))
    const node = (n) => ({ ...n, box: { x: n.x, y: n.y, width: n.width, height: n.height }, children: n.children?.map(node) })
    const view = buildSurfaceView({ geometry: true, pages: [{ id: 'page', children: [node(board('screen', 0, 0, 800, 800, parts))] }] })
    const flagged = [...view.flags].filter(([, f]) => f.includes('could-be-component')).map(([id]) => id).sort()
    expect(of(run(parts, none), 'R-4')[0].shapes.map((s) => s.id).sort()).toEqual(flagged)
    expect(flagged).toHaveLength(3)
  })
})

describe('SRS-26 R-4 and weak matches', () => {
  it('AC-8 (FR-1.2 No look-alike): parts that are weak look-alikes give R-3 Hints and no R-4', () => {
    const r = run(three({ w: 128 }))
    expect(of(r, 'R-3').map((f) => f.level)).toEqual([])
    const weak = run(three({ fill: '#000000' }), { mains: [{ ...mainOf(card('c0')), id: 'x' }] })
    expect(of(weak, 'R-3').length).toBeGreaterThan(0)
    expect(of(weak, 'R-4')).toEqual([])
  })
})
