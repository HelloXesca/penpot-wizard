// SRS-24 FR-11.4, FR-11.7, AC-48: the groups of Page check.
import { describe, it, expect } from 'vitest'
import { groupFindings, groupedOrder, requestCards, groupRange, groupView } from '@/utils/findingGroups'
import { fixRequest } from '@/utils/beautySuggestions'

const F = (key, over = {}) => ({
  key, rule: 'B-1', level: 'warning', shapes: [{ id: `s-${key}`, name: 'Buy' }], container: { id: 'c', name: 'Button' },
  owner: { id: 'u1', path: ['Home'] }, measured: {}, message: `m ${key}`, fix: { text: 'Move it' }, ...over,
})
const keys = (groups) => groups.map((g) => g.findings.map((f) => f.key))
const view = (list) => groupView({ id: 'g', findings: list })
const of = (rule, measured, over = {}) => measured.map((m, i) => F(`k${i}`, { rule, measured: m, ...over }))

describe('SRS-24 FR-11.4 which findings are one group', () => {
  it('SRS-24 AC-48: 12 findings of one rule are one group and count as 12', () => {
    const groups = groupFindings(Array.from({ length: 12 }, (_, i) => F(`k${i}`)))
    expect(groups).toHaveLength(1)
    expect(groupView(groups[0])).toMatchObject({ count: 12, title: 'Off centre, 12 places', level: 'warning' })
    expect(groupFindings([])).toEqual([])
  })

  it('SRS-24 FR-11.4: a group stands where its first place stood and keeps the order of its places', () => {
    const list = [F('high', { rule: 'B-2', impact: 'high' }), F('a'), F('b', { rule: 'B-2' }), F('c', { rule: 'B-3' }), F('d')]
    expect(keys(groupFindings(list))).toEqual([['high', 'b'], ['a', 'd'], ['c']])
    expect(groupedOrder(list).map((f) => f.key)).toEqual(['high', 'b', 'a', 'd', 'c'])
  })

  it('SRS-24 FR-11.4: B-5 line length, line height and type sizes are three groups, each under its own name and effect', () => {
    const list = of('B-5', [{ cpl: 90 }, { lineHeight: 1 }, { spread: 1 }, { cpl: 95 }])
    const groups = groupFindings(list)
    expect(keys(groups)).toEqual([['k0', 'k3'], ['k1'], ['k2']])
    expect(groups.map((g) => groupView(g).name)).toEqual(['Line length', 'Type sizes too close', 'Type sizes too close'])
    expect(new Set(groups.map((g) => groupView(g).effect)).size).toBe(3)
  })

  it('SRS-24 FR-11.4: variants, shown levels and ignore reasons split a group; a confirmed hint joins the warnings', () => {
    expect(groupFindings(of('Q-1', [{ kind: 'centre' }, { kind: 'margins' }]))).toHaveLength(2)
    expect(groupFindings([F('a', { level: 'hint', shownLevel: 'warning' }), F('b')])).toHaveLength(1)
    expect(groupFindings([F('a', { shownLevel: 'hint' }), F('b', { shownLevel: 'warning' })])).toHaveLength(2)
    expect(groupFindings([F('a', { ignoredReason: 'hide' }), F('b', { ignoredReason: 'not-a-problem' })])).toHaveLength(2)
  })
})

