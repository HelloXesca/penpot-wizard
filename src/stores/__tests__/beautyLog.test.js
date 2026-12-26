// SRS-15 AC-8: the log (FR-8).
// @covers SRS-16 AC-9, SRS-16 AC-11
import { describe, it, expect } from 'vitest'
import { bump, mergeCounts, emptyC, diffForLog, shares, suggestOffCandidate, reportText, findingIdentity, logRows } from '@/stores/beautyLog'

const f = (key, rule = 'B-1', ids = ['a'], extra = {}) => ({
  key, rule, level: 'warning', shapes: ids.map((id) => ({ id, name: id })), owner: { id: 'u1', path: ['Home'] }, ...extra,
})
const scope = (ids = []) => ({ kind: 'page', pageId: 'p', shapeIds: ids })
const res = (findings, extra = {}) => ({ scope: scope(), findings, rules: ['B-1', 'B-2'], truncated: false, present: ['a', 'b'], units: [{ id: 'u1', inScope: true }], ...extra })

describe('SRS-15 AC-8 log diff', () => {
  it('SRS-15 AC-8 FR-8.1: shown once per key, also with the stored seen keys', () => {
    const next = res([f('k1'), f('k2')])
    const d1 = diffForLog({ prev: null, next, seen: [] })
    expect(d1.shown.map((x) => x.key)).toEqual(['k1', 'k2'])
    const d2 = diffForLog({ prev: next, next, seen: d1.seen })
    expect(d2.shown).toEqual([])
  })

  it('SRS-15 AC-8 FR-8.1: a finding that went while its shapes remain is fixed', () => {
    const d = diffForLog({ prev: res([f('k1')]), next: res([]), seen: ['k1'] })
    expect(d.fixed.map((x) => x.key)).toEqual(['k1'])
  })

  it('SRS-15 AC-8 FR-8.1: not fixed after a deleted shape, a scope change, a truncated lint, a rule switched off, a new key for the same shapes, an ignored key', () => {
    const prev = res([f('k1')])
    const none = (next, extra = {}) => diffForLog({ prev, next, seen: ['k1'], ...extra }).fixed
    expect(none(res([], { present: ['b'] }))).toEqual([])
    expect(none(res([], { scope: { kind: 'selection', pageId: 'p', shapeIds: ['x'] } }))).toEqual([])
    expect(none(res([], { truncated: true }))).toEqual([])
    expect(none(res([], { rules: ['B-2'] }))).toEqual([])
    expect(none(res([f('k9')]))).toEqual([])
    expect(none(res([]), { hidden: new Set(['k1']) })).toEqual([])
    expect(findingIdentity(f('k1'))).toBe(findingIdentity(f('k9')))
  })

  it('SRS-15 AC-8 FR-8.1: the fallback without present ids needs the owner unit in scope', () => {
    const prev = res([f('k1')], { present: undefined })
    expect(diffForLog({ prev, next: res([], { present: undefined }), seen: [] }).fixed).toHaveLength(1)
    expect(diffForLog({ prev, next: res([], { present: undefined, units: [] }), seen: [] }).fixed).toHaveLength(0)
  })

  it('SRS-15 AC-8 FR-22.4: a finding given to the agent that has gone counts as fixed by the agent, once', () => {
    const given = f('k1')
    const d = diffForLog({ prev: res([given]), next: res([]), seen: [], pendingAgent: [given] })
    expect(d.fixedByAgent).toHaveLength(1)
    const dismissed = diffForLog({ prev: res([given]), next: res([]), seen: [], pendingAgent: [given], hidden: new Set(['k1']) })
    expect(dismissed.fixedByAgent).toHaveLength(0)
  })
})

describe('SRS-15 AC-8 counts, shares and report', () => {
  it('SRS-15 AC-8 FR-8.3: bump keeps warnings and hints apart and never mutates', () => {
    const a = bump({}, 'B-1', 'warning', 'shown')
    const b = bump(a, 'B-1', 'hint', 'shown', 2)
    expect(a['B-1'].hint).toBeUndefined()
    expect(b['B-1'].warning.shown).toBe(1)
    expect(b['B-1'].hint.shown).toBe(2)
  })

  it('SRS-15 AC-8 FR-8.4: shares are null with a zero divisor; 16 of 50 is a candidate, 15 of 50 is not', () => {
    expect(shares(emptyC())).toEqual({ ignored: null, falsePositiveUser: null, dismissedByAgent: null, restored: null, falsePositiveAgent: null })
    expect(suggestOffCandidate({ ...emptyC(), shown: 50, ignoredNotProblem: 16 })).toBe(true)
    expect(suggestOffCandidate({ ...emptyC(), shown: 50, ignoredNotProblem: 15 })).toBe(false)
    expect(suggestOffCandidate({ ...emptyC(), shown: 49, ignoredNotProblem: 40 })).toBe(false)
    expect(suggestOffCandidate({ ...emptyC(), suggested: 50, dismissedByAgent: 20, restoredByUser: 4 })).toBe(true)
    expect(shares({ ...emptyC(), suggested: 10, dismissedByAgent: 4, restoredByUser: 1 }).falsePositiveAgent).toBeCloseTo(0.3)
  })

  it('SRS-15 AC-8 FR-8.2: the report text for a fixed input', () => {
    const counts = bump(bump({}, 'B-1', 'warning', 'shown', 4), 'B-1', 'warning', 'ignoredNotProblem', 1)
    expect(logRows(counts)).toHaveLength(1)
    expect(reportText({ fileCounts: counts, totalCounts: {}, scoresKept: 3, date: '2026-01-02' })).toBe([
      'Beauty check log, 2026-01-02',
      'This file',
      '  B-1 Off centre (warning): shown 4, ignored as not a problem 1, hidden 0, fixed 0, opened 0, suggested 0, fixed by the agent 0, dismissed by the agent 0, restored by you 0; ignored 25%, false positive (you) 25%, false positive (agent) n/a',
      'All files',
      '  Nothing counted yet.',
      'Unit scores kept: 3 lints',
    ].join('\n'))
  })
})

