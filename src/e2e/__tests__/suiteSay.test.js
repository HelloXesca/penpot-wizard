import { describe, it, expect } from 'vitest'
import { runChecks } from '../suite.js'

const check = (run, extra = {}) => ({ id: 'X', ac: 'SRS-23 T-1', name: 'n', group: 'g', run, ...extra })

describe('SRS-23 T-1: instructions while a check waits', () => {
  it('SRS-23 T-1: ctx.say emits a RUN row with the text, then the final row', async () => {
    const rows = []
    await runChecks([check((ctx) => { ctx.say('a'); return { ok: true, detail: 'done' } })], { onRow: (r) => { rows.push(r) } })
    expect(rows.map((r) => [r.status, r.detail])).toEqual([['RUN', ''], ['RUN', 'a'], ['PASS', 'done']])
  })
  it('SRS-23 T-1: say after the harness timeout emits nothing', async () => {
    const rows = []
    let late
    const slow = check((ctx) => new Promise(() => { late = () => ctx.say('too late') }), { timeoutMs: 10 })
    await runChecks([slow], { onRow: (r) => { rows.push(r) } })
    late()
    expect(rows.map((r) => r.status)).toEqual(['RUN', 'FAIL'])
  })
  it('SRS-23 T-1: stopRequested follows shouldStop', async () => {
    let stop = false
    const seen = []
    await runChecks([check((ctx) => { seen.push(ctx.stopRequested()); stop = true; seen.push(ctx.stopRequested()); return { ok: true } })], { shouldStop: () => stop })
    expect(seen).toEqual([false, true])
  })
})
