// WP-1.7 error format and limits (SRS-3 FR-1.4, NFR-6, FR-4.2).
// Quint mapping (specs/quint/srs3_code_mode.qnt):
//   - capRespected: per-agent limit overrides are clamped, so maxOps / maxCreatedShapes
//     can never be raised past LIMIT_BOUNDS ("config: clamps" tests).
//   - failureReportsOps: is covered in runScript.test.js; here the error object itself
//     is checked to be model-readable (NFR-6), not an invariant of the model.
import { describe, it, expect } from 'vitest'
import {
  ERROR_TYPES, TYPE_HINTS, RULE_HINTS, formatError, buildCodeFrameText, cleanMessage, didYouMean, classifyEngineError,
} from '../errorFormat'
import { DEFAULT_LIMITS, LIMIT_BOUNDS, resolveLimits, resolveCodeModeConfig } from '../config'
import { RULES } from '../prepareScript'

describe('config: limits (Quint capRespected)', () => {
  it('defaults match plan 4.2', () => {
    expect(resolveLimits()).toEqual(DEFAULT_LIMITS)
    expect(DEFAULT_LIMITS.maxResultBytes).toBe(16 * 1024)
    expect(DEFAULT_LIMITS.maxOps).toBe(500)
  })

  it('clamps overrides to LIMIT_BOUNDS and ignores junk', () => {
    const l = resolveLimits({ maxOps: 1e9, timeoutMs: 10, maxLogLines: 50, bogus: 1, maxIterations: 'x', maxResultBytes: NaN })
    expect(l.maxOps).toBe(LIMIT_BOUNDS.maxOps[1])
    expect(l.timeoutMs).toBe(LIMIT_BOUNDS.timeoutMs[0])
    expect(l.maxLogLines).toBe(50)
    expect(l.maxIterations).toBe(DEFAULT_LIMITS.maxIterations)
    expect(l.maxResultBytes).toBe(DEFAULT_LIMITS.maxResultBytes)
    expect(l).not.toHaveProperty('bogus')
    expect(Object.isFrozen(l)).toBe(true)
  })

  it('resolves agent code-mode config with defaults', () => {
    expect(resolveCodeModeConfig(undefined)).toMatchObject({ engine: 'auto', surface: 'both' })
    expect(resolveCodeModeConfig({ engine: 'weird', surface: 'api', apiToolIds: ['a', 3] }))
      .toMatchObject({ engine: 'auto', surface: 'api', apiToolIds: ['a'] })
  })
})

describe('errorFormat: hints (NFR-6)', () => {
  it('every error type has a non-empty fixed hint', () => {
    expect(ERROR_TYPES).toHaveLength(14)
    for (const type of ERROR_TYPES) {
      expect(typeof TYPE_HINTS[type]).toBe('string')
      expect(TYPE_HINTS[type].length).toBeGreaterThan(10)
      const e = formatError({ type, message: 'x' })
      expect(e.type).toBe(type)
      expect(e.hint).toBe(TYPE_HINTS[type])
    }
  })

  it('every prepareScript rule and orchestrator rule yields a rule-specific hint', () => {
    for (const [rule, def] of Object.entries(RULES)) {
      expect(formatError({ type: 'ScriptRejected', rule, message: 'm', hint: def.hint }).hint).toBe(def.hint)
    }
    for (const [rule, hint] of Object.entries(RULE_HINTS)) {
      expect(formatError({ type: 'ScriptRejected', rule, message: 'm' }).hint).toBe(hint)
    }
  })

  it('maps engine error names to run-script types', () => {
    expect(classifyEngineError({ name: 'ApiError', issues: [{ path: ['x'], message: 'bad' }] })).toBe('ApiValidationError')
    expect(classifyEngineError({ name: 'ApiError' })).toBe('ApiCallError')
    expect(classifyEngineError({ name: 'ScriptPermissionError' })).toBe('PermissionError')
    expect(classifyEngineError({ name: 'Error', code: 'PW_LIMIT_EXCEEDED' })).toBe('LimitExceeded')
    expect(classifyEngineError({ name: 'TypeError' })).toBe('ScriptError')
    expect(classifyEngineError({ name: 'Timeout' })).toBe('Timeout')
    expect(classifyEngineError(null)).toBe('ScriptError')
  })
})

