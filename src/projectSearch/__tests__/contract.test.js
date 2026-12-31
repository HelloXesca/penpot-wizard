// SRS-23 step 4, package P0 (FR-2.1, FR-2.4, FR-2.5, FR-2.6, FR-2.11, FR-2.12): the three records of
// the open file, the records a search reaches, and the library records, over a fake reader.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createSkillFsTools } from '@/assets/tools/skillFsTools.js'
import { literalRunner } from '@/skills/grepRunner.js'
import { createProjectIndex, LIMITS } from '../index.js'
import { answerStatus, isIndexing, statusText, WORDS } from '../status.js'
import { buildProjectTree } from '../tree.js'
import { NO_LIBRARY, NO_OVERLAP, NOTHING_MATCHES_PATH } from '../search.js'
import { turnSummary } from '../summary.js'
import { createLiveReader } from '../source.js'
import { fakeReader } from './fakeReader.js'
import { source } from './fixtures.js'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())
const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms)

/** The fake reader with the two part records; `hang` holds the reads of a part. */
function partsReader({ check = false } = {}) {
  const reader = fakeReader()
  const file = reader.read.bind(reader)
  const counts = { assets: 0, screens: 0, comments: 0 }
  const hang = new Set()
  reader.counts = counts
  reader.hang = hang
  reader.refs = () => [
    { key: 'project', kind: 'file', id: '', name: '' },
    { key: 'project#screens', kind: 'file', part: 'screens', id: '', name: '' },
    { key: 'project#comments', kind: 'file', part: 'comments', id: '', name: '' },
  ]
  reader.read = async (ref) => {
    counts[ref.part ?? 'assets'] += 1
    if (hang.has(ref.part ?? 'assets')) return new Promise(() => {})
    if (ref.part === 'screens') return { pages: [], revn: await reader.revn() }
    if (ref.part === 'comments') return { comments: [], truncated: ['comments'] }
    return file()
  }
  if (check) reader.check = async () => ({ connected: [], libraries: {} })
  return reader
}

async function built(options) {
  const reader = partsReader(options)
  const index = createProjectIndex({ reader })
  index.beginTurn()
  await tick(LIMITS.debounceMs)
  const [glob, , grep] = createSkillFsTools({
    getSnapshot: () => ({ perAgent: { e2e: { visible: [] } } }),
    recordUse() {},
    runner: literalRunner,
    project: { isOn: () => true, provider: index },
  })
  const as = { experimental_context: { delegationChain: ['e2e'] } }
  return {
    reader,
    index,
    states: () => index.view().state.sources,
    glob: async (pattern) => (await glob.function({ pattern }, as)).payload,
    grep: (args) => grep.function(args, as),
  }
}

describe('SRS-23 FR-2.4: three records for the open file', () => {
  it('SRS-23 FR-2.4 a change marks assets and screens, not comments', async () => {
    const { index, states } = await built()
    index.markDirty()
    expect([states().project.dirty, states()['project#screens'].dirty, states()['project#comments'].dirty]).toEqual([true, true, false])
  })

  it('SRS-23 FR-2.5 screens nobody needs stay out of date until a search reaches them', async () => {
    const { reader, index, states, glob } = await built()
    await tick(LIMITS.interestMs + 1)
    index.markDirty()
    await tick(LIMITS.maxDebounceMs)
    expect(reader.counts).toMatchObject({ assets: 2, screens: 1 })
    await glob('/project/components/**')
    await tick(LIMITS.maxDebounceMs)
    expect(reader.counts.screens).toBe(1)
    await glob('/project/pages/**')
    await tick(LIMITS.maxDebounceMs)
    expect(reader.counts.screens).toBe(2)
    expect(states()['project#screens'].dirty).toBe(false)
    index.markDirty() // within the interest of that search: read again by itself
    await tick(LIMITS.maxDebounceMs)
    expect(reader.counts.screens).toBe(3)
  })

  it('SRS-23 FR-2.10 each turn reads the comments again', async () => {
    const { reader, index } = await built()
    index.beginTurn()
    await tick()
    expect(reader.counts.comments).toBe(2)
  })

  it('SRS-23 FR-2.1 the file source carries its parts, and what was cut', async () => {
    const { index } = await built()
    const [file] = index.view().sources
    expect(file).toMatchObject({ pages: [], comments: [], truncated: ['comments'] })
    expect(index.view().sources).toHaveLength(1)
  })

  it('SRS-23 FR-2.2 parts are not indexed, and dirty, while the assets are not read', async () => {
    const reader = partsReader()
    reader.hang.add('assets')
    const index = createProjectIndex({ reader })
    index.beginTurn()
    await tick(LIMITS.debounceMs)
    expect(index.view().state.sources['project#screens']).toMatchObject({ dirty: true, indexed: false })
  })

  it('SRS-23 FR-2.9 screens read at another revision number are read again', async () => {
    const { reader, index, states } = await built()
    reader.add('new')
    index.markDirty('project#comments') // nothing marks assets or screens: only the number tells
    await index.checkRevn()
    expect([states().project.dirty, states()['project#screens'].dirty]).toEqual([true, true])
  })
})

