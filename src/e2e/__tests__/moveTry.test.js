// SRS-36 section 5: the judge, the presets and the driver of the tries, on the fake file.
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import { dispatchClientQuery } from '@/plugin/dispatch'
import { handleTrialsProbe } from '@/plugin/e2eTrialsProbe'
import { resetMove } from '@/plugin/moveHandlers'
import { resetMoveLog } from '@/plugin/moveLog'
import { createFakePenpot10 } from '@/plugin/api10/testing/fakePenpot10'
import { resetDsHomeStoreForTests, __setDsHomeTransport } from '@/stores/dsHomeStore'
import { resetDsMoveStoreForTests } from '@/stores/dsMoveStore'
import { setRelocationBuilt } from '@/utils/relocationSwitch'
import { clearLog, moveDiag, startMoveLogSink } from '../moveDiag'
import { casesOf, judge, moveTry } from '../moveTry'

const timers = { setTimeout: (f, ms) => setTimeout(f, ms) }
const probe = (payload) => handleTrialsProbe(payload, globalThis.penpot, Date.now, timers)
const send = async (type, payload) => (type === 'E2E_TRIALS' ? probe(payload) : dispatchClientQuery(type, payload))
const options = []
vi.mock('@/utils/pluginUtils.js', async (original) => ({
  ...await original(),
  sendMessageToPlugin: (type, payload, o) => {
    options.push([payload?.op, o])
    return send(type, payload)
  },
}))

function file() {
  const fake = createFakePenpot10({ realGrid: true })
  Object.defineProperty(fake.penpot.currentFile, 'name', { get: () => 'E2E try' })
  fake.penpot.ui.sendMessage = (data) => window.dispatchEvent(new MessageEvent('message', { data }))
  globalThis.penpot = fake.penpot
  __setDsHomeTransport((type, payload) => dispatchClientQuery(type, payload))
  return fake
}

let stop
beforeEach(() => {
  vi.stubEnv('MODE', 'e2e')
  clearLog()
  sessionStorage.clear()
  options.length = 0
  stop = startMoveLogSink()
})
afterEach(() => {
  stop()
  vi.unstubAllEnvs()
  setRelocationBuilt(false)
  resetDsMoveStoreForTests()
  resetDsHomeStoreForTests()
  resetMove()
  resetMoveLog()
  delete globalThis.penpot
})

// the D-A case of part 6.9: Badge / New is drawn one column too far right, with the cell it had
const row = (id, name, x, y, cell, extra = {}) => ({ id, name, p: 'screen', i: 0, x, y, w: 120, h: 40, cell, ...extra })
const cell = (r, c) => ({ row: r, column: c })
const rest = { children: [row('s', 'Avatar / Small', 1500, 0, cell(1, 1)), row('b', 'Badge / New', 1500, 150, cell(2, 1))] }
const home = { id: 'home', x: -800, y: 0, w: 600, h: 600 }
const moved = { ...row('s', 'Avatar / Small', -780, 20, null), p: 'home' }
const good = {
  children: [row('copy', 'Avatar / Small', 1500, 0, cell(1, 1)), rest.children[1]], home, homeChildren: [moved],
}
const verdict = (over = {}) => judge({ first: rest, before: rest, after: good, moved: ['s'], units: [{ outcome: 'fixed' }], states: ['done'], ...over })

describe('SRS-36 T-9: the judge', () => {
  it('passes when all is as before and the main is inside the home', () => {
    expect(verdict()).toMatchObject({ p0: true, p1: true, p2: true, p3: true, pass: true, void: false, shifted: [] })
  })

  it('fails on a neighbour 300 px off with the same cell', () => {
    const out = verdict({ after: { ...good, children: [good.children[0], { ...rest.children[1], x: 1800 }] } })
    expect(out).toMatchObject({ p2: false, pass: false })
    expect(out.shifted).toEqual([{ name: 'Badge / New', from: expect.objectContaining({ x: 1500 }), to: [expect.objectContaining({ x: 1800 })] }])
  })

  it('fails on a main outside the home, on a changed order and on a unit that is not fixed', () => {
    expect(verdict({ after: { ...good, homeChildren: [{ ...moved, x: 700 }] } })).toMatchObject({ p3: false, pass: false, outside: ['s'] })
    expect(verdict({ after: { ...good, children: [{ ...good.children[0], i: 1 }, rest.children[1]] } })).toMatchObject({ p2: false })
    expect(verdict({ units: [{ outcome: 'unknown' }] })).toMatchObject({ p1: false, pass: false })
  })

  it('a screen that was touched before is void', () => {
    const dirty = { children: [rest.children[0], { ...rest.children[1], x: 1800 }] }
    expect(verdict({ before: dirty })).toMatchObject({ p0: false, void: true, pass: false })
  })
})

