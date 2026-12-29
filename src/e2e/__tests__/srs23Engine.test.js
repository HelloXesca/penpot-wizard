import { describe, it, expect, afterEach, vi } from 'vitest'
import { SRS23_PROBE } from '@/plugin/e2eSrs23Probe.js'
import { makeKit } from './srs23TestKit.js'
import {
  TIMES, probe, quiet, readSignals, observe, signalText, startWatch, waitForEdit, withMade, worst, stats, redact,
} from '../srs23Engine.js'

const saved = globalThis.penpot
afterEach(() => { globalThis.penpot = saved })

async function watching(options) {
  const kit = makeKit(options)
  await startWatch(kit.ctx)
  return kit
}
const save = (kit, ms) => kit.at(kit.clock.t + ms, () => kit.fake.emit('contentsave'))

describe('SRS-23 AC-3: probe calls', () => {
  it('SRS-23 AC-3: returns the payload, or says why not', async () => {
    const ok = { send: async () => ({ success: true, payload: { a: 1 } }) }
    expect(await probe(ok, 'E2E_SRS23_READ')).toEqual({ a: 1 })
    await expect(probe({ send: async () => ({ success: false, message: 'boom' }) }, 'X')).rejects.toThrow('probe X failed: boom')
    await expect(probe({ send: async () => { throw new Error('t') } }, 'X', {}, 50)).rejects.toThrow('probe X timed out after 50 ms')
    const old = probe({ send: async () => ({ success: false, message: 'unknown command: X' }) }, 'X')
    await expect(old).rejects.toMatchObject({ unavailable: true })
  })
  it('SRS-23 AC-3: startWatch registers once and warms up once', async () => {
    const kit = await watching()
    await startWatch(kit.ctx)
    expect(kit.sent.filter((t) => t === 'SCRIPT_RUN')).toHaveLength(1)
    expect(kit.ctx.store.srs23).toMatchObject({ supported: true, warm: true })
  })
  it('SRS-23 AC-3: stats use the same median as the suite', () => {
    expect(stats([5, 1, 9, 3])).toEqual({ n: 4, median: 5, max: 9, first: 5 })
  })
})

describe('SRS-23 AC-3: quiet period', () => {
  it('SRS-23 AC-3: waits at least QUIET_MS', async () => {
    const kit = await watching()
    const q = await quiet(kit.ctx)
    expect(q.ok).toBe(true)
    expect(q.waitedMs).toBe(TIMES.QUIET_MS)
  })
  it('SRS-23 AC-3: a save and a revn change restart it', async () => {
    const kit = await watching()
    save(kit, 3000)
    kit.at(kit.clock.t + 5000, () => { kit.rev.n += 1 })
    const q = await quiet(kit.ctx)
    expect(q.ok).toBe(true)
    expect(q.waitedMs).toBe(5000 + TIMES.QUIET_MS)
  })
  it('SRS-23 AC-3: with expectSave it does not end before a save', async () => {
    const kit = await watching()
    const mark = await readSignals(kit.ctx)
    save(kit, 9000)
    const q = await quiet(kit.ctx, { expectSave: true, since: mark.t })
    expect(q).toMatchObject({ ok: true, sawSave: true })
    expect(q.waitedMs).toBe(9000 + TIMES.QUIET_MS)
  })
  it('SRS-23 AC-3: gives up at QUIET_MAX_MS', async () => {
    const kit = await watching()
    const q = await quiet(kit.ctx, { expectSave: true })
    expect(q).toMatchObject({ ok: false, sawSave: false, waitedMs: TIMES.QUIET_MAX_MS })
  })
})

