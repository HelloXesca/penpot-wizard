import { describe, it, expect, vi, afterEach } from 'vitest'
import { sendMessageToPlugin } from '../pluginUtils'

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
