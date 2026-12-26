// SRS-24 AC-14, AC-15 (FR-6.1, FR-6.2, FR-6.5 to FR-6.7): the pure list logic of the Opinion findings.
import '@/stores/__tests__/beautyMemoryStorage' // FIRST (the fixtures use the settings store)
import { describe, it, expect } from 'vitest'
import {
  CONFIRMED_MAX, IMPACTS_MAX, emptyOpinionList, answeredQuestions, mergeRun, markStale, pruneConfirmed, opinionCard, ignoredOpinionCard, impactOfKey,
} from '../opinionList'
import { judgementKey, opinionIgnoreKey } from '../judgeBlock'
import { questionVersion } from '@/assets/judgeQuestions'
import { breakerRow, pairRow, runOf, judged } from './judgeBlockFixtures'

const A = { id: 'A', name: 'Screen A' }
const B = { id: 'B', name: 'Screen B' }
const merge = (state, run, over = {}) => mergeRun(state, run, { screen: A, pageId: 'p1', fingerprint: 'fp1', at: 1, stale: false, ...over })
const fine = (id) => ({ ...pairRow(id, 0.9, 0.05, 'nothing'), judge: 'fine' })
const first = () => runOf({ breakers: [breakerRow('overlap', 0.6, 'unsureItem')], pairs: [pairRow('structure', 0.2, 0.9)] })
const levels = (s) => Object.fromEntries(Object.entries(s.items).map(([id, e]) => [id, e.level]))

describe('SRS-24 AC-15 the life of an entry (FR-6.6)', () => {
  it('SRS-24 AC-15: a run gives one entry per problem, with the level of its outcome', () => {
    expect(levels(merge(emptyOpinionList(), first()))).toEqual({ 'A|overlap': 'hint', 'A|structure': 'warning' })
    expect(levels(merge(emptyOpinionList(), runOf({ breakers: [breakerRow('clash', 0.9)] })))).toEqual({ 'A|clash': 'issue' })
  })

  it('SRS-24 AC-15: a later run replaces only the questions it answered', () => {
    const s = merge(emptyOpinionList(), first())
    const breakersOnly = merge(s, runOf({ breakers: [breakerRow('overlap', 0.9)] }))
    expect(levels(breakersOnly)).toEqual({ 'A|overlap': 'issue', 'A|structure': 'warning' })
    expect(breakersOnly.items['A|structure']).toBe(s.items['A|structure'])
    expect(levels(merge(s, runOf({ pairs: [fine('structure')] })))).toEqual({ 'A|overlap': 'hint' })
    const failed = merge(s, runOf({ status: 'failed', breakers: [breakerRow('overlap', 0.05, 'nothing')] }))
    expect(levels(failed)).toEqual({ 'A|structure': 'warning' })
  })

  it('SRS-24 AC-15: an aborted or off run, no run and an unanswered pair change nothing', () => {
    const s = merge(emptyOpinionList(), first())
    for (const status of ['aborted', 'off']) expect(merge(s, runOf({ status, pairs: [fine('structure')] }))).toBe(s)
    expect(merge(s, undefined)).toBe(s)
    const half = { ...fine('structure'), twinAnswer: null }
    expect(answeredQuestions(runOf({ pairs: [half] }))).toEqual([])
    expect(merge(s, runOf({ pairs: [half] }))).toBe(s)
    expect(answeredQuestions(runOf({ breakers: [{ ...breakerRow('overlap', 1), answer: null }] }))).toEqual([])
  })

  it('SRS-24 AC-15: two screens do not touch each other', () => {
    const s = merge(merge(emptyOpinionList(), first()), runOf({ pairs: [pairRow('structure', 0.2, 0.9)] }), { screen: B })
    const after = merge(s, runOf({ pairs: [fine('structure')] }), { screen: B })
    expect(Object.keys(after.items).sort()).toEqual(['A|overlap', 'A|structure'])
  })

  it('SRS-24 AC-15: the judgement key follows the screen, the ignore key does not', () => {
    const run = runOf({ pairs: [pairRow('structure', 0.2, 0.9)] })
    const one = merge(emptyOpinionList(), run).items['A|structure']
    const two = merge(emptyOpinionList(), run, { fingerprint: 'fp2' }).items['A|structure']
    expect(one.key).toBe(judgementKey({ question: 'structure', unitId: 'A', outcome: 'perceptual', version: questionVersion('structure'), fingerprint: 'fp1' })) // SRS-24 FR-9.10
    expect(two.key).not.toBe(one.key)
    expect(two.ignoreKey).toBe(one.ignoreKey)
    expect(one.ignoreKey).toBe(opinionIgnoreKey('A', 'structure'))
    expect(one.ignoreKey).toBe('J:structure@A')
  })

  it('SRS-24 AC-15: markStale marks every entry once', () => {
    const e = emptyOpinionList()
    expect(markStale(e)).toBe(e)
    const s = markStale(merge(e, first()))
    expect(Object.values(s.items).map((x) => x.stale)).toEqual([true, true])
    expect(markStale(s)).toBe(s)
  })

  it('SRS-24 AC-15: nothing of the answers is kept (FR-6.2)', () => {
    const s = merge(emptyOpinionList(), first())
    for (const e of Object.values(s.items)) expect(Object.keys(e)).not.toEqual(expect.arrayContaining(['answer']))
    expect(JSON.stringify(s)).not.toMatch(/twinAnswer|confidence|"p":/)
  })
})