describe('SRS-24 FR-11.4 what a group says', () => {
  it('SRS-24 FR-11.4: the group gives the smallest and the largest measurement', () => {
    expect(groupRange(of('B-1', [{ offset: 2 }, { offset: 6 }, { offset: 4 }]))).toBe('Distance from the centre: from 2 px to 6 px.')
    expect(groupRange(of('B-1', [{ offset: 4 }, { offset: 4 }]))).toBe('Distance from the centre: 4 px in every place.')
  })

  it.each([
    ['B-2', [{ max: 1 }, { max: 2 }], 'Out of line by: from 1 px to 2 px.'],
    ['B-3', [{ gaps: [8, 9] }, { gaps: [40, 43, 41] }], 'Gaps differ by: from 1 px to 3 px.'],
    ['B-3', [{ gaps: [8, 9] }, { gaps: [40, 41] }], 'Gaps differ by: 1 px in every place.'],
    ['B-4', [{ ratio: 2.149 }, { ratio: 3.5 }], 'Contrast: from 2.15 : 1 to 3.5 : 1.'],
    ['B-5', [{ cpl: 30.4 }, { cpl: 92 }], 'Characters per line: from 30 to 92.'],
    ['B-5', [{ lineHeight: 0.9 }, { lineHeight: 2.4 }], 'Line height: from 0.9 to 2.4.'],
    ['Q-1', [{ kind: 'centre', offset: 3 }, { kind: 'centre', offset: 5 }], 'Distance from the centre: from 3 px to 5 px.'],
    ['Q-2', [{ kind: 'edge', sides: [{ side: 'left', d: 2 }, { side: 'top', d: 7 }] }, { kind: 'edge', sides: [{ side: 'left', d: 5 }] }], 'Distance from the edge: from 2 px to 7 px.'],
    ['Q-3', [{ kind: 'empty', side: 'below', top: 8, bottom: 40 }, { kind: 'empty', side: 'above', top: 60, bottom: 4 }], 'Empty space: from 40 px to 60 px.'],
    ['Q-5', [{ kind: 'crowded', gap: 2 }, { kind: 'crowded', gap: 6 }], 'Gap: from 2 px to 6 px.'],
    ['Q-6', [{ kind: 'overflow', wider: 12, taller: 3 }, { kind: 'overflow', wider: 0, taller: 30 }], 'Too big by: from 12 px to 30 px.'],
    ['Q-9', [{ kind: 'text', fontSize: 9 }, { kind: 'text', fontSize: 11 }], 'Font size: from 9 px to 11 px.'],
    ['Q-9', [{ kind: 'target', size: 20 }, { kind: 'target', size: 40 }], 'Smaller side: from 20 px to 40 px.'],
    ['Q-10', [{ kind: 'radius', inner: 8 }, { kind: 'radius', inner: 16 }], 'Corner radius: from 8 px to 16 px.'],
  ])('SRS-24 FR-11.4: the range of %s', (rule, measured, text) => {
    expect(groupRange(of(rule, measured))).toBe(text)
  })

  it('SRS-24 FR-11.4: a font size just under the limit is not rounded up to it', () => {
    expect(groupRange(of('Q-9', [{ kind: 'text', fontSize: 11.96 }, { kind: 'text', fontSize: 11.96 }]))).toBe('Font size: 11.96 px in every place.')
  })

  it('SRS-24 FR-11.4: no range over numbers that do not compare', () => {
    expect(groupRange(of('Q-9', [{ kind: 'text', fontSize: 9 }, { kind: 'target', size: 40 }]))).toBeNull()
    expect(groupRange(of('Q-6', [{ kind: 'overflow', wider: 1, taller: 1 }, { kind: 'collision', overlapX: 4, overlapY: 4 }]))).toBeNull()
    expect(groupRange(of('B-8', [{ deviation: 20 }, { deviation: 30 }]))).toBeNull()
    expect(groupRange(of('B-1', [{ offset: 2 }, {}]))).toBeNull()
  })

  it('SRS-24 FR-11.4: impact, the AI review line and "May be out of date" are on the group only when true for all its places', () => {
    const all = view([F('a', { impact: 'high', confirmed: true, stale: true }), F('b', { impact: 'high', confirmed: true, stale: true })])
    expect(all).toMatchObject({ impact: 'high', source: 'Measured. An AI review noticed it too.', stale: true })
    const one = view([F('a', { impact: 'high', confirmed: true, stale: true }), F('b', { impact: 'low' })])
    expect(one).toMatchObject({ impact: null, source: 'Measured', stale: false })
    expect(view([F('a'), F('b')]).impact).toBeNull()
  })

  it('SRS-24 FR-11.4: Try is the fix when every place has the same one, else the fixed sentence, else nothing', () => {
    expect(view([F('a'), F('b')]).fix).toBe('Move it.')
    const differs = 'The fix differs per place. List the places to see it.'
    expect(view([F('a'), F('b', { fix: { text: 'Other' } })]).fix).toBe(differs)
    expect(view([F('a'), F('b', { fix: null })]).fix).toBe(differs)
    expect(view([F('a', { fix: null }), F('b', { fix: null })]).fix).toBeNull()
  })

  it('SRS-24 FR-11.4: What is the description of the rule, and the shapes are each listed once', () => {
    const v = view([F('a'), F('b')])
    expect(v.what).toBe('Content sits slightly off the centre of its box.')
    expect(v.shapeIds).toEqual(['s-a', 'c', 's-b'])
  })
})

