// SRS-25 FR-4: the report, its coverage and the order of fixes.
import { describe, it, expect } from 'vitest'
import { runHealth } from '../rules.js'
import { areaText, buildReport, fixOrder, headlineText, reportForAgent, unreadAreas, FIX_FIRST } from '../report.js'
import { groupFindings, groupView } from '../../findingGroups.js'
import { comp, colour, style, token, set, theme, ds, plainFive, PAGES } from './healthFixtures.js'
import { OUTSIDE_HOME } from '../../../assets/healthTexts.js'
import { setRelocationBuilt } from '../../relocationSwitch.js'

// SRS-25 §9.4: built and switched off; on for these tests
setRelocationBuilt(true)

const FULL = { names: true, tokens: true, extras: true, errors: true, uses: true, places: { done: 5, total: 5, layers: 40, capped: false }, changed: false }

function report(input, { read, ignored, stopped } = {}) {
  const data = ds(input)
  const findings = runHealth(data)
  return buildReport({ ds: data, findings, ignored, stopped, read: { ...FULL, ...read } })
}
const area = (r, id) => r.areas.find((a) => a.id === id)

// one broken thing of each area
const messy = () => ({
  components: [...plainFive(), comp('x', 'Rectangle', { top: 'screen' }), comp('n', 'Card / Lost', { noMain: true })],
  colours: [colour('a', 'A / One'), colour('b', 'A / One')],
  sets: [set('a', [token('color.surface', '#ffffff'), token('color.text', '#eeeeee'), token('color.gone', '{nope}')])],
})

describe('SRS-25 AC-8 coverage', () => {
  const partialIds = (r) => r.areas.filter((a) => a.state === 'partial').map((a) => a.id)

  it('AC-8: an area that was not read in full is never healthy, with or without findings', () => {
    for (const input of [messy(), {}]) {
      const r = report(input, { read: { names: 'failed', tokens: 'failed' } })
      expect(partialIds(r)).toEqual(['place', 'names', 'duplicates', 'variants', 'tokens', 'use', 'contrast', 'documentation', 'integrity'])
      expect(r.areas.filter((a) => a.state === 'healthy')).toEqual([])
    }
  })

  it('AC-8: stopped, the layer limit, a change half way and a dirty index each make their areas partial with their reason', () => {
    const places = { done: 1200, total: 2000, layers: 20000, capped: false }
    let r = report(messy(), { stopped: true, read: { places, errors: 'stopped' } })
    expect(partialIds(r)).toEqual(['place', 'documentation', 'integrity'])
    expect(area(r, 'place').why).toBe('1,200 of 2,000 components were read')
    expect(area(r, 'integrity').why).toBe('stopped')
    r = report(messy(), { read: { places: { ...places, capped: true } } })
    expect(area(r, 'place').why).toBe('the limit of 20,000 layers was reached')
    r = report(messy(), { read: { changed: 'places' } })
    expect(partialIds(r)).toEqual(['place', 'use', 'documentation', 'integrity'])
    expect(area(r, 'integrity').why).toBe('the design changed during the check')
    expect(partialIds(report(messy(), { read: { changed: 'all' } }))).toHaveLength(9)
    r = report(messy(), { read: { names: 'indexing' } })
    expect(area(r, 'names').why).toBe('still being indexed')
    expect(area(report(messy(), { read: { names: 'stale' } }), 'duplicates').why).toBe('may be out of date')
  })

  it('AC-8: a formula makes Tokens and Contrast partial', () => {
    const r = report({ sets: [set('a', [token('color.a', 'color-mix(in srgb, red, blue)')])] })
    expect(area(r, 'tokens')).toMatchObject({ state: 'partial', why: '1 value could not be worked out' })
    expect(area(r, 'contrast').state).toBe('partial')
  })

  it('AC-8: the headline is Complete only when every area was read in full', () => {
    const r = report(messy())
    expect(r.headline).toBe('complete')
    expect(headlineText(r)).toBe('Complete')
    const partial = report(messy(), { read: { changed: 'places' } })
    expect(headlineText(partial)).toBe('Partial. Not read in full: Place, Use, Documentation, File integrity.')
  })
})

