// Plugin build only: zod's classic schemas carry code that plugin.js cannot run or does not use. It is cut from
// node_modules' text while bundling; the panel build keeps zod whole. A zod that no longer matches stops the build.
import MagicString from 'magic-string'

export const TRIMMED = /\/zod\/v4\/classic\/schemas\.js$/

// The object parser with a code generator needs the global Function, which Penpot's compartment does not have:
// realmPrelude.js sets zod jitless, and then it only calls the parser without the generator.
const WITH_GENERATOR = 'core.$ZodObjectJIT.init(inst, def)'
const WITHOUT = 'core.$ZodObject.init(inst, def)'

const fail = (what) => {
  throw new Error(`zod's classic/schemas.js changed, update scripts/trimZod.js: ${what}`)
}

export function trimZod(code) {
  const out = new MagicString(code)
  const found = code.split(WITH_GENERATOR).length - 1
  if (found !== 1) fail(`expected "${WITH_GENERATOR}" once, found it ${found} times`)
  const at = code.indexOf(WITH_GENERATOR)
  out.overwrite(at, at + WITH_GENERATOR.length, WITHOUT)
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
        return trimZod(code)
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
