// What the plugin realm checks arguments with, for stubJsonSchema.test.js.
import { parseToolArgs } from '@/codeMode/facadeCore'
import { scriptableTools } from '@/assets/tools/scriptableTools'
import { toolsDesignSystem } from '@/assets/tools/toolsDesignSystem'
import { alignShapesSchema, interactionActionSchema } from '@/types/shapeTypes'

const tools = [
  ...scriptableTools,
  ...toolsDesignSystem,
  { id: 'align', inputSchema: alignShapesSchema },
  { id: 'interaction', inputSchema: interactionActionSchema },
]

/** The arguments as parsed, or the error text the script gets, as one string so that two realms compare. */
export function check(id, args) {
  try {
    return JSON.stringify({ data: parseToolArgs(tools.find((t) => t.id === id), id, args) })
  } catch (e) {
    return JSON.stringify({ error: e.message })
  }
}
// trimZod.test.js: the arguments are made inside this realm, so that zod names their types as it does for a script
export const UNDEFINED = '__undefined__'
export const checkText = (id, text) => check(id, JSON.parse(text, (_k, v) => (v === UNDEFINED ? undefined : v)))
export const ids = () => [...new Set(tools.map((t) => t.id))]
export const schema = () => alignShapesSchema
export const schemaOf = (id) => tools.find((t) => t.id === id).inputSchema

globalThis.__args = { check, checkText, ids, schema }