describe('SRS-25 AC-10 words and empty files', () => {
  it('AC-10 (FR-4.3): the four words and "Healthy, 2 ignored"', () => {
    const base = { name: 'Names', warnings: 0, hints: 0, ignored: 0, why: null }
    expect(areaText({ ...base, state: 'healthy' })).toBe('Names: healthy.')
    expect(areaText({ ...base, state: 'healthy', ignored: 2 })).toBe('Names: healthy, 2 ignored.')
    expect(areaText({ ...base, name: 'Tokens', state: 'nothing' })).toBe('Tokens: nothing to check.')
    expect(areaText({ ...base, name: 'Place', state: 'needs-work', warnings: 3, hints: 1 })).toBe('Place: needs work. 3 warnings, 1 hint.')
    expect(areaText({ ...base, name: 'Place', state: 'partial', warnings: 2, why: '1,200 of 2,000 components were read' }))
      .toBe('Place: partial. 1,200 of 2,000 components were read. 2 warnings so far.')
  })

  it('AC-10 (FR-4.3): an area whose findings are all ignored reads healthy with the count', () => {
    const input = { components: [...plainFive(), comp('x', 'Rectangle')] }
    const [f] = report(input).findings
    const r = report(input, { ignored: { [f.key]: { reason: 'not-a-problem' } } })
    expect(area(r, 'names')).toMatchObject({ state: 'healthy', ignored: 1 })
    expect(r.ignored[0]).toMatchObject({ key: f.key, ignoredReason: 'not-a-problem' })
    expect(r.findings.map((x) => x.rule)).toEqual(['H-9'])
  })

  it('AC-10 (FR-4.1): no assets at all, and a file that only uses a library', () => {
    const none = report({ components: [] })
    expect(none.empty).toBe('no-system')
    expect(none.areas.every((a) => a.state === 'nothing')).toBe(true)
    const data = ds({ components: [] })
    data.connected = ['Acme DS']
    const findings = runHealth(data)
    expect(buildReport({ ds: data, findings, read: FULL }).empty).toBe('library-only')
    expect(report({ components: [] }, { read: { names: 'failed' } }).empty).toBeNull()
  })

  it('AC-15 (FR-6.6): with fewer than 5 components four areas have nothing to check, and say why', () => {
    const r = report({ components: [comp('a', 'Rectangle')], sets: [set('a', [token('x', '#000000')])] })
    for (const id of ['place', 'names', 'duplicates']) expect(area(r, id)).toMatchObject({ state: 'nothing', why: 'fewer than 5 components' })
    expect(areaText(area(r, 'contrast'))).toBe('Contrast: nothing to check. Needs at least 5 components.')
    expect(area(r, 'tokens').state).toBe('healthy')
  })
})

describe('SRS-25 AC-9 the order of the fixes', () => {
  it('AC-9 (FR-4.6): Fix first on a fixture with ties: broken, contrast, place, the others; Warnings first; then the name', () => {
    const r = report(messy())
    const order = fixOrder(r.findings).map((f) => [f.rule, f.level])
    expect(order).toEqual([...order].sort((a, b) => ({ 'H-6': 0, 'H-10': 0, 'H-8': 1, 'H-1': 2 }[a[0]] ?? 3) - ({ 'H-6': 0, 'H-10': 0, 'H-8': 1, 'H-1': 2 }[b[0]] ?? 3)))
    expect(order[0][0]).toMatch(/H-(6|10)/)
    const hint = fixOrder(r.findings).filter((f) => f.rule === 'H-3' || f.rule === 'H-4')
    expect(hint.map((f) => f.level)).toEqual([...hint.map((f) => f.level)].sort((a, b) => (a === 'warning' ? 0 : 1) - (b === 'warning' ? 0 : 1)))
    expect(fixOrder([...r.findings].reverse())).toEqual(fixOrder(r.findings))
  })

  it('AC-9: at most five, and a group counts once', () => {
    const strays = Array.from({ length: 8 }, (_, i) => comp(`s${i}`, `Card / S${i}`, { top: 'screen' }))
    const input = { ...messy(), components: [...messy().components, ...strays] }
    const r = report(input)
    expect(groupFindings(r.fixFirst).length).toBeLessThanOrEqual(FIX_FIRST)
    const rest = r.rest.flatMap((a) => a.findings)
    expect(r.fixFirst.length + rest.length).toBe(r.findings.length)
    expect(r.fixFirst.filter((f) => f.rule === 'H-1').length).toBe(9)
  })
})

