import { describe, it, expect, afterEach } from 'vitest'
import { makeKit } from './srs23TestKit.js'
import { libraryChecks, REPORT_KEY } from '../srs23Library.js'

const saved = globalThis.penpot
afterEach(() => { globalThis.penpot = saved })

const report = (kit) => JSON.parse(kit.storage.getItem(REPORT_KEY))
const fixture = (kit) => {
  const c = kit.fake.penpot.library.local.createColor()
  c.name = 'E2E-srs23-colour'
  c.color = '#000000'
}
const nothingLeft = (kit) => {
  expect(kit.liveShapes()).toEqual([])
  expect(kit.fake.components().filter((c) => !c.deleted)).toEqual([])
  expect(kit.fake.tokenSetsRaw).toEqual([])
}
const scripts = (kit) => kit.payloads.filter((x) => x.type === 'SCRIPT_RUN').map((x) => x.payload.source)

describe('SRS-23 AC-17: library writer', () => {
  it('SRS-23 AC-17: six reported steps, finished, nothing left, colour back', async () => {
    const kit = makeKit()
    fixture(kit)
    const out = await libraryChecks.writer(kit.ctx)
    expect(out.ok, out.detail).toBe(true)
    expect(out.detail).toContain('6 steps: add ok, rename ok, note ok, colour ok, token ok, remove ok')
    const r = report(kit)
    expect(r.steps.map((s) => s.name)).toEqual(['add', 'rename', 'note', 'colour', 'token', 'remove'])
    expect(r.steps.every((s) => s.sentAt !== undefined && s.doneAt !== undefined && s.ok)).toBe(true)
    expect(r.finishedAt).toBeGreaterThan(r.steps.at(-1).doneAt)
    expect(scripts(kit)).toHaveLength(8) // warm-up, six steps and the token set
    nothingLeft(kit)
    expect(kit.fake.colorsRaw[0].color).toBe('#000000')
  })
  it('SRS-23 AC-17: without the fixture colour the colour step is skipped', async () => {
    const kit = makeKit()
    const out = await libraryChecks.writer(kit.ctx)
    expect(out.warn, out.detail).toBe(true)
    expect(out.detail).toContain('colour skipped (needs a library colour')
    nothingLeft(kit)
  })
  it('SRS-23 AC-17: tokens that cannot be edited skip the token step', async () => {
    const kit = makeKit({ fakeOptions: { tokensEditable: false } })
    fixture(kit)
    const out = await libraryChecks.writer(kit.ctx)
    expect(out.warn, out.detail).toBe(true)
    expect(out.detail).toContain('token skipped (tokens cannot be edited here)')
    nothingLeft(kit)
  })
  it('SRS-23 AC-17: a failing step stops the rest and still cleans up', async () => {
    let n = 0
    const kit = makeKit({ hooks: { reply: (type) => (type === 'SCRIPT_RUN' && ++n === 5 ? { success: false, message: 'broke', payload: { error: 'broke' } } : undefined) } })
    fixture(kit)
    const out = await libraryChecks.writer(kit.ctx)
    expect(out.ok, out.detail).toBe(false)
    expect(report(kit).steps.map((s) => s.name)).toEqual(['add', 'rename', 'note'])
    expect(report(kit).finishedAt).toBeDefined()
    nothingLeft(kit)
    expect(kit.fake.colorsRaw[0].color).toBe('#000000')
  })
})

/** The other tab and Penpot's sync: a writer report, and the library changing here `lag` ms after it. */
function otherTab(kit, { lag = 900, hide = [], silent = false, run = 'new', saved = true, removeWait = 30000, connected }) {
  const tokens = { sets: [] }
  const lib = connected
  lib.tokens = tokens
  let c = null
  const apply = {
    add: () => {
      c = { id: 'c1', name: 'E2E-srs23-target', path: '', annotation: null, isVariant: () => false }
      lib.components.push(c)
      tokens.sets.push({ id: 's1', name: 'E2E-srs23-set', tokens: [{ name: 'e2e.srs23.token', value: '1' }] })
    },
    rename: () => { c.name = 'E2E-srs23-target-renamed' },
    note: () => { c.annotation = 'E2E-srs23-note' },
    colour: () => { lib.colors[0].color = '#12AB34' },
    token: () => { tokens.sets[0].tokens[0].value = '2' },
    remove: () => {
      lib.components.length = 0
      tokens.sets.length = 0
      lib.colors[0].color = '#000000'
    },
  }
  const r = { run, startedAt: 0, steps: [] }
  const write = () => { if (!silent) kit.storage.setItem(REPORT_KEY, JSON.stringify(r)) }
  let t = 2000
  for (const name of Object.keys(apply)) {
    const step = { name, saved, ...(name === 'colour' ? { value: '#12AB34' } : {}) }
    if (name === 'remove') t += removeWait
    kit.at(t, () => { step.sentAt = kit.clock.t; r.steps.push(step); write() })
    kit.at(t + 500, () => { step.doneAt = kit.clock.t; step.ok = true; write() })
    if (!hide.includes(name)) kit.at(t + 500 + lag, apply[name])
    t += 4000
  }
  kit.at(t, () => { r.finishedAt = kit.clock.t; write() })
}

