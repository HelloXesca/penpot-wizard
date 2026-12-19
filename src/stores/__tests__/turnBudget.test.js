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
