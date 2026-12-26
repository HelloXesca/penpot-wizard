// @covers SRS-24 AC-10
// @covers SRS-24 AC-11
// @covers SRS-24 AC-12
// SRS-24 FR-4.2 to FR-4.6: the pure functions of the impact question. The seeded test of highFirst runs 500 lists
// (seeds 1..500): evidence, not proof; specs/lean/srs24/Srs24/Impact.lean proves it for one group.
import { describe, it, expect } from 'vitest'
import { readImpact, impactSubject, impactQuestion, impactPlan, highFirst } from '@/utils/judgeImpact'
import { FOLLOW_UP_SET } from '@/assets/judgeQuestions'
import { rng } from '@/plugin/__tests__/beautyFixtures'

const score = (s, confidence = 0.9) => ({ type: 'score', score: s, confidence })
let n = 0
const f = (rule, unit, over = {}) => ({
  key: `k${(n += 1)}`, rule, level: 'warning', excess: 1, measured: {}, shapes: [], owner: { id: unit, name: unit, role: 'card', path: ['Home', unit] }, ...over,
})
const plan = (findings, over = {}) => impactPlan({ findings }, { opinionAsked: true, ...over })

describe('SRS-24 AC-10 reading an impact', () => {
  it('SRS-24 AC-10 FR-4.4: 1.49, 1.5, 2.49 and 2.5 read the nearest level, whatever the confidence', () => {
    for (const c of [0.02, 0.99]) {
      expect([1.49, 1.5, 2.49, 2.5].map((s) => readImpact(score(s, c)))).toEqual(['low', 'medium', 'medium', 'high'])
    }
    expect([0, 3].map((s) => readImpact(score(s)))).toEqual(['low', 'high'])
  })

  it('SRS-24 AC-10 FR-4.4: without a valid answer it is not judged', () => {
    const bad = [null, undefined, { type: 'noul', p: 0.9 }, { type: 'refusal' }, score(3.1), score(-0.1), score(NaN), score(Infinity), score('3'), score(null)]
    for (const a of bad) expect(readImpact(a)).toBeNull()
  })

  it('SRS-24 AC-10 FR-4.3: B-4, Q-9, B-10T, a stale finding and one without owner are never asked', () => {
    for (const rule of ['B-4', 'Q-9', 'B-10T', 'J:clash', 'Z-1']) expect(impactSubject(f(rule, 'u'))).toBeNull()
    expect(impactSubject(f('B-3', 'u', { stale: true }))).toBeNull()
    expect(impactSubject(f('B-3', ''))).toBeNull()
    expect(impactSubject(f('B-3', 'u', { owner: null }))).toBeNull()
  })

  it('SRS-24 AC-10 FR-4.2: a variant of Appendix A is its own subject, and question names are unique', () => {
    expect(impactSubject(f('B-5', 'u', { measured: { cpl: 90 } }))).toEqual({ id: 'B-5/cpl', rule: 'B-5', variant: 'cpl', name: 'impact_b5_cpl' })
    expect(impactSubject(f('B-5', 'u'))).toEqual({ id: 'B-5', rule: 'B-5', variant: null, name: 'impact_b5' })
    const measured = [{}, { cpl: 90 }, { lineHeight: 1 }, { colours: 9 }, { grid: 8 }, { sizes: [1, 2] }, { kind: 'centre' }]
    const names = new Map()
    for (const rule of Object.keys(FOLLOW_UP_SET.impact.problems).filter((id) => !id.includes('/'))) {
      for (const m of measured) {
        const s = impactSubject(f(rule, 'u', { measured: m }))
        names.set(s.id, s.name)
        expect(impactQuestion(s).instructions).toContain(FOLLOW_UP_SET.impact.problems[s.id])
      }
    }
    expect([...names.keys()].sort()).toEqual(Object.keys(FOLLOW_UP_SET.impact.problems).sort())
    expect(new Set(names.values()).size).toBe(names.size)
    for (const name of names.values()) expect(name).toMatch(/^impact_[a-z0-9_]+$/)
  })
})

