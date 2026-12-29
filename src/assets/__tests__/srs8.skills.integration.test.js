// SRS-8 AC-6: the real ToolLoopAgent and createAgentInstance with a mock model.
// <skills>, <loaded_skills> and activeTools follow the turn snapshot without a rebuild; an agent
// with no visible skills gets byte-for-byte its previous instructions; a sub-agent sees only its
// own skills; a SKILL.md read becomes a skill use (FR-7.3).
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { MockLanguageModelV3 } from 'ai/test'
import { tool, simulateReadableStream } from 'ai'

let script = {}
const calls = []
vi.mock('@/utils/modelUtils', () => ({
  createModelInstance: vi.fn(() => model),
}))
vi.mock('@/assets/agents/agents', () => ({ agents: [] }))
vi.mock('@/utils/streamingMessageUtils', () => ({
  StreamHandler: class {
    constructor(stream) { this.stream = stream }
    async handleStream() { let t = ''; for await (const c of this.stream) if (c.type === 'text-delta') t += c.text; return t }
  },
}))
vi.mock('@/stores/activeConversationStore', async () => {
  const { atom } = await import('nanostores')
  return {
    getActiveConversationId: () => 'conv',
    $activeConversationId: atom('conv'), $activeConversationMessages: atom([]), // SRS-24 FR-10: read by aiReviewStore
    setReviewClaimer: () => {}, patchMessageReviews: () => {},
  }
})

const usage = { inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 1, text: 1, reasoning: 0 } }
const textStream = (text) => simulateReadableStream({ chunks: [
  { type: 'stream-start', warnings: [] },
  { type: 'text-start', id: 't' }, { type: 'text-delta', id: 't', delta: text }, { type: 'text-end', id: 't' },
  { type: 'finish', finishReason: { unified: 'stop', raw: 'stop' }, usage },
] })
const toolCallStream = (id, toolName, input) => simulateReadableStream({ chunks: [
  { type: 'stream-start', warnings: [] },
  { type: 'tool-call', toolCallId: id, toolName, input: JSON.stringify(input) },
  { type: 'finish', finishReason: { unified: 'tool-calls', raw: 'tool_calls' }, usage },
] })
const toolResults = (prompt) => prompt.filter((m) => m.role === 'tool').flatMap((m) => m.content.map((p) => p.output?.value))

/** One shared model; the system prompt says which agent runs, `script` says what it does. */
const model = new MockLanguageModelV3({
  doStream: async ({ prompt, tools }) => {
    const system = prompt.find((m) => m.role === 'system')?.content ?? ''
    const who = /AGENT=(\w+)/.exec(system)?.[1]
    const results = toolResults(prompt)
    calls.push({ who, system, tools: (tools ?? []).map((t) => t.name), results })
    const steps = script[who] ?? []
    const step = steps[results.length]
    return { stream: step ? toolCallStream(`${who}${results.length}`, step.tool, step.input) : textStream(`${who} done`) }
  },
})

const { createAgentInstance, $agentsData, setActiveAgent } = await import('@/stores/agentsStore')
const { sendQueryToAgentTool } = await import('@/assets/tools/agentsTools')
const { skillFsTools } = await import('@/assets/tools/skillFsTools')
const { setTurnSkills, getTurnSkillUses, clearTurnSkills } = await import('@/stores/streamingMessageStore')
const { SKILLS_PREAMBLE } = await import('@/skills/resolve')

const skillTools = Object.fromEntries(skillFsTools.map((d) => [d.id, tool({ description: d.description, inputSchema: d.inputSchema, execute: d.function })]))
const draw = tool({ description: 'draw', inputSchema: sendQueryToAgentTool.inputSchema.partial(), execute: async () => ({ success: true }) })
const send = tool({ description: 'send', inputSchema: sendQueryToAgentTool.inputSchema, execute: sendQueryToAgentTool.function })

const mk = (name, body = `Rules of ${name}.`, extra = {}) => ({
  id: `p-${name}`, scope: 'personal', name, description: `About ${name}`, body, hash: `sha256-${name}`,
  files: { 'SKILL.md': `---\nname: ${name}\ndescription: About ${name}\n---\n${body}\n` }, ...extra,
})
const view = (listed = [], { loaded = [], visible } = {}) => ({ listed, loaded, visible: visible ?? [...new Set([...listed, ...loaded])], reAdded: [], invoked: null })
const collect = async (stream) => { let t = ''; for await (const c of stream.fullStream) if (c.type === 'text-delta') t += c.text; return t }

