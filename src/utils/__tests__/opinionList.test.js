// SRS-24 AC-14, AC-15 (FR-6.1, FR-6.2, FR-6.5 to FR-6.7): the pure list logic of the Opinion findings.
import '@/stores/__tests__/beautyMemoryStorage' // FIRST (the fixtures use the settings store)
import { describe, it, expect } from 'vitest'
import {
  CONFIRMED_MAX, IMPACTS_MAX, emptyOpinionList, answeredQuestions, mergeRun, markStale, pruneConfirmed, opinionCard, ignoredOpinionCard, impactOfKey,
} from '../opinionList'
import { judgementKey, opinionIgnoreKey } from '../judgeBlock'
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
    expect(one.key).toBe(judgementKey({ question: 'structure', unitId: 'A', outcome: 'perceptual', version: run.version, fingerprint: 'fp1' }))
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