describe('SRS-36 T-9: the presets', () => {
  const count = (set, test) => casesOf(set).filter(test).length

  it('give the cases of the plan, one screen each', () => {
    expect(casesOf('each')).toHaveLength(8)
    expect(casesOf('shapes')).toHaveLength(16)
    expect(casesOf('orders')).toHaveLength(30)
    for (const shape of ['g22', 'g22full', 'gspan', 'g33']) expect(count('orders', (c) => c.shape === shape && Array.isArray(c.order))).toBe(6)
    expect(casesOf('orders').slice(24).map((c) => c.shape)).toEqual(['flexfill', 'flexfill', 'flextext', 'flextext', 'plain', 'plain'])
    expect(new Set(casesOf('orders').map((c) => c.screen)).size).toBe(30)
    expect(() => casesOf('other')).toThrow('set must be one of')
  })
})

describe('SRS-36 T-9: the driver', () => {
  const step = (step, args) => moveTry({ step, ...args })

  it('moves the cases of a part of a preset and replies one row each', async () => {
    file()
    const built = await step('fixture', { set: 'shapes' })
    expect(built.screens).toHaveLength(16)
    const out = await step('run', { set: 'shapes', v: {}, from: 14, to: 15 })
    expect(out.cases).toHaveLength(1)
    const [row1] = out.cases
    expect(row1).toMatchObject({ screen: 'S15', shape: 'plain', p0: true, p1: true })
    expect(row1.units.map((u) => u.name)).toEqual(['S15 / a', 'S15 / b'])
    expect(row1.units[0].waits.map((w) => w.k)).toEqual([1, 2])
    const after = await step('state', { screen: 'S15' })
    expect(after.reading.homeChildren.map((c) => c.name)).toEqual(expect.arrayContaining(['S15 / a', 'S15 / b']))
    await expect(step('run', { set: 'shapes', v: { kick: 'seat' } })).rejects.toThrow('unknown variant')
  }, 20000)

  it('runs one unit per round with a reading after each, and every order of a grid', async () => {
    // the screens are built without a layout of the fake: it runs once before they are first read
    const built = async (set) => {
      const fake = file()
      await step('fixture', { set })
      fake.layout()
    }
    await built('each')
    const [each] = (await step('run', { set: 'each', to: 1 })).cases
    expect(each.rounds.map((r) => r.names)).toEqual([['S01 / a'], ['S01 / b'], ['S01 / c']])
    expect(each).toMatchObject({ pass: true, atRest: expect.any(Array) })
    resetDsMoveStoreForTests()
    await built('orders')
    const { cases } = await step('run', { set: 'orders', to: 24 })
    expect(cases.filter((c) => !c.pass).map((c) => [c.screen, c.shape, c.order.join(''), c.shifted, c.outside])).toEqual([])
    expect(cases.at(-1).rounds.map((r) => r.names[0])).toEqual(['S24 / c', 'S24 / b', 'S24 / a'])
  }, 120000)

  it('mend takes what it needs from the log that is kept', async () => {
    file()
    await step('fixture', { set: 'shapes' })
    await moveDiag({ step: 'run', mode: 'places', rounds: [['S01 / a']] })
    const out = await step('mend', { kicks: ['wait'] })
    expect(out.needed).toMatchObject({ box: { w: 120, h: 40 }, cell: { row: 1, column: 1 }, index: expect.any(Number), copyId: expect.any(String) })
    expect(out.steps.map((s) => s.kick)).toEqual(['wait'])
  }, 20000)

  it('a second run while a log is kept is refused', async () => {
    file()
    await step('fixture', { set: 'shapes' })
    sessionStorage.setItem('e2e-move-run', '1')
    await expect(step('run', { set: 'shapes', from: 14 })).rejects.toThrow('a log is kept')
  })

  it('away takes one unit through the ladder, mend needs a kept log', async () => {
    file()
    await step('fixture', { set: 'shapes' })
    await expect(step('mend', {})).rejects.toThrow('no log')
    const out = await step('away', { unit: 'S15 / a' })
    expect(out.steps.length).toBeGreaterThan(0)
    expect(out.run.units).toHaveLength(1)
  }, 20000)

  it('waits longer for the fixture and the save', async () => {
    file()
    await step('fixture', { set: 'shapes' })
    await step('save', { n: 1 })
    const slow = options.filter(([, o]) => o).map(([op, o]) => [op, o.timeoutMs])
    expect(slow).toEqual([['ds-move-fixture', 150000], ['ds-move-save', 150000]])
  })

  it('refuses a step it does not have', async () => {
    await expect(step('other')).rejects.toThrow('step must be one of')
  })
})
