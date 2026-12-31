/* eslint-disable no-console */
// SRS-34 FR-7.6: the code of the knowledge base loads with the first search, not with the start.
// Reads a built folder: index.html, the files it starts with, and every file those import statically.
//   node scripts/checkStartBundle.js [dir=dist]
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { parse } from 'acorn'

export const MARKERS = [
  'universal-sentence-encoder-lite',
  'tfjs-models/savedmodel/universal_sentence_encoder',
  'orama-plugin-embeddings',
]
// proof that the start was really read: the search tools are part of it
const START_TOKEN = 'penpot-user-guide-rag'

const STATIC_SOURCES = new Set(['ImportDeclaration', 'ExportNamedDeclaration', 'ExportAllDeclaration'])

const walk = (dir) => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name)
  return statSync(path).isDirectory() ? walk(path) : [path]
})

const inFolder = (dir, from, source) => (source.startsWith('/') ? join(dir, source) : resolve(dirname(from), source))

/** The entry and preloaded files of index.html, and all their static imports. `import()` is not followed. */
export function startFiles(dir) {
  const root = resolve(dir)
  const html = readFileSync(join(root, 'index.html'), 'utf8')
  const tags = html.match(/<(script|link)\b[^>]*>/g) ?? []
  const queue = tags
    .filter((tag) => (tag.startsWith('<script') ? /type="module"/.test(tag) : /rel="modulepreload"/.test(tag)))
    .map((tag) => /\b(?:src|href)="([^"]+)"/.exec(tag)?.[1])
    .filter(Boolean)
    .map((source) => inFolder(root, join(root, 'index.html'), source))
  const seen = new Set()
  while (queue.length) {
    const file = queue.pop()
    if (seen.has(file)) continue
    seen.add(file)
    const tree = parse(readFileSync(file, 'utf8'), { ecmaVersion: 'latest', sourceType: 'module' })
    for (const node of tree.body) {
      if (STATIC_SOURCES.has(node.type) && node.source) queue.push(inFolder(root, file, node.source.value))
    }
  }
  return [...seen]
}

/** @returns {{ problems: string[], files: string[] }} */
export function checkStartBundle(dir) {
  const root = resolve(dir)
  const name = (file) => relative(root, file).split(sep).join('/')
  const files = startFiles(root)
  const problems = []
  let toolsFound = false
  for (const file of files) {
    const text = readFileSync(file, 'utf8')
    toolsFound ||= text.includes(START_TOKEN)
    for (const marker of MARKERS) {
      if (text.includes(marker)) problems.push(`${name(file)} loads at the start and holds "${marker}"`)
    }
  }
  if (!toolsFound) problems.push(`no start file holds "${START_TOKEN}": the check did not read the app's start`)
  const start = new Set(files)
  const later = walk(root).some((file) => file.endsWith('.js') && !start.has(file) && !file.endsWith(`${sep}plugin.js`)
    && readFileSync(file, 'utf8').includes(MARKERS[0]))
  if (!later) problems.push(`no later file holds "${MARKERS[0]}": the knowledge base code is missing or the marker changed`)
  return { problems, files: files.map(name) }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2] ?? 'dist'
  const { problems, files } = checkStartBundle(dir)
  const entry = /<script type="module"[^>]*src="\/?([^"]+)"/.exec(readFileSync(join(dir, 'index.html'), 'utf8'))?.[1]
  const size = (file) => statSync(join(dir, file)).size
  console.log(`start of ${dir}: ${files.length} files, ${files.reduce((n, f) => n + size(f), 0)} bytes; entry ${entry}: ${entry ? size(entry) : '?'} bytes`)
  if (problems.length) {
    for (const problem of problems) console.error(`FAIL ${problem}`)
    process.exit(1)
  }
  console.log('OK: no knowledge base code at the start')
}