describe('SRS-25 AC-15 (FR-6.5) groups', () => {
  it('AC-15 (FR-6.5): 42 strays are one group that counts components', () => {
    const strays = Array.from({ length: 42 }, (_, i) => comp(`s${i}`, `Card / S${i}`, { top: 'screen' }))
    const found = runHealth(ds({ components: strays }), { rules: ['H-1'] })
    const [group, ...more] = groupFindings(found)
    expect(more).toEqual([])
    expect(groupView(group)).toMatchObject({
      count: 42, what: '42 components are out of place', listLabel: 'List the 42 components',
      title: 'Component out of place, 42 components', fix: 'Plan the move puts it in the home.', ignoreOnPage: false, showPageId: 'p1',
    })
    expect(groupView(group).shapeIds).toHaveLength(42)
  })

  it('AC-15: two rules, two levels or two variants are never one group', () => {
    const found = runHealth(ds(messy()))
    for (const g of groupFindings(found)) expect(new Set(g.findings.map((f) => `${f.rule}|${f.level}|${f.variant}`)).size).toBe(1)
    expect(groupFindings(found).length).toBe(new Set(found.map((f) => `${f.rule}|${f.level}|${f.variant}`)).size)
  })

  it('AC-15: Show all needs every main on one page', () => {
    const strays = [comp('a', 'Card / A', { top: 'screen' }), comp('b', 'Card / B', { top: 'other' })]
    const found = runHealth(ds({ components: [...plainFive(), ...strays], stored: '{"v":1,"home":{"pageId":"p1","boardId":"home"}}' }), { rules: ['H-1'] })
    expect(found.map((f) => [f.variant, f.subject.mainPageId])).toEqual([['W-1', 'p1'], ['W-2', 'p2']])
    expect(groupView({ id: 'x', findings: found }).showPageId).toBeNull()
    expect(groupView({ id: 'x', findings: [found[0], found[0]] }).showPageId).toBe('p1')
  })
})

describe('SRS-25 FR-4.9 the text for the agent', () => {
  it('AC-8: a partial report says what is missing first', () => {
    const r = report(messy(), { read: { changed: 'places' } })
    const lines = reportForAgent(r, { old: true }).split('\n')
    expect(lines[0]).toBe('Design system check: Partial. Not read in full: Place (the design changed during the check), Use (the design changed during the check), Documentation (the design changed during the check), File integrity (the design changed during the check). It may be out of date.')
    expect(lines[1]).toBe("Home: board COMPONENTS on page Design system (this file's own structure).")
    expect(lines.slice(2, 11)).toEqual(r.areas.map(areaText))
  })

  it('AC-10: at most 40 findings and the number left out', () => {
    const strays = Array.from({ length: 57 }, (_, i) => comp(`s${i}`, `Card / S${String(i).padStart(2, '0')}`, { top: 'screen' }))
    const text = reportForAgent(report({ components: strays }, { read: { places: { done: 57, total: 57 } } }))
    expect(text).toContain('Findings, in the order to fix them (40 of 58; 18 left out):')
    expect(text.split('\n').filter((l) => l.startsWith('- ['))).toHaveLength(40)
  })

  it('AC-15 (FR-6.5): an H-1 line carries the sentence of FR-1.6, and a line names its asset', () => {
    const lines = reportForAgent(report(messy())).split('\n')
    const stray = lines.find((l) => l.includes('is in Checkout'))
    expect(stray.endsWith(` Component "Rectangle" (id x, this file). ${OUTSIDE_HOME}`)).toBe(true)
    expect(lines.find((l) => l.includes('color.gone'))).toContain('this file › a: color.gone refers to nope, which does not exist. Why: What uses this token can get a wrong value, or none. Token "color.gone" (id t-colorgone, this file).')
  })

  it('AC-15 (FR-4.9): a set name is shortened like the other names', () => {
    const long = 'a'.repeat(200)
    const text = reportForAgent(report({ sets: [set(long, [token('x', '{gone}')])] }))
    expect(text).toContain(`this file › ${'a'.repeat(79)}…: `)
    expect(text).not.toContain('a'.repeat(81))
  })

  it('AC-10: no findings', () => {
    const pages = [{ ...PAGES[0], boards: [...PAGES[0].boards, { id: 'doc', name: 'Documentation' }] }, PAGES[1]]
    expect(reportForAgent(report({ components: plainFive(), pages }))).toContain('\nNo findings.')
  })
})

