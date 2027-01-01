// SRS-34 phase 2: each unit is taken out by emptying its one list. With both lists empty, the
// instructions and the tools of every built-in agent are those of before the phase, byte for byte.
// The hashes are those of the branch without the phase (joint repairs, 1 January 2027). A later, wanted change of a prompt or
// a tool updates them with `vitest -u`.
import { describe, it, expect, vi, beforeAll } from 'vitest'
import { createHash } from 'node:crypto'

// the import cycle agentsStore, agentsTools, streaming, tools store does not resolve in a test
vi.mock('@/utils/streamingMessageUtils', () => ({}))
vi.mock('@/utils/agentUtils', () => ({ queryAgent: vi.fn() }))

import { agents } from '@/assets/agents/agents'
import { buildAgentRuntime, withSkillTools } from '@/stores/agentsStore'
import { initializeTools } from '@/stores/toolsStore'
import { toolSchemaText } from '@/utils/requestSize'
import { UI_HELPER_AGENT_IDS } from '@/codeMode/uiHelpers'
import { CODE_MODE_AGENTS } from '@/codeMode/agentMode'

beforeAll(async () => {
  // both emptied, as the units are taken out
  UI_HELPER_AGENT_IDS.length = 0
  CODE_MODE_AGENTS.length = 0
  await initializeTools()
})

const hashOf = (agent) => {
  const { tools, instructions } = buildAgentRuntime(agent, { engineAvailable: true })
  const sent = Object.entries(withSkillTools(tools)).map(([id, t]) => [id, t.description, toolSchemaText(t)])
  return createHash('sha256').update(JSON.stringify([instructions, sent])).digest('hex').slice(0, 16)
}

describe('SRS-34 AC-9: phase 2 switched off leaves every agent as before', () => {
  it('SRS-34 AC-9: instructions and tools of every built-in agent are unchanged', () => {
    expect(Object.fromEntries(agents.map((a) => [a.id, hashOf(a)]))).toMatchSnapshot()
  })
})
