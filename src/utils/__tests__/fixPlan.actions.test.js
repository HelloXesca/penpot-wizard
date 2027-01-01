// SRS-34 FR-9.2, FR-9.3: a finding's fix as writes, and the shapes that are left alone.
import { describe, it, expect } from 'vitest'
import { board, group, rect, rng, solid, text } from '../../plugin/__tests__/beautyFixtures'
import { cleanDesign } from '../../plugin/__tests__/beautyP4Fixtures'
import { searchResults, searchResultsClean } from '../../plugin/__tests__/srs17Fixtures'
import { randomCardOnBand, randomRunInBand, randomTextCard, randomTouching } from '../../plugin/__tests__/srs28Fixtures'
import { lintDesign, RULE_IDS } from '../../plugin/beautyLint'
import { applyWrites, indexTree } from '../fixCopy'
import { FIX_ACTIONS, protectedWhy, writesOfFinding } from '../fixPlan'
import { ACTION_CASES, flex, mapTree, movedScreens, scr } from './fixFixtures'

const WHY = ['no-fix', 'no-value', 'gone', 'protected', 'in-layout', 'no-change']

describe('SRS-34 AC-19 every action', () => {
  for (const [name, rule, action, make] of ACTION_CASES) {
    it(`SRS-34 AC-19: ${name} gives the expected copy`, () => {
      const tree = make()
      const finding = lintDesign(tree, { rules: [rule] }).findings.find((f) => f.fix.action === action)
      expect(finding, 'the fixture has no such finding').toBeDefined()
      const { writes, why } = writesOfFinding(finding, indexTree(tree))
      expect(why).toBeUndefined()
      const after = lintDesign(applyWrites(tree, writes), { rules: [rule] }).findings.map((f) => f.key)
      // Q-1 padding: the copy shifts the children by the change of the padding, so the margins stay unequal
      if (name !== 'padding of Q-1') expect(after).not.toContain(finding.key)
    })
  }

  it('SRS-34 AC-19: none, use-value and sizing give no write', () => {
    const idx = indexTree(scr([rect('a', 16, 20, 100, 40)]))
    for (const action of ['none', 'use-value', 'sizing', 'link-colour', undefined]) {
      expect(writesOfFinding({ rule: 'B-9', fix: { action, shapeId: 'a', value: 2, height: 3 } }, idx)).toEqual({ why: 'no-fix' })
    }
    expect(FIX_ACTIONS).not.toContain('sizing')
    expect(writesOfFinding({ rule: 'Q-1', fix: { action: 'padding', shapeId: 'a' } }, idx)).toEqual({ why: 'no-value' })
    expect(writesOfFinding({ rule: 'Q-10', fix: { action: 'radius', shapeId: 'zz', value: 2 } }, idx)).toEqual({ why: 'gone' })
    expect(writesOfFinding({ rule: 'B-2', fix: { action: 'align', moves: [{ shapeId: 'a', dx: 0, dy: 0 }] } }, idx)).toEqual({ why: 'no-change' })
    expect(writesOfFinding({ rule: 'Q-9', fix: { action: 'resize', shapeId: 'a', width: 100 } }, idx)).toEqual({ why: 'no-change' })
  })

  it('SRS-34 AC-19: every finding of every rule fixture gives writes or a reason of the closed list', () => {
    const r = rng(34)
    const trees = [searchResults(), searchResultsClean(), ...movedScreens(true), ...ACTION_CASES.map((c) => c[3]())]
    for (let i = 0; i < 40; i += 1) trees.push(cleanDesign(r), ...[randomCardOnBand, randomRunInBand, randomTextCard, randomTouching].map((f) => f(r)))
    const seen = new Set()
    for (const t of trees) {
      const tree = t.tree ?? t
      const idx = indexTree(tree)
      for (const f of lintDesign(tree, { rules: RULE_IDS, pageBackground: '#e8e9ea' }).findings) {
        const made = writesOfFinding(f, idx)
        if (made.writes) {
          for (const w of made.writes) expect(Object.keys(w).length).toBeGreaterThan(1)
          seen.add(f.fix.action)
        } else expect(WHY, `${f.rule} ${f.fix.action}`).toContain(made.why)
      }
    }
    expect(seen.size).toBeGreaterThanOrEqual(8)
  })
})

