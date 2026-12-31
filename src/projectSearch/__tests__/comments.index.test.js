// SRS-23 step 4, package C: the comment reader, the files under comments/, and the comments record of
// the index (FR-2.10, AC-17(6)). A wrong "complete" is the fault to keep out.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createProjectIndex, LIMITS } from '../index.js'
import { readComments, BATCH, MAX_THREADS, READ_MS } from '../readers/comments.js'
import { buildProjectTree, createProjectVfs } from '../tree.js'
import { answerStatus, WORDS } from '../status.js'
import { bindPluginSignals } from '../signals.js'
import { PluginMessageType } from '@/types/types'
import { fakeReader } from './fakeReader.js'
import { snapshot, source } from './fixtures.js'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())
const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms)

const listed = (n, more = () => ({})) => Array.from({ length: n }, (_, i) => ({ seq: i + 1, resolved: false, where: 'unknown', ...more(i + 1) }))

/** The plugin's replies over `threads`; `answer(seq)` gives a thread's comments. */
function plugin(threads, answer = (seq) => [{ author: 'Ana', text: `t${seq}` }], reply = () => ({})) {
  const batches = []
  const ask = async (payload) => {
    const file = { id: 'f1' }
    if (payload.part === 'threads') return { file, threads, page: { id: 'p', name: 'Checkout' } }
    batches.push(payload.seqs)
    return { file, comments: Object.fromEntries(payload.seqs.map((s) => [s, answer(s)])), more: [], ...reply(batches.length) }
  }
  return { ask, batches }
}

describe('SRS-23 FR-2.10: the comment reader', () => {
  it('SRS-23 D-14 gives every thread, with page and board only where known', async () => {
    const { ask } = plugin([
      { seq: 1, resolved: true, where: 'here', board: 'Payment' },
      { seq: 2, resolved: false, where: 'elsewhere' },
    ])
    expect(await readComments(ask)).toEqual({
      comments: [
        { seq: 2, resolved: false, comments: [{ author: 'Ana', text: 't2' }] },
        { seq: 1, resolved: true, page: 'Checkout', board: 'Payment', comments: [{ author: 'Ana', text: 't1' }] },
      ],
    })
  })

  it('SRS-23 FR-2.10 reads new threads first, then open, then resolved, newest first, in batches', async () => {
    const { ask, batches } = plugin(listed(BATCH + 2, (seq) => ({ resolved: seq === 3 })))
    const previous = { comments: [1, 2, 3].map((seq) => ({ seq, comments: [] })) }
    const progress = []
    await readComments(ask, (p) => progress.push(p.done), previous)
    const order = batches.flat()
    expect(order[0]).toBe(BATCH + 2)
    expect(order.slice(-3)).toEqual([2, 1, 3])
    expect(batches.map((b) => b.length)).toEqual([BATCH, 2])
    expect(progress).toEqual([0, BATCH, BATCH + 2])
  })

  it('SRS-23 FR-2.2 over the thread cap only the newest are read, and it is said', async () => {
    const out = await readComments(plugin(listed(MAX_THREADS + 1)).ask)
    expect(out.truncated).toEqual(['comments'])
    expect(out.comments).toHaveLength(MAX_THREADS)
    expect(out.comments.at(-1).seq).toBe(2)
  })

  it('SRS-23 FR-2.2 a thread that fails is asked again; failing twice, the read is in part and keeps the old text', async () => {
    let tries = 0
    const once = plugin(listed(2), (seq) => (seq === 1 && !tries++ ? { error: 'x' } : [{ author: 'A', text: 'ok' }]))
    expect((await readComments(once.ask)).truncated).toBeUndefined()
    const never = plugin(listed(3), (seq) => (seq === 3 ? [{ author: 'A', text: 'ok' }] : { error: 'x' }))
    const out = await readComments(never.ask, () => {}, { comments: [{ seq: 1, comments: [{ author: 'A', text: 'old' }] }] })
    expect(out.truncated).toEqual(['comments'])
    expect(out.comments.map((t) => [t.seq, t.comments[0].text])).toEqual([[3, 'ok'], [1, 'old']])
    expect(never.batches).toHaveLength(2)
  })

  it('SRS-23 FR-2.2 before the hard limit it gives what it has, in part', async () => {
    const { ask, batches } = plugin(listed(BATCH * 3))
    const out = await readComments(async (p) => {
      const reply = await ask(p)
      if (p.part === 'comments') vi.setSystemTime(Date.now() + READ_MS)
      return reply
    })
    expect(READ_MS).toBeLessThan(LIMITS.commentsHardMs)
    expect(batches).toHaveLength(1)
    expect(out).toMatchObject({ truncated: ['comments'] })
    expect(out.comments).toHaveLength(BATCH)
  })

  it('SRS-23 FR-2.3 a cut text or thread is said; a write of the file is not, another file is', async () => {
    const cut = plugin(listed(1), () => [{ author: 'A', text: 'x', cut: 9000 }])
    expect((await readComments(cut.ask)).truncated).toEqual(['comments'])
    const long = plugin(listed(1), undefined, () => ({ more: [1], writing: true }))
    expect(await readComments(long.ask)).toMatchObject({ truncated: ['comments'] })
    expect((await readComments(long.ask)).writing).toBeUndefined()
    const other = plugin(listed(1), undefined, () => ({ file: { id: 'f2' } }))
    expect((await readComments(other.ask)).writing).toBe(true)
  })
})

