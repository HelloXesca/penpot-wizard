// @covers FR-7.1 AC-9 AC-10
import { describe, it, expect } from 'vitest'
import {
  readCodeModeFields, buildCodeModeFields, getAgentNotice, helpFor, EXECUTION_MODE_OPTIONS, ENGINE_OPTIONS,
} from './agentFormHelpers.js'

describe('FR-7.1 agent form helpers', () => {
  it('FR-7.1: defaults to tools and auto for agents without code mode settings', () => {
    expect(readCodeModeFields(null)).toEqual({ executionMode: 'tools', engine: 'auto' })
    expect(readCodeModeFields({ executionMode: 'bogus', codeMode: { engine: 'x' } })).toEqual({ executionMode: 'tools', engine: 'auto' })
  })

  it('FR-7.1: reads executionMode and codeMode.engine from the agent', () => {
    expect(readCodeModeFields({ executionMode: 'hybrid', codeMode: { engine: 'quickjs' } })).toEqual({ executionMode: 'hybrid', engine: 'quickjs' })
  })

  it('AC-10: defaults write nothing, so classic agents are saved exactly as before', () => {
    expect(buildCodeModeFields({ executionMode: 'tools', engine: 'auto' }, null)).toEqual({})
  })

  it('FR-7.1: writes executionMode and codeMode.engine when set', () => {
    expect(buildCodeModeFields({ executionMode: 'code', engine: 'plugin' }, null)).toEqual({ executionMode: 'code', codeMode: { engine: 'plugin' } })
    expect(buildCodeModeFields({ executionMode: 'hybrid', engine: 'auto' }, null)).toEqual({ executionMode: 'hybrid' })
  })

  it('FR-7.1: keeps other codeMode keys and drops a stale engine', () => {
    const existing = { codeMode: { engine: 'quickjs', limits: { maxOps: 10 } } }
    expect(buildCodeModeFields({ executionMode: 'code', engine: 'auto' }, existing)).toEqual({ executionMode: 'code', codeMode: { limits: { maxOps: 10 } } })
    expect(buildCodeModeFields({ executionMode: 'code', engine: 'plugin' }, existing)).toEqual({ executionMode: 'code', codeMode: { limits: { maxOps: 10 }, engine: 'plugin' } })
  })

  it('FR-7.1: ignores invalid values', () => {
    expect(buildCodeModeFields({ executionMode: 'x', engine: 'y' }, null)).toEqual({})
  })

  it('AC-9: returns the notice of the active agent only', () => {
    const agents = [{ id: 'a', codeModeNotice: 'Code mode is unavailable' }, { id: 'b' }, { id: 'c', codeModeNotice: '  ' }]
    expect(getAgentNotice(agents, 'a')).toBe('Code mode is unavailable')
    expect(getAgentNotice(agents, 'b')).toBeNull()
    expect(getAgentNotice(agents, 'c')).toBeNull()
    expect(getAgentNotice(agents, 'zzz')).toBeNull()
    expect(getAgentNotice(agents, undefined)).toBeNull()
    expect(getAgentNotice(null, 'a')).toBeNull()
  })

  it('FR-7.1: every option has help text', () => {
    for (const o of [...EXECUTION_MODE_OPTIONS, ...ENGINE_OPTIONS]) expect(helpFor(o === undefined ? [] : (EXECUTION_MODE_OPTIONS.includes(o) ? EXECUTION_MODE_OPTIONS : ENGINE_OPTIONS), o.value)).toBeTruthy()
  })
})