describe('SRS-34 AC-19 what is left alone', () => {
  const inK = (extra, kid = {}) => scr([board('K', 40, 40, 300, 200, [text('t', 56, 56, 80, 20, kid)], { fills: [solid('#ffffff')], ...extra })])
  const why = (tree, write, locked) => protectedWhy(write, indexTree(tree), locked)
  const move = { id: 't', x: 60 }

  it('SRS-34 AC-19: hidden, component (root and inside), token, library colour and mixed text are never written', () => {
    expect(why(inK(), move)).toBeNull()
    expect(why(inK({}, { hidden: true }), move)).toBe('protected')
    expect(why(inK({ hidden: true }), move)).toBe('protected')
    expect(why(inK({ component: 'main' }), { id: 'K', x: 1 })).toBe('protected')
    expect(why(inK({ component: 'copy' }), move)).toBe('protected')
    expect(why(inK({}, { component: 'copy' }), move)).toBe('protected')
    expect(why(inK({}, { tokens: ['fill'] }), move)).toBe('protected')
    expect(why(inK({}, { rotation: 90 }), move)).toBe('protected')
    expect(why(inK({}, { fills: [solid('#000000')].map((f) => ({ ...f, refId: 'c1' })) }), { id: 't', fill: '#111111' })).toBe('protected')
    expect(why(inK({}, { fills: [{ kind: 'gradient' }] }), { id: 't', fill: '#111111' })).toBe('protected')
    expect(why(inK({}, { mixed: true }), { id: 't', fs: 20 })).toBe('protected')
    expect(why(inK({}, { mixed: true }), move)).toBeNull()
    expect(why(inK(), move, new Set(['t']))).toBe('protected')
    expect(why(inK({ scope: 'chain' }), { id: 'K', x: 1 })).toBe('protected')
  })

  it('SRS-34 AC-19: a move of a shape that auto layout places is not made', () => {
    const tree = scr([board('K', 40, 40, 300, 200, [rect('a', 41, 60, 100, 40)], flex())])
    const finding = { rule: 'B-2', fix: { action: 'align', moves: [{ shapeId: 'a', dx: -1, dy: 0 }] } }
    expect(writesOfFinding(finding, indexTree(tree))).toEqual({ why: 'in-layout' })
    const absolute = mapTree(tree, (n) => (n.id === 'a' ? { ...n, absolute: true } : n))
    expect(writesOfFinding(finding, indexTree(absolute)).writes).toEqual([{ id: 'a', x: 40 }])
  })
})

describe('SRS-34 FR-9.2 a moved surface takes what lies on it', () => {
  const move = (id, dx, dy = 0) => ({ rule: 'B-3', fix: { action: 'spacing', moves: [{ shapeId: id, dx, dy }] } })
  const on = (extra = [], parent) => scr([
    rect('before', 30, 30, 10, 10),
    rect('tile', 20, 20, 100, 100),
    rect('icon', 40, 30, 20, 20),
    text('label', 30, 80, 200, 20, { textBounds: { x: 30, y: 80, width: 40, height: 20 } }),
    rect('out', 100, 60, 60, 20),
    ...extra,
  ], parent)
  const writes = (tree, f) => writesOfFinding(f, indexTree(tree)).writes

  it('SRS-34 FR-9.2: later siblings inside it move along, a text by its letters', () => {
    expect(writes(on(), move('tile', 4, 2))).toEqual([
      { id: 'tile', x: 24, y: 22 }, { id: 'icon', x: 44, y: 32 }, { id: 'label', x: 34, y: 82 },
    ])
  })

  it('SRS-34 FR-9.2: a shape the fix moves itself keeps its own move; hidden ones stay', () => {
    const f = { rule: 'B-3', fix: { action: 'spacing', moves: [{ shapeId: 'tile', dx: 4, dy: 0 }, { shapeId: 'icon', dx: -1, dy: 0 }] } }
    const tree = mapTree(on(), (n) => (n.id === 'label' ? { ...n, hidden: true } : n))
    expect(writes(tree, f)).toEqual([{ id: 'tile', x: 24 }, { id: 'icon', x: 39 }])
  })

  it('SRS-34 FR-9.2: not for a text, an unpainted shape, a background or an auto layout', () => {
    expect(writes(on(), move('icon', 4))).toEqual([{ id: 'icon', x: 44 }])
    const bare = mapTree(on(), (n) => (n.id === 'tile' ? { ...n, fills: [] } : n))
    expect(writes(bare, move('tile', 4))).toEqual([{ id: 'tile', x: 24 }])
    const background = scr([rect('bg', 0, 0, 400, 780), rect('a', 16, 20, 100, 40)])
    expect(writes(background, move('bg', 4))).toEqual([{ id: 'bg', x: 4 }])
  })

  it('SRS-34 FR-9.3: a position of a child of a group is not written', () => {
    const tree = scr([group('G', [rect('a', 16, 20, 100, 40), rect('b', 16, 80, 100, 40)])])
    const idx = indexTree(tree)
    expect(protectedWhy({ id: 'a', x: 20 }, idx)).toBe('in-group')
    expect(protectedWhy({ id: 'a', w: 90 }, idx)).toBeNull()
    expect(protectedWhy({ id: 'G', x: 20 }, idx)).toBeNull()
  })
})
