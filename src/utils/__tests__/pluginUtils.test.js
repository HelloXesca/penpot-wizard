import { describe, it, expect, vi, afterEach } from 'vitest'
import { sendMessageToPlugin, PASS } from '../pluginUtils'
import { allowTurnWrites, beginCutWait, stopHeldWrites } from '@/stores/fileChangeStore'
import { API10_HANDLERS } from '@/plugin/api10'
import { LEGACY_GATE } from '@/plugin/api10/legacyGate'

function mockParent(reply) {
  const spy = vi.spyOn(window.parent, 'postMessage').mockImplementation((msg) => {
    if (reply) {
      setTimeout(() => {
        window.dispatchEvent(new MessageEvent('message', {
          data: { source: 'penpotWizardPlugin', messageId: msg.messageId, ...reply },
        }))
      }, 0)
    }
  })
  return spy
}

describe('sendMessageToPlugin', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('resolves the response without options (unchanged)', async () => {
    const spy = mockParent({ type: 'X', success: true, payload: { a: 1 } })
    const res = await sendMessageToPlugin('X', { q: 1 })
    expect(res).toEqual({ type: 'X', success: true, payload: { a: 1 } })
    expect(spy.mock.calls[0][0]).toMatchObject({ source: 'penpotWizardClient', type: 'X', payload: { q: 1 } })
  })

  it('without options, default expiry still resolves with an error response', async () => {
    vi.useFakeTimers()
    mockParent(null)
    const p = sendMessageToPlugin('X', {})
    await vi.advanceTimersByTimeAsync(20000)
    const res = await p
    expect(res.success).toBe(false)
    expect(res.message).toMatch(/did not answer in time.*may still have been applied/)
    expect(res.payload).toEqual({ error: 'timeout', outcomeUnknown: true })
  })

  it('rejects with a clear Error when timeoutMs expires', async () => {
    vi.useFakeTimers()
    mockParent(null)
    const removeSpy = vi.spyOn(window, 'removeEventListener')
    const p = sendMessageToPlugin('SCRIPT_RUN', {}, { timeoutMs: 50 })
    const assertion = expect(p).rejects.toThrow(/SCRIPT_RUN.*50 ms/)
    await vi.advanceTimersByTimeAsync(50)
    await assertion
    expect(removeSpy).toHaveBeenCalledWith('message', expect.any(Function))
  })

  it('resolves normally before timeoutMs and clears the timer', async () => {
    mockParent({ type: 'X', success: true, payload: {} })
    const res = await sendMessageToPlugin('X', {}, { timeoutMs: 1000 })
    expect(res.success).toBe(true)
  })
})

describe('SRS-37 FR-5.3: writes wait after a cut run', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })
  const posted = (spy) => spy.mock.calls.map(([m]) => m.type)

  it('a write is sent after the wait and then has its whole time limit; reads go at once', async () => {
    vi.useFakeTimers()
    const spy = mockParent(null)
    beginCutWait(25000)
    let answer
    sendMessageToPlugin('REPLACE_COLOR', {}).then((r) => { answer = r })
    const reads = ['FOCUS_SHAPES', 'OPEN_PAGE', 'GET_COLORS', 'SCRIPT_ABORT', 'SCRIPT_END', 'TURN_BEGIN', 'E2E_TRIALS']
    reads.forEach((type) => sendMessageToPlugin(type, {}))
    expect(posted(spy)).toEqual(reads)
    await vi.advanceTimersByTimeAsync(24999)
    expect(answer).toBeUndefined()
    expect(posted(spy)).toEqual(reads)
    await vi.advanceTimersByTimeAsync(1)
    expect(posted(spy)).toEqual([...reads, 'REPLACE_COLOR'])
    await vi.advanceTimersByTimeAsync(19999)
    expect(answer).toBeUndefined()
    await vi.advanceTimersByTimeAsync(1)
    expect(answer.payload.error).toBe('timeout')
  })

  it('Stop answers a held write and never sends it', async () => {
    vi.useFakeTimers()
    const spy = mockParent(null)
    beginCutWait(10000)
    allowTurnWrites()
    const held = sendMessageToPlugin('MOVE_END', {})
    stopHeldWrites()
    expect(await held).toMatchObject({ success: false, payload: { notSent: true } })
    await vi.advanceTimersByTimeAsync(60000)
    expect(spy).not.toHaveBeenCalled()
  })

  it('an image that arrives after Stop is not added, a write of the panel still goes after the wait', async () => {
    vi.useFakeTimers()
    const spy = mockParent(null)
    beginCutWait(10000)
    stopHeldWrites()
    expect(await sendMessageToPlugin('ADD_IMAGE', {})).toMatchObject({ success: false, payload: { notSent: true } })
    sendMessageToPlugin('SAVE_FILE_SKILL', { fromPanel: true })
    await vi.advanceTimersByTimeAsync(10000)
    expect(posted(spy)).toEqual(['SAVE_FILE_SKILL'])
    allowTurnWrites()
    await vi.advanceTimersByTimeAsync(60000)
  })

  it('with no wait the request is posted in the same tick', () => {
    vi.useFakeTimers()
    const spy = mockParent(null)
    sendMessageToPlugin('REPLACE_COLOR', {})
    expect(posted(spy)).toEqual(['REPLACE_COLOR'])
  })

  // the panel's list and the plugin's gates are two lists: this ties them
  it('no request that the gates know as a write passes', () => {
    const gates = [...Object.entries(LEGACY_GATE), ...Object.entries(API10_HANDLERS).map(([type, h]) => [type, h.gate ?? {}])]
    const writes = gates.filter(([, g]) => g.undo || g.pageWrite || g.destructive || g.projectComments).map(([type]) => type)
    expect(writes.length).toBeGreaterThan(40)
    const others = ['SCRIPT_RUN', 'SCRIPT_BEGIN', 'SAVE_FILE_SKILL', 'DELETE_FILE_SKILL', 'ADD_IMAGE', 'MOVE_BEGIN', 'MOVE_END', 'APPLY_FIX', 'PLAN_WRITE']
    expect([...writes, ...others].filter((type) => PASS.test(type))).toEqual([])
  })
})
