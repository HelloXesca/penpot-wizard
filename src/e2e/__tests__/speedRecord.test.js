import { describe, it, expect } from 'vitest'
import { buildSpeedRecord, lintKeysOf, summarizeRuns, createSpeedStore, SPEED_RUNS_CAP } from '../speedRecord.js'
import { buildView } from '@/stores/beautyLintStore'
import { $guardrailsV2 } from '@/stores/settingsStore'
import { lintDesign } from '@/plugin/beautyLint'
import { searchResults } from '@/plugin/__tests__/srs17Fixtures'

const entry = (id, agentId, extra = {}) => ({ id, agentId, modelId: 'vendor/m-1', inputTokens: 100, cachedInputTokens: 10, outputTokens: 20, reasoningTokens: 1, cost: 0.25, costSource: 'provider', ...extra })
const script = (toolCallId, extra = {}) => ({ toolCallId, toolName: 'run-script', state: 'success', input: { code: 'abcd' }, output: { success: true }, ...extra })
// as the chat stores it: the tool is always send-query-to-agent, the target is in its input
const delegated = {
  toolCallId: 'd', toolName: 'send-query-to-agent', state: 'success', input: { agentId: 'drawer', query: 'q' },
  output: { success: true, message: 'Received response from agent "drawer".', payload: 'done' }, toolCalls: [script('s1')],
}
const director = (...toolCalls) => [{ agentId: 'web-projects-director', toolCalls }]
const base = { agentId: 'web-projects-director', agentIds: ['web-projects-director', 'drawer'], ok: true, totalMs: 9000 }

