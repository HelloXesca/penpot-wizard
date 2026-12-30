import { describe, it, expect } from 'vitest'
import { buildSpeedRecord, summarizeRuns, createSpeedStore, SPEED_RUNS_CAP } from '../speedRecord.js'

const entry = (id, agentId, extra = {}) => ({ id, agentId, modelId: 'vendor/m-1', inputTokens: 100, cachedInputTokens: 10, outputTokens: 20, reasoningTokens: 1, cost: 0.25, costSource: 'provider', ...extra })
const script = (toolCallId, extra = {}) => ({ toolCallId, toolName: 'run-script', state: 'success', input: { code: 'abcd' }, output: { success: true }, ...extra })
const delegated = {
  toolCallId: 'd', toolName: 'drawer', state: 'success', toolCalls: [script('s1')],
}
const base = { agentId: 'web-projects-director', agentIds: ['web-projects-director', 'drawer'], ok: true, totalMs: 9000 }

describe('SRS-34 speed record', () => {
  it('SRS-34 AC-1: tokens and steps are counted per agent, sub-agents included', () => {
    const r = buildSpeedRecord({
      ...base,
      calls: [delegated, { ...delegated, toolCallId: 'd2', toolCalls: [] }],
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
    expect(r.toolNames).toEqual({ drawer: 2, 'run-script': 1 })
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
    const calls = [delegated, script('s2')]
    const timings = [{ toolCallId: 's1', waitMs: 5, runMs: 7, codeChars: 4, ok: true, errorType: null }, { toolCallId: 's2', waitMs: 5000, runMs: 0, codeChars: 4, ok: false, errorType: 'Busy' }]
    const r = buildSpeedRecord({ ...base, calls, scriptTimings: timings })
    expect(r.scripts).toMatchObject([{ agentId: 'drawer', waitMs: 5, runMs: 7 }, { agentId: 'web-projects-director', waitMs: 5000, errorType: 'Busy' }])
    expect(r.scriptChars).toBe(8)
    const without = buildSpeedRecord({ ...base, calls })
    expect(without.scripts).toMatchObject([{ agentId: 'drawer', codeChars: 4, waitMs: null, runMs: null }, { agentId: 'web-projects-director' }])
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
      calls: [
        script('s', { input: { code: `${secret} ${key}` }, output: { success: false, result: secret, error: { type: 'ScriptError', message: secret } }, error: secret }),
        { toolCallId: 'x', toolName: `${secret} invented tool`, input: { prompt: secret }, output: key },
        { ...delegated, input: { task: secret }, output: secret },
      ],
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