describe('SRS-24 FR-11.4 a variant the description of its rule does not fit', () => {
  it.each([
    ['B-5', { cpl: 30 }, 'Lines of text are too long or too short to read well: 45 to 75 characters per line read best.'],
    ['B-5', { lineHeight: 1 }, 'Line height is too tight or too loose: 1.2 to 2 reads best.'],
    ['B-5', { spread: 1.4 }, 'Type sizes follow no common ratio.'],
    ['B-9', { colours: 9 }, 'One part of the design uses more different values than usual.'],
    ['B-9', { grid: 4, value: 7 }, 'Values are off the pixel grid that the rest follows.'],
    ['B-9', { sizes: [16, 24] }, 'Icons that should match use different sizes or stroke widths.'],
    ['Q-1', { kind: 'centre' }, 'A wide part sits off centre in its box.'],
    ['B-1', { offset: 0.8 }, 'Content sits slightly off the centre of its box.'],
    ['B-2', { edge: 'centre', max: 1 }, 'Edges or centres that should line up are off by 2 px or less.'],
    ['B-5', { sizes: [14, 15], ratio: 1.07 }, 'Two text sizes differ too little to read as different levels.'],
    ['B-6', { inside: 16, between: 24 }, 'The gap between cards is not clearly larger than the gaps inside them.'],
    ['B-10T', { distance: 40 }, 'The main subject is not in the centre, nor near where the thirds lines cross.'],
    ['Q-9', { kind: 'text', fontSize: 9 }, 'A text is smaller than 12 px, or a control on a mobile screen is smaller than 44 px.'],
  ])('SRS-24 FR-11.4: the What of %s %o is true for its places', (rule, measured, text) => {
    expect(view(of(rule, [measured, measured])).what).toBe(text)
  })

  it('SRS-24 FR-11.4: type sizes that are close and type sizes with no common ratio are two groups', () => {
    expect(groupFindings(of('B-5', [{ sizes: [14, 15], ratio: 1.07 }, { sizes: [12, 18], spread: 1.4 }]))).toHaveLength(2)
  })
})

describe('SRS-24 FR-11.7 the order of the request', () => {
  it('SRS-24 FR-11.7: the request order is the grouped order', () => {
    const warnings = Array.from({ length: 25 }, (_, i) => F(`k${i}`, { rule: ['B-1', 'B-2', 'B-3'][i % 3] }))
    const v = { issues: [F('i', { level: 'issue', rule: 'B-4' })], warnings }
    const cards = requestCards(v)
    expect(cards.map((f) => f.key)).toEqual(['i', ...groupedOrder(warnings).map((f) => f.key)])
    expect(fixRequest(cards).list).toEqual(cards.slice(0, 20))
  })
})

describe('SRS-26 FR-4.2 Reuse groups', () => {
  const asset = (id) => ({ type: 'colour', id, libraryId: 'acme', libraryName: 'Acme DS', name: 'Danger / Red', value: { color: '#d92d20', opacity: 1 } })
  const R1 = (key, extra = {}) => ({ key, rule: 'R-1', level: 'warning', shapes: [{ id: `s-${key}`, name: 'Box' }], owner: { id: 'u', path: ['Home'] }, measured: { kind: 'colour' }, message: 'm', fix: { text: 'Link it' }, asset: asset('c'), ...extra })

  it('AC-5: two assets, two levels or two rules are never one group', () => {
    const list = [R1('a'), R1('b'), R1('c', { asset: asset('d') }), R1('d', { level: 'hint' }), R1('e', { rule: 'R-3' })]
    expect(groupFindings(list).map((g) => g.findings.length)).toEqual([2, 1, 1, 1])
  })

  it('AC-7: a group of weak R-3 Hints says the parts look different', () => {
    const component = { type: 'component', id: 'k', libraryId: 'acme', libraryName: 'Acme DS', name: 'Card' }
    const weak = (key) => R1(key, { rule: 'R-3', level: 'hint', asset: component })
    expect(groupView(groupFindings([weak('a'), weak('b')])[0]).what).toBe('2 parts are built like Card (Acme DS), but look different.')
  })

  it('AC-5: the group names the asset, and with the limit reached it shows "300+"', () => {
    const [group] = groupFindings(Array.from({ length: 300 }, (_, i) => R1(`k${i}`, { capped: true })))
    expect(groupView(group)).toMatchObject({
      what: '300+ layers use #D92D20 but are not linked to Danger / Red (Acme DS).', countText: '300+', title: 'Colour not linked, 300+ places', ignoreOnPage: true,
    })
  })

  it('AC-10 (SRS-24 AC-48): a group of another rule still has no "Ignore on this page"', () => {
    const [group] = groupFindings([R1('a', { asset: undefined, rule: 'B-1' }), R1('b', { asset: undefined, rule: 'B-1' })])
    expect(groupView(group).ignoreOnPage).toBeUndefined()
    expect(groupView(group).countText).toBe('2')
  })
})

describe('SRS-26 FR-4.2 R-6 groups', () => {
  it('AC-5: names the token', () => {
    const asset = { type: 'token', id: 't', libraryId: 'me', libraryName: 'this file', name: 'radius.md', value: { type: 'borderRadius', value: 8 } }
    const F = (key) => ({ key, rule: 'R-6', level: 'hint', shapes: [{ id: key, name: key }], owner: { id: 'u', path: [] }, measured: { kind: 'token' }, message: 'm', fix: { text: 'f' }, asset })
    expect(groupView(groupFindings([F('a'), F('b')])[0]).what).toBe('2 values equal token radius.md but do not use it.')
  })
})
