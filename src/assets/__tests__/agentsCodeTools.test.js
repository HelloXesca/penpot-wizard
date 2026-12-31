import { describe, it, expect } from 'vitest'
import { agents } from '../agents/agents.js'
import { resolveAgentToolset, CODE_MODE_AGENTS } from '@/codeMode/agentMode.js'

// Every predefined agent can run scripts. Drawer is in code mode, and so are the hybrid agents of
// CODE_MODE_AGENTS (SRS-34 FR-6.1); the others keep all their classic tools next to
// run-script/describe-api (SRS-3 FR-7.2).
describe('code execution for every predefined agent', () => {
  it.each(agents.map((a) => [a.id, a]))('%s gets run-script and describe-api', (_id, agent) => {
    const r = resolveAgentToolset(agent, { engineAvailable: true })
    expect(r.codeToolsEnabled).toBe(true)
    expect(r.toolIds).toEqual(expect.arrayContaining(['run-script', 'describe-api']))
  })

  it.each(agents.filter((a) => a.id !== 'drawer' && !CODE_MODE_AGENTS.includes(a.id)).map((a) => [a.id, a]))('%s is hybrid and keeps every classic tool', (_id, agent) => {
    expect(agent.executionMode).toBe('hybrid')
    const r = resolveAgentToolset(agent, { engineAvailable: true })
    expect(r.toolIds).toEqual(expect.arrayContaining(agent.toolIds))
  })

  it('without a script engine every agent falls back to its classic tools', () => {
    for (const agent of agents) {
      const r = resolveAgentToolset(agent, { engineAvailable: false })
      expect(r.toolIds).not.toContain('run-script')
      expect(r.fallback).toBe(true)
    }
  })
})
