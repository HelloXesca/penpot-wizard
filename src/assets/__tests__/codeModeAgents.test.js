// SRS-34 FR-6.1: the list that puts a built-in agent in code mode, with the real tools. The tests list
// the two agents themselves, so that they hold with the lines of the switch file off too.
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest'

// the import cycle agentsStore, agentsTools, streaming, tools store does not resolve in a test
vi.mock('@/utils/streamingMessageUtils', () => ({}))
vi.mock('@/utils/agentUtils', () => ({ queryAgent: vi.fn() }))

import { agents } from '@/assets/agents/agents'
import { tools as registry } from '@/assets/tools'
import { scriptableTools } from '@/assets/tools/scriptableTools'
import { buildAgentRuntime, withSkillTools } from '@/stores/agentsStore'
import { initializeTools } from '@/stores/toolsStore'
import { CREATE_ASSET_TOOL_IDS } from '@/projectSearch/createGuard'
import { CODE_MODE_AGENTS, codeModeOf, getsCodeMode, FALLBACK_NOTICE, CODE_MODE_DIRECT_IDS } from '@/codeMode/agentMode'
import { buildFunctionNames } from '@/codeMode/naming'
import { setRelocationBuilt } from '@/utils/relocationSwitch'
import { SWITCHES } from '@/utils/switches'

// SRS-25 §9.4: built and switched off; on here, so that the agents have every tool of their definition
setRelocationBuilt(true)

const LISTED = ['modifier', 'component-builder']
const shipped = [...CODE_MODE_AGENTS]

beforeAll(() => {
  CODE_MODE_AGENTS.splice(0, CODE_MODE_AGENTS.length, ...LISTED)
  return initializeTools()
})
afterAll(() => CODE_MODE_AGENTS.splice(0, CODE_MODE_AGENTS.length, ...shipped))

const listed = () => agents.filter((a) => CODE_MODE_AGENTS.includes(a.id))
const scriptable = new Set(scriptableTools.map((t) => t.id))
const known = new Set(registry.map((t) => t.id))

