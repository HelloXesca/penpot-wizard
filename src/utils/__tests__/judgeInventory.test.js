// SRS-24 FR-9.5, FR-9.11, FR-9.13, FR-7.4: what the first request saw, as words.
import { describe, it, expect } from 'vitest'
import {
  INFO_MAX, BLANK_ENDED_LINE, BLANK_SEEN_LINE, INVENTORY_LABEL, KIND_NOUN, NEEDS, readInventory, knownKind,
  judgedAs, seenSentence, missingParts, infoLines,
} from '../judgeInventory'
import { QUESTION_SET } from '../../assets/judgeQuestions'

const IDS = QUESTION_SET.firstLook.inventory.map((q) => q.id)
const noul = (p) => ({ type: 'noul', p })
const kind = (value, confidence = 0.9) => ({ type: 'choice', value, confidence, probabilities: {} })

describe('SRS-24 AC-30 what is seen', () => {
  it('SRS-24 AC-30: every inventory question has a label', () => {
    expect(Object.keys(INVENTORY_LABEL)).toEqual(IDS)
  })

  it('SRS-24 AC-30: seen from 0.8, not seen from 0.2 down; anything else is unclear', () => {
    const answers = {
      has_header: noul(0.8), has_navigation: noul(0.79), has_tabs: noul(0.2), has_sidebar: noul(0.21),
      has_hero: null, has_areas: { type: 'choice', value: 'x' }, has_footer: noul(1.4),
    }
    expect(readInventory(answers, [...Object.keys(answers), 'has_card'])).toEqual({
      seen: ['has_header'], notSeen: ['has_tabs'],
      unclear: ['has_navigation', 'has_sidebar', 'has_hero', 'has_areas', 'has_footer', 'has_card'],
    })
  })

  it('SRS-24 AC-30: the sentence names only what is seen, in the order of the appendix', () => {
    expect(seenSentence(['has_button', 'has_header', 'nope'])).toBe('Seen: header, button')
    expect(seenSentence([])).toBe('')
    expect(seenSentence(undefined)).toBe('')
  })
})

describe('SRS-24 AC-26 the line of the kind of screen', () => {
  it('SRS-24 AC-26: every kind has its noun, with and without wireframe', () => {
    const options = Object.keys(QUESTION_SET.firstLook.picture.find((q) => q.id === 'screen_kind').criteria)
    expect(Object.keys(KIND_NOUN)).toEqual(options.filter((k) => k !== 'other'))
    for (const [k, noun] of Object.entries(KIND_NOUN)) {
      expect(judgedAs(k, false)).toBe(`Judged as: ${noun}`)
      expect(judgedAs(k, null)).toBe(`Judged as: ${noun}`)
      expect(judgedAs(k, true)).toBe(`Judged as: a wireframe of ${noun}`)
    }
    expect(judgedAs(null, true)).toBe('Judged as: a wireframe')
    expect(judgedAs(null, false)).toBe('')
  })

  it('SRS-24 AC-26: no kind for "other", under 0.8, or against the medium of the agent', () => {
    expect(knownKind(kind('form'), 'website')).toBe('form')
    expect(knownKind(kind('form', 0.8), 'website')).toBe('form')
    for (const a of [kind('other'), kind('form', 0.79), kind('form', null), kind('toString'), null, noul(0.9)]) {
      expect(knownKind(a, 'website')).toBeNull()
    }
    expect(knownKind(kind('form'), 'ad')).toBeNull()
    expect(knownKind(kind('form'), 'poster')).toBeNull()
    expect(knownKind(kind('promo'), 'website')).toBeNull()
    expect(knownKind(kind('promo'), 'app')).toBeNull()
    expect(knownKind(kind('promo'), 'poster')).toBe('promo')
    expect(knownKind(kind('collection'), 'ad')).toBe('collection')
    expect(knownKind(kind('form'), 'other')).toBe('form')
  })
})

