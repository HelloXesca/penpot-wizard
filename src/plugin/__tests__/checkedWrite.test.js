// SRS-26 FR-3.6, FR-3.9, FR-3.10: the shared compare, write and read back.
import { describe, it, expect } from 'vitest'
import { runCheckedWrites, sameValue } from '../checkedWrite'

const world = () => ({ a: 1, b: 1, c: 1 })
const kind = (values, { lie = [] } = {}) => ({
  read: (t) => (t.id in values ? { v: values[t.id] } : null),
  same: (read, expects) => read.v === expects,
  write: (t) => { values[t.id] = 2 },
  wrote: (t) => !lie.includes(t.id) && values[t.id] === 2,
  restore: (t, _pp, read) => { values[t.id] = read.v },
})
const targets = ['a', 'b', 'c'].map((id) => ({ type: 'layer', id }))
const run = (k, over = {}, opts) => runCheckedWrites({}, k, { targets, expects: [1, 1, 1], args: {}, ...over }, opts)

describe('SRS-26 checked write', () => {
  it('AC-3: a target edited after the check is skipped and the others are written', async () => {
    const values = { ...world(), b: 9 }
    expect(await run(kind(values))).toEqual({ fixed: ['a', 'c'], skipped: ['b'], failed: [] })
    expect(values).toEqual({ a: 2, b: 9, c: 2 })
  })

  it('AC-3: a write that does not read back is put back and counted failed, and each target is reported once', async () => {
    const values = world()
    const out = await run(kind(values, { lie: ['b'] }))
    expect(out).toEqual({ fixed: ['a', 'c'], skipped: [], failed: ['b'] })
    expect(values.b).toBe(1)
    expect([...out.fixed, ...out.skipped, ...out.failed].sort()).toEqual(['a', 'b', 'c'])
  })

  it('AC-3: a throwing write is failed, a missing target is skipped, and with dryRun nothing is written', async () => {
    const values = world()
    const k = kind(values)
    k.write = () => { throw new Error('no edit access') }
    delete values.c
    expect(await run(k)).toEqual({ fixed: [], skipped: ['c'], failed: ['a', 'b'] })
    const dry = world()
    expect((await run(kind(dry), {}, { dryRun: true })).fixed).toEqual(['a', 'b', 'c'])
    expect(dry).toEqual(world())
  })
})

describe('sameValue', () => {
  it('an image fill is the same although its method is new on each read', () => {
    const read = (id = 'i') => ({ fillImage: { id, width: 10, data: () => Promise.resolve() } })
    expect(sameValue(read(), read())).toBe(true)
    expect(sameValue(read(), { fillImage: { id: 'i', width: 10 } })).toBe(true)
    expect(sameValue(read(), read('other'))).toBe(false)
  })
})

describe('SRS-26 a kind that waits', () => {
  /** A target is "placed" first and finished after the wait; `log` keeps the order of everything. */
  const waiting = (values, log, { lie = [], clean = true } = {}) => ({
    read: (t) => (t.id in values ? { v: values[t.id] } : null),
    same: (read, expects) => read.v === expects,
    write: (t, _pp, _args, _e, made) => { made.id = t.id; log.push(`place ${t.id}`) },
    wrote: (t) => !lie.includes(t.id),
    restore: (t) => { log.push(`restore ${t.id}`); return clean },
    settle: (t, _pp, _args, expects, made, go) => {
      if (!go || values[t.id] !== expects) { log.push(`take back ${made.id}`); return 'skipped' }
      values[t.id] = 2
      return 'fixed'
    },
  })
  const held = () => {
    const open = []
    return { wait: () => new Promise((resolve) => open.push(resolve)), next: async () => { open.shift()(); await new Promise((r) => setTimeout(r, 0)) } }
  }

  it('AC-3: the original is finished only after the second check, and each target is reported once', async () => {
    const values = world()
    const log = []
    const w = held()
    const done = run(waiting(values, log), {}, { wait: w.wait })
    expect(values).toEqual(world())
    values.b = 9 // an edit during the wait is respected
    await w.next()
    await w.next()
    expect(await done).toEqual({ fixed: ['a', 'c'], skipped: ['b'], failed: [] })
    expect(log).toContain('take back b')
    expect(values).toEqual({ a: 2, b: 9, c: 2 })
  })

  it('AC-3: a reason to stop after the wait takes back everything that was placed', async () => {
    const values = world()
    const log = []
    const out = await run(waiting(values, log), {}, { wait: async () => {}, guard: () => 'turn' })
    expect(out).toEqual({ fixed: [], skipped: ['a', 'b', 'c'], failed: [], reason: 'turn' })
    expect(values).toEqual(world())
  })

  it('AC-3: a failed write also waits for the layout, and what cannot be taken back is unknown', async () => {
    let waits = 0
    const wait = async () => { waits += 1 }
    expect(await run(waiting(world(), [], { lie: ['a', 'b', 'c'] }), {}, { wait })).toEqual({ fixed: [], skipped: [], failed: ['a', 'b', 'c'] })
    expect(waits).toBe(2)
    expect((await run(waiting(world(), [], { lie: ['a'], clean: false }), {}, { wait })).unknown).toEqual(['a'])
  })

  it('AC-3: with nothing to write there is no wait, and a dry run of a kind that looks tells what it saw', async () => {
    const wait = () => { throw new Error('no wait expected') }
    expect((await run(waiting(world(), []), { expects: [0, 0, 0] }, { wait })).skipped).toEqual(['a', 'b', 'c'])
    const k = { ...waiting(world(), []), look: (t) => `saw ${t.id}` }
    expect((await run(k, {}, { dryRun: true, wait })).seen).toEqual(['saw a', 'saw b', 'saw c'])
  })
})