describe('SRS-23 AC-3: observation window', () => {
  it('SRS-23 AC-3: a save 400 ms after the change, and the window ends AFTER_SAVE_MS later', async () => {
    const kit = await watching()
    const o = await observe(kit.ctx, async () => { save(kit, 400); return 'r' })
    expect(o).toMatchObject({ firstSaveMs: 400, saves: 1, result: 'r' })
    expect(o.windowMs).toBe(400 + TIMES.AFTER_SAVE_MS)
  })
  it('SRS-23 AC-3: no save gives null after the whole window', async () => {
    const kit = await watching()
    const o = await observe(kit.ctx, async () => ({}))
    expect(o).toMatchObject({ firstSaveMs: null, windowMs: TIMES.WINDOW_MS, revnChangedMs: null })
  })
  it('SRS-23 AC-3: a save stamped before t0 is a stray and is not counted', async () => {
    const kit = await watching({
      hooks: {
        reply: (type, payload) => (type === SRS23_PROBE.SIGNALS && payload.op === 'read'
          ? { success: true, payload: { t: 1000, total: 1, revn: 1, events: [{ ev: 'contentsave', t: 900 }] } }
          : undefined),
      },
    })
    const o = await observe(kit.ctx, async () => ({}), { windowMs: 0 })
    expect(o).toMatchObject({ saves: 0, strays: 1, firstSaveMs: null })
    expect(signalText(o)).toContain('; strays 1')
  })
  it('SRS-23 AC-3: a revn change is bounded by two reads; unreadable is said', async () => {
    const kit = await watching()
    const o = await observe(kit.ctx, async () => { kit.at(kit.clock.t + 300, () => { kit.rev.n += 1 }) }, { windowMs: 1000 })
    expect(o).toMatchObject({ revn0: 80, revn1: 81, revnAfterPrevMs: 200, revnChangedMs: 400 })
    kit.rev.n = 'x'
    const bad = await observe(kit.ctx, async () => ({}), { windowMs: 400 })
    expect(bad.revnUnreadable).toBe(true)
    expect(signalText(bad)).toContain('revn unreadable')
  })
  it('SRS-23 AC-3: a change that throws propagates', async () => {
    const kit = await watching()
    await expect(observe(kit.ctx, async () => { throw new Error('nope') })).rejects.toThrow('nope')
  })
  it('SRS-23 AC-3: signalText keeps its exact form', () => {
    const base = { limitMs: 12000, windowMs: 12000, saves: 0, firstSaveMs: null, revn0: 80, revn1: 80, revnChangedMs: null, revnUnreadable: false, pollGapMs: 200, rollbacks: 0, strays: 0 }
    expect(signalText(base)).toBe('contentsave NO (none in 12000 ms); revn 80->80 unchanged for 12000 ms; poll 200 ms; rollbacks 0')
    expect(signalText({ ...base, saves: 1, firstSaveMs: 412, windowMs: 12000 })).toBe('contentsave yes +412 ms (1 save); revn 80->80 unchanged for 12000 ms; poll 200 ms; rollbacks 0')
    expect(signalText({ ...base, revn1: 81, revnChangedMs: 350, revnAfterPrevMs: 150 })).toBe('contentsave NO (none in 12000 ms); revn 80->81 changed +350 ms (between +150 and +350 ms); poll 200 ms; rollbacks 0')
    expect(signalText({ ...base, saves: 2, firstSaveMs: 9, revn1: 81, revnChangedMs: 350, revnAfterPrevMs: 150 })).toContain('(2 saves); revn 80->81 changed')
  })
})

describe('SRS-23 AC-3: waiting for a person', () => {
  it('SRS-23 AC-3: seen', async () => {
    const kit = await watching()
    kit.at(kit.clock.t + 1000, () => { kit.rev.n += 1 })
    const w = await waitForEdit(kit.ctx, { text: 'do it', detect: (r, b) => (r.revn !== b.revn ? 'changed' : false) })
    expect(w).toMatchObject({ seen: true, what: 'changed', revnPrev: 80, revnSeen: 81 })
    expect(w.seenAt - w.prevAt).toBe(TIMES.POLL_MS)
    expect(kit.ctx.say).toHaveBeenCalledWith('do it')
  })
  it('SRS-23 AC-3: not seen at waitMs, with a countdown', async () => {
    const kit = await watching()
    const w = await waitForEdit(kit.ctx, { text: 'do it', detect: () => false, waitMs: 12000 })
    expect(w).toEqual({ seen: false })
    expect(kit.ctx.say.mock.calls.length).toBeGreaterThanOrEqual(2)
    expect(kit.ctx.say.mock.calls[1][0]).toMatch(/do it\n\(waiting: \d+ s left\)/)
  })
  it('SRS-23 AC-3: stopped', async () => {
    const kit = await watching()
    kit.ctx.stopRequested = () => true
    expect(await waitForEdit(kit.ctx, { text: 't', detect: () => false })).toEqual({ seen: false, stopped: true })
  })
})