describe('SRS-24 AC-15 confirmations (FR-6.7)', () => {
  it('SRS-24 AC-15: confirmed adds; asked again and not confirmed removes; not asked keeps', () => {
    const yes = judged({ rule: 'B-7', level: 'hint' })
    const s = merge(emptyOpinionList(), runOf({ entries: [yes] }))
    expect(Object.keys(s.confirmed)).toEqual([yes.x.key])
    const notAsked = judged({ rule: 'B-7', level: 'hint' })
    notAsked.x.asked = 'notAsked'
    expect(merge(s, runOf({ entries: [notAsked] }))).toBe(s)
    const no = judged({ rule: 'B-7', level: 'hint', outcome: 'probablyIntended' })
    expect(merge(s, runOf({ entries: [no] })).confirmed).toEqual({})
  })

  it('SRS-24 AC-15: at most 200 confirmations are kept, the oldest out', () => {
    const entries = Array.from({ length: CONFIRMED_MAX + 1 }, (_, i) => judged({ rule: 'B-7', level: 'hint', over: { unitId: `u${i}` } }))
    const s = merge(emptyOpinionList(), runOf({ entries }))
    expect(Object.keys(s.confirmed)).toHaveLength(CONFIRMED_MAX)
    expect(s.confirmed[entries[0].x.key]).toBeUndefined()
  })
})

describe('SRS-24 AC-14 the card (FR-6.1, FR-6.2)', () => {
  it('SRS-24 AC-14: name, screen as path, the summary as What, no fix and no number', () => {
    const run = runOf({ breakers: [breakerRow('clash', 0.93)], pairs: [pairRow('structure', 0.2, 0.9)] })
    const items = merge(emptyOpinionList(), run).items
    const card = opinionCard(items['A|structure'])
    expect(card).toMatchObject({
      name: 'Unclear structure', level: 'warning', opinion: true, owner: { path: ['Screen A'] },
      message: 'The layout has no clear, orderly structure, or looks too dense', shapes: [{ id: 'A', name: 'Screen A' }],
    })
    expect(card.fix).toBeUndefined()
    expect(opinionCard(items['A|clash'])).toMatchObject({ level: 'issue', message: 'Some colours clash with each other' })
    for (const e of Object.values(items)) expect(opinionCard(e).message).not.toMatch(/\d/)
  })

  it('SRS-24 AC-14: a Hint says that the model is not sure', () => {
    const s = merge(emptyOpinionList(), runOf({ pairs: [pairRow('structure', 0.5, 0.5, 'unsureItem')] }))
    expect(opinionCard(s.items['A|structure']).message).toBe('Not sure: the layout has no clear, orderly structure, or looks too dense')
  })

  it('SRS-24 AC-15: a stored ignore gives its card back; other keys give none', () => {
    const card = ignoredOpinionCard('J:structure@A', { level: 'warning', label: 'Screen A' })
    expect(card).toMatchObject({ key: 'J:structure@A', name: 'Unclear structure', owner: { path: ['Screen A'] } })
    expect(ignoredOpinionCard('J:structure@A', { level: 'warning' }).owner.path).toEqual([])
    for (const key of ['kf1a', 'j1abc', 'J:nope@A']) expect(ignoredOpinionCard(key, {})).toBeNull()
  })
})

