import { describe, it, expect } from 'vitest'
import { resolveAgentToolset, selectApiTools, RUN_SCRIPT_ID, DESCRIBE_API_ID, CODE_MODE_DIRECT_IDS } from '../agentMode.js'
import { scriptableTools } from '@/assets/tools/scriptableTools.js'

const classic = ['get-current-page', 'create-rectangle', 'generate-image', 'send-query-to-agent']
const agent = (executionMode) => ({ id: 'a', toolIds: classic, ...(executionMode ? { executionMode } : {}) })

describe('FR-7.1/7.2 mode matrix (resolveAgentToolset)', () => {
  it('AC-10: no executionMode returns the list unchanged', () => {
    for (const engineAvailable of [true, false]) {
      const r = resolveAgentToolset(agent(), { engineAvailable })
      expect(r.toolIds).toEqual(classic)
      expect(r.codeToolsEnabled).toBe(false)
      expect(r.fallback).toBe(false)
    }
  })
  it('tools: list unchanged, even when run-script is already in it', () => {
    expect(resolveAgentToolset(agent('tools'), { engineAvailable: true }).toolIds).toEqual(classic)
  })
  it('an unknown mode behaves as tools', () => {
    expect(resolveAgentToolset(agent('turbo'), { engineAvailable: true }).toolIds).toEqual(classic)
  })
  it('hybrid: classic list plus run-script and describe-api', () => {
    const r = resolveAgentToolset(agent('hybrid'), { engineAvailable: true })
    expect(r.toolIds).toEqual([...classic, RUN_SCRIPT_ID, DESCRIBE_API_ID])
    expect(r.effectiveMode).toBe('hybrid')
  })
  it('code: run-script, describe-api and only tools that are not scriptable', () => {
    const r = resolveAgentToolset(agent('code'), { engineAvailable: true })
    expect(r.toolIds).toEqual(['generate-image', 'send-query-to-agent', RUN_SCRIPT_ID, DESCRIBE_API_ID])
    const scriptable = new Set(scriptableTools.map((t) => t.id))
    expect(r.toolIds.filter((id) => scriptable.has(id) && !CODE_MODE_DIRECT_IDS.includes(id))).toEqual([])
  })
  it('does not duplicate run-script when the agent already lists it', () => {
    const r = resolveAgentToolset({ toolIds: [RUN_SCRIPT_ID], executionMode: 'hybrid' }, { engineAvailable: true })
    expect(r.toolIds.filter((id) => id === RUN_SCRIPT_ID)).toHaveLength(1)
  })
  it('FR-7.3: engine unavailable falls back to the classic list and sets a notice', () => {
    for (const mode of ['hybrid', 'code']) {
      const r = resolveAgentToolset(agent(mode), { engineAvailable: false })
      expect(r.toolIds).toEqual(classic)
      expect(r.effectiveMode).toBe('tools')
      expect(r.fallback).toBe(true)
      expect(typeof r.notice).toBe('string')
    }
  })
  it('baseToolIds overrides agent.toolIds', () => {
    expect(resolveAgentToolset(agent('hybrid'), { engineAvailable: true, baseToolIds: ['x'] }).toolIds).toEqual(['x', RUN_SCRIPT_ID, DESCRIBE_API_ID])
  })
})

describe('SRS-20 FR-7.1: check-layout in code mode', () => {
  const withLint = { toolIds: ['create-rectangle', 'check-layout', 'get-shape', 'generate-image'] }

  it('SRS-20 FR-7.1: a code-mode agent keeps check-layout as a direct tool and loses the other scriptable tools', () => {
    const r = resolveAgentToolset({ ...withLint, executionMode: 'code' }, { engineAvailable: true })
    expect(r.toolIds).toEqual(['check-layout', 'generate-image', RUN_SCRIPT_ID, DESCRIBE_API_ID])
    expect(CODE_MODE_DIRECT_IDS).toEqual(['check-layout', 'delete-shape', 'modify-tokens-set'])
    // it stays in the script API too
    expect(scriptableTools.map((t) => t.id)).toContain('check-layout')
  })

  it('SRS-20 FR-7.1: hybrid and classic lists are unchanged (SRS-3 AC-10)', () => {
    expect(resolveAgentToolset({ ...withLint, executionMode: 'hybrid' }, { engineAvailable: true }).toolIds).toEqual([...withLint.toolIds, RUN_SCRIPT_ID, DESCRIBE_API_ID])
    expect(resolveAgentToolset(withLint, { engineAvailable: true }).toolIds).toEqual(withLint.toolIds)
  })
})

describe('FR-3.2 selectApiTools', () => {
  it('no filter returns all; groups and ids narrow', () => {
    expect(selectApiTools({}).length).toBe(scriptableTools.length)
    expect(selectApiTools({ apiGroups: ['tokens'] }).every((t) => t.group === 'tokens')).toBe(true)
    expect(selectApiTools({ apiToolIds: ['create-text'] }).map((t) => t.id)).toEqual(['create-text'])
    expect(selectApiTools({ apiGroups: ['shapes'], apiToolIds: ['create-text', 'get-shape'] }).map((t) => t.id)).toEqual(['create-text'])
  })
})