describe('SRS-34 speed record', () => {
  it('SRS-34 AC-1: tokens and steps are counted per agent, sub-agents included', () => {
    const r = buildSpeedRecord({
      ...base,
      messages: director(delegated, { ...delegated, toolCallId: 'd2', toolCalls: [] }, {
        // refused (the shape of agentsTools.js): not a run
        toolCallId: 'd3', toolName: 'send-query-to-agent', state: 'success', input: { agentId: 'drawer', query: 'q' },
        output: { success: false, message: 'no', payload: { error: 'turn-budget', delegationChain: ['web-projects-director'] } },
      }),
      callTimes: new Map([['d', { start: 100, end: 1100 }], ['d2', { start: 200, end: 700 }]]),
      usageEntries: [entry('1', 'web-projects-director'), entry('2', 'drawer'), entry('3', 'drawer', { calls: 3 }), entry('4', 'background')],
    })
    expect(r.agents).toMatchObject([
      { agentId: 'web-projects-director', runs: 1, totalMs: 9000, steps: 1, inputTokens: 100 },
      { agentId: 'drawer', runs: 2, totalMs: 1500, steps: 4, inputTokens: 200, cachedInputTokens: 20, outputTokens: 40, reasoningTokens: 2, costUsd: 0.5 },
      { agentId: 'background', runs: 0, totalMs: null, steps: 1 },
    ])
    expect(r.tokens).toEqual({ inputTokens: 400, cachedInputTokens: 40, outputTokens: 80, reasoningTokens: 4 })
    expect(r.models).toEqual(['vendor/m-1'])
    expect(r.toolNames).toEqual({ 'send-query-to-agent': 3, 'run-script': 1 })
    const noLedger = buildSpeedRecord({ ...base })
    expect(noLedger.agents[0]).toMatchObject({ steps: null, inputTokens: null, costUsd: null })
    expect(noLedger.tokens.inputTokens).toBeNull()
  })

  it('SRS-34 AC-1: the cost is null when no price is known and partial when one call has none', () => {
    const unknown = entry('u', 'drawer', { cost: null, costSource: 'unknown' })
    expect(buildSpeedRecord({ ...base, usageEntries: [unknown] }).cost).toEqual({ usd: null, estimated: false, partial: true })
    expect(buildSpeedRecord({ ...base, usageEntries: [unknown, entry('e', 'drawer', { costSource: 'estimate' })] }).cost)
      .toEqual({ usd: 0.25, estimated: true, partial: true })
    expect(buildSpeedRecord({ ...base }).cost).toEqual({ usd: null, estimated: false, partial: false })
  })

  it('SRS-34 AC-1: each script has its agent, its wait and its run time', () => {
    const messages = director(delegated, script('s2'))
    const timings = [{ toolCallId: 's1', waitMs: 5, runMs: 7, codeChars: 4, ok: true, errorType: null }, { toolCallId: 's2', waitMs: 5000, runMs: 0, codeChars: 4, ok: false, errorType: 'Busy' }]
    const r = buildSpeedRecord({ ...base, messages, scriptTimings: timings })
    expect(r.scripts).toMatchObject([{ agentId: 'drawer', waitMs: 5, runMs: 7 }, { agentId: 'web-projects-director', waitMs: 5000, errorType: 'Busy' }])
    expect(r.scriptChars).toBe(8)
    const without = buildSpeedRecord({ ...base, messages })
    expect(without.scripts).toMatchObject([{ agentId: 'drawer', codeChars: 4, waitMs: null, runMs: null }, { agentId: 'web-projects-director' }])
  })

  it('SRS-34 AC-1: the calls are listed in order of their start, with counts only', () => {
    const drew = script('s1', { output: { success: true, createdShapeIds: ['a', 'b'] } })
    const failed = script('s2', { output: { success: false } })
    const r = buildSpeedRecord({
      ...base, messages: director({ ...delegated, toolCalls: [failed, drew] }),
      callTimes: new Map([['d', { start: 5, end: 90 }], ['s1', { start: 10, end: 20 }], ['s2', { start: 30, end: 40 }]]),
    })
    expect(r.calls).toEqual([
      { tool: 'send-query-to-agent', agentId: 'web-projects-director', screen: null, changed: null, boards: null, startMs: 5, endMs: 90, ok: true, codeChars: 0, created: null, saved: null },
      { tool: 'run-script', agentId: 'drawer', screen: null, changed: true, boards: null, startMs: 10, endMs: 20, ok: true, codeChars: 4, created: 2, saved: null },
      { tool: 'run-script', agentId: 'drawer', screen: null, changed: false, boards: null, startMs: 30, endMs: 40, ok: false, codeChars: 4, created: null, saved: null },
    ])
  })

  it('SRS-34 AC-1: a finding the agent dismissed is still left, not fixed', () => {
    const { findings } = lintDesign(searchResults())
    const result = { findings, units: [], scope: { kind: 'page' } }
    const view = (dismissed) => buildView({ result }, { ignored: {}, dismissed }, $guardrailsV2.get())
    const before = lintKeysOf(view({}))
    expect(before.length).toBeGreaterThan(1)
    const after = lintKeysOf(view({ [before[0]]: { reason: 'intended' } }))
    expect([...after].sort()).toEqual([...before].sort())
  })

  it('SRS-34 AC-1: the values of phases 5 and 6 are present and null', () => {
    expect(buildSpeedRecord({ ...base }).edit).toStrictEqual({ readMs: null, planMs: null, writeMs: null, checkMs: null, findingsFixed: null, findingsLeft: null, doneBy: null })
  })

  it('SRS-34 AC-1: the record holds no message, design content or key', () => {
    const secret = 'SENTINEL text of the person'
    const key = 'sk-test-sentinel-not-a-key'
    const r = buildSpeedRecord({
      ...base,
      prompt: 'A',
      messages: director(
        script('s', { input: { code: `${secret} ${key}` }, output: { success: false, result: secret, error: { type: 'ScriptError', message: secret } }, error: secret }),
        { toolCallId: 'x', toolName: `${secret} invented tool`, input: { prompt: secret }, output: key },
        { ...delegated, input: { agentId: 'drawer', query: secret }, output: secret },
      ),
      usageEntries: [entry('1', 'drawer', { label: secret, apiKey: key, costKey: secret })],
      scriptTimings: [{ toolCallId: 's', code: secret, errorType: secret }],
    })
    const text = JSON.stringify(r)
    expect(text).not.toContain('SENTINEL')
    expect(text).not.toContain(key)
    expect(r.toolNames.other).toBe(1)
  })

  it('SRS-34 AC-1: the summary gives the median and every value', () => {
    const run = (totalMs, extra = {}) => buildSpeedRecord({ ...base, prompt: 'A', level: 'low', totalMs, usageEntries: [entry('1', 'drawer')], ...extra })
    const s = summarizeRuns([
      run(4000, { firstShape: { ms: 1000, source: 'probe' } }), run(2000), run(10000, { firstShape: { ms: 3000, source: 'probe' } }), run(3000),
      run(1, { ok: false }), buildSpeedRecord({ ...base }),
    ])
    expect(Object.keys(s)).toEqual(['A'])
    expect(s.A).toMatchObject({ n: 4, failed: 1 })
    expect(s.A.median).toMatchObject({ totalMs: 3500, firstShapeMs: 2000, steps: 1, inputTokens: 100, costUsd: 0.25 })
    expect(s.A.values.totalMs).toEqual([4000, 2000, 10000, 3000])
    expect(s.A.counts).toMatchObject({ totalMs: 4, firstShapeMs: 2 })
    expect(s.A.row).toBe('| Baseline | A | vendor/m-1, low | - | 2.0 s | 3.5 s | 1 | 100 / 10 / 20 | 0.0 s / 0.0 s | 0.2500 | 4: 4.0, 2.0, 10.0, 3.0 s |')
  })

  it('SRS-34 AC-1: the last runs are kept, and a full or broken storage does not stop a run', () => {
    const data = new Map()
    const storage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) }
    const store = createSpeedStore(storage)
    for (let i = 0; i < SPEED_RUNS_CAP + 2; i += 1) store.save({ i })
    expect(createSpeedStore(storage).all()).toHaveLength(SPEED_RUNS_CAP)
    expect(store.clear()).toBe(SPEED_RUNS_CAP)
    const broken = createSpeedStore({ getItem: () => '{', setItem: () => { throw new Error('full') } })
    broken.save({ i: 1 })
    expect(broken.all()).toEqual([{ i: 1 }])
  })
})

