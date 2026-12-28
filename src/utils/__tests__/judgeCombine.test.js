// @covers SRS-16 AC-7
// SRS-16 FR-7.1 to FR-7.5, FR-6.4, FR-9.9: which findings get a question, how each answer is read
// and how the result combines with the maths. Findings are hand-written in the shape of the real
// lint; the last describe runs the real lint to guard the measured-based variant test.
import { describe, it, expect } from 'vitest'
import { checkFor, readCheck, readChoice, flaggedMeasurements, hasQuestion, asked, combine, toAgent, mathsOf, judgeOfVerdict, readNoul, agreeChoice, weakAgreeChoice } from '@/utils/judgeCombine'
import { QUESTION_SET } from '@/assets/judgeQuestions'
import { lintDesign } from '@/plugin/beautyLint'
import { board, page, text } from '@/plugin/__tests__/beautyFixtures'
import { bare, image, filled } from '@/plugin/__tests__/beautyP4Fixtures'

const owner = (id = 'u1') => ({ id, name: 'Unit ' + id, role: 'card', path: ['Home', id] })
const F = (rule, measured = {}, extra = {}) => ({ rule, level: 'hint', owner: owner(), measured, excess: 0.5, key: 'k' + rule, shapes: [], ...extra })
const MEAS = {
  'B-10': { axis: 'x', offset: 2 },
  'B-7': { axis: 'x', side: 'left' },
  'B-5': { sizes: [22, 24], ratio: 1.09, step: 1.15 },
  'B-6': { gap: 3 },
  'B-8': { hues: [10, 200] },
  'B-9': { colours: 9, radii: 2, sizes: 3, paddings: 4 },
}
const check = (id) => QUESTION_SET.checks.find((c) => c.id === id)
const noul = (p) => ({ type: 'noul', p })
const choice = (value, confidence = 0.9) => ({ type: 'choice', value, confidence })
const judge = (rule, ans, f = F(rule, MEAS[rule]), companion) => readCheck(checkFor(f), ans, f, companion)
const outcome = (f, j) => combine(mathsOf(f), asked(f.rule, j, f))

describe('SRS-16 AC-7 each row of the FR-7.2 table', () => {
  const rows = [
    ['aligned', 'B-10', 'yes'], ['levels_apart', 'B-5', 'yes'], ['grouping', 'B-6', 'yes'], ['one_set', 'B-9', 'yes'],
    ['colour_clash', 'B-8', 'flags'],
  ]
  for (const [id, rule, yes] of rows) {
    it(`SRS-16 AC-7 ${id} (${rule}): a confident yes and no`, () => {
      const f = F(rule, MEAS[rule])
      expect(checkFor(f).id).toBe(id)
      const yesOutcome = yes === 'yes' ? 'probablyIntended' : 'confirmed'
      const noOutcome = yes === 'yes' ? 'confirmed' : 'probablyIntended'
      expect(outcome(f, judge(rule, noul(0.95), f))).toBe(yesOutcome)
      expect(outcome(f, judge(rule, noul(0.05), f))).toBe(noOutcome)
    })
    it(`SRS-16 AC-7 ${id} (${rule}): p = 0.5 and no answer are maths only (FR-7.4)`, () => {
      const f = F(rule, MEAS[rule])
      expect(outcome(f, judge(rule, noul(0.5), f))).toBe('mathsOnly')
      expect(outcome(f, judge(rule, null, f))).toBe('mathsOnly')
      expect(outcome(f, judge(rule, undefined, f))).toBe('mathsOnly')
    })
  }
  it('SRS-16 AC-7 the aligned row: yes is probably intended, no confirms', () => {
    const f = F('B-10', MEAS['B-10'])
    expect(outcome(f, judge('B-10', noul(0.9), f))).toBe('probablyIntended')
    expect(outcome(f, judge('B-10', noul(0.1), f))).toBe('confirmed')
  })
})

