// SRS-3 FR-5.6, AC-20: the line against undo while the wizard changes the file.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { beginCutWait, beginFileChange } from '@/stores/fileChangeStore'
import { sendMessageToPlugin } from '@/utils/pluginUtils'
import { runScript } from '@/codeMode/runScript'
import { ClientQueryType } from '@/types/types'
import UndoWarning, { CUT_WAIT, UNDO_AND_UNSAVED, UNDO_WARNING, UNSAVED } from '../UndoWarning'
import { createFakePenpot10 } from '@/plugin/api10/testing/fakePenpot10'
import { penpotUndo } from '@/plugin/api10/testing/penpotUndo'
import { runGated } from '@/plugin/api10/gate'
import { designSystemHandlers } from '@/plugin/api10/designSystem'
import { resetTurnState } from '@/plugin/api10/turnState'
import { resetOuterUndo } from '@/plugin/api10/undoDepth'
import { beginSession, configureUndoSession, endSession } from '@/plugin/script/undoSession'
import { HOLD_MAX_MS, configureUndoKeep } from '@/plugin/undoKeep'
import { configureLintPause } from '@/plugin/lintPause'

vi.mock('@/utils/standaloneUtils', () => ({ isStandaloneMode: false, getMockResponse: () => null }))

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let container
let root
const line = () => container.querySelector('[data-testid="undo-warning"]')
const pass = (ms) => act(() => vi.advanceTimersByTimeAsync(ms))

beforeEach(() => {
  vi.useFakeTimers()
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  act(() => root.render(<UndoWarning />))
})
afterEach(async () => {
  await pass(30000) // the timers of "not saved yet" run out
  act(() => root.unmount())
  container.remove()
  vi.useRealTimers()
})

describe('SRS-3 FR-5.6: the undo warning', () => {
  it('shows after 3 seconds, one line for several runs at once, until the last one ends', async () => {
    const first = beginFileChange()
    const second = beginFileChange()
    await pass(2999)
    expect(line().textContent).toBe('')
    await pass(1)
    expect(line().textContent).toBe(UNDO_WARNING)
    expect(line().getAttribute('role')).toBe('status')
    first()
    first()
    await pass(0)
    expect(line().textContent).toBe(UNDO_WARNING)
    second()
    await pass(0)
    expect(line().textContent).toBe('')
  })

  it('never shows for a short run', async () => {
    beginFileChange()()
    await pass(10000)
    expect(line().textContent).toBe('')
  })

  it('covers a long tool until it answers or gives up, and not a read or the panel', async () => {
    const asked = sendMessageToPlugin(ClientQueryType.REPLACE_COLOR, {}, { timeoutMs: 10000 }).catch((e) => e.message)
    await pass(3000)
    expect(line().textContent).toBe(UNDO_WARNING)
    await pass(7000)
    expect(await asked).toContain('did not respond')
    expect(line().textContent).toBe('')
    sendMessageToPlugin(ClientQueryType.GET_COLORS, {})
    sendMessageToPlugin(ClientQueryType.REPLACE_COLOR, { fromPanel: true })
    await pass(3000)
    expect(line().textContent).toBe('')
    await pass(30000)
  })

  it.each([
    ['ends', async () => ({ ok: true, logs: [], ops: 0 })],
    ['fails', async () => { throw new Error('broken') }],
  ])('covers a script from its start until it %s', async (_, end) => {
    let finish
    const held = new Promise((resolve) => { finish = resolve })
    const engine = { id: 'plugin', prepareMode: 'instrument', probe: async () => ({ ok: true }), run: async () => { await held; return end() } }
    const done = runScript({ code: 'return 1', agentCodeMode: { engine: 'plugin' }, deps: { engines: [engine], debug() {} } })
    await pass(3000)
    expect(line().textContent).toBe(UNDO_WARNING)
    finish()
    await pass(0)
    await done
    expect(line().textContent).toBe('')
  })
})

