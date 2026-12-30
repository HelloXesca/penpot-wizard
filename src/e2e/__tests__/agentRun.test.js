import { describe, it, expect, vi } from 'vitest'
import { createAgentRunner, flattenCalls, turnData, RAG_TOOL_ID, DESIGN_STYLES_SKILL_ID } from '../agentRun.js'
import { addSkillChecks } from '../skillsChecks.js'

function setup({ turnsMessages, failSend } = {}) {
  let agents = [{ id: 'designer', instance: 'orig', executionMode: 'tools', maxSteps: 5 }]
  let skillOn = { x: false }
  let messages = []
  let streaming = []
  const levels = []
  let turn = 0
  const built = []
  const deps = {
    getAgents: () => agents,
    setAgents: (v) => { agents = v },
    buildAgentRuntime: vi.fn(() => ({ tools: { [RAG_TOOL_ID]: 1, 'create-rectangle': 2 }, instructions: 'i' })),
    createAgentInstance: vi.fn((o) => { built.push(Object.keys(o.tools)); return 'new' }),
    withSkillTools: (t) => ({ ...t, read: 3 }),
    createNewConversation: vi.fn(async () => {}),
    sendUserMessage: vi.fn(async () => {
      if (failSend) throw new Error('boom')
      const m = turnsMessages[turn++]
      streaming = m.flatMap((x) => x.toolCalls || [])
      messages = [...messages, { role: 'user' }, ...m]
    }),
    getStreamingToolCalls: () => streaming,
    getMessages: () => messages,
    getSkillOn: () => skillOn,
    commitSkillOn: vi.fn((v) => { skillOn = v; return { ok: true } }),
    setLevel: (l) => levels.push(l),
    now: () => Date.now(),
  }
  return { deps, built, levels, get agents() { return agents }, get skillOn() { return skillOn } }
}

const asst = (content, toolCalls = []) => ({ role: 'assistant', content, toolCalls })

describe('agent-run', () => {
  it('runs follow-ups in the same conversation and reports per-turn data', async () => {
    const t = setup({
      turnsMessages: [
        [asst('one', [{ id: 'a', toolName: 'skill-read', state: 'success', input: { path: '/skills/x/SKILL.md' }, output: 'abcd' }, { id: 'b', toolName: RAG_TOOL_ID, state: 'success', output: { r: 'xy' } }])],
        [asst('two', [{ id: 'c', toolName: 'create-rectangle', state: 'success' }])],
      ],
    })
    const r = await createAgentRunner(t.deps)({ prompt: 'p1', agentId: 'designer', followups: ['p2'], level: 'high' })
    expect(t.deps.createNewConversation).toHaveBeenCalledTimes(1)
    expect(r.turns.map((x) => x.prompt)).toEqual(['p1', 'p2'])
    expect(r.turns[0]).toMatchObject({ skillCalls: 1, toolCalls: 2, lastText: 'one' })
    expect(r.turns[0].skillOutputChars).toBe(4 + JSON.stringify({ r: 'xy' }).length)
    expect(r.turns[1]).toMatchObject({ skillCalls: 0, toolCalls: 1 })
    expect(r.toolCalls).toBe(2) // top-level fields describe the first turn
    expect(r.lastText).toBe('one')
    expect(t.levels).toEqual(['high', 'high'])
    expect(typeof r.firstShapeMs).toBe('number') // create-rectangle succeeded in turn 2
  })

  it('arm skill removes the rag tool and restores the agent; arm rag switches the skill off and restores', async () => {
    const t = setup({ turnsMessages: [[asst('a')], [asst('b')]] })
    const run = createAgentRunner(t.deps)
    await run({ prompt: 'p', agentId: 'designer', arm: 'skill' })
    expect(t.built[0]).toContain('read')
    expect(t.built[0]).not.toContain(RAG_TOOL_ID)
    expect(t.agents[0].instance).toBe('orig')
    await run({ prompt: 'p', agentId: 'designer', arm: 'rag' })
    expect(t.deps.commitSkillOn).toHaveBeenCalledWith({ x: false, [DESIGN_STYLES_SKILL_ID]: false })
    expect(t.skillOn).toEqual({ x: false })
  })

  it('SRS-23 AC-15: turnData counts read/grep/glob and the old names as skill calls', () => {
    const call = (toolName) => ({ toolName, state: 'success', output: 'ab' })
    for (const names of [['read', 'skill-read'], ['grep', 'skill-grep'], ['glob', 'skill-glob']]) {
      const data = turnData('p', [asst('a', [...names.map(call), call('create-rectangle')])])
      expect(data).toMatchObject({ skillCalls: 2, skillOutputChars: 4, toolCalls: 3 })
    }
  })

  it('restores settings when a send throws', async () => {
    const t = setup({ failSend: true })
    const r = await createAgentRunner(t.deps)({ prompt: 'p', agentId: 'designer', arm: 'rag', executionMode: 'code' })
    expect(r).toMatchObject({ ok: false, error: 'boom' })
    expect(t.skillOn).toEqual({ x: false })
    expect(t.agents[0].instance).toBe('orig')
    expect(t.agents[0].executionMode).toBe('tools')
  })

  it('flattens nested calls', () => {
    expect(flattenCalls([{ id: 1, toolCalls: [{ id: 2 }] }]).map((c) => c.id)).toEqual([1, 2])
    expect(turnData('p', []).toolCalls).toBe(0)
  })
})

describe('run-v4 checks', () => {
  const collect = () => {
    const checks = []
    addSkillChecks((group, id, ac, name, run) => checks.push({ group, id, ac, name, run }))
    return checks.filter((c) => c.group === 'v4')
  }
  function fakeDeps({ chipOn = true } = {}) {
    let skills = []
    let messages = []
    let sticky = []
    const off = new Set()
    const d = {
      newConversation: async () => { sticky = [] },
      send: async (text) => {
        const m = /^\/(e2e-useronly)\b/.exec(text)
        const s = skills.find((x) => x.name === m?.[1])
        const hit = chipOn && s && !off.has(s.id)
        if (hit) sticky = [{ skillId: s.id, agentId: 'designer', by: 'user' }]
        messages = [...messages, { role: 'user', content: text, ...(hit ? { skill: s.name } : {}) }, { role: 'assistant', content: 'ok', toolCalls: [] }]
      },
      messages: () => messages,
      conversationId: () => 'c',
      sticky: () => sticky,
      prepareSkill: async () => ({ ok: true, hash: 'h', parsed: {} }),
      addSkill: async (files) => { const name = /name: (\S+)/.exec(files['SKILL.md'])[1]; skills.push({ id: 'p-1', name }); return { ok: true, id: 'p-1' } },
      deleteSkill: (id) => { skills = skills.filter((s) => s.id !== id); off.delete(id) },
      setSkillOn: (id, on) => (on ? off.delete(id) : off.add(id)),
      personalSkills: () => skills,
    }
    return { d, left: () => skills.length, off }
  }

  it('passes when the app behaves and leaves no skill behind', async () => {
    const { d, left } = fakeDeps()
    for (const c of collect()) expect(await c.run({ v4Deps: d }), c.id).toMatchObject({ ok: true })
    expect(left()).toBe(0)
  })

  it('V4-a fails when the skill is not invoked, and still cleans up', async () => {
    const { d, left } = fakeDeps({ chipOn: false })
    const out = await collect().find((c) => c.id === 'V4-a').run({ v4Deps: d })
    expect(out.ok).toBe(false)
    expect(left()).toBe(0)
  })
})