describe('SRS-16 AC-7 balance', () => {
  const side = (s) => F('B-7', { axis: 'x', side: s })
  const opts = ['balanced', 'heavy_left', 'heavy_right', 'heavy_top', 'heavy_bottom']
  for (const [s, flagged] of [['left', 'heavy_left'], ['top', 'heavy_top']]) {
    it(`SRS-16 AC-7 a ${s} finding: only balanced and ${flagged} decide`, () => {
      const f = side(s)
      for (const o of opts) {
        const expected = o === 'balanced' ? 'fine' : o === flagged ? 'flags' : 'unsure'
        expect(readCheck(check('balance'), choice(o), f)).toBe(expected)
      }
    })
  }
  it('SRS-16 AC-7 one question per unit for an x and a y finding, each read on its own side', () => {
    const x = F('B-7', { axis: 'x', side: 'left' }, { key: 'kx' })
    const y = F('B-7', { axis: 'y', side: 'top' }, { key: 'ky' })
    const r = flaggedMeasurements({ findings: [x, y] })
    expect(r.units).toHaveLength(1)
    expect(r.units[0].checks).toHaveLength(1)
    const [c] = r.units[0].checks
    expect(c.findings).toEqual([x, y])
    const ans = choice('heavy_left')
    expect(outcome(x, readCheck(check('balance'), ans, x))).toBe('confirmed')
    expect(outcome(y, readCheck(check('balance'), ans, y))).toBe('mathsOnly')
  })
  it('SRS-16 AC-7 a finding with no side is unsure unless balanced', () => {
    const f = F('B-7', {})
    expect(readCheck(check('balance'), choice('heavy_left'), f)).toBe('unsure')
    expect(readCheck(check('balance'), choice('balanced'), f)).toBe('fine')
    expect(outcome(f, readCheck(check('balance'), choice('balanced'), f))).toBe('probablyIntended')
  })
})

describe('SRS-16 AC-7 choice reading (FR-6.4, FR-9.9)', () => {
  const q = check('balance')
  it('SRS-16 AC-7 confidence 0.79 is unsure and 0.8 counts', () => {
    expect(readChoice(choice('heavy_left', 0.79), q)).toBe('unsure')
    expect(readChoice(choice('heavy_left', 0.8), q)).toBe('heavy_left')
    expect(readChoice(choice('heavy_left', NaN), q)).toBe('unsure')
    expect(readChoice(choice('heavy_left', 1.5), q)).toBe('unsure')
  })
  it('SRS-16 AC-7 other, unknown keys and a wrong shape are unsure', () => {
    expect(readChoice(choice('other'), q)).toBe('unsure')
    for (const k of ['heavy_middle', '__proto__', 'toString', 'constructor', '', 5, null]) expect(readChoice(choice(k), q)).toBe('unsure')
    expect(readChoice(null, q)).toBe('unsure')
    expect(readChoice(undefined, q)).toBe('unsure')
    expect(readChoice({ type: 'noul', p: 0.9 }, q)).toBe('unsure')
  })
  it('SRS-16 AC-7 the companion counts only as a confident yes; undefined is ignored', () => {
    expect(readChoice(choice('heavy_left'), q, noul(0.9))).toBe('heavy_left')
    expect(readChoice(choice('heavy_left'), q, noul(0.5))).toBe('unsure')
    expect(readChoice(choice('heavy_left'), q, noul(0.1))).toBe('unsure')
    expect(readChoice(choice('heavy_left'), q, null)).toBe('unsure')
    expect(readChoice(choice('heavy_left'), q, undefined)).toBe('heavy_left')
  })
})

