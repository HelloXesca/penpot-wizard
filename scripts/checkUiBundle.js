/* eslint-disable no-console */
// SRS-34 FR-5.1: scripts get `ui` from the text of makeUi (src/codeMode/uiHelpers.js), taken at run
// time. In the built panel that text is the minified one: it must still use no name from outside itself,
// and must still work when it is evaluated alone. Run after the build: node scripts/checkUiBundle.js [dir]
import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as acorn from 'acorn'
import { Linter } from 'eslint'
import { findForbiddenTokens } from './checkPluginBundle.js'

const MARK = 'ui.icon: no icon'
const GLOBALS = ['Array', 'Error', 'Map', 'Math', 'Object', 'String']

/** The smallest three-argument function of a bundle that holds the helpers, or null. */
function findMakeUi(code) {
  let best = null
  const visit = (node) => {
    if (Array.isArray(node)) return node.forEach(visit)
    if (!node || typeof node.type !== 'string') return undefined
    if (/Function/.test(node.type) && node.params.length === 3) {
      const text = code.slice(node.start, node.end)
      if ([MARK, 'createRectangle', 'createText', 'createBoard', 'importSvg'].every((w) => text.includes(w))
        && (!best || text.length < best.length)) best = text
    }
    return Object.values(node).forEach(visit)
  }
  visit(acorn.parse(code, { ecmaVersion: 'latest', sourceType: 'module' }))
  return best
}

export async function checkMakeUi(source) {
  const messages = new Linter().verify(`(${source});`, {
    languageOptions: { ecmaVersion: 'latest', sourceType: 'script', globals: Object.fromEntries(GLOBALS.map((g) => [g, 'readonly'])) },
    rules: { 'no-undef': 'error' },
  })
  if (messages.length) throw new Error(`makeUi uses names from outside itself: ${messages.map((m) => m.message).join(' ')}`)
  // the plugin engine evaluates it inside SES too
  const forbidden = findForbiddenTokens(source)
  if (forbidden.length) throw new Error(`makeUi holds a token SES refuses: ${forbidden[0].rule}`)
  let n = 0
  const make = async () => ({ shape: { id: `s${(n += 1)}`, x: 0, y: 0, width: 10, height: 10 } })
  const api = { createRectangle: make, createText: make, createBoard: make, importSvg: make, getShape: async () => ({ shape: { x: 0, y: 0 } }) }
  // eslint-disable-next-line no-new-func
  const ui = new Function(`"use strict"; return (${source})`)()(api, { home: ['M1 1h2'] })
  const board = await ui.frame(null, { layout: 'row', gap: 4, padding: 4, fill: '#ffffff' })
  await ui.box(board, { stroke: { color: '#000000' }, shadow: { blur: 4 } })
  await ui.text(board, 'a', { width: 40 })
  await ui.icon(board, 'home', { size: 16 })
  const error = await ui.icon(board, 'hom').then(() => '', (e) => e.message)
  if (!error.includes('Closest: home')) throw new Error(`an unknown icon gave: ${error}`)
  if (n !== 4) throw new Error(`${n} shapes drawn, 4 expected`)
}

async function main(dir) {
  const assets = join(dir, 'assets')
  const found = readdirSync(assets).filter((f) => f.endsWith('.js'))
    .map((f) => readFileSync(join(assets, f), 'utf8'))
    .filter((code) => code.includes(MARK))
    .map(findMakeUi)
    .filter(Boolean)
  if (!found.length) throw new Error(`the ui helpers were not found in ${assets}`)
  for (const source of found) await checkMakeUi(source)
  console.log(`ui helpers of the built panel run alone (${found[0].length} characters): ok`)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(resolve(process.argv[2] || 'dist')).catch((e) => {
    console.error(`ERROR ${e.message}`)
    process.exit(1)
  })
}
