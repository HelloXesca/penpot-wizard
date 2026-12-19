/* eslint-disable no-console */
// Traceability check (SRS-3 test strategy, WP-T.1): every acceptance criterion in SRS-3
// section 12 must be referenced by at least one test, or be in ALLOWLIST with a reason.
//
// A test references an AC when
//   - an `describe(`, `it(`, `test(` (also .only/.skip/.each) title contains `AC-<n>`, or
//   - a comment line contains `@covers` followed by one or more `AC-<n>` ids (file header or above a test).
// Plain mentions of AC ids in other comments do not count.
//
// Usage: node scripts/checkTraceability.js      (exit 1 when an AC has no test and is not allowlisted)
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve, join, relative } from 'node:path'

// AC -> reason it has no automated test yet. Keep honest: remove the entry when a test lands.
// Reasons start with 'manual', 'not covered' or 'pending <milestone>'.
export const ALLOWLIST = {
  'AC-2': 'manual: benchmark against classic mode needs a real model and Penpot (WP-3.3, L3); performance is not formalised. Pending M5.',
  'AC-18': 'pending M5: end-to-end to-do mockup with a real model, rubric in plan v2 section 13; manual evidence in a Claude artifact.',
}

const ROOT = resolve(fileURLToPath(import.meta.url), '../..')
const SRS_PATH = '.gluecharm/docs/srs/srs-3.md'
const TEST_FILE_RE = /\.test\.[cm]?[jt]sx?$/
const AC_RE = /AC-\d+/g

/** AC ids (in document order) from the "## 12. Acceptance criteria" table of the SRS. */
export function parseAcIds(srsText) {
  const lines = srsText.split('\n')
  const start = lines.findIndex((l) => /^##\s+12\./.test(l))
  if (start < 0) throw new Error('SRS section 12 not found')
  const ids = []
  for (let i = start + 1; i < lines.length; i += 1) {
    if (/^##\s/.test(lines[i])) break
    const m = lines[i].match(/^\|\s*\*{0,2}(AC-\d+)\*{0,2}\s*\|/)
    if (m && !ids.includes(m[1])) ids.push(m[1])
  }
  return ids
}

// An AC id written right after another SRS's id ("SRS-15 AC-18") belongs to that SRS, not SRS-3.
const OTHER_SRS_AC_RE = /SRS-(?!3\b)\d+[\s:,-]*AC-\d+/g

/** SRS-3 AC ids in `text`, leaving out ids qualified by another SRS. */
const srs3Ids = (text) => text.replace(OTHER_SRS_AC_RE, '').match(AC_RE) || []

/** AC ids referenced by one test file (titles and @covers comments). */
export function extractCoverage(fileText) {
  const found = new Set()
  for (const line of fileText.split('\n')) {
    const covers = line.match(/^\s*(?:\/\/|\/\*|\*).*@covers\b(.*)$/)
    if (covers) for (const id of srs3Ids(covers[1])) found.add(id)
    // title: describe/it/test(.only|.skip|.each(...))( 'title' | "title" | `title`
    const title = line.match(/\b(?:describe|it|test)(?:\.(?:only|skip|todo|concurrent))?\s*\(\s*(['"`])(.*)$/)
    if (title) for (const id of srs3Ids(title[2])) found.add(id)
  }
  return found
}

function walk(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue
    const full = join(dir, entry.name)
    if (entry.isDirectory()) walk(full, out)
    else if (TEST_FILE_RE.test(entry.name)) out.push(full)
  }
  return out
}

/** { rows: [{ id, files, status, reason? }], failures: string[], stale: string[] } */
export function buildReport({ acIds, files, allowlist = ALLOWLIST }) {
  const rows = acIds.map((id) => {
    const covering = files.filter((f) => f.covers.has(id)).map((f) => f.path)
    if (covering.length) return { id, files: covering, status: 'covered' }
    if (allowlist[id]) return { id, files: [], status: 'allowlisted', reason: allowlist[id] }
    return { id, files: [], status: 'MISSING' }
  })
  return {
    rows,
    failures: rows.filter((r) => r.status === 'MISSING').map((r) => r.id),
    stale: rows.filter((r) => r.status === 'covered' && allowlist[r.id]).map((r) => r.id),
    unknownAllowlist: Object.keys(allowlist).filter((id) => !acIds.includes(id)),
  }
}

export function formatReport(report) {
  const lines = ['AC     status       tests']
  for (const r of report.rows) {
    const where = r.status === 'covered' ? r.files.join(', ') : r.status === 'allowlisted' ? `-- ${r.reason}` : '-- NO TEST'
    lines.push(`${r.id.padEnd(6)} ${r.status.padEnd(12)} ${where}`)
  }
  return lines.join('\n')
}

export function run(root = ROOT) {
  const acIds = parseAcIds(readFileSync(resolve(root, SRS_PATH), 'utf8'))
  const files = walk(resolve(root, 'src')).map((p) => ({
    path: relative(root, p),
    covers: extractCoverage(readFileSync(p, 'utf8')),
  }))
  const report = buildReport({ acIds, files })
  console.log(formatReport(report))
  for (const id of report.stale) console.warn(`note: ${id} is allowlisted but now has a test; remove it from ALLOWLIST`)
  for (const id of report.unknownAllowlist) console.warn(`note: ALLOWLIST entry ${id} is not an AC in SRS-3 section 12`)
  if (report.failures.length) {
    console.error(`\nTraceability FAILED: no test and no allowlist entry for ${report.failures.join(', ')}`)
    return 1
  }
  console.log(`\nTraceability OK: ${report.rows.length} ACs, ${report.rows.filter((r) => r.status === 'covered').length} covered, ${report.rows.filter((r) => r.status === 'allowlisted').length} allowlisted.`)
  return 0
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(run())
}
