// SRS-24 FR-10 to FR-12: what the AI review card and the box of Page check show, from a stored record.
import { describe, it, expect } from 'vitest'
import { reviewCardView, aiBox } from '../aiReviewView'
import { timeText } from '@/assets/reviewTexts'
import { emptyGuardrailsV2, withLevelSwitch, withTypeOn } from '../guardrailSettings'

const NOW = new Date(2026, 11, 29, 23, 0).getTime()
const AT = new Date(2026, 11, 29, 22, 54).getTime()
const item = (question, over = {}) => ({
  rule: `J:${question}`, question, outcome: 'perceptual', level: 'warning', key: `j${question}`, ignoreKey: `J:${question}@u1`, at: 1, ...over,
})
const record = (items = [item('structure')], over = {}) => ({
  v: 1, id: 'r1', toolCallId: 'c1', auto: false, session: 's', epoch: 0, fileId: 'f', pageId: 'p', screenId: 'u1', screenName: 'Pricing',
  startedAt: AT, pictureAt: AT, cut: false, status: 'finished', failure: null, reason: null, provider: 'openai', notJudged: false, items, ...over,
})
const watch = { session: 's', epoch: 0, fileId: 'f', lastEditAt: 0, running: ['r1'] }
const none = { ignored: {}, dismissed: {} }
const view = (r = record(), over = {}) => reviewCardView(r, {
  latest: true, lastOfScreen: true, watch, file: none, v2: emptyGuardrailsV2(), now: NOW, ...over,
})

describe('SRS-24 AC-41 the scope line (FR-10.2)', () => {
  const time = timeText(AT, NOW)

  it.each([
    ['asked', {}, `Covers this screen only, as it looked at ${time}. AI opinions, so they can be wrong.`],
    ['automatic', { auto: true }, `Covers this screen only. Ran after the agent changed it at ${time}. AI opinions, so they can be wrong.`],
    ['tall', { cut: true }, `Covers the top part of this screen only, as it looked at ${time}. AI opinions, so they can be wrong.`],
    ['tall and automatic', { cut: true, auto: true }, `Covers the top part of this screen only. Ran after the agent changed it at ${time}. AI opinions, so they can be wrong.`],
    ['running', { status: 'running' }, 'Covers this screen only. AI opinions, so they can be wrong.'],
    ['failed before a picture', { status: 'failed', failure: 'picture', pictureAt: null }, 'Covers this screen only. AI opinions, so they can be wrong.'],
  ])('SRS-24 AC-41: %s', (_, over, scope) => {
    expect(view(record([], over)).scope).toBe(scope)
  })

  it('SRS-24 AC-41: the time is a clock time, and on another day the date is added', () => {
    expect(time).toMatch(/^10:54\sPM$/)
    const later = new Date(2026, 11, 30, 9, 0).getTime()
    expect(view(record(), { now: later }).scope).toContain(`${time} on Dec 29.`)
  })

  it('SRS-24 FR-10.8: the text of each way of not finishing', () => {
    const note = (over) => view(record([], over)).note
    const tail = ', so there are no opinions on this screen. Your design is unchanged.'
    expect(note({ status: 'failed', failure: 'timeout' })).toBe(`OpenAI did not answer in time${tail}`)
    expect(note({ status: 'failed', failure: 'limit', provider: 'openrouter' })).toBe(`OpenRouter refused the request because a limit of the account was reached${tail}`)
    expect(note({ status: 'failed', failure: 'picture' })).toBe(`The picture of this screen could not be made${tail}`)
    expect(note({ status: 'failed', failure: 'error', provider: null })).toBe(`The review did not finish${tail}`)
    expect(note({ status: 'failed', failure: 'timeout', provider: null })).toBe(`The decision model did not answer in time${tail}`)
    expect(note({ status: 'stopped', reason: 'stopped' })).toBe('Review stopped')
    expect(note({ status: 'stopped', reason: 'none-asked' })).toBe('Review stopped: no Opinion rule is on for this review.')
    expect(note({ status: 'partial' })).toBe('The review stopped early, so some questions have no answer')
    expect(note({ status: 'running' })).toBe('Reviewing this screen\u2026')
    expect(note({})).toBeNull()
  })
})

