import { describe, it, expect } from 'vitest'
import { lintDesign } from '../beautyLint'
import { isSubsequence } from '../beautyRules/q7IncompleteRepeats'
import { board, ellipse, group, page, path, rect, solid, text } from './beautyFixtures'
import { copyOf } from './beautyP4Fixtures'
import { shiftTree } from './srs17Fixtures'

const q7 = (tree) => lintDesign(tree, { rules: ['Q-7'] })
const scr = (children, extra) => page([board('S', 0, 0, 400, 800, children, { name: 'Home', ...extra })])
const part = (id, type, x, y) => {
  if (type === 'text') return text(id, x, y, 80, 16)
  if (type === 'ellipse') return ellipse(id, x, y, 24, 24)
  if (type === 'board') return board(id, x, y, 60, 20, [], { fills: [solid('#dddddd')] })
  return rect(id, x, y, 24, 24)
}
const K = (id, x, y, types, extra = {}, w = 200, h = 160) =>
  board(id, x, y, w, h, types.map((t, i) => part(`${id}p${i}`, t, x + 16, y + 12 + i * 28)), { name: id.toUpperCase(), fills: [solid('#f2f2f2')], ...extra })
const FULL = ['rectangle', 'text', 'text', 'text', 'board']
const SHORT = ['rectangle', 'text', 'text']
const base = () => scr([K('k1', 16, 20, FULL), K('k2', 16, 200, SHORT)])
const ids = (r) => r.findings.map((f) => f.shapes[0].id)

