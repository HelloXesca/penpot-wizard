// Plugin build only: tool names, tool descriptions and field descriptions are for the model (panel build).
// The plugin realm reads a tool by its id, schema and function, so they are cut from plugin.js.
import MagicString from 'magic-string'

export const STRIPPED = /\/src\/(assets\/tools|types)\/[^/]+\.js$/

const keyName = (p) => (p.computed ? null : (p.key?.name ?? p.key?.value))
const isText = (n) => n.type === 'TemplateLiteral' || (n.type === 'Literal' && typeof n.value === 'string')

function walk(node, visit) {
  if (!node || typeof node.type !== 'string') return
  visit(node)
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) value.forEach((child) => walk(child, visit))
    else walk(value, visit)
  }
}

/** Returns { code, map, removed }, or null when there is nothing to cut. `parse` gives an ESTree. */
export function stripToolTexts(code, parse) {
  const edits = []
  walk(parse(code), (node) => {
    if (node.type === 'ObjectExpression' && node.properties.some((p) => p.type === 'Property' && keyName(p) === 'inputSchema')) {
      for (const p of node.properties) {
        if (p.type === 'Property' && keyName(p) === 'description' && isText(p.value)) {
          // kept as an empty text: the tool factories call description.replace
          edits.push({ start: p.value.start, end: p.value.end, text: '""' })
        }
        if (p.type === 'Property' && keyName(p) === 'name' && isText(p.value)) {
          const comma = /^\s*,/.exec(code.slice(p.end))
          edits.push({ start: p.start, end: p.end + (comma ? comma[0].length : 0), text: '' })
        }
      }
    }
    const { callee } = node
    if (node.type === 'CallExpression' && callee.type === 'MemberExpression' && !callee.computed
      && callee.property.name === 'describe' && node.arguments.length === 1) {
      // From the dot, not from the end of the object: parentheses around the object stay.
      edits.push({ start: code.lastIndexOf('.', callee.property.start), end: node.end, text: '' })
    }
  })
  if (!edits.length) return null

  const out = new MagicString(code)
  let removed = 0
  let end = 0
  for (const edit of edits.sort((a, b) => a.start - b.start)) {
    // an edit inside one already taken is gone with it
    if (edit.start < end) continue
    if (edit.text) out.overwrite(edit.start, edit.end, edit.text)
    else out.remove(edit.start, edit.end)
    removed += edit.end - edit.start - edit.text.length
    end = edit.end
  }
  return { code: out.toString(), map: out.generateMap({ hires: true }), removed }
}

export function stripToolTextsPlugin() {
  return {
    name: 'strip-tool-texts',
    transform(code, id) {
      return STRIPPED.test(id) ? stripToolTexts(code, (source) => this.parse(source)) : null
    },
  }
}
