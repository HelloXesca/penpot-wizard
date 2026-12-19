/* eslint-disable no-console */
// Build-time guard: Penpot runs plugin.js inside a SES compartment, which rejects
// the WHOLE source if it contains certain literal tokens (even in strings/comments).
// Patterns are built from split strings so this file never contains the tokens itself.
import { readFileSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

const MAX_BYTES = 400 * 1024

const FATAL_RULES = [
  { rule: 'direct-eval', re: new RegExp('\\bev' + 'al\\s*\\(', 'g') },
  { rule: 'import-expression', re: new RegExp('\\bimp' + 'ort\\s*\\(', 'g') },
  { rule: 'html-comment-open', re: new RegExp('<' + '!' + '--', 'g') },
  { rule: 'html-comment-close', re: new RegExp('-' + '-' + '>', 'g') },
]

const WARNING_RULES = [
  { rule: 'fetch', re: new RegExp('\\bfet' + 'ch\\s*\\(', 'g') },
  { rule: 'performance', re: new RegExp('\\bperfor' + 'mance\\.', 'g') },
  { rule: 'XMLHttpRequest', re: new RegExp('\\bXMLHttp' + 'Request\\b', 'g') },
  { rule: 'WebSocket', re: new RegExp('\\bWebS' + 'ocket\\b', 'g') },
]

function scan(text, rules, severity) {
  const out = []
  for (const { rule, re } of rules) {
    re.lastIndex = 0
    let m
    while ((m = re.exec(text)) !== null) {
      const before = text.slice(0, m.index)
      const line = before.split('\n').length
      const column = m.index - before.lastIndexOf('\n')
      const start = Math.max(0, m.index - 30)
      const excerpt = text.slice(start, m.index + 30).replace(/\s+/g, ' ')
      out.push({ rule, severity, index: m.index, line, column, excerpt })
      if (m[0].length === 0) re.lastIndex++
    }
  }
  return out.sort((a, b) => a.index - b.index)
}

/** Fatal findings: [{ rule, index, line, column, excerpt }] */
export function findForbiddenTokens(text) {
  return scan(text, FATAL_RULES, 'fatal').map(({ severity: _s, ...f }) => f)
}

export function findWarnings(text) {
  return scan(text, WARNING_RULES, 'warning').map(({ severity: _s, ...f }) => f)
}

function main(argv) {
  const strict = argv.includes('--strict')
  // --max-kb=N: for unminified test builds (the shipped, minified bundle keeps MAX_BYTES)
  const maxArg = argv.find((a) => a.startsWith('--max-kb='))
  const maxBytes = maxArg ? Number(maxArg.slice('--max-kb='.length)) * 1024 : MAX_BYTES
  const file = resolve(argv.find((a) => !a.startsWith('--')) || 'dist/plugin.js')
  const text = readFileSync(file, 'utf8')
  const size = statSync(file).size
  let failed = false

  const fmt = (f) => `  [${f.rule}] line ${f.line}, col ${f.column}: ...${f.excerpt}...`
  const fatals = findForbiddenTokens(text)
  const warnings = findWarnings(text)

  for (const f of fatals) console.error('ERROR' + fmt(f))
  for (const w of warnings) console.warn('WARN' + fmt(w))
  if (fatals.length) failed = true
  if (strict && warnings.length) failed = true

  console.log(`${file}: ${(size / 1024).toFixed(1)} KB (limit ${maxBytes / 1024} KB)`)
  if (size > maxBytes) {
    console.error(`ERROR bundle exceeds ${maxBytes / 1024} KB; an accidental UI import?`)
    failed = true
  }
  if (!failed) console.log('plugin bundle check passed')
  return failed ? 1 : 0
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(main(process.argv.slice(2)))
}
