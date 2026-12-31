// SRS-25 AC-12: the trial steps of a move, run on the fake file. In Penpot they are run by hand (test build only).
import { describe, it, expect, afterEach, onTestFinished, vi } from 'vitest'
import { dispatchClientQuery } from '@/plugin/dispatch'
import { handleTrialsProbe } from '@/plugin/e2eTrialsProbe'
import { resetMove } from '@/plugin/moveHandlers'
import { createFakePenpot10 } from '@/plugin/api10/testing/fakePenpot10'
import { resetDsHomeStoreForTests, __setDsHomeTransport } from '@/stores/dsHomeStore'
import { $dsMove, checkLock, resetDsMoveStoreForTests } from '@/stores/dsMoveStore'
import { moveTrial, relocationTrial } from '../moveTrial'
import { relocationBuilt, setRelocationBuilt } from '@/utils/relocationSwitch'

// SRS-25 §9.4: built and switched off; on for these tests
setRelocationBuilt(true)

const timers = { setTimeout: (f, ms) => setTimeout(f, ms) }
const probe = (payload) => handleTrialsProbe(payload, globalThis.penpot, Date.now, timers)
const send = async (type, payload) => (type === 'E2E_TRIALS' ? probe(payload) : dispatchClientQuery(type, payload))
vi.mock('@/utils/pluginUtils.js', async (original) => ({ ...await original(), sendMessageToPlugin: (type, payload) => send(type, payload) }))

function file(name = 'E2E move flex') {
  const fake = createFakePenpot10({ realGrid: true })
  Object.defineProperty(fake.penpot.currentFile, 'name', { get: () => name })
  globalThis.penpot = fake.penpot
  __setDsHomeTransport((type, payload) => dispatchClientQuery(type, payload))
  return fake
}

afterEach(() => {
  resetDsMoveStoreForTests()
  resetDsHomeStoreForTests()
  resetMove()
  delete globalThis.penpot
})

describe('SRS-25 trial steps for a move', () => {
  it('AC-12: the fixture has 12 strays, and a move takes 10 and leaves the locked and the linked one', async () => {
    file()
    const made = await probe({ op: 'ds-move-fixture' })
    expect(made.payload.units).toBe(12)
    const out = await moveTrial()
    expect(out.left.sort()).toEqual(['links', 'locked'])
    expect(out.units.map((u) => u.outcome)).toEqual(Array(10).fill('fixed'))
    expect(out.longest.ms).toEqual(expect.any(Number))
    expect(Object.keys(out.before)).toEqual(expect.arrayContaining(['E2E move', 'Copies A', 'Copies B']))
    expect(out.after['E2E move'].length).toBeGreaterThan(out.before['E2E move'].length)
  })

  it('AC-12: with pages, the units of the screens on another page are left alone', async () => {
    file()
    expect((await probe({ op: 'ds-move-fixture', pages: true, plain: true })).payload.units).toBe(8)
    const out = await moveTrial()
    expect(out.left).toEqual(Array(5).fill('other-page'))
  })

  it('AC-13 (FR-5.16): ds-record leaves a copy and a lock, and the message appears', async () => {
    const fake = file()
    const { payload: { homeId } } = await probe({ op: 'ds-move-fixture' })
    const screen = fake.penpot.currentPage.root.children.find((c) => c.name === 'Screen plain')
    const unit = screen.children.find((c) => c.isComponentMainInstance() && !c.isVariantContainer())
    expect(homeId).not.toBe(screen.id)
    expect((await probe({ op: 'ds-record', unitId: unit.id })).success).toBe(true)
    await checkLock()
    expect($dsMove.get().notice.kind).toBe('interrupted')
  })

  it('AC-12: the trial turns relocation on for itself and puts the switch back', async () => {
    file()
    setRelocationBuilt(false)
    await probe({ op: 'ds-move-fixture' })
    const out = await moveTrial()
    expect(out.units.map((u) => u.outcome)).toEqual(Array(10).fill('fixed'))
    expect(relocationBuilt()).toBe(false)
    setRelocationBuilt(true)
  })

  it('nothing is made in a file whose name does not start with "E2E"', async () => {
    const fake = file('Home file')
    for (const op of ['ds-move-fixture', 'ds-record']) expect((await probe({ op })).success, op).toBe(false)
    expect(fake.calls.filter((c) => c.startsWith('set:') || c.startsWith('create'))).toEqual([])
  })

  it('AC-12: the trial moves nothing in a file whose name does not start with "E2E"', async () => {
    const fake = file('Home file')
    await expect(moveTrial()).rejects.toThrow('only on a file whose name starts with "E2E"')
    expect($dsMove.get().state).toBe('idle')
    expect(fake.calls.filter((c) => c.startsWith('set:') || c.startsWith('create') || c.startsWith('saveVersion'))).toEqual([])
  })
  it('ds-relocation leaves relocation on in the panel and the plugin, and off again; only on a test file', async () => {
    file()
    onTestFinished(() => setRelocationBuilt(true))
    setRelocationBuilt(false)
    expect(await relocationTrial()).toEqual({ on: true, notice: null })
    expect(relocationBuilt()).toBe(true)
    expect(await relocationTrial({ on: false })).toEqual({ on: false, notice: null })
    expect(relocationBuilt()).toBe(false)
    file('Kit')
    await expect(relocationTrial()).rejects.toThrow('only on a file whose name starts with "E2E"')
    expect(relocationBuilt()).toBe(false)
  })
  it('ds-relocation ends when another file is opened, and can be switched off on any file', async () => {
    file()
    onTestFinished(() => setRelocationBuilt(true))
    await relocationTrial()
    file('Customer file')
    window.dispatchEvent(new MessageEvent('message', { data: { type: 'FILE_CHANGE', payload: { event: 'filechange' } }, source: window.parent }))
    expect(relocationBuilt()).toBe(false)
    await vi.waitFor(async () => expect((await probe({ op: 'ds-move-switch', on: false })).payload.was).toBe(false))
    expect(await relocationTrial({ on: false })).toEqual({ on: false, notice: null })
  })
})