describe('SRS-24 AC-11 which units and questions', () => {
  it('SRS-24 AC-11 FR-4.2: at most 4 subjects per unit, warnings first, then the larger excess', () => {
    const findings = [
      f('B-1', 'u', { level: 'hint', excess: 9 }), f('B-2', 'u', { excess: 1 }), f('B-3', 'u', { excess: 3 }),
      f('B-11', 'u', { excess: 2 }), f('Q-4', 'u', { excess: 0.5 }), f('Q-5', 'u', { excess: 0.1 }), f('B-3', 'u', { excess: 7 }),
    ]
    const p = plan(findings, { checkUnitIds: ['u'] })
    const asked = p.byUnit.get('u')
    expect(asked.map((s) => s.id)).toEqual(['B-3', 'B-11', 'B-2', 'Q-4'])
    expect(asked[0].findings).toEqual([findings[2], findings[6]])
    expect(p.added).toEqual([])
  })

  it('SRS-24 AC-11 FR-4.3: at most 2 added units, for Warnings only, the larger excess first, none with a check', () => {
    const findings = [
      f('B-3', 'a', { excess: 1 }), f('B-3', 'b', { excess: 5 }), f('B-3', 'c', { excess: 3 }),
      f('B-10', 'chk', { excess: 9 }), f('B-1', 'hintOnly', { level: 'hint', excess: 99 }), f('B-4', 'contrast', { excess: 99 }),
    ]
    const p = plan(findings, { checkUnitIds: ['chk'] })
    expect(p.added.map((u) => u.unitId)).toEqual(['b', 'c'])
    expect(p.added[0]).toEqual({ unitId: 'b', name: 'b', role: 'card', path: ['Home', 'b'], level: 'warning', excess: 5 })
    expect([...p.byUnit.keys()]).toEqual(['chk', 'b', 'c'])
  })

  it('SRS-24 AC-11 FR-4.3: no added unit without an Opinion question, and nothing when impact is off', () => {
    const findings = [f('B-3', 'a'), f('B-3', 'chk')]
    const p = plan(findings, { checkUnitIds: ['chk'], opinionAsked: false })
    expect(p.added).toEqual([])
    expect([...p.byUnit.keys()]).toEqual(['chk'])
    expect(plan(findings, { checkUnitIds: ['chk'], enabled: false })).toEqual({ byUnit: new Map(), added: [] })
    expect(impactPlan(null, { opinionAsked: true })).toEqual({ byUnit: new Map(), added: [] })
  })
})

describe('SRS-24 AC-12 High first, within a group', () => {
  const group = (x) => x.group
  const high = (x) => x.high
  it('SRS-24 AC-12 FR-4.6: same items, groups stay in their slots, High only moves up', () => {
    for (let seed = 1; seed <= 500; seed += 1) {
      const rand = rng(seed)
      const items = Array.from({ length: Math.floor(rand() * 12) }, (_, id) => ({ id, group: Math.floor(rand() * 3), high: rand() < 0.25 }))
      const out = highFirst(items, group, high)
      expect([...out].sort((a, b) => a.id - b.id)).toEqual(items)
      expect(out.map(group)).toEqual(items.map(group))
      for (let g = 0; g < 3; g += 1) {
        const before = items.filter((x) => x.group === g)
        const after = out.filter((x) => x.group === g)
        expect(after.filter(high)).toEqual(before.filter(high))
        expect(after.filter((x) => !x.high)).toEqual(before.filter((x) => !x.high))
        expect(after.findLastIndex(high)).toBeLessThan(after.filter(high).length)
      }
      for (const x of items.filter(high)) expect(out.indexOf(x)).toBeLessThanOrEqual(items.indexOf(x))
      if (!items.some(high)) expect(out).toBe(items)
    }
  })
})