describe('errorFormat: code frames (FR-1.4)', () => {
  const code = 'const a = 1\nconst b = 2\nfoo(a)\nconst c = 3\nconst d = 4\nreturn d'

  it('shows line ±2 with a marker and a caret under the column', () => {
    const frame = buildCodeFrameText(code, 3, 1)
    expect(frame.split('\n')).toEqual([
      '  1 | const a = 1',
      '  2 | const b = 2',
      '> 3 | foo(a)',
      '    | ^',
      '  4 | const c = 3',
      '  5 | const d = 4',
    ])
  })

  it('clips at the start/end, keeps tabs aligned and rejects bad lines', () => {
    expect(buildCodeFrameText(code, 1, 7).split('\n')[1]).toBe('    |       ^')
    expect(buildCodeFrameText(code, 6).split('\n').at(-1)).toBe('> 6 | return d')
    expect(buildCodeFrameText('\tx()', 1, 2).split('\n')[1]).toBe('    | \t^')
    expect(buildCodeFrameText(code, 99, 1)).toBeUndefined()
    expect(buildCodeFrameText(code, 0, 1)).toBeUndefined()
    expect(buildCodeFrameText(undefined, 1, 1)).toBeUndefined()
  })

  it('formatError attaches the frame from the model code', () => {
    const e = formatError({ name: 'ScriptError', originalName: 'ReferenceError', message: 'foo is not defined', line: 3, column: 1 }, { code })
    expect(e.message).toBe('ReferenceError: foo is not defined')
    expect(e.codeFrame).toContain('> 3 | foo(a)')
    expect(e).toMatchObject({ type: 'ScriptError', line: 3, column: 1 })
  })
})

describe('errorFormat: no internals leak', () => {
  it('strips PW_ codes, stack lines and URLs, and whitelists fields', () => {
    const e = formatError({
      name: 'LoopBudgetExceeded',
      message: 'PW_BUDGET_EXCEEDED: more than 10 iterations\n    at check (https://plugin.example/plugin.js:1:2)',
      stack: 'secret stack', code: 'PW_BUDGET_EXCEEDED', rawPosition: { line: 9, column: 9 }, toolId: 'x',
    })
    expect(e.message).toBe('more than 10 iterations')
    expect(Object.keys(e).sort()).toEqual(['hint', 'message', 'type'])
    expect(cleanMessage('see blob://x/y.js:3 now')).toBe('see <internal> now')
    expect(cleanMessage('x'.repeat(5000)).length).toBeLessThanOrEqual(1001)
  })

  it('formats API validation issues as call.issues with string paths', () => {
    const e = formatError({
      name: 'ApiValidationError', message: 'api.createRectangle: invalid arguments',
      call: { fn: 'createRectangle', toolId: 'create-rectangle', issues: [{ path: ['width'], message: 'Expected number' }] },
    })
    expect(e.call).toEqual({ fn: 'createRectangle', issues: [{ path: 'width', message: 'Expected number' }] })
    expect(e.hint).toBe(TYPE_HINTS.ApiValidationError)
  })

  it('never throws on hostile input', () => {
    const hostile = { get message() { throw new Error('boom') } }
    expect(() => formatError(hostile)).not.toThrow()
    expect(formatError(hostile).type).toBe('ScriptError')
    expect(formatError(undefined).type).toBe('ScriptError')
  })
})

describe('errorFormat: did you mean', () => {
  it('suggests the closest api function for a TypeError', () => {
    expect(didYouMean('api.createRectangel is not a function', { apiFnNames: ['createRectangle', 'createEllipse'] }))
      .toBe('Did you mean api.createRectangle?')
    expect(didYouMean('penpot.createRectangel is not a function')).toBe('Did you mean penpot.createRectangle?')
    expect(didYouMean('api.zzzzzzzz is not a function', { apiFnNames: ['createRectangle'] })).toBeUndefined()
    const e = formatError({ name: 'ScriptError', originalName: 'TypeError', message: 'api.createElipse is not a function' }, { apiFnNames: ['createEllipse'] })
    expect(e.hint.startsWith('Did you mean api.createEllipse?')).toBe(true)
  })
})
