import { describe, it, expect } from 'vitest'
import {
  normalizeScriptInput, normalizeScriptOutput, numberLines, buildCodeFrame,
  truncateResult, truncateLogs, formatStats, getFallbackNotice, isAborted,
  scriptIntent,
  MAX_INTENT_CHARS,
} from '../scriptCallHelpers'

const code = 'const a = 1\nconst b = 2\npenpot.nope()\nconst c = 3\nconst d = 4\nconst e = 5'

export const success = {
  success: true, engine: 'plugin', result: { id: 'x' }, logs: ['hi'],
  createdShapeIds: Array.from({ length: 50 }, (_, i) => `s${i}`),
  stats: { durationMs: 587, ops: 51, opsSucceeded: 51, createdCount: 50 },
  undo: { grouped: true, rolledBack: false }, saved: true,
}
export const failure = {
  success: false, engine: 'plugin', logs: [], createdShapeIds: [],
  error: { type: 'ScriptRejected', rule: 'no-constructor-access', message: 'nope', line: 3, column: 8 },
  stats: { durationMs: 4, ops: 0, opsSucceeded: 0, createdCount: 0 },
  undo: { grouped: false, rolledBack: false },
}
export const aborted = { ...failure, error: { type: 'Aborted', message: 'stopped' }, undo: { grouped: true, rolledBack: true } }
export const fallback = { ...success, engine: 'quickjs', fallback: { from: 'plugin', to: 'quickjs', reason: 'no evaluator' } }

describe('normalizeScriptInput', () => {
  it('handles partial, string and garbage input', () => {
    expect(normalizeScriptInput(undefined)).toEqual({ code: '', description: '', onError: undefined })
    expect(normalizeScriptInput('{"code":"a')).toMatchObject({ code: '' })
    expect(normalizeScriptInput('{"code":"a","onError":"rollback"}')).toMatchObject({ code: 'a', onError: 'rollback' })
    expect(normalizeScriptInput({ code: 5 }).code).toBe('')
  })
})

describe('normalizeScriptOutput', () => {
  it('returns null for empty / unrelated', () => {
    expect(normalizeScriptOutput(undefined)).toBeNull()
    expect(normalizeScriptOutput('not json')).toBeNull()
    expect(normalizeScriptOutput({ foo: 1 })).toBeNull()
  })
  it('accepts raw, JSON string and payload-wrapped', () => {
    expect(normalizeScriptOutput(success).success).toBe(true)
    expect(normalizeScriptOutput(JSON.stringify(success)).engine).toBe('plugin')
    expect(normalizeScriptOutput({ success: true, payload: success }).stats.ops).toBe(51)
  })
  it('fills defaults and tolerates string error', () => {
    const o = normalizeScriptOutput({ success: false, error: 'boom' })
    expect(o.logs).toEqual([])
    expect(o.error).toEqual({ type: 'ScriptError', message: 'boom' })
  })
})

describe('code helpers', () => {
  it('numbers lines and flags the failing one', () => {
    const l = numberLines(code, 3)
    expect(l).toHaveLength(6)
    expect(l[2]).toMatchObject({ n: 3, failing: true })
  })
  it('builds a frame with context and column', () => {
    const f = buildCodeFrame(code, 3, 8)
    expect(f.map((x) => x.n)).toEqual([1, 2, 3, 4, 5])
    expect(f.find((x) => x.failing).column).toBe(8)
  })
  it('clamps at edges and returns [] without usable line info', () => {
    expect(buildCodeFrame(code, 1).map((x) => x.n)).toEqual([1, 2, 3])
    expect(buildCodeFrame(code, undefined)).toEqual([])
    expect(buildCodeFrame(code, 99)).toEqual([])
    expect(buildCodeFrame('', 1)).toHaveLength(1)
  })
})

