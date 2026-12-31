// SRS-23 FR-2.8, D-11, FR-2.11 (AC-17, AC-19(2)): the turn-start check of the libraries, in the index.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createSkillFsTools } from '@/assets/tools/skillFsTools.js'
import { literalRunner } from '@/skills/grepRunner.js'
import { createProjectIndex, LIMITS } from '../index.js'
import { isIndexing } from '../status.js'
import { turnSummary } from '../summary.js'
import { fakeReader } from './fakeReader.js'
import { assets, colour } from './fixtures.js'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())
const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms)

/** Libraries the plugin knows: id to { name, colour, v }. `answer` changes how the next checks go. */
function make() {
  const reader = fakeReader()
  const libs = new Map([['l1', { name: 'Acme DS', colour: 'acme-red', v: 1 }]])
  const set = { delay: 0, fail: null, error: null, calls: [], connected: null }
  const named = () => [...libs].map(([id, l]) => ({ id, name: l.name }))
  reader.lists = async () => ({ connected: named(), notConnected: [] })
  reader.check = async (known) => {
    set.calls.push(known)
    const reply = {
      connected: set.connected ?? named(),
      libraries: Object.fromEntries([...libs].map(([id, l]) => {
        const hash = `h${l.v}`
        if (set.error) return [id, { error: set.error }]
        if (known[id] === hash) return [id, { same: true }]
        return [id, { source: { key: `lib:${id}`, kind: 'library', id, name: l.name, hash, assets: assets({ colors: [colour(`${id}-c`, l.colour)] }), unread: [], truncated: [] } }]
      })),
    }
    if (set.delay) await new Promise((r) => setTimeout(r, set.delay))
    if (set.fail) throw new Error(set.fail)
    return reply
  }
  const index = createProjectIndex({ reader })
  const [glob, , grep] = createSkillFsTools({
    getSnapshot: () => ({ perAgent: { e2e: { visible: [] } } }),
    recordUse() {},
    runner: literalRunner,
    project: { isOn: () => true, provider: index },
  })
  const as = { experimental_context: { delegationChain: ['e2e'] } }
  return {
    reader, libs, set, index,
    lib: (id = 'l1') => index.view().state.sources[`lib:${id}`],
    search: (args = {}) => glob.function({ pattern: '/{project,libraries}/**', ...args }, as),
    grep: (args) => grep.function(args, as),
    /** A turn that has had time to end its check. */
    async turn() {
      index.beginTurn()
      await tick(LIMITS.debounceMs)
    },
  }
}
const statusOf = async (kit, args) => (await kit.search(args)).payload