const library = () => ({
  id: 'lib-1', name: 'Test library', components: [], colors: [{ id: 'k1', name: 'E2E-srs23-colour', color: '#000000' }], typographies: [], tokens: { sets: [] },
})
const watching = (options = {}) => {
  const connected = library()
  const kit = makeKit({ fakeOptions: { connected: [connected] } })
  otherTab(kit, { ...options, connected })
  return kit
}

describe('SRS-23 AC-17: library watch', () => {
  it('SRS-23 AC-17: every step seen, with delays', async () => {
    const kit = watching()
    const out = await libraryChecks.watcher(kit.ctx)
    expect(out.ok, out.detail).toBe(true)
    expect(out.detail.match(/: seen \+\d+ ms after it was sent, \+\d+ ms after it was saved/g)).toHaveLength(6)
    expect(out.detail).toContain('libraries 1; poll median 300 ms, largest 300 ms (set 300 ms); no reload')
    expect(out.detail).toContain('| nothing created')
  })
  it('SRS-23 AC-17: a change that never shows is NOT SEEN', async () => {
    const out = await libraryChecks.watcher(watching({ hide: ['rename'] }).ctx)
    expect(out.warn, out.detail).toBe(true)
    expect(out.detail).toContain('rename: NOT SEEN in 30000 ms after it was saved')
  })
  it('SRS-23 AC-17: no writer report is NOT DONE, never ok', async () => {
    const kit = makeKit({ fakeOptions: { connected: [library()] } })
    const out = await libraryChecks.watcher(kit.ctx)
    expect(out.manual).toBe(true)
    expect(out.ok).toBeUndefined()
    expect(out.detail).toContain('NOT DONE: the writer did not start')
  })
  it('SRS-23 AC-17: changes without a report warn', async () => {
    const out = await libraryChecks.watcher(watching({ silent: true }).ctx)
    expect(out.warn, out.detail).toBe(true)
    expect(out.detail).toContain('delay not measured')
  })
  it('SRS-23 AC-17: the report of an old run is ignored', async () => {
    const kit = makeKit({ fakeOptions: { connected: [library()] } })
    kit.storage.setItem(REPORT_KEY, JSON.stringify({ run: 'old', steps: [{ name: 'add', sentAt: 0, doneAt: 1, ok: true }], finishedAt: 2 }))
    const out = await libraryChecks.watcher(kit.ctx)
    expect(out.manual, out.detail).toBe(true)
  })
  it('SRS-23 AC-17: no library, or stale markers, is manual', async () => {
    expect((await libraryChecks.watcher(makeKit().ctx)).manual).toBe(true)
    const stale = library()
    stale.components.push({ id: 'c0', name: 'E2E-srs23-target', isVariant: () => false })
    const out = await libraryChecks.watcher(makeKit({ fakeOptions: { connected: [stale] } }).ctx)
    expect(out.manual).toBe(true)
    expect(out.detail).toContain('leftovers of an earlier run')
  })
})