describe('SRS-16 AC-9 FR-12.3 judge level in the log', () => {
  it('SRS-16 AC-9 FR-12.3: warning and hint are unchanged; level judge has its own counts; logRows leaves J: rules out', () => {
    const w = bump({}, 'B-1', 'warning', 'shown')
    const h = bump(w, 'B-1', 'hint', 'shown')
    expect(h['B-1']).toEqual({ warning: expect.objectContaining({ shown: 1 }), hint: expect.objectContaining({ shown: 1 }) })
    expect(Object.keys(bump({}, 'B-1', 'whatever', 'shown')['B-1'])).toEqual(['warning'])
    const j = bump(bump({}, 'J:focal_point', 'judge', 'suggested'), 'J:focal_point', 'judge', 'dismissedByAgent')
    expect(j['J:focal_point'].judge).toMatchObject({ suggested: 1, dismissedByAgent: 1 })
    expect(j['J:focal_point'].warning).toBeUndefined()
    expect(logRows(j)).toEqual([])
    expect(logRows({ ...h, ...j })).toHaveLength(2)
  })

  it('SRS-16 AC-11 FR-12.3: mergeCounts keeps the judge counts (asked, runs, costMicro)', () => {
    let a = bump({}, 'J:focal_point', 'judge', 'asked', 3)
    a = bump(a, 'J:run', 'judge', 'runs', 2)
    a = bump(a, 'J:run', 'judge', 'costMicro', 800)
    let b = bump({}, 'J:focal_point', 'judge', 'asked', 2)
    b = bump(b, 'J:run', 'judge', 'costMicro', 200)
    const m = mergeCounts(a, b)
    expect(m['J:focal_point'].judge.asked).toBe(5)
    expect(m['J:run'].judge).toMatchObject({ runs: 2, costMicro: 1000 })
  })

  it('SRS-16 AC-11 FR-12.3: reportText has the Design judge runs line and a question line under both sections, and no shape, screen or file name', () => {
    let c = bump({}, 'J:focal_point', 'judge', 'asked', 4)
    c = bump(c, 'J:focal_point', 'judge', 'signal', 3)
    c = bump(c, 'J:run', 'judge', 'runs', 1)
    c = bump(c, 'J:run', 'judge', 'runsLuna', 1)
    const text = reportText({ fileCounts: c, totalCounts: c, scoresKept: 0, date: '2026-01-02' })
    expect(text.match(/Design judge runs: Runs: 1 \(Luna 1, Jev 0\)\./g)).toHaveLength(2)
    expect(text.match(/J:focal_point focal point: asked 4, signal 3/g)).toHaveLength(2)
    expect(text).not.toMatch(/Nothing counted yet/)
    expect(text).not.toMatch(/Home|Screen|Frame|file-/i)
  })

  it('SRS-16 AC-11 FR-12.3: with judge counts only in one section, the other still says nothing counted yet', () => {
    const c = bump({}, 'J:run', 'judge', 'runs', 1)
    const text = reportText({ fileCounts: c, totalCounts: {}, scoresKept: 0 })
    expect(text).toContain('This file\n  Design judge runs:')
    expect(text).toContain('All files\n  Nothing counted yet.')
  })
})

describe('SRS-24 AC-18 FR-8.1: the impact in the report', () => {
  it('SRS-24 AC-18: a rule with impact counts gets a row and its counts in the report', () => {
    let c = bump({}, 'B-3', 'warning', 'impactHigh', 2)
    c = bump(c, 'B-3', 'warning', 'impactNone', 1)
    expect(logRows(c).map((r) => r.rule)).toEqual(['B-3'])
    expect(reportText({ fileCounts: mergeCounts(c, {}), totalCounts: {} })).toContain('; impact: high 2, medium 0, low 0, not judged 1')
    expect(reportText({ fileCounts: bump({}, 'B-3', 'warning', 'shown'), totalCounts: {} })).not.toContain('impact:')
  })
})
