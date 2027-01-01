/* eslint-disable no-console */
// Release gate (part 6.16): develop has everything on. Before a release to main the product owner decides about each
// switch of src/utils/switches.js, "on" or "off", in release-decisions.json, and the code says the same.
//
// Usage: node scripts/checkRelease.js           (npm run check:release; exit 1 while a decision is missing or differs)
//        node scripts/checkRelease.js --gate    (part of test:all: checks only on main, release/* or with RELEASE=1)
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { SWITCHES } from '../src/utils/switches.js'

const ROOT = resolve(fileURLToPath(import.meta.url), '../..')

export function releaseProblems(switches, decisions) {
  const problems = []
  for (const [key, on] of Object.entries(switches)) {
    const decision = decisions[key]?.main
    if (decision !== 'on' && decision !== 'off') problems.push(`${key}: no decision, "main" must be "on" or "off"`)
    else if ((decision === 'on') !== on) problems.push(`${key}: decided "${decision}", the code has it ${on ? 'on' : 'off'}`)
  }
  return problems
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
  const problems = releaseProblems(SWITCHES, decisions)
  problems.forEach((problem) => console.error(`ERROR ${problem}`))
  console.log(problems.length ? 'Release gate: failed. See docs/testing.md.' : 'Release gate: every switch is decided.')
  return problems.length ? 1 : 0
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(main(process.argv.slice(2)))
}