describe('SRS-24 AC-15 confirmations (FR-6.7)', () => {
  const yes = (unitId, key) => judged({ rule: 'B-7', level: 'hint', over: { unitId, key } })
  const state = () => merge(emptyOpinionList(), runOf({ entries: [yes('A', 'kA')] }))
  const result = (over = {}) => ({ scope: { kind: 'page', pageId: 'p1' }, truncated: false, dropped: 0, rules: ['B-7'], findings: [], ...over })

  it('SRS-24 AC-15: a run that asks another unit about the same rule keeps the confirmation', () => {
    const no = judged({ rule: 'B-7', level: 'hint', outcome: 'nothing', over: { unitId: 'B', key: 'kB' } })
    const after = merge(state(), runOf({ entries: [no] }))
    expect(Object.keys(after.confirmed)).toEqual(['kA'])
  })

  it('SRS-24 AC-15: only a whole, page-wide lint of its page that ran its rule removes a confirmation', () => {
    const s = state()
    expect(s.confirmed.kA.pageId).toBe('p1')
    expect(pruneConfirmed(s, result()).confirmed).toEqual({})
    expect(pruneConfirmed(s, result({ findings: [{ key: 'kA' }] }))).toBe(s)
    for (const over of [{ truncated: true }, { dropped: 1 }, { rules: ['B-1'] }, { scope: { kind: 'selection', pageId: 'p1' } }, { scope: { kind: 'page', pageId: 'p2' } }, { scope: { kind: 'page', pageId: null } }]) {
      expect(pruneConfirmed(s, result(over)), JSON.stringify(over)).toBe(s)
    }
  })
})

describe('SRS-24 FR-6.7 an impact goes with its finding, as a confirmation does', () => {
  const state = () => mergeRun(emptyOpinionList(), { ...runOf({}), impacts: [{ unitId: 'u1', rule: 'B-7', subject: 'B-7', answered: true, level: 'high', keys: ['kA'] }] },
    { screen: A, pageId: 'p1', fingerprint: 'f', at: 1 })
  const result = (over = {}) => ({ scope: { kind: 'page', pageId: 'p1' }, truncated: false, dropped: 0, rules: ['B-7'], findings: [], ...over })

  it('SRS-24 FR-6.7: dropped when the whole page no longer has the finding, else kept', () => {
    const s = state()
    expect(impactOfKey(s, 'kA')).toBe('high')
    expect(impactOfKey(pruneConfirmed(s, result()), 'kA')).toBeNull()
    expect(pruneConfirmed(s, result({ findings: [{ key: 'kA' }] }))).toBe(s)
    for (const over of [{ truncated: true }, { dropped: 1 }, { rules: ['B-1'] }, { scope: { kind: 'selection', pageId: 'p1' } }, { scope: { kind: 'page', pageId: 'p2' } }, { scope: { kind: 'page', pageId: null } }]) {
      expect(pruneConfirmed(s, result(over)), JSON.stringify(over)).toBe(s)
    }
  })
})

describe('SRS-24 AC-19 the impact that is kept (FR-4.7)', () => {
  const q = (over = {}) => ({ unitId: 'u1', rule: 'B-3', subject: 'B-3', answered: true, level: 'high', keys: ['k1', 'k2'], ...over })
  const run = (impacts, over = {}) => ({ ...runOf({}), impacts, ...over })
  const of = (s) => ['k1', 'k2', 'k3'].map((k) => impactOfKey(s, k))

  it('SRS-24 AC-19: every key of the subject gets the level; a later unjudged answer removes it', () => {
    const s = merge(emptyOpinionList(), run([q()]))
    expect(of(s)).toEqual(['high', 'high', null])
    expect(of(merge(s, run([q({ level: null })])))).toEqual([null, null, null])
    expect(of(merge(s, run([q({ level: 'low', keys: ['k3'] })])))).toEqual([null, null, 'low'])
  })

  it('SRS-24 AC-19: another unit, another subject, a failed request and a dead run keep it', () => {
    const s = merge(emptyOpinionList(), run([q()]))
    expect(merge(s, run([q({ answered: false, level: null })]))).toBe(s)
    expect(merge(s, run([q({ unitId: 'u2', level: null, keys: [] })]))).toBe(s)
    expect(merge(s, run([q({ subject: 'B-5/cpl', level: null, keys: [] })]))).toBe(s)
    expect(merge(s, run([]))).toBe(s)
    for (const status of ['aborted', 'off']) expect(merge(s, run([q({ level: 'low' })], { status }))).toBe(s)
    expect(Object.keys(s.items)).toEqual([])
    expect(Object.keys(s.confirmed)).toEqual([])
  })

  it('SRS-24 AC-19: at most IMPACTS_MAX are kept, the newest', () => {
    const keys = Array.from({ length: IMPACTS_MAX + 5 }, (_, i) => `n${i}`)
    const s = merge(emptyOpinionList(), run([q({ keys })]))
    expect(Object.keys(s.impacts)).toHaveLength(IMPACTS_MAX)
    expect(impactOfKey(s, 'n0')).toBeNull()
    expect(impactOfKey(s, keys.at(-1))).toBe('high')
  })
})

