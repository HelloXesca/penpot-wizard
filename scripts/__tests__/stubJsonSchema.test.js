// @vitest-environment node
// The plugin build replaces zod's JSON-schema modules by stubs (scripts/stubJsonSchema.js): arguments are checked as
// before, a conversion fails with a clear message, and a zod with other export names stops the build.
import { describe, it, expect, beforeAll } from 'vitest'
import { build, parseAst } from 'vite'
import vm from 'node:vm'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { MESSAGE, STUBS, exportedNames, stubJsonSchemaPlugin } from '../stubJsonSchema.js'
import * as unstubbed from './fixtures/argsEntry.js'

const root = resolve(__dirname, '../..')
const zodFile = (name) => resolve(root, `node_modules/zod/v4/core/${name}.js`)

let code
let plugin

beforeAll(async () => {
  const out = await build({
    root,
    configFile: resolve(root, 'vite.config.plugin.js'),
    logLevel: 'silent',
    build: {
      write: false,
      minify: false,
      lib: { entry: resolve(root, 'scripts/__tests__/fixtures/argsEntry.js'), name: 'Args', fileName: 'args', formats: ['iife'] },
      rollupOptions: { output: { entryFileNames: 'args.js' } },
    },
  })
  code = (Array.isArray(out) ? out.flatMap((o) => o.output) : out.output).find((o) => o.type === 'chunk').code
  const ctx = vm.createContext({ console, setTimeout, clearTimeout, penpot: {} })
  vm.runInContext(code, ctx)
  plugin = ctx.__args
}, 120000)

const ID = '3f2b8c1e-9a7d-4c2b-8e1f-0a1b2c3d4e5f'
const system = (extra) => ({ name: 'S', ...extra })
const CASES = [
  // unions
  ['replace-color', { from: '#000000', to: '#ffffff' }],
  ['replace-color', { from: 5, to: {} }],
  ['create-design-system', system({ tokenSets: [{ name: 'a', tokens: [{ type: 'color', name: 'c', value: true }] }] })],
  ['interaction', { type: 'no-such-action', trigger: 'click' }],
  // defaults
  ['create-design-system', system({ tokenSets: [{ name: 'a', tokens: [] }], themes: [{ name: 'Light', sets: ['a'] }] })],
  ['extract-design-system', {}],
  // refinements
  ['align', { shapeIds: [ID, ID], axis: 'horizontal', direction: 'left' }],
  ['align', { shapeIds: [ID, ID], axis: 'horizontal', direction: 'top' }],
  // nested objects
  ['create-design-system', system({ typographies: [{ name: '', fontSize: [] }], tokenSets: [{ name: 'a', tokens: [{ type: 'nope' }] }] })],
  ['align', { shapeIds: ['x'], axis: 'diagonal' }],
]

describe('plugin size: zod without its JSON-schema code', () => {
  it('plugin size: the bundle carries the stubs and none of the converter', () => {
    expect(code).toContain(MESSAGE)
    expect(code).not.toContain('cannot be represented in JSON Schema')
    expect(code).not.toContain('unrepresentable')
  })

  it.each(CASES)('plugin size: %s %o is checked as before', (id, args) => {
    expect(plugin.check(id, args)).toBe(unstubbed.check(id, args))
  })

  it('plugin size: the cases hold both accepted and refused arguments', () => {
    const refused = CASES.filter(([id, args]) => 'error' in JSON.parse(plugin.check(id, args)))
    expect(refused.length).toBeGreaterThan(4)
    expect(refused.length).toBeLessThan(CASES.length)
  })

  it('plugin size: every tool refuses and accepts the same plain inputs', () => {
    expect([...plugin.ids()]).toEqual(unstubbed.ids())
    for (const id of unstubbed.ids()) {
      for (const args of [undefined, {}, null, 'x', { shapeIds: 1, name: 2 }]) {
        expect(plugin.check(id, args), id).toBe(unstubbed.check(id, args))
      }
    }
  })

  it('plugin size: a conversion fails with its reason, and reading the standard surface does not', () => {
    const schema = plugin.schema()
    expect(() => schema.toJSONSchema()).toThrow(MESSAGE)
    const standard = schema['~standard']
    expect(standard.vendor).toBe('zod')
    expect(() => standard.jsonSchema.input({ target: 'draft-07' })).toThrow(MESSAGE)
  })

  it('plugin size: the stubs name every export of the installed zod', () => {
    for (const [name, stub] of Object.entries(STUBS)) {
      expect(Object.values(stub).flat().sort()).toEqual(exportedNames(parseAst(readFileSync(zodFile(name), 'utf8'))).sort())
    }
  })

  const hooks = () => {
    const p = stubJsonSchemaPlugin()
    const self = { parse: parseAst, error: (m) => { throw new Error(m) } }
    return { transform: (code, id) => p.transform.call(self, code, id), buildEnd: () => p.buildEnd.call(self) }
  }

  it.each([
    ['a new export', (source) => `${source}\nexport const newThing = 1`, /not stubbed: newThing/],
    ['a gone export', (source) => source.replace('export function finalize', 'function finalize'), /no longer there: finalize/],
  ])('plugin size: %s in zod stops the build', (_n, change, message) => {
    const id = zodFile('to-json-schema')
    expect(() => hooks().transform(change(readFileSync(id, 'utf8')), id)).toThrow(message)
  })

  it('plugin size: zod files that moved stop the build', () => {
    expect(() => hooks().buildEnd()).toThrow(/found no zod module for: to-json-schema, json-schema-processors/)
  })
})
