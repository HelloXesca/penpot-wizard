// SRS-25 section 7.3: the log of a move in a test build. LOG-1 to LOG-3, the arm of a try and LOG-5 (no effect).
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import { dispatchClientQuery } from '../dispatch.js'
import { ClientQueryType as T } from '../../types/types.js'
import { resetTurnState } from '../api10/turnState.js'
import { resetTouched } from '../api10/touched.js'
import { createFakePenpot10 } from '../api10/testing/fakePenpot10.js'
import { handleTrialsProbe } from '../e2eTrialsProbe.js'
import { resetMove } from '../moveHandlers.js'
import { runCheckedWrites } from '../checkedWrite.js'
import { configureMoveLog, logged, resetMoveLog } from '../moveLog.js'
import { moveFile } from './moveFixtures.js'
import { setRelocationBuilt } from '../../utils/relocationSwitch.js'

// SRS-25 §9.4: built and switched off; on for these tests
setRelocationBuilt(true)

beforeEach(() => { resetMove(); resetTurnState(); resetTouched(); resetMoveLog() })
afterEach(() => {
  delete globalThis.penpot
  resetMoveLog()
  vi.unstubAllEnvs()
  vi.useRealTimers()
})

/** A fake file with a home and two mains in a flex screen; `later` holds the timers the log asked for. */
function scene(config) {
  const s = moveFile()
  const screenId = s.screen('flex')
  const a = s.main(screenId, 'Button / Primary')
  const b = s.main(screenId, 'Button / Ghost')
  const later = []
  if (config) {
    vi.stubEnv('MODE', 'e2e')
    configureMoveLog({ setTimeout: (f, ms) => later.push({ f, ms }), ...config })
  }
  const send = (type, payload = {}) => dispatchClientQuery(type, { fromPanel: true, ...payload })
  const start = async () => (await send(T.MOVE_BEGIN, { label: 'before', units: [a, b].map((id) => ({ id, homeId: s.home })) })).payload.runId
  const move = (runId, id = a) => send(T.MOVE_UNIT, { runId, target: { id, type: 'layer' }, expects: s.expectsOf(id) })
  const entries = () => s.f.messages.filter((m) => m.type === 'E2E_MOVE_LOG').map((m) => m.payload)
  return { ...s, screenId, a, b, later, start, move, entries }
}
const at = (entries, name) => entries.filter((e) => e.at === name)

