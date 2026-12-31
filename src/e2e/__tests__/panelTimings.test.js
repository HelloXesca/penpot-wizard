import { describe, it, expect, afterEach } from 'vitest'
import { madeUpAnswer, TIMING_STEPS } from '../panelTimings.js'
import { $activeConversationId, $activeConversationMessages } from '@/stores/activeConversationStore'
import { $streamingMessage } from '@/stores/streamingMessageStore'

afterEach(() => { $activeConversationId.set(undefined); $activeConversationMessages.set([]) })

describe('SRS-34 NFR-2 panel timings', () => {
  it('makes an answer of the asked length', () => {
    expect(madeUpAnswer(20000)).toHaveLength(20000)
    expect(madeUpAnswer(500)).toContain('| Item | Amount |')
  })

  it('refuses without an open chat', async () => {
    await expect(TIMING_STEPS['panel-stream']({})).rejects.toThrow('open a chat first')
    await expect(TIMING_STEPS['panel-chat']({})).rejects.toThrow('open a chat first')
  })

  it('leaves the chat as it was and nothing streaming', async () => {
    const mine = [{ id: 'm1', role: 'user', content: 'x' }]
    $activeConversationId.set('c1')
    $activeConversationMessages.set(mine)
    const s = await TIMING_STEPS['panel-stream']({ chars: 1000, perSecond: 100, seconds: 0.1 })
    expect(s).toMatchObject({ chars: 1000, updates: 10 })
    // SRS-34 FR-4.1: ten pieces 10 ms apart are drawn fewer times than they arrive
    expect(s.draws).toBeGreaterThan(1)
    expect(s.draws).toBeLessThan(10)
    expect(s.intervalMs).toBeGreaterThan(0)
    expect($streamingMessage.get()).toBeNull()
    const c = await TIMING_STEPS['panel-chat']({ messages: 4, runs: 2 })
    expect(c.addMs).toHaveLength(2)
    expect($activeConversationMessages.get()).toEqual(mine)
  })
})
