/* eslint-disable no-console */
// Release gate (part 6.16): develop has everything on. Before a release to main the product owner decides about each
// switch of src/utils/switches.js, "on" or "off", in release-decisions.json, and the code says the same. Each answer
// has its date and the commit it was given for: it no longer counts when src or the fault list (SRS-37 §3) changed
// since (SRS-37 FR-4.2).
//
// Usage: node scripts/checkRelease.js           (npm run check:release; exit 1 while a decision is missing or differs)
//        node scripts/checkRelease.js --gate    (part of test:all: checks only on main, release/* or with RELEASE=1)
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { SWITCHES } from '../src/utils/switches.js'

const ROOT = resolve(fileURLToPath(import.meta.url), '../..')

/** `changedSince(commit)` names what changed since that commit, or null when the commit is not known. */
export function releaseProblems(switches, decisions, changedSince) {
  const problems = []
  for (const [key, on] of Object.entries(switches)) {
    const { main: decision, date, commit } = decisions[key] ?? {}
    if (decision !== 'on' && decision !== 'off') {
      problems.push(`${key}: no decision, "main" must be "on" or "off"`)
      continue
    }
    if ((decision === 'on') !== on) problems.push(`${key}: decided "${decision}", the code has it ${on ? 'on' : 'off'}`)
    if (!date || !commit) {
      problems.push(`${key}: the answer needs its "date" and "commit"`)
      continue
    }
    const changed = changedSince(commit)
    if (!changed) problems.push(`${key}: commit ${commit} is not known here`)
    else if (changed.length) problems.push(`${key}: ask again, ${changed.join(' and ')} changed since ${commit}`)
  }
  return problems
}

const FAULTS = '.gluecharm/docs/srs/srs-37.md'
export const faultList = (srs) => /^## 3\..*?(?=^## )/ms.exec(srs)?.[0] ?? ''

export const changesSince = (root = ROOT) => (commit) => {
  const git = (...args) => execFileSync('git', args, { cwd: root, stdio: 'pipe', maxBuffer: 1 << 24 }).toString()
  try {
    const sha = git('rev-parse', '--verify', '--end-of-options', `${commit}^{commit}`).trim()
    const src = git('diff', '--name-only', sha, '--', 'src') + git('ls-files', '--others', '--exclude-standard', '--', 'src')
    const now = faultList(readFileSync(resolve(root, FAULTS), 'utf8'))
    return [src.trim() && 'src', faultList(git('show', `${sha}:${FAULTS}`)) !== now && 'the fault list'].filter(Boolean)
  } catch {
    return null
  }
}

export const isRelease = (branch, env = {}) => env.RELEASE === '1' || branch === 'main' || branch.startsWith('release/')

const branchName = () => {
  try {
    return execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: ROOT, stdio: 'pipe' }).toString().trim()
  } catch {
    return '' // no git
  }
}

function main(argv) {
  if (argv.includes('--gate') && !isRelease(branchName(), process.env)) return 0
  const decisions = JSON.parse(readFileSync(resolve(ROOT, 'release-decisions.json'), 'utf8'))
  const problems = releaseProblems(SWITCHES, decisions, changesSince())
  problems.forEach((problem) => console.error(`ERROR ${problem}`))
  console.log(problems.length ? 'Release gate: failed. See docs/testing.md.' : 'Release gate: every switch is decided.')
  return problems.length ? 1 : 0
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(main(process.argv.slice(2)))
}