describe('SRS-23 FR-2.8: the turn-start check', () => {
  it('SRS-23 AC-17(1) a check in time gives a complete answer with the library in it', async () => {
    const kit = make()
    await kit.turn()
    const out = await statusOf(kit)
    expect(out.status).toBe('complete')
    expect(out.paths.map((p) => p.path)).toContain('/libraries/Acme DS/colors/acme-red.md')
    expect((await kit.grep({ pattern: 'acme-red' })).payload.results).toHaveLength(1)
    expect(turnSummary(kit.index.view())).toContain('Connected libraries: Acme DS')
  })

  it('SRS-23 AC-17(3) the next turn sends the hash, and finds what changed', async () => {
    const kit = make()
    await kit.turn()
    await kit.turn()
    expect(kit.set.calls.at(-1)).toEqual({ l1: 'h1' })
    expect((await statusOf(kit)).status).toBe('complete')
    kit.libs.set('l1', { name: 'Acme DS', colour: 'acme-blue', v: 2 })
    await kit.turn()
    expect((await kit.grep({ pattern: 'acme-blue' })).payload).toMatchObject({ status: 'complete', results: [expect.anything()] })
  })

  it('SRS-23 AC-17(2) the turn starts at 1 s; the library is labelled with the age, then a late reply counts', async () => {
    const kit = make()
    await kit.turn()
    await tick(12 * 60000)
    kit.set.delay = 1500
    let started = false
    kit.index.beginTurn().then(() => { started = true })
    await tick(LIMITS.checkMs - 1)
    expect(started).toBe(false)
    await tick(1)
    expect(started).toBe(true)
    const found = await kit.grep({ pattern: 'acme-red' })
    expect(found.payload.status).toBe('partial')
    expect(found.payload.dirty).toEqual([{ source: '/libraries/Acme DS', name: 'Acme DS', state: 'may be out of date', unchecked: true, checked: 12 }])
    expect(found.payload.results[0].outOfDate).toBe(true)
    expect(found.message).toContain('Acme DS: may be out of date, checked 12 minutes ago.')
    expect(isIndexing(found.payload)).toBe(false)
    await tick(500)
    expect((await statusOf(kit)).status).toBe('complete')
  })

  it('SRS-23 AC-17(4) a library never checked is still being indexed', async () => {
    const kit = make()
    kit.set.fail = 'no'
    await kit.turn()
    const out = await statusOf(kit)
    expect(out.status).toBe('partial')
    expect(out.dirty).toEqual([{ source: '/libraries/Acme DS', name: 'Acme DS', state: 'still being indexed', failed: true }])
    expect(isIndexing(out)).toBe(true)
  })

  it.each([
    ['the message fails', (s) => { s.fail = 'no' }],
    ['the library fails', (s) => { s.error = 'broken' }],
    ['the message never ends', (s) => { s.delay = 1e9 }],
  ])('SRS-23 FR-2.8 never complete when %s after an earlier good check', async (_name, broken) => {
    const kit = make()
    await kit.turn()
    broken(kit.set)
    await kit.turn()
    for (const after of [0, LIMITS.checkReadMs]) {
      await tick(after)
      const out = await statusOf(kit)
      expect(out.status).toBe('partial')
      expect(out.dirty[0]).toMatchObject({ state: 'may be out of date', unchecked: true })
    }
  })

  it('SRS-23 FR-2.8 a reply of an older turn is ignored', async () => {
    const kit = make()
    await kit.turn()
    kit.set.delay = 2000
    await kit.turn()
    kit.set.delay = 5000
    await kit.turn()
    await tick(2000) // the reply of the older turn
    expect(kit.lib()).toMatchObject({ unchecked: true })
    await tick(3000)
    expect(kit.lib().unchecked).toBeUndefined()
  })

  it('SRS-23 FR-2.4 a new library is indexed, and a disconnected one leaves, at the next turn', async () => {
    const kit = make()
    await kit.turn()
    kit.libs.set('l2', { name: 'Kit', colour: 'kit-green', v: 1 })
    await kit.turn()
    expect((await kit.grep({ pattern: 'kit-green' })).payload).toMatchObject({ status: 'complete', results: [expect.anything()] })
    kit.libs.delete('l1')
    await kit.turn()
    expect(kit.lib()).toBeUndefined()
    const out = await statusOf(kit)
    expect(out.paths.every((p) => !p.path.startsWith('/libraries/Acme'))).toBe(true)
    expect(out.status).toBe('complete')
  })

  it('SRS-23 FR-2.4 a library connected by the agent is checked in the same turn, after the running check', async () => {
    const kit = make()
    kit.set.delay = 500
    await kit.turn()
    await tick(500)
    kit.set.delay = 3000
    kit.index.beginTurn()
    await tick(100)
    kit.libs.set('l2', { name: 'Kit', colour: 'kit-green', v: 1 })
    kit.index.refreshLists() // PROJECT_WRITE { lists }
    await tick()
    expect((await statusOf(kit)).status).toBe('partial')
    kit.set.delay = 0
    await tick(6000)
    expect(kit.lib('l2')).toMatchObject({ indexed: true, dirty: false })
    expect((await statusOf(kit)).status).toBe('complete')
  })

  it('SRS-23 FR-2.11 AC-19(2) a failed check is tried again once per turn, by waitForFresh', async () => {
    const kit = make()
    await kit.turn()
    kit.set.fail = 'no'
    await kit.turn()
    const before = kit.set.calls.length
    const first = kit.search({ waitForFresh: true })
    await tick(100)
    expect((await first).payload.status).toBe('partial')
    expect(kit.set.calls).toHaveLength(before + 1)
    kit.set.fail = null
    const second = kit.search({ waitForFresh: true })
    await tick()
    expect((await second).payload.status).toBe('partial')
    expect(kit.set.calls).toHaveLength(before + 1)
    await kit.turn()
    expect((await statusOf(kit)).status).toBe('complete')
  })

  it('SRS-23 FR-2.11 the retry that works gives a complete answer', async () => {
    const kit = make()
    await kit.turn()
    kit.set.error = 'busy'
    await kit.turn()
    kit.set.error = null
    const search = kit.search({ waitForFresh: true })
    await tick(100)
    expect((await search).payload.status).toBe('complete')
  })

  it('SRS-23 FR-2.4 reset during a check drops it, and the libraries are read again', async () => {
    const kit = make()
    await kit.turn()
    kit.set.delay = 1000
    kit.libs.set('l1', { name: 'Acme DS', colour: 'old-file', v: 2 })
    kit.index.beginTurn()
    await tick(10)
    kit.libs.set('l1', { name: 'Acme DS', colour: 'new-file', v: 3 })
    kit.set.delay = 2000
    kit.index.reset()
    await tick(1100)
    expect(kit.lib()?.indexed).toBeFalsy()
    await tick(1500)
    expect((await kit.grep({ pattern: 'new-file' })).payload.results).toHaveLength(1)
  })
})
