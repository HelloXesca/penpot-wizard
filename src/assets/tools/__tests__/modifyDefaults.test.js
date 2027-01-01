// SRS-10 FR-1.10: a tool that changes something changes only what it is given. No schema default may fill a field in.
import { describe, it, expect } from 'vitest'
import { z } from 'zod'
import { tools } from '@/assets/tools'
import { scriptableTools } from '@/assets/tools/scriptableTools'
import { parseToolArgs } from '@/codeMode/facadeCore'

const ID = '11111111-1111-4111-8111-111111111111'
const byId = new Map([...tools, ...scriptableTools].map((t) => [t.id, t]))
const writes = [...byId.values()].filter((t) => /^(modify|apply)-|-range$/.test(t.id))

// Defaults of a field inside a value that is replaced as a whole: left out, it is not "kept" anyway.
const ALLOWED = {
  'modify-board': [/^propertiesToModify\.guides\.\d+\.display$/], // `guides` replaces the existing guides
  'modify-tokens-set': [/^tokensToModify\.\d+\.value(\.\d+)?\.(spread|inset)$/], // a shadow value is replaced as a whole
}

/** The smallest inputs of a JSON schema, one per branch of its unions: required fields, and the containers. */
function minimal(s, root) {
  if (s.$ref) return minimal(s.$ref === '#' ? root : root.$defs[s.$ref.split('/').pop()], root)
  const branches = s.anyOf ?? s.oneOf
  if (branches) return branches.filter((b) => b.type !== 'null').flatMap((b) => minimal(b, root))
  if ('const' in s) return [s.const]
  if (s.enum) return [s.enum[0]]
  const type = [s.type].flat()[0]
  if (type === 'array') return minimal(s.items ?? {}, root).map((item) => Array(Math.max(1, s.minItems ?? 0)).fill(item))
  if (type === 'object') {
    const required = new Set(s.required ?? [])
    const fields = Object.entries(s.properties ?? {})
      .filter(([key, v]) => required.has(key) || minimal(v, root).some((x) => typeof x === 'object'))
      .map(([key, v]) => [key, minimal(v, root)])
    const count = Math.max(1, ...fields.map(([, list]) => list.length))
    return Array.from({ length: count }, (_, i) => Object.fromEntries(fields.map(([key, list]) => [key, list[i % list.length]])))
  }
  if (type === 'number' || type === 'integer') return [Math.max(s.minimum ?? 0, s.exclusiveMinimum !== undefined ? s.exclusiveMinimum + 1 : 0)]
  if (type === 'boolean') return [false]
  if (s.format === 'uuid') return [ID]
  if (s.format === 'uri') return ['https://example.com']
  return ['a'.repeat(Math.max(1, s.minLength ?? 0))]
}

/** Paths of `out` that `input` does not have. */
function added(input, out, path = []) {
  if (!out || typeof out !== 'object') return []
  return Object.entries(out).filter(([, v]) => v !== undefined).flatMap(([key, v]) => (
    input && Object.hasOwn(input, key) ? added(input[key], v, [...path, key]) : [[...path, key].join('.')]
  ))
}

const inputsOf = (tool) => {
  const json = z.toJSONSchema(tool.inputSchema, { io: 'input', unrepresentable: 'any' })
  return minimal(json, json)
}

describe('SRS-10 FR-1.10 a change fills in nothing', () => {
  it('looks at the modify and apply tools of the registry', () => {
    expect(writes.map((t) => t.id)).toEqual(expect.arrayContaining(['modify-text', 'modify-text-range', 'modify-board', 'apply-tokens', 'modify-library-typography']))
  })

  it.each(writes.map((t) => [t.id, t]))('%s: parsing the smallest input adds no field', (id, tool) => {
    const inputs = inputsOf(tool)
    expect(inputs.length).toBeGreaterThan(0)
    for (const input of inputs) {
      const parsed = tool.inputSchema.safeParse(input)
      expect(parsed.error?.issues, JSON.stringify(input)).toBeUndefined()
      const extra = added(input, parsed.data).filter((p) => !(ALLOWED[id] ?? []).some((re) => re.test(p)))
      expect(extra, JSON.stringify(input)).toEqual([])
    }
  })

  const oneField = [
    ['modify-text', { shapeId: ID, propertiesToModify: { name: 'Title' } }],
    ['modify-text', { shapeId: ID, propertiesToModify: { fontSize: 20 } }],
    ['modify-text-range', { shapeId: ID, start: 0, end: 2, props: { fontSize: 20 } }],
  ]

  it.each(oneField)('%s with one field holds only that field', (id, input) => {
    expect(byId.get(id).inputSchema.parse(input)).toEqual(input)
  })

  it.each(oneField)('%s: the same through the script api', (id, input) => {
    expect(parseToolArgs(scriptableTools.find((t) => t.id === id), id, input)).toEqual(input)
  })
})
