// SRS-24 FR-10 (AC-40, AC-41, AC-43, AC-44, AC-45, AC-50): the pure logic of an AI review record.
import '@/stores/__tests__/beautyMemoryStorage' // FIRST (the fixtures use the settings store)
import { describe, it, expect } from 'vitest'
import {
  newRecord, entriesOf, latestIds, lastOfScreenIds, statusOf, finishRecord, changedTag, sameFile, shownStatus, placeReviews,
} from '../aiReview'
import { breakerRow, pairRow, runOf } from './judgeBlockFixtures'

const rec = (over = {}) => ({ id: 'r1', screenId: 'A', fileId: 'f', status: 'finished', ...over })
const start = (id = 'r1') => newRecord({
  id, auto: false, session: 's1', target: { epoch: 1, fileId: 'f', pageId: 'p1' }, screenId: 'A', screenName: 'Screen A', now: 1,
})
const delivered = (over = {}) => ({ screen: { id: 'A', name: 'Screen A' }, pageId: 'p1', fingerprint: 'fp1', ...over })
const finish = (run, prev = null, over = {}) => finishRecord(start(), prev, { run, delivered: delivered(), pictureAt: 5, now: 9, ...over })
const problem = () => pairRow('structure', 0.2, 0.9)
const fine = () => ({ ...pairRow('structure', 0.9, 0.05, 'nothing'), judge: 'fine' })
const silent = () => ({ ...pairRow('structure', 0.5, 0.5, 'nothing'), judge: 'unsure' })
const replied = [{ ok: true, names: ['structure', 'structure_twin'] }]
const first = () => finish(runOf({ pairs: [problem()] })).record

describe('SRS-24 AC-43 the latest review of a screen', () => {
  it('SRS-24 AC-43: the last finished one; a later failed or stopped one changes nothing', () => {
    const list = [rec({ id: 'a' }), rec({ id: 'b', status: 'partial' }), rec({ id: 'c', status: 'failed' }), rec({ id: 'd', status: 'stopped' }),
      rec({ id: 'e', screenId: 'B' })]
    expect([...latestIds(list)]).toEqual(['b', 'e'])
    expect([...lastOfScreenIds(list)]).toEqual(['d', 'e'])
  })

  it('SRS-24 AC-43: the same board id in another file is another screen; without a file id it is the same one', () => {
    expect([...latestIds([rec({ id: 'a' }), rec({ id: 'b', fileId: 'g' })])]).toEqual(['a', 'b'])
    expect([...latestIds([rec({ id: 'a' }), rec({ id: 'b', fileId: null })])]).toEqual(['b'])
  })

  it('SRS-24 AC-43: a failed run with no answered request has no items and a fixed failure key', () => {
    const cases = [
      ['timeout', { failure: { stage: 'J-1', kind: 'timeout' } }],
      ['timeout', { failure: { stage: 'J-2', kind: 'run-limit' } }],
      ['limit', { failure: { stage: 'J-1', kind: 'http' }, limit: 'quota' }],
      ['picture', { failure: { stage: 'picture', kind: 'error' } }],
      ['error', { failure: { stage: 'J-1', kind: 'auth' } }],
    ]
    for (const [key, over] of cases) {
      const run = runOf({ status: 'failed', requestLog: [{ ok: false }], pairs: [problem()], ...over })
      expect(finish(run, first()).record).toMatchObject({ status: 'failed', failure: key, items: [] })
    }
  })

  it('SRS-24 AC-43: with one answered request it is partial, and a silent question is tagged unconfirmed', () => {
    const run = runOf({ status: 'failed', pairs: [silent()], requestLog: replied })
    expect(finish(run, first()).record).toMatchObject({ status: 'partial', failure: null, items: [{ question: 'structure', unconfirmed: true }] })
  })

  it('SRS-24 AC-43: a throw inside gives a failed record', () => {
    expect(finish(runOf({ pairs: 5 })).record).toMatchObject({ status: 'failed', failure: 'error', items: [] })
  })
})

describe('SRS-24 AC-45 the findings of the review before (FR-10.9)', () => {
  const next = (run, prev) => finish(run, prev).record.items

  it('SRS-24 AC-45: a question not asked this time is carried', () => {
    const items = next(runOf({ breakers: [breakerRow('clash', 0.9)] }), first())
    expect(items.map((i) => [i.question, !!i.carried, !!i.unconfirmed])).toEqual([['structure', true, false], ['clash', false, false]])
  })

  it('SRS-24 AC-45: asked without a usable answer is unconfirmed, and stays that, not carried, while not asked', () => {
    const tagged = finish(runOf({ pairs: [silent()], requestLog: replied }), first()).record
    expect(tagged.items[0]).toMatchObject({ unconfirmed: true })
    expect(tagged.items[0]).not.toHaveProperty('carried')
    const later = finish(runOf({}), tagged).record.items[0]
    expect(later).toMatchObject({ unconfirmed: true })
    expect(later).not.toHaveProperty('carried')
  })

  it('SRS-24 AC-45: a carried finding asked without a usable answer loses the carried tag', () => {
    const carried = finish(runOf({}), first()).record
    expect(carried.items[0].carried).toBe(true)
    const item = finish(runOf({ pairs: [silent()], requestLog: replied }), carried).record.items[0]
    expect(item).toMatchObject({ unconfirmed: true })
    expect(item).not.toHaveProperty('carried')
  })

  it('SRS-24 AC-45: a usable "fine" removes it', () => {
    expect(next(runOf({ pairs: [fine()] }), first())).toEqual([])
  })

  it('SRS-24 AC-50: on the same key the cause and place of the earlier review are kept', () => {
    const detail = { cause: 'x', place: { id: 'p', name: 'Plans', path: ['Plans'] }, impact: 'high' }
    const prev = finish(runOf({ pairs: [{ ...problem(), detail }] })).record
    expect(next(runOf({ pairs: [problem()] }), prev)[0].detail).toMatchObject(detail)
  })
})

