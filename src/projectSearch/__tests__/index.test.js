// SRS-23 step 3: the index of the project sources (FR-2.1, FR-2.4, FR-2.5, FR-2.9, FR-2.11; AC-3, AC-19(1)).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createProjectIndex, LIMITS } from '../index.js'
import { fakeReader } from './fakeReader.js'
import { buildProjectTree } from '../tree.js'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms)
const make = (options = {}, readerOptions = {}) => {
  const reader = fakeReader(readerOptions)
  const index = createProjectIndex({ reader, ...options })
  return { reader, index, file: () => index.view().state.sources.project }
}

/** A clean, built index. */
async function built(options, readerOptions) {
  const kit = make(options, readerOptions)
  kit.index.start()
  await tick(LIMITS.debounceMs)
  return kit
}

describe('SRS-23 FR-2.1: the first build', () => {
  it('SRS-23 FR-2.1 goes waiting, indexing, clean, and records the time', async () => {
    const { reader, index, file } = make({}, { manual: true })
    expect(file()).toMatchObject({ phase: 'waiting', dirty: true, indexed: false })
    index.start()
    await tick(LIMITS.debounceMs)
    expect(file()).toMatchObject({ phase: 'indexing', building: true, indexed: false })
    await tick(400)
    reader.finish()
    await tick()
    expect(file()).toMatchObject({ phase: 'clean', dirty: false, indexed: true, firstBuildMs: 400, name: 'Checkout' })
    expect(index.view().sources).toHaveLength(1)
  })

  it('SRS-23 FR-2.1 the view and its tree stay the same while nothing changes', async () => {
    const { index } = await built()
    const view = index.view()
    expect(index.view()).toBe(view)
    const tree = buildProjectTree(view)
    index.markDirty()
    expect(index.view()).not.toBe(view)
    expect(buildProjectTree(index.view())).toBe(tree)
  })

  it('SRS-23 FR-2.1 an unknown key is ignored', async () => {
    const { reader, index } = await built()
    index.markDirty('library:x')
    index.retry('library:x')
    await index.updateStart('library:x')
    expect(reader.reads).toBe(1)
    expect(index.view().state.sources.project.phase).toBe('clean')
  })
})

describe('SRS-23 FR-2.4, FR-2.5: marks and late changes', () => {
  it('SRS-23 FR-2.5 a write during an update leaves the source dirty, and a second update runs', async () => {
    const { reader, index, file } = make({}, { manual: true })
    index.start()
    await tick(LIMITS.debounceMs)
    reader.add('late')
    index.markDirty('project', 'write')
    reader.finish()
    await tick()
    expect(file()).toMatchObject({ dirty: true, indexed: true, phase: 'stale' })
    await tick(LIMITS.debounceMs)
    expect(reader.reads).toBe(2)
    reader.finish()
    await tick()
    expect(file()).toMatchObject({ dirty: false, phase: 'clean' })
    expect(index.view().sources[0].assets.colors.map((c) => c.name)).toContain('late')
  })

  it('SRS-23 FR-2.5 an update is not run inside the mark, and marks in the debounce join', async () => {
    const { reader, index } = await built()
    index.markDirty()
    expect(reader.reads).toBe(1)
    await tick(LIMITS.debounceMs - 1)
    index.markDirty()
    await tick(1)
    expect(reader.reads).toBe(2)
    await tick(5000)
    expect(reader.reads).toBe(2)
  })
})

describe('SRS-23 FR-2.9: the revision number', () => {
  it.each([
    ['is another', (r) => { r.revnReply = async () => 99 }],
    ['is null', (r) => { r.revnReply = async () => null }],
    ['cannot be read', (r) => { r.revnReply = async () => { throw new Error('no') } }],
  ])('SRS-23 AC-3 a number that %s makes the file dirty', async (_name, set) => {
    const { reader, index, file } = await built()
    set(reader)
    await index.checkRevn()
    expect(file().dirty).toBe(true)
  })

  it('SRS-23 AC-3 a number that does not come in time makes the file dirty', async () => {
    const { reader, index, file } = await built()
    reader.revnReply = () => new Promise(() => {})
    const done = index.checkRevn()
    await tick(LIMITS.revnMs)
    await done
    expect(file().dirty).toBe(true)
  })

  it('SRS-23 FR-2.9 the same number changes nothing, and no number is asked before the first build', async () => {
    const { reader, index, file } = make()
    await index.checkRevn()
    expect(reader.revns).toBe(0)
    index.start()
    await tick(LIMITS.debounceMs)
    await index.checkRevn()
    expect(reader.revns).toBe(1)
    expect(file().dirty).toBe(false)
  })
})

