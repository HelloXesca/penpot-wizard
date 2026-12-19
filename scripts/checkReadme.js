/* eslint-disable no-console */
// README check (SRS-13 FR-16). Fails when README.md or CONTRIBUTING.md has:
//   - a relative link or image that does not resolve, or an in-page anchor with no heading (FR-1.1)
//   - `npm run X` where X is not a script in package.json (FR-1.5)
//   - top-level (##) headings that are not SECTIONS, in order (FR-3.1)
//   - a deny-list phrase in README.md (FR-1.3, FR-1.4, FR-1.6, FR-1.7, FR-2.1)
//   - a CI badge with no workflow, or a release badge with no tag (FR-4.3)
//   - an image in .github/assets/readme/ over budget (FR-17.2)
//   - a Node version that differs from package.json engines.node (FR-1.2)
//   - more than MAX_LINES lines (NFR-3)
//
// Usage: node scripts/checkReadme.js     (exit 1 and a list of problems when a check fails)
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve, dirname, join, extname } from 'node:path'

const ROOT = resolve(fileURLToPath(import.meta.url), '../..')
export const ASSET_DIR = '.github/assets/readme'
export const DOCS = ['README.md', 'CONTRIBUTING.md']
export const MAX_LINES = 220

/** SRS-13 FR-3.1. Hero and Demo have no heading (FR-3.3). */
export const SECTIONS = [
  'Install',
  'Features',
  'Made with AI Wizard for Penpot',
  'How it works',
  'Privacy and security',
  'How we test it',
  'FAQ',
  'Troubleshooting',
  'Run it locally',
  'Contributing',
  'Credits',
  'License',
]

/** Phrases that must not appear in README.md, with the reason. Case-sensitive. */
export const DENY = [
  ['<repository-url>', 'placeholder clone URL (FR-1.3)'],
  ['Node.js 18', 'wrong Node version (FR-1.2)'],
  ['Install from file', 'Penpot loads plugins from a manifest URL (FR-1.4)'],
  ['contribution guidelines', 'link CONTRIBUTING.md instead (FR-13.2)'],
  ['SRS-', 'internal document ID (FR-1.6)'],
  ['.gluecharm', 'internal path (FR-1.6)'],
  ['coming soon', 'no announcements (FR-1.7)'],
  ['Penpot Wizard', 'old product name; use "AI Wizard for Penpot" (FR-2.1)'],
]

export const BUDGET = { '.svg': 20_000, '.png': 200_000, '.jpg': 200_000, '.jpeg': 200_000, '.gif': 5_000_000 }
export const STATIC_TOTAL = 600_000