describe('SRS-24 finding questions and the information lines in the list', () => {
  const found = (id, over = {}) => ({ id, type: 'noul', answer: { type: 'noul', p: 0.93 }, judge: 'flags', answered: true, outcome: 'perceptual', ...over })
  const action = (option, over = {}) => ({ id: 'main_action', type: 'choice', option, judge: 'flags', answered: true, outcome: 'perceptual', ...over })
  const cardOf = (row) => opinionCard(Object.values(merge(emptyOpinionList(), runOf({ findingQuestions: [row] })).items)[0])
  const look = (lines) => ({ asked: true, blank: null, lines })

  it('SRS-24 AC-14: each finding question has the name of its rule, its What and its Try; no digit', () => {
    const want = [
      [found('placeholder'), 'Placeholder content', 'Filler text or an empty image box is still there', 'Replace it with real content'],
      [found('cut_off'), 'Cut-off content', 'A text or picture is cut off by its box', 'Make the box larger or the content smaller'],
      [found('uneven'), 'One part less finished', 'One part looks less finished than the rest', undefined],
      [found('stray'), 'Something left behind', 'Something looks left behind by accident', 'Delete it, or move it to where it belongs'],
      [found('stretched'), 'Distorted picture', 'A picture looks stretched or squashed', 'Restore its proportions and crop it instead'],
      [action('several_compete'), 'Unclear main action', 'Several actions look equally important', 'Keep one main button and calm the others'],
      [action('hard_to_find'), 'Unclear main action', 'The main action is hard to find', 'Make the main action larger or stronger in colour'],
    ]
    for (const [row, name, message, fix] of want) {
      const card = cardOf(row)
      expect([card.name, card.message, card.fix?.text, card.opinion, card.level]).toEqual([name, message, fix, true, 'warning'])
      expect(JSON.stringify([card.message, card.fix])).not.toMatch(/\d/)
    }
    const hint = cardOf(found('stray', { judge: 'unsure', outcome: 'unsureItem' }))
    expect([hint.level, hint.message, hint.fix]).toEqual(['hint', 'Not sure: something looks left behind by accident', undefined])
  })

  it('SRS-24 AC-15: an answered finding question replaces its entry; an unanswered one keeps it', () => {
    const s = merge(emptyOpinionList(), runOf({ findingQuestions: [found('placeholder'), action('hard_to_find')] }))
    expect(levels(s)).toEqual({ 'A|placeholder': 'warning', 'A|main_action': 'warning' })
    expect(s.items['A|main_action'].option).toBe('hard_to_find')
    const later = merge(s, runOf({ findingQuestions: [
      found('placeholder', { judge: 'fine', outcome: 'nothing' }), action(null, { judge: 'unsure', answered: false, outcome: 'nothing' })] }))
    expect(levels(later)).toEqual({ 'A|main_action': 'warning' })
  })

  it('SRS-24 AC-15: a run on an almost empty picture keeps every entry and says it was not judged', () => {
    const s = merge(emptyOpinionList(), first())
    const after = merge(s, runOf({ notJudged: true, firstLook: look(['Not judged: the picture is almost empty.']), breakers: [breakerRow('overlap', 0.02, 'nothing')] }))
    expect(after.items).toEqual(s.items)
    expect(after.info.A.lines).toEqual(['Not judged: the picture is almost empty.'])
    expect(markStale(after).info).toEqual({})
  })

  it('SRS-24 AC-26: the lines of a screen are replaced by a later first look and kept by a run without one', () => {
    const s = merge(emptyOpinionList(), runOf({ firstLook: look(['Judged as: a form.']) }))
    expect(s.info.A).toMatchObject({ screenId: 'A', screenName: 'Screen A', pageId: 'p1', lines: ['Judged as: a form.'] })
    expect(merge(s, runOf({ pairs: [fine('structure')], firstLook: null })).info).toEqual(s.info)
    expect(merge(s, runOf({ firstLook: look([]) })).info).toEqual({})
    const only = markStale(s)
    expect([only.info, markStale(only) === only]).toEqual([{}, true])
  })
})