describe('SRS-25 LOG-5: the log changes nothing', () => {
  it('LOG-5: off gives back the very same kind and wait', () => {
    const kind = {}
    const wait = () => {}
    const [k, w] = logged(kind, wait, {}, { id: 'x' }, {})
    expect(k).toBe(kind)
    expect(w).toBe(wait)
  })

  it('LOG-5: the steps, the made object, the waits and the answer are those without the log', async () => {
    const s = scene()
    vi.useFakeTimers()
    const run = async (mode) => {
      const steps = []
      const mades = new Set()
      const kind = {
        read: () => (steps.push('read'), { name: 'Primary', path: 'Button' }),
        same: () => (steps.push('same'), true),
        write: (t, pp, args, expects, made) => { steps.push('write'); mades.add(made) },
        wrote: (t, pp, args, expects, before, made) => (steps.push('wrote'), mades.add(made), true),
        settle: (t, pp, args, expects, made) => (steps.push('settle'), mades.add(made), 'fixed'),
        restore: () => true,
      }
      const wait = async () => { steps.push('wait'); return 'ok' }
      configureMoveLog({ mode, setTimeout: (f, ms) => setTimeout(f, ms) })
      const [k, w] = logged(kind, wait, s.f.penpot, { id: s.a }, { homeId: s.home })
      // resolves although the clock does not move: the late reads are not awaited
      const out = await runCheckedWrites(s.f.penpot, k, { targets: [{ id: s.a }], expects: [{ homeId: s.home }], args: {} }, { wait: w })
      return { steps, mades: mades.size, out }
    }
    const plain = await run('off')
    expect(plain.steps).toEqual(['read', 'same', 'write', 'wrote', 'wait', 'settle', 'wait'])
    expect(plain.mades).toBe(1)
    for (const mode of ['waits', 'places', 'late']) expect(await run(mode), mode).toEqual(plain)
  })

  it('LOG-5: a whole run writes the same and ends the same with every read of the log', async () => {
    const timers = { setTimeout: (f, ms) => setTimeout(f, ms) }
    const run = async (mode) => {
      resetMove()
      resetTouched()
      const fake = createFakePenpot10({ realGrid: true })
      Object.defineProperty(fake.penpot.currentFile, 'name', { get: () => 'E2E diag' })
      globalThis.penpot = fake.penpot
      vi.stubEnv('MODE', mode === 'off' ? 'test' : 'e2e')
      const later = []
      configureMoveLog({ mode, setTimeout: (f) => later.push(f) })
      const probe = async (payload) => (await handleTrialsProbe(payload, fake.penpot, () => 0, timers)).payload
      const { homeId, pageId } = await probe({ op: 'ds-move-fixture' })
      const page = fake.penpot.currentPage
      const screen = page.root.children.find((c) => c.name === 'Screen grid')
      const send = (type, payload) => dispatchClientQuery(type, { fromPanel: true, ...payload })
      const mains = [...screen.children].map((c) => c.id)
      const { runId } = (await send(T.MOVE_BEGIN, { label: 'before', units: mains.map((id) => ({ id, homeId })) })).payload
      fake.calls.length = 0
      const outs = []
      for (const id of mains) {
        const state = (await send(T.READ_DS, { part: 'units', ids: [id], homeIds: [], from: 0 })).payload.units[0]
        outs.push((await send(T.MOVE_UNIT, { runId, target: { id, type: 'layer' }, expects: { ...state, homeId, mates: [] } })).payload)
      }
      later.forEach((f) => f())
      const boxes = []
      for (const p of (await probe({ op: 'pages' })).pages) boxes.push((await probe({ op: 'ds-measure', pageId: p.id })).boxes)
      const record = JSON.parse(fake.penpot.currentFile.getSharedPluginData('penpot-ai-wizard', 'ds.move')).units // without the ids of time
      const logs = fake.messages.filter((m) => m.type === 'E2E_MOVE_LOG').length
      return { logs, rest: { calls: fake.calls, outs, boxes, record, open: fake.penpot.currentPage.id === pageId } }
    }
    const plain = await run('off')
    const late = await run('late')
    expect(plain.logs).toBe(0)
    expect(late.logs).toBeGreaterThan(0)
    expect(plain.rest.outs.map((o) => o.fixed?.length)).toEqual([1, 1, 1])
    expect(late.rest).toEqual(plain.rest)
  })
})

