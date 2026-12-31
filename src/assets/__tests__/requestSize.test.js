import { describe, it, expect, vi, beforeAll } from 'vitest'

// the import cycle agentsStore, agentsTools, streaming, tools store does not resolve in a test
vi.mock('@/utils/streamingMessageUtils', () => ({}))
vi.mock('@/utils/agentUtils', () => ({ queryAgent: vi.fn() }))

import { agents } from '@/assets/agents/agents'
import { buildAgentRuntime, withSkillTools } from '@/stores/agentsStore'
import { initializeTools } from '@/stores/toolsStore'
import { requestSize } from '@/utils/requestSize'
import { CODE_MODE_AGENTS } from '@/codeMode/agentMode'

const LIMIT = 60_000
// FR-6.3: Modifier and ComponentBuilder change mode only if they pass the gate; one that keeps its mode
// (taken out of CODE_MODE_AGENTS) is not held to the limit
const KEEPS_ITS_MODE = ['modifier', 'component-builder'].filter((id) => !CODE_MODE_AGENTS.includes(id))

beforeAll(() => initializeTools())

const sizeOf = (agent) => {
  const { tools, instructions } = buildAgentRuntime(agent, { engineAvailable: true })
  return requestSize({ instructions, tools: withSkillTools(tools) })
}

describe('SRS-34 AC-10: the size of every built-in agent\'s request', () => {
  it('SRS-34 AC-10: every built-in agent is within 60,000 characters', () => {
    const sizes = Object.fromEntries(agents.map((a) => [a.id, sizeOf(a)]))
    process.stdout.write(`\nrequest sizes: ${JSON.stringify(sizes)}\n`)
    for (const [id, size] of Object.entries(sizes)) {
      if (!KEEPS_ITS_MODE.includes(id)) expect(size, id).toBeLessThanOrEqual(LIMIT)
    }
  })
})
