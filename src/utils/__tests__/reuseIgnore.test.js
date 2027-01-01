// SRS-26 FR-4.5: one "Ignore on this page" entry.
import { describe, it, expect } from 'vitest'
import { effectiveIgnored, groupIgnoreKey, ignoredGroupsOnPage, parseGroupIgnoreKey } from '../reuseIgnore'

const asset = (id) => ({ type: 'colour', id, libraryId: 'acme', libraryName: 'Acme DS', name: 'Red' })
const F = (key, extra = {}) => ({ key, rule: 'R-1', level: 'warning', asset: asset('c'), ...extra })
const KEY = groupIgnoreKey({ rule: 'R-1', level: 'warning', asset: asset('c'), pageId: 'p' })
const ignored = { [KEY]: { rule: 'R-1', level: 'warning', reason: 'hide', at: 1, label: 'Red (Acme DS)' } }

describe('SRS-26 group ignore', () => {
  it('parses its own key and no other', () => {
    expect(parseGroupIgnoreKey(KEY)).toEqual({ rule: 'R-1', level: 'warning', ref: 'colour:acme:c', pageId: 'p' })
    expect(parseGroupIgnoreKey('k1')).toBeNull()
  })

  it('AC-10: one entry hides the places of now and a later one of the same group', () => {
    const now = effectiveIgnored(ignored, [F('k1'), F('k2')], 'p')
    expect(Object.keys(now)).toEqual([KEY, 'k1', 'k2'])
    expect(effectiveIgnored(ignored, [F('k9')], 'p').k9).toMatchObject({ reason: 'hide', group: KEY })
  })

  it('AC-10: another asset, the other level and another page are not hidden', () => {
    const others = [F('a', { asset: asset('d') }), F('h', { level: 'hint' }), F('b', { rule: 'R-3' }), { key: 'n', rule: 'R-1', level: 'warning' }]
    expect(effectiveIgnored(ignored, others, 'p')).toBe(ignored)
    expect(effectiveIgnored(ignored, [F('k1')], 'q')).toBe(ignored)
  })

  it('AC-10: a finding ignored one by one keeps its own entry, so restoring the group leaves it ignored', () => {
    const both = { ...ignored, k1: { rule: 'R-1', level: 'warning', reason: 'not-a-problem', at: 0 } }
    expect(effectiveIgnored(both, [F('k1')], 'p').k1).toBe(both.k1)
    const { [KEY]: _gone, ...restored } = both
    expect(effectiveIgnored(restored, [F('k1'), F('k2')], 'p')).toEqual(restored)
  })

  it('AC-10: the row is listed with 0 places on its own page, and not on another', () => {
    expect(ignoredGroupsOnPage(ignored, [], 'p')).toEqual([{ key: KEY, label: 'Red (Acme DS)', reason: 'hide', count: 0, findings: [] }])
    expect(ignoredGroupsOnPage(ignored, [F('k1')], 'p')[0].count).toBe(1)
    expect(ignoredGroupsOnPage(ignored, [F('k1')], 'q')).toEqual([])
  })
})

describe('SRS-26 FR-4.5 weak R-3', () => {
  it('AC-10: Ignore on this page of the Hint group leaves the Warning group', () => {
    const key = groupIgnoreKey({ rule: 'R-3', level: 'hint', asset: asset('c'), pageId: 'p' })
    const list = [F('w', { rule: 'R-3' }), F('h', { rule: 'R-3', level: 'hint' })]
    const out = effectiveIgnored({ [key]: { rule: 'R-3', level: 'hint', reason: 'hide', at: 1, label: 'Red' } }, list, 'p')
    expect(out.h).toBeDefined()
    expect(out.w).toBeUndefined()
  })
})