describe('SRS-25 LOG-1 to LOG-3: what is recorded', () => {
  it('LOG-1: places before the write, after it, after each wait and later, also with another page open', async () => {
    const s = scene({ mode: 'late' })
    await s.move(await s.start())
    expect(s.later.map((t) => t.ms)).toEqual([100, 500, 2000])
    s.f.setActivePage(s.p2.id)
    s.later.forEach((t) => t.f())
    const seen = s.entries().filter((e) => 'main' in e)
    expect(seen.map((e) => e.at)).toEqual(['before', 'written', 'wait1', 'wait2', 'late', 'late', 'late'])
    for (const e of seen) {
      expect(e.main).toMatchObject({ id: s.a, w: 120, h: 40 })
      expect(e.ms).toEqual(expect.any(Number))
      expect(e.u).toBe(s.a)
      expect(e.name).toBe('Button / Primary')
    }
    for (const e of seen.slice(1)) {
      expect(e.copy.p).toBe(s.screenId)
      expect(e.parent.id).toBe(s.screenId)
      expect(e.others.map((o) => o.id)).toEqual([s.b])
      expect(e.home.id).toBe(s.home)
    }
    expect(seen.at(-1)).toMatchObject({ after: 2000, page: s.p2.id, main: { p: s.home } })
  })

  it('LOG-2: the result and the duration of each wait', async () => {
    const s = scene()
    for (const result of ['ok', 'timeout', 'missing']) {
      let clock = 0
      configureMoveLog({ mode: 'waits', now: () => clock })
      s.f.messages.length = 0
      const [, wait] = logged({}, async () => { clock += 7; return result }, s.f.penpot, { id: s.a }, {})
      expect(await wait()).toBe(result)
      expect(s.entries()).toEqual([expect.objectContaining({ at: 'wait', k: 1, result, ms: 7, page: s.p1.id })])
    }
  })

  it('LOG-3: a failed check gives the check, the layer, the expected and the measured, read before the put-back', async () => {
    const s = scene({ mode: 'waits' })
    let spoilt = false
    s.f.penpot.waitForLayoutUpdate = async () => {
      if (spoilt) return
      spoilt = true
      const copy = s.shape(s.screenId).children.find((c) => c.id !== s.a && c.id !== s.b)
      copy.x += 40
    }
    const x = s.shape(s.a).x
    const out = await s.move(await s.start())
    expect(out.payload.failed).toEqual([s.a])
    const [check] = at(s.entries(), 'check')
    expect(check).toMatchObject({ phase: 'settle', check: 'box', layer: 'copy', expected: { box: { x }, index: 0 } })
    expect(check.measured.copy.x).toBe(x + 40)
    expect(check.measured.main.p).toBe(s.home)
    expect(at(s.entries(), 'back')[0].main.p).toBe(s.screenId)
  })

  it('LOG-3: a read that fails is an entry and the answer is the same', async () => {
    const s = scene()
    configureMoveLog({ mode: 'places' })
    const pp = {
      ui: s.f.penpot.ui,
      currentFile: s.f.penpot.currentFile,
      currentPage: { id: s.p1.id, getShapeById: () => { throw new Error('no') } },
    }
    const kind = { write: () => {}, settle: (t, p, args, expects, made) => { made.why = 'box'; return 'failed' } }
    const made = {}
    const [logging, wait] = logged(kind, async () => 'ok', pp, { id: s.a }, {})
    logging.write({}, pp, {}, {}, made)
    expect(await wait()).toBe('ok')
    expect(logging.settle({}, pp, {}, {}, made)).toBe('failed')
    expect(made.why).toBe('box')
    expect(s.entries().filter((e) => e.error).map((e) => e.at)).toEqual(['before', 'written', 'wait1', 'check', 'back'])
  })
})

describe('SRS-25 LOG-3: the values behind a check, and a step that throws', () => {
  it('LOG-3: an error in write, wrote or settle is an entry, and the same error goes on', () => {
    const s = scene()
    configureMoveLog({ mode: 'waits' })
    const error = new Error('boom')
    const fail = () => { throw error }
    const [kind] = logged({ write: fail, wrote: fail, settle: fail }, async () => 'ok', s.f.penpot, { id: s.a }, {})
    for (const step of ['write', 'wrote', 'settle']) {
      let caught
      try { kind[step]({}, s.f.penpot, {}, {}, {}) } catch (e) { caught = e }
      expect(caught, step).toBe(error)
    }
    expect(s.entries().map((e) => [e.at, e.error])).toEqual([['write', 'boom'], ['wrote', 'boom'], ['settle', 'boom']])
  })

  it('LOG-3: constraints, layout, changed, board, copies, error cells and rest have measured values', () => {
    const s = scene()
    const grid = s.screen('grid')
    const unit = s.main(grid, 'Avatar / Small')
    const other = s.inside(grid, 'rect', { name: 'other' })
    s.shape(grid).grid.appendChild(s.shape(unit), 1, 1)
    s.shape(grid).grid.appendChild(s.shape(other), 1, 2)
    configureMoveLog({ mode: 'waits' })
    s.f.penpot.currentFile.validate = () => [{ code: 'old', shapeId: 's', pageId: 'p' }, { code: 'new', shapeId: 's', pageId: 'p' }]
    const made = {
      page: s.p1.id, copyId: s.a, unit: { all: 'was', cell: { row: 1, column: 1 } }, constraints: ['left', 'top'], settings: {},
      home: { id: s.home, children: [{ id: s.b }] },
      copies: [{ id: s.b, pageId: s.p1.id, componentId: 'gone' }],
    }
    const [kind] = logged({ write: () => {}, settle: (t, pp, args, expects, m) => { m.why = expects.why; return 'fixed' } },
      async () => 'ok', s.f.penpot, { id: unit }, {})
    kind.write({}, s.f.penpot, {}, {}, made)
    const seen = (why) => {
      kind.settle({}, s.f.penpot, { errors: new Set(['old|s|p']) }, { why }, made)
      return at(s.entries(), 'check').at(-1)
    }
    s.shape(s.a).constraintsHorizontal = 'right'
    expect(seen('constraints').detail).toMatchObject({ expected: ['left', 'top'], measured: ['right', s.shape(s.a).constraintsVertical] })
    expect(seen('layout alignSelf').detail.measured).toEqual(expect.any(Object))
    expect(seen('changed').detail).toMatchObject({ expected: 'was', measured: s.stateOf(unit).all })
    expect(seen('board').detail.measured).toEqual([expect.objectContaining({ id: s.b, w: 120 })])
    expect(seen('copies').detail.measured).toEqual([expect.objectContaining({ id: s.b, componentId: 'gone', now: s.componentOf(s.b).id })])
    expect(seen('error').detail.measured).toEqual(['new|s|p'])
    expect(seen('cells')).toMatchObject({ layer: 'copy', detail: { expected: { row: 1, column: 1 } } })
    made.unit.parentId = grid
    made.rest = { g: [2, 2], kids: [] }
    expect(seen(`rest ${other}`)).toMatchObject({ layer: 'neighbour', detail: { expected: made.rest, grid: [2, 2] } })
  })
})