describe('SRS-24 AC-32 what a kind of screen usually needs', () => {
  const missing = (over) => missingParts({ kind: 'landing', notSeen: ['has_heading', 'has_cta'], ...over })

  it('SRS-24 AC-32: each need gives its line only when clearly not seen', () => {
    for (const [k, needs] of Object.entries(NEEDS)) {
      const all = needs.flat()
      expect(missingParts({ kind: k, notSeen: all }), k).toHaveLength(needs.length)
      expect(missingParts({ kind: k, notSeen: [] }), k).toEqual([])
    }
    expect(missing({})).toEqual(['No heading is seen.', 'No call to action is seen.'])
    expect(missingParts({ kind: 'dashboard', notSeen: ['has_chart'] })).toEqual([])
    expect(missingParts({ kind: 'dashboard', notSeen: ['has_chart', 'has_table'] })).toEqual(['No chart or table is seen.'])
    expect(missingParts({ kind: 'tool', notSeen: IDS })).toEqual([])
    expect(missingParts({ kind: 'collection', notSeen: IDS })).toEqual([])
    expect(missingParts({ kind: null, notSeen: IDS })).toEqual([])
  })

  it('SRS-24 AC-32: none on a cut picture and none when the two readings of the action contradict', () => {
    expect(missing({ cut: true })).toEqual([])
    for (const mainAction of ['one_clear', 'several_compete', 'hard_to_find']) expect(missing({ hasCta: 'notSeen', mainAction })).toEqual([])
    expect(missing({ hasCta: 'seen', mainAction: 'none_needed' })).toEqual([])
    expect(missing({ hasCta: 'notSeen', mainAction: null })).toHaveLength(2)
    expect(missing({ hasCta: 'notSeen', mainAction: 'none_needed' })).toHaveLength(2)
  })
})

describe('SRS-24 AC-17 the information lines', () => {
  const look = (over = {}) => ({
    blank: null, wireframe: false, kind: 'landing', seen: ['has_header', 'has_button'], notSeen: ['has_heading', 'has_cta'],
    cut: false, mainAction: null, ...over,
  })

  it('SRS-24 AC-25: the lines, and the two lines of an almost empty picture', () => {
    expect(infoLines(look())).toEqual(['Judged as: a landing page. Seen: header, button.', 'No heading is seen.', 'No call to action is seen.'])
    expect(infoLines(look({ blank: 'seen' }))[0]).toBe(BLANK_SEEN_LINE)
    expect(infoLines(look({ blank: 'ended' }))).toEqual([BLANK_ENDED_LINE])
    expect(infoLines(look({ kind: null, seen: [], notSeen: [] }))).toEqual([])
    expect(infoLines(look({ kind: null, notSeen: [] }))).toEqual(['Seen: header, button.'])
    expect(infoLines(null)).toEqual([])
  })

  it('SRS-24 AC-17: over the room the missing parts go first, then what is seen, then the kind', () => {
    const full = infoLines(look({ blank: 'seen' }))
    const size = full.join('\n').length
    expect(infoLines(look({ blank: 'seen' }), size)).toEqual(full)
    expect(infoLines(look({ blank: 'seen' }), size - 1)).toEqual(full.slice(0, -1))
    expect(infoLines(look({ blank: 'seen' }), size - 'No call to action is seen.'.length - 2)).toEqual(full.slice(0, 2))
    const bare = full[0].length + 1 + 'Judged as: a landing page.'.length
    expect(infoLines(look({ blank: 'seen' }), bare)).toEqual([BLANK_SEEN_LINE, 'Judged as: a landing page.'])
    expect(infoLines(look({ blank: 'seen' }), bare - 1)).toEqual([BLANK_SEEN_LINE])
    expect(infoLines(look({ blank: 'seen' }), 5)).toEqual([])
  })

  it('SRS-24 AC-17: with everything seen the lines stay within 600', () => {
    const lines = infoLines(look({ seen: IDS, wireframe: true, blank: 'seen' }))
    expect(lines.join('\n').length).toBeLessThanOrEqual(INFO_MAX)
    expect(lines.length).toBeGreaterThan(0)
  })
})