let a
beforeEach(() => {
  script = {}
  calls.length = 0
  clearTurnSkills()
  a = createAgentInstance({ instructions: 'AGENT=a', tools: { draw, ...skillTools }, agentId: 'a' })
})

describe('SRS-8 AC-6', () => {
  it('an agent with no visible skills gets exactly its instructions, and no skill tools', async () => {
    await collect(await a.stream({ prompt: 'hi', experimental_context: { delegationChain: ['a'] } }))
    setTurnSkills({ perAgent: { a: view() } })
    await collect(await a.stream({ prompt: 'hi', experimental_context: { delegationChain: ['a'] } }))
    for (const c of calls) {
      expect(c.system).toBe('AGENT=a')
      expect(c.tools).toEqual(['draw'])
    }
  })

  it('<skills>, <loaded_skills> and activeTools follow the snapshot, with no rebuild', async () => {
    const brand = mk('brand')
    const naming = mk('naming')
    setTurnSkills({ perAgent: { a: view([brand], { loaded: [naming] }) } })
    await collect(await a.stream({ prompt: 'hi', experimental_context: { delegationChain: ['a'] } }))
    const first = calls.at(-1)
    expect(first.system.startsWith('AGENT=a\n\n<skills>\n' + SKILLS_PREAMBLE)).toBe(true)
    expect(first.system).toContain('- brand: About brand (/skills/brand/SKILL.md)')
    expect(first.system).toContain('<loaded_skills>')
    expect(first.system).toContain('<skill name="naming" scope="personal" hash="sha256-naming">\nRules of naming.\n</skill>')
    expect(first.tools.sort()).toEqual(['draw', 'skill-glob', 'skill-grep', 'skill-read'])

    // next turn, the user turned everything off: same instance
    setTurnSkills({ perAgent: { a: view() } })
    await collect(await a.stream({ prompt: 'hi', experimental_context: { delegationChain: ['a'] } }))
    expect(calls.at(-1).system).toBe('AGENT=a')
    expect(calls.at(-1).tools).toEqual(['draw'])
  })

  it('reads a skill through the real tools and records the load as a use', async () => {
    const brand = mk('brand', 'Always use #ff0000.')
    setTurnSkills({ perAgent: { a: view([brand]) } })
    script.a = [{ tool: 'skill-read', input: { path: '/skills/brand/SKILL.md' } }]
    expect(await collect(await a.stream({ prompt: 'logo', experimental_context: { delegationChain: ['a'] } }))).toBe('a done')
    const result = calls.at(-1).results[0]
    expect(result.success).toBe(true)
    expect(result.payload.content).toContain('Always use #ff0000.')
    expect(getTurnSkillUses()).toEqual([expect.objectContaining({ agentId: 'a', skillId: 'p-brand', by: 'read' })])
  })

  it('a sub-agent sees only its own skills', async () => {
    const mine = mk('mine')
    const theirs = mk('theirs')
    const parent = createAgentInstance({ instructions: 'AGENT=parent', tools: { 'send-query-to-agent': send, ...skillTools }, agentId: 'parent' })
    const child = createAgentInstance({ instructions: 'AGENT=child', tools: { ...skillTools }, agentId: 'child' })
    $agentsData.set([{ id: 'parent', instance: parent }, { id: 'child', instance: child, delegates: false }])
    setActiveAgent('parent')
    setTurnSkills({ perAgent: { parent: view([theirs]), child: view([mine]) } })
    script.parent = [{ tool: 'send-query-to-agent', input: { agentId: 'child', query: 'go' } }]
    script.child = [
      { tool: 'skill-read', input: { path: '/skills/theirs/SKILL.md' } },
      { tool: 'skill-glob', input: { pattern: '/skills/*/SKILL.md' } },
    ]
    await collect(await parent.stream({ prompt: 'go', experimental_context: { delegationChain: ['parent'] } }))
    const childCalls = calls.filter((c) => c.who === 'child')
    expect(childCalls[0].system).toContain('/skills/mine/SKILL.md')
    expect(childCalls[0].system).not.toContain('theirs')
    const [readTheirs, globbed] = childCalls.at(-1).results
    expect(readTheirs).toMatchObject({ success: false, message: 'No such file: /skills/theirs/SKILL.md' })
    expect(globbed.payload.paths.map((p) => p.path)).toEqual(['/skills/mine/SKILL.md'])
  })
})
