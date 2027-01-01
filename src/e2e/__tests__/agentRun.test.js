import { describe, it, expect, vi } from 'vitest'
import { createAgentRunner, drawFixtureOnEmptySpeedPage, flattenCalls, turnData, RAG_TOOL_ID, DESIGN_STYLES_SKILL_ID } from '../agentRun.js'
import { addSkillChecks } from '../skillsChecks.js'
import { SPEED_PROMPTS } from '../speedPrompts.js'
import { projectSearchOn } from '@/projectSearch/switch.js'
import { CODE_MODE_AGENTS } from '@/codeMode/agentMode.js'
import { UI_HELPER_AGENT_IDS } from '@/codeMode/uiHelpers.js'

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

describe('agent-run speed record (SRS-34)', () => {
  const RECORD_KEYS = ['v', 'prompt', 'agentId', 'level', 'models', 'ok', 'errorType', 'reviewed', 'firstOutputMs', 'firstShapeMs',
    'firstShapeSource', 'totalMs', 'agents', 'tokens', 'cost', 'scripts', 'scriptChars', 'uiCalls', 'helperChars', 'toolNames', 'calls', 'screens', 'build', 'page', 'checks', 'edit']
  const script = (id, extra = {}) => ({
    toolCallId: id, toolName: 'run-script', state: 'success', input: { code: 'return 1' },
    output: { success: true, createdShapeIds: ['s1'] }, ...extra,
  })

  // A turn that takes time: the calls appear after 1 s, end after 2 s and the send returns after 3 s.
  function speedSetup({ toolCalls = [script('t1')], message = {}, probe, outcome = 'done', throws, extra = {} } = {}) {
    let now = 1000
    let listener
    let streaming = null
    let messages = []
    let ledger = [{ id: 'greeting', agentId: 'drawer', inputTokens: 999 }]
    const agents = ['drawer', 'modifier', 'penpot-wizard'].map((id) => ({ id }))
    const saved = []
    const deps = {
      getAgents: () => agents,
      setAgents: () => {},
      createNewConversation: vi.fn(async () => {}),
      sendUserMessage: vi.fn(async () => {
        now += 1000
        streaming = { content: '', toolCalls: toolCalls.map((c) => ({ ...c, state: 'started' })) }
        listener?.()
        now += 1000
        streaming = { content: '', toolCalls }
        listener?.()
        now += 1000
        if (throws) throw new TypeError('quoted request text')
        streaming = null
        ledger = [...ledger, { id: 'e1', agentId: 'drawer', modelId: 'm-1', inputTokens: 100, cachedInputTokens: 40, outputTokens: 20, reasoningTokens: 5, cost: 0.5, costSource: 'provider' }]
        messages = [{ role: 'user' }, { role: 'assistant', content: 'done', toolCalls, level: 'low', ...message }]
        return { outcome }
      }),
      getStreamingToolCalls: () => streaming?.toolCalls || [],
      getStreaming: () => streaming,
      subscribeStreaming: (fn) => { listener = fn; return () => { listener = undefined } },
      getMessages: () => messages,
      getSkillOn: () => ({}),
      commitSkillOn: () => ({ ok: true }),
      setLevel: () => {},
      now: () => now,
      getUsageEntries: () => ledger,
      takeScriptTimings: vi.fn(() => [{ toolCallId: 't1', waitMs: 3, runMs: 40, codeChars: 8, ok: true, errorType: null }]),
      saveSpeedRun: (r) => saved.push(r),
      ...(probe ? { probe } : {}),
      ...extra,
    }
    return { deps, saved, run: (args) => createAgentRunner(deps)(args) }
  }

  // the plugin's reply shapes (e2eSrs34Probe.js)
  const page = (count, extra = {}) => ({ count, pageName: 'E2E-speed-1', hasBoardOfA: false, ...extra })
  const probeOf = (...reads) => {
    let i = 0
    let count = 0
    return {
      watch: vi.fn(async () => page(count)),
      read: vi.fn(async () => {
        const r = reads[Math.min(i++, reads.length - 1)]
        count = r.count
        return r
      }),
      clear: vi.fn(async () => ({ removed: 0 })),
    }
  }

  it('SRS-34 AC-1: agent-run returns every value of FR-1.1', async () => {
    const t = speedSetup()
    const r = await t.run({ prompt: 'p', agentId: 'drawer' })
    expect(Object.keys(r.speed)).toEqual(RECORD_KEYS)
    expect(r.speed).toMatchObject({
      prompt: null, ok: true, level: 'low', models: ['m-1'], firstOutputMs: 1000, totalMs: 3000, scriptChars: 8,
      agents: [{ agentId: 'drawer', totalMs: 3000, steps: 1 }],
      tokens: { inputTokens: 100, cachedInputTokens: 40, outputTokens: 20, reasoningTokens: 5 },
      cost: { usd: 0.5, partial: false },
      scripts: [{ agentId: 'drawer', waitMs: 3, runMs: 40 }],
      edit: { readMs: null, planMs: null, writeMs: null, checkMs: null, findingsFixed: null, findingsLeft: null, doneBy: null },
    })
    expect(r.lastText).toBe('done') // the old fields stay without `speed`
  })

  it('SRS-34 AC-1: the first shape is seen when a script draws it', async () => {
    const probe = probeOf({ count: 1, firstShapeAfterMs: 1200 })
    const r = await speedSetup({ probe }).run({ prompt: 'p', agentId: 'drawer' })
    expect(r.speed).toMatchObject({ firstShapeMs: 1200, firstShapeSource: 'probe', page: { shapesBefore: 0, shapesAfter: 1 } })
  })

  it('SRS-34 AC-1: without the probe the first shape is the end of the first script that drew', async () => {
    const calls = [script('t0', { output: { success: true, createdShapeIds: [] } }), script('t1')]
    const none = await speedSetup({ toolCalls: calls }).run({ prompt: 'p', agentId: 'drawer' })
    expect(none.speed).toMatchObject({ firstShapeMs: 2000, firstShapeSource: 'script-end' })
    const broken = { watch: async () => { throw new Error('no plugin') }, read: async () => { throw new Error('no plugin') } }
    const failed = await speedSetup({ probe: broken }).run({ prompt: 'p', agentId: 'drawer' })
    expect(failed.speed).toMatchObject({ ok: true, firstShapeSource: 'script-end', page: { shapesBefore: null, shapesAfter: null } })
    const tool = await speedSetup({ toolCalls: [{ toolCallId: 'c', toolName: 'create-rectangle', state: 'success' }] }).run({ prompt: 'p', agentId: 'drawer' })
    expect(tool.speed.firstShapeSource).toBe('tool')
    // a probe that saw no new shape stands
    const unchanged = await speedSetup({ probe: probeOf({ count: 0, firstShapeAfterMs: null }) }).run({ prompt: 'p', agentId: 'drawer' })
    expect(unchanged.speed).toMatchObject({ firstShapeMs: null, firstShapeSource: null })
  })

  it('SRS-34 AC-1: a speed run returns the record only', async () => {
    const t = speedSetup({ probe: probeOf({ count: 0 }, { count: 1, firstShapeAfterMs: 900 }) })
    const r = await t.run({ speed: 'A', prompt: 'ignored', agentId: 'ignored' })
    expect(Object.keys(r)).toEqual(['ok', 'speed'])
    expect(r.speed).toMatchObject({ prompt: 'A', agentId: 'drawer', firstShapeMs: 900 })
    expect(t.deps.sendUserMessage).toHaveBeenCalledWith(SPEED_PROMPTS.A.text)
    expect(t.saved).toEqual([r.speed])
    expect(await t.run({ speed: 'Z' })).toMatchObject({ ok: false })
    expect(t.deps.sendUserMessage).toHaveBeenCalledTimes(1)
  })

  it('SRS-34 AC-1: a speed run waits for a cost that arrives late, outside the time', async () => {
    let reads = 0
    const sleep = vi.fn(async () => {})
    // OpenRouter's lookup answers after 2 + 5 + 15 s: the 24th read here
    const entry = () => ({ id: 'l', agentId: 'drawer', generationId: 'g', ...(++reads > 23 ? { cost: 1, costSource: 'lookup' } : { cost: null, costSource: 'unknown' }) })
    let sent = false
    const t = speedSetup({ probe: probeOf({ count: 0 }), extra: { sleep, getUsageEntries: () => (sent ? [entry()] : []) } })
    const send = t.deps.sendUserMessage
    t.deps.sendUserMessage = async (p) => { const out = await send(p); sent = true; return out }
    const r = await t.run({ speed: 'A' })
    expect(sleep).toHaveBeenCalled()
    expect(r.speed).toMatchObject({ totalMs: 3000, cost: { usd: 1, partial: false } })
  })

  it('SRS-34 AC-1: prompt C refuses an empty page and sends nothing', async () => {
    const t = speedSetup({ probe: probeOf({ count: 0 }) })
    const r = await t.run({ speed: 'C' })
    expect(r).toMatchObject({ ok: false, error: expect.stringContaining('empty') })
    expect(t.deps.createNewConversation).not.toHaveBeenCalled()
    expect(t.deps.sendUserMessage).not.toHaveBeenCalled()
  })

  it('SRS-34 AC-1: prompt D sends the text of the fix button for the drawn screen', async () => {
    const runSetupScript = vi.fn(async () => ({ success: true }))
    const keys = [['a', 'b', 'c'], ['c', 'd']]
    const t = speedSetup({
      probe: probeOf({ count: 0 }, { count: 1, firstShapeAfterMs: null }),
      extra: { runSetupScript, fixRequestText: async () => 'Fix these Page check warnings:', lintKeys: async () => keys.shift() },
    })
    const r = await t.run({ speed: 'D' })
    expect(runSetupScript.mock.calls[0][0]).toContain('Search Results')
    expect(t.deps.sendUserMessage).toHaveBeenCalledWith('Fix these Page check warnings:')
    expect(r.speed.edit).toMatchObject({ findingsFixed: 2, findingsLeft: 2, doneBy: 'agent', readMs: null })
    const empty = speedSetup({ probe: probeOf({ count: 0 }), extra: { runSetupScript, fixRequestText: async () => '' } })
    expect(await empty.run({ speed: 'D' })).toMatchObject({ ok: false })
    expect(empty.deps.sendUserMessage).not.toHaveBeenCalled()
  })

  it('SRS-34 AC-11: a gate run draws the fixture first, sends its own words and records the checklist', async () => {
    const runSetupScript = vi.fn(async (code) => (code.includes('const checks') ? { success: true, result: { passed: 2, total: 3 } } : { success: true }))
    const t = speedSetup({
      probe: probeOf({ count: 0 }, { count: 1, firstShapeAfterMs: null }),
      extra: { runSetupScript, fixRequestText: async () => 'not this', lintKeys: async () => ['a'] },
    })
    const r = await t.run({ speed: 'E2' })
    expect(runSetupScript.mock.calls[0][0]).toContain('Search Results')
    expect(t.deps.sendUserMessage).toHaveBeenCalledWith(expect.stringContaining('"Sort chip" to #0F766E'))
    expect(r.speed).toMatchObject({ prompt: 'E2', checks: { passed: 2, total: 3, findings: 1 } })
  })

  it('SRS-34 AC-1: a page that is not a speed page is not cleaned and nothing is sent', async () => {
    const probe = { ...probeOf({ count: 3 }), watch: async () => page(3), clear: vi.fn(async () => { throw new Error('not a speed page') }) }
    const t = speedSetup({ probe })
    expect(await t.run({ speed: 'A', clean: true })).toMatchObject({ ok: false, error: expect.stringContaining('not cleaned') })
    expect(await t.run({ speed: 'A' })).toMatchObject({ ok: false }) // shapes left on the page
    expect(await speedSetup().run({ speed: 'A', clean: true })).toMatchObject({ ok: false }) // nothing can clean
    expect(t.deps.sendUserMessage).not.toHaveBeenCalled()
  })

  it('SRS-34 AC-1: prompt C with clean refuses before anything is removed', async () => {
    const probe = probeOf({ count: 1 })
    const t = speedSetup({ probe })
    expect(await t.run({ speed: 'C', clean: true })).toMatchObject({ ok: false })
    expect(probe.clear).not.toHaveBeenCalled()
    expect(t.deps.sendUserMessage).not.toHaveBeenCalled()
  })

  it('SRS-34 AC-1: a speed run needs the probe, a speed page and, for C, the board of A', async () => {
    const watching = (reply) => ({ watch: async () => reply, read: async () => reply, clear: async () => ({ removed: 0 }) })
    const cases = [
      ['A', undefined],
      ['A', { watch: async () => { throw new Error('no answer') }, read: async () => null }],
      ['A', watching(page(0, { pageName: 'Home' }))],
      ['B', watching(page(0, { pageName: 'Home' }))],
      ['C', watching(page(2))], // shapes, but not the board of A
    ]
    for (const [speed, probe] of cases) {
      const t = speedSetup({ probe })
      expect(await t.run({ speed }), speed).toMatchObject({ ok: false })
      expect(t.deps.createNewConversation).not.toHaveBeenCalled()
      expect(t.deps.sendUserMessage).not.toHaveBeenCalled()
    }
    const ok = speedSetup({ probe: watching(page(1, { hasBoardOfA: true })) })
    expect(await ok.run({ speed: 'C' })).toMatchObject({ ok: true })
  })

  it('SRS-34 AC-1: a Stop during the automatic review is not a good run', async () => {
    let stopped = false
    const t = speedSetup({ probe: probeOf({ count: 0 }), extra: { isUserStopRequested: () => stopped } })
    const send = t.deps.sendUserMessage
    const stored = t.deps.getMessages
    let review = []
    // the review turn, as conversationActionsStore stores it; the run returns the first turn's outcome
    t.deps.sendUserMessage = async (p) => {
      const out = await send(p)
      stopped = true
      review = [{ role: 'system', hidden: true, beautyReview: true }, { role: 'assistant', beautyReview: true, content: 'cancelled', agentId: 'drawer' }]
      return out
    }
    t.deps.getMessages = () => [...stored(), ...review]
    const r = await t.run({ speed: 'A' })
    expect(r).toMatchObject({ ok: false, speed: { errorType: 'Stopped', reviewed: true } })
  })

  it('SRS-34 AC-1: after a handover the first agent keeps its calls and its time', async () => {
    let now = 0
    let listener
    let streaming = null
    let messages = []
    const set = (value) => { streaming = value; listener?.() }
    const first = [script('h1'), { toolCallId: 'p', toolName: 'pass-conversation-to-agent', state: 'started', input: { agentId: 'drawer' } }]
    const t = speedSetup({
      extra: {
        now: () => now,
        takeScriptTimings: () => [{ toolCallId: 'h1', waitMs: 0, runMs: 10, codeChars: 8, ok: true }, { toolCallId: 'h2', waitMs: 0, runMs: 20, codeChars: 8, ok: true }],
        getStreaming: () => streaming,
        getStreamingToolCalls: () => streaming?.toolCalls || [],
        subscribeStreaming: (fn) => { listener = fn; return () => {} },
        getMessages: () => messages,
        // conversationActionsStore: finalizeStreaming drops the first message, then the next agent streams
        sendUserMessage: async () => {
          set({ id: 'm1', agentId: 'penpot-wizard', content: '', toolCalls: first })
          now = 1000
          set(null)
          set({ id: 'm2', agentId: 'drawer', content: '', toolCalls: [script('h2')] })
          now = 4000
          set(null)
          messages = [{ role: 'user' }, { role: 'assistant', agentId: 'drawer', content: 'done', toolCalls: [script('h2')] }]
          return { outcome: 'done' }
        },
      },
    })
    const { speed } = await t.run({ prompt: 'p', agentId: 'penpot-wizard' })
    expect(speed.toolNames).toEqual({ 'run-script': 2, 'pass-conversation-to-agent': 1 })
    expect(speed.scripts.map((x) => x.agentId)).toEqual(['penpot-wizard', 'drawer'])
    expect(speed.agents).toMatchObject([
      { agentId: 'penpot-wizard', runs: 1, totalMs: 1000 },
      { agentId: 'drawer', runs: 1, totalMs: 3000 },
    ])
  })

  it('SRS-34 AC-1: the fixture spike draws on an empty speed page only', async () => {
    const draw = vi.fn(async () => ({ success: true }))
    const probe = (reply) => ({ watch: async () => reply, read: vi.fn(async () => reply) })
    for (const reply of [page(0, { pageName: 'Home' }), page(2), undefined]) {
      await expect(drawFixtureOnEmptySpeedPage(probe(reply), draw)).rejects.toThrow('E2E-speed')
    }
    expect(draw).not.toHaveBeenCalled()
    const empty = probe(page(0))
    await expect(drawFixtureOnEmptySpeedPage(empty, draw)).resolves.toEqual({ success: true })
    expect(empty.read).toHaveBeenCalled() // the watch is stopped
  })

  it('SRS-34 AC-1: a page changed during the greeting stops the run before the message is sent', async () => {
    const probe = probeOf({ count: 0 })
    let watches = 0
    probe.watch = async () => page(0, (watches += 1) > 1 ? { pageName: 'Home' } : {})
    const t = speedSetup({ probe })
    expect(await t.run({ speed: 'A' })).toMatchObject({ ok: false, error: expect.stringContaining('E2E-speed') })
    expect(t.deps.createNewConversation).toHaveBeenCalled()
    expect(t.deps.sendUserMessage).not.toHaveBeenCalled()
    expect(probe.read).toHaveBeenCalledTimes(2) // the second watch is stopped too
  })

  it('SRS-34 AC-1: a failed turn still returns its times', async () => {
    const failed = await speedSetup({ probe: probeOf({ count: 0 }), message: { errorType: 'Network' }, outcome: 'error' }).run({ speed: 'A' })
    expect(failed).toMatchObject({ ok: false, speed: { ok: false, errorType: 'Network', totalMs: 3000 } })
    const stopped = await speedSetup({ probe: probeOf({ count: 0 }), outcome: 'stopped' }).run({ speed: 'A' })
    expect(stopped.speed).toMatchObject({ ok: false, errorType: 'Stopped' })
    const probe = probeOf({ count: 0 })
    const thrown = await speedSetup({ throws: true, probe }).run({ speed: 'A' })
    expect(thrown).toMatchObject({ ok: false, speed: { errorType: 'TypeError', totalMs: 3000, toolNames: { 'run-script': 1 } } })
    expect(JSON.stringify(thrown)).not.toContain('quoted')
    expect(probe.read).toHaveBeenCalled()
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

describe('SRS-26 AC-14: agent-run with project search off', () => {
  it('AC-14: the agent is rebuilt and run with search off, and put back', async () => {
    const t = setup({ turnsMessages: [[asst('a')]] })
    const seen = []
    t.deps.buildAgentRuntime = vi.fn(() => { seen.push(projectSearchOn()); return { tools: { grep: { description: 'on text' } }, instructions: 'i' } })
    t.deps.fileToolDefs = () => [{ id: 'grep', get description() { return projectSearchOn() ? 'on text' : 'off text' }, inputSchema: 's' }]
    const texts = []
    t.deps.createAgentInstance = vi.fn((o) => { texts.push(o.tools.grep.description); return 'new' })
    await createAgentRunner(t.deps)({ prompt: 'p', agentId: 'designer', projectSearch: false })
    expect(seen).toEqual([false])
    expect(texts).toEqual(['off text'])
    expect(projectSearchOn()).toBe(true)
    expect(t.agents[0].instance).toBe('orig')
  })

  it('AC-14: the switch is back on after a run that throws', async () => {
    const t = setup({ failSend: true })
    const r = await createAgentRunner(t.deps)({ prompt: 'p', agentId: 'designer', projectSearch: false })
    expect(r.ok).toBe(false)
    expect(projectSearchOn()).toBe(true)
    expect(t.agents[0].instance).toBe('orig')
  })
})

const shipped = [...CODE_MODE_AGENTS]
const shippedUi = [...UI_HELPER_AGENT_IDS]

describe('SRS-34 phase 2: agent-run fills the lists for one run only', () => {
  const two = () => [
    { id: 'designer', instance: 'orig', maxSteps: 5 },
    { id: 'modifier', instance: 'orig-m' },
  ]

  it('SRS-34 AC-10: the listed agent is rebuilt for the run, and everything is put back', async () => {
    const t = setup({ turnsMessages: [[asst('a')]] })
    t.deps.setAgents(two())
    const seen = []
    t.deps.buildAgentRuntime = vi.fn((a) => { seen.push([a.id, [...CODE_MODE_AGENTS]]); return { tools: {}, instructions: 'i', maxSteps: 40 } })
    t.deps.createAgentInstance = vi.fn((o) => `new-${o.agentId}-${o.maxSteps}`)
    let during
    const send = t.deps.sendUserMessage
    t.deps.sendUserMessage = vi.fn(async (p) => { during = t.agents.map((a) => a.instance); return send(p) })
    await createAgentRunner(t.deps)({ prompt: 'p', agentId: 'designer', phase2: { codeMode: ['modifier', 'no-such-agent'] } })
    expect(seen).toEqual([['modifier', ['modifier']]])
    expect(during).toEqual(['orig', 'new-modifier-40'])
    expect(CODE_MODE_AGENTS).toEqual(shipped)
    expect(t.agents.map((a) => a.instance)).toEqual(['orig', 'orig-m'])
  })

  it('SRS-34 AC-10: a run with empty lists builds again the agents that were listed, so it is a real before', async () => {
    const t = setup({ turnsMessages: [[asst('a')]] })
    t.deps.setAgents(two())
    const seen = []
    t.deps.buildAgentRuntime = vi.fn((a) => { seen.push([a.id, [...CODE_MODE_AGENTS]]); return { tools: {}, instructions: 'i' } })
    CODE_MODE_AGENTS.splice(0, CODE_MODE_AGENTS.length, 'modifier')
    try {
      await createAgentRunner(t.deps)({ prompt: 'p', agentId: 'designer', phase2: {} })
      expect(seen).toEqual([['modifier', []]])
      expect(CODE_MODE_AGENTS).toEqual(['modifier'])
      expect(t.agents.map((a) => a.instance)).toEqual(['orig', 'orig-m'])
    } finally {
      CODE_MODE_AGENTS.splice(0, CODE_MODE_AGENTS.length, ...shipped)
    }
  })

  it('SRS-34 AC-10: the lists are empty again after a run that throws', async () => {
    const t = setup({ failSend: true })
    t.deps.setAgents(two())
    const r = await createAgentRunner(t.deps)({ prompt: 'p', agentId: 'modifier', phase2: { codeMode: ['modifier'] } })
    expect(r.ok).toBe(false)
    expect(CODE_MODE_AGENTS).toEqual(shipped)
    expect(t.agents[1].instance).toBe('orig-m')
  })

  it('SRS-34 AC-9: the helper list is filled for the run and put back', async () => {
    const t = setup({ turnsMessages: [[asst('a')]] })
    const during = []
    const send = t.deps.sendUserMessage
    t.deps.sendUserMessage = vi.fn(async (p) => { during.push([...UI_HELPER_AGENT_IDS]); return send(p) })
    const r = await createAgentRunner(t.deps)({ prompt: 'p', agentId: 'designer', phase2: { ui: ['designer'] } })
    expect(during).toEqual([['designer']])
    expect(r.speed.phase2).toEqual({ codeMode: [], ui: ['designer'] })
    expect(UI_HELPER_AGENT_IDS).toEqual(shippedUi)
    expect(t.agents[0].instance).toBe('orig')
  })

  it('SRS-34 AC-10: the record says which arm the run was', async () => {
    const t = setup({ turnsMessages: [[asst('a')], [asst('a')]] })
    const run = createAgentRunner(t.deps)
    expect((await run({ prompt: 'p', agentId: 'designer', phase2: {} })).speed.phase2).toEqual({ codeMode: [], ui: [] })
    expect((await run({ prompt: 'p', agentId: 'designer' })).speed).not.toHaveProperty('phase2')
  })
})