describe('SRS-23 FR-2.6, FR-2.12: a search is judged on what its path reaches', () => {
  it('SRS-23 FR-2.11 assets are complete while screens and comments are behind', async () => {
    const { reader, index, glob } = await built()
    reader.hang.add('screens').add('comments')
    index.beginTurn()
    index.markDirty('project#screens')
    await tick(LIMITS.debounceMs * 2)
    expect((await glob('/project/components/**')).status).toBe('complete')
    const all = await glob('/project/**')
    expect(all.status).toBe('partial')
    expect(all.dirty.map((d) => d.source)).toEqual(['/project/pages', '/project/comments'])
    const screens = await glob('/project/pages/**')
    expect(screens.dirty).toEqual([{ source: '/project/pages', name: 'the screens of this file', state: WORDS.stale }])
    expect(isIndexing(all)).toBe(false)
    expect(statusText({ ...all, notRead: [], notConnected: [] })).toContain('Still being read: the comments of this file.')
  })

  it('SRS-23 FR-2.11 waitForFresh waits only for what the path reaches', async () => {
    const { reader, index } = await built()
    reader.hang.add('comments')
    index.beginTurn()
    await tick(LIMITS.debounceMs)
    await expect(index.waitForFresh(10, undefined, (s) => !s.part)).resolves.toBe(true)
    const all = index.waitForFresh(10)
    await tick(10)
    await expect(all).resolves.toBe(false)
  })

  it('SRS-23 FR-2.2 what was cut is said of the part that was searched', async () => {
    const { glob } = await built()
    expect((await glob('/project/components/**')).notRead).toBeUndefined()
    expect((await glob('/project/comments/**')).notRead).toEqual([{ source: '/project', part: 'comments', why: WORDS.inPart }])
  })
})

describe('SRS-23 FR-2.11: a waiter and a read that ends out of date', () => {
  it('SRS-23 FR-2.11 reads again at once after a write that ran, a few times at most', async () => {
    const { reader, index } = await built()
    const read = reader.read
    let writing = 1
    reader.read = async (ref) => {
      const out = await read(ref)
      return ref.part === 'screens' && writing-- > 0 ? { ...out, writing: true } : out
    }
    index.markDirty('project#screens')
    const waited = index.waitForFresh(LIMITS.waitMs, undefined, (s) => s.part === 'screens')
    await tick(1)
    await expect(waited).resolves.toBe(true)
    expect(reader.counts.screens).toBe(3)
    writing = Infinity
    index.markDirty('project#screens')
    const never = index.waitForFresh(100, undefined, (s) => s.part === 'screens')
    await tick(100)
    await expect(never).resolves.toBe(false)
    expect(reader.counts.screens).toBe(7) // one read and three more
    const again = index.waitForFresh(100, undefined, (s) => s.part === 'screens')
    await tick(100)
    await expect(again).resolves.toBe(false)
    expect(reader.counts.screens).toBe(11) // a new wait has its rereads again
  })

  it('SRS-23 FR-2.11 a mark while somebody waits is read with no debounce', async () => {
    const { reader, index } = await built()
    reader.hang.add('comments')
    index.markDirty('project#comments')
    index.waitForFresh(100) // held open by the comments
    index.markDirty()
    await tick(1)
    expect(reader.counts.assets).toBe(2)
  })
})

describe('SRS-23 FR-2.2: a path and a glob that exclude each other', () => {
  it.each([
    { pattern: 'x', path: '/project/components', glob: '/project/pages/**' },
    { pattern: 'x', path: '/project/pages', glob: '/project/components/**' },
  ])('SRS-23 FR-2.6 %o searches nothing and has no status', async (args) => {
    const { grep } = await built()
    const out = await grep(args)
    expect(out.payload).toMatchObject({ results: [], searched: [] })
    expect(out.payload.status).toBeUndefined()
    expect(out.message).toBe(NO_OVERLAP)
  })
})

