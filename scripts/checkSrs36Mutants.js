/* eslint-disable no-console */
// Non-vacuity checks of specs/quint/srs36_interrupted_moves.qnt (SRS-36 §7): all_inv holds in the product; each
// `module mut_* { // <invariant>` has one guard off and must break that invariant; each witness w_* must be reached.
// Usage: node scripts/checkSrs36Mutants.js     (quint must be on PATH). Exit 1 when one of them is not so.
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const SPEC = resolve(fileURLToPath(import.meta.url), '../../specs/quint/srs36_interrupted_moves.qnt')
const PRODUCT = 'srs36_interrupted_moves'
const source = readFileSync(SPEC, 'utf8')
const guards = [...source.matchAll(/^ {2}const (G_\w+): bool/gm)].map((m) => m[1])
const mutants = [...source.matchAll(/^module (mut_\w+) \{ \/\/ (\w+)\n([\s\S]*?)^\}/gm)]
  .map(([, main, inv, body]) => ({ main, inv, off: [...body.matchAll(/(G_\w+) = false/g)].map((m) => m[1]) }))
const witnesses = [...source.matchAll(/^ {2}val (w_\w+) =/gm)].map((m) => m[1])
if (!guards.length || !witnesses.length || guards.some((g) => mutants.filter((m) => m.off.length === 1 && m.off[0] === g).length !== 1)) {
  console.error('Every guard needs one mutant, and the model needs witnesses.')
  process.exit(1)
}

/** true: violated; false: no violation found; throws when quint fails for another reason. */
function violated(main, invariant) {
  const r = spawnSync('quint', ['run', SPEC, `--main=${main}`, `--invariant=${invariant}`,
    '--max-samples=20000', '--max-steps=30', '--verbosity=1', '--seed=0x36'], { encoding: 'utf8' })
  if (r.error) throw r.error
  const out = `${r.stdout}${r.stderr}`
  if (/\[violation\]/.test(out)) return true
  if (r.status === 0) return false
  throw new Error(`quint failed on ${main} ${invariant}:\n${out}`)
}

let problems = 0
const expect = (main, inv, want) => {
  const got = violated(main, inv)
  if (got !== want) problems += 1
  console.log(`${got === want ? 'ok     ' : 'PROBLEM'} ${main} ${inv}: ${got ? 'violated' : 'holds'}`)
}
expect(PRODUCT, 'all_inv', false)
for (const { main, inv } of mutants) expect(main, inv, true)
for (const w of witnesses) expect(PRODUCT, w, true)
console.log(`${problems} problems`)
process.exit(problems ? 1 : 0)
