// SRS-8 AC-6: the real ToolLoopAgent and createAgentInstance with a mock model.
// <skills>, <loaded_skills> and activeTools follow the turn snapshot without a rebuild; an agent
// with no visible skills gets byte-for-byte its previous instructions; a sub-agent sees only its
// own skills; a SKILL.md read becomes a skill use (FR-7.3).
import { describe, it, expect, vi, beforeEach, beforeAll } from 'vitest'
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
const toolCallStream = (id, toolName, input, inputEvents) => simulateReadableStream({ chunks: [
  { type: 'stream-start', warnings: [] },
  ...(inputEvents ? [
    { type: 'tool-input-start', id, toolName },
    { type: 'tool-input-delta', id, delta: JSON.stringify(input) },
    { type: 'tool-input-end', id },
  ] : []),
  { type: 'tool-call', toolCallId: id, toolName, input: JSON.stringify(input) },
  { type: 'finish', finishReason: { unified: 'tool-calls', raw: 'tool_calls' }, usage },
] })
const toolResults = (prompt) => prompt.filter((m) => m.role === 'tool').flatMap((m) => m.content.map((p) => p.output?.value))

/** One shared model; the system prompt says which agent runs, `script` says what it does. */
const nextStep = ({ prompt, tools }) => {
  const system = prompt.find((m) => m.role === 'system')?.content ?? ''
  const who = /AGENT=(\w+)/.exec(system)?.[1]
  const results = toolResults(prompt)
  calls.push({ who, system, prompt, tools: (tools ?? []).map((t) => t.name), results })
  const step = (script[who] ?? [])[results.length]
  return { who, step, id: `${who}${results.length}` }
}
const model = new MockLanguageModelV3({
  doStream: async (options) => {
    const { who, step, id } = nextStep(options)
    return { stream: step ? toolCallStream(id, step.tool, step.input, step.inputEvents) : textStream(`${who} done`) }
  },
  doGenerate: async (options) => {
    const { who, step, id } = nextStep(options)
    return {
      content: step ? [{ type: 'tool-call', toolCallId: id, toolName: step.tool, input: JSON.stringify(step.input) }] : [{ type: 'text', text: `${who} done` }],
      finishReason: step ? { unified: 'tool-calls', raw: 'tool_calls' } : { unified: 'stop', raw: 'stop' },
      usage,
      warnings: [],
    }
  },
})

// SRS-8 behaviour, and the old tool names: project search (on by default since SRS-23 step 3) is off
// here. With it on, the tools stay even without skills (skillFs.test.js).
const { setProjectSearchOn } = await import('@/projectSearch/switch')
setProjectSearchOn(false)
const { createAgentInstance, buildAgentRuntime, withSkillTools, $agentsData, setActiveAgent } = await import('@/stores/agentsStore')
const { sendQueryToAgentTool } = await import('@/assets/tools/agentsTools')
const { skillFsTools } = await import('@/assets/tools/skillFsTools')
const { setTurnSkills, getTurnSkillUses, clearTurnSkills } = await import('@/stores/streamingMessageStore')
const { SKILLS_PREAMBLE } = await import('@/skills/resolve')
const { initializeTools, storedToolOutput } = await import('@/stores/toolsStore')
const { convertMessagesForAgent } = await import('@/utils/messagesForAgentUtils')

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
    expect(first.tools.sort()).toEqual(['draw', 'glob', 'grep', 'read'])

    // next turn, the user turned everything off: same instance
    setTurnSkills({ perAgent: { a: view() } })
    await collect(await a.stream({ prompt: 'hi', experimental_context: { delegationChain: ['a'] } }))
    expect(calls.at(-1).system).toBe('AGENT=a')
    expect(calls.at(-1).tools).toEqual(['draw'])
  })

  it('reads a skill through the real tools and records the load as a use', async () => {
    const brand = mk('brand', 'Always use #ff0000.')
    setTurnSkills({ perAgent: { a: view([brand]) } })
    script.a = [{ tool: 'read', input: { path: '/skills/brand/SKILL.md' } }]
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
      { tool: 'read', input: { path: '/skills/theirs/SKILL.md' } },
      { tool: 'glob', input: { pattern: '/skills/*/SKILL.md' } },
    ]
    await collect(await parent.stream({ prompt: 'go', experimental_context: { delegationChain: ['parent'] } }))
    const childCalls = calls.filter((c) => c.who === 'child')
    expect(childCalls[0].system).toContain('/skills/mine/SKILL.md')
    expect(childCalls[0].system).not.toContain('theirs')
    const [readTheirs, globbed] = childCalls.at(-1).results
    expect(readTheirs).toMatchObject({ success: false, message: expect.stringMatching(/^No such file: \/skills\/theirs\/SKILL\.md\. /) })
    expect(globbed.payload.paths.map((p) => p.path)).toEqual(['/skills/mine/SKILL.md'])
  })
})

