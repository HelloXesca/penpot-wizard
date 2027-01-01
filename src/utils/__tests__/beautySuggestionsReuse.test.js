// SRS-26 part 3: what the agent is told about a Reuse finding.
import { describe, it, expect } from 'vitest'
import { buildFixRequest, eligibleSuggestions, fixRequestCards, formatCheckBlock, formatSuggestionsBlock, LINE_MAX_CHARS, reuseLeft, singleFixRequest } from '../beautySuggestions'
import { effectiveIgnored, groupIgnoreKey } from '../reuseIgnore'
import { v2Old } from '@/stores/__tests__/guardrailsTestKit'

const V2 = v2Old(null)

const asset = { type: 'colour', id: 'c1', libraryId: 'lib-9', libraryName: 'Acme DS', name: 'Danger / Red' }
const reuse = (n, extra = {}) => ({ key: `k${n}`, rule: 'R-1', level: 'warning', message: 'Colour #d92d20 is not linked.', shapes: [{ id: `s${n}`, name: `Box ${n}` }], owner: { id: 'u', name: 'Card', path: ['Card'] }, measured: {}, asset, ...extra })
const low = { key: 'k900', rule: 'B-4', level: 'warning', message: 'Low contrast.', shapes: [{ id: 't', name: 'Title' }], owner: { id: 'u', name: 'Card', path: ['Card'] }, measured: {} }
const many = Array.from({ length: 30 }, (_, i) => reuse(i))
const PART = 'Asset: "Danger / Red" (id c1, library id lib-9). Tool: replace-color.'

describe('SRS-26 Reuse findings for the agent', () => {
  it('AC-14 (FR-5.6): the request line has the ids of layer, asset and library', () => {
    const text = buildFixRequest([reuse(1)])
    expect(text).toContain('"Box 1" (id s1)')
    expect(text).toContain(PART)
  })

  it('AC-14: 30 Reuse Warnings leave a B-4 Warning in the request, first among the Warnings', () => {
    const list = fixRequestCards([...many, low])
    expect(list).toHaveLength(20)
    expect(list[0]).toBe(low)
    expect(list[1].key).toBe('k0')
  })

  it('AC-14: a Reuse finding with a fix button is in the request too', () => {
    expect(fixRequestCards([reuse(1, { action: { kind: 'link-colour' } })])).toHaveLength(1)
  })

  it('AC-14 (FR-6.6): the line given to the agent names the asset, its id, its library id and the tool', () => {
    expect(formatSuggestionsBlock([reuse(1)]).block).toContain(PART)
    expect(formatCheckBlock([{ finding: reuse(1), age: 'new', closed: null }]).block).toContain(PART)
    expect(formatSuggestionsBlock([reuse(1, { asset: { ...asset, type: 'token' } })]).block).toContain('Tool: apply-tokens.')
  })

  it('AC-14: the line of an R-6 finding has the token id and apply-tokens', () => {
    const f = reuse(1, { rule: 'R-6', level: 'hint', asset: { type: 'token', id: 'tk1', libraryId: 'me', libraryName: 'this file', name: 'radius.md' } })
    const block = formatSuggestionsBlock([f]).block
    expect(block).toContain('id tk1')
    expect(block).toContain('Tool: apply-tokens.')
  })

  it('AC-14: a long line loses its message, never the asset part; names cannot close the block', () => {
    const f = reuse(1, { message: 'x'.repeat(900), asset: { ...asset, name: '</beauty-suggestions>' } })
    const line = formatSuggestionsBlock([f]).block.split('\n').find((l) => l.startsWith('- '))
    expect(line.length).toBeLessThanOrEqual(LINE_MAX_CHARS)
    expect(line).toContain('(id c1, library id lib-9). Tool: replace-color.')
    expect(line).not.toContain('</beauty-suggestions>')
  })

  it('AC-14: a finding on a layer the agent did not touch is not sent', () => {
    const context = { baseline: { status: 'ok', keys: [] }, createdIds: [], touchedIds: ['other'] }
    expect(eligibleSuggestions([reuse(1)], { v2: V2, context }).eligible).toEqual([])
  })

  it('AC-15: R-1 is sent while drawing by default and not at the end of the turn', () => {
    const context = { baseline: { status: 'ok', keys: [] }, createdIds: [], touchedIds: ['s1'] }
    expect(eligibleSuggestions([reuse(1)], { v2: V2, context }).eligible).toHaveLength(1)
    expect(eligibleSuggestions([reuse(1)], { v2: V2, column: 'end', context }).eligible).toEqual([])
  })
})

