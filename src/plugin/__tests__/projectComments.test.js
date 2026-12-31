// SRS-23 step 4, package C (plan 3.2 C1, C4): the plugin read of comment threads, and the signal of a
// comment write, against the fake Penpot.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { handleCommentsRead, BATCH, COMMENT_READS, MAX_COMMENTS, MAX_TEXT } from '../projectComments'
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
    expect(out.more).toEqual([1])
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

  it('SRS-23 FR-2.4 a script of the plugin engine marks the comments too', async () => {
    const notify = vi.fn()
    setWriteNotifier(notify)
    await markScriptWrite('SCRIPT_RUN', async () => {})
    expect(notify.mock.calls).toContainEqual([false, true])
  })
})
