import { describe, it, expect, afterEach, vi } from 'vitest'
import { madeUpAnswer, TIMING_STEPS } from '../panelTimings.js'
import { $activeConversationId, $activeConversationMessages } from '@/stores/activeConversationStore'
import { $streamingMessage } from '@/stores/streamingMessageStore'

afterEach(() => { $activeConversationId.set(undefined); $activeConversationMessages.set([]) })

const reply = vi.hoisted(() => ({ value: null }))
vi.mock('@/utils/pluginUtils', () => ({ sendMessageToPlugin: vi.fn(async () => reply.value) }))
vi.mock('@/stores/conversationActionsStore', () => ({
  createNewConversation: vi.fn(async () => {
    const { $activeConversationMessages: messages } = await import('@/stores/activeConversationStore')
    messages.set([{ id: 'g', role: 'assistant', content: 'Hello', greeting: true }])
  }),
}))

describe('SRS-34 NFR-1 panel timings without a model', () => {
  it('panel-greeting: the greeting, ready, and no answer started', async () => {
    const out = await TIMING_STEPS['panel-greeting']({})
    expect(out).toMatchObject({ modelCalls: 0, chars: 5 })
    expect(out.shownMs).toBe(out.readyMs)
    expect(out.readyMs).toBeGreaterThanOrEqual(0)
  })

  it('panel-summary: counts and times of the page block, never a name', async () => {
    reply.value = { success: true, payload: { pageId: 'p', pageName: 'Secret page', boards: [{ id: 'b', name: 'Secret board' }], moreBoards: 2, free: { x: 10, y: 0 }, tokenSets: ['Secret set'] } }
    const out = await TIMING_STEPS['panel-summary']({})
    expect(out).toMatchObject({ hasBlock: true, boards: 1, moreBoards: 2, tokenSets: 1, freeX: 10, freeY: 0 })
    expect(out.chars).toBeGreaterThan(0)
    expect(JSON.stringify(out)).not.toContain('Secret')
    reply.value = { success: false }
    expect(await TIMING_STEPS['panel-summary']({})).toMatchObject({ hasBlock: false, boards: null, chars: 0 })
  })
})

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