describe('truncateResult / truncateLogs', () => {
  it('pretty prints small results', () => {
    expect(truncateResult({ a: 1 })).toEqual({ text: '{\n  "a": 1\n}', truncated: false, note: '' })
  })
  it('truncates large results with a note', () => {
    const r = truncateResult({ s: 'x'.repeat(10000) }, 100)
    expect(r.text).toHaveLength(100)
    expect(r.truncated).toBe(true)
    expect(r.note).toMatch(/of \d+ characters/)
  })
  it('handles engine-truncated and unserialisable results', () => {
    const r = truncateResult({ truncated: true, bytes: 9000, preview: '{"a":' })
    expect(r.text).toBe('{"a":')
    expect(r.note).toContain('9000')
    const cyc = {}; cyc.self = cyc
    expect(() => truncateResult(cyc)).not.toThrow()
    expect(truncateResult(undefined).text).toBe('')
  })
  it('caps logs', () => {
    expect(truncateLogs(Array(5).fill('a'), 3)).toEqual({ lines: ['a', 'a', 'a'], omitted: 2 })
    expect(truncateLogs(undefined)).toEqual({ lines: [], omitted: 0 })
  })
})

describe('formatStats', () => {
  it('formats success', () => {
    expect(formatStats(normalizeScriptOutput(success))).toBe('plugin engine · 51 ops · 50 shapes · 587 ms · one undo step · saved')
  })
  it('formats failure, aborted, partial', () => {
    expect(formatStats(normalizeScriptOutput(failure))).toBe('plugin engine · 0 ops · 4 ms')
    expect(formatStats(normalizeScriptOutput(aborted))).toContain('rolled back')
    expect(formatStats(normalizeScriptOutput({ success: true, saved: 'timeout' }))).toBe('save timed out')
    expect(formatStats(null)).toBe('')
    expect(formatStats(normalizeScriptOutput({ success: true, stats: { ops: 1 } }))).toBe('1 op')
  })
})

describe('fallback / aborted', () => {
  it('describes fallback', () => {
    expect(getFallbackNotice(normalizeScriptOutput(fallback))).toBe('Engine fell back from plugin to quickjs (no evaluator).')
    expect(getFallbackNotice(normalizeScriptOutput(success))).toBeNull()
  })
  it('detects abort', () => {
    expect(isAborted(normalizeScriptOutput(aborted))).toBe(true)
    expect(isAborted(normalizeScriptOutput(failure))).toBe(false)
  })
})

describe('scriptIntent (SRS-5 FR-7)', () => {
  it('uses the description, on one line', () => {
    expect(scriptIntent({ code: 'x', description: '  Build the hero\n section  ' })).toEqual({ text: 'Build the hero section', source: 'description' })
  })
  it('falls back to the leading // or /* */ comment of the code', () => {
    expect(scriptIntent({ code: '// Create 3 hotel cards\nconst a = 1' })).toEqual({ text: 'Create 3 hotel cards', source: 'comment' })
    expect(scriptIntent({ code: '/**\n * Lay out the footer\n */\nreturn 1' })).toEqual({ text: 'Lay out the footer', source: 'comment' })
  })
  it('falls back to the line count, and is null with no code yet', () => {
    expect(scriptIntent({ code: 'const a = 1\nreturn a' })).toEqual({ text: 'Script, 2 lines', source: 'fallback' })
    expect(scriptIntent({ code: 'return 1' }).text).toBe('Script, 1 line')
    expect(scriptIntent({})).toBeNull()
    expect(scriptIntent(undefined)).toBeNull()
  })
  it('caps long text and handles streamed (string) input', () => {
    const long = 'Build '.repeat(40)
    const r = scriptIntent({ code: 'x', description: long })
    expect(r.text.length).toBe(MAX_INTENT_CHARS)
    expect(r.text.endsWith('…')).toBe(true)
    expect(scriptIntent(JSON.stringify({ code: 'x', description: 'Add badges' })).text).toBe('Add badges')
    expect(scriptIntent('{"code": "x", "desc')).toBeNull() // partial JSON while streaming
  })
})
