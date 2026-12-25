import { describe, it, expect, afterEach } from 'vitest'
import { SRS23_PROBE } from '@/plugin/e2eSrs23Probe.js'
import { makeKit } from './srs23TestKit.js'
import { readChecks } from '../srs23Reads.js'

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
})

const content = (kit) => {
  const t = kit.fake.penpot.createText('SECRET-layer-text')
  t.name = 'SECRET-layer-name'
  kit.fake.addForeignThread(kit.fake.activePageId(), 'SECRET-comment')
}

describe('SRS-23 AC-2: first full read', () => {
  it('SRS-23 AC-2: one call per source, per page, comments and lists; totals add up; no text in the result', async () => {
    const kit = makeKit({ fakeOptions: libs(2) })
    content(kit)
    const out = await readChecks.fullRead(kit.ctx)
    expect(out.ok, out.detail).toBe(true)
    for (const label of ['local:', 'lib 1:', 'screens of page 1:', 'screens of page 2:', 'comments:', 'lists:']) expect(out.detail).toContain(label)
    const items = [...out.detail.matchAll(/: (\d+) items; script/g)].map((m) => Number(m[1]))
    expect(items.slice(0, -1).reduce((a, b) => a + b, 0)).toBe(items.at(-1))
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
    const file = kit.fake.penpot.currentFile
    const pages = file.pages
    Object.defineProperty(file, 'pages', { get: () => pages.map((p) => Object.assign(p, { findCommentThreads: async () => { throw new Error('Plugin has no permission comment:read') } })), configurable: true })
    const out = await readChecks.fullRead(kit.ctx)
    expect(out.warn, out.detail).toBe(true)
    expect(out.detail).toContain('comments: comments not read: no permission')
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
  return (type, p) => (type === SRS23_PROBE.READ && p.comments && kit.on ? fn(++n) : undefined)
}

describe('SRS-23 AC-2: check at the start of a turn', () => {
  it('SRS-23 AC-2: under the limit with a stable hash is ok', async () => {
    const kit = makeKit({ fakeOptions: libs(3) })
    content(kit)
    const out = await readChecks.turnStart(kit.ctx)
    expect(out.ok, out.detail).toBe(true)
    expect(out.detail).toContain('libraries 1 (components 3, colours 0, typographies 0, tokens 0); comment threads 1; connectable libraries 1')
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
  it('SRS-23 AC-2: a failing availableLibraries warns', async () => {
    const kit = makeKit({ fakeOptions: libs(1) })
    kit.fake.penpot.library.availableLibraries = () => Promise.reject(new Error('offline'))
    const out = await readChecks.turnStart(kit.ctx)
    expect(out.warn, out.detail).toBe(true)
    expect(out.detail).toContain('lists not read: offline')
    expect(out.detail).toContain('libraries 1')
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
    const row = { source: 'file', part, count: 1, ms: 1, hash: 'z', ...extra }
    let kit
    const reply = async (type, p) => {
      const hit = type === SRS23_PROBE.READ && (part === 'screens' ? p.screens?.pageId === kit.fake.pages()[1].id : p.comments)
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
  it('SRS-23 AC-2: comments not read warns and says lower bound', async () => {
    // the drawn board is still seen through the page reads
    const out = await readChecks.catchUp(forced('comments', { error: 'no permission for comment:read' }).ctx)
    expect(out.warn, out.detail).toBe(true)
    expect(out.detail).toContain('lower bound: library and comments: comments not read: no permission')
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
    const turn = await readChecks.turnStart(kit.ctx)
    expect(turn.detail).toContain('lists not read: library "..." is gone')
    expect(turn.detail).not.toContain('SECRET')
    const full = await readChecks.fullRead(kit.ctx)
    expect(full.detail).not.toContain('SECRET')

    const thrown = await readChecks.fullRead(makeKit({ hooks: { reply: (type) => (type === SRS23_PROBE.READ ? { success: false, message: "page 'SECRET PAGE' failed" } : undefined) } }).ctx)
    expect(thrown.detail).toContain("page '...' failed")
    expect(thrown.detail).not.toContain('SECRET')
  })
})
