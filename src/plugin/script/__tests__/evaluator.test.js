// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createEvaluator, WRAPPER_PREFIX, WRAPPER_SUFFIX, SHADOWED_GLOBALS } from '../evaluator'
import * as prep from '@/codeMode/prepareScript'
import { findForbiddenTokens } from '../../../../scripts/checkPluginBundle.js'

describe('createEvaluator', () => {
  it('uses the same one-line wrapper as prepareScript (line offset 2)', () => {
    expect(WRAPPER_PREFIX).toBe(prep.WRAPPER_PREFIX)
    expect(WRAPPER_SUFFIX).toBe(prep.WRAPPER_SUFFIX)
    expect(prep.wrapForFunction('x')).toBe(WRAPPER_PREFIX + 'x' + WRAPPER_SUFFIX)
  })

  it('evaluates async code with endowments only, shadowing realm globals', async () => {
    const ev = createEvaluator()
    expect(ev.kind).toBe('function')
    const r = await ev.evaluate('await null; return [a + 1, typeof setTimeout, typeof globalThis, typeof process === "undefined" ? "u" : "p"]', { a: 1 })
    expect(r.slice(0, 3)).toEqual([2, 'undefined', 'undefined'])
    for (const name of SHADOWED_GLOBALS) {
      expect(await ev.evaluate('return typeof ' + name, {})).toBe('undefined')
    }
  })

  it('is strict mode (this is undefined in plain functions)', async () => {
    expect(await createEvaluator().evaluate('return (function () { return this })()', {})).toBeUndefined()
  })

  it('compile errors reject with a tagged SyntaxError', async () => {
    const err = await createEvaluator().evaluate('let let = 1', {}).catch((e) => e)
    expect(err).toBeInstanceOf(SyntaxError)
    expect(err.pwPhase).toBe('compile')
  })

  it('sync throws become rejections and keep the <anonymous> line (model line + 2)', async () => {
    const err = await createEvaluator().evaluate('\n\nnull.x', {}).catch((e) => e)
    expect(err).toBeInstanceOf(TypeError)
    expect(prep.positionFromStack(err.stack).line).toBe(5)
  })

  it('rejects invalid endowment names', async () => {
    await expect(createEvaluator().evaluate('', { 'a-b': 1 })).rejects.toThrow(/invalid endowment/)
    await expect(createEvaluator().evaluate('', { arguments: 1 })).rejects.toThrow(/invalid endowment/)
  })

  it('kind none when caps say so or no Function reference exists', async () => {
    const ev = createEvaluator({ evaluator: 'none' })
    expect(ev.kind).toBe('none')
    await expect(ev.evaluate('return 1', {})).rejects.toMatchObject({ name: 'EngineUnavailable' })
  })

  it('uses a private Function reference from caps', async () => {
    const calls = []
    const Fake = function (...args) {
      calls.push(args.length)
      return () => Promise.resolve('fake')
    }
    expect(await createEvaluator({ Function: Fake }).evaluate('x', { a: 1 })).toBe('fake')
    expect(calls[0]).toBe(1 + SHADOWED_GLOBALS.length + 1)
  })

  it('runner files contain no SES-forbidden tokens', () => {
    for (const f of ['evaluator.js', 'scriptRunner.js', 'scriptUtils.js', 'hardening.js', 'realmPrelude.js']) {
      const text = readFileSync(resolve(__dirname, '..', f), 'utf8')
      expect(findForbiddenTokens(text), f).toEqual([])
    }
  })
})
