import { describe, it, expect, afterEach } from 'vitest'
import { SRS23_PROBE } from '@/plugin/e2eSrs23Probe.js'
import { makeKit } from './srs23TestKit.js'
import { readChecks, READ_WAITS_MS } from '../srs23Reads.js'
import { addSrs23Checks } from '../srs23Checks.js'

const saved = globalThis.penpot
afterEach(() => { globalThis.penpot = saved })

const comp = (id, name = `SECRET-name-${id}`) => ({
  id, name, path: 'SECRET-path', annotation: 'SECRET-note', isVariant: () => false, variants: null, mainInstance: () => ({ id: `main-${id}` }),
})
const lib = (n, size) => ({
  id: `lib-${n}`, name: `SECRET-lib-${n}`, colors: [], typographies: [], deletedComponents: [], tokens: { sets: [] },
  components: Array.from({ length: size }, (_, i) => comp(`${n}-${i}`)),
})
const libs = (...sizes) => ({ connected: sizes.map((s, i) => lib(i + 1, s)) })
const lineCount = (out) => out.detail.split(' || ').length

describe('SRS-23 AC-2: T-5 listing', () => {
  it('SRS-23 AC-2: three libraries give seven subsets with their totals', async () => {
    const out = await readChecks.libraryList(makeKit({ fakeOptions: libs(2, 3, 5) }).ctx)
    expect(out.ok, out.detail).toBe(true)
    expect(lineCount(out)).toBe(7)
    expect(out.detail).toContain('libs 1+3: 7 components')
    expect(out.detail).toContain('libs 1+2+3: 10 components')
    expect(out.detail).not.toContain('SECRET')
  })
  it('SRS-23 AC-2: four libraries give five lines', async () => {
    const out = await readChecks.libraryList(makeKit({ fakeOptions: libs(1, 1, 1, 1) }).ctx)
    expect(lineCount(out)).toBe(5)
  })
  it('SRS-23 AC-2: no library is manual and no script runs', async () => {
    const kit = makeKit()
    const out = await readChecks.libraryList(kit.ctx)
    expect(out.manual).toBe(true)
    expect(kit.sent).not.toContain('SCRIPT_RUN')
  })
})

describe('SRS-23 AC-2: T-4 index read', () => {
  it('SRS-23 AC-2: both modes five times, per 1000 from the median', async () => {
    const kit = makeKit({ fakeOptions: libs(4, 6) })
    const out = await readChecks.indexRead(kit.ctx)
    expect(out.ok, out.detail).toBe(true)
    expect(out.detail).toContain('id, name, path, variant data, note: 10 components; handler median 0 ms, slowest 0 ms, 0.0 ms per 1000')
    expect(out.detail).toContain('plus main shape: 10 components')
    const fields = kit.payloads.filter((x) => x.type === SRS23_PROBE.READ && x.payload.fields).map((x) => x.payload.fields)
    expect(fields.filter((f) => f === 'index')).toHaveLength(5)
    expect(fields.filter((f) => f === 'index+main')).toHaveLength(5)
    expect(kit.sent.filter((t) => t === 'SCRIPT_RUN')).toHaveLength(10)
  })
  it('SRS-23 AC-2: per 1000 arithmetic', async () => {
    const reply = (type, p) => (type === SRS23_PROBE.READ && p.parts
      ? { success: true, payload: { t: 0, ms: 9, hash: 'x', rows: [{ source: 'lib-1', part: 'components', count: 2600, ms: 9, hash: 'x' }] } }
      : undefined)
    const out = await readChecks.indexRead(makeKit({ fakeOptions: libs(1), hooks: { reply } }).ctx)
    expect(out.detail).toContain('2600 components; handler median 9 ms, slowest 9 ms, 3.5 ms per 1000')
  })
  it('SRS-23 AC-2: the local library when none is connected; nothing to read is manual', async () => {
    const kit = makeKit()
    expect((await readChecks.indexRead(kit.ctx)).manual).toBe(true)
    const b = kit.fake.penpot.createBoard()
    kit.fake.penpot.library.local.createComponent([b])
    const out = await readChecks.indexRead(kit.ctx)
    expect(out.ok, out.detail).toBe(true)
    expect(out.detail).toContain('local library (no library connected)')
    expect(out.detail).toContain('1 components')
  })
  it('SRS-23 AC-2: components that could not be read are not "no components"', async () => {
    const reply = (type, p) => (type === SRS23_PROBE.READ && p.parts
      ? { success: true, payload: { t: 0, ms: 1, hash: '', rows: [{ source: 'lib-1', part: 'components', count: null, ms: 1, hash: '', error: 'gone' }] } }
      : undefined)
    const kit = makeKit({ fakeOptions: libs(1), hooks: { reply } })
    const out = await readChecks.indexRead(kit.ctx)
    expect(out.warn, out.detail).toBe(true)
    expect(out.detail).toContain('not read; NOT READ: gone')
    expect(kit.sent).not.toContain('SCRIPT_RUN')
  })
})

