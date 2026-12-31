import { describe, it, expect } from 'vitest'
import { CHECKS, GROUPS, RUN_ALL_GROUPS } from '../suiteDefs.js'
import { GROUP_ACTIONS } from '../commandChannel.js'
import { formatText, summarize } from '../suite.js'

describe('E2E suite definitions', () => {
  it('has unique ids, known groups and an AC tag on every check', () => {
    const ids = CHECKS.map((c) => c.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const c of CHECKS) {
      expect(GROUPS).toContain(c.group)
      expect(c.ac, c.id).toBeTruthy()
      expect(typeof c.run).toBe('function')
    }
  })

  it('covers the adversarial corpus and the manual undo check', () => {
    expect(CHECKS.filter((c) => c.id.startsWith('AC13-')).length).toBeGreaterThan(30)
    expect(CHECKS.some((c) => c.id === 'AC5-MANUAL')).toBe(true)
  })

  it('formats rows as a text table', () => {
    const rows = [{ id: 'X', ac: 'AC-1', name: 'n', status: 'PASS', ms: 3, detail: 'd' }]
    expect(summarize(rows).PASS).toBe(1)
    expect(formatText(rows, 'H')).toContain('X | AC-1 | n | PASS | 3 | d')
  })
})

describe('SRS-23 AC-2: measurement groups', () => {
  it('SRS-23 AC-2: never part of run-all', () => {
    for (const g of [...RUN_ALL_GROUPS, ...GROUP_ACTIONS['run-all']]) expect(g.startsWith('srs23-')).toBe(false)
    expect(RUN_ALL_GROUPS).toEqual(['security', 'functional', 'corpus', 'perf', 'skills'])
  })
  it('SRS-23 AC-2: every group has a check and an action', () => {
    const groups = GROUPS.filter((g) => g.startsWith('srs23-'))
    expect(groups).toHaveLength(11)
    for (const g of groups) {
      expect(CHECKS.some((c) => c.group === g), g).toBe(true)
      expect(Object.values(GROUP_ACTIONS).some((v) => v.length === 1 && v[0] === g), g).toBe(true)
    }
  })
})