describe('SRS-24 AC-42, AC-43 open, collapsed and replaced (FR-10.5, FR-10.6)', () => {
  it('SRS-24 AC-42: asked and latest is open; automatic is collapsed; replaced is collapsed; a toggle wins in all three', () => {
    const cases = [[record(), true, true], [record(undefined, { auto: true }), true, false], [record(), false, false]]
    for (const [r, latest, open] of cases) {
      expect(view(r, { latest }).open).toBe(open)
      expect([view(r, { latest, toggle: true }).open, view(r, { latest, toggle: false }).open]).toEqual([true, false])
    }
    expect(view(record([])).canToggle).toBe(false) // nothing to open
    expect(view(record([], { status: 'failed', failure: 'error' })).canToggle).toBe(false)
  })

  it('SRS-24 AC-43: only the latest has ignore, restore, ask and review again; an older card keeps Show', () => {
    const changed = { ...watch, lastEditAt: AT + 1 }
    const latest = view(record(), { watch: changed })
    expect(latest.actions).toEqual({ show: true, ignore: true, restore: true })
    expect([latest.ask.label, latest.reviewAgain, latest.older]).toEqual(['Ask the agent to fix this one', true, false])
    const older = view(record(), { watch: changed, latest: false })
    expect(older.actions).toEqual({ show: true, ignore: false, restore: false })
    expect([older.ask, older.reviewAgain, older.older, older.confirmOnly]).toEqual([null, false, true, false])
  })

  it('SRS-24 AC-43: a card of another file is read only, Show included, and nothing of this file is ignored on it', () => {
    const file = { ignored: { 'J:structure@u1': { reason: 'hide' } }, dismissed: {} }
    const got = view(record(undefined, { fileId: 'other' }), { file })
    expect(got.actions).toEqual({ show: false, ignore: false, restore: false })
    expect([got.cards.length, got.ignored.length, got.ask, got.reviewAgain, got.tryAgain]).toEqual([1, 0, null, false, false])
  })

  it('SRS-24 AC-44: the tag says changed or may have changed, and offers a new review', () => {
    expect(view().tag).toBeNull()
    expect(view(record(), { watch: { ...watch, lastEditAt: AT } }).tag).toBe('The page has changed since this review')
    const reloaded = view(record(), { watch: { ...watch, session: 'next' } })
    expect([reloaded.tag, reloaded.reviewAgain]).toEqual(['The page may have changed since this review', true])
    expect(view(record(undefined, { status: 'running' }), { watch: { ...watch, session: 'next', running: [] } }).note).toBe('Review stopped')
  })

  it('SRS-24 AC-43, FR-12.3: Try again only on the last review of the screen; its text is a message to send', () => {
    const failed = record([], { status: 'failed', failure: 'timeout' })
    expect(view(failed).tryAgain).toBe(true)
    expect(view(failed, { lastOfScreen: false }).tryAgain).toBe(false)
    expect(view(failed).againText).toBe('Review the "Pricing" screen again.')
  })
})

describe('SRS-24 AC-45 the findings of a card and its request (FR-10.3, FR-10.10)', () => {
  const items = [
    item('structure'), item('similarity', { detail: { impact: 'high' } }), item('colour', { carried: true }),
    item('craft', { level: 'hint' }), item('overlap', { level: 'issue', outcome: 'breaker', unconfirmed: true }),
    item('engagement'), item('proximity'),
  ]
  const file = { ignored: { 'J:engagement@u1': { reason: 'hide' } }, dismissed: { jproximity: { reason: 'meant' } } }

  it('SRS-24 AC-45: ask holds exactly the open, confirmed Issues and Warnings; High first, unconfirmed last', () => {
    const got = view(record(items), { file, v2: withLevelSwitch(emptyGuardrailsV2(), 'J:craft', 'hint', 'show', true) })
    expect(got.cards.map((c) => c.key)).toEqual(['jsimilarity', 'jstructure', 'jcolour', 'joverlap'])
    expect(got.hints.map((c) => c.key)).toEqual(['jcraft'])
    expect([got.ignored.length, got.dismissed.length]).toEqual([1, 1])
    expect(got.ask.label).toBe('Ask the agent to fix these 3')
    expect(got.ask.text.split('\n')).toHaveLength(4)
    expect(got.ask.text).not.toContain('Colours overlap')
    expect(got.countText).toBe('1 issue, 3 warnings')
    expect([got.confirmOnly, got.reviewAgain]).toEqual([false, false])
  })

  it('SRS-24 AC-45: with only unconfirmed left there is no ask, the card says to review again', () => {
    const got = view(record([item('structure', { unconfirmed: true })]))
    expect([got.ask, got.confirmOnly, got.reviewAgain, got.tag]).toEqual([null, true, true, null])
  })

  it('SRS-24 AC-41: hidden by Show me says so, never "No issues or warnings"; an almost empty picture says "Not judged"', () => {
    const off = withTypeOn(emptyGuardrailsV2(), 'opinion', false)
    expect(view(record(), { v2: off }).emptyText).toBe('1 finding is hidden by your Guardrails settings.')
    expect(view(record([item('structure'), item('colour')]), { v2: off }).emptyText).toBe('2 findings are hidden by your Guardrails settings.')
    expect(view(record([], { notJudged: true }), { info: ['Not judged: the picture is almost empty.'] })).toMatchObject({
      emptyText: 'Not judged: the picture is almost empty.', info: [],
    })
    expect(view(record([])).emptyText).toBe('No issues or warnings on this screen.')
    const hintOff = withLevelSwitch(emptyGuardrailsV2(), 'J:craft', 'hint', 'show', false)
    expect(view(record([item('craft', { level: 'hint' })]), { v2: hintOff }).emptyText).toBe('No issues or warnings on this screen.')
  })

  it('SRS-24 AC-32: the lines of the first look are on the latest card while the page is unchanged', () => {
    const info = ['Judged as: a form.']
    expect(view(record(), { info }).info).toEqual(info)
    expect(view(record(), { info, latest: false }).info).toEqual([])
    expect(view(record(), { info, watch: { ...watch, lastEditAt: AT } }).info).toEqual([])
  })

  it('SRS-24 FR-9.7: two faults of one cause are one card and count once', () => {
    const got = view(record([item('overlap', { level: 'issue', outcome: 'breaker' }), item('cut_off')]))
    expect(got.cards.map((c) => c.rule)).toEqual(['J:overlap'])
    expect(got.ask.label).toBe('Ask the agent to fix this one')
  })
})

