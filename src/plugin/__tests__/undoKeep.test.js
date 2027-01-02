// SRS-3 FR-5.5: a change of ours stays one undo step although Penpot closes blocks after 20 s.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { penpotUndo } from '../api10/testing/penpotUndo'
import { createFakePenpot10 } from '../api10/testing/fakePenpot10'
import { BEAT_MS, CUT_WAIT_MS, HOLD_MAX_MS, configureUndoKeep, cutRunWait, keepUndoOpen, undoBegun } from '../undoKeep'
import { createScriptRunner } from '../script/scriptRunner'
import { beginSession, configureUndoSession, endSession } from '../script/undoSession'
import { runGated } from '../api10/gate'
import { inSlices } from '../api10/recolourSteps'
import { resetOuterUndo } from '../api10/undoDepth'

let history
const releases = []
const keep = (on, block, maxMs) => { const r = keepUndoOpen(on, block, maxMs); releases.push(r); return r }

beforeEach(() => {
  vi.useFakeTimers()
  history = penpotUndo()
  configureUndoKeep()
})

afterEach(() => {
  for (const release of releases.splice(0)) release()
  expect(vi.getTimerCount() <= 1).toBe(true) // at most Penpot's own
  vi.useRealTimers()
  resetOuterUndo()
  delete globalThis.penpot
})

const pass = (seconds) => vi.advanceTimersByTimeAsync(seconds * 1000)
async function writeFor(seconds, from = 0) {
  for (let i = from; i < from + seconds; i += 1) {
    history.record(i)
    await pass(1)
  }
}
const sizes = () => history.steps.map((s) => s.length)

describe('SRS-3 FR-5.5: one block', () => {
  it('without the beat Penpot closes it at 20 s, and later writes are single steps', async () => {
    const block = history.undoBlockBegin()
    await writeFor(30)
    history.undoBlockFinish(block)
    expect(sizes()).toEqual([20, ...Array(10).fill(1)])
  })

  it.each([30, 55])('stays one step over %i s, and stops beating when released', async (seconds) => {
    const block = history.undoBlockBegin()
    const release = keep(history, block)
    await writeFor(seconds)
    release()
    release()
    history.undoBlockFinish(block)
    expect(sizes()).toEqual([seconds])
    expect(history.forced).toBe(0)
    const begin = vi.spyOn(history, 'undoBlockBegin')
    await pass(60)
    expect(begin).not.toHaveBeenCalled()
  })

  it('a beat adds no step and keeps the redo list, also on a block Penpot already closed', async () => {
    history.record('old')
    history.record('undone')
    history.undo()
    const block = history.undoBlockBegin()
    keep(history, block)
    await pass(30)
    expect(history.redo).toEqual([['undone']])
    history.undoBlockFinish(block) // closed by somebody else, the beat goes on
    await pass(30)
    expect(history.steps).toEqual([['old']])
    expect(history.redo).toEqual([['undone']])
    expect(history.open).toBe(0)
  })

  it('what the user does while it is open joins the step', async () => {
    const block = history.undoBlockBegin()
    const release = keep(history, block)
    history.record('ours')
    await pass(40)
    history.record('by hand')
    release()
    history.undoBlockFinish(block)
    expect(history.undo()).toEqual(['ours', 'by hand'])
  })

  it('finishes the block itself after its longest time, and a second finish does no harm', async () => {
    const block = history.undoBlockBegin()
    const release = keep(history, block)
    history.record('ours')
    await pass(HOLD_MAX_MS / 1000 - 1)
    expect(history.open).toBe(1)
    await pass(1)
    expect(history.open).toBe(0)
    history.record('by hand')
    release()
    history.undoBlockFinish(block)
    expect(history.steps).toEqual([['ours'], ['by hand']])
  })

  it('stops when the history throws', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    keep(history, history.undoBlockBegin())
    const begin = vi.spyOn(history, 'undoBlockBegin').mockImplementation(() => { throw new Error('plugin closed') })
    await pass(BEAT_MS / 1000 * 4)
    expect(begin).toHaveBeenCalledTimes(1)
    vi.restoreAllMocks()
  })

  it('with the timers cleared, as when the plugin is closed, Penpot closes the block 20 s later', async () => {
    const ours = new Set()
    configureUndoKeep({ refs: { setTimeout: (fn, ms) => { const t = setTimeout(fn, ms); ours.add(t); return t }, clearTimeout } })
    keep(history, history.undoBlockBegin())
    await pass(30)
    ours.forEach(clearTimeout)
    await pass(21)
    expect(history.open).toBe(0)
  })

  it('two blocks share one beat, and the first release leaves it running', async () => {
    const outer = history.undoBlockBegin()
    const first = keep(history, outer)
    const inner = history.undoBlockBegin()
    keep(history, inner)
    first()
    history.undoBlockFinish(outer) // a script that reached its time limit while the tool still writes
    await writeFor(30)
    history.undoBlockFinish(inner)
    expect(sizes()).toEqual([30])
  })
})

