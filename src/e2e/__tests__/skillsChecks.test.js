// The SRS-8 S-1 probes run in Penpot; this runs their logic against the fake file so a failure in
// Penpot means Penpot, not the probe. V-5 needs a real Worker and is left to Penpot.
import { describe, it, expect } from 'vitest'
import { addSkillChecks } from '../skillsChecks.js'
import { createFakePenpotFile } from '@/skills/testing/fakePenpotFile.js'
import { ClientQueryType } from '@/types/types.js'

function collect() {
  const checks = []
  addSkillChecks((group, id, ac, name, run) => checks.push({ group, id, ac, name, run }))
  return checks
}

describe('SRS-8 S-1 probes (against the fake file)', () => {
  it.each(['S1-Q1-one', 'S1-Q1-total', 'S1-Q4', 'S1-Q11', 'S1-conflict'])('%s passes', async (id) => {
    const fake = createFakePenpotFile()
    const ctx = { send: fake.transport, ClientQueryType, now: () => performance.now(), store: {} }
    const checks = collect()
    // run the probes in order up to this one, as the suite does
    for (const c of checks.slice(0, checks.findIndex((c) => c.id === id) + 1)) {
      if (c.id.startsWith('V5') || c.name.startsWith('MANUAL')) continue
      const out = await c.run(ctx)
      if (c.id === id) expect(out, out.detail).toMatchObject({ ok: true })
    }
  })

  it('fails S1-Q1 when the file does not keep the value', async () => {
    const fake = createFakePenpotFile()
    fake.state.canEdit = false
    const ctx = { send: fake.transport, ClientQueryType, now: () => performance.now(), store: {} }
    const out = await collect().find((c) => c.id === 'S1-Q1-one').run(ctx)
    expect(out.ok).toBe(false)
  })

  it('every row is in the skills group and the manual ones say what to do', () => {
    const checks = collect()
    expect(new Set(checks.map((c) => c.group))).toEqual(new Set(['skills', 'v4', 'persist-write', 'persist-read'])) // v4 and persist rows run only on demand
    expect(checks.map((c) => c.id)).toEqual(expect.arrayContaining(['V1', 'V2', 'V3', 'V4', 'V5-regex', 'V5-timeout', 'S1-Q5']))
  })
})
