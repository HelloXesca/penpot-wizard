// SRS-6: delegation and handoff guards.
import { describe, it, expect } from 'vitest'
import { checkDelegation, checkHandoff, chainFromContext, MAX_DELEGATION_DEPTH, MAX_HANDOFFS_PER_TURN } from '../delegation.js'

const knownIds = ['penpot-wizard', 'web-projects-director', 'designer', 'planner', 'drawer', 'component-builder', 'illustrator']
const leafIds = ['drawer', 'component-builder']
const opts = { knownIds, leafIds }

describe('checkDelegation (FR-1)', () => {
  it('the reported loop: the Director called by the Wizard cannot send the job to itself', () => {
    const r = checkDelegation(['penpot-wizard', 'web-projects-director'], 'web-projects-director', opts)
    expect(r).toMatchObject({ ok: false, reason: 'self' })
    expect(r.message).toMatch(/do not send the query to yourself/)
    expect(r.message).toMatch(/designer, planner, drawer/) // suggests specialists not in the chain
    expect(r.message).not.toMatch(/penpot-wizard/)
  })

  it('refuses sending work back up the chain (A -> B -> A)', () => {
    const r = checkDelegation(['penpot-wizard', 'web-projects-director'], 'penpot-wizard', opts)
    expect(r).toMatchObject({ ok: false, reason: 'cycle' })
    expect(r.message).toMatch(/penpot-wizard → web-projects-director/)
  })

  it('allows a specialist and extends the chain', () => {
    expect(checkDelegation(['penpot-wizard', 'web-projects-director'], 'planner', opts))
      .toEqual({ ok: true, chain: ['penpot-wizard', 'web-projects-director', 'planner'] })
  })

  it(`allows ${MAX_DELEGATION_DEPTH} delegations below the user-facing agent, not more`, () => {
    let chain = ['penpot-wizard']
    for (const next of ['web-projects-director', 'designer', 'illustrator']) {
      const r = checkDelegation(chain, next, { knownIds })
      expect(r.ok).toBe(true)
      chain = r.chain
    }
    expect(chain).toHaveLength(MAX_DELEGATION_DEPTH + 1)
    expect(checkDelegation(chain, 'planner', { knownIds })).toMatchObject({ ok: false, reason: 'depth' })
  })

  it('refuses unknown targets and delegation from leaf agents', () => {
    expect(checkDelegation(['penpot-wizard'], 'ghost', opts)).toMatchObject({ ok: false, reason: 'unknown' })
    expect(checkDelegation(['web-projects-director', 'drawer'], 'illustrator', opts)).toMatchObject({ ok: false, reason: 'leaf' })
  })

  it('a top-level call with no chain falls back to the active agent', () => {
    expect(chainFromContext(undefined, 'penpot-wizard')).toEqual(['penpot-wizard'])
    expect(chainFromContext({ delegationChain: [] }, 'penpot-wizard')).toEqual(['penpot-wizard'])
    expect(chainFromContext({ delegationChain: ['a', '', 7, 'b'] }, 'x')).toEqual(['a', 'b'])
    expect(chainFromContext(null, undefined)).toEqual([])
  })
})

describe('checkHandoff (FR-3)', () => {
  const base = { knownIds }
  it('allows a handoff from the user-facing agent and records the holder', () => {
    expect(checkHandoff({ ...base, chain: ['penpot-wizard'], turnHolders: ['penpot-wizard'], targetId: 'designer' }))
      .toEqual({ ok: true, turnHolders: ['penpot-wizard', 'designer'] })
  })
  it('refuses self, ping-pong, nested callers and too many handoffs', () => {
    expect(checkHandoff({ ...base, chain: ['designer'], turnHolders: ['designer'], targetId: 'designer' })).toMatchObject({ reason: 'self' })
    expect(checkHandoff({ ...base, chain: ['designer'], turnHolders: ['penpot-wizard', 'designer'], targetId: 'penpot-wizard' })).toMatchObject({ reason: 'pingpong' })
    expect(checkHandoff({ ...base, chain: ['penpot-wizard', 'designer'], turnHolders: ['penpot-wizard'], targetId: 'planner' })).toMatchObject({ reason: 'nested' })
    const holders = ['penpot-wizard', 'designer', 'planner']
    expect(holders.length).toBe(MAX_HANDOFFS_PER_TURN + 1)
    expect(checkHandoff({ ...base, chain: ['planner'], turnHolders: holders, targetId: 'illustrator' })).toMatchObject({ reason: 'limit' })
    expect(checkHandoff({ ...base, chain: ['planner'], turnHolders: ['planner'], targetId: 'ghost' })).toMatchObject({ reason: 'unknown' })
  })
})
