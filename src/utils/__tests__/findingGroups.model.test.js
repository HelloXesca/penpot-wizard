// SRS-24 FR-11.4, AC-48: the statements of specs/lean/srs24/Srs24/Groups.lean, checked on the code with seeded lists.
// 500 lists are evidence, not proof.
import { describe, it, expect } from 'vitest'
import { groupFindings, groupedOrder, groupId } from '@/utils/findingGroups'

const rng = (seed) => {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const listOf = (seed) => {
  const next = rng(seed)
  const pick = (values) => values[Math.floor(next() * values.length)]
  return Array.from({ length: Math.floor(next() * 41) }, (_, i) => {
    const rule = pick(['B-1', 'B-2', 'B-5', 'Q-4'])
    return { key: `k${i}`, rule, level: pick(['warning', 'hint']), measured: rule === 'B-5' ? pick([{ cpl: 90 }, { lineHeight: 1 }, {}]) : {} }
  })
}
const LISTS = Array.from({ length: 500 }, (_, i) => listOf(i + 1))
const isSubsequence = (part, whole) => {
  let at = 0
  for (const x of whole) if (x === part[at]) at += 1
  return at === part.length
}
const forAll = (check) => { for (const list of LISTS) check(list, groupFindings(list)) }

describe('SRS-24 AC-48 groups, as in Groups.lean', () => {
  it('SRS-24 AC-48: the sum of places is the number of findings (Groups.lean places_sum)', () => {
    forAll((list, groups) => expect(groups.reduce((n, g) => n + g.findings.length, 0)).toBe(list.length))
  })
  it('SRS-24 AC-48: grouping adds and loses nothing (Groups.lean nothing_lost)', () => {
    forAll((list) => expect(groupedOrder(list).map((f) => f.key).sort()).toEqual(list.map((f) => f.key).sort()))
  })
  it('SRS-24 AC-48: inside a group every place has the same rule, level and variant (Groups.lean same_inside)', () => {
    forAll((_, groups) => { for (const g of groups) expect(g.findings.every((f) => groupId(f) === g.id)).toBe(true) })
  })
  it('SRS-24 AC-48: no two groups share rule, level and variant (Groups.lean ids_differ)', () => {
    forAll((_, groups) => expect(new Set(groups.map((g) => g.id)).size).toBe(groups.length))
  })
  it('SRS-24 AC-48: places keep the order of the list (Groups.lean order_kept)', () => {
    forAll((list, groups) => { for (const g of groups) expect(isSubsequence(g.findings, list)).toBe(true) })
  })
  it('SRS-24 AC-48: the first places of the groups are in the order of the list (Groups.lean firsts_in_order)', () => {
    forAll((list, groups) => expect(isSubsequence(groups.map((g) => g.findings[0]), list)).toBe(true))
  })
  it('SRS-24 AC-48: the first finding of the list leads the grouped order (Groups.lean first_leads, request_starts_with_first)', () => {
    forAll((list) => expect(groupedOrder(list)[0]).toBe(list[0]))
  })
})
