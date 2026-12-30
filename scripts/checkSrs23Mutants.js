/* eslint-disable no-console */
// Non-vacuity checks of specs/quint/srs23_project_search.qnt (SRS-23 §10.3).
// Guards: FR-2.2 (also the libraries that are not read), FR-2.3, FR-2.5, FR-2.6, FR-2.12, FR-3.1.
//   1. mutants: each guard G_* is set to false in a scratch copy; the invariant named beside it must be violated.
//   2. witnesses: each w_* value must be violated in the unchanged model, so the state it names is reached.
//
// Usage: node scripts/checkSrs23Mutants.js [samples] [steps]     (default 20000 and 30; quint must be on PATH)
// Exit 1 when a mutant survives, a witness is not reached, or quint fails for another reason.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const SPEC = resolve(fileURLToPath(import.meta.url), '../../specs/quint/srs23_project_search.qnt')
const samples = process.argv[2] ?? '20000'
const steps = process.argv[3] ?? '30'
const SEEDS = ['1', '2', '3', '4', '5', '6', '7', '8']

const source = readFileSync(SPEC, 'utf8')
const guards = [...source.matchAll(/^ {2}val (G_\w+)\s*= true .*-> (\w+)\s*$/gm)].map(([, guard, inv]) => ({ guard, inv }))
const witnesses = [...source.matchAll(/^ {2}val (w_\w+) =/gm)].map((m) => m[1])
const allGuards = [...source.matchAll(/^ {2}val G_\w+/gm)].length
if (!guards.length || guards.length !== allGuards || !witnesses.length) {
  console.error(`Could not read the guards (${guards.length} of ${allGuards}) or the witnesses (${witnesses.length}) of the model.`)
  process.exit(1)
}

const dir = mkdtempSync(join(tmpdir(), 'srs23-'))
let bad = 0

/** true: violated; false: no violation found; throws when quint fails for another reason. */
function violated(file, invariant, seed) {
  const r = spawnSync('quint', ['run', file, `--invariant=${invariant}`, `--max-samples=${samples}`, `--max-steps=${steps}`, '--verbosity=1', ...(seed ? [`--seed=${seed}`] : [])], { encoding: 'utf8' })
  if (r.error) throw r.error
  const out = `${r.stdout}${r.stderr}`
  if (/\[violation\]|Invariant violated/i.test(out)) return true
  if (r.status === 0) return false
  throw new Error(out)
}

try {
  for (const { guard, inv } of guards) {
    const file = join(dir, `${guard}.qnt`)
    writeFileSync(file, source.replace(new RegExp(`^( {2}val ${guard}\\s*= )true`, 'm'), '$1false'))
    const ok = violated(file, inv)
    if (!ok) bad += 1
    console.log(`${ok ? 'killed  ' : 'SURVIVED'}  ${guard} = false -> ${inv}`)
  }
  // Some states are rare in random runs (a complete answer is reached in about a third of them), so a
  // witness is looked for under fixed seeds, one after the other: reproducible, and any one is enough.
  for (const w of witnesses) {
    const seed = SEEDS.find((x) => violated(SPEC, w, x))
    if (!seed) bad += 1
    console.log(`${seed ? `reached (seed ${seed})` : 'NOT REACHED'}  ${w}`)
  }
} finally {
  rmSync(dir, { recursive: true, force: true })
}
console.log(`${guards.length} mutants, ${witnesses.length} witnesses, ${bad} problem(s). ${samples} samples, ${steps} steps.`)
process.exit(bad ? 1 : 0)
