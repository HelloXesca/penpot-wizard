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