describe('SRS-34 FR-8: a run that used build-screens', () => {
  const screen = (i, extra = {}) => ({
    toolCallId: `b:${i}`, toolName: 'build-screen', state: 'success', input: { agentId: 'drawer', screen: `${i}` },
    output: { success: true, payload: { status: 'done' } },
    toolCalls: [script(`s${i}`, { output: { success: true, createdShapeIds: ['a'], saved: true } })], ...extra,
  })
  const never = { toolCallId: 'b:4', toolName: 'build-screen', state: 'error', input: { agentId: 'drawer' }, output: { success: false, payload: { status: 'stopped' } } }
  const messages = director({ toolCallId: 'b', toolName: 'build-screens', state: 'success', input: {}, toolCalls: [0, 1, 2, 3].map((i) => screen(i)).concat(never) })
  const callTimes = new Map([
    ...[0, 1, 2, 3].flatMap((i) => [[`b:${i}`, { start: 100, end: 900 + i }], [`s${i}`, { start: 200 + i, end: 300 }]]),
    ['b:4', { start: 100, end: 100 }],
  ])
  const timings = [0, 1, 2, 3].map((i) => ({ toolCallId: `s${i}`, waitMs: i, runMs: 10, codeChars: 4, ok: true }))

  it('counts the Drawers\' calls and scripts for drawer, not for the director', () => {
    const r = buildSpeedRecord({ ...base, messages, callTimes, scriptTimings: timings })
    expect(r.scripts.map((s) => s.agentId)).toEqual(Array(4).fill('drawer'))
    expect(r.agents.find((a) => a.agentId === 'drawer')).toMatchObject({ runs: 4 })
    expect(r.calls.filter((c) => c.tool === 'run-script').map((c) => c.saved)).toEqual([true, true, true, true])
  })

  it('has a row per screen and the overlap of the build', () => {
    const r = buildSpeedRecord({ ...base, messages, callTimes, scriptTimings: timings })
    expect(r.screens).toHaveLength(5)
    expect(r.screens[1]).toEqual({
      index: 1, status: 'done', startMs: 100, firstCallMs: 201, endMs: 901, calls: 1, scripts: 1,
      scriptWaitMs: 1, scriptRunMs: 10, codeChars: 4, created: 1, firstContentMs: 300, drawnMs: 300, readyMs: 300,
    })
    expect(r.build).toEqual({ calls: 1, screens: 5, boardsMs: 100, maxAtOnce: 4 })
  })

  it('spike 6.17: tells drawn, ready and a change without new shapes apart', () => {
    const code = (id, text, output = { success: true, stats: { opsSucceeded: 0 } }) => script(id, { input: { code: text }, output })
    const toolCalls = [
      code('draw', 'penpot.createRectangle()', { success: true, createdShapeIds: ['r1'] }),
      { toolCallId: 'look', toolName: 'check-layout', state: 'success', input: {}, output: { success: true } },
      code('move', 'const s = penpot.currentPage.getShapeById("r1"); s.x = 4'),
      code('read', 'return penpot.currentPage.getShapeById("r1").x'),
      code('undone', 'x.y = 1', { success: false, createdShapeIds: ['r2'], undo: { rolledBack: true } }),
    ]
    const times = new Map([['b:0', { start: 0, end: 90 }], ...['draw', 'look', 'move', 'read', 'undone'].map((id, i) => [id, { start: i * 10, end: i * 10 + 5 }])])
    const r = buildSpeedRecord({
      ...base, callTimes: times, boards: [['other'], ['board', 'r1']],
      messages: director({ toolCallId: 'b', toolName: 'build-screens', state: 'success', input: {}, toolCalls: [screen(0, { toolCalls })] }),
    })
    expect(r.calls.filter((c) => c.tool === 'run-script').map((c) => [c.screen, c.changed, c.boards]))
      .toEqual([[0, true, [1]], [0, true, null], [0, false, null], [0, false, []]])
    expect(r.screens[0]).toMatchObject({ firstContentMs: 5, drawnMs: 5, readyMs: 25, endMs: 90 })
    expect(r.boards).toEqual([{ index: 0, firstContentMs: null, lastCreateMs: null }, { index: 1, firstContentMs: 5, lastCreateMs: 5 }])
  })

  it('spike 6.17: has a row per model step, with the screen of each Drawer', () => {
    const t0 = Date.now()
    const drawer = `s_${(t0 + 100).toString(36)}_aaaa`
    const boss = `s_${t0.toString(36)}_bbbb`
    const step = (id, agentId, at, inputTokens) => entry(id, agentId, { at: t0 + at, inputTokens })
    const r = buildSpeedRecord({
      ...base, startedAt: t0,
      messages: director({
        toolCallId: 'b', toolName: 'build-screens', state: 'success', input: {},
        toolCalls: [0, 1].map((i) => screen(i, { input: { agentId: 'drawer', boardId: `board-${i}` } })),
      }),
      usageEntries: [step(`${drawer}:1`, 'drawer', 900, 300), step(`${boss}:0`, 'web-projects-director', 60, 100), step(`${drawer}:0`, 'drawer', 500, 200), entry('img', 'background', { at: t0, kind: 'image' })],
      streams: [{ boardId: 'board-1', steps: [{ startAt: t0 + 110, inputTokens: 200, outputTokens: 20 }] }],
      variant: { on: true, t1: 'rules', t2: false },
    })
    expect(r.steps.map((s) => [s.agentId, s.screen, s.startMs, s.endMs, s.inputTokens, s.usd])).toEqual([
      ['web-projects-director', null, 0, 60, 100, 0.25],
      ['drawer', 1, 110, 500, 200, 0.25],
      ['drawer', 1, 500, 900, 300, 0.25],
    ])
    expect(r.variant).toEqual({ on: true, t1: 'rules', t2: false })
  })

  it('a run without build-screens has no screens', () => {
    const r = buildSpeedRecord({ ...base, messages: director(delegated) })
    expect(r.screens).toEqual([])
    expect(r.build).toBeNull()
  })
})

describe('SRS-34 AC-9: the use of ui in the speed record', () => {
  it('SRS-34 AC-9: ui calls and the characters of the model\'s own functions are counted, no content kept', () => {
    const code = 'function box(a) { return a; }\nconst text = async (s) => s;\nawait ui.box("p"); await ui . text("p", "secret words"); [1].map((n) => n);'
    const r = buildSpeedRecord({
      ...base,
      messages: director(script('a', { input: { code } }), script('b', { input: { code: 'function (' } })),
    })
    expect(r.uiCalls).toBe(2)
    expect(r.helperChars).toBe('function box(a) { return a; }'.length + 'text = async (s) => s'.length)
    expect(JSON.stringify(r)).not.toContain('secret words')
    expect(buildSpeedRecord({ ...base })).toMatchObject({ uiCalls: 0, helperChars: 0 })
    expect(summarizeRuns([{ ...r, prompt: 'A' }]).A.median).toMatchObject({ uiCalls: 2 })
  })
})
