// Plugin build only: zod's classic schemas carry code that plugin.js cannot run or does not use. It is cut from
// node_modules' text while bundling; the panel build keeps zod whole. A zod that no longer matches stops the build.
import MagicString from 'magic-string'

export const TRIMMED = /\/zod\/v4\/classic\/schemas\.js$/

// The object parser with a code generator needs the global Function, which Penpot's compartment does not have:
// realmPrelude.js sets zod jitless, and then it only calls the parser without the generator.
const WITH_GENERATOR = 'core.$ZodObjectJIT.init(inst, def)'
const WITHOUT = 'core.$ZodObject.init(inst, def)'

// String formats that no schema of the plugin uses. Each brings its class, check and pattern with it.
export const REMOVED_FORMATS = ['email', 'jwt', 'emoji', 'guid', 'uuidv4', 'uuidv6', 'uuidv7', 'nanoid', 'cuid', 'cuid2',
  'ulid', 'base64', 'base64url', 'xid', 'ksuid', 'ipv4', 'ipv6', 'cidrv4', 'cidrv6', 'e164', 'datetime', 'date', 'time', 'duration']
export const KEPT_FORMATS = ['url', 'uuid']

const fail = (what) => {
  throw new Error(`zod's classic/schemas.js changed, update scripts/trimZod.js: ${what}`)
}

function walk(node, visit) {
  if (!node || typeof node.type !== 'string') return
  visit(node)
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) value.forEach((child) => walk(child, visit))
    else walk(value, visit)
  }
}

/** The method lists of `core.$constructor("ZodString", init, { ...methods })`. */
function stringMethods(ast) {
  const found = []
  walk(ast, (node) => {
    if (node.type === 'CallExpression' && node.callee.property?.name === '$constructor'
      && node.arguments[0]?.value === 'ZodString' && node.arguments[2]?.type === 'ObjectExpression') {
      found.push(node.arguments[2].properties)
    }
  })
  if (found.length !== 1) fail(`expected one ZodString with its methods, found ${found.length}`)
  return found[0]
}

/** `parse` gives an ESTree. */
export function trimZod(code, parse) {
  const out = new MagicString(code)
  const found = code.split(WITH_GENERATOR).length - 1
  if (found !== 1) fail(`expected "${WITH_GENERATOR}" once, found it ${found} times`)
  const at = code.indexOf(WITH_GENERATOR)
  out.overwrite(at, at + WITH_GENERATOR.length, WITHOUT)

  const methods = stringMethods(parse(code))
  const names = methods.map((p) => p.key?.name)
  const known = [...REMOVED_FORMATS, ...KEPT_FORMATS]
  const added = names.filter((n) => !known.includes(n))
  const gone = known.filter((n) => !names.includes(n))
  if (added.length || gone.length) {
    fail(`other string formats (new: ${added.join(', ') || 'none'}; no longer there: ${gone.join(', ') || 'none'})`)
  }
  for (const p of methods) {
    if (!REMOVED_FORMATS.includes(p.key.name)) continue
    const comma = /^\s*,/.exec(code.slice(p.end))
    out.remove(p.start, p.end + (comma ? comma[0].length : 0))
  }
  return { code: out.toString(), map: out.generateMap({ hires: true }) }
}

export function trimZodPlugin() {
  let seen = false
  return {
    name: 'trim-zod',
    transform(code, id) {
      if (!TRIMMED.test(id)) return null
      seen = true
      try {
        return trimZod(code, (source) => this.parse(source))
      } catch (error) {
        return this.error(error.message)
      }
    },
    // zod can also move the file, which would bring the code back unnoticed
    buildEnd(error) {
      if (!error && !seen) this.error('scripts/trimZod.js found no zod/v4/classic/schemas.js in the bundle')
    },
  }
}
