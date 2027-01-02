// SRS-10 FR-14.1, AC-14: every tool an agent is given exists, and the four deletions are for the chat only.
import { describe, it, expect, vi, beforeAll } from 'vitest'

// the import cycle agentsStore, agentsTools, streaming, tools store does not resolve in a test
vi.mock('@/utils/streamingMessageUtils', () => ({}))
vi.mock('@/utils/agentUtils', () => ({ queryAgent: vi.fn() }))
vi.mock('@/utils/pluginUtils', () => ({ sendMessageToPlugin: vi.fn(async () => ({ success: true, message: 'done', payload: { name: 'Home' } })) }))

const { agents } = await import('@/assets/agents/agents')
const { tools } = await import('@/assets/tools')
const { scriptableTools } = await import('@/assets/tools/scriptableTools')
const { APPROVAL_TOOL_IDS } = await import('@/assets/tools/approvalTools')
const { initializeTools, getToolById } = await import('@/stores/toolsStore')
const { selectApiTools } = await import('@/codeMode/agentMode')
const { $pendingApprovals, respondToApproval } = await import('@/stores/approvalStore')
const { sendMessageToPlugin } = await import('@/utils/pluginUtils')
const { relocationBuilt } = await import('@/utils/relocationSwitch')
const { resetTurnBudget } = await import('@/stores/turnBudget')

const CHAT_ONLY = {
  'delete-page': { pageId: 'p1' },
  'delete-component': { componentId: 'c1' },
  'remove-tokens-set': { setId: 's1' },
  'delete-token-theme': { themeId: 't1' },
}

beforeAll(() => initializeTools())

describe('SRS-10 FR-14.1, AC-14: the tools of the built-in agents', () => {
  it('AC-14: every tool id of every built-in agent exists', () => {
    const missing = agents.flatMap((a) => a.toolIds
      .filter((id) => !(id === 'plan-relocation' && !relocationBuilt()) && !getToolById(id))
      .map((id) => `${a.id}: ${id}`))
    expect(missing).toEqual([])
  })

  it('AC-14: the four deletion tools are registered once each', () => {
    for (const id of Object.keys(CHAT_ONLY)) expect(tools.filter((t) => t.id === id), id).toHaveLength(1)
  })

  it('FR-13.1: no tool that needs approval is callable from a script', async () => {
    const scripts = new Set(scriptableTools.map((t) => t.id))
    const pinned = agents.flatMap((a) => a.codeMode?.apiToolIds ?? [])
    const inScope = selectApiTools({}).map((t) => t.id)
    const describeApi = getToolById('describe-api').instance
    let text = JSON.stringify(await describeApi.execute({}, {}))
    for (const group of ['pages', 'components', 'tokens', 'themes']) {
      text += JSON.stringify(await describeApi.execute({ group }, {}))
    }
    for (const id of APPROVAL_TOOL_IDS) {
      expect(scripts.has(id), id).toBe(false)
      expect(pinned, id).not.toContain(id)
      expect(inScope, id).not.toContain(id)
      expect(text, id).not.toMatch(new RegExp(`\\b${id.replace(/-(\w)/g, (_, c) => c.toUpperCase())}\\b`))
    }
  })

  it.each(Object.entries(CHAT_ONLY))('AC-14: %s asks the user first', async (id, input) => {
    const { instance } = getToolById(id)
    // the card reads the name first (SRS-38 FR-3.3), and delete-page the open page (SRS-37 FR-7)
    const deletes = () => sendMessageToPlugin.mock.calls.filter(([type]) => !type.startsWith('READ_'))
    const run = async (answer) => {
      sendMessageToPlugin.mockClear()
      const pending = instance.execute(input, {})
      await vi.waitFor(() => expect($pendingApprovals.get()).toHaveLength(1))
      expect(deletes()).toEqual([])
      respondToApproval($pendingApprovals.get()[0].id, answer)
      return pending
    }
    expect((await run(false)).payload).toEqual({ declined: true })
    expect(deletes()).toEqual([])
    resetTurnBudget() // in the same message a no is not asked about again (SRS-38 FR-5.2)
    expect((await run(true)).success).toBe(true)
    expect(deletes()).toHaveLength(1)
  })
})