describe('SRS-3 FR-5.5: where we open a block', () => {
  const usePenpot = () => {
    const fake = createFakePenpot10({ uuids: true, readable: true })
    fake.penpot.history = history
    globalThis.penpot = fake.penpot
    return fake
  }

  it('a tool call of 30 s (gate.js)', async () => {
    usePenpot()
    const done = runGated('X', {}, async () => { await writeFor(30); return { success: true } }, { undo: true })
    await pass(40)
    expect((await done).success).toBe(true)
    expect(sizes()).toEqual([30])
  })

  it('one call that never settles does not join the later runs into one step for ever', async () => {
    usePenpot()
    const call = (handler) => runGated('X', {}, handler, { undo: true })
    call(() => { history.record('hung'); return new Promise(() => {}) })
    for (let i = 0; i < 6; i += 1) {
      const done = call(async () => {
        history.record(`run${i}`)
        await pass(0)
        await new Promise((resolve) => { setTimeout(resolve, 40000) })
        return { success: true }
      })
      await pass(40)
      await done
      history.record(`hand${i}`)
      await pass(1)
    }
    expect(history.open).toBe(0)
    expect(history.steps.slice(-6)).toEqual([['run3'], ['hand3'], ['run4'], ['hand4'], ['run5'], ['hand5']])
    expect(history.steps[0]).toEqual(['hung', 'run0', 'hand0', 'run1', 'hand1', 'run2'])
  })

  it('a tool call that throws releases the beat', async () => {
    usePenpot()
    await runGated('X', {}, () => { throw new Error('no') }, { undo: true })
    expect(vi.getTimerCount()).toBe(1)
    expect(history.open).toBe(0)
  })

  it('the block of a sliced tool (recolourSteps.js), held after the caller finished its own', async () => {
    const fake = usePenpot()
    const caller = history.undoBlockBegin()
    const steps = inSlices(fake.penpot.currentPage)
    steps.hold()
    history.undoBlockFinish(caller)
    await writeFor(30)
    steps.end()
    expect(sizes()).toEqual([30])
  })

  // SRS-45 FR-3.2: a finish that fails (the plugin was closed) leaves the mark; the beat stops all the same
  for (const [who, take] of [
    ['a session (undoSession.js)', () => {
      configureUndoSession({ getPenpot: () => globalThis.penpot })
      beginSession({ runId: 'f', watchdogMs: 90000 })
      return () => endSession({ runId: 'f' })
    }],
    ['a sliced tool (recolourSteps.js)', (fake) => {
      const steps = inSlices(fake.penpot.currentPage)
      steps.hold()
      return () => expect(() => steps.end()).toThrow('gone')
    }],
  ]) {
    it(`${who}: a finish that throws keeps the mark, and nothing is refreshed any more`, async () => {
      const fake = usePenpot()
      const store = new Map()
      configureUndoKeep({ store: { setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) }, key: () => 'cut/x' })
      const end = take(fake)
      const marked = store.get('cut/x')
      expect(marked).toBeDefined()
      vi.spyOn(history, 'undoBlockFinish').mockImplementation(() => { throw new Error('gone') })
      vi.spyOn(console, 'warn').mockImplementation(() => {})
      const begin = vi.spyOn(history, 'undoBlockBegin')
      end()
      await pass(60)
      expect(begin).not.toHaveBeenCalled()
      expect(store.get('cut/x')).toBe(marked)
      console.warn.mockRestore()
    })
  }

  it.each([30, 55])('a script of %i s (scriptRunner.js)', async (seconds) => {
    const fake = usePenpot()
    let made = 0
    const create = fake.penpot.createRectangle.bind(fake.penpot)
    fake.penpot.createRectangle = () => { history.record(made += 1); return create() }
    const runner = createScriptRunner({ getPenpot: () => fake.penpot, caps: { evaluator: 'function' } })
    const done = runner.handleScriptRun({
      runId: 'r', surface: 'penpot', lineOffset: 0,
      source: `for (let i = 0; i < ${seconds}; i++) { penpot.createRectangle(); await utils.sleep(1000) }`,
    })
    await pass(seconds + 10)
    expect((await done).payload.ok).toBe(true)
    expect(sizes()).toEqual([seconds])
  })

  it('a session of 55 s (undoSession.js), ended or left to the watchdog', async () => {
    usePenpot()
    configureUndoSession({ getPenpot: () => globalThis.penpot })
    beginSession({ runId: 'a', watchdogMs: 90000 })
    await writeFor(55)
    endSession({ runId: 'a' })
    expect(sizes()).toEqual([55])
    beginSession({ runId: 'b', watchdogMs: 40000 })
    await pass(41)
    expect(history.open).toBe(0)
  })
})