describe('SRS-16 AC-7 asked only when flagged and only with a question', () => {
  it('SRS-16 AC-7 FR-7.1 no B-7 finding means no balance check; garbage gives no units', () => {
    const r = flaggedMeasurements({ findings: [F('B-6', MEAS['B-6'])] })
    expect(r.units[0].checks.map((c) => c.id)).toEqual(['grouping'])
    for (const x of [{ findings: [] }, null, undefined, {}, { findings: 'x' }, 5, 'x']) expect(flaggedMeasurements(x)).toEqual({ units: [] })
  })
  it('SRS-16 AC-7 FR-7.3 B-1 to B-4, B-11, B-10T and Q-1 to Q-10 are never asked', () => {
    const ids = ['B-1', 'B-2', 'B-3', 'B-4', 'B-11', 'B-10T', ...Array.from({ length: 10 }, (_, i) => `Q-${i + 1}`), 'X-1']
    const findings = ids.map((r) => F(r, MEAS[r] ?? {}))
    expect(flaggedMeasurements({ findings })).toEqual({ units: [] })
    for (const f of findings) {
      expect(hasQuestion(f.rule)).toBe(false)
      expect(hasQuestion(f.rule, f)).toBe(false)
      expect(checkFor(f)).toBeNull()
      expect(asked(f.rule, 'flags', f)).toBe('notAsked')
    }
    for (const bad of [undefined, null, 5, {}]) expect(hasQuestion(bad)).toBe(false)
  })
  it('SRS-16 AC-7 hasQuestion is false when the finding is of another rule', () => {
    expect(hasQuestion('B-6', F('B-7', MEAS['B-7']))).toBe(false)
  })
  it('SRS-16 AC-7 hasQuestion is true for B-5 to B-10 without a finding', () => {
    for (const r of ['B-5', 'B-6', 'B-7', 'B-8', 'B-9', 'B-10']) expect(hasQuestion(r)).toBe(true)
  })
  it('SRS-16 AC-7 B-9 variants: counts are asked, the others are not', () => {
    for (const m of [{ colours: 9, radii: 2, sizes: 3, paddings: 4 }, { strokes: 2 }]) expect(checkFor(F('B-9', m))?.id).toBe('one_set')
    for (const m of [{ colours: ['#111111', '#121212'], uses: [3, 1], maxChannelDiff: 1 }, { values: [8, 9], uses: [4, 1] }, { value: 13, grid: 4 }, { sizes: [16, 18] }, { strokes: [1, 2] }, {}]) expect(checkFor(F('B-9', m))).toBeNull()
  })
  it('SRS-16 AC-7 B-5 variants: only sizes too close are asked', () => {
    expect(checkFor(F('B-5', { sizes: [22, 24], ratio: 1.09, step: 1.15 }))?.id).toBe('levels_apart')
    for (const m of [{ sizes: [10, 12, 14], spread: 0.2, scale: 1.25 }, { cpl: 120, lines: 4 }, { lineHeight: 1, lines: 3 }, {}]) expect(checkFor(F('B-5', m))).toBeNull()
  })
  it('SRS-16 AC-7 stale findings are left out, and a unit with only stale ones is gone', () => {
    const live = F('B-6', MEAS['B-6'], { owner: owner('a') })
    const stale = F('B-6', MEAS['B-6'], { owner: owner('b'), stale: true })
    const r = flaggedMeasurements({ findings: [stale, live] })
    expect(r.units.map((u) => u.unitId)).toEqual(['a'])
    expect(flaggedMeasurements({ findings: [stale] })).toEqual({ units: [] })
  })
  it('SRS-16 AC-7 FR-7.5 a rule that did not run gives no check and no throw', () => {
    expect(() => flaggedMeasurements({ findings: [F('B-9', { colours: 9 })] })).not.toThrow()
    expect(flaggedMeasurements({ findings: [F('B-9', { colours: 9 })] }).units[0].checks.map((c) => c.rule)).toEqual(['B-9'])
  })
  it('SRS-16 AC-7 a finding with no owner id is left out', () => {
    expect(flaggedMeasurements({ findings: [F('B-6', {}, { owner: { id: '' } }), F('B-6', {}, { owner: undefined })] })).toEqual({ units: [] })
  })
})

describe('SRS-16 AC-7 grouping and order', () => {
  it('SRS-16 AC-7 FR-3.5 warnings first, then larger excess, ties in input order; checks in table order', () => {
    const hint = (id, ex) => F('B-10', MEAS['B-10'], { owner: owner(id), excess: ex })
    const findings = [
      hint('h1', 0.9),
      F('B-6', MEAS['B-6'], { owner: owner('w'), level: 'warning', excess: 0.2 }),
      hint('h2', 0.9),
      hint('h3', 1.4),
      F('B-6', MEAS['B-6'], { owner: owner('h3'), excess: 0.1 }),
    ]
    const r = flaggedMeasurements({ findings })
    expect(r.units.map((u) => u.unitId)).toEqual(['w', 'h3', 'h1', 'h2'])
    expect(r.units[0].level).toBe('warning')
    expect(r.units[1].excess).toBe(1.4)
    expect(r.units[1].checks.map((c) => c.id)).toEqual(['aligned', 'grouping'])
  })
  it('SRS-16 AC-7 a unit is a warning when any kept finding is, and its excess is the largest', () => {
    const r = flaggedMeasurements({ findings: [F('B-10', {}, { excess: 0.3 }), F('B-6', {}, { level: 'warning', excess: 2 }), F('B-6', {}, { excess: 0.1 })] })
    expect(r.units[0]).toMatchObject({ unitId: 'u1', level: 'warning', excess: 2 })
    expect(r.units[0].checks.find((c) => c.id === 'grouping').findings).toHaveLength(2)
  })
  it('SRS-16 AC-7 a non-finite excess counts as 0, and the input is not changed', () => {
    const findings = Object.freeze([Object.freeze(F('B-6', {}, { excess: NaN }))])
    const r = flaggedMeasurements(Object.freeze({ findings }))
    expect(r.units[0].excess).toBe(0)
    expect(r.units[0].checks[0].findings[0]).toBe(findings[0])
  })
})

