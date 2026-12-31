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
    const { fail } = set // as it was when the check was asked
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
    if (fail) throw new Error(fail)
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

  it('SRS-23 AC-17(4) a library whose first read is running is still being indexed', async () => {
    const kit = make()
    kit.set.delay = 1e9
    await kit.turn()
    const out = await statusOf(kit)
    expect(out.status).toBe('partial')
    expect(out.dirty).toEqual([{ source: '/libraries/Acme DS', name: 'Acme DS', state: 'still being indexed' }])
    expect(isIndexing(out)).toBe(true)
  })

  it.each([
    ['the check fails', (s) => { s.fail = 'no' }],
    ['the library fails', (s) => { s.error = 'broken' }],
  ])('SRS-23 D-8 case 2: never read because %s: named as not read, no card, one more try', async (_name, broken) => {
    const kit = make()
    broken(kit.set)
    await kit.turn()
    const found = await kit.grep({ pattern: 'acme-red' })
    expect(found.payload.dirty).toEqual([
      { source: '/libraries/Acme DS', name: 'Acme DS', state: 'not read yet', failed: true, unchecked: true },
    ])
    expect(isIndexing(found.payload)).toBe(false)
    expect(found.message).toContain('Could not be read, so not searched: Acme DS. Waiting will not help; searching once with waitForFresh: true tries the check again.')
    expect(found.message).not.toContain('to wait for it')
    expect(found.message).not.toContain('comments')
  })

  it.each([
    ['fails', (s) => { s.fail = 'no' }],
    ['leaves the library out', (s) => { s.error = 'busy' }],
  ])('SRS-23 FR-2.11 a check that %s while a search waits is tried again at once', async (_name, broken) => {
    const kit = make()
    await kit.turn()
    kit.set.delay = 1500
    broken(kit.set)
    kit.index.beginTurn()
    await tick(LIMITS.checkMs)
    const before = kit.set.calls.length
    let out = null
    kit.search({ waitForFresh: true }).then((r) => { out = r })
    await tick(100)
    kit.set.delay = 0
    // The reply on its way was made before this: the fake throws after its delay.
    await tick(300)
    expect(kit.set.calls).toHaveLength(before)
    Object.assign(kit.set, { fail: null })
    if (kit.set.error) kit.set.error = null
    await tick(200)
    expect(kit.set.calls).toHaveLength(before + 1)
    expect(out.payload.status).toBe('complete')
  })

  it('SRS-23 FR-2.11 the wait ends when the retry of the turn is used and fails', async () => {
    const kit = make()
    await kit.turn()
    kit.set.delay = 1500
    kit.set.fail = 'no'
    kit.index.beginTurn()
    await tick(LIMITS.checkMs)
    let out = null
    kit.search({ waitForFresh: true }).then((r) => { out = r })
    await tick(2500) // 0.5 s left of the first check, 1.5 s of the retry
    expect(out.payload.status).toBe('partial')
  })

  it('SRS-23 FR-2.11 a wait for the file alone does not try a failed check again', async () => {
    const kit = make()
    kit.set.fail = 'no'
    await kit.turn()
    const before = kit.set.calls.length
    kit.reader.add('new-one')
    kit.index.markDirty()
    const search = kit.search({ pattern: '/project/**', waitForFresh: true })
    await tick(100)
    expect((await search).payload.status).toBe('complete')
    expect(kit.set.calls).toHaveLength(before)
  })

  it('SRS-23 FR-2.11 a check that fails under a wait for the file alone is not tried again', async () => {
    const kit = make()
    await kit.turn()
    const read = kit.reader.read
    kit.reader.read = () => new Promise((resolve) => setTimeout(() => resolve(read()), 3000))
    kit.set.delay = 1500
    kit.set.fail = 'no'
    kit.index.beginTurn()
    await tick(LIMITS.checkMs)
    const before = kit.set.calls.length
    kit.index.markDirty()
    let out = null
    kit.search({ pattern: '/project/**', waitForFresh: true }).then((r) => { out = r })
    await tick(1000) // the check has failed, the file is still being read
    expect(out).toBeNull()
    expect(kit.set.calls).toHaveLength(before)
    await tick(3000)
    expect(out.payload.status).toBe('complete')
    expect(kit.set.calls).toHaveLength(before)
  })

  it('SRS-23 FR-2.8 a check that finds every library the same builds no new list of sources', async () => {
    const kit = make()
    await kit.turn()
    const { sources } = kit.index.view()
    await kit.index.checkLibraries()
    expect(kit.index.view().sources).toBe(sources)
  })

  it('SRS-23 FR-2.4 a check reply about another file drops the index', async () => {
    const kit = make()
    await kit.turn()
    const check = kit.reader.check
    const reads = vi.spyOn(kit.reader, 'read')
    let other = true
    kit.reader.check = async (known) => ({ ...(await check(known)), ...(other ? { file: { id: 'another' } } : {}) })
    const index = createProjectIndex({ reader: kit.reader })
    index.beginTurn()
    await tick(LIMITS.debounceMs)
    const before = reads.mock.calls.length
    await index.checkLibraries()
    other = false
    await tick(LIMITS.debounceMs)
    expect(reads.mock.calls.length).toBeGreaterThan(before)
  })

  it('SRS-23 FR-2.8 a plugin that always leaves one for later is asked a limited number of times', async () => {
    const kit = make()
    let calls = 0
    kit.reader.check = async () => {
      calls += 1
      const one = { source: { key: 'lib:l1', kind: 'library', id: 'l1', name: 'Acme DS', hash: `h${calls}`, assets: assets({}), unread: [], truncated: [] } }
      return { connected: [{ id: 'l1', name: 'Acme DS' }, { id: 'l2', name: 'Kit' }], libraries: { l1: one, l2: { later: true } } }
    }
    await kit.index.checkLibraries()
    expect(calls).toBe(LIMITS.checkRounds)
    expect(kit.lib('l2')).toMatchObject({ indexed: false, building: false })
  })

  it('SRS-23 FR-1.4 the summary names the checked libraries while the lists are still being read', async () => {
    const kit = make()
    kit.reader.lists = () => new Promise(() => {})
    await kit.turn()
    expect(turnSummary(kit.index.view())).toContain('Connected libraries: Acme DS')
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

describe('SRS-26 FR-4.6: reading the libraries again on request', () => {
  it('AC-10: a change made since the last check is read, and the library counts as unchecked until it is', async () => {
    const kit = make()
    kit.index.refreshLists()
    await tick(LIMITS.debounceMs)
    await kit.turn()
    expect(kit.lib().phase).toBe('clean')
    kit.libs.get('l1').v = 2
    kit.set.delay = 50
    const done = kit.index.recheckLibraries()
    expect(kit.lib().unchecked).toBe(true)
    await tick(100)
    await done
    expect(kit.lib().unchecked).toBeUndefined()
    expect(kit.set.calls.at(-1)).toEqual({ l1: 'h1' })
  })

  it('AC-10: a check that fails leaves the library unchecked', async () => {
    const kit = make()
    kit.index.refreshLists()
    await tick(LIMITS.debounceMs)
    await kit.turn()
    kit.set.fail = 'no'
    await kit.index.recheckLibraries()
    expect(kit.lib().unchecked).toBe(true)
  })
})
