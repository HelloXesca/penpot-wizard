// SRS-26 FR-6.3: when a copy may be detached.
import { describe, it, expect, vi } from 'vitest'

vi.mock('@/utils/modelUtils', () => ({ createModelInstance: vi.fn() }))
vi.mock('@/utils/streamingMessageUtils', () => ({ StreamHandler: class {} }))

// the store first: the tools and the agents import each other
await import('@/stores/agentsStore')
const { tools } = await import('@/assets/tools/index.js')
const { agents } = await import('@/assets/agents/agents')
const { directorAgents } = await import('@/assets/directorAgents.js')
const { scriptableTools } = await import('@/assets/tools/scriptableTools.js')
const { buildCodeModePrompt } = await import('@/codeMode/prompt.js')

const RULE = 'Detach only when the user asks for it or nothing else can do the task, and say in your reply that you detached it.'

describe('SRS-26 AC-14: the detach rule', () => {
  it('AC-14 (FR-6.3): every agent that has manage-instance gets the rule with the tool', () => {
    const holders = [...agents, ...directorAgents].filter((a) => a.toolIds?.includes('manage-instance'))
    expect(holders.map((a) => a.id)).toEqual(expect.arrayContaining(['modifier', 'component-builder']))
    expect(tools.find((t) => t.id === 'manage-instance').description).toContain(RULE)
  })

  it('AC-14 (FR-6.3): the code-mode prompt has it when place-component is in scope and not when it is out of scope', () => {
    const line = 'Do not detach a copy (shape.detach()) unless the user asks or nothing else can do the task'
    expect(buildCodeModePrompt({ tools: scriptableTools })).toContain(line)
    expect(buildCodeModePrompt({ tools: scriptableTools.filter((t) => t.id !== 'place-component') })).not.toContain(line)
  })
})