describe('SRS-16 AC-7 contract with the real lint', () => {
  const lint = (tree, rule) => lintDesign(tree, { rules: [rule] }).findings
  it('SRS-16 AC-7 a real B-5 "22 and 24 px" finding is levels_apart', () => {
    const tree = page([bare('S', 0, 0, 800, 600, [22, 24].map((fs, i) => text(`t${i}`, 20, 20 + i * 40, 200, 30, { fontSize: fs })), { name: 'Home' })])
    const f = lint(tree, 'B-5')
    expect(f).toHaveLength(1)
    expect(checkFor(f[0])?.id).toBe('levels_apart')
  })
  it('SRS-16 AC-7 a real B-7 finding is balance, with a side that is a key of sides', () => {
    const tree = page([board('B', 0, 0, 300, 200, [image('a', 86, 95, 16, 10), image('b', 145, 95, 10, 10)], { name: 'Hero' })])
    const f = lint(tree, 'B-7')
    expect(f).toHaveLength(1)
    expect(checkFor(f[0])?.id).toBe('balance')
    expect(Object.keys(check('balance').sides)).toContain(f[0].measured.side)
  })
  it('SRS-16 AC-7 a real B-9 "too many values" finding is one_set, a near-duplicate colour is not', () => {
    const hex = (i) => '#' + [(40 + i * 25) % 256, (200 - i * 20 + 256) % 256, (90 + i * 37) % 256].map((v) => v.toString(16).padStart(2, '0')).join('')
    const kids = Array.from({ length: 7 }, (_, i) => filled(`f${i}`, i * 110, 0, 100, 100, hex(i)))
    const many = lint(page([bare('S', 0, 0, 1400, 800, [bare('Card', 0, 0, 500, 500, kids, { name: 'Card' })], { name: 'Home' })]), 'B-9')
    const manyF = many.filter((f) => f.message.includes('the usual limit'))
    expect(manyF).toHaveLength(1)
    expect(checkFor(manyF[0])?.id).toBe('one_set')
    const near = lint(page([bare('S', 0, 0, 1400, 800, [filled('a', 0, 0, 100, 100, '#0b4f8a'), filled('b', 120, 0, 100, 100, '#0d518c'), filled('c', 240, 0, 100, 100, '#0b4f8a')], { name: 'Home' })]), 'B-9')
    expect(near.length).toBeGreaterThan(0)
    for (const f of near) expect(checkFor(f)).toBeNull()
  })
})

describe('SRS-16 AC-7 invalid input', () => {
  it('SRS-16 AC-7 judgeOfVerdict, combine and toAgent throw TypeError on a bad enum; mathsOf normalises', () => {
    expect(() => judgeOfVerdict('yes', 'maybe')).toThrow(TypeError)
    expect(() => combine('bad', 'flags')).toThrow(TypeError)
    expect(() => toAgent(true, true, 'bad', 'nothing')).toThrow(TypeError)
    expect(() => toAgent(true, true, 'hint', 'bad')).toThrow(TypeError)
    expect(mathsOf({ level: 'weird' })).toBe('warning')
    expect(mathsOf(null)).toBe('warning')
    expect(mathsOf({ level: 'hint' })).toBe('hint')
    expect(combine('hint', undefined)).toBe('mathsOnly')
    expect(readNoul({ type: 'score', p: 0.9 })).toBe('unsure')
  })
})

