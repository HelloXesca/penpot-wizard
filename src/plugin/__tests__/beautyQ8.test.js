import { describe, it, expect } from 'vitest'
import { lintDesign } from '../beautyLint'
import { clusters } from '../beautyRules/quality'
import { board, page, rect, solid, text } from './beautyFixtures'
import { bare } from './beautyP4Fixtures'
import { applyQFix, shiftTree } from './srs17Fixtures'

const q8 = (tree) => lintDesign(tree, { rules: ['Q-8'] })
const R = (id, x, y, w = 100, h = 40) => rect(id, x, y, w, h)
// a filled board with two rects, pl and pt in from the left and the top
const K = (id, x, y, pl, pt, extra = {}, w = 200, h = 120) =>
  board(id, x, y, w, h, [R(`${id}a`, x + pl, y + pt, 100, 30), R(`${id}b`, x + pl, y + pt + 40, 80, 30)], { name: id, fills: [solid('#f2f2f2')], ...extra })
const big = (kids) => page([board('S', 0, 0, 800, 800, kids, { name: 'Home' })])
const three = () => big([K('k1', 40, 40, 16, 16), K('k2', 280, 40, 16, 16), K('k3', 520, 40, 24, 16)])

describe('SRS-17 AC-3 Q-8 card paddings', () => {
  it('SRS-17 AC-3 SRS-17 FR-9.2: cards with left paddings 16, 16 and 24 px are a hint, with the message and the fix', () => {
    const r = q8(three())
    expect(r.findings).toHaveLength(1)
    const f = r.findings[0]
    expect(f.level).toBe('hint')
    expect(f.owner.id).toBe('S')
    expect(f.container.id).toBe('S')
    expect(f.shapes.map((s) => s.id)).toEqual(['k3'])
    expect(f.message).toBe('Cards in "Home" use left paddings 16 and 24 px')
    expect(f.measured).toEqual({ kind: 'paddings', side: 'left', k: 2, paddings: [16, 24], target: 16, cards: 3 })
    expect(f.fix.text).toBe('Use 16 px inside every card')
    expect(f.fix.moves).toEqual([{ shapeId: 'k3a', dx: -8, dy: 0 }, { shapeId: 'k3b', dx: -8, dy: 0 }])
  })

  it('SRS-17 AC-3 SRS-17 FR-9.2: near cases on each side of the limit', () => {
    const n = (p) => q8(big([K('k1', 40, 40, 16, 16), K('k2', 280, 40, p, 16)])).findings.length
    expect(n(18)).toBe(0)
    expect(n(18.25)).toBe(1)
  })

  it('SRS-17 AC-3 SRS-17 FR-9.2: left and top paddings are judged apart', () => {
    const f = q8(big([K('k1', 40, 40, 16, 16), K('k2', 280, 40, 24, 12)])).findings
    expect(f.map((x) => x.message).sort()).toEqual(['Cards in "Home" use left paddings 16 and 24 px', 'Cards in "Home" use top paddings 12 and 16 px'])
    const top = f.find((x) => x.measured.side === 'top')
    expect(top.measured.target).toBe(16)
    expect(top.fix.moves).toEqual([{ shapeId: 'k2a', dx: 0, dy: 4 }, { shapeId: 'k2b', dx: 0, dy: 4 }])
    const left = f.find((x) => x.measured.side === 'left')
    expect(left.measured.target).toBe(24)
  })

  it('SRS-17 FR-9.3: the most used padding wins; a tie goes to the topmost card', () => {
    const f = q8(big([K('k1', 40, 240, 16, 16), K('k2', 280, 40, 24, 16)])).findings
    expect(f).toHaveLength(1)
    expect(f[0].measured.target).toBe(24)
    expect(f[0].shapes.map((s) => s.id)).toEqual(['k1'])
  })

  it('SRS-17 AC-3 SRS-17 FR-9.3: applying the fix leaves no Q-8 finding', () => {
    const t1 = three()
    expect(q8(applyQFix(t1, q8(t1).findings[0].fix)).findings).toEqual([])
    let t2 = big([K('k1', 40, 40, 16, 16), K('k2', 280, 40, 24, 12)])
    for (let i = 0; i < 2; i += 1) {
      const f = q8(t2).findings[0]
      expect(f).toBeTruthy()
      t2 = applyQFix(t2, f.fix)
    }
    expect(q8(t2).findings).toEqual([])
  })

  it('SRS-17 FR-9.1: a control-sized card (a pill with two texts) is not compared with the cards', () => {
    const pill = board('pill', 40, 300, 160, 36, [text('pd', 50, 309, 52, 18), text('pt', 110, 309, 60, 18)], { name: 'Time pill', fills: [solid('#e8f0fe')] })
    expect(q8(big([K('k1', 40, 40, 16, 16), K('k2', 280, 40, 16, 16), pill])).findings).toEqual([])
    expect(q8(big([K('k1', 40, 40, 16, 16), K('k2', 280, 40, 6, 6, {}, 200, 80)])).findings).toEqual([])
    expect(q8(big([K('k1', 40, 40, 16, 16), K('k2', 280, 40, 6, 6, {}, 200, 80.25)])).findings).toHaveLength(2)
    expect(q8(big([K('k1', 40, 40, 16, 16), K('k2', 40, 300, 6, 6, {}, 481, 80)])).findings).toHaveLength(2)
  })

  it('SRS-17 FR-9.1: unframed cards, centred content and far insets give no padding', () => {
    expect(q8(big([K('k1', 40, 40, 16, 16), K('k2', 280, 40, 24, 16, { fills: [], opaque: false })])).findings).toEqual([])
    expect(q8(big([K('k1', 40, 40, 16, 16), K('k2', 280, 40, 16, 28, { layout: 'flex', dir: 'column', justifyContent: 'center' })])).findings).toEqual([])
    expect(q8(big([K('k1', 40, 40, 16, 16), K('k2', 280, 40, 50, 16)])).findings).toHaveLength(1)
    expect(q8(big([K('k1', 40, 40, 16, 16), K('k2', 280, 40, 50.25, 16)])).findings).toEqual([])
    expect(q8(big([K('k1', 40, 40, 16, 16), K('k2', 280, 40, 0, 0)])).findings).toEqual([])
  })

  it('SRS-17 FR-9.1: cards at any depth of the screen are compared', () => {
    const sec = bare('sec', 0, 200, 800, 620, [K('k2', 40, 240, 24, 16), R('x', 40, 700, 700, 100)], { name: 'Section' })
    const f = q8(big([K('k1', 40, 40, 16, 16), sec])).findings
    expect(f).toHaveLength(1)
    expect(f[0].shapes.map((s) => s.id)).toEqual(['k2'])
    expect(f[0].owner.id).toBe('S')
    const two = page([
      board('S1', 0, 0, 400, 800, [K('a1', 20, 40, 16, 16), K('a2', 20, 240, 16, 16)], { name: 'One' }),
      board('S2', 500, 0, 400, 800, [K('b1', 520, 40, 24, 16), K('b2', 520, 240, 24, 16)], { name: 'Two' }),
    ])
    expect(q8(two).findings).toEqual([])
  })

  it('SRS-17 FR-1.4: a flex card off the target gets no move', () => {
    const f = q8(big([K('k1', 40, 40, 16, 16), K('k1b', 40, 240, 16, 16), K('k2', 280, 40, 24, 16, { layout: 'flex', dir: 'column', paddingLeft: 24 })])).findings
    expect(f).toHaveLength(1)
    expect(f[0].shapes.map((s) => s.id)).toEqual(['k2'])
    expect(f[0].fix.action).toBe('padding')
    expect(f[0].fix.value).toBe(16)
    expect(f[0].fix.moves).toBeUndefined()
    expect(f[0].fix.shapeId).toBe('k2')
  })

  it('SRS-17 AC-3 SRS-17 NFR-4: translation changes nothing', () => {
    const a = q8(three()).findings[0]
    const b = q8(shiftTree(three(), 137.25, -48.5)).findings[0]
    expect([b.key, b.message]).toEqual([a.key, a.message])
  })

  it('SRS-17 FR-9.2 uses Margins.clusters', () => {
    expect(clusters([16, 16, 24], 2)).toHaveLength(2)
    expect(clusters([16, 18], 2)).toHaveLength(1)
  })
})