// The agents here are built by our own code, with the registered tools.
describe('SRS-23 AC-15 (FR-1.1, D-1): old tool names run the new tools', () => {
  const SENT = ['draw', 'glob', 'grep', 'read']
  const READ = { path: '/skills/brand/SKILL.md' }
  const ctx = (agentId = 'a') => ({ experimental_context: { delegationChain: [agentId] } })
  const build = (agentId, extra = {}) => {
    const rt = buildAgentRuntime({ id: agentId, system: `AGENT=${agentId}`, toolIds: [], delegates: false })
    return createAgentInstance({ instructions: rt.instructions, tools: { ...withSkillTools(rt.tools), ...extra }, agentId })
  }
  const chunksOf = async (stream) => { const out = []; for await (const c of stream.fullStream) out.push(c); return out }
  const textOf = (chunks) => chunks.filter((c) => c.type === 'text-delta').map((c) => c.text).join('')
  const sent = () => calls.map((c) => [...c.tools].sort())
  const uses = () => getTurnSkillUses().map(({ agentId, skillId, by }) => ({ agentId, skillId, by }))
  const brand = mk('brand', 'Always use #ff0000.')
  const snapshot = { perAgent: { a: view([brand]) } }
  const BRAND_USE = [{ agentId: 'a', skillId: 'p-brand', by: 'read' }]

  /** One turn of agent "a": the given tool calls, then the answer. */
  const turn = async (steps, options = {}, turnSnapshot = snapshot) => {
    calls.length = 0
    setTurnSkills(turnSnapshot)
    script.a = steps
    const chunks = await chunksOf(await build('a', { draw }).stream({ prompt: 'logo', ...ctx(), ...options }))
    return { chunks, results: calls.at(-1).results, uses: uses() }
  }

  beforeAll(async () => { await initializeTools() })

  it('SRS-23 list-comments names grep on all comments only for an agent with grep, with project search on', () => {
    const rt = buildAgentRuntime({ id: 'a', system: '', toolIds: ['list-comments'], delegates: false })
    const plain = rt.tools['list-comments'].description
    expect(plain).toContain('not of the whole file')
    expect(plain).not.toContain('/project/comments')
    expect(withSkillTools(rt.tools)['list-comments'].description).toBe(plain)
    setProjectSearchOn(true)
    try {
      expect(withSkillTools(rt.tools)['list-comments'].description).toContain('use grep with path "/project/comments"')
      expect(rt.tools['list-comments'].description).toBe(plain)
    } finally {
      setProjectSearchOn(false)
    }
  })

  it('SRS-23 AC-15 stream: skill-read gives the result of read, under the name read', async () => {
    const runs = {}
    for (const name of ['skill-read', 'read']) {
      const run = await turn([{ tool: name, input: READ, inputEvents: true }])
      runs[name] = run.results
      expect(run.uses).toEqual(BRAND_USE)
      expect(sent()).toEqual([SENT, SENT])
      const history = calls[1].prompt.filter((m) => m.role === 'assistant').flatMap((m) => m.content).filter((p) => p.type === 'tool-call')
      expect(history.map((p) => p.toolName)).toEqual(['read'])
      expect(run.chunks.find((c) => c.type === 'tool-input-start').toolName).toBe(name)
      expect(run.chunks.find((c) => c.type === 'tool-call').toolName).toBe('read')
      const result = run.chunks.find((c) => c.type === 'tool-result')
      expect(result.toolName).toBe('read')
      expect(storedToolOutput(result.toolName, result.output).payload).not.toHaveProperty('content')
    }
    expect(runs['skill-read'][0].payload.content).toContain('Always use #ff0000.')
    expect(runs['skill-read']).toEqual(runs.read)
  })

  it('SRS-23 AC-15 generate: skill-read gives the result of read, under the name read', async () => {
    const runs = {}
    for (const name of ['skill-read', 'read']) {
      calls.length = 0
      setTurnSkills(snapshot)
      script.a = [{ tool: name, input: READ }]
      const out = await build('a', { draw }).generate({ prompt: 'logo', ...ctx() })
      runs[name] = calls.at(-1).results
      expect(out.steps[0].toolCalls[0].toolName).toBe('read')
      expect(uses()).toEqual(BRAND_USE)
      expect(sent()).toEqual([SENT, SENT])
    }
    expect(runs['skill-read'][0].success).toBe(true)
    expect(runs['skill-read']).toEqual(runs.read)
  })

  it('SRS-23 AC-15 a file skill that names the old tools, not edited, can call all three', async () => {
    const old = mk('old', 'Use skill-glob, skill-grep and skill-read.', { id: 'f-old', scope: 'file' })
    const turnSnapshot = { perAgent: { a: view([old]) } }
    const steps = (names) => [
      { tool: names[0], input: { pattern: '/skills/*/SKILL.md' } },
      { tool: names[1], input: { pattern: 'skill-read' } },
      { tool: names[2], input: { path: '/skills/old/SKILL.md' } },
    ]
    const before = await turn(steps(['skill-glob', 'skill-grep', 'skill-read']), {}, turnSnapshot)
    const after = await turn(steps(['glob', 'grep', 'read']), {}, turnSnapshot)
    expect(before.results.map((r) => r.success)).toEqual([true, true, true])
    expect(before.results).toEqual(after.results)
  })

  it('SRS-23 AC-15 with no visible skills, both names are "no such tool"', async () => {
    for (const name of ['skill-read', 'read']) {
      const run = await turn([{ tool: name, input: READ }], {}, { perAgent: { a: view() } })
      expect(run.chunks.find((c) => c.type === 'tool-error').error).toMatch(/unavailable tool|no such tool/i)
      expect(run.uses).toEqual([])
      expect(sent()).toEqual([['draw'], ['draw']])
    }
  })

  it('SRS-23 AC-15 an old name with invalid input is a tool error, and the agent goes on', async () => {
    const run = await turn([{ tool: 'skill-read', input: {} }])
    expect(run.chunks.find((c) => c.type === 'tool-error').error).toMatch(/Invalid input for tool read\b/)
    expect(run.chunks.filter((c) => c.type === 'tool-result')).toEqual([])
    expect(run.uses).toEqual([])
    expect(calls).toHaveLength(2)
    expect(textOf(run.chunks)).toBe('a done')
  })

  it('SRS-23 AC-4 AC-15 a sub-agent using old names sees only its own skills', async () => {
    const parent = build('parent', { 'send-query-to-agent': send })
    const child = build('child')
    $agentsData.set([{ id: 'parent', instance: parent }, { id: 'child', instance: child, delegates: false }])
    setActiveAgent('parent')
    setTurnSkills({ perAgent: { parent: view([mk('theirs')]), child: view([mk('mine')]) } })
    script.parent = [{ tool: 'send-query-to-agent', input: { agentId: 'child', query: 'go' } }]
    script.child = [
      { tool: 'skill-read', input: { path: '/skills/theirs/SKILL.md' } },
      { tool: 'skill-glob', input: { pattern: '/skills/*/SKILL.md' } },
    ]
    await collect(await parent.stream({ prompt: 'go', ...ctx('parent') }))
    const childCalls = calls.filter((c) => c.who === 'child')
    expect([...childCalls[0].tools].sort()).toEqual(['glob', 'grep', 'read'])
    const [readTheirs, globbed] = childCalls.at(-1).results
    expect(readTheirs).toMatchObject({ success: false, message: expect.stringMatching(/^No such file: \/skills\/theirs\/SKILL\.md\. /) })
    expect(globbed.payload.paths.map((p) => p.path)).toEqual(['/skills/mine/SKILL.md'])
  })

  it('SRS-23 AC-15 an old saved chat is reopened and continued', async () => {
    const stored = [
      { role: 'user', content: 'logo' },
      { role: 'assistant', content: 'Done', toolCalls: [{ toolCallId: 'o1', toolName: 'skill-read', state: 'success', input: READ, output: { success: true, payload: { path: READ.path } } }] },
      { role: 'user', content: 'again' },
    ]
    const run = await turn([{ tool: 'skill-read', input: READ }], { prompt: undefined, messages: convertMessagesForAgent(stored) })
    expect(calls[0].prompt.filter((m) => m.role === 'tool')).toEqual([])
    expect(JSON.stringify(calls[0].prompt)).not.toContain('tool-call')
    expect(run.results[0].payload.content).toContain('Always use #ff0000.')
    expect(run.uses).toEqual(BRAND_USE)
  })
})