describe('SRS-24 AC-46, AC-47 ignore, and the box of Page check (FR-11.6, FR-12.1)', () => {
  const first = record([item('structure')])
  const second = record([item('structure'), item('craft', { level: 'hint' })], { id: 'r2' })
  const box = (list, over = {}) => aiBox(list, { watch, file: none, v2: emptyGuardrailsV2(), pageId: 'p', now: NOW, ...over })

  it('SRS-24 AC-46: an ignore key hides the finding in every card of the screen and in the box; removing it brings it back', () => {
    const ignored = { ignored: { 'J:structure@u1': { reason: 'hide' } }, dismissed: {} }
    expect([view(first, { file: ignored }).cards, view(second, { file: ignored }).cards]).toEqual([[], []])
    expect(box([first, second], { file: ignored }).lines).toEqual([])
    expect([view(first).cards.length, view(second).cards.length, box([first, second]).findings]).toEqual([1, 1, 1])
  })

  it('SRS-24 AC-47: the box lists the latest reviews with open findings of this page and file', () => {
    const other = record([item('structure')], { id: 'r3', screenId: 'u2', screenName: 'Other', pageId: 'p2' })
    const hintOnly = record([item('craft', { level: 'hint' })], { id: 'r4', screenId: 'u4' })
    const elsewhere = record([item('structure')], { id: 'r5', screenId: 'u5', fileId: 'other' })
    const failed = record([], { id: 'r6', status: 'failed', failure: 'error' })
    const got = box([first, second, other, hintOnly, elsewhere, failed])
    expect(got.lines.map((l) => [l.id, l.screenName, l.open])).toEqual([['r2', 'Pricing', 1]])
    expect([got.screens, got.findings]).toEqual([1, 1])
    expect(box([first, other], { pageId: 'p2' }).lines.map((l) => l.id)).toEqual(['r3'])
  })
})

describe('SRS-24 review round 1', () => {
  it('SRS-24 AC-41: with everything ignored or dismissed the card says no open issues or warnings', () => {
    const ignored = { ignored: { 'J:structure@u1': { reason: 'hide' } }, dismissed: {} }
    const dismissed = { ignored: {}, dismissed: { jstructure: { reason: 'meant' } } }
    for (const file of [ignored, dismissed]) expect(view(record(), { file }).emptyText).toBe('No open issues or warnings on this screen.')
    expect(view(record([]), { file: ignored }).emptyText).toBe('No issues or warnings on this screen.')
    expect(view(record([item('structure')], { notJudged: true }), { file: ignored }).emptyText).toBe('Not judged: the picture is almost empty.')
    const two = record([item('structure'), item('colour')])
    const v2 = withLevelSwitch(emptyGuardrailsV2(), 'J:colour', 'warning', 'show', false)
    expect(view(two, { file: ignored, v2 }).emptyText).toBe('1 finding is hidden by your Guardrails settings.')
  })

  it.each(['running', 'failed', 'stopped', 'finished'])('SRS-24 AC-44 FR-10.7: a %s card has the tag too', (status) => {
    const r = record([], { status, failure: status === 'failed' ? 'error' : null })
    expect(view(r, { watch: { ...watch, lastEditAt: AT } }).tag).toBe('The page has changed since this review')
    expect(view(r, { watch: { ...watch, fileId: 'other' } }).tag).toBe('The page may have changed since this review')
    expect(view(r, { watch: { ...watch, lastEditAt: AT } }).reviewAgain).toBe(status === 'finished')
  })
})