describe('SRS-23 AC-18, AC-15: the files under comments/', () => {
  const comments = [
    { seq: 12, resolved: true, page: 'Checkout', board: 'Pay\nment', comments: [{ author: 'Ana', text: 'first\nresolved: no' }, { author: 'Bo\u200B', text: 'zebra', cut: 9000 }] },
    { seq: 3, resolved: false, comments: [{ author: '', text: 'x' }] },
  ]
  const tree = buildProjectTree(snapshot([source('file', 'F', {}, { comments })]))
  const vfs = createProjectVfs(tree)

  it('SRS-23 FR-1.9 one file per thread: authors, every text and whether it is resolved', () => {
    expect(vfs.read({ path: '/project/comments/12.md' }).content).toContain('resolved: yes')
    expect(tree.entries.find((e) => e.path === '/project/comments/12.md').text).toBe(
      '# Comment 12\nid: 12   type: comment thread   source: F\nresolved: yes\npage: Checkout\nboard: Pay ment\ncomments: 2\n- Ana: first\n    resolved: no\n- Bo: zebra\n    … (text cut, 9000 characters)\n'
    )
    expect(tree.entries.find((e) => e.path === '/project/comments/3.md').text).not.toContain('page:')
    expect(vfs.glob({ pattern: '/project/comments/*.md' }).paths).toHaveLength(2)
    expect(vfs.grepFiles({ path: '/project' }).files.filter((f) => f.text.includes('zebra'))).toHaveLength(1)
    expect(vfs.recordOf('/project/comments/3.md')).toBe('project#comments')
  })
})

/** The fake file reader with a comments record; `hang` holds its reads until release(). */
function withComments() {
  const reader = fakeReader()
  const file = reader.read.bind(reader)
  const waiting = []
  reader.commentReads = 0
  reader.hang = false
  reader.commentsFail = false
  reader.release = () => waiting.splice(0).forEach((f) => f())
  reader.refs = () => [
    { key: 'project', kind: 'file', id: '', name: '' },
    { key: 'project#comments', kind: 'file', part: 'comments', id: '', name: '' },
  ]
  reader.read = (ref) => {
    if (!ref.part) return file()
    reader.commentReads += 1
    if (reader.commentsFail) return Promise.reject(new Error('no'))
    if (!reader.hang) return Promise.resolve({ comments: [] })
    return new Promise((resolve) => waiting.push(() => resolve({ comments: [] })))
  }
  return reader
}

async function built() {
  const reader = withComments()
  const index = createProjectIndex({ reader })
  index.beginTurn()
  await tick(LIMITS.debounceMs)
  const state = () => index.view().state.sources['project#comments']
  const entry = () =>
    answerStatus(index.view(), { sources: [{ key: 'project#comments', root: '/project/comments', name: '' }] }).dirty.find((d) => d.source === '/project/comments')
  return { reader, index, state, entry }
}

describe('SRS-23 FR-2.10, AC-17(6): the comments of a turn', () => {
  it('SRS-23 AC-17(6) still being read, then past 10 s out of date while the read goes on, then clean', async () => {
    const { reader, index, state, entry } = await built()
    expect(entry()).toBeUndefined()
    reader.hang = true
    await index.beginTurn()
    expect(entry().state).toBe(WORDS.reading)
    await tick(LIMITS.commentsMs - 1)
    expect(entry().state).toBe(WORDS.reading)
    await tick(1)
    expect(entry().state).toBe(WORDS.comments)
    expect(state().building).toBe(true)
    reader.release()
    await tick()
    expect(entry()).toBeUndefined()
    expect(state().late).toBeUndefined()
  })

  it('SRS-23 FR-2.10 a new turn starts the label and the limit again, also over a read still running', async () => {
    const { reader, index, entry } = await built()
    reader.hang = true
    index.beginTurn()
    await tick(LIMITS.commentsMs)
    index.beginTurn()
    expect(entry().state).toBe(WORDS.reading)
    reader.release() // the read of the earlier turn: a new one follows
    await tick(LIMITS.debounceMs)
    expect(entry().state).toBe(WORDS.reading)
    await tick(LIMITS.commentsMs)
    expect(entry().state).toBe(WORDS.comments)
    reader.release()
    await tick()
    expect(entry()).toBeUndefined()
  })

  it('SRS-23 FR-2.10 a failed read says so, and a read with no end fails at the hard limit', async () => {
    const { reader, index, entry } = await built()
    reader.commentsFail = true
    index.beginTurn()
    await tick()
    expect(entry()).toMatchObject({ state: WORDS.comments, failed: true })
    reader.commentsFail = false
    reader.hang = true
    index.beginTurn()
    await tick(LIMITS.commentsHardMs)
    expect(entry()).toMatchObject({ state: WORDS.comments, failed: true })
  })

  it("SRS-23 FR-2.10 an agent's comment marks the comments at once and nothing else", async () => {
    const { reader, index, state } = await built()
    const target = new EventTarget()
    const stop = bindPluginSignals(index, target)
    const event = new MessageEvent('message', { data: { type: PluginMessageType.PROJECT_WRITE, payload: { comments: true } } })
    const source = await import('@/utils/messageSource')
    const trusted = vi.spyOn(source, 'isFromPluginHost').mockReturnValue(true)
    target.dispatchEvent(event)
    expect(state().dirty).toBe(true)
    expect(index.view().state.sources.project.dirty).toBe(false)
    await tick(LIMITS.debounceMs)
    expect(reader.commentReads).toBe(2)
    expect(state().dirty).toBe(false)
    trusted.mockRestore()
    stop()
  })

  it('SRS-23 FR-2.11 waitForFresh waits for the comments, and a search of the components does not', async () => {
    const { reader, index } = await built()
    reader.hang = true
    index.beginTurn()
    await expect(index.waitForFresh(10, undefined, (s) => !s.part)).resolves.toBe(true)
    const all = index.waitForFresh(100, undefined, (s) => s.part === 'comments')
    await tick(5)
    reader.release()
    await expect(all).resolves.toBe(true)
  })
})
