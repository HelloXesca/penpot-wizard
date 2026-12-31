import { describe, it, expect, afterEach } from 'vitest'
import { makeKit } from './srs23TestKit.js'
import { scaleChecks, setScaleArgs } from '../srs23Scale.js'
import { createCommandChannel } from '../commandChannel.js'

const saved = globalThis.penpot
afterEach(() => { globalThis.penpot = saved; setScaleArgs({}) })

const runFile = (kit, name = 'E2E scale') => {
  Object.defineProperty(kit.fake.penpot.currentFile, 'name', { get: () => name, configurable: true })
  return kit
}
const threads = (kit) => kit.fake.pages().flatMap((p) => kit.fake.threads(p.id))

describe('SRS-23 AC-2: step 4 size checks', () => {
  it('SRS-23 AC-2: comments are made up to the target, read, and only the marker ones removed', async () => {
    const kit = runFile(makeKit())
    const other = await kit.fake.penpot.currentPage.addCommentThread('mine, no marker', { x: 0, y: 0 })
    setScaleArgs({ target: 45 })
    const made = await scaleChecks.commentsMake(kit.ctx)
    expect(made.ok, made.detail).toBe(true)
    expect(threads(kit)).toHaveLength(45)
    const read = await scaleChecks.commentsRead(kit.ctx)
    expect(read.ok, read.detail).toBe(true)
    expect(read.detail).toContain('24 at a time, run 2: 45 of 45 threads')
    expect(read.detail).toContain('the reply is seen')
    expect(read.detail).not.toContain('mine, no marker')
    const removed = await scaleChecks.commentsRemove(kit.ctx)
    expect(removed.ok, removed.detail).toBe(true)
    expect(removed.detail).toContain('44 marker threads removed')
    expect(threads(kit).map((t) => t.seqNumber)).toEqual([other.seqNumber])
  })
  it('SRS-23 AC-2: a file not made by a run is left alone', async () => {
    const kit = makeKit()
    for (const run of [scaleChecks.commentsMake, scaleChecks.screensMake]) {
      const out = await run(kit.ctx)
      expect(out.ok, out.detail).toBe(false)
      expect(out.detail).toContain('must start with')
    }
    expect(threads(kit)).toHaveLength(0)
    expect(kit.liveShapes()).toEqual([])
  })
  it('SRS-23 AC-2: boards of 100 layers on 4 pages, and the walk reads them all', async () => {
    const kit = runFile(makeKit())
    const before = kit.fake.activePageId()
    setScaleArgs({ target: 800 })
    const made = await scaleChecks.screensMake(kit.ctx)
    expect(made.ok, made.detail).toBe(true)
    expect(made.detail).toContain('8 boards added, 8 of 8 now')
    expect(kit.fake.activePageId()).toBe(before)
    expect((await scaleChecks.screensMake(kit.ctx)).detail).toContain('0 boards added')
    const read = await scaleChecks.screensRead(kit.ctx)
    expect(read.ok, read.detail).toBe(true)
    expect(read.detail).toContain('800 layers')
    expect(read.detail).toContain('8 screen files built')
    expect(read.detail).not.toContain('layer 0-1')
  })
  it('SRS-23 AC-2: the library check times each connected library', async () => {
    const lib = { id: 'lib-1', name: 'SECRET', colors: [], typographies: [], components: [], deletedComponents: [], tokens: { sets: [] } }
    const out = await scaleChecks.libraryCheck(makeKit({ fakeOptions: { connected: [lib] } }).ctx)
    expect(out.ok, out.detail).toBe(true)
    expect(out.detail).toContain('library 1: 0 items')
    expect(out.detail).not.toContain('SECRET')
  })
  it('SRS-23 AC-2: the command runs one named check and never the whole group', async () => {
    const run = async (args) => {
      const posts = []
      const ran = []
      const cmd = { id: 'c1', action: 'run-srs23-scale', args }
      const channel = createCommandChannel({
        handlers: { runGroups: async (label, groups, { only }) => { ran.push({ groups, only }); return [] }, summarize: () => ({}), formatText: () => '' },
        fetchFn: async (url, init) => (init?.method === 'POST' ? posts.push(JSON.parse(init.body)) : { status: 200, text: async () => JSON.stringify(cmd) }),
      })
      await channel.poll()
      return { posts, ran }
    }
    expect((await run({ check: 'SCALE-library-check' })).ran).toEqual([{ groups: [], only: ['SCALE-library-check'] }])
    const none = await run(undefined)
    expect(none.ran).toEqual([])
    expect(none.posts[0].error.message).toContain('SCALE-')
  })
})