describe('SRS-37 FR-5.3, FR-5.5: one line, four texts', () => {
  it('a long run: the undo text, then with "not saved", then "not saved" alone, then nothing', async () => {
    const end = beginFileChange()
    await pass(3000)
    expect(line().textContent).toBe(UNDO_WARNING)
    await pass(7000)
    expect(line().textContent).toBe(UNDO_AND_UNSAVED)
    expect(container.querySelectorAll('[role="status"]').length).toBe(1)
    end()
    await pass(2999)
    expect(line().textContent).toBe(UNDO_AND_UNSAVED)
    await pass(1)
    expect(line().textContent).toBe(UNSAVED)
    await pass(999)
    expect(line().textContent).toBe(UNSAVED)
    await pass(1)
    expect(line().textContent).toBe('')
  })

  it('scripts that follow each other: the text changes three times in the whole streak, and no run is without the undo line', async () => {
    const seen = []
    const note = () => { if (line().textContent !== seen.at(-1)) seen.push(line().textContent) }
    const first = beginFileChange()
    await pass(12000)
    first()
    note()
    for (let i = 0; i < 10; i += 1) {
      await pass(1000)
      const end = beginFileChange()
      for (let s = 0; s < 7; s += 1) {
        await pass(500)
        note()
        expect(line().textContent).toBe(UNDO_AND_UNSAVED)
      }
      end()
    }
    for (let i = 0; i < 10; i += 1) {
      await pass(500)
      note()
    }
    expect(seen).toEqual([UNDO_AND_UNSAVED, UNSAVED, ''])
    // the next streak starts afresh
    const next = beginFileChange()
    await pass(3000)
    expect(line().textContent).toBe(UNDO_WARNING)
    next()
  })

  it('after a cut run it names the seconds once and goes when the wait is over', async () => {
    act(() => beginCutWait(12000))
    expect(line().textContent).toBe(CUT_WAIT(15))
    expect(line().getAttribute('role')).toBe('status')
    const end = beginFileChange() // also with a write going on, the cut line wins
    await pass(8000)
    expect(line().textContent).toBe(CUT_WAIT(15))
    end()
    await pass(3999)
    expect(line().textContent).toBe(CUT_WAIT(15))
    await pass(1)
    expect(line().textContent).toBe('')
  })
})

describe('SRS-3 FR-5.6: the line follows the undo blocks of the plugin too', () => {
  const fromPlugin = (held) => window.dispatchEvent(new MessageEvent('message', { data: { type: 'UNDO_HELD', payload: { held } } }))
  let fake

  beforeEach(() => {
    fake = createFakePenpot10({ uuids: true, readable: true })
    fake.penpot.history = penpotUndo()
    globalThis.penpot = fake.penpot
    resetTurnState()
    configureUndoKeep({ tell: fromPlugin })
  })
  afterEach(() => {
    configureUndoKeep()
    configureLintPause({ refs: {} })
    resetOuterUndo()
    delete globalThis.penpot
  })

  it('a script that times out while replaceColor writes on keeps it until that block is finished', async () => {
    const create = () => {
      const r = fake.penpot.createRectangle()
      r.fills = [{ fillColor: '#111111' }]
      return r
    }
    for (let i = 0; i < 20; i += 1) create()
    // every shape uses up a slice, and the pause that follows lasts a second
    const page = fake.penpot.currentPage
    const slow = new Proxy(page, {
      get: (on, key) => (key === 'getShapeById'
        ? (id) => { vi.setSystemTime(Date.now() + 600); return on.getShapeById(id) }
        : Reflect.get(on, key)),
    })
    Object.defineProperty(fake.penpot, 'currentPage', { configurable: true, get: () => slow })
    configureLintPause({ refs: { setTimeout: (fn) => setTimeout(fn, 1000) } })
    configureUndoSession({ getPenpot: () => fake.penpot })
    beginSession({ runId: 'r', watchdogMs: 90000 })
    let result
    runGated(ClientQueryType.REPLACE_COLOR, { from: { hex: '#111111' }, to: { hex: '#222222' } },
      designSystemHandlers[ClientQueryType.REPLACE_COLOR].run, designSystemHandlers[ClientQueryType.REPLACE_COLOR].gate)
      .then((r) => { result = r })
    await pass(5000)
    endSession({ runId: 'r' }) // the script reached its time limit
    await pass(5000)
    expect(result).toBeUndefined()
    expect(line().textContent).toBe(UNDO_AND_UNSAVED)
    await pass(60000)
    expect(result.success, result.message).toBe(true)
    expect(line().textContent).toBe('')
  })

  it('a call that never settles lets it go at its own limit', async () => {
    runGated('X', {}, () => new Promise(() => {}), { undo: true })
    await pass(HOLD_MAX_MS - 5000)
    expect(line().textContent).toBe(UNDO_AND_UNSAVED)
    await pass(5000)
    expect(line().textContent).toBe(UNDO_AND_UNSAVED)
    await pass(3000)
    expect(line().textContent).toBe(UNSAVED)
    await pass(1000)
    expect(line().textContent).toBe('')
  })

  it('a plugin that is closed and opened again starts without the line', async () => {
    fromPlugin(true)
    await pass(3000)
    expect(line().textContent).toBe(UNDO_WARNING)
    vi.resetModules() // the panel closes with the plugin
    const { $undoWarning } = await import('@/stores/fileChangeStore')
    await pass(3000)
    expect($undoWarning.get()).toBe(false)
    fromPlugin(false)
    await pass(0)
  })
})