describe('SRS-3 FR-5.6: the panel is told when a block is held and when none is', () => {
  it('once for several blocks, and again when the last is released, expires or the history throws', async () => {
    const said = []
    configureUndoKeep({ tell: (held) => said.push(held) })
    const a = keep(history, history.undoBlockBegin())
    const b = keep(history, history.undoBlockBegin())
    a()
    expect(said).toEqual([true])
    b()
    expect(said).toEqual([true, false])
    keep(history, history.undoBlockBegin(), 10000)
    await pass(10)
    expect(said).toEqual([true, false, true, false])
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    keep(history, history.undoBlockBegin())
    vi.spyOn(history, 'undoBlockBegin').mockImplementation(() => { throw new Error('closed') })
    await pass(BEAT_MS / 1000)
    expect(said).toEqual([true, false, true, false, true, false])
    vi.restoreAllMocks()
  })
})

describe('SRS-37 FR-5.3: the mark of a block that is open', () => {
  let data
  const store = {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => { data.set(k, String(v)) },
    removeItem: (k) => { data.delete(k) },
    getKeys: () => [...data.keys()],
  }
  const OWN = 'cut/f/me'
  const mark = () => data.get(OWN)
  const at = (agoMs) => String(Date.now() - agoMs)

  beforeEach(() => {
    data = new Map()
    configureUndoKeep({ store, key: () => OWN })
  })

  it('is written when the block is, and then by every beat', async () => {
    const start = Date.now()
    keep(history, history.undoBlockBegin())
    expect(mark()).toBe(String(start))
    await pass(5)
    expect(mark()).toBe(String(start + 5000))
    await pass(5)
    expect(mark()).toBe(String(start + 10000))
  })

  it('stays while any block is held and goes with the last', () => {
    const a = keep(history, history.undoBlockBegin())
    const b = keep(history, history.undoBlockBegin())
    a()
    a()
    expect(mark()).toBeDefined()
    b()
    expect(data.size).toBe(0)
  })

  it('goes when the block reaches its longest time', async () => {
    keep(history, history.undoBlockBegin(), 10000)
    await pass(10)
    expect(data.size).toBe(0)
  })

  it('stays when the beat throws, also after the owner lets go: Penpot may still hold the block', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const release = keep(history, history.undoBlockBegin())
    vi.spyOn(history, 'undoBlockBegin').mockImplementation(() => { throw new Error('closed') })
    await pass(BEAT_MS / 1000)
    release()
    expect(mark()).toBeDefined()
    vi.restoreAllMocks()
  })

  it('gives the time left, and keeps a young mark for a second reload', () => {
    expect(cutRunWait()).toBe(0)
    data.set(OWN, at(10000))
    expect(cutRunWait()).toBe(15000)
    expect(cutRunWait()).toBe(15000)
    data.set(OWN, at(CUT_WAIT_MS))
    expect(cutRunWait()).toBe(0)
    expect(data.has(OWN)).toBe(false)
  })

  it.each([['a clock set back', () => at(-3600000)], ['a broken value', () => 'abc']])('%s waits once, from now', (_, value) => {
    data.set(OWN, value())
    expect(cutRunWait()).toBe(CUT_WAIT_MS)
    expect(mark()).toBe(String(Date.now()))
  })

  it('never waits for another tab or file, and removes only dead marks', () => {
    data.set('cut/f/other', at(3000))
    data.set('cut/g/old', at(660000))
    data.set('something else', 'x')
    expect(cutRunWait()).toBe(0)
    expect([...data.keys()]).toEqual(['cut/f/other', 'something else'])
  })

  it.each([
    ['throws', { getItem: () => { throw new Error('no') }, setItem: () => { throw new Error('no') }, removeItem: () => { throw new Error('no') }, getKeys: () => { throw new Error('no') } }],
    ['is not there', null],
  ])('a storage that %s changes nothing', async (_, broken) => {
    configureUndoKeep({ store: broken, key: () => OWN })
    const block = history.undoBlockBegin()
    const release = keep(history, block)
    await writeFor(30)
    release()
    history.undoBlockFinish(block)
    expect(sizes()).toEqual([30])
    expect(cutRunWait()).toBe(0)
  })

  it('a block begun elsewhere refreshes it only while one of ours is held', () => {
    undoBegun()
    expect(data.size).toBe(0)
    keep(history, history.undoBlockBegin())
    vi.setSystemTime(Date.now() + 3000)
    undoBegun()
    expect(mark()).toBe(String(Date.now()))
  })

  it('a plugin stopped in a tool call: the next one is told to wait', async () => {
    const fake = createFakePenpot10({ uuids: true, readable: true })
    fake.penpot.history = history
    globalThis.penpot = fake.penpot
    let finish
    const done = runGated('X', {}, () => new Promise((resolve) => { finish = resolve }), { undo: true })
    await pass(0)
    expect(mark()).toBeDefined()
    vi.setSystemTime(Date.now() + 12000) // the plugin is gone: no beat
    configureUndoKeep({ store, key: () => OWN })
    expect(cutRunWait()).toBe(13000)
    finish({ success: true })
    await done
  })
})
