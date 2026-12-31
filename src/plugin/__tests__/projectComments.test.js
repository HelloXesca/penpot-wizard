// SRS-23 step 4, package C (plan 3.2 C1, C4): the plugin read of comment threads, and the signal of a
// comment write, against the fake Penpot.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { handleCommentsRead, BATCH, COMMENT_READS, MAX_COMMENTS, MAX_TEXT, THREAD_MS, BATCH_MS } from '../projectComments'
import { DEFAULT_DENIED } from '../script/guardedPenpot'
import { setWriteNotifier, markScriptWrite } from '../projectAssets'
import { dispatchClientQuery } from '../dispatch'
import { createFakePenpot10 } from '../api10/testing/fakePenpot10'
import { ClientQueryType } from '../../types/types'

const saved = globalThis.penpot
afterEach(() => {
  globalThis.penpot = saved
  setWriteNotifier(null)
})

function file(options) {
  const fake = createFakePenpot10(options)
  globalThis.penpot = fake.penpot
  return fake
}
const add = (fake, text, at = { x: 0, y: 0 }) => fake.penpot.currentPage.addCommentThread(text, at)
const threads = async () => (await handleCommentsRead({ part: 'threads' })).payload
const comments = async (seqs) => (await handleCommentsRead({ part: 'comments', seqs })).payload

describe('SRS-23 FR-2.10: the comment threads', () => {
  it('SRS-23 FR-2.10 one list call gives the threads of the whole file, with a board only of this page', async () => {
    const fake = file()
    const board = fake.penpot.createBoard()
    Object.assign(board, { name: 'Payment', x: 0, y: 0 })
    board.resize(100, 100)
    await add(fake, 'on the board', { x: 10, y: 10 })
    await add(fake, 'on the canvas', { x: 500, y: 500 })
    fake.calls.length = 0
    const here = await threads()
    expect(here.threads).toEqual([
      { seq: 1, resolved: false, where: 'here', board: 'Payment' },
      { seq: 2, resolved: false, where: 'unknown' },
    ])
    expect(here.page.name).toBeTruthy()
    expect(here.file.id).toBeTruthy()
    expect(fake.calls).toEqual(['page.findCommentThreads'])
    await fake.penpot.openPage(fake.penpot.createPage())
    expect((await threads()).threads.map((t) => t.where)).toEqual(['elsewhere', 'unknown'])
  })

  it(`SRS-23 FR-2.10 reads the comments ${COMMENT_READS} at a time, ${BATCH} in a request`, async () => {
    const fake = file()
    for (let i = 0; i < BATCH + 3; i += 1) await add(fake, `c${i}`)
    const listed = await threads()
    const out = await comments(listed.threads.map((t) => t.seq))
    expect(Object.keys(out.comments)).toHaveLength(BATCH)
    expect(out.comments[1]).toEqual([{ author: 'Me', text: 'c0' }])
    expect(fake.commentReads.max).toBe(COMMENT_READS)
  })

  it('SRS-23 FR-2.2 caps the text and the comments of a thread and says so; a thread that fails is named', async () => {
    const fake = file({ onFindComments: (t) => { if (t.seqNumber === 2) throw new Error('boom') } })
    await add(fake, 'x'.repeat(MAX_TEXT + 1))
    await add(fake, 'broken')
    const [first] = (await fake.penpot.currentPage.findCommentThreads({ showResolved: true }))
    for (let i = 0; i < MAX_COMMENTS; i += 1) await first.reply('r')
    await threads()
    const out = await comments([1, 2, 99])
    expect(out.totals).toEqual({ 1: MAX_COMMENTS + 1 })
    expect(out.comments[1]).toHaveLength(MAX_COMMENTS)
    expect(out.comments[1][0]).toMatchObject({ cut: MAX_TEXT + 1 })
    expect(out.comments[2]).toEqual({ error: 'boom' })
    expect(out.comments[99].error).toBeDefined()
  })

  it('SRS-23 FR-2.10 a missing comment permission fails the read with that reason', async () => {
    const refuse = () => { throw new Error('Plugin does not have permission comment:read') }
    file({ onFindThreads: refuse })
    expect(await handleCommentsRead({ part: 'threads' })).toMatchObject({ success: false, message: expect.stringContaining('not allowed to use comments') })
    const fake = file({ onFindComments: refuse })
    await add(fake, 'a')
    await threads()
    expect(await handleCommentsRead({ part: 'comments', seqs: [1] })).toMatchObject({ success: false })
  })

  it('SRS-23 AC-8 the read writes nothing', async () => {
    const fake = file()
    await add(fake, 'a')
    fake.calls.length = 0
    const begun = fake.history.begun
    const listed = await dispatchClientQuery(ClientQueryType.READ_PROJECT_ASSETS, { part: 'threads', fromPanel: true })
    await dispatchClientQuery(ClientQueryType.READ_PROJECT_ASSETS, { part: 'comments', seqs: [1], fromPanel: true })
    expect(listed.success).toBe(true)
    expect(fake.calls).toEqual(['page.findCommentThreads', 'thread.findComments'])
    expect(fake.history.begun).toBe(begun)
  })
})

