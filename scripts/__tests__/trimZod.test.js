// @vitest-environment node
// The plugin build cuts code from zod's classic schemas (scripts/trimZod.js). Every tool schema of the plugin must
// then accept and refuse the same arguments, with the same words, as the whole zod of the panel.
import { describe, it, expect, beforeAll } from 'vitest'
import { build, parseAst } from 'vite'
import vm from 'node:vm'
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { KEPT_FORMATS, REMOVED_FORMATS, trimZod, trimZodPlugin } from '../trimZod.js'
import * as full from './fixtures/argsEntry.js'
import { samplesFor } from './fixtures/schemaSamples.js'

const root = resolve(__dirname, '../..')
const zodFile = resolve(root, 'node_modules/zod/v4/classic/schemas.js')
const zod = readFileSync(zodFile, 'utf8')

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
  // jitless, as realmPrelude.js sets it in the plugin
  const ctx = vm.createContext({ console, setTimeout, clearTimeout, URL, penpot: {}, __zod_globalConfig: { jitless: true } })
  vm.runInContext(code, ctx)
  plugin = ctx.__args
}, 120000)

const ID = '3f2b8c1e-9a7d-4c2b-8e1f-0a1b2c3d4e5f'
const asText = (args) => JSON.stringify(args, (_k, v) => (v === undefined ? full.UNDEFINED : v)) ?? `"${full.UNDEFINED}"`
const both = (id, args) => [plugin.checkText(id, asText(args)), full.checkText(id, asText(args))]

describe('plugin size: zod cut down for the plugin', () => {
  it('plugin size: the bundle has no code generator for objects', () => {
    expect(code).not.toContain('$ZodObjectJIT')
    expect(code).not.toContain('generateFastpass')
  })

  // valid and invalid samples made from each schema of the registry: what is missing, of another type, too small,
  // too large, not a uuid or url, not one of the choices
  it('plugin size: every tool schema accepts and refuses the same inputs, with the same words', () => {
    expect([...plugin.ids()]).toEqual(full.ids())
    const neverAccepted = []
    const neverRefused = []
    let compared = 0
    for (const id of full.ids()) {
      const outcomes = samplesFor(full.schemaOf(id)).map((args) => {
        const [got, expected] = both(id, args)
        expect(got, `${id} ${asText(args)}`).toBe(expected)
        compared++
        return 'error' in JSON.parse(expected)
      })
      if (!outcomes.includes(false)) neverAccepted.push(id)
      if (!outcomes.includes(true)) neverRefused.push(id)
    }
    expect(compared).toBeGreaterThan(1000)
    // these need values that depend on each other, which the samples do not make
    expect(neverAccepted).toEqual([])
    expect(neverRefused).toEqual([])
  })

  it('plugin size: the bundle has url and uuid strings and no other format', () => {
    for (const kept of ['ZodURL', 'ZodUUID']) expect(code).toContain(kept)
    for (const gone of ['ZodEmail', 'ZodJWT', 'ZodBase64', 'ZodIPv4', 'ZodISODateTime']) expect(code).not.toContain(gone)
    expect(REMOVED_FORMATS).toHaveLength(24)
    expect(KEPT_FORMATS).toEqual(['url', 'uuid'])
  })

  // a schema of the plugin that calls a removed format would fail when plugin.js loads
  it('plugin size: no file that makes schemas for the plugin calls a removed format', () => {
    const files = ['src/assets/tools', 'src/types', 'src/codeMode', 'src/plugin'].flatMap((dir) =>
      readdirSync(resolve(root, dir), { recursive: true }).map(String)
        .filter((f) => f.endsWith('.js') && !f.includes('__tests__'))
        .map((f) => resolve(root, dir, f)))
    const schemaFiles = files.filter((f) => /from ['"]zod['"]|\/src\/assets\/tools\//.test(`${f}\n${readFileSync(f, 'utf8')}`))
    expect(schemaFiles.length).toBeGreaterThan(20)
    const call = new RegExp(`\\)\\s*\\.(${REMOVED_FORMATS.join('|')})\\(`)
    expect(schemaFiles.filter((f) => call.test(readFileSync(f, 'utf8')))).toEqual([])
    expect('z.string().min(1).email()'.match(call)[1]).toBe('email')
  })

  it.each([
    ['a uuid that is none', 'align', { shapeIds: ['x', ID], axis: 'horizontal', direction: 'left' }, 'shapeIds.0: Invalid UUID'],
    ['a url that is none', 'add-open-url-interaction', { shapeId: ID, trigger: 'click', url: 'nowhere' }, 'url: Invalid URL'],
    ['a number of another type', 'create-rectangle', { name: 'a', x: 'left', y: 0, width: 1, height: 1 }, 'x: Invalid input: expected number, received string'],
  ])('plugin size: the refusal of %s tells the agent what is wrong', (_what, id, args, words) => {
    const [got, expected] = both(id, args)
    expect(JSON.parse(got).error).toContain(words)
    expect(got).toBe(expected)
  })

  const hooks = () => {
    const p = trimZodPlugin()
    const self = { parse: parseAst, error: (m) => { throw new Error(m) } }
    return { transform: (text, id) => p.transform.call(self, text, id), buildEnd: () => p.buildEnd.call(self) }
  }

  it.each([
    ['the object parser under another name', zod.replace('$ZodObjectJIT.init', '$ZodObjectFast.init'), /found it 0 times/],
    ['the object parser twice', `${zod}\ncore.$ZodObjectJIT.init(inst, def)`, /found it 2 times/],
    ['a new string format', zod.replace('    email(params) {', '    isbn(params) { return params },\n    email(params) {'), /new: isbn/],
    ['a string format that is gone', zod.replace('    ksuid(params) {', '    ksuid2(params) {'), /new: ksuid2; no longer there: ksuid/],
    ['ZodString under another name', zod.replace('$constructor("ZodString"', '$constructor("ZodText"'), /one ZodString with its methods, found 0/],
  ])('plugin size: %s stops the build', (_what, changed, message) => {
    expect(() => hooks().transform(changed, zodFile)).toThrow(message)
  })

  it('plugin size: a moved zod file stops the build', () => {
    expect(() => hooks().buildEnd()).toThrow(/found no zod\/v4\/classic\/schemas.js/)
  })

  it('plugin size: only the plugin build cuts zod', () => {
    expect(readFileSync(resolve(root, 'vite.config.plugin.js'), 'utf8')).toContain('trimZodPlugin()')
    expect(readFileSync(resolve(root, 'vite.config.js'), 'utf8')).not.toContain('trimZod')
    expect(parseAst(trimZod(zod, parseAst).code).type).toBe('Program')
  })
})