describe('SRS-23 AC-17: the watch gets its full time', () => {
  it('SRS-23 AC-17: the writer waits 30 s before removing', async () => {
    const kit = makeKit()
    fixture(kit)
    await libraryChecks.writer(kit.ctx)
    const steps = report(kit).steps
    const remove = steps.find((s) => s.name === 'remove')
    for (const s of steps.filter((x) => x.name !== 'remove')) expect(remove.sentAt - s.doneAt, s.name).toBeGreaterThanOrEqual(30000)
    expect(steps.every((s) => s.saved)).toBe(true)
  })
  it('SRS-23 AC-17: updates that come late are still seen', async () => {
    const out = await libraryChecks.watcher(watching({ lag: 25000 }).ctx)
    expect(out.ok, out.detail).toBe(true)
    expect(out.detail.match(/: seen \+/g)).toHaveLength(6)
  })
  it('SRS-23 AC-17: updates merged into one are still seen', async () => {
    const connected = library()
    const kit = makeKit({ fakeOptions: { connected: [connected] } })
    otherTab(kit, { connected, hide: ['add', 'rename', 'note', 'colour', 'token'] })
    kit.at(30000, () => {
      connected.components.push({ id: 'c1', name: 'E2E-srs23-target-renamed', path: '', annotation: 'E2E-srs23-note', isVariant: () => false })
      connected.colors[0].color = '#12AB34'
      connected.tokens.sets.push({ id: 's1', name: 'E2E-srs23-set', tokens: [{ name: 'e2e.srs23.token', value: '2' }] })
    })
    const out = await libraryChecks.watcher(kit.ctx)
    expect(out.ok, out.detail).toBe(true)
  })
  it('SRS-23 AC-17: a value replaced early is not called a 30 s watch', async () => {
    const out = await libraryChecks.watcher(watching({ hide: ['token'], removeWait: 0 }).ctx)
    expect(out.warn, out.detail).toBe(true)
    expect(out.detail).toMatch(/token: NOT SEEN in \d{4} ms after it was saved, then the writer replaced the value: less than the 30000 ms watch/)
    expect(out.detail).not.toContain('token: NOT SEEN in 30000')
  })
  it('SRS-23 AC-17: a throttled tab says how far apart the polls were', async () => {
    const kit = watching()
    const sleep = kit.ctx.sleep
    let slowed = false
    kit.ctx.sleep = (ms) => {
      if (slowed) return sleep(ms)
      slowed = true
      return sleep(1000)
    }
    const out = await libraryChecks.watcher(kit.ctx)
    expect(out.detail).toContain('largest 1000 ms (set 300 ms)')
  })
  it('SRS-23 AC-17: an unconfirmed save is said by the watcher', async () => {
    const out = await libraryChecks.watcher(watching({ saved: false, hide: ['note'] }).ctx)
    expect(out.detail).toContain('after the script ended (save not confirmed)')
    expect(out.detail).not.toContain('after it was saved')
    expect(out.detail).toContain('note: NOT SEEN in 30000 ms after the script ended (save not confirmed)')
  })
  it('SRS-23 AC-17: an unconfirmed save is said by the writer', async () => {
    const kit = makeKit()
    const run = kit.ctx.run
    kit.ctx.run = async (...args) => ({ ...(await run(...args)), saved: 'timeout' })
    const out = await libraryChecks.writer(kit.ctx)
    expect(out.detail).toContain('add ok (save not confirmed)')
    expect(report(kit).steps[0]).toMatchObject({ saved: false })
    nothingLeft(kit)
  })
  it('SRS-23 AC-17: a script error that names a library is redacted', async () => {
    const kit = makeKit()
    const run = kit.ctx.run
    kit.ctx.run = async (code, opts) => (code.includes('createComponent') ? { success: false, error: { type: 'Error', message: 'library "SECRET LIB" refused' } } : run(code, opts))
    const out = await libraryChecks.writer(kit.ctx)
    expect(out.ok).toBe(false)
    expect(out.detail).toContain('library "..." refused')
    expect(JSON.stringify([out, report(kit)])).not.toContain('SECRET')
  })
})

describe('SRS-23 AC-17: library lists that cannot be read', () => {
  it('SRS-23 AC-17: library lists that cannot be read are an error, not "connect the library"', async () => {
    const reply = (type, payload) => (payload?.lists
      ? { success: true, payload: { t: 0, ms: 1, hash: '', rows: [{ source: 'file', part: 'lists', count: null, ms: 1, hash: '', error: 'offline' }] } }
      : undefined)
    const library = { id: 'lib-1', name: 'L', components: [], colors: [], typographies: [], tokens: { sets: [] } }
    const out = await libraryChecks.watcher(makeKit({ fakeOptions: { connected: [library] }, hooks: { reply } }).ctx)
    expect(out.ok, out.detail).toBe(false)
    expect(out.detail).toContain('library lists not read: offline')
    expect(out.manual).toBeUndefined()
  })
})
