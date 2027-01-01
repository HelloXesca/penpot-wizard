// SRS-25 section 7.3: the panel's side of the log of a move, on the fake file.
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import { dispatchClientQuery } from '@/plugin/dispatch'
import { handleTrialsProbe } from '@/plugin/e2eTrialsProbe'
import { resetMove } from '@/plugin/moveHandlers'
import { resetMoveLog } from '@/plugin/moveLog'
import { createFakePenpot10 } from '@/plugin/api10/testing/fakePenpot10'
import { resetDsHomeStoreForTests, __setDsHomeTransport } from '@/stores/dsHomeStore'
import { resetDsMoveStoreForTests } from '@/stores/dsMoveStore'
import { setRelocationBuilt } from '@/utils/relocationSwitch'
import { clearLog, moveDiag, readLog, startMoveLogSink } from '../moveDiag'

const timers = { setTimeout: (f, ms) => setTimeout(f, ms) }
const probe = (payload) => handleTrialsProbe(payload, globalThis.penpot, Date.now, timers)
const send = async (type, payload) => (type === 'E2E_TRIALS' ? probe(payload) : dispatchClientQuery(type, payload))
vi.mock('@/utils/pluginUtils.js', async (original) => ({ ...await original(), sendMessageToPlugin: (type, payload) => send(type, payload) }))

const message = (data) => window.dispatchEvent(new MessageEvent('message', { data }))
const entry = (payload) => message({ type: 'E2E_MOVE_LOG', payload })

function file(name = 'E2E diag') {
  const fake = createFakePenpot10({ realGrid: true })
  Object.defineProperty(fake.penpot.currentFile, 'name', { get: () => name })
  // the plugin's messages reach the panel's window
  fake.penpot.ui.sendMessage = message
  globalThis.penpot = fake.penpot
  __setDsHomeTransport((type, payload) => dispatchClientQuery(type, payload))
  return fake
}

let stop
beforeEach(() => {
  vi.stubEnv('MODE', 'e2e')
  clearLog()
  stop = startMoveLogSink()
})
afterEach(() => {
  stop()
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  setRelocationBuilt(false)
  resetDsMoveStoreForTests()
  resetDsHomeStoreForTests()
  resetMove()
  resetMoveLog()
  delete globalThis.penpot
})

