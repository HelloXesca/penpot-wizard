// PYA VULN-008: one user message cannot start unbounded sub-agent calls or scripts.
import { describe, it, expect, beforeEach } from 'vitest'
import { TURN_LIMITS, takeTurnBudget, resetTurnBudget, getTurnBudgetUse } from '../turnBudget'
import { createCodeModeTools } from '@/assets/tools/codeModeTools'

beforeEach(() => resetTurnBudget())

describe('PYA VULN-008: per-turn budget', () => {
  it('allows up to the limit, then refuses until the next turn', () => {
    for (let i = 0; i < TURN_LIMITS.delegations; i++) expect(takeTurnBudget('delegations')).toBeNull()
    expect(takeTurnBudget('delegations')).toMatch(/limit of 40 calls to other agents/)
    expect(getTurnBudgetUse().delegations).toBe(TURN_LIMITS.delegations)
    resetTurnBudget()
    expect(takeTurnBudget('delegations')).toBeNull()
  })

  it('run-script refuses once the turn used its scripts, without running anything', async () => {
    for (let i = 0; i < TURN_LIMITS.scripts; i++) takeTurnBudget('scripts')
    const [runScript] = createCodeModeTools({})
    const r = await runScript.function({ code: 'return 1' }, {})
    expect(r.success).toBe(false)
    expect(r.error.name).toBe('TurnBudgetError')
  })
})

describe('SRS-15 AC-23 look-at budget (FR-24.9, NFR-7)', () => {
  it('SRS-15 AC-23 the 9th look-at picture is refused with the look-at text; refund gives one back', async () => {
    const { refundTurnBudget } = await import('../turnBudget')
    for (let i = 0; i < TURN_LIMITS.lookAts; i++) expect(takeTurnBudget('lookAts')).toBeNull()
    expect(takeTurnBudget('lookAts')).toMatch(/look-at limit reached \(8 pictures per user message\)/)
    refundTurnBudget('lookAts')
    expect(getTurnBudgetUse().lookAts).toBe(7)
    expect(takeTurnBudget('lookAts')).toBeNull()
    refundTurnBudget('scripts')
    expect(getTurnBudgetUse().scripts).toBe(0)
  })

  it('SRS-15 AC-23 keepLookAts keeps the look-at count (the review turn of the same message) and resets the others', () => {
    takeTurnBudget('lookAts')
    takeTurnBudget('scripts')
    resetTurnBudget({ keepLookAts: true })
    expect(getTurnBudgetUse()).toEqual({ delegations: 0, scripts: 0, lookAts: 1, judgeRuns: 0 })
    resetTurnBudget()
    expect(getTurnBudgetUse().lookAts).toBe(0)
  })
})

describe('SRS-16 AC-5 judge run budget (FR-5.4)', () => {
  it('SRS-16 AC-5 FR-5.4: two runs are allowed, the third is refused with the limit text', () => {
    expect(takeTurnBudget('judgeRuns')).toBeNull()
    expect(takeTurnBudget('judgeRuns')).toBeNull()
    expect(takeTurnBudget('judgeRuns')).toBe('Limit reached: 2 judge runs per message.')
    expect(getTurnBudgetUse().judgeRuns).toBe(2)
  })

  it('SRS-16 AC-5 FR-5.4: kept across the same message (keepLookAts), zero after a plain reset', () => {
    takeTurnBudget('judgeRuns')
    takeTurnBudget('judgeRuns')
    resetTurnBudget({ keepLookAts: true })
    expect(takeTurnBudget('judgeRuns')).toMatch(/Limit reached/)
    resetTurnBudget()
    expect(getTurnBudgetUse().judgeRuns).toBe(0)
    expect(takeTurnBudget('judgeRuns')).toBeNull()
  })
})