describe('SRS-23 FR-2.10: a comment written by an agent is told to the panel', () => {
  it.each([
    ['ADD_COMMENT', { position: { x: 0, y: 0 }, content: 'new' }],
    ['REPLY_COMMENT', { seqNumber: 1, content: 'yes' }],
    ['RESOLVE_COMMENT', { seqNumber: 1 }],
    ['DELETE_COMMENT', { seqNumber: 1 }],
  ])('SRS-23 FR-2.10 %s marks the comments only, every time', async (type, payload) => {
    const fake = file()
    await add(fake, 'a')
    const notify = vi.fn()
    setWriteNotifier(notify)
    await dispatchClientQuery(ClientQueryType[type], payload)
    expect(notify.mock.calls).toEqual([[false, true]])
  })

  it('SRS-23 FR-2.4 scripts have no comment calls, so a script run does not mark the comments', async () => {
    for (const call of ['addCommentThread', 'removeCommentThread', 'findCommentThreads']) {
      expect(DEFAULT_DENIED.nested).toContain(call)
    }
    const notify = vi.fn()
    setWriteNotifier(notify)
    await markScriptWrite('SCRIPT_RUN', async () => {})
    expect(notify.mock.calls).toEqual([[false]])
  })

  it('SRS-23 FR-2.10 comment-issues marks the comments', async () => {
    const fake = file()
    const board = fake.penpot.createBoard()
    const notify = vi.fn()
    setWriteNotifier(notify)
    await dispatchClientQuery(ClientQueryType.COMMENT_ISSUES, { boardId: board.id })
    expect(notify.mock.calls.some(([, comments]) => comments)).toBe(true)
  })
})

describe('SRS-23 FR-2.2, FR-2.10: threads that cannot be read', () => {
  afterEach(() => vi.useRealTimers())

  it('SRS-23 FR-2.10 one hung thread is given up after its time limit and costs no other', async () => {
    const fake = file({ onFindComments: (t) => (t.seqNumber === 1 ? new Promise(() => {}) : undefined) })
    for (let i = 0; i < BATCH; i += 1) await add(fake, `c${i}`)
    await threads()
    vi.useFakeTimers()
    const running = comments(Array.from({ length: BATCH }, (_, i) => i + 1))
    await vi.advanceTimersByTimeAsync(THREAD_MS)
    const out = await running
    expect(out.comments[1].error).toContain('no answer from Penpot')
    expect(Object.values(out.comments).filter(Array.isArray)).toHaveLength(BATCH - 1)
  })

  it('SRS-23 FR-2.10 a request with many hung threads answers within its own limit', async () => {
    const fake = file({ onFindComments: () => new Promise(() => {}) })
    for (let i = 0; i < BATCH; i += 1) await add(fake, `c${i}`)
    await threads()
    vi.useFakeTimers()
    let out = null
    comments(Array.from({ length: BATCH }, (_, i) => i + 1)).then((o) => { out = o })
    await vi.advanceTimersByTimeAsync(BATCH_MS)
    expect(Object.values(out.comments).every((c) => c.error)).toBe(true)
  })

  it('SRS-23 FR-2.10 a read that ends leaves no timer behind', async () => {
    const fake = file()
    await add(fake, 'a')
    await threads()
    vi.useFakeTimers()
    await comments([1])
    expect(vi.getTimerCount()).toBe(0)
  })

  it('SRS-23 FR-2.2 keeps the first and the newest by date, whatever order Penpot gives', async () => {
    const newestFirst = (t) => {
      t.comments.forEach((c, i) => { c.date = new Date(2026, 0, 1, 0, i) })
      t.comments.reverse()
    }
    const fake = file({ onFindComments: newestFirst })
    await add(fake, 'first')
    const [thread] = await fake.penpot.currentPage.findCommentThreads({ showResolved: true })
    for (let i = 1; i <= MAX_COMMENTS; i += 1) await thread.reply(`r${i}`)
    await threads()
    const texts = (await comments([1])).comments[1].map((c) => c.text)
    expect(texts.slice(0, 2)).toEqual(['first', 'r2'])
    expect(texts.at(-1)).toBe(`r${MAX_COMMENTS}`)
  })

  it('SRS-23 FR-2.2 a thread with no comments from Penpot is a failed read', async () => {
    const fake = file({ onFindComments: (t) => { t.comments.length = 0 } })
    await add(fake, 'a')
    await threads()
    expect((await comments([1])).comments[1]).toEqual({ error: 'Penpot returned no comments' })
  })

  it('SRS-23 FR-2.2 no list of threads is a failed read in the index, not an empty one', async () => {
    file()
    const pp = { currentFile: { id: 'f' }, currentPage: { id: 'p', name: 'P', findCommentThreads: async () => null } }
    expect(await handleCommentsRead({ part: 'threads' }, pp)).toMatchObject({ success: false, message: expect.stringContaining('no list') })
  })

  it('SRS-23 FR-2.10 a new list drops the threads of the earlier one', async () => {
    const fake = file()
    await add(fake, 'a')
    await threads()
    await dispatchClientQuery(ClientQueryType.DELETE_COMMENT, { seqNumber: 1 })
    await threads()
    expect((await comments([1])).comments[1]).toEqual({ error: 'the thread is not in the last list' })
  })

  it(`SRS-23 FR-2.2 over ${MAX_COMMENTS} comments the first and the newest are kept, with the total`, async () => {
    const fake = file()
    await add(fake, 'first')
    const [thread] = await fake.penpot.currentPage.findCommentThreads({ showResolved: true })
    for (let i = 1; i <= MAX_COMMENTS + 5; i += 1) await thread.reply(`r${i}`)
    await threads()
    const out = await comments([1])
    const texts = out.comments[1].map((c) => c.text)
    expect(texts).toHaveLength(MAX_COMMENTS)
    expect(texts.slice(0, 2)).toEqual(['first', 'r7'])
    expect(texts.at(-1)).toBe(`r${MAX_COMMENTS + 5}`)
    expect(out.totals).toEqual({ 1: MAX_COMMENTS + 6 })
  })
})
