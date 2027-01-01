// @covers SRS-16 AC-12
// SRS-16 FR-13.1 to FR-13.5, FR-2.5, FR-7.2 (data): the question set is well formed and versioned.
// What a machine cannot check (spike S-2 and review): one concern per question, positive phrasing
// of the meaning, and that a rewording means the same as its original.
import { describe, it, expect } from 'vitest'
import { QUESTION_SET, FOLLOW_UP_SET, JUDGE_MODELS, DECISION_MODELS, QUESTION_VERSIONS, allQuestions, questionSetVersion, questionVersions, questionVersion, WEAK_CHOICE_CONFIDENCE } from '@/assets/judgeQuestions'
import { VARIANT_EFFECTS } from '@/assets/findingTexts'
import { GUARDRAIL_RULES } from '@/utils/guardrailRules'
import { impactQuestion } from '@/utils/judgeImpact'
import { fnv1a36 } from '@/utils/judgeHash'
import { findingKey } from '@/plugin/beautyRules/shared'

const all = allQuestions()
const { version, ...content } = QUESTION_SET
const texts = () => all.flatMap((q) => [q.instructions, ...(q.rewordings ?? []), ...(q.criteria ? Object.values(q.criteria) : [])])

describe('SRS-16 AC-12 the question set', () => {
  it('SRS-16 AC-12 ids are unique, snake case, and a twin is <id>_twin', () => {
    const ids = all.map((q) => q.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of ids) expect(id).toMatch(/^[a-z][a-z_]*$/)
    for (const q of QUESTION_SET.main) if (q.twin) expect(q.twin.id).toBe(`${q.id}_twin`)
  })

  it('SRS-16 AC-12 types are noul, score or choice, never box (FR-1.4)', () => {
    for (const q of all) expect(['noul', 'score', 'choice']).toContain(q.type)
  })

  it('SRS-16 AC-12 every instruction and rewording is a non-empty question', () => {
    for (const q of all) for (const t of [q.instructions, ...(q.rewordings ?? [])]) {
      expect(typeof t).toBe('string')
      expect(t.length).toBeGreaterThan(0)
      expect(t.endsWith('?')).toBe(true)
    }
  })

  it('SRS-16 AC-12 score questions have four word levels, lowest first', () => {
    const first = { calm: 'Dense, with many competing blocks', typicality: 'Unrecognisable for the category', structure: 'No visible structure', engagement: 'Monotonous, nothing draws the eye', colour: 'Clash or fight the mood', craft: 'Rough: uneven spacing, mixed type styles', figure_ground: 'Elements blend into the background', pragnanz: 'No overall structure' }
    const scores = all.filter((q) => q.type === 'score')
    expect(scores.map((q) => q.id).sort()).toEqual(Object.keys(first).sort())
    for (const q of scores) {
      expect(Array.isArray(q.criteria)).toBe(true)
      expect(q.criteria.length).toBeGreaterThanOrEqual(2)
      expect(q.criteria.length).toBeLessThanOrEqual(10)
      expect(q.criteria.length).toBe(4)
      for (const c of q.criteria) {
        expect(c).toMatch(/[A-Za-z]/)
        expect(c).not.toMatch(/^\s*\d/)
        expect(c).not.toMatch(/^\s*[\d.,]+\s*$/)
      }
      expect(q.criteria[0]).toBe(first[q.id])
    }
  })

  it('SRS-16 AC-12 the choice question has safe keys, other, a companion and consistent maps', () => {
    const choices = QUESTION_SET.checks.filter((c) => c.type === 'choice')
    expect(choices.map((c) => c.id)).toEqual(['balance'])
    for (const c of choices) {
      const keys = Object.keys(c.criteria)
      for (const k of keys) expect(['yes', 'no', 'true', 'false']).not.toContain(k.toLowerCase())
      expect(keys).toContain('other')
      expect(keys.filter((k) => k !== 'other').length).toBeGreaterThanOrEqual(2)
      expect(c.companion.type).toBe('noul')
      for (const v of Object.values(c.sides)) expect(keys).toContain(v)
      for (const k of Object.keys(c.reading)) expect(keys).toContain(k)
    }
  })

  it('SRS-24 AC-31: every yes/no question of the first request has both explanations, no other one has criteria', () => {
    const noul = all.filter((x) => x.type === 'noul')
    const first = noul.filter((q) => q.stage === 'J-1')
    expect(first).toHaveLength(4 + 5 + 2 + 39)
    for (const q of first) {
      expect(Object.keys(q.criteria), q.id).toEqual(['true', 'false'])
      for (const t of Object.values(q.criteria)) {
        expect(t.length, q.id).toBeGreaterThan(0)
        expect(t.length, q.id).toBeLessThanOrEqual(220)
      }
    }
    for (const q of noul.filter((x) => x.stage !== 'J-1')) expect(q.criteria, q.id).toBeUndefined()
    const choices = all.filter((q) => q.type === 'choice')
    expect(choices.map((q) => q.id)).toEqual(['main_action', 'main_action_b', 'screen_kind', 'balance'])
    for (const q of choices) for (const t of Object.values(q.criteria)) {
      expect(t.length, q.id).toBeGreaterThan(0)
      expect(t.length, q.id).toBeLessThanOrEqual(220)
    }
  })

  it('SRS-24 AC-23: main_action and screen_kind have safe keys, other last, and no companion', () => {
    const { findings, picture } = QUESTION_SET.firstLook
    const action = findings.find((q) => q.id === 'main_action')
    const kind = picture.find((q) => q.id === 'screen_kind')
    for (const q of [action, kind]) {
      const keys = Object.keys(q.criteria)
      for (const k of keys) expect(['yes', 'no', 'true', 'false']).not.toContain(k)
      expect(keys.at(-1)).toBe('other')
      expect(q.companion).toBeUndefined()
    }
    for (const k of action.flags) expect(Object.keys(action.criteria)).toContain(k)
    expect(action.second.id).toBe('main_action_b')
  })

  it('SRS-16 AC-12 nothing asks the model to count or measure', () => {
    const re = /\bhow many\b|\bcount\b|\bnumber of\b|\bmeasure|\bpixels?\b|\bpx\b|\bratio\b|\bpercent|%|\bhex\b|#[0-9a-f]{3,8}\b/i
    for (const t of texts()) expect(t).not.toMatch(re)
  })

  it('SRS-16 AC-12 no not, nt-contractions or never in model-facing text', () => {
    for (const t of texts()) expect(t).not.toMatch(/\bnot\b|n['’]t\b|\bnever\b/i)
  })

  it('SRS-16 AC-12 FR-13.5 rewordings: exactly two, distinct, for what J-4 can ask again', () => {
    for (const q of all) {
      if (q.confirm) {
        expect(q.rewordings).toHaveLength(2)
        expect(q.rewordings[0]).not.toBe(q.rewordings[1])
        expect(q.rewordings).not.toContain(q.instructions)
      } else expect(q.rewordings).toBeUndefined()
    }
    const ids = all.filter((q) => q.confirm).map((q) => q.id)
    expect(ids).toHaveLength(33)
    expect(all.filter((q) => q.confirm && q.role === 'finding')).toHaveLength(5) // SRS-24 FR-9.8
    expect(all.filter((q) => q.confirm && q.role === 'breaker')).toHaveLength(4)
    expect(all.filter((q) => q.confirm && q.role === 'main')).toHaveLength(9)
    expect(all.filter((q) => q.confirm && q.role === 'twin')).toHaveLength(9)
    expect(all.filter((q) => q.confirm && q.role === 'check')).toHaveLength(6)
    expect(all.filter((q) => !q.confirm).map((q) => q.id)).toEqual(['main_action', 'main_action_b', 'blank', 'wireframe', 'screen_kind',
      ...QUESTION_SET.firstLook.inventory.map((q) => q.id), 'calm', 'typicality', 'balance_applies'])
  })

  it('SRS-16 AC-12 only typicality has a <medium> slot, and media are the five', () => {
    const typ = QUESTION_SET.main.find((q) => q.id === 'typicality')
    expect(typ.requires).toBe('category')
    expect(typ.instructions.split('<medium>')).toHaveLength(2)
    for (const t of texts().filter((x) => x !== typ.instructions)) expect(t).not.toMatch(/[<>]/)
    expect(typ.instructions.replace('<medium>', '')).not.toMatch(/[<>]/)
    expect(Object.keys(QUESTION_SET.media)).toEqual(['website', 'app', 'ad', 'poster', 'other'])
  })

  it('SRS-16 AC-12 breakers, main questions and checks are the specified lists', () => {
    expect(QUESTION_SET.breakers.map((q) => q.id)).toEqual(['overlap', 'unreadable', 'clash', 'broken'])
    for (const q of QUESTION_SET.breakers) expect(q.yes).toBe('flags')
    expect(QUESTION_SET.breakers.map((q) => q.stops)).toEqual([true, true, false, true]) // SRS-24 FR-9.2: a clash goes on
    const { findings, picture, inventory } = QUESTION_SET.firstLook
    expect(findings.map((q) => q.id)).toEqual(['placeholder', 'cut_off', 'uneven', 'main_action', 'stray', 'stretched'])
    expect(picture.map((q) => q.id)).toEqual(['blank', 'wireframe', 'screen_kind'])
    expect(inventory).toHaveLength(39)
    expect(new Set(inventory.map((q) => q.group))).toEqual(new Set(['Page parts', 'Containers', 'Actions', 'Inputs', 'Content', 'Trust and response', 'Feedback', 'Presentation']))
    expect(QUESTION_SET.main.map((q) => q.id)).toEqual(['calm', 'typicality', 'structure', 'engagement', 'colour', 'craft', 'proximity', 'similarity', 'figure_ground', 'pragnanz', 'focal_point'])
    expect(QUESTION_SET.checks.map((c) => c.rule)).toEqual(['B-10', 'B-7', 'B-5', 'B-6', 'B-8', 'B-9'])
    expect(QUESTION_SET.checks.map((c) => c.yes)).toEqual(['fine', undefined, 'fine', 'fine', 'flags', 'fine'])
    for (const r of ['B-4', 'B-1', 'B-2', 'B-3', 'B-11', 'B-10T']) expect(QUESTION_SET.checks.some((c) => c.rule === r)).toBe(false)
  })

  it('SRS-16 AC-12 thresholds equal the Lean numbers', () => {
    expect(QUESTION_SET.thresholds).toEqual({ yes: 0.8, no: 0.2, confidence: 0.8, good: 2, poor: 1, choiceConfidence: 0.8 })
  })

  it('SRS-16 AC-12 FR-2.5 slugs: Jev on OpenRouter only, Luna on both, pinned, no floating tag', () => {
    expect(Object.keys(QUESTION_SET.models.jev)).toEqual(['openrouter'])
    expect(Object.keys(QUESTION_SET.models.luna).sort()).toEqual(['openai', 'openrouter'])
    expect(QUESTION_SET.models.jev.openrouter).toBe('typesafe/jev-1.14')
    expect(QUESTION_SET.models.luna.openrouter).toBe('openai/gpt-6-luna-decisions')
    expect(QUESTION_SET.models.luna.openai).toBe('gpt-6-luna')
    expect(JUDGE_MODELS).toEqual(QUESTION_SET.models)
    for (const m of Object.values(JUDGE_MODELS)) for (const s of Object.values(m)) {
      expect(s.startsWith('~')).toBe(false)
      expect(s.endsWith('latest')).toBe(false)
    }
    expect(Object.isFrozen(JUDGE_MODELS)).toBe(true)
  })

  it('SRS-16 AC-12 FR-13.1 the version is derived from the content and pinned', () => {
    expect(version).toBe(questionSetVersion(content))
    // changed on purpose? SRS-24 FR-9.10: the new first request and keys per question bring back every closed Opinion finding once
    expect(version).toBe('1.6d28e2')
  })

  it('SRS-16 AC-12 FR-13.1 any change to the content changes the version', () => {
    const v0 = questionSetVersion(content)
    const mutate = (fn) => { const c = structuredClone(content); fn(c); return questionSetVersion(c) }
    const swapKeys = (o, a, b) => {
      const e = Object.entries(o); const i = e.findIndex(([k]) => k === a); const j = e.findIndex(([k]) => k === b)
      ;[e[i], e[j]] = [e[j], e[i]]
      return Object.fromEntries(e)
    }
    const changes = [
      (c) => { c.breakers[0].instructions += ' ' },
      (c) => { c.main[2].criteria[1] = 'Other' },
      (c) => { c.main[2].rewordings[0] += ' ' },
      (c) => { c.main[2].twin.instructions += ' ' },
      (c) => { c.checks[1].criteria.heavy_left += ' ' },
      (c) => { c.checks[1].criteria = swapKeys(c.checks[1].criteria, 'heavy_left', 'heavy_right') },
      (c) => { c.models.jev.openrouter = 'typesafe/jev-1.15' },
      (c) => { c.models.luna.openai = 'gpt-6-luna-2' },
      (c) => { c.thresholds.yes = 0.85 },
      (c) => { c.checks[0].yes = 'flags' },
      (c) => { c.firstLook.findings[0].rewordings[0] += ' ' },
      (c) => { c.firstLook.inventory[0].criteria.false += ' ' },
      (c) => { c.firstLook.picture[2].criteria.form += ' ' },
      (c) => { c.breakers[2].stops = true },
    ]
    for (const ch of changes) expect(mutate(ch)).not.toBe(v0)
  })

  it('SRS-16 AC-12 the set is deeply frozen', () => {
    expect(Object.isFrozen(QUESTION_SET)).toBe(true)
    expect(Object.isFrozen(QUESTION_SET.main[2].twin.rewordings)).toBe(true)
    expect(Object.isFrozen(QUESTION_SET.checks[1].criteria)).toBe(true)
    expect(() => { QUESTION_SET.thresholds.yes = 0.1 }).toThrow()
    expect(QUESTION_SET.thresholds.yes).toBe(0.8)
  })

  it('SRS-16 AC-12 fnv1a36 matches findingKey', () => {
    expect('k' + fnv1a36('B-1|v||L:|R:|H:')).toBe(findingKey({ rule: 'B-1', variant: 'v', shapeIds: [] }))
  })
})

describe('SRS-20 AC-10 decision models list', () => {
  it('SRS-20 FR-9.3: the OpenRouter list reads "provider: name" and uses the judge slugs', () => {
    expect(DECISION_MODELS.map((m) => `${m.provider}: ${m.name}`)).toEqual([
      'OpenAI: openai/gpt-6-luna-decisions',
      'TypeSafe: typesafe/jev-1.14',
    ])
    for (const m of DECISION_MODELS) expect(m.name).toBe(JUDGE_MODELS[m.id].openrouter)
  })
})

describe('SRS-24 AC-10 the impact question', () => {
  const { impact } = FOLLOW_UP_SET
  const lintRules = GUARDRAIL_RULES.map((r) => r.id).filter((id) => !id.startsWith('J:'))
  const subjects = Object.keys(impact.problems)

  it('SRS-24 AC-10 FR-4.3: every lint rule has a phrase or is never asked, and every variant key is one of Appendix A', () => {
    expect(impact.never).toEqual(['B-4', 'Q-9', 'B-10T', 'R-1', 'R-2', 'R-3', 'R-4', 'R-5', 'R-6', 'H-1', 'H-2', 'H-3', 'H-4', 'H-5', 'H-6', 'H-7', 'H-8', 'H-9', 'H-10'])
    expect(lintRules).toHaveLength(40)
    for (const rule of lintRules) expect(impact.never.includes(rule) !== Object.hasOwn(impact.problems, rule)).toBe(true)
    for (const id of subjects) {
      const [rule, variant] = id.split('/')
      expect(lintRules).toContain(rule)
      if (variant) expect(VARIANT_EFFECTS[rule].map((v) => v.variant)).toContain(variant)
    }
    for (const [rule, rows] of Object.entries(VARIANT_EFFECTS)) for (const v of rows) expect(subjects).toContain(`${rule}/${v.variant}`)
  })

  it('SRS-24 AC-10 FR-4.1: the instruction of every subject is a clean question without numbers', () => {
    for (const id of subjects) {
      const q = impactQuestion({ id })
      expect(q.type).toBe('score')
      expect(q.instructions.endsWith('?')).toBe(true)
      for (const t of [q.instructions, impact.problems[id]]) {
        expect(t).not.toMatch(/[<>0-9]/)
        expect(t).not.toMatch(/\bhow many\b|\bcount\b|\bnumber of\b|\bmeasure|\bpixels?\b|\bpx\b|\bratio\b|\bpercent|%/i)
        expect(t).not.toMatch(/\bnot\b|n['’]t\b|\bnever\b/i)
      }
    }
  })

  it('SRS-24 AC-10 FR-4.1: four levels, lowest first; "Not visible" is the only negation', () => {
    expect(impact.criteria).toEqual(['Not visible', 'Visible only when you look for it', 'Noticeable at a normal look', 'One of the first things you see'])
    expect(impact.criteria.filter((t) => /\bnot\b|n['’]t\b|\bnever\b/i.test(t))).toEqual(['Not visible'])
    expect(impact.thresholds).toEqual({ high: 2.5, medium: 1.5 })
  })

  it('SRS-24 FR-5.1: its own version, derived from its content and pinned; the judgement version is unchanged', () => {
    const { version, ...own } = FOLLOW_UP_SET
    expect(version).toBe(`f${questionSetVersion(own)}`)
    expect(version).toBe('f1.klf1d1')
    const mutate = (fn) => { const c = structuredClone(own); fn(c.impact); return `f${questionSetVersion(c)}` }
    expect(mutate((i) => { i.problems['B-1'] = 'x' })).not.toBe(version)
    expect(mutate((i) => { i.criteria[0] = 'Invisible' })).not.toBe(version)
    expect(mutate((i) => { i.thresholds.high = 2 })).not.toBe(version)
    expect(QUESTION_SET.version).toBe('1.6d28e2')
    expect(Object.isFrozen(impact.problems)).toBe(true)
  })
})

describe('SRS-24 AC-29 a version per question', () => {
  const changed = (fn) => {
    const c = structuredClone(content)
    fn(c)
    const after = questionVersions(c)
    return { ids: Object.keys(after).filter((id) => after[id] !== QUESTION_VERSIONS[id]), set: questionSetVersion(c) !== version }
  }

  it('SRS-24 AC-29: 4 breakers, 9 main questions and 6 finding questions have one', () => {
    expect(Object.keys(QUESTION_VERSIONS)).toHaveLength(19)
    expect(questionVersions(content)).toEqual(QUESTION_VERSIONS)
    expect(questionVersion('structure')).toBe(QUESTION_VERSIONS.structure)
    expect(questionVersion('blank')).toBe(version)
    expect(questionVersion('constructor')).toBe(version)
  })

  it('SRS-24 AC-33 D-15: the lower limit of the Hint is 0.5 and outside the versioned set, so it brings nothing back', () => {
    expect(WEAK_CHOICE_CONFIDENCE).toBe(0.5)
    expect(Object.values(QUESTION_SET.thresholds)).not.toContain(WEAK_CHOICE_CONFIDENCE)
    expect(Object.keys(QUESTION_SET.thresholds)).toEqual(['yes', 'no', 'confidence', 'good', 'poor', 'choiceConfidence'])
    expect(QUESTION_SET.version).toBe('1.6d28e2')
    expect(QUESTION_VERSIONS.main_action).toBe('q89i12m')
  })

  it('SRS-24 AC-29: a new wording changes the version of that question only', () => {
    expect(changed((c) => { c.breakers[3].rewordings[1] += ' ' })).toEqual({ ids: ['broken'], set: true })
    expect(changed((c) => { c.main[2].twin.instructions += ' ' })).toEqual({ ids: ['structure'], set: true })
    expect(changed((c) => { c.firstLook.findings[0].criteria.true += ' ' })).toEqual({ ids: ['placeholder'], set: true })
    expect(changed((c) => { c.firstLook.findings[3].criteria.one_clear += ' ' })).toEqual({ ids: ['main_action'], set: true })
  })

  it('SRS-24 AC-29: picture and inventory questions are in the cache key only', () => {
    expect(changed((c) => { c.firstLook.inventory[3].instructions += ' ' })).toEqual({ ids: [], set: true })
    expect(changed((c) => { c.firstLook.picture[2].instructions += ' ' })).toEqual({ ids: [], set: true })
  })

  it('SRS-24 FR-9.10: a new threshold changes all 19', () => {
    expect(changed((c) => { c.thresholds.yes = 0.85 }).ids).toHaveLength(19)
  })
})

describe('SRS-24 AC-6 the follow-up questions', () => {
  it('SRS-24 AC-6 FR-2.1: every question that can be a problem has the phrases of its questions; no id of the code is in them', () => {
    const ids = [...QUESTION_SET.breakers, ...QUESTION_SET.main.filter((q) => q.group !== 'profile' && q.id !== 'calm' && q.id !== 'typicality'), ...QUESTION_SET.firstLook.findings].map((q) => q.id)
    expect(ids).toHaveLength(19)
    const texts = FOLLOW_UP_SET.questions
    for (const id of ids) {
      const list = texts[id]?.options ? Object.values(texts[id].options) : [texts[id]]
      for (const t of list) for (const key of ['now', 'then', 'problem']) expect(t?.[key], `${id} ${key}`).toBeTruthy()
    }
    expect(FOLLOW_UP_SET.limits).toEqual({ problems: 3, marks: 8, minMarkPx: 16 })
    expect(FOLLOW_UP_SET.place.second).toBe('Point to the marked part with this problem: <problem>.')
    expect(FOLLOW_UP_SET.cause.first).toBe('If <now>, what is the main reason?')
  })
})
