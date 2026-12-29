import { describe, it, expect, vi } from 'vitest'

vi.mock('@/stores/agentsStore', () => ({ getAgentById: vi.fn(), setActiveAgent: vi.fn(), $activeAgent: {}, initializeAgents: vi.fn() }))
vi.mock('@/stores/activeConversationStore', async () => {
  const { atom } = await import('nanostores')
  return {
    getActiveConversationId: vi.fn(),
    $activeConversationId: atom('conv'), $activeConversationMessages: atom([]), // SRS-24 FR-10: read by aiReviewStore
    setReviewClaimer: () => {}, patchMessageReviews: () => {},
  }
})
vi.mock('@/stores/streamingMessageStore', () => ({ setPendingHandoff: vi.fn(), abortCurrentStream: vi.fn() }))
vi.mock('@/utils/agentUtils', () => ({ queryAgent: vi.fn() }))
vi.mock('@/assets/agents/agents', () => ({ agents: [] }))
vi.mock('@/utils/ragUtils', () => ({ initializeOramaDb: vi.fn(), searchOramaDb: vi.fn() }))
vi.mock('@/utils/imageUtils', () => ({ generateImageFromPrompt: vi.fn() }))

describe('tool registry', () => {
  it('keeps every pre-existing tool id and adds get-shape', async () => {
    const { tools } = await import('../tools/index.js')
    const ids = tools.map((t) => t.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of ['get-user-data', 'get-current-page', 'get-fonts', 'get-selected-shapes', 'get-device-size-presets',
      'generate-image', 'create-rectangle', 'modify-board', 'create-tokens-set', 'get-icon-list', 'draw-icon']) {
      expect(ids).toContain(id)
    }
    expect(ids).toContain('get-shape')
    expect(tools.find((t) => t.id === 'create-rectangle').group).toBe('shapes')
  })

  it('scriptable tools exclude LLM, agent, rag, icon and user-data tools', async () => {
    const { scriptableTools } = await import('../tools/scriptableTools.js')
    const ids = scriptableTools.map((t) => t.id)
    for (const id of ['get-user-data', 'generate-image', 'set-image-from-url', 'draw-icon', 'get-icon-list']) {
      expect(ids).not.toContain(id)
    }
    expect(ids).toContain('get-shape')
  })
})