describe('SRS-25 repair: coverage that is said', () => {
  const sheet = (...tokens) => set('a', tokens)

  it('AC-10 (FR-1.3): the report names the home and why, and no home when it cannot be known', () => {
    const inScreen = plainFive().map((c) => ({ ...c, top: 'screen' }))
    expect(report({}).home).toBe("Home: board COMPONENTS on page Design system (this file's own structure)")
    expect(report({ components: [] }).home).toBe('Home: board COMPONENTS on page Design system (default)')
    const r = report({ components: inScreen, partialPlaces: true }, { stopped: true })
    expect(r.home).toBe('Home: not known, not every component was read')
    expect(reportForAgent(r)).toContain('Home: not known, not every component was read.')
    expect(r.findings.filter((f) => f.rule === 'H-1')).toEqual([])
  })

  it('AC-8: tokens in sets that nothing turns on are not counted as checked', () => {
    const off = set('b', [token('y', '{gone}')], false)
    const some = area(report({ sets: [sheet(token('x', '#000000')), off] }), 'tokens')
    expect(some.state).toBe('healthy')
    expect(areaText(some)).toBe('Tokens: healthy. 1 token is in sets that are off and was not checked.')
    const none = area(report({ sets: [off, set('c', [token('z', '#000000')], false)] }), 'tokens')
    expect(none.state).toBe('nothing')
    expect(areaText(none)).toBe('Tokens: nothing to check. 2 tokens are in sets that are off and were not checked.')
  })

  it('AC-8: a pair with a broken token makes Contrast partial', () => {
    const r = report({ sets: [sheet(token('surface', '{gone}'), token('text', '#000000'))] })
    expect(area(r, 'contrast')).toMatchObject({ state: 'partial', why: '1 pair could not be measured' })
  })

  it('AC-8: pairs cut at 2,000 make Contrast partial', () => {
    const many = [...Array.from({ length: 50 }, (_, i) => token(`text.${i}`, '#000000')), ...Array.from({ length: 50 }, (_, i) => token(`surface.${i}`, '#ffffff'))]
    expect(area(report({ sets: [set('a', many)] }), 'contrast')).toMatchObject({ state: 'partial', why: 'the limit of 2,000 pairs was reached' })
  })

  it('AC-15 (FR-6.5): a group counts tokens and pairs, not the themes they are found in', () => {
    const themes = ['Light', 'Dark', 'Dim'].map((n) => theme(n, ['a']))
    const r = report({ sets: [sheet(token('color.gone', '{nope}'), token('surface', '#ffffff'), token('text', '#eeeeee'))], themes })
    const views = groupFindings(r.findings).filter((g) => g.findings.length > 1).map(groupView)
    const broken = views.find((v) => v.rule === 'H-6')
    expect(broken).toMatchObject({ countText: '1', what: '1 token is broken', listLabel: 'List the 1 token', count: 3 })
    expect(broken.title).toMatch(/, 1 token$/)
    const low = views.find((v) => v.rule === 'H-8')
    expect(low).toMatchObject({ countText: '1', what: '1 role pair has low contrast' })
  })

  it('AC-15 (FR-6.5): a group of several asset types counts assets', () => {
    const r = report({ components: [...plainFive(), comp('x', 'A / One'), comp('y', 'A / One')], colours: [colour('a', 'B / Two'), colour('b', 'B / Two')] })
    const group = groupFindings(r.findings).find((g) => g.findings[0].rule === 'H-4')
    expect(groupView(group).title).toMatch(/, 2 assets$/)
  })
})