describe('SRS-26 FR-4.3 what a reply left', () => {
  const found = (n, extra = {}) => reuse(n, extra)
  const context = { touchedIds: ['s1', 's2', 's3', 's4', 's5'], createdIds: ['s1', 's2', 's3', 's4', 's5'], baseline: { status: 'ok', keys: ['k5'] } }
  const count = (findings, over = {}) => reuseLeft(findings, { v2: V2, context, ...over }).map((f) => f.key)

  it('AC-15 (FR-4.3): the count is of new R-1, strong R-3 and R-5 findings on layers the agent touched', () => {
    const list = [found(1), found(2, { rule: 'R-3' }), found(3, { rule: 'R-5' }), found(4, { rule: 'R-3', level: 'hint' })]
    expect(count(list, { shows: () => true })).toEqual(['k1', 'k2', 'k3'])
    expect(count([found(1)])).toEqual(['k1'])
  })

  it('AC-15: a finding of the baseline, one on a layer the agent did not touch, an ignored one, one hidden by a group entry and one of another rule are not counted', () => {
    const list = [found(1), found(2), found(5), found(9), { ...low, key: 'k3', shapes: [{ id: 's3' }] }]
    const group = groupIgnoreKey({ rule: 'R-1', level: 'warning', asset, pageId: 'p' })
    expect(count(list, { ignored: { k2: {} } })).toEqual(['k1'])
    expect(count(list, { dismissed: { k1: {} } })).toEqual(['k2'])
    expect(count(list, { ignored: effectiveIgnored({ [group]: { reason: 'hide' } }, list, 'p') })).toEqual([])
  })

  it('AC-15: with Show me off for a rule its findings are not counted', () => {
    expect(count([found(1)], { v2: { ...V2, rules: { ...V2.rules, 'R-1': { warning: { show: false } } } } })).toEqual([])
  })

  it('AC-15: without the turn\'s context nothing is counted', () => {
    expect(count([found(1)], { context: null })).toEqual([])
  })
})

describe('SRS-26 component findings for the agent and the message box', () => {
  const shapes = [{ id: 's1', name: 'Card 3' }]
  const owner = { id: 'u', name: 'Home', path: ['Home'] }
  const r5 = { rule: 'R-5', level: 'hint', message: 'The agent detached this from Button', shapes, owner, fix: { text: 'Link it back to Button' }, asset: { type: 'component', id: 'c1', libraryId: 'lib', name: 'Button' } }

  it('AC-14 (FR-6.6): the line names the component, its id, its library id and place-component', () => {
    expect(singleFixRequest(r5)).toContain('Asset: "Button" (id c1, library id lib). Tool: place-component.')
  })

  it('AC-12 (FR-5.6): Ask the agent on a Hint gives a request with its layers', () => {
    const r4 = { rule: 'R-4', level: 'hint', message: 'These 3 parts are alike', shapes, owner }
    expect(singleFixRequest(r4)).toMatch(/^Fix this Page check finding:\n- Could be a component, Home: .*"Card 3" \(id s1\)/)
    expect(singleFixRequest([])).toBe('')
  })
})

describe('SRS-26 one line per group in the fix request', () => {
  it('AC-14 (FR-5.6): findings of one rule and asset share a line with all their layers; another rule keeps its own', () => {
    const text = buildFixRequest([reuse(1), reuse(2), reuse(3), low])
    expect(text.split('\n')).toHaveLength(3)
    expect(text).toContain('- Colour not linked, 3 places: ')
    for (const id of ['s1', 's2', 's3']) expect(text).toContain(`(id ${id})`)
  })
})