describe('SRS-24 AC-5, AC-27 two readings of a choice (FR-2.4)', () => {
  const q = QUESTION_SET.firstLook.findings.find((f) => f.id === 'main_action')
  const c = (value, confidence) => ({ type: 'choice', value, confidence, probabilities: {} })
  it.each([
    ['both 0.8', c('one_clear', 0.8), c('one_clear', 0.8), 'one_clear'],
    ['one sure', c('one_clear', 0.8), c('one_clear', 0.3), 'one_clear'],
    ['one sure, second', c('one_clear', 0.3), c('one_clear', 0.8), 'one_clear'],
    ['one sure, one without', c('one_clear', 0.8), c('one_clear', null), 'one_clear'],
    ['both 0.79', c('one_clear', 0.79), c('one_clear', 0.79), null],
    ['different', c('one_clear', 0.9), c('several_compete', 0.9), null],
    ['other twice', c('other', 0.9), c('other', 0.9), null],
    ['no option', c('nope', 0.9), c('nope', 0.9), null],
    ['inherited name', c('toString', 0.9), c('toString', 0.9), null],
    ['one missing', c('one_clear', 0.9), null, null],
    ['not a choice', { type: 'noul', p: 0.9 }, { type: 'noul', p: 0.9 }, null],
    ['confidence over 1', c('one_clear', 1.2), c('one_clear', 1.2), null],
  ])('SRS-24 AC-27: %s', (_name, a, b, want) => {
    expect(agreeChoice(a, b, q)).toBe(want)
  })
})

describe('SRS-24 AC-33 two readings that agree without being sure (FR-9.8)', () => {
  const q = QUESTION_SET.firstLook.findings.find((f) => f.id === 'main_action')
  const c = (value, confidence) => ({ type: 'choice', value, confidence, probabilities: {} })
  const v = 'several_compete'
  it.each([
    ['0.76 and 0.70', c(v, 0.76), c(v, 0.7), v],
    ['both low', c(v, 0.2), c(v, 0.2), null],
    ['0.5 and 0.5', c(v, 0.5), c(v, 0.5), v],
    ['0.5 and 0.799', c(v, 0.5), c(v, 0.799), v],
    ['0.499 and 0.79', c(v, 0.499), c(v, 0.79), null],
    ['0.79 and 0.499', c(v, 0.79), c(v, 0.499), null],
    ['0.49 and 0.8', c(v, 0.49), c(v, 0.8), null],
    ['0.3 and 0.9', c(v, 0.3), c(v, 0.9), null],
    ['0 and 0', c(v, 0), c(v, 0), null],
    ['one 0.8', c(v, 0.8), c(v, 0.3), null],
    ['different', c(v, 0.7), c('hard_to_find', 0.7), null],
    ['other twice', c('other', 0.7), c('other', 0.7), null],
    ['no option', c('nope', 0.7), c('nope', 0.7), null],
    ['one null', c(v, 0.7), c(v, null), null],
    ['one undefined', c(v, undefined), c(v, 0.7), null],
    ['one NaN', c(v, 0.7), c(v, NaN), null],
    ['over 1', c(v, 1.2), c(v, 0.7), null],
    ['under 0', c(v, 0.7), c(v, -0.1), null],
    ['a string', c(v, '0.7'), c(v, 0.7), null],
    ['one missing', c(v, 0.7), null, null],
    ['not a choice', c(v, 0.7), { type: 'noul', p: 0.7, value: v, confidence: 0.7 }, null],
  ])('SRS-24 AC-33: %s', (_name, a, b, want) => {
    expect(weakAgreeChoice(a, b, q)).toBe(want)
  })
})

describe('SRS-24 AC-33 one sure reading is enough whatever the other (FR-9.8, D-15)', () => {
  const q = QUESTION_SET.firstLook.findings.find((f) => f.id === 'main_action')
  const c = (value, confidence) => ({ type: 'choice', value, confidence })
  it.each([[0.49, 0.8], [0.3, 0.9]])('SRS-24 AC-33: %s and %s agree on the option', (a, b) => {
    expect(agreeChoice(c('several_compete', a), c('several_compete', b), q)).toBe('several_compete')
  })
})