describe('SRS-23 FR-2.5: the screens wait twice as long as their last read took', () => {
  it('SRS-23 FR-2.5 a slow read of the screens gives a longer debounce', async () => {
    const { reader, index } = await built()
    const read = reader.read
    reader.read = async (ref) => {
      if (ref.part === 'screens') await new Promise((r) => setTimeout(r, 1000))
      return read(ref)
    }
    index.markDirty('project#screens')
    await tick(LIMITS.debounceMs + 1000)
    const before = reader.counts.screens
    index.markDirty('project#screens')
    await tick(1999 + 1000)
    expect(reader.counts.screens).toBe(before)
    await tick(1)
    expect(reader.counts.screens).toBe(before + 1)
  })
})

describe('SRS-23 FR-1.8: a page with no layers', () => {
  it('SRS-23 FR-1.8 grep on it finds nothing, and its path is not called wrong', async () => {
    const view = { sources: [{ ...source('file', 'F'), pages: [{ id: 'p', name: 'Empty', boards: [], loose: [] }] }] }
    const [, , grep] = createSkillFsTools({
      getSnapshot: () => ({ perAgent: { e2e: { visible: [] } } }),
      recordUse() {},
      runner: literalRunner,
      project: { isOn: () => true, provider: { load: async () => view } },
    })
    const as = { experimental_context: { delegationChain: ['e2e'] } }
    const out = await grep.function({ pattern: 'x', path: '/project/pages/Empty' }, as)
    expect(out.message).toContain('No matches')
    expect(out.message).not.toContain(NOTHING_MATCHES_PATH)
    expect((await grep.function({ pattern: 'x', path: '/project/pages/Nope' }, as)).message).toContain(NOTHING_MATCHES_PATH)
  })
})

describe('SRS-23 FR-2.8: library records', () => {
  const libs = [{ id: 'b', name: 'Acme' }, { id: 'a', name: 'Acme' }]

  it('SRS-23 FR-1.7 roots come from every connected library, read or not', async () => {
    const { index } = await built({ check: true })
    index.syncLibraries(libs)
    const tree = buildProjectTree(index.view())
    expect(tree.unindexed.map((s) => s.root).sort()).toEqual(['/libraries/Acme ~a', '/libraries/Acme ~b'])
    index.syncLibraries([])
    expect(buildProjectTree(index.view()).unindexed).toEqual([])
    expect(index.view().refs).toHaveLength(3)
  })

  it('SRS-23 FR-2.6 a library with nothing read is still being indexed', async () => {
    const { index, glob, grep } = await built({ check: true })
    index.syncLibraries([libs[0]])
    const out = await glob('/libraries/**')
    expect(out.status).toBe('partial')
    expect(out.dirty).toEqual([{ source: '/libraries/Acme', name: 'Acme', state: WORDS.indexing }])
    expect((await grep({ pattern: 'x' })).payload.dirty.map((d) => d.source)).toContain('/libraries/Acme')
    expect(turnSummary(index.view())).toContain('status="partial"')
  })

  it('SRS-23 FR-2.6 with a reader that reads libraries and none connected, the answer says so', async () => {
    const { glob, grep } = await built({ check: true })
    expect(await glob('/libraries/**')).toMatchObject({ paths: [], searched: [] })
    const out = await grep({ pattern: 'x', path: '/libraries' })
    expect(out).toMatchObject({ success: true, payload: { results: [] } })
    expect(out.message).toContain(NO_LIBRARY)
  })

  it('SRS-23 FR-2.6 an unchecked library says how long ago it was checked, and asks no card', () => {
    const lib = source('library', 'Acme DS')
    const view = {
      sources: [lib],
      state: {
        sources: { [lib.key]: { indexed: true, dirty: false, unchecked: true, checkedAt: 0 } },
        lists: { phase: 'done', connected: [], notConnected: [] },
      },
    }
    const status = answerStatus(view, { sources: [{ ...lib, root: '/libraries/Acme DS' }], now: 12 * 60000 })
    expect(status.status).toBe('partial')
    expect(status.dirty[0]).toMatchObject({ unchecked: true, checked: 12 })
    expect(statusText(status)).toContain('Acme DS: may be out of date, checked 12 minutes ago. Waiting will not help')
    expect(statusText(status)).not.toContain('to wait for it')
    expect(isIndexing(status)).toBe(false)
  })
})

describe('SRS-23: parts that are not built are not asked for', () => {
  it('SRS-23 FR-1.10 the live reader has all three records of the file, and checks libraries', () => {
    const reader = createLiveReader({ send: async () => ({}) })
    expect(reader.refs().map((r) => r.key)).toEqual(['project', 'project#screens', 'project#comments'])
    expect(reader.check).toBeTypeOf('function')
  })
})