describe('SRS-26 FR-3.6 a check after the wait that throws', () => {
  it('AC-3: stops, and what was made is still taken back', async () => {
    const seen = []
    const kind = { read: () => 1, same: () => true, write: () => {}, wrote: () => true, restore: () => true, settle: (t, pp, a, e, made, go) => { seen.push(go); return 'skipped' } }
    const out = await runCheckedWrites({}, kind, { targets: [{ id: 'a' }], expects: [[]] }, { wait: async () => {}, guard: () => { throw new Error('gone') } })
    expect(seen).toEqual([false])
    expect(out).toMatchObject({ skipped: ['a'], reason: 'asset-changed' })
  })
})

describe('SRS-36 FR-4.6: a kind that writes in rounds', () => {
  // `steps` says what settle answers in each round
  const scene = ({ rounds, steps = ['fixed'], wrote = true, guard = () => null } = {}) => {
    const log = []
    const kind = {
      ...(rounds && { rounds }),
      read: () => 1,
      same: () => true,
      write: () => { log.push('write') },
      wrote: () => wrote,
      restore: () => { log.push('restore'); return true },
      settle: (t, pp, args, expects, made, go) => {
        log.push(`settle ${go}${made.failed ? ' failed' : ''}`)
        return steps.shift() ?? 'again'
      },
    }
    const options = { wait: async () => { log.push('wait') }, guard: () => { log.push('guard'); return guard() } }
    const out = () => runCheckedWrites({}, kind, { targets: [{ id: 'a' }], expects: [[]] }, options)
    return { log, out }
  }

  it('SRS-36 FR-4.6: without rounds there is one guard and two waits, as before', async () => {
    const s = scene()
    expect((await s.out()).fixed).toEqual(['a'])
    expect(s.log).toEqual(['write', 'wait', 'guard', 'settle true', 'wait'])
  })

  it('SRS-36 FR-4.6: each again adds one wait and one more call', async () => {
    const s = scene({ rounds: 5, steps: ['again', 'fixed'] })
    expect((await s.out()).fixed).toEqual(['a'])
    expect(s.log).toEqual(['write', 'wait', 'guard', 'settle true', 'wait', 'guard', 'settle true', 'wait'])
  })

  it('SRS-36 FR-4.6: a reason to stop in the second round stays', async () => {
    let n = 0
    const s = scene({ rounds: 5, steps: ['again', 'again', 'skipped'], guard: () => (++n === 2 ? 'turn' : null) })
    expect(await s.out()).toMatchObject({ skipped: ['a'], reason: 'turn' })
    expect(s.log.filter((x) => x.startsWith('settle'))).toEqual(['settle true', 'settle false', 'settle false'])
  })

  it('SRS-36 FR-4.6: a target still open after the last round is unknown', async () => {
    const s = scene({ rounds: 3, steps: [] })
    expect((await s.out()).unknown).toEqual(['a'])
    expect(s.log.filter((x) => x.startsWith('settle'))).toHaveLength(3)
  })

  it('SRS-36 FR-4.6: a write that does not read back goes to settle with rounds, and is restored without', async () => {
    const rounds = scene({ rounds: 5, wrote: false, steps: ['failed'] })
    expect((await rounds.out()).failed).toEqual(['a'])
    expect(rounds.log).toEqual(['write', 'wait', 'guard', 'settle true failed', 'wait'])
    const one = scene({ wrote: false })
    expect((await one.out()).failed).toEqual(['a'])
    expect(one.log).toEqual(['write', 'restore', 'wait', 'guard', 'wait'])
  })
})