describe('SRS-17 AC-3 Q-7 incomplete repeats', () => {
  it('SRS-17 FR-8.1 isSubsequence', () => {
    expect(isSubsequence(SHORT, FULL)).toBe(true)
    expect(isSubsequence(['text', 'board', 'text'], FULL)).toBe(false)
    expect(isSubsequence([], FULL)).toBe(true)
    expect(isSubsequence(FULL, SHORT)).toBe(false)
    expect(isSubsequence(FULL, FULL)).toBe(true)
  })

  it('SRS-17 AC-3 SRS-17 FR-8.2: a repeat with two parts fewer is a hint on the smaller one, with the message', () => {
    const r = q7(base())
    expect(r.findings).toHaveLength(1)
    const f = r.findings[0]
    expect(f.level).toBe('hint')
    expect(f.shapes.map((s) => s.id)).toEqual(['k2'])
    expect(f.owner.id).toBe('S')
    expect(f.container).toBeUndefined()
    expect(f.message).toBe('"K2" has 3 parts where "K1" has 5; the space for the rest is empty')
    expect(f.measured).toEqual({ kind: 'repeat', parts: 3, of: 5, missing: 2, like: { id: 'k1', name: 'K1' } })
    expect(f.limit).toBe(2)
    expect(f.fix).toEqual({ action: 'none', text: 'Add the missing parts, or fit "K2" to its content' })
  })

  it('SRS-17 AC-3 SRS-17 FR-8.1: near cases on each side of each limit', () => {
    expect(q7(scr([K('k1', 16, 20, FULL.slice(0, 4)), K('k2', 16, 200, SHORT)])).findings).toEqual([])
    expect(ids(q7(scr([K('k1', 16, 20, FULL), K('k2', 16, 200, SHORT, {}, 202)])))).toEqual(['k2'])
    expect(q7(scr([K('k1', 16, 20, FULL), K('k2', 16, 200, SHORT, {}, 202.25)])).findings).toEqual([])
    expect(ids(q7(scr([K('k1', 16, 20, FULL), K('k2', 16, 200, SHORT, {}, 200, 158)])))).toEqual(['k2'])
    expect(q7(scr([K('k1', 16, 20, FULL), K('k2', 16, 200, SHORT, {}, 200, 157.75)])).findings).toEqual([])
  })

  it('SRS-17 FR-8.1: not a subsequence, another type, equal sequences, unframed boxes', () => {
    const k2 = (types) => q7(scr([K('k1', 16, 20, FULL), K('k2', 16, 200, types)])).findings
    expect(k2(['text', 'board', 'text'])).toEqual([])
    expect(k2(['ellipse', 'text', 'text'])).toEqual([])
    expect(k2(FULL)).toEqual([])
    const bare = { fills: [], opaque: false }
    expect(q7(scr([K('k1', 16, 20, FULL, bare), K('k2', 16, 200, SHORT, bare)])).findings).toEqual([])
    expect(q7(scr([K('k1', 16, 20, FULL, bare), K('k2', 16, 200, SHORT)])).findings).toEqual([])
  })

  it('SRS-17 AC-3 SRS-17 FR-8.2: fitting the box to its content, or adding the parts, makes the hint go away', () => {
    expect(q7(scr([K('k1', 16, 20, FULL), K('k2', 16, 200, SHORT, {}, 200, 120)])).findings).toEqual([])
    expect(q7(scr([K('k1', 16, 20, FULL), K('k2', 16, 200, FULL)])).findings).toEqual([])
  })

  it('SRS-17 FR-8.3: component copies with the same main are not compared; the parent owns the hint', () => {
    const a = copyOf(K('k1', 16, 20, FULL), '-a', { componentId: 'c' })
    const same = copyOf(K('k2', 16, 200, SHORT), '-b', { componentId: 'c' })
    expect(q7(scr([a, same])).findings).toEqual([])
    const diff = copyOf(K('k2', 16, 200, SHORT), '-b', { componentId: 'd' })
    expect(ids(q7(scr([a, diff])))).toEqual(['k2-b'])
    const grp = group('grp', [K('k1', 16, 20, FULL), K('k2', 16, 200, SHORT)], { name: 'List' })
    expect(q7(scr([grp, rect('x', 300, 20, 20, 20)])).findings[0].owner.id).toBe('grp')
  })

  it('SRS-17 FR-8.2: one hint per short box, against the repeat with the most parts', () => {
    const one = q7(scr([K('k1', 16, 20, FULL), K('k2', 16, 200, SHORT), K('k3', 16, 380, [...FULL, 'text'])])).findings
    expect(one).toHaveLength(1)
    expect(one[0].message).toBe('"K2" has 3 parts where "K3" has 6; the space for the rest is empty')
    const two = q7(scr([K('k1', 16, 20, FULL), K('k2', 16, 200, SHORT), K('k3', 16, 380, ['rectangle', 'text'])]))
    expect(ids(two).sort()).toEqual(['k2', 'k3'])
  })

  it('SRS-17 NFR-3: a tie between two repeats with the same number of parts goes by position, not sibling order', () => {
    const mk = () => [K('k1', 16, 20, FULL), K('k3', 216, 20, FULL), K('k2', 16, 200, SHORT)]
    const a = q7(scr(mk())).findings
    const b = q7(scr(mk().reverse())).findings
    expect(a).toHaveLength(1)
    expect(a[0].measured.like.id).toBe('k1')
    expect([b[0].key, b[0].message]).toEqual([a[0].key, a[0].message])
  })

  it('SRS-17 FR-8.1 SRS-17 FR-1.2: screens on the page and icons are not compared', () => {
    const tree = page([
      board('S1', 0, 0, 400, 800, FULL.map((t, i) => part(`a${i}`, t, 16, 12 + i * 28)), { name: 'One' }),
      board('S2', 500, 0, 400, 800, SHORT.map((t, i) => part(`b${i}`, t, 516, 12 + i * 28)), { name: 'Two' }),
    ])
    expect(q7(tree).findings).toEqual([])
    const ic = (id, n, x) => board(id, x, 20, 24, 24, Array.from({ length: n }, (_, i) => path(`${id}${i}`, x + 2, 22 + i * 4, 10, 2)), { name: id, fills: [solid('#eeeeee')] })
    expect(q7(scr([ic('i1', 3, 16), ic('i2', 1, 100)])).findings).toEqual([])
  })

  it('SRS-17 AC-3 SRS-17 NFR-4 SRS-17 NFR-3: translation and the order of the two change nothing', () => {
    const a = q7(base()).findings[0]
    const s = q7(shiftTree(base(), 137.25, -48.5)).findings[0]
    expect([s.key, s.message]).toEqual([a.key, a.message])
    const sw = q7(scr([K('k2', 16, 200, SHORT), K('k1', 16, 20, FULL)])).findings[0]
    expect([sw.key, sw.message]).toEqual([a.key, a.message])
    expect(q7(base())).toEqual(q7(base()))
    expect(q7(JSON.parse(JSON.stringify(base())))).toEqual(q7(base()))
  })
})
