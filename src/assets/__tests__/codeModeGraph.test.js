import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/stores/agentsStore', () => ({ getAgentById: vi.fn(), setActiveAgent: vi.fn(), $activeAgent: {}, initializeAgents: vi.fn() }))
vi.mock('@/stores/activeConversationStore', async () => {
  const { atom } = await import('nanostores')
  return {
    getActiveConversationId: vi.fn(),
    $activeConversationId: atom('conv'), $activeConversationMessages: atom([]), // SRS-24 FR-10: read by aiReviewStore
    setReviewClaimer: () => {}, patchMessageReviews: () => {},
  }
})
vi.mock('@/stores/streamingMessageStore', () => ({ setPendingHandoff: vi.fn(), abortCurrentStream: vi.fn(), $isStreaming: { get: () => false, listen: () => {} } }))
vi.mock('@/utils/agentUtils', () => ({ queryAgent: vi.fn() }))
vi.mock('@/assets/agents/agents', () => ({ agents: [] }))
vi.mock('@/utils/ragUtils', () => ({ initializeOramaDb: vi.fn(), searchOramaDb: vi.fn() }))
vi.mock('@/utils/imageUtils', () => ({ generateImageFromPrompt: vi.fn() }))

describe('no import cycle (fresh module graph, both orders)', () => {
  beforeEach(() => vi.resetModules())

  it('codeModeTools first, then registry and toolsStore', async () => {
    const cm = await import('../tools/codeModeTools.js')
    const idx = await import('../tools/index.js')
    const store = await import('@/stores/toolsStore.js')
    expect(cm.codeModeTools.length).toBe(2)
    expect(idx.tools.map((t) => t.id)).toEqual(expect.arrayContaining(['run-script', 'describe-api']))
    expect(store.getToolById('run-script')).toBeTruthy()
  })

  it('toolsStore first, then codeModeTools', async () => {
    const store = await import('@/stores/toolsStore.js')
    const cm = await import('../tools/codeModeTools.js')
    expect(store.getToolById('describe-api')).toBeTruthy()
    expect(cm.createCodeModeTools({}).map((t) => t.id)).toEqual(['run-script', 'describe-api'])
  })

  it('registry first, then codeModeTools; ids stay unique', async () => {
    const idx = await import('../tools/index.js')
    await import('../tools/codeModeTools.js')
    const ids = idx.tools.map((t) => t.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
})

describe('the direct check-layout of a code-mode agent', () => {
  beforeEach(() => vi.resetModules())

  it("SRS-20 FR-7.1: the Drawer's runtime has check-layout with toModelOutput", async () => {
    const store = await import('@/stores/toolsStore.js')
    const { resolveAgentToolset } = await import('@/codeMode/agentMode.js')
    const { drawerAgent } = await import('../agents/drawerAgent.js')
    await store.initializeTools()
    const { toolIds } = resolveAgentToolset(drawerAgent, { engineAvailable: true })
    const tool = store.getToolsByIds(toolIds).find((t) => t.id === 'check-layout')
    expect(typeof tool?.instance?.toModelOutput).toBe('function')
    expect(drawerAgent.system).toContain('Call check-layout as a tool, not inside a script')
  })
})
