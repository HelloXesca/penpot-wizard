// SRS-3 FR-5.6, AC-20: the line against undo while the wizard changes the file.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { beginFileChange } from '@/stores/fileChangeStore'
import { sendMessageToPlugin } from '@/utils/pluginUtils'
import { runScript } from '@/codeMode/runScript'
import { ClientQueryType } from '@/types/types'
import UndoWarning, { UNDO_WARNING } from '../UndoWarning'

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
afterEach(() => {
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