describe('SRS-34 AC-10: the agents of CODE_MODE_AGENTS', () => {
  it('SRS-34 AC-11: the list as shipped follows the two lines of the switch file', () => {
    expect(shipped).toEqual(LISTED.filter((id) => SWITCHES[id === 'modifier' ? 'scriptsModifier' : 'scriptsComponentBuilder']))
  })

  it('SRS-34 AC-10: a listed agent loses its scriptable tools, keeps the others and has its own on api', () => {
    expect(listed().map((a) => a.id)).toEqual(['modifier', 'component-builder'])
    for (const agent of listed()) {
      const { tools, toolset } = buildAgentRuntime(agent, { engineAvailable: true })
      const ids = Object.keys(tools)
      expect(toolset.effectiveMode).toBe('code')
      const direct = (id) => CREATE_ASSET_TOOL_IDS.has(id) || (id === 'create-page' && agent.id === 'component-builder')
      const creates = agent.toolIds.filter(direct)
      // SRS-38: what can ask before deleting stays direct too
      const asks = agent.toolIds.filter((id) => CODE_MODE_DIRECT_IDS.includes(id))
      expect(ids.filter((id) => scriptable.has(id)).sort()).toEqual([...new Set(['check-layout', ...asks, ...creates])].sort())
      expect(ids).toEqual(expect.arrayContaining(['run-script', 'describe-api', ...agent.toolIds.filter((id) => !scriptable.has(id) && known.has(id))]))
      const own = agent.toolIds.includes('get-shape') ? agent.toolIds : [...agent.toolIds, 'get-shape']
      expect(codeModeOf(agent).apiToolIds).toEqual(own.filter((id) => scriptable.has(id) && !direct(id)))
    }
  })

  it('SRS-34 AC-10: the tools that ask before creating stay direct, so the card still shows (SRS-23 AC-19)', () => {
    const builder = listed()[1]
    const { tools } = buildAgentRuntime(builder, { engineAvailable: true })
    expect(Object.keys(tools)).toEqual(expect.arrayContaining(['create-component', 'duplicate-component']))
    expect(codeModeOf(builder).apiToolIds).not.toContain('create-component')
  })

  it('SRS-34 AC-10: a listed ComponentBuilder opens a new page by a tool call, so the user gets theirs back', () => {
    const [modifier, builder] = listed()
    expect(Object.keys(buildAgentRuntime(builder, { engineAvailable: true }).tools)).toContain('create-page')
    expect(codeModeOf(builder).apiToolIds).not.toContain('create-page')
    // no way back is known for the others, so nothing changes for them
    expect(modifier.toolIds.filter((id) => id === 'create-page').every((id) => codeModeOf(modifier).apiToolIds.includes(id))).toBe(true)
  })

  it('SRS-34 AC-10: every api function the instructions of a listed agent name is on its api', () => {
    const names = buildFunctionNames(scriptableTools.map((t) => t.id))
    for (const agent of listed()) {
      const { instructions } = buildAgentRuntime(agent, { engineAvailable: true })
      const onApi = new Set(codeModeOf(agent).apiToolIds.map((id) => names.get(id)))
      const named = [...new Set([...instructions.matchAll(/\bapi\.(\w+)/g)].map((m) => m[1]))]
      expect(named).toContain('getShape')
      expect(named.filter((name) => !onApi.has(name)), agent.id).toEqual([])
    }
  })

  it('SRS-34 AC-10: no instruction names a tool the agent cannot call, directly or on api', () => {
    for (const agent of listed()) {
      const { tools, instructions } = buildAgentRuntime(agent, { engineAvailable: true })
      const can = new Set([...Object.keys(withSkillTools(tools)), ...codeModeOf(agent).apiToolIds])
      const named = registry.map((t) => t.id).filter((id) => id.includes('-') && new RegExp(`(?<![\\w-])${id}(?![\\w-])`).test(instructions))
      // the reuse text names tools an agent may lack, in code mode or not
      const before = new Set([...agent.toolIds, 'run-script', 'describe-api'])
      expect(named.filter((id) => !can.has(id) && before.has(id)), agent.id).toEqual([])
      expect(named.length).toBeGreaterThan(0)
    }
  })

  it('SRS-34 AC-10: the rules say scripts make every change, not single tools', () => {
    for (const agent of listed()) {
      const { tools, instructions } = buildAgentRuntime(agent, { engineAvailable: true })
      expect(instructions).toContain('Every change to the design goes through run-script')
      expect(instructions).not.toContain('single tools for one-off edits')
      expect(tools['run-script'].description).not.toContain('single-operation tools')
    }
    expect(buildAgentRuntime(listed()[1], { engineAvailable: true }).instructions).toContain('api.convertToComponent')
    const drawer = buildAgentRuntime(agents.find((a) => a.id === 'drawer'), { engineAvailable: true })
    expect(drawer.instructions).toContain('single tools for one-off edits')
  })

  it('SRS-34 AC-10: the Modifier has its script rules and 40 steps only while it is listed', () => {
    const modifier = listed()[0]
    const on = buildAgentRuntime(modifier, { engineAvailable: true })
    expect(on.instructions).toContain('Never return a page or a whole shape')
    expect(on.maxSteps).toBe(40)
    expect(modifier.scriptHint.length).toBeLessThanOrEqual(700)
    CODE_MODE_AGENTS.splice(0, 1)
    const off = buildAgentRuntime(modifier, { engineAvailable: true })
    CODE_MODE_AGENTS.unshift('modifier')
    expect(off.instructions).not.toContain('Never return a page or a whole shape')
    expect(off.maxSteps).toBeUndefined() // DEFAULT_MAX_STEPS
    // listed, but with its single tools for want of an engine: one call is one step there
    expect(buildAgentRuntime(modifier, { engineAvailable: false }).maxSteps).toBeUndefined()
  })

  it('SRS-34 AC-10: without an engine they have their classic tools and the notice', () => {
    for (const agent of listed()) {
      const { tools, toolset } = buildAgentRuntime(agent, { engineAvailable: false })
      expect(Object.keys(tools).sort()).toEqual(agent.toolIds.filter((id) => known.has(id)).sort())
      expect(toolset.notice).toBe(FALLBACK_NOTICE)
    }
  })

  it('SRS-34 AC-10: an agent off the list, or a user\'s own, keeps its mode', () => {
    for (const agent of agents.filter((a) => !CODE_MODE_AGENTS.includes(a.id) && a.id !== 'drawer')) {
      expect(buildAgentRuntime(agent, { engineAvailable: true }).toolset.effectiveMode).toBe('hybrid')
    }
    expect(getsCodeMode({ id: 'modifier', isUserCreated: true })).toBe(false)
  })
})