describe('SRS-25 section 7.3: what a try arms', () => {
  it('open-page opens the page once, for the named unit only, and the run stops', async () => {
    const s = scene()
    vi.stubEnv('MODE', 'e2e')
    configureMoveLog({ mode: 'places', arm: { unit: 'Button / Ghost', at: 'written', do: 'open-page', ms: 0, pageId: s.p2.id } })
    const runId = await s.start()
    expect((await s.move(runId, s.a)).payload.reason).toBeUndefined()
    expect((await s.move(runId, s.b)).payload.reason).toBe('page')
    expect(s.f.calls.filter((c) => c === 'openPage')).toHaveLength(1)
    expect(at(s.entries(), 'arm')).toEqual([expect.objectContaining({ name: 'Button / Ghost', do: 'open-page' })])
    expect(at(s.entries(), 'wait1').at(-1).page).toBe(s.p2.id)
  })

  it.each(['grid', 'flex', 'plain'])('placed pauses once, after the copy and before the layout that follows it (%s)', async (kind) => {
    const s = scene()
    const main = s.main(s.screen(kind), 'Button / Third')
    const seen = []
    vi.stubEnv('MODE', 'e2e')
    configureMoveLog({
      mode: 'places',
      arm: { unit: 'Button / Third', at: 'placed', do: 'hold', ms: 5 },
      setTimeout: (f) => { seen.push([s.f.calls.filter((c) => c === 'component.instance').length, s.entries().filter((e) => e.at === 'wait').length]); setTimeout(f, 0) },
    })
    s.f.layout()
    const runId = (await dispatchClientQuery(T.MOVE_BEGIN, { fromPanel: true, label: 'before', units: [{ id: main, homeId: s.home }] })).payload.runId
    s.f.calls.length = 0
    expect((await s.move(runId, main)).payload.fixed).toEqual([main])
    // in a grid one layout has run before the copy is there
    expect(seen).toEqual([[1, kind === 'grid' ? 1 : 0]])
  })

  it('hold pauses only the named unit, and signal marks its entry', async () => {
    const s = scene({ mode: 'places', arm: { unit: 'Button / Ghost', at: 'waited', do: 'hold', ms: 5, signal: true } })
    const pauses = []
    configureMoveLog({
      mode: 'places',
      arm: { unit: 'Button / Ghost', at: 'waited', do: 'hold', ms: 5, signal: true },
      setTimeout: (f, ms) => { pauses.push(ms); setTimeout(f, 0) },
    })
    const runId = await s.start()
    await s.move(runId, s.a)
    expect(pauses).toEqual([])
    await s.move(runId, s.b)
    expect(pauses).toEqual([5])
    expect(at(s.entries(), 'hold').map((e) => e.u)).toEqual([s.b])
    expect(s.entries().filter((e) => e.signal).map((e) => [e.at, e.u])).toEqual([['wait1', s.b]])
  })
})