describe('SRS-24 AC-50 what a record holds', () => {
  it('SRS-24 AC-50: no picture, no answer, no confidence and no request log', () => {
    const run = runOf({
      pairs: [problem()], breakers: [breakerRow('clash', 0.9)], requestLog: replied,
      picture: { name: 'Home', base64: 'AAAA', width: 1, height: 1 },
    })
    const json = JSON.stringify(finish(run).record)
    expect(json).not.toMatch(/base64|AAAA|answer|confidence|judge0|requestLog|probabilities/)
    expect(JSON.parse(json).items.map((i) => i.question).sort()).toEqual(['clash', 'structure'])
  })

  it('SRS-24 AC-50: the info lines are beside the record, not in it', () => {
    const got = finish(runOf({ firstLook: { lines: ['Seen: a form.'] } }))
    expect(got.info).toEqual(['Seen: a form.'])
    expect(JSON.stringify(got.record)).not.toContain('a form')
  })

  it('SRS-24 AC-43: the entries carry the screen and page of the record', () => {
    expect(entriesOf(first())[0]).toMatchObject({ id: 'A|structure', screenId: 'A', screenName: 'Screen A', pageId: 'p1', stale: false })
  })
})

describe('SRS-24 AC-40 how a run ended', () => {
  it('SRS-24 AC-40: a done run without a picture and an off run are stopped, not "nothing found"', () => {
    expect(statusOf(runOf({ picture: null }), delivered())).toMatchObject({ status: 'stopped', reason: 'none-asked' })
    expect(statusOf(runOf({ picture: null, notJudged: true }), delivered())).toMatchObject({ status: 'finished' })
    expect(statusOf(runOf({ status: 'off', offReason: 'key' }), null)).toMatchObject({ status: 'stopped', reason: 'off' })
    expect(statusOf(runOf({ status: 'off', offReason: 'none-asked' }), null)).toMatchObject({ reason: 'none-asked' })
    expect(statusOf(runOf({ status: 'aborted' }), null)).toMatchObject({ status: 'stopped', reason: 'stopped' })
    expect(statusOf(runOf(), null, true)).toMatchObject({ status: 'stopped', reason: 'stopped' })
    expect(statusOf(runOf(), null)).toMatchObject({ status: 'failed', failure: 'error' })
    expect(statusOf(undefined, null)).toMatchObject({ status: 'failed' })
  })
})

describe('SRS-24 AC-44 changed since', () => {
  const watch = { session: 's1', epoch: 1, fileId: 'f', lastEditAt: 0 }
  const done = () => first()

  it('SRS-24 AC-44: no tag before an edit; "changed" when the last edit is at or after the picture', () => {
    expect(changedTag(done(), { ...watch, lastEditAt: 4 })).toBeNull()
    expect(changedTag(done(), { ...watch, lastEditAt: 5 })).toBe('changed')
    expect(changedTag(done(), { ...watch, lastEditAt: 7 })).toBe('changed') // after the picture, before the end at 9
  })

  it('SRS-24 AC-44: "maybe" for another session, epoch or file', () => {
    for (const other of [{ session: 's2' }, { epoch: 2 }, { fileId: 'g' }]) {
      expect(changedTag(done(), { ...watch, ...other })).toBe('maybe')
    }
  })

  it('SRS-24 AC-44, AC-50: a record stored as running reads as stopped unless its run is going', () => {
    expect(shownStatus(start(), { ...watch, running: ['r1'] })).toBe('running')
    expect(shownStatus(start(), { ...watch, running: [] })).toBe('stopped') // this session too
    expect(shownStatus(start(), { ...watch, session: 's2', running: [] })).toBe('stopped')
  })

  it('SRS-24 AC-44: the same file is the same file after a reload; without an id only the run that made it can tell', () => {
    expect(sameFile(done(), { ...watch, session: 's2', epoch: 9 })).toBe(true)
    expect(sameFile(done(), { ...watch, fileId: 'g' })).toBe(false)
    expect(sameFile({ ...done(), fileId: null }, watch)).toBe(true)
    expect(sameFile({ ...done(), fileId: null }, { ...watch, epoch: 2 })).toBe(false)
  })
})

describe('SRS-24 AC-40 which tool call a record belongs to', () => {
  const judge = (toolCallId, extra = {}) => ({ toolName: 'beauty-judge', toolCallId, ...extra })
  const r = (id, toolCallId) => ({ id, toolCallId })

  it('SRS-24 AC-40: top-level and nested calls match once each; a repeated id takes the next record', () => {
    const nested = judge('c1')
    const calls = [judge('c1'), { toolName: 'designer', toolCallId: 'd', toolCalls: [nested] }]
    const { byCall, loose } = placeReviews(calls, [r('a', 'c1'), r('b', 'c1')])
    expect([byCall.get(calls[0]).id, byCall.get(nested).id, loose]).toEqual(['a', 'b', []])
  })

  it('SRS-24 AC-40: a refused call and another tool with the same id match nothing; unmatched records are loose', () => {
    const calls = [{ toolName: 'other', toolCallId: 'c1' }, judge('c2'), judge(undefined)]
    const { byCall, loose } = placeReviews(calls, [r('a', 'c1'), r('b', null)])
    expect(byCall.size).toBe(0)
    expect(loose.map((x) => x.id)).toEqual(['a', 'b'])
  })
})
