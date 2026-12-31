// SRS-26 part 3: what the agent is told about a Reuse finding.
import { describe, it, expect } from 'vitest'
import { buildFixRequest, eligibleSuggestions, fixRequestCards, formatCheckBlock, formatSuggestionsBlock, LINE_MAX_CHARS } from '../beautySuggestions'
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