describe('SRS-25 the areas that cannot say what is gone', () => {
  it('AC-8: contrast is one when its pairs were cut at 2,000', () => {
    const many = [...Array.from({ length: 50 }, (_, i) => token(`text.${i}`, '#000000')), ...Array.from({ length: 50 }, (_, i) => token(`surface.${i}`, '#ffffff'))]
    const unread = (tokens) => {
      const data = ds({ sets: [set('a', tokens)] })
      runHealth(data)
      return [...unreadAreas(data, FULL, false)]
    }
    expect(unread(many)).toEqual(['contrast'])
    expect(unread(many.slice(0, 40))).toEqual([])
  })
})

describe('SRS-25 FR-4.2 the areas of the later rules', () => {
  it('FR-4.2, FR-4.6: variants and documentation in their order; nothing to check without components of their kind', () => {
    const cards = report({})
    expect(cards.areas.map((a) => a.name)).toEqual(['Place', 'Names', 'Duplicates', 'Variants and states', 'Tokens', 'Use', 'Contrast', 'Documentation', 'File integrity'])
    expect(area(cards, 'variants').state).toBe('nothing')
    const r = report({ components: [...plainFive(), comp('a', 'Button / A'), comp('b', 'Button / B'), comp('s', 'Card / S', { top: 'screen' })] })
    expect(area(r, 'variants')).toMatchObject({ state: 'needs-work', hints: 1 })
    expect(area(r, 'documentation')).toMatchObject({ state: 'needs-work', hints: 3 })
    const order = fixOrder(r.findings).map((f) => f.rule)
    expect(order.indexOf('H-5')).toBeLessThan(order.indexOf('H-1'))
    expect(order.indexOf('H-1')).toBeLessThan(order.indexOf('H-9'))
  })

  it('FR-4.3: tokens that were not read make Place partial, for the sets of H-2', () => {
    const r = report({}, { read: { tokens: 'failed' } })
    expect(area(r, 'place')).toMatchObject({ state: 'partial', why: 'could not be read' })
    expect(area(r, 'documentation').state).toBe('needs-work')
  })
})

describe('SRS-25 FR-4.3, FR-4.5 the area Use', () => {
  const uses = { components: [], colours: [], tokens: [] }

  it('AC-8: a page that was not read, the layer limit, a stop and a mixed text make Use partial, never healthy', () => {
    const why = (value) => area(report({ uses }, { read: { uses: value } }), 'use')
    expect(why({ missed: 3, of: 12 })).toMatchObject({ state: 'partial', why: '3 of 12 pages were not read' })
    expect(why('layers').why).toBe('the limit of 20,000 layers was reached')
    expect(why('stopped').why).toBe('stopped')
    expect(why(undefined).state).toBe('partial')
    const colours = [colour('k', 'Spare')]
    expect(area(report({ uses, colours, mixedTexts: 4 }), 'use')).toMatchObject({ state: 'partial', why: '4 texts with mixed colours were not read' })
    // no library colour is left without a use: the mixed texts can change nothing
    expect(area(report({ uses, mixedTexts: 4 }), 'use').state).toBe('needs-work')
    expect(area(report({ uses: { ...uses, colours: ['k'] }, colours, mixedTexts: 4 }), 'use').state).toBe('needs-work')
    expect(area(report({ uses }), 'use')).toMatchObject({ state: 'needs-work', hints: 5 })
  })

  it('FR-4.4: a change after the places makes Use partial too', () => {
    expect(area(report({ uses }, { read: { changed: 'places' } }), 'use').why).toBe('the design changed during the check')
  })
})

describe('SRS-25 AC-8 text styles and Use', () => {
  it('a file with text styles only has nothing to check in Use: which layers use one cannot be read', () => {
    const r = report({ components: [], typographies: [style('t', 'Text / Body')], uses: { components: [], colours: [], tokens: [] } })
    expect(area(r, 'use').state).toBe('nothing')
  })
})
