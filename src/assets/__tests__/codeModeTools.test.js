import { describe, it, expect, vi, beforeEach } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

const runScriptMock = vi.fn()
vi.mock('@/codeMode/runScript.js', () => ({ runScript: (...a) => runScriptMock(...a) }))

import { createCodeModeTools, codeModeTools } from '../tools/codeModeTools.js'

const get = (tools, id) => tools.find((t) => t.id === id)

describe('FR-1.1 run-script tool', () => {
  beforeEach(() => runScriptMock.mockReset())

  it('is a registry-shaped definition with code, description, onError inputs', () => {
    const t = get(createCodeModeTools({}), 'run-script')
    expect(t.inputSchema.safeParse({ code: 'return 1', description: 'd', onError: 'rollback' }).success).toBe(true)
    expect(t.inputSchema.safeParse({ code: 'return 1' }).success).toBe(true)
    expect(t.inputSchema.safeParse({}).success).toBe(false)
    expect(typeof t.function).toBe('function')
  })

  it('AC-8: execute passes the AI SDK abort signal and returns runScript result unchanged', async () => {
    const out = { success: true, engine: 'plugin', logs: [], stats: {} }
    runScriptMock.mockResolvedValue(out)
    const ctl = new AbortController()
    const t = get(createCodeModeTools({ codeMode: { limits: { maxOps: 10 }, apiGroups: ['shapes'] } }), 'run-script')
    const res = await t.function({ code: 'return 1', onError: 'rollback' }, { abortSignal: ctl.signal, toolCallId: 'tc1' })
    expect(res).toBe(out)
    const arg = runScriptMock.mock.calls[0][0]
    expect(arg.signal).toBe(ctl.signal)
    expect(arg.toolCallId).toBe('tc1')
    expect(arg.code).toBe('return 1')
    expect(arg.onError).toBe('rollback')
    expect(arg.agentCodeMode.limits.maxOps).toBe(10)
    expect(arg.agentCodeMode.apiToolIds).toContain('create-rectangle')
    expect(arg.agentCodeMode.apiToolIds).not.toContain('get-tokens-sets')
    expect(arg.deps.apiFnNames).toContain('createRectangle')
    expect(arg.deps.apiFnNames).not.toContain('getTokensSets')
  })

  it('SRS-34 FR-6.1: only an agent without single tools has empty fields left out', async () => {
    runScriptMock.mockResolvedValue({ success: true })
    for (const ctx of [{}, { singleTools: true }, { singleTools: false }]) {
      await get(createCodeModeTools(ctx), 'run-script').function({ code: 'x' })
    }
    expect(runScriptMock.mock.calls.map(([arg]) => arg.dropEmpty)).toEqual([false, false, true])
  })

  it('works without options (no signal)', async () => {
    runScriptMock.mockResolvedValue({ success: true })
    await get(codeModeTools, 'run-script').function({ code: 'x' })
    expect(runScriptMock.mock.calls[0][0].signal).toBeUndefined()
  })
})

describe('FR-3.1 describe-api tool', () => {
  it('without args returns the grouped index', async () => {
    const r = await get(createCodeModeTools({}), 'describe-api').function({})
    expect(r.success).toBe(true)
    expect(r.payload.index).toContain('api.createRectangle - ')
  })
  it('with names returns signatures; unknown names are reported', async () => {
    const t = get(createCodeModeTools({}), 'describe-api')
    const r = await t.function({ names: ['createText', 'bogus'] })
    expect(r.payload.signatures).toContain('api.createText(args: {')
    expect(r.payload.unknown).toEqual(['bogus'])
  })
  it('FR-3.2: respects the agent apiGroups', async () => {
    const t = get(createCodeModeTools({ codeMode: { apiGroups: ['tokens'] } }), 'describe-api')
    const idx = (await t.function({})).payload.index
    expect(idx).toContain('tokens:')
    expect(idx).not.toContain('createRectangle')
    expect((await t.function({ names: ['createRectangle'] })).payload.unknown).toEqual(['createRectangle'])
  })
})

describe('import cycle', () => {
  it('codeModeTools.js does not import index.js or toolsStore.js', () => {
    const src = fs.readFileSync(path.resolve(__dirname, '../tools/codeModeTools.js'), 'utf8')
    expect(src).not.toMatch(/from\s+['"][^'"]*(tools\/index|\.\/index|toolsStore)[^'"]*['"]/)
    expect(src).not.toMatch(/import\(\s*['"][^'"]*(tools\/index|toolsStore)/)
  })
})