const content = (kit) => {
  const t = kit.fake.penpot.createText('SECRET-layer-text')
  t.name = 'SECRET-layer-name'
  kit.fake.addForeignThread(kit.fake.activePageId(), 'SECRET-comment')
}

describe('SRS-23 AC-2: a read that failed is not measured', () => {
  /** Components reads of one source: the read number `bad` of each mode fails, slowly; the others give `count`. */
  const flaky = (bad, count) => {
    let kit
    const n = {}
    const reply = (type, p) => {
      if (type !== SRS23_PROBE.READ || !p.parts) return undefined
      n[p.fields] = (n[p.fields] ?? 0) + 1
      const failed = bad.includes(n[p.fields])
      if (failed) kit.clock.t += 9999
      const row = { source: 'lib-1', part: 'components', count: failed ? null : count, ms: 1, hash: 'x', ...(failed ? { error: `gone ${n[p.fields]}` } : {}) }
      return { success: true, payload: { t: 0, ms: failed ? 9999 : 9, hash: 'x', rows: [row] } }
    }
    kit = makeKit({ fakeOptions: libs(1), hooks: { reply } })
    return kit
  }
  it.each([['indexRead', 1], ['indexRead', 5], ['libraryList', 1], ['libraryList', 5]])('SRS-23 AC-2: %s with read %i failed keeps the good count and times, and says NOT READ', async (check, bad) => {
    const out = await readChecks[check](flaky([bad], 2).ctx)
    expect(out.warn, out.detail).toBe(true)
    expect(out.detail).toContain('2 components; handler median 9 ms, slowest 9 ms')
    expect(out.detail).toContain(`NOT READ: gone ${bad}`)
    expect(out.detail).not.toContain('9999')
  })
  it.each(['indexRead', 'libraryList'])('SRS-23 AC-2: %s keeps the first error', async (check) => {
    const out = await readChecks[check](flaky([2, 4], 2).ctx)
    expect(out.detail).toContain('NOT READ: gone 2')
    expect(out.detail).not.toContain('gone 4')
  })
  it('SRS-23 AC-2: one failed read and no components is not "no components"', async () => {
    const kit = flaky([1], 0)
    const out = await readChecks.indexRead(kit.ctx)
    expect(out.manual).toBeUndefined()
    expect(out.warn, out.detail).toBe(true)
    expect(out.detail).toContain('0 components; NOT READ: gone 1')
    expect(kit.sent).not.toContain('SCRIPT_RUN')
  })
  it.each(['indexRead', 'libraryList'])('SRS-23 AC-2: %s with every read failed measures nothing', async (check) => {
    const out = await readChecks[check](flaky([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 2).ctx)
    expect(out.warn, out.detail).toBe(true)
    expect(out.detail).toContain('NOT READ: gone 1')
    expect(out.detail).not.toContain('handler median')
    expect(out.detail).not.toMatch(/\d+ components/)
  })
})

describe('SRS-23 AC-2: first full read', () => {
  it('SRS-23 AC-2: a page without a list of root children warns "not read"', async () => {
    const kit = makeKit()
    const file = kit.fake.penpot.currentFile
    const pages = Object.getOwnPropertyDescriptor(file, 'pages').get
    Object.defineProperty(file, 'pages', { get: () => pages().map((p) => Object.defineProperty(p, 'root', { value: { children: null } })), configurable: true })
    const out = await readChecks.fullRead(kit.ctx)
    expect(out.warn, out.detail).toBe(true)
    expect(out.detail).toContain('screens of page 1: not read')
    expect(out.detail).toContain('screens of page 1: screens not read')
  })

  it('SRS-23 AC-2: one call per source, per page, comments and lists; totals add up; no text in the result', async () => {
    const kit = makeKit({ fakeOptions: libs(2) })
    content(kit)
    const out = await readChecks.fullRead(kit.ctx)
    expect(out.ok, out.detail).toBe(true)
    for (const label of ['local:', 'lib 1:', 'screens of page 1:', 'screens of page 2:', 'comments:', 'lists:']) expect(out.detail).toContain(label)
    const items = [...out.detail.matchAll(/: (\d+) items; script/g)].map((m) => Number(m[1]))
    expect(items.slice(0, -1).reduce((a, b) => a + b, 0)).toBe(items.at(-1))
    expect(out.detail).toContain('on the open page 0, not on the open page or on a deleted board 0, page unknown 1') // the foreign thread is on the bare canvas
    expect(out.detail).toContain('D-2 placeholder 30000 ms')
    expect(out.detail).not.toContain('SECRET')
  })
  it('SRS-23 AC-2: a truncated page warns', async () => {
    const reply = (type, p) => (type === SRS23_PROBE.READ && p.screens
      ? { success: true, payload: { t: 0, ms: 1, hash: 'x', rows: [{ source: 'file', part: 'screens', count: 20000, ms: 1, hash: 'x', truncated: 'maxNodes' }] } }
      : undefined)
    const out = await readChecks.fullRead(makeKit({ hooks: { reply } }).ctx)
    expect(out.warn).toBe(true)
    expect(out.detail).toContain('screens of page 2 stopped at maxNodes: the time is a lower bound')
  })
  it('SRS-23 AC-2: comments without permission warn and the rest is reported', async () => {
    const kit = makeKit()
    content(kit)
    kit.comments.failThreads = new Error('Plugin has no permission comment:read')
    const out = await readChecks.fullRead(kit.ctx)
    expect(out.warn, out.detail).toBe(true)
    expect(out.detail).toContain('comments: comments not read: no permission')
    expect(out.detail).toContain('comments: not read;')
    expect(out.detail).not.toMatch(/comments: 0 items/)
    expect(out.detail).toContain('total: items not read') // a partial sum is not the total
    expect(out.detail).toContain('local:')
  })
  it('SRS-23 AC-2: a probe timeout fails', async () => {
    const reply = (type, p) => { if (type === SRS23_PROBE.READ && p.comments) throw new Error('timeout') }
    const out = await readChecks.fullRead(makeKit({ hooks: { reply } }).ctx)
    expect(out.ok).toBe(false)
    expect(out.detail).toContain('timed out after 120000 ms')
  })
})

const turnReply = (kit, fn) => {
  let n = 0
  return (type, p) => (type === SRS23_PROBE.READ && p.sources && kit.on ? fn(++n) : undefined)
}

describe('SRS-23 AC-2: check at the start of a turn', () => {
  it('SRS-23 AC-2: under the limit with a stable hash is ok', async () => {
    const kit = makeKit({ fakeOptions: libs(3) })
    content(kit)
    const out = await readChecks.turnStart(kit.ctx)
    expect(out.ok, out.detail).toBe(true)
    expect(out.detail).toContain('libraries 1 (components 3, colours 0, typographies 0, tokens 0)')
    expect(out.detail).toContain('limit 1000 ms')
    expect(out.detail).toContain('FR-2.8')
    expect(out.detail).toContain('BACKGROUND-read')
    expect(out.detail).not.toContain('comment threads')
    expect(out.detail).toContain('hash stable over 5 reads: yes')
    expect(out.detail).not.toContain('SECRET')
  })
  it('SRS-23 AC-2: one slow read is over the limit', async () => {
    const holder = { on: true }
    let kit
    const slow = turnReply(holder, (n) => { if (n === 3) kit.clock.t += 1200; return undefined })
    kit = makeKit({ fakeOptions: libs(1), hooks: { reply: slow } })
    const out = await readChecks.turnStart(kit.ctx)
    expect(out.ok).toBe(false)
    expect(out.detail).toContain('OVER THE LIMIT')
    expect(out.detail).toContain('slowest 1200 ms')
  })
  it('SRS-23 AC-2: a hash that moves warns', async () => {
    const holder = { on: true }
    const moving = turnReply(holder, (n) => ({ success: true, payload: { t: 0, ms: 1, hash: `h${n}`, rows: [] } }))
    const out = await readChecks.turnStart(makeKit({ fakeOptions: libs(1), hooks: { reply: moving } }).ctx)
    expect(out.warn).toBe(true)
    expect(out.detail).toContain('hash stable over 5 reads: NO')
  })
  it('SRS-23 AC-2: no library warns', async () => {
    const out = await readChecks.turnStart(makeKit().ctx)
    expect(out.warn).toBe(true)
    expect(out.detail).toContain('no library connected')
  })
  it('SRS-23 AC-2: a failing availableLibraries does not touch the turn-start check', async () => {
    const kit = makeKit({ fakeOptions: libs(1) })
    kit.fake.penpot.library.availableLibraries = () => Promise.reject(new Error('offline'))
    const out = await readChecks.turnStart(kit.ctx)
    expect(out.ok, out.detail).toBe(true)
    expect(out.detail).toContain('libraries 1')
    expect(out.detail).not.toContain('lists not read')
  })
  const timed = (kit) => kit.payloads.filter((x) => x.type === SRS23_PROBE.READ && x.payload.sources)
  it('SRS-23 AC-2: the timed call reads the connected libraries only', async () => {
    const kit = makeKit({ fakeOptions: libs(3) })
    content(kit)
    kit.comments.reset()
    await readChecks.turnStart(kit.ctx)
    expect(timed(kit)).toHaveLength(5)
    for (const { payload } of timed(kit)) {
      expect(payload).toMatchObject({ sources: ['lib-1'], fields: 'index', parts: ['components', 'colors', 'typographies', 'tokens'] })
      for (const key of ['comments', 'lists', 'screens']) expect(payload[key]).toBeUndefined()
    }
    expect([kit.comments.threadCalls, kit.comments.commentCalls]).toEqual([0, 0])
  })
  it('SRS-23 AC-2: the open file in the connected list is not read by the turn-start check', async () => {
    const kit = makeKit({ fakeOptions: { connected: [lib(1, 3), { ...lib(9, 4), id: 'file-1' }] } })
    const out = await readChecks.turnStart(kit.ctx)
    expect(out.detail).toContain('libraries 1 (components 3,')
    expect(timed(kit).flatMap((x) => x.payload.sources)).not.toContain('file-1')
  })
})

describe('SRS-23 AC-2: background read of comments and library lists', () => {
  const background = (kit) => kit.payloads.filter((x) => x.type === SRS23_PROBE.READ && x.payload.comments)
  it('SRS-23 AC-2: five reads of comments and lists in one call, each part timed', async () => {
    const kit = makeKit({ fakeOptions: libs(3) })
    content(kit)
    const [p1, p2] = kit.fake.pages().map((p) => p.id)
    kit.fake.addForeignThread(p1, 'SECRET-comment')
    kit.fake.threads(p1).at(-1).boardId = kit.fake.shapeOn(p2, 'board')
    const out = await readChecks.backgroundRead(kit.ctx)
    expect(out.ok, out.detail).toBe(true)
    for (const text of [
      'comment threads 2 (comments 2, on the open page 0, not on the open page or on a deleted board 1, page unknown 1)', 'connected libraries 1', 'the open file was not listed', 'connectable libraries 1',
      'per part ms: comments 0, lists 0', 'hash stable over 5 reads: yes', 'limit 10000 ms', 'FR-2.10',
    ]) expect(out.detail).toContain(text)
    expect(out.detail).not.toContain('SECRET')
    expect(background(kit)).toHaveLength(5)
    for (const { payload } of background(kit)) {
      expect(payload.lists).toBe(true)
      expect(payload.sources).toBeUndefined()
    }
  })
  const slowOn = (key, ms) => {
    let kit
    let n = 0
    const reply = (type, p) => { if (type === SRS23_PROBE.READ && p[key] && ++n === 3) kit.clock.t += ms; return undefined }
    kit = makeKit({ fakeOptions: libs(1), hooks: { reply } })
    return kit
  }
  it('SRS-23 AC-2: a slow background read fails BACKGROUND-read and not the turn-start check', async () => {
    const kit = slowOn('comments', 12000)
    const out = await readChecks.backgroundRead(kit.ctx)
    expect(out.ok, out.detail).toBe(false)
    expect(out.detail).toContain('OVER THE LIMIT')
    expect(out.detail).toContain('slowest 12000 ms')
    const turn = await readChecks.turnStart(kit.ctx)
    expect(turn.ok, turn.detail).toBe(true)
  })
  it('SRS-23 AC-2: a slow library read fails the turn-start check and not BACKGROUND-read', async () => {
    const kit = slowOn('sources', 1200)
    const turn = await readChecks.turnStart(kit.ctx)
    expect(turn.ok, turn.detail).toBe(false)
    const out = await readChecks.backgroundRead(kit.ctx)
    expect(out.ok, out.detail).toBe(true)
  })
  it('SRS-23 AC-2: the open file listed in the connected libraries is said and skipped', async () => {
    const kit = makeKit({ fakeOptions: { connected: [lib(1, 1), { ...lib(9, 1), id: 'file-1' }] } })
    const out = await readChecks.backgroundRead(kit.ctx)
    expect(out.detail).toContain('connected libraries 1')
    expect(out.detail).toContain('the open file was listed in the connected libraries and skipped')
  })
  it('SRS-23 AC-2: a read that fails is "not read", never a count', async () => {
    const kit = makeKit({ fakeOptions: libs(1) })
    content(kit)
    kit.comments.failThreads = new Error('no permission comment:read')
    const threads = await readChecks.backgroundRead(kit.ctx)
    expect(threads.warn, threads.detail).toBe(true)
    expect(threads.detail).toContain('comment threads not read')
    expect(threads.detail).toContain('comments not read: no permission')
    expect(threads.detail).not.toMatch(/comment threads \d/)

    kit.comments.failThreads = null
    content(kit)
    content(kit)
    kit.comments.failComments = (seq) => (seq === 2 ? new Error('boom') : undefined)
    const comments = await readChecks.backgroundRead(kit.ctx)
    expect(comments.warn, comments.detail).toBe(true)
    expect(comments.detail).toContain('comment threads not read')
    expect(comments.detail).toContain('comments not read: boom')

    kit.comments.failComments = null
    kit.fake.penpot.library.availableLibraries = () => Promise.reject(new Error('offline'))
    const lists = await readChecks.backgroundRead(kit.ctx)
    expect(lists.warn, lists.detail).toBe(true)
    expect(lists.detail).toContain('connectable libraries not read')
    expect(lists.detail).toContain('lists not read: offline')
    expect(lists.detail).toContain('connected libraries 1')
  })
  it('SRS-23 AC-2: a background hash that moves warns', async () => {
    let n = 0
    const reply = (type, p) => (type === SRS23_PROBE.READ && p.comments ? { success: true, payload: { t: 0, ms: 1, hash: `h${++n}`, rows: [] } } : undefined)
    const out = await readChecks.backgroundRead(makeKit({ hooks: { reply } }).ctx)
    expect(out.warn, out.detail).toBe(true)
    expect(out.detail).toContain('hash stable over 5 reads: NO')
  })
})

describe('SRS-23 AC-2: rows that are missing', () => {
  const answering = (key, rows) => makeKit({
    fakeOptions: libs(1),
    hooks: { reply: (type, p) => (type === SRS23_PROBE.READ && p[key] && !p.entries ? { success: true, payload: { t: 0, ms: 1, hash: 'h', rows } } : undefined) },
  })
  const row = (source, part) => ({ source, part, count: 1, ms: 1, hash: 'h', extra: { comments: 1, here: 1, elsewhere: 0, unknown: 0, available: 1, self: 0 } })
  it.each(['comments', 'lists'])('SRS-23 AC-2: a background read without the %s row warns', async (missing) => {
    const out = await readChecks.backgroundRead(answering('comments', ['comments', 'lists'].filter((p) => p !== missing).map((p) => row('file', p))).ctx)
    expect(out.warn, out.detail).toBe(true)
    expect(out.detail).toContain('a row is missing')
  })
  it('SRS-23 AC-2: a turn-start read without a library row warns and prints no count for it', async () => {
    const out = await readChecks.turnStart(answering('sources', ['components', 'typographies', 'tokens'].map((p) => row('lib-1', p))).ctx)
    expect(out.warn, out.detail).toBe(true)
    expect(out.detail).toContain('a row is missing')
    expect(out.detail).toContain('colours not read')
    expect(out.detail).toContain('components 1,')
  })
  it('SRS-23 AC-2: with a failed read the hash is not called stable', async () => {
    const kit = makeKit({ fakeOptions: libs(1) })
    kit.fake.penpot.library.availableLibraries = () => Promise.reject(new Error('offline'))
    const out = await readChecks.backgroundRead(kit.ctx)
    expect(out.detail).toContain('hash not compared (a read failed)')
    expect(out.detail).not.toContain('hash stable')
  })
})

describe('SRS-23 AC-2: catch-up after one write', () => {
  it('SRS-23 AC-2: the change shows and the file is back', async () => {
    const kit = makeKit()
    const out = await readChecks.catchUp(kit.ctx)
    expect(out.ok, out.detail).toBe(true)
    expect(out.detail).toContain('yes (h1 != h0)')
    expect(out.detail).toContain('yes (h2 == h0)')
    expect(out.detail).toContain('400 + 0 = 400 ms')
    expect(out.detail).toContain('not included: comments (FR-2.10), connected libraries, library lists')
    expect(kit.liveShapes()).toEqual([])
  })
  it('SRS-23 AC-2: the rectangle is removed also when the re-read throws', async () => {
    const reply = (type, p) => { if (type === SRS23_PROBE.READ && p.entries) throw new Error('timeout') }
    const kit = makeKit({ hooks: { reply } })
    const out = await readChecks.catchUp(kit.ctx)
    expect(out.ok).toBe(false)
    expect(kit.liveShapes()).toEqual([])
  })
  it('SRS-23 AC-2: no save warns', async () => {
    const out = await readChecks.catchUp(makeKit({ saveDelay: null }).ctx)
    expect(out.warn, out.detail).toBe(true)
    expect(out.detail).toContain('no save came')
  })
  it('SRS-23 AC-2: an unchanged hash fails', async () => {
    const reply = (type) => (type === SRS23_PROBE.READ ? { success: true, payload: { t: 0, ms: 1, hash: 'same', rows: [] } } : undefined)
    const out = await readChecks.catchUp(makeKit({ hooks: { reply } }).ctx)
    expect(out.ok).toBe(false)
    expect(out.detail).toContain('did not show the change')
  })
  it('SRS-23 AC-2: without the probes every read check is a skip', async () => {
    for (const run of Object.values(readChecks)) {
      const kit = makeKit({ hooks: { reply: (type) => (type.startsWith('E2E_SRS23_') ? { success: false, message: `unknown command: ${type}` } : undefined) } })
      const out = await run(kit.ctx)
      expect(out.skip, out.detail).toBe(true)
    }
  })
})

describe('SRS-23 AC-2: catch-up reads the whole open file', () => {
  const screensReads = (kit) => kit.payloads.filter((x) => x.type === SRS23_PROBE.READ && x.payload.screens)
  it('SRS-23 AC-2: every page of a two-page file, before, after and at the end', async () => {
    const kit = makeKit()
    const pages = kit.fake.pages().map((p) => p.id)
    const out = await readChecks.catchUp(kit.ctx)
    expect(out.ok, out.detail).toBe(true)
    expect(out.detail).toContain('re-read of the open file (2 pages)')
    expect(screensReads(kit).map((x) => x.payload.screens.pageId)).toEqual([...pages, ...pages, ...pages])
  })
  const forced = (part, extra) => {
    const row = { source: part === 'screens' ? 'file' : 'local', part, count: part === 'screens' ? 1 : null, ms: 1, hash: 'z', ...extra }
    let kit
    const reply = async (type, p) => {
      const hit = type === SRS23_PROBE.READ && (part === 'screens' ? p.screens?.pageId === kit.fake.pages()[1].id : p.sources)
      if (!hit) return undefined
      return { success: true, payload: { t: 0, ms: 1, rows: [row], hash: 'z' } }
    }
    kit = makeKit({ hooks: { reply } })
    return kit
  }
  it('SRS-23 AC-2: a truncated page warns and says lower bound', async () => {
    const out = await readChecks.catchUp(forced('screens', { truncated: 'maxNodes' }).ctx)
    expect(out.warn, out.detail).toBe(true)
    expect(out.detail).toContain('lower bound: screens of page 2 truncated (maxNodes)')
  })
  it('SRS-23 AC-2: a library part not read warns and says lower bound', async () => {
    // the drawn board is still seen through the page reads
    const out = await readChecks.catchUp(forced('colors', { error: 'no permission for library:read' }).ctx)
    expect(out.warn, out.detail).toBe(true)
    expect(out.detail).toContain('lower bound: local library: colors not read: no permission')
  })
  it('SRS-23 AC-2: the catch-up reads the local library and the screens, never comments, lists or a connected library', async () => {
    const kit = makeKit({ fakeOptions: libs(2) })
    content(kit)
    kit.comments.reset()
    const out = await readChecks.catchUp(kit.ctx)
    expect(out.ok, out.detail).toBe(true)
    const reads = kit.payloads.filter((x) => x.type === SRS23_PROBE.READ).map((x) => x.payload)
    for (const p of reads) expect([p.comments, p.lists]).toEqual([undefined, undefined])
    expect(reads.filter((p) => p.sources).map((p) => p.sources)).toEqual([['local'], ['local'], ['local']])
    expect(reads.filter((p) => p.screens)).toHaveLength(3 * kit.fake.pages().length)
    expect(kit.comments.threadCalls).toBe(0)
  })
})

describe('SRS-23 AC-2: timeouts', () => {
  it('SRS-23 AC-2: the harness timeout is longer than the waits of the two split checks', async () => {
    const t = {}
    addSrs23Checks((_group, id, _ac, _name, _run, o) => { t[id] = o.timeoutMs })
    expect(t['BACKGROUND-read']).toBeDefined()
    expect(t['TURN-start-check']).toBeGreaterThan(READ_WAITS_MS.turnStart)
    expect(t['BACKGROUND-read']).toBeGreaterThan(READ_WAITS_MS.backgroundRead)
    const stuck = (key) => makeKit({ hooks: { reply: (type, p) => { if (type === SRS23_PROBE.READ && p[key]) throw new Error('timeout') } } }).ctx
    expect((await readChecks.backgroundRead(stuck('comments'))).detail).toContain('timed out after 60000 ms')
    expect((await readChecks.turnStart(stuck('sources'))).detail).toContain('timed out after 30000 ms')
  })
})

describe('SRS-23 AC-2: no names in results', () => {
  it('SRS-23 AC-2: quoted names in messages and row errors are replaced', async () => {
    const message = 'Page "SECRET PAGE "B" TAIL" is not open. Call open-page first.'
    const out = await readChecks.catchUp(makeKit({ hooks: { reply: (type) => (type === 'DRAW_SHAPE' ? { success: false, message } : undefined) } }).ctx)
    expect(out.detail).toContain('draw-shape failed: Page "..." is not open')
    expect(out.detail).not.toMatch(/SECRET|TAIL/)

    const kit = makeKit({ fakeOptions: libs(1) })
    kit.fake.penpot.library.availableLibraries = () => Promise.reject(new Error('library "SECRET LIB" is gone'))
    const turn = await readChecks.backgroundRead(kit.ctx)
    expect(turn.detail).toContain('lists not read: library "..." is gone')
    expect(turn.detail).not.toContain('SECRET')
    const full = await readChecks.fullRead(kit.ctx)
    expect(full.detail).not.toContain('SECRET')

    const thrown = await readChecks.fullRead(makeKit({ hooks: { reply: (type) => (type === SRS23_PROBE.READ ? { success: false, message: "page 'SECRET PAGE' failed" } : undefined) } }).ctx)
    expect(thrown.detail).toContain("page '...' failed")
    expect(thrown.detail).not.toContain('SECRET')
  })
})
