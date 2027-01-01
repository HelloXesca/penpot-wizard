// SRS-24 AC-13 (the lint half), FR-6.1, Appendix A: src/assets/findingTexts.js
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { LINT_EFFECTS, OPINION_EFFECTS, VARIANT_EFFECTS, EFFECT_MAX_CHARS, FINDING_QUESTION_TEXT, findingText, effectOf, CAUSE_ADVICE, GENERAL_ADVICE, GENERAL_ADVICE_MAX_CHARS, generalAdvice } from '../findingTexts'
import { QUESTION_SET } from '@/assets/judgeQuestions'
import { GUARDRAIL_RULES } from '@/utils/guardrailRules'
import { BEAUTY_RULES, ruleName } from '@/utils/beautyRulesInfo'
import { lintFixtures } from '@/utils/guardrailExportFixtures'
import { lintDesign } from '@/plugin/beautyLint'
import { page, board, rect, text } from '@/plugin/__tests__/beautyFixtures'
import { bare, filled } from '@/plugin/__tests__/beautyP4Fixtures'

const SRS = readFileSync(resolve(process.cwd(), '.gluecharm/docs/srs/srs-24.md'), 'utf8')
/** The lint rows of Appendix A: [rule, variant or '', name, effect]. */
const APPENDIX = SRS.slice(SRS.indexOf('## Appendix A.'), SRS.indexOf('## Appendix B.')).split('\n')
  .map((l) => l.match(/^\| ([BHQR]-\d+T?)(?:, `?([a-z]+)[^|]*)? \| ([^|]+) \| ([^|]+) \|$/)).filter(Boolean)
  .map(([, rule, variant = '', name, effect]) => [rule, variant, name, effect])

// `measured` as each variant's rule writes it (src/plugin/beautyRules/)
const MEASURED = {
  'B-5 cpl': [{ cpl: 92, lines: 4 }],
  'B-5 lh': [{ lineHeight: 1, lines: 4 }],
  'B-9 many': [{ colours: 9, radii: 2, sizes: 3, paddings: 4 }, { strokes: 3 }],
  'B-9 grid': [{ value: 13, grid: 4 }],
  'B-9 icons': [{ sizes: [24, 23] }, { strokes: [1.5, 2] }],
  'Q-1 centre': [{ kind: 'centre', left: 10, right: 14, offset: 2, tol: 1 }],
}
const BASE = {
  'B-5': [{ sizes: [22, 24], ratio: 1.09, step: 1.125 }, { sizes: [12, 15, 22], spread: 0.2, scale: 1.25 }],
  'B-9': [{ values: [6, 7], uses: [4, 1] }, { colours: ['#0b4f8a', '#0d518c'], uses: [2, 1], maxChannelDiff: 2 }],
  'Q-1': [{ kind: 'margins', k: 2, margins: [16, 32] }],
}

describe('SRS-24 AC-13 effects of the lint rules (Appendix A)', () => {
  it('SRS-24 AC-13: all 35 lint rules have an effect, and no other id does', () => {
    expect(BEAUTY_RULES).toHaveLength(35)
    expect(Object.keys(LINT_EFFECTS).sort()).toEqual(BEAUTY_RULES.map((r) => r.id).sort())
    expect(effectOf({ rule: 'X-9' })).toBe('')
    expect(effectOf(undefined)).toBe('')
  })

  it('SRS-24 AC-13: every effect is one sentence of at most 90 characters', () => {
    const all = [...Object.values(LINT_EFFECTS), ...Object.values(VARIANT_EFFECTS).flat().map((v) => v.effect)]
    expect(all).toHaveLength(41)
    for (const t of all) {
      expect(t.length, t).toBeLessThanOrEqual(EFFECT_MAX_CHARS)
      expect(t).toMatch(/^[A-Z][^<>\n]*\.$/)
    }
  })

  it('SRS-24 AC-13: effects and names are the 41 lint rows of Appendix A', () => {
    expect(APPENDIX).toHaveLength(41)
    for (const [rule, variant, name, effect] of APPENDIX) {
      for (const measured of variant ? MEASURED[`${rule} ${variant}`] : BASE[rule] ?? [{}]) {
        expect(effectOf({ rule, measured }), `${rule} ${variant}`).toBe(effect)
        expect(ruleName({ rule, measured }), `${rule} ${variant}`).toBe(name)
      }
    }
  })

  it('SRS-24 AC-13: findings of the real rules get the row of what they measured', () => {
    for (const f of lintFixtures()) expect(effectOf(f), f.rule).toBe(LINT_EFFECTS[f.rule]) // these fixtures are the base variants
    const found = (tree, rule, re) => lintDesign(tree, { rules: [rule] }).findings.find((f) => re.test(f.message))
    const para = (over) => page([board('S', 0, 0, 1200, 800, [text('t', 20, 20, 900, 72, { characters: 'word '.repeat(60), charCount: 300, growType: 'fixed', fontSize: 16, lineHeight: 1.5, ...over })])])
    const variant = (rule, name) => VARIANT_EFFECTS[rule].find((v) => v.variant === name).effect
    expect(effectOf(found(para({}), 'B-5', /characters per line/))).toBe(variant('B-5', 'cpl'))
    expect(effectOf(found(para({ lineHeight: 1 }), 'B-5', /line height/))).toBe(variant('B-5', 'lh'))
    const colours = Array.from({ length: 40 }, (_, i) => filled(`c${i}`, (i % 10) * 60, Math.floor(i / 10) * 60, 40, 40, `#${((i * 397 + 4096) * 1021 % 0xffffff).toString(16).padStart(6, '0')}`))
    expect(effectOf(found(page([bare('S', 0, 0, 800, 600, colours, { name: 'Home' })]), 'B-9', /the usual limit/))).toBe(variant('B-9', 'many'))
    const grid = page([bare('S', 0, 0, 800, 600, [8, 8, 8, 13].map((r, i) => rect(`r${i}`, i * 120, 20, 100, 60, { borderRadius: r })), { name: 'Home' })])
    expect(effectOf(found(grid, 'B-9', /off the 4 px grid/))).toBe(variant('B-9', 'grid'))
  })
})

