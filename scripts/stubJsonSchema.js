// Plugin build only: the plugin realm checks arguments and never makes a JSON schema (that is the panel's work), but
// zod's classic schemas pull the whole converter in. Its two modules are replaced by stubs with the same export names.

export const STUBBED = /\/zod\/v4\/core\/(to-json-schema|json-schema-processors)\.js$/

export const MESSAGE = 'plugin.js has no JSON-schema code (scripts/stubJsonSchema.js): make JSON schemas in the panel'

// zod calls the factories while a schema is built or read, so they only give back what fails when it is used.
// Everything else is reached only by a conversion.
export const STUBS = {
  'to-json-schema': {
    refusing: ['initializeContext', 'handleUnrepresentable', 'processSchema', 'process', 'extractDefs', 'finalize'],
    factories: ['createToJSONSchemaMethod', 'createStandardJSONSchemaMethod'],
  },
  'json-schema-processors': {
    refusing: [
      'aggregateChecks', 'toJSONSchema',
      ...['string', 'number', 'boolean', 'bigint', 'symbol', 'null', 'undefined', 'void', 'never', 'any', 'unknown', 'date',
        'enum', 'literal', 'nan', 'templateLiteral', 'file', 'success', 'custom', 'function', 'transform', 'map', 'set',
        'array', 'object', 'union', 'intersection', 'tuple', 'record', 'nullable', 'nonoptional', 'default', 'prefault',
        'catch', 'pipe', 'readonly', 'promise', 'optional', 'lazy'].map((n) => `${n}Processor`),
    ],
    objects: ['allProcessors'],
  },
}

const namesOf = ({ refusing, factories = [], objects = [] }) => [...refusing, ...factories, ...objects]

export function stubCode({ refusing, factories = [], objects = [] }) {
  return [
    `const refuse = () => { throw new Error(${JSON.stringify(MESSAGE)}) }`,
    `export { ${refusing.map((n) => `refuse as ${n}`).join(', ')} }`,
    ...factories.map((n) => `export const ${n} = () => refuse`),
    ...objects.map((n) => `export const ${n} = {}`),
  ].join('\n')
}

/** The names a module exports, from its ESTree. `*` stands for names that cannot be listed. */
export function exportedNames(ast) {
  return ast.body.flatMap((node) => {
    if (node.type === 'ExportAllDeclaration') return ['*']
    if (node.type === 'ExportDefaultDeclaration') return ['default']
    if (node.type !== 'ExportNamedDeclaration') return []
    const { declaration, specifiers } = node
    if (!declaration) return specifiers.map((s) => s.exported.name ?? s.exported.value)
    return declaration.id ? [declaration.id.name] : declaration.declarations.map((d) => d.id.name)
  })
}

export function stubJsonSchemaPlugin() {
  const seen = new Set()
  return {
    name: 'stub-json-schema',
    transform(code, id) {
      const name = STUBBED.exec(id)?.[1]
      if (!name) return null
      // a new zod with other names must be looked at: a missing one would be undefined at run time
      const real = exportedNames(this.parse(code))
      const stubbed = namesOf(STUBS[name])
      const missing = real.filter((n) => !stubbed.includes(n))
      const gone = stubbed.filter((n) => !real.includes(n))
      if (missing.length || gone.length) {
        this.error(`zod's ${name}.js changed, update scripts/stubJsonSchema.js (not stubbed: ${missing.join(', ') || 'none'}; no longer there: ${gone.join(', ') || 'none'})`)
      }
      seen.add(name)
      return { code: stubCode(STUBS[name]), map: { mappings: '' } }
    },
    // zod can also move its files, which would bring the converter back unnoticed
    buildEnd(error) {
      const unseen = Object.keys(STUBS).filter((n) => !seen.has(n))
      if (!error && unseen.length) this.error(`scripts/stubJsonSchema.js found no zod module for: ${unseen.join(', ')}`)
    },
  }
}