/** Text with fenced code blocks blanked out (line count kept). */
export function stripFences(text) {
  let inFence = false
  return text
    .split('\n')
    .map((line) => {
      if (/^\s*(```|~~~)/.test(line)) {
        inFence = !inFence
        return ''
      }
      return inFence ? '' : line
    })
    .join('\n')
}

/** GitHub's heading anchor: lower case, punctuation dropped, spaces to hyphens. */
export function slug(heading) {
  return heading
    .trim()
    .toLowerCase()
    .replace(/<[^>]+>/g, '')
    .replace(/[^\p{L}\p{N} _-]/gu, '')
    .replace(/ /g, '-')
}

export function headings(text, level = 2) {
  const re = new RegExp(`^${'#'.repeat(level)} (.+?)\\s*$`)
  return stripFences(text)
    .split('\n')
    .map((l) => l.match(re)?.[1])
    .filter(Boolean)
}

function allHeadingSlugs(text) {
  return stripFences(text)
    .split('\n')
    .map((l) => l.match(/^#{1,6} (.+?)\s*$/)?.[1])
    .filter(Boolean)
    .map(slug)
}

/** Every link or image target: Markdown `](x)`, HTML href/src/srcset. */
export function linkTargets(text) {
  const body = stripFences(text)
  const out = []
  for (const m of body.matchAll(/\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)) out.push(m[1])
  for (const m of body.matchAll(/\b(?:href|src|srcset)\s*=\s*"([^"]+)"/g)) out.push(m[1].split(/\s+/)[0])
  return out
}

const isExternal = (t) => /^(https?:|mailto:)/i.test(t)

/**
 * Pure check over an in-memory view of the repo.
 * @param {object} repo
 * @param {Record<string,string>} repo.files   doc path -> text (README.md, CONTRIBUTING.md)
 * @param {(p: string) => boolean} repo.exists  repo-relative path exists
 * @param {Record<string,string>} repo.scripts  package.json scripts
 * @param {string|undefined} repo.engineNode     package.json engines.node
 * @param {boolean} repo.hasWorkflows
 * @param {boolean} repo.hasTags
 * @param {{path: string, size: number}[]} repo.assets  files in ASSET_DIR
 * @returns {string[]} problems; empty when everything passes
 */
export function check(repo) {
  const problems = []
  const readme = repo.files['README.md'] ?? ''

  for (const [doc, text] of Object.entries(repo.files)) {
    const slugs = allHeadingSlugs(text)
    for (const target of linkTargets(text)) {
      if (isExternal(target)) continue
      if (target.startsWith('#')) {
        if (!slugs.includes(target.slice(1))) problems.push(`${doc}: anchor ${target} has no heading`)
        continue
      }
      const path = join(dirname(doc), decodeURIComponent(target.split(/[?#]/)[0]))
      if (!repo.exists(path)) problems.push(`${doc}: link or image ${target} does not exist`)
    }
    for (const m of text.matchAll(/npm run ([\w:.-]+)/g)) {
      if (!(m[1] in repo.scripts)) problems.push(`${doc}: npm run ${m[1]} is not a script in package.json`)
    }
  }

  const found = headings(readme)
  if (JSON.stringify(found) !== JSON.stringify(SECTIONS)) {
    problems.push(`README.md: sections are [${found.join(' | ')}], expected [${SECTIONS.join(' | ')}]`)
  }

  for (const [phrase, why] of DENY) {
    if (readme.includes(phrase)) problems.push(`README.md: "${phrase}": ${why}`)
  }

  const urls = linkTargets(readme).filter(isExternal)
  if (!repo.hasWorkflows && urls.some((u) => /\/(actions|workflows)\//.test(u))) {
    problems.push('README.md: CI badge but .github/workflows/ has no workflow (FR-4.3)')
  }
  if (!repo.hasTags && urls.some((u) => /\/release|shields\.io\/github\/v\//.test(u))) {
    problems.push('README.md: release badge but the repo has no tag (FR-4.3)')
  }

  let staticTotal = 0
  for (const { path, size } of repo.assets) {
    const ext = extname(path).toLowerCase()
    const max = BUDGET[ext]
    if (max === undefined) problems.push(`${path}: unexpected file type in ${ASSET_DIR}`)
    else if (size > max) problems.push(`${path}: ${size} bytes, budget ${max} (FR-17.2)`)
    if (ext !== '.gif') staticTotal += size
  }
  if (staticTotal > STATIC_TOTAL) {
    problems.push(`${ASSET_DIR}: static images total ${staticTotal} bytes, budget ${STATIC_TOTAL} (FR-17.2)`)
  }

  const min = (repo.engineNode ?? '').match(/(\d+)\.(\d+)/)
  const stated = [...readme.matchAll(/Node\.js (\d+(?:\.\d+)?)/g)].map((m) => m[1])
  if (min) {
    const want = `${min[1]}.${min[2]}`
    if (!stated.includes(want)) problems.push(`README.md: must say "Node.js ${want}" (package.json engines.node)`)
    for (const s of stated) if (s !== want) problems.push(`README.md: says Node.js ${s}, engines.node wants ${want}`)
  }

  const lines = readme.split('\n').length
  if (lines > MAX_LINES) problems.push(`README.md: ${lines} lines, at most ${MAX_LINES} (NFR-3)`)

  return problems
}

function hasGitTags(root) {
  const tagsDir = join(root, '.git/refs/tags')
  if (existsSync(tagsDir) && readdirSync(tagsDir).length > 0) return true
  const packed = join(root, '.git/packed-refs')
  return existsSync(packed) && readFileSync(packed, 'utf8').includes('refs/tags/')
}

/** Builds the repo view from disk. */
export function loadRepo(root = ROOT) {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  const files = {}
  for (const doc of DOCS) {
    if (existsSync(join(root, doc))) files[doc] = readFileSync(join(root, doc), 'utf8')
  }
  const assetDir = join(root, ASSET_DIR)
  const assets = existsSync(assetDir)
    ? readdirSync(assetDir).map((f) => ({ path: `${ASSET_DIR}/${f}`, size: statSync(join(assetDir, f)).size }))
    : []
  const wf = join(root, '.github/workflows')
  return {
    files,
    exists: (p) => existsSync(join(root, p)),
    scripts: pkg.scripts ?? {},
    engineNode: pkg.engines?.node,
    hasWorkflows: existsSync(wf) && readdirSync(wf).some((f) => /\.ya?ml$/.test(f)),
    hasTags: hasGitTags(root),
    assets,
  }
}

export function run(root = ROOT) {
  const repo = loadRepo(root)
  const problems = []
  for (const doc of DOCS) if (!(doc in repo.files)) problems.push(`${doc} is missing`)
  return [...problems, ...check(repo)]
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const problems = run()
  if (problems.length) {
    console.error(`README check failed (${problems.length}):\n- ${problems.join('\n- ')}`)
    process.exit(1)
  }
  console.log('README check passed.')
}
