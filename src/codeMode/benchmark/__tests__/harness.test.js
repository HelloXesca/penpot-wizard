// @vitest-environment node
// @covers AC-2 NFR-4
// WP-3.3: the benchmark harness in dry-run (scripted model) over the fake host: metrics structure,
// checkers (perfect solution passes, broken one fails), spend guards and key hygiene.
import { describe, it, expect, vi } from 'vitest'

vi.mock('@/utils/pluginUtils', () => import('@/plugin/inRealmPluginUtils'))

import { runBenchmark, runOne, redact, estimateCostUsd, PRICES, MODES } from '../harness'
import { TASKS, getTask } from '../tasks'
import { createScriptedModel, scriptedPlanFor } from '../scriptedModel'
import { formatTable, toJson } from '../report'

const dryModel = ({ task, mode }) => createScriptedModel(scriptedPlanFor(task, mode))

describe('dry-run over all tasks and modes', () => {
  it('produces the metric structure, passes every checker and shows code mode using fewer steps', async () => {
    const report = await runBenchmark({ makeModel: dryModel, runs: 2 })
    expect(report.runs).toHaveLength(TASKS.length * MODES.length * 2)
    for (const r of report.runs) {
      expect(r).toEqual(expect.objectContaining({
        task: expect.any(String), mode: expect.stringMatching(/^(classic|code)$/), run: expect.any(Number),
        steps: expect.any(Number), inputTokens: expect.any(Number), outputTokens: expect.any(Number),
        wallMs: expect.any(Number), toolCalls: expect.any(Number), shapesCreated: expect.any(Number),
        passed: true, failedChecks: [], error: null, costUsd: expect.any(Number),
      }))
      expect(r.steps).toBeGreaterThan(1)
    }
    expect(report.aggregates).toHaveLength(TASKS.length * MODES.length)
    expect(report.comparison).toHaveLength(TASKS.length)
    for (const c of report.comparison) {
      expect(c.stepsRatio).toBeGreaterThan(1)
      expect(c.classicPassRate).toBe(1)
      expect(c.codePassRate).toBe(1)
    }
    const code = report.runs.filter((r) => r.mode === 'code')
    expect(code.every((r) => r.scriptRuns === 1 && r.scriptErrors === 0)).toBe(true)
    expect(report.runs.find((r) => r.task === 'pricing-card-grid' && r.mode === 'code').shapesCreated).toBe(31)
    expect(report.meta.aborted).toBeNull()
  }, 60_000)
})

describe('checkers', () => {
  for (const task of TASKS) {
    for (const mode of MODES) {
      it(`${task.id}/${mode}: a scripted perfect solution passes`, async () => {
        const r = await runOne({ task, mode, model: dryModel({ task, mode }), modelId: 'gpt-4o-mini', maxSteps: 25 })
        expect(r.error).toBeNull()
        expect(r.failedChecks).toEqual([])
        expect(r.passed).toBe(true)
      })
      it(`${task.id}/${mode}: a broken solution (last 4 shapes missing) fails`, async () => {
        const model = createScriptedModel(scriptedPlanFor(task, mode, { drop: 4 }))
        const r = await runOne({ task, mode, model, modelId: 'gpt-4o-mini', maxSteps: 25 })
        expect(r.passed).toBe(false)
        expect(r.failedChecks.length).toBeGreaterThan(0)
      })
    }
  }

  it('an empty page fails every task', () => {
    for (const t of TASKS) expect(t.check([]).passed).toBe(false)
  })
})

describe('spend guards', () => {
  it('stops a run at --max-steps', async () => {
    const task = getTask('icon-grid')
    const loop = () => (function* () { while (true) yield [{ toolName: 'get-current-page', input: {} }] })()
    const r = await runOne({ task, mode: 'classic', model: createScriptedModel(loop), modelId: 'gpt-4o-mini', maxSteps: 4 })
    expect(r.steps).toBe(4)
    expect(r.hitStepCap).toBe(true)
    expect(r.passed).toBe(false)
  })

  it('aborts the whole benchmark when the estimated budget is exceeded', async () => {
    const report = await runBenchmark({ makeModel: dryModel, runs: 3, budgetUsd: 0.0001 })
    expect(report.meta.aborted).toMatch(/budget exceeded/)
    expect(report.runs.length).toBeLessThan(TASKS.length * MODES.length * 3)
    expect(report.runs.length).toBeGreaterThan(0)
  })

  it('has a price table for gpt-4o-mini and gpt-4.1-mini', () => {
    expect(Object.keys(PRICES)).toEqual(expect.arrayContaining(['gpt-4o-mini', 'gpt-4.1-mini']))
    expect(estimateCostUsd('gpt-4o-mini', 1_000_000, 1_000_000)).toBeCloseTo(0.75)
    expect(estimateCostUsd('gpt-4.1-mini', 1_000_000, 0)).toBeCloseTo(0.4)
    expect(estimateCostUsd('unknown-model', 1_000_000, 0)).toBeGreaterThan(0.4)
  })
})

describe('key hygiene', () => {
  const FAKE_KEY = 'sk-proj-TESTKEY1234567890abcdefXYZ'
  it('redacts key-like strings, bearer tokens and an explicit secret', () => {
    const out = redact(`401 for ${FAKE_KEY}; Authorization: Bearer abc.def-ghi_jkl123; apiKey="zzzzzzzzzz1"; plain-secret-value`, 'plain-secret-value')
    expect(out).not.toContain(FAKE_KEY)
    expect(out).not.toMatch(/abc\.def/)
    expect(out).not.toContain('zzzzzzzzzz1')
    expect(out).not.toContain('plain-secret-value')
  })

  it('a model error that echoes the key never reaches results, table or JSON', async () => {
    const task = getTask('icon-grid')
    const { MockLanguageModelV3 } = await import('ai/test')
    const model = new MockLanguageModelV3({ doGenerate: async () => { throw new Error(`Incorrect API key provided: ${FAKE_KEY}`) } })
    const report = await runBenchmark({ tasks: [task.id], modes: ['code'], makeModel: () => model, secret: FAKE_KEY })
    expect(report.runs[0].error).toMatch(/redacted/)
    const printed = formatTable(report) + toJson(report)
    expect(printed).not.toContain(FAKE_KEY)
    expect(printed).not.toMatch(/sk-[A-Za-z0-9_-]{8,}/)
    expect(printed).not.toMatch(/authorization|bearer/i)
  })

  it('the dry-run report contains no key-like strings', async () => {
    const report = await runBenchmark({ makeModel: dryModel, tasks: ['icon-grid'] })
    const printed = formatTable(report) + toJson(report)
    expect(printed).not.toMatch(/sk-[A-Za-z0-9_-]{8,}/)
    expect(printed).not.toMatch(/api[-_]?key/i)
  })
})