describe('SRS-25 section 7.3: the log in the panel', () => {
  it('keeps the entries in order, also for a panel that opens again', () => {
    entry({ n: 1 })
    message({ type: 'OTHER', payload: { n: 0 } })
    stop()
    entry({ n: 0 })
    stop = startMoveLogSink()
    entry({ n: 2 })
    expect(readLog()).toEqual([{ n: 1 }, { n: 2 }])
  })

  it('a full storage is said, and nothing more is kept', () => {
    const kept = new Map()
    let room = 1
    vi.stubGlobal('sessionStorage', {
      get length() { return kept.size },
      key: (i) => [...kept.keys()][i],
      getItem: (k) => kept.get(k) ?? null,
      removeItem: (k) => kept.delete(k),
      setItem: (k, v) => {
        if (!k.endsWith(':full') && !room) throw new DOMException('full', 'QuotaExceededError')
        room = 0
        kept.set(k, v)
      },
    })
    entry({ n: 1 })
    entry({ n: 2 })
    room = 1
    entry({ n: 3 })
    expect(readLog()).toEqual([{ n: 1 }])
    expect(sessionStorage.getItem('e2e-move-log:full')).toBe('1')
  })

  it('posts the signal for the tester when an entry asks for it', () => {
    const post = vi.spyOn(window.parent, 'postMessage').mockImplementation(() => {})
    entry({ n: 1 })
    expect(post).not.toHaveBeenCalled()
    entry({ n: 2, signal: true })
    expect(post).toHaveBeenCalledWith({ type: 'E2E_MOVE_NOW' }, '*')
  })

  it('LOG-1: rounds move the named unit first, then the others', async () => {
    file()
    await probe({ op: 'ds-move-fixture' })
    const out = await moveDiag({ step: 'run', mode: 'places', rounds: [['Badge / New'], null] })
    expect(out.rounds.map((r) => r.units.length)).toEqual([1, 9])
    expect(out.rounds.flatMap((r) => r.units).map((u) => u.outcome)).toEqual(Array(10).fill('fixed'))
    expect(out.log[0]).toMatchObject({ at: 'before', name: 'Badge / New' })
    // two waits a unit, and one more for each of the three in a grid
    expect(out.log.filter((e) => e.at === 'wait')).toHaveLength(23)
    expect(out.full).toBe(false)
  })

  it('LOG-4: after a reload it says what the record held, where the copy stood and what was chosen', async () => {
    const fake = file()
    await probe({ op: 'ds-move-fixture' })
    const screen = fake.penpot.currentPage.root.children.find((c) => c.name === 'Screen plain')
    const unit = screen.children.find((c) => c.isComponentMainInstance() && !c.isVariantContainer())
    const { payload: { copyId } } = await probe({ op: 'ds-record', unitId: unit.id })
    const out = await moveDiag({ step: 'after-reload' })
    const reload = out.log.at(-1)
    expect(reload).toMatchObject({ at: 'reload', action: 'ask', copy: { id: copyId, p: screen.id, page: 'E2E move' } })
    expect(JSON.parse(reload.record).units[0].copy).toBe(copyId)
    expect(reload.state1.record).toBe(reload.record)
  })

  it('run is refused while a log is kept or a run did not end, until clear', async () => {
    const fake = file()
    await probe({ op: 'ds-move-fixture' })
    // as after a reload in the middle of a run: the marker stayed
    sessionStorage.setItem('e2e-move-run', '1')
    fake.calls.length = 0
    await expect(moveDiag({ step: 'run' })).rejects.toThrow("send step 'clear'")
    await moveDiag({ step: 'clear' })
    entry({ n: 1 })
    await expect(moveDiag({ step: 'run' })).rejects.toThrow("send step 'clear'")
    expect(readLog()).toEqual([{ n: 1 }])
    expect(fake.calls.filter((c) => c.startsWith('set:') || c.startsWith('saveVersion'))).toEqual([])
    await moveDiag({ step: 'clear' })
    await moveDiag({ step: 'run' })
    expect(sessionStorage.getItem('e2e-move-run')).toBeNull()
  })

  it('LOG-4: without a record the layers of the last entry are looked for, else it says they were not', async () => {
    const fake = file()
    await probe({ op: 'ds-move-fixture' })
    const bare = await moveDiag({ step: 'after-reload' })
    expect(bare.entry).toMatchObject({ record: null, copy: 'not looked for', layers: { main: 'not looked for' } })
    clearLog()
    const screen = fake.penpot.currentPage.root.children.find((c) => c.name === 'Screen plain')
    const unit = screen.children.find((c) => c.isComponentMainInstance())
    const box = { x: unit.x, y: unit.y, w: unit.width, h: unit.height }
    entry({ at: 'before', n: 1, u: unit.id, name: 'Card', main: { id: unit.id, p: screen.id, cell: null, ...box }, copy: null, parent: { id: screen.id }, home: null })
    entry({ at: 'written', n: 1, u: unit.id, main: { id: unit.id }, copy: { id: 'gone' }, parent: { id: screen.id }, home: null })
    entry({ at: 'wait', n: 1, u: unit.id, k: 1 })
    const out = await moveDiag({ step: 'after-reload' })
    expect(out.entry).toMatchObject({
      copy: null,
      layers: { main: { id: unit.id, page: 'E2E move' }, home: 'not looked for' },
      browser: { last: { at: 'wait' }, unit: unit.id, copyId: 'gone', box, parent: screen.id, cell: null },
    })
  })

  it('LOG-4: the entry of a reload is in the reply also when the storage is full', async () => {
    file()
    sessionStorage.setItem('e2e-move-log:full', '1')
    const out = await moveDiag({ step: 'after-reload' })
    expect(out.entry.at).toBe('reload')
    expect(out).toMatchObject({ log: [], full: true })
  })

  it('nothing runs on a file whose name does not start with "E2E"', async () => {
    const fake = file('Home file')
    for (const step of ['run', 'after-reload']) {
      await expect(moveDiag({ step })).rejects.toThrow('only on a file whose name starts with "E2E"')
    }
    expect((await probe({ op: 'ds-move-log', mode: 'late' })).success).toBe(false)
    expect((await probe({ op: 'ds-move-state' })).success).toBe(false)
    expect(fake.calls.filter((c) => c.startsWith('set:') || c.startsWith('create'))).toEqual([])
  })
})
