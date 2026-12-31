// SRS-34 FR-8.10: the page check of SRS-15 runs once, after all the screens of a build. The real tool and
// store; the plugin, the Drawers and the lint are stand-ins.
// @covers SRS-34 FR-8.10
import './beautyMemoryStorage'
import { describe, it, expect, vi, afterEach } from 'vitest'

// first: the tool modules and the stores import each other; the app reaches them through the tools store
await import('@/stores/toolsStore')
const { buildScreens } = await import('@/assets/tools/buildScreensTool')
const store = await import('@/stores/beautyLintStore')
const settings = await import('@/stores/settingsStore')
const { $streamingMessage, startStreaming, addToolCall, finalizeStreaming } = await import('@/stores/streamingMessageStore')
const { resetTurnBudget } = await import('@/stores/turnBudget')
const { createLimiter } = await import('@/utils/screenBuild')
const { CONTENT_SAVE } = await import('@/utils/beautyEvents')
const { setOld } = await import('./guardrailsTestKit')

const post = (type) => window.dispatchEvent(new MessageEvent('message', { data: { type, payload: {} } }))

afterEach(() => { store.__resetBeautyLint(); vi.useRealTimers() })

describe('SRS-34 AC-17: the page check and a build', () => {
  it('waits during the turn and runs once after it', async () => {
    vi.useFakeTimers()
    store.__resetBeautyLint()
    setOld(settings)
    resetTurnBudget()
    $streamingMessage.set(null)
    const runner = vi.fn(async (req) => ({
      requestId: req.requestId, scope: { kind: 'page', pageId: 'p', pageName: 'Home' }, checked: 0, skipped: {}, findings: [], units: [],
      truncated: false, dropped: 0, rules: req.rules, present: [],
    }))
    store.setLintRunner(runner)
    store.__setBeautyTransport(async () => ({ success: true, payload: {} }))
    store.initBeautyLint()
    await vi.advanceTimersByTimeAsync(2000)
    runner.mockClear()

    startStreaming('m', 'penpot-wizard')
    addToolCall({ toolCallId: 'c', toolName: 'build-screens', state: 'started' })
    const screens = [1, 2, 3, 4].map((n) => ({ name: `${n}`, width: 390, height: 844, content: 'c' }))
    const result = await buildScreens({ style: 's', screens }, { toolCallId: 'c' }, {
      places: createLimiter(4),
      queue: (fn) => fn(),
      send: async (type, payload) => (payload.maxDepth
        // every board holds a layer
        ? { success: true, payload: { pages: [{ id: 'p', children: screens.map((s) => ({ id: `b${s.name}`, children: [{}] })) }] } }
        : payload.removeEmpty || !payload.screens
        ? { success: true, payload: { removed: [], counts: { errors: 0, warnings: 0 } } }
        : { success: true, payload: { boards: screens.map((s) => ({ ...s, id: `b${s.name}`, x: 0, y: 0 })), page: { pageId: 'p', boards: [] } } }),
      runDrawer: async () => { post(CONTENT_SAVE); await vi.advanceTimersByTimeAsync(2000); return 'report' },
    })
    expect(result.message).toBe('4 of 4 screens built.')
    await vi.advanceTimersByTimeAsync(5000)
    expect(runner).not.toHaveBeenCalled()
    expect(store.$beautyLint.get().status).toBe('waiting')

    finalizeStreaming()
    await vi.advanceTimersByTimeAsync(5000)
    expect(runner).toHaveBeenCalledTimes(1)
  })
})