describe('SRS-23 AC-3: cleanup wrapper', () => {
  const drawn = (kit, made, name) => {
    const s = kit.fake.penpot.createRectangle()
    s.name = name
    made.shapes.push({ id: s.id, pageId: kit.fake.activePageId() })
  }
  it('SRS-23 AC-3: cleans up after a throw', async () => {
    const kit = makeKit()
    const out = await withMade(kit.ctx, async (made) => {
      drawn(kit, made, 'E2E-srs23-a')
      throw new Error('mid')
    })
    expect(out).toMatchObject({ ok: false })
    expect(out.detail).toBe('threw: mid | cleanup ok')
    expect(kit.liveShapes()).toEqual([])
  })
  it('SRS-23 AC-3: a cleanup problem turns ok into warn', async () => {
    const kit = makeKit()
    const out = await withMade(kit.ctx, async (made) => {
      drawn(kit, made, 'not a marker')
      return { ok: true, detail: 'd' }
    })
    expect(out.warn).toBe(true)
    expect(out.detail).toContain('CLEANUP FAILED: 1 shape left')
    expect(out.detail).toContain('name was changed')
    expect(kit.liveShapes()).toEqual(['not a marker'])
  })
  it('SRS-23 AC-3: a page not restored is a problem', async () => {
    const kit = makeKit({
      hooks: { reply: (type) => (type === SRS23_PROBE.CLEANUP ? { success: true, payload: { left: [], errors: [], swept: 0, pageId: 'elsewhere' } } : undefined) },
    })
    const out = await withMade(kit.ctx, async () => ({ ok: true, detail: 'd' }))
    expect(out.detail).toContain('NOT back on the starting page')
  })
  it('SRS-23 AC-3: restore functions run even when the body throws', async () => {
    const kit = makeKit()
    const restore = vi.fn(async () => { throw new Error('not restored') })
    const out = await withMade(kit.ctx, async (made) => {
      made.restore.push(restore)
      throw new Error('mid')
    })
    expect(restore).toHaveBeenCalled()
    expect(out.detail).toContain('CLEANUP FAILED: not restored')
  })
  it('SRS-23 AC-3: without the probes it is a skip', async () => {
    const kit = makeKit({ hooks: { reply: (type) => ({ success: false, message: `unknown command: ${type}` }) } })
    const body = vi.fn()
    expect(await withMade(kit.ctx, body)).toMatchObject({ skip: true })
    expect(body).not.toHaveBeenCalled()
  })
  it('SRS-23 AC-3: leftovers of an earlier run are removed first', async () => {
    const kit = makeKit()
    kit.fake.penpot.library.local.tokens.addSet({ name: 'E2E-srs23-set' })
    kit.fake.penpot.library.local.tokens.addSet({ name: 'mine' })
    const out = await withMade(kit.ctx, async () => ({ ok: true, detail: 'd' }))
    expect(out.detail).toBe('d | removed 1 leftovers of an earlier run | cleanup ok')
    expect(kit.fake.tokenSetsRaw.map((s) => s.name)).toEqual(['mine'])
  })
  it('SRS-23 AC-3: worst case decides', () => {
    expect(worst([{ line: 'a', ok: true }, { line: 'b', warn: true }])).toEqual({ warn: true, detail: 'a || b' })
    expect(worst([{ line: 'a', warn: true }, { line: 'b', manual: true }]).manual).toBe(true)
    expect(worst([{ line: 'a', manual: true }, { line: 'b', ok: false }]).ok).toBe(false)
    expect(worst([{ line: 'a', ok: true }])).toEqual({ ok: true, detail: 'a' })
  })
})

describe('SRS-23 AC-3: results are safe and say what was watched', () => {
  it('SRS-23 AC-3: everything between the first and last quote goes', () => {
    expect(redact('from the library "My "SECRET" Lib". Edit them there.')).toBe('from the library "...". Edit them there.')
    expect(redact('cut off "SECRET')).toBe('cut off "..."')
    expect(redact("can't read 'SECRET' now")).not.toContain('SECRET')
    expect(redact("it can't be done")).toBe("it can't be done")
  })
  it('SRS-23 AC-3: cleanup errors and thrown errors are redacted', async () => {
    const kit = makeKit({
      hooks: { reply: (type) => (type === SRS23_PROBE.CLEANUP ? { success: true, payload: { left: [], errors: ['page "SECRET PAGE" is locked'], swept: 0, pageId: 'x' } } : undefined) },
    })
    const out = await withMade(kit.ctx, async () => { throw new Error('library "SECRET LIB" failed') })
    expect(out.detail).toContain('threw: library "..." failed')
    expect(out.detail).toContain('page "..." is locked')
    expect(out.detail).not.toContain('SECRET')
  })
  it('SRS-23 AC-3: unchanged says for how long it was watched', async () => {
    const kit = await watching()
    const o = await observe(kit.ctx, async () => { save(kit, 400) })
    expect(signalText(o)).toContain('revn 80->80 unchanged for 2400 ms')
  })
  it('SRS-23 AC-3: marker shapes and pages of a crashed run are reported, not deleted', async () => {
    const kit = makeKit()
    kit.fake.penpot.createBoard().name = 'E2E-srs23-marker'
    kit.fake.penpot.createPage().name = 'E2E-srs23-page'
    let stale
    const out = await withMade(kit.ctx, async (_made, _origin, old) => { stale = old; return { ok: true, detail: 'd' } })
    expect(stale.shapes).toHaveLength(1)
    expect(out.detail).toContain('not deleted: 1 marker shape on this page (button "Clean up created shapes"), 1 marker page (delete by hand)')
    expect(kit.liveShapes()).toEqual(['E2E-srs23-marker'])
    expect(kit.fake.pages()).toHaveLength(3)
  })
})