describe('SRS-23 FR-2.1: a failed read', () => {
  it('SRS-23 FR-5.1 is retried twice, then waits for retry, a mark or a turn', async () => {
    const { reader, index, file } = make()
    reader.fail = 'boom'
    index.start()
    await tick(LIMITS.debounceMs)
    expect(file()).toMatchObject({ phase: 'failed', dirty: true, error: 'boom' })
    expect(index.view().state.sources.project.retrying).toBe(true)
    await tick(LIMITS.retryMs[0])
    await tick(LIMITS.retryMs[1])
    expect(index.view().state.sources.project.retrying).toBeUndefined()
    expect(reader.reads).toBe(3)
    await tick(60000)
    expect(reader.reads).toBe(3)
    index.beginTurn()
    await tick(LIMITS.debounceMs)
    expect(reader.reads).toBe(4)
    reader.fail = null
    index.retry('project')
    await tick()
    expect(file()).toMatchObject({ phase: 'clean', dirty: false })
    expect(file()).not.toHaveProperty('error')
  })

  it('SRS-23 FR-5.1 a mark while a retry waits updates after the debounce', async () => {
    const { reader, index } = make()
    reader.fail = 'boom'
    index.start()
    await tick(LIMITS.debounceMs)
    reader.fail = null
    index.markDirty()
    await tick(LIMITS.debounceMs)
    expect(reader.reads).toBe(2)
  })

  it('SRS-23 FR-2.1 a read that never ends fails at its limit', async () => {
    const { index, file } = make({}, { manual: true })
    index.start()
    await tick(LIMITS.debounceMs + LIMITS.readMs)
    expect(file().phase).toBe('failed')
  })
})

describe('SRS-23 FR-5.4: the privacy gate', () => {
  it('SRS-23 AC-12 reads nothing while it is closed', async () => {
    let open = false
    const { reader, index, file } = make({ canRead: () => open })
    index.beginTurn()
    index.markDirty()
    index.retry('project')
    await index.updateStart('project')
    await index.load({ waitForFresh: true })
    await tick(60000)
    expect([reader.reads, reader.revns, reader.listCalls]).toEqual([0, 0, 0])
    expect(file().phase).toBe('waiting')
    open = true
    index.start()
    await tick(LIMITS.debounceMs)
    expect(reader.reads).toBe(1)
  })
})

describe('SRS-23 FR-2.11: waitForFresh', () => {
  it('SRS-23 AC-19 answers when the source is clean after 3 s', async () => {
    const { reader, index, file } = make({}, { manual: true })
    let fresh
    index.waitForFresh().then((v) => { fresh = v })
    await tick()
    expect(reader.reads).toBe(1) // started at once, without the debounce
    await tick(3000)
    expect(fresh).toBeUndefined()
    reader.finish()
    await tick()
    expect(fresh).toBe(true)
    expect(file().dirty).toBe(false)
  })

  it('SRS-23 AC-19 answers false at the limit when the source never gets clean', async () => {
    const { index } = make({ limits: { ...LIMITS, readMs: 60000 } }, { manual: true })
    let fresh
    index.waitForFresh().then((v) => { fresh = v })
    await tick(LIMITS.waitMs - 1)
    expect(fresh).toBeUndefined()
    await tick(1)
    expect(fresh).toBe(false)
  })

  it('SRS-23 FR-2.11 waits for the lists too', async () => {
    const { reader, index } = await built()
    let answer
    reader.listsReply = () => new Promise((resolve) => { answer = resolve })
    index.refreshLists()
    let fresh
    index.waitForFresh().then((v) => { fresh = v })
    await tick(100)
    expect(fresh).toBeUndefined()
    answer({ connected: [], notConnected: [] })
    await tick()
    expect(fresh).toBe(true)
  })
})

describe('SRS-23 FR-2.10: the library lists', () => {
  const lists = (index) => index.view().state.lists

  it('SRS-23 FR-2.10 reading, then done', async () => {
    const { reader, index } = make()
    reader.connected = [{ id: 'l1', name: 'Acme' }]
    expect(lists(index).phase).toBe('never')
    const read = index.refreshLists()
    expect(lists(index).phase).toBe('reading')
    await read
    expect(lists(index)).toEqual({ phase: 'done', connected: [{ id: 'l1', name: 'Acme' }], notConnected: [] })
  })

  it.each([
    ['fail', () => Promise.reject(new Error('no'))],
    ['do not come in time', () => new Promise(() => {})],
  ])('SRS-23 FR-2.10 lists that %s are failed, and no old list stays', async (_name, reply) => {
    const { reader, index } = make()
    reader.connected = [{ id: 'l1', name: 'Acme' }]
    await index.refreshLists()
    reader.listsReply = reply
    index.refreshLists()
    await tick(LIMITS.listsMs)
    expect(lists(index)).toEqual({ phase: 'failed', connected: [], notConnected: [] })
  })

  it('SRS-23 FR-2.10 only the latest read counts', async () => {
    const { reader, index } = make()
    let first
    reader.listsReply = () => new Promise((resolve) => { first = resolve })
    index.refreshLists()
    reader.listsReply = null
    await index.refreshLists()
    first({ connected: [{ id: 'old', name: 'old' }], notConnected: [] })
    await tick()
    expect(lists(index).connected).toEqual([])
  })
})

describe('SRS-23 FR-2.4: another file', () => {
  it('SRS-23 FR-2.4 reset drops everything, reads again, and ignores the old read', async () => {
    const onChange = vi.fn()
    const { reader, index, file } = make({ onChange }, { manual: true })
    index.beginTurn()
    await tick(LIMITS.debounceMs)
    index.reset()
    expect(file()).toMatchObject({ indexed: false, dirty: true, phase: 'waiting' })
    reader.finish() // the read of the old file
    await tick()
    expect(file().indexed).toBe(false)
    await tick(LIMITS.debounceMs)
    reader.finish()
    await tick()
    expect(file().phase).toBe('clean')
    expect(reader.listCalls).toBe(2)
    expect(onChange.mock.lastCall[0].sources).toEqual([file()])
  })
})
