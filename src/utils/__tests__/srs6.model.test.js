// SRS-6 §10.4: model-based test tying src/utils/delegation.js to specs/quint/srs6_delegation.qnt.
// The real checkDelegation / checkHandoff are the guards of a simulated state with the model's
// actions (user message, delegate, finish nested, finish turn, handoff); after every step the
// model's all_inv invariants are asserted. Seeded random sequences: bounded testing, not proof.
// @covers SRS-6 FR-1.1 FR-1.2 FR-1.3 FR-1.4 FR-3.1 FR-3.2 FR-3.3 FR-3.4
import { describe, it, expect } from 'vitest'
import { checkDelegation, checkHandoff, MAX_DELEGATION_DEPTH, MAX_HANDOFFS_PER_TURN } from '../delegation.js'

const AGENTS = ['penpot-wizard', 'web-projects-director', 'planner', 'drawer', 'designer', 'illustrator']
const LEAF = ['drawer']

function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const pick = (r, list) => list[Math.floor(r() * list.length)]
const key = (c) => c.join('>')
const distinct = (l) => new Set(l).size === l.length
const isPrefix = (p, l) => p.length < l.length && p.every((x, i) => l[i] === x)

function allInv(s) {
  const chains = [...s.calls.values()]
  expect(chains.every(distinct)).toBe(true) // inv_noRepeat
  expect(chains.every((c) => c.length <= MAX_DELEGATION_DEPTH + 1)).toBe(true) // inv_depth
  expect(chains.every((c) => c.slice(0, -1).every((a) => !LEAF.includes(a)))).toBe(true) // inv_leafNoChildren
  expect(chains.every((c) => c[0] === s.active)).toBe(true) // inv_rootIsActive
  expect(s.handoffByNonHolder).toBe(false) // inv_handoffByHolder
  expect(distinct(s.holders)).toBe(true) // inv_holdersDistinct
  expect(s.holders.length).toBeLessThanOrEqual(MAX_HANDOFFS_PER_TURN + 1) // inv_handoffLimit
}

describe('SRS-6 model: delegation and handoff guards (Quint srs6_delegation)', () => {
  it('all_inv holds over 2000 random sequences of 40 steps, and the guards do refuse', () => {
    const r = rng(6)
    const refusals = new Set()
    let maxDepthSeen = 0
    for (let seq = 0; seq < 2000; seq += 1) {
      const s = { calls: new Map(), active: pick(r, AGENTS.filter((a) => !LEAF.includes(a))), holders: [], busy: false, handoffByNonHolder: false }
      for (let step = 0; step < 40; step += 1) {
        const action = r()
        if (!s.busy) {
          s.calls = new Map([[s.active, [s.active]]])
          s.holders = [s.active]
          s.busy = true
        } else if (action < 0.55) {
          const c = pick(r, [...s.calls.values()])
          const t = pick(r, AGENTS)
          const res = checkDelegation(c, t, { knownIds: AGENTS, leafIds: LEAF })
          if (res.ok) {
            s.calls.set(key(res.chain), res.chain)
            maxDepthSeen = Math.max(maxDepthSeen, res.chain.length)
          } else refusals.add(res.reason)
        } else if (action < 0.8) {
          const leaves = [...s.calls.values()].filter((c) => c.length > 1 && ![...s.calls.values()].some((o) => isPrefix(c, o)))
          if (leaves.length) s.calls.delete(key(pick(r, leaves)))
          else if ([...s.calls.values()].every((c) => c.length === 1)) { s.calls = new Map(); s.busy = false }
        } else {
          const c = pick(r, [...s.calls.values()])
          const t = pick(r, AGENTS)
          const res = checkHandoff({ chain: c, turnHolders: s.holders, targetId: t, knownIds: AGENTS })
          if (res.ok) {
            if (c[c.length - 1] !== s.active) s.handoffByNonHolder = true
            s.holders = res.turnHolders
            s.active = t
            s.calls = new Map([[t, [t]]])
          } else refusals.add(res.reason)
        }
        allInv(s)
      }
    }
    // non-vacuity: every refusal reason was exercised and the depth limit was reached
    expect([...refusals].sort()).toEqual(['cycle', 'depth', 'leaf', 'limit', 'nested', 'pingpong', 'self'])
    expect(maxDepthSeen).toBe(MAX_DELEGATION_DEPTH + 1)
  })
})
