import { describe, it, expect } from 'vitest'
import { z } from 'zod'
import { schemaToTs, buildApiIndex, describeApi } from '../apiDocs.js'
import { scriptableTools } from '@/assets/tools/scriptableTools.js'

const pick = (...ids) => ids.map((id) => scriptableTools.find((t) => t.id === id))

describe('FR-2.4/FR-3.1 apiDocs', () => {
  it('schemaToTs handles enums, optionals, arrays, nested objects and depth', () => {
    const s = z.object({ a: z.string(), b: z.number().optional(), c: z.enum(['x', 'y']), d: z.array(z.object({ e: z.boolean() })) })
    expect(schemaToTs(s)).toBe('{ a: string; b?: number; c: "x" | "y"; d: { e: boolean }[] }')
    expect(schemaToTs(z.object({ o: z.object({ p: z.object({ q: z.object({ r: z.string() }) }) }) }))).toContain('object')
  })
  it('index groups functions with one line each', () => {
    const idx = buildApiIndex(scriptableTools)
    expect(idx).toMatch(/^shapes:/m)
    expect(idx).toContain('api.createRectangle - ')
    expect(idx).toContain('api.getCurrentPage - ')
    expect(idx.split('\n').every((l) => l.length < 200)).toBe(true)
  })
  it('index can be limited to groups', () => {
    const idx = buildApiIndex(scriptableTools, { groups: ['tokens'] })
    expect(idx).toContain('tokens:')
    expect(idx).not.toContain('createRectangle')
  })
  it('describeApi gives signatures for 3 sample tools', () => {
    const { text, unknown } = describeApi(pick('create-rectangle', 'get-shape', 'apply-tokens'), {
      names: ['createRectangle', 'getShape', 'api.applyTokens'],
      allIds: scriptableTools.map((t) => t.id),
    })
    expect(unknown).toEqual([])
    expect(text).toContain('api.createRectangle(args: {')
    expect(text).toContain('parentId?: string')
    expect(text).toContain('blendMode?: "difference"')
    expect(text).toMatch(/api\.getShape\(args: \{ [^}]*\}\)/)
    expect(text).toMatch(/api\.applyTokens\(args: \{[^]*shapeIds/)
    expect(text).toContain('@param parentId')
    expect(text).not.toContain('zod')
  })
  it('describeApi by group and reports unknown names', () => {
    const tools = scriptableTools
    expect(describeApi(tools, { group: 'tokens' }).text).toContain('api.getTokensSets')
    expect(describeApi(tools, { names: ['nope'] })).toEqual({ text: '', unknown: ['nope'] })
  })
  it('AC-7: a newly added tool appears without other code changes', () => {
    const fake = { id: 'make-star', group: 'shapes', description: 'Makes a star.', inputSchema: z.object({ points: z.number() }) }
    const all = [...scriptableTools, fake]
    expect(buildApiIndex(all)).toContain('api.makeStar - Makes a star.')
    expect(describeApi(all, { names: ['makeStar'] }).text).toContain('api.makeStar(args: { points: number })')
  })
})
