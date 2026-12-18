// @vitest-environment node
// WP-T.1: unit tests for scripts/checkTraceability.js (parsing, coverage extraction, report, allowlist).
import { describe, it, expect } from 'vitest'
import { parseAcIds, extractCoverage, buildReport, formatReport, ALLOWLIST } from '../../../scripts/checkTraceability.js'

const SRS = `# SRS
## 11. Something
| **AC-977** | not this section | |
## 12. Acceptance criteria

| ID | Criterion | Status |
|----|-----------|--------|
| **AC-901** | one | Pending |
| **AC-902** | two | Pending |
| **AC-910** | ten | Pending |

## 13. Next
| **AC-999** | not this one either | |
`

describe('parseAcIds', () => {
  it('reads only the section 12 table, in order', () => {
    expect(parseAcIds(SRS)).toEqual(['AC-901', 'AC-902', 'AC-910'])
  })
  it('throws when section 12 is missing', () => {
    expect(() => parseAcIds('# nothing')).toThrow(/section 12/)
  })
  it('parses the real SRS-3 (18 ids)', async () => {
    const { readFileSync } = await import('node:fs')
    const ids = parseAcIds(readFileSync('.gluecharm/docs/srs/srs-3.md', 'utf8'))
    expect(ids).toHaveLength(18)
    expect(ids[0]).toBe('AC-1')
    expect(ids[17]).toBe('AC-18')
  })
})

describe('extractCoverage', () => {
  it('finds ids in describe, it and test titles, with modifiers and all quote styles', () => {
    const text = [
      "describe('AC-903: x', () => {",
      '  it("AC-904 and AC-905: y", () => {})',
      '  it.skip(`AC-906: z`, () => {})',
      "  test.only('AC-907', () => {})",
      '})',
    ].join('\n')
    expect([...extractCoverage(text)].sort()).toEqual(['AC-903', 'AC-904', 'AC-905', 'AC-906', 'AC-907'])
  })
  it('finds ids on @covers comment lines only', () => {
    const text = '// @covers AC-901 AC-912\n/* @covers AC-902 */\n// see AC-909 for details\nconst s = "AC-908"\n'
    expect([...extractCoverage(text)].sort()).toEqual(['AC-901', 'AC-902', 'AC-912'])
  })
  it('ignores ids that appear only in code strings or plain comments', () => {
    expect(extractCoverage("// AC-901 is mentioned\nconst x = 'AC-902'\n").size).toBe(0)
  })
})

describe('buildReport', () => {
  const files = [
    { path: 'a.test.js', covers: new Set(['AC-901']) },
    { path: 'b.test.js', covers: new Set(['AC-901', 'AC-903']) },
  ]
  it('lists every covering file and flags missing ACs', () => {
    const r = buildReport({ acIds: ['AC-901', 'AC-902', 'AC-903'], files, allowlist: {} })
    expect(r.rows.find((x) => x.id === 'AC-901').files).toEqual(['a.test.js', 'b.test.js'])
    expect(r.failures).toEqual(['AC-902'])
  })
  it('an allowlisted AC with no test passes, with its reason', () => {
    const r = buildReport({ acIds: ['AC-901', 'AC-902'], files, allowlist: { 'AC-902': 'manual: x' } })
    expect(r.failures).toEqual([])
    expect(r.rows[1]).toMatchObject({ status: 'allowlisted', reason: 'manual: x' })
    expect(formatReport(r)).toContain('manual: x')
  })
  it('reports stale and unknown allowlist entries without failing', () => {
    const r = buildReport({ acIds: ['AC-901'], files, allowlist: { 'AC-901': 'old', 'AC-950': 'ghost' } })
    expect(r.failures).toEqual([])
    expect(r.stale).toEqual(['AC-901'])
    expect(r.unknownAllowlist).toEqual(['AC-950'])
  })
  it('every ALLOWLIST entry has a reason starting with manual, not covered or pending', () => {
    for (const reason of Object.values(ALLOWLIST)) expect(reason).toMatch(/^(manual|not covered|pending)/)
  })
})