describe('SRS-24 AC-13 Opinion effects', () => {
  const ids = GUARDRAIL_RULES.filter((r) => r.type === 'opinion').map((r) => r.id)

  it('SRS-24 AC-13: every Opinion rule of the registry has an effect of at most 90 characters, and no other key exists', () => {
    expect(Object.keys(OPINION_EFFECTS).sort()).toEqual([...ids].sort())
    for (const id of ids) {
      const effect = effectOf({ rule: id })
      expect(effect, id).toBe(OPINION_EFFECTS[id])
      expect(effect.length, id).toBeLessThanOrEqual(EFFECT_MAX_CHARS)
      expect(effect.endsWith('.'), id).toBe(true)
      expect(SRS, id).toMatch(new RegExp(`\\| ${id} \\| [^|]+ \\| ${effect.replace(/\./g, '\\.')} \\|`))
    }
  })

  it('SRS-24 AC-13: every finding question has a What, and all but uneven a Try', () => {
    const ids = ['placeholder', 'cut_off', 'uneven', 'main_action', 'stray', 'stretched']
    expect(Object.keys(FINDING_QUESTION_TEXT)).toEqual(ids)
    for (const id of ids) {
      const rows = id === 'main_action' ? ['several_compete', 'hard_to_find'].map((o) => findingText(id, o)) : [findingText(id)]
      for (const row of rows) {
        expect(row.what.length, id).toBeGreaterThan(0)
        expect(Boolean(row.fix), id).toBe(id !== 'uneven')
        expect(SRS, id).toContain(row.what)
      }
    }
    expect(findingText('main_action', 'one_clear')).toBeNull()
    expect(findingText('__proto__')).toBeNull()
  })

  it('SRS-24 AC-13: the effect of J:structure', () => {
    expect(effectOf({ rule: 'J:structure' })).toBe('People cannot see how the content is organised.')
  })
})

describe('SRS-24 AC-37 the general advices (Appendix B.1)', () => {
  it('SRS-24 AC-37 one for each breaker, each question with a twin and uneven; short, plain and unlike every other advice', () => {
    const ids = [...QUESTION_SET.breakers.map((b) => b.id), ...QUESTION_SET.main.filter((q) => q.twin).map((q) => q.id), 'uneven']
    expect(ids).toHaveLength(14)
    expect(Object.keys(GENERAL_ADVICE).sort()).toEqual([...ids].sort())
    const known = [
      ...Object.values(CAUSE_ADVICE).flatMap((c) => Object.values(c)),
      ...Object.values(FINDING_QUESTION_TEXT).flatMap((row) => (row.what ? [row.fix] : Object.values(row).map((o) => o.fix))),
    ]
    for (const id of ids) {
      const t = generalAdvice(id)
      expect(t.length, id).toBeLessThanOrEqual(GENERAL_ADVICE_MAX_CHARS)
      expect(t, id).toMatch(/^[A-Z][^0-9<>\n]*[a-z]$/)
      expect(known, id).not.toContain(t)
    }
    expect(generalAdvice('main_action')).toBeNull()
    expect(generalAdvice('toString')).toBeNull()
  })
})