describe('SRS-24 FR-9.5 the information lines of a run that is out of date', () => {
  const look = { lines: ['Judged as: a form.'] }
  it('SRS-24 FR-9.5: they are not stored, and the old lines of the screen go', () => {
    const before = merge(emptyOpinionList(), runOf({ firstLook: look }))
    expect(before.info.A.lines).toEqual(look.lines)
    const both = merge(before, runOf({ firstLook: look }), { screen: B })
    const after = merge(both, runOf({ firstLook: { lines: ['Judged as: a tool.'] } }), { stale: true })
    expect(Object.keys(after.info)).toEqual(['B'])
    expect(merge(emptyOpinionList(), runOf({ firstLook: look }), { stale: true }).info).toEqual({})
    expect(merge(before, runOf({ firstLook: null }), { stale: true }).info).toEqual({})
  })
})

describe('SRS-24 AC-14, AC-15 what the follow-up found on an entry and its card', () => {
  const PLACE = { id: 'p1', name: 'Pro', path: ['Plans', 'Pro'] }
  const full = { cause: 'no_groups', place: PLACE, whole: false, impact: 'high', sharper: false }
  const run = (detail, over = {}) => runOf({ pairs: [{ ...pairRow('structure', 0.2, 0.9), ...(detail ? { detail } : {}) }], ...over })
  const card = (state, id = 'A|structure') => opinionCard(state.items[id])

  it('SRS-24 AC-14 FR-6.1: path, cause, advice, impact and place; no number of the model', () => {
    const c = card(merge(emptyOpinionList(), run(full)))
    expect(c).toMatchObject({
      message: 'It is not clear what belongs together', fix: { text: 'Group related parts and separate the groups' },
      impact: 'high', place: { id: 'p1', name: 'Pro' }, owner: { path: ['Screen A', 'Plans', 'Pro'] }, shapes: [{ id: 'A' }],
    })
    expect(`${c.message} ${c.fix.text}`).not.toMatch(/\d/)
  })

  it('SRS-24 AC-14 FR-3.8: without a cause no Try; a whole screen keeps the screen as path; a Hint has nothing', () => {
    const c = card(merge(emptyOpinionList(), run({ ...full, cause: null, place: null, whole: true, impact: null })))
    expect(c.fix).toBeUndefined()
    expect(c.impact).toBeUndefined()
    expect(c.place).toBeUndefined()
    expect(c.owner.path).toEqual(['Screen A'])
    expect(c.message).toBe(card(merge(emptyOpinionList(), run(null))).message)
    const hint = opinionCard({ ...merge(emptyOpinionList(), run(full)).items['A|structure'], level: 'hint' })
    expect(hint).not.toHaveProperty('fix')
    expect(hint).not.toHaveProperty('place')
    expect(hint.message.startsWith('Not sure: ')).toBe(true)
  })

  it('SRS-24 AC-15: a run of the same key keeps what its follow-up did not find; a changed screen keeps nothing', () => {
    const s = merge(emptyOpinionList(), run(full))
    expect(merge(s, run(null)).items['A|structure'].detail).toEqual(full)
    expect(merge(s, run({ cause: 'no_grid', place: null, whole: false, impact: null, sharper: false })).items['A|structure'].detail)
      .toEqual({ ...full, cause: 'no_grid' })
    expect(merge(s, run(null), { fingerprint: 'fp2' }).items['A|structure']).not.toHaveProperty('detail')
    expect(merge(s, runOf({ breakers: [breakerRow('overlap', 0.9)] })).items['A|structure']).toBe(s.items['A|structure'])
  })
})
