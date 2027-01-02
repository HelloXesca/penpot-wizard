/* eslint-disable no-console */
// Non-vacuity checks of the four models of SRS-37 (§8), or of the models named on the command line (SRS-38, SRS-39): all_inv holds in the product; each `module mut_* { // <invariant>`
// has one guard off and must break that invariant; each witness w_* must be reached.
// Usage: node scripts/checkSrs37Mutants.js [model ...]     (quint must be on PATH). Exit 1 when one of them is not so.
// A model whose traces need more than 30 steps says so in a line `// max-steps: N`.
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const DIR = resolve(fileURLToPath(import.meta.url), '../../specs/quint')
let problems = 0

/** true: violated; false: no violation found; throws when quint fails for another reason. */
function violated(spec, main, invariant, steps) {
  const r = spawnSync('quint', ['run', spec, `--main=${main}`, `--invariant=${invariant}`,
    '--max-samples=20000', `--max-steps=${steps}`, '--verbosity=1', '--seed=0x37'], { encoding: 'utf8' })
  if (r.error) throw r.error
  const out = `${r.stdout}${r.stderr}`
  if (/\[violation\]/.test(out)) return true
  if (r.status === 0) return false
  throw new Error(`quint failed on ${main} ${invariant}:\n${out}`)
}

const named = process.argv.slice(2)
for (const product of named.length ? named : ['srs37_known_faults', 'srs37_turn_end', 'srs37_page_read', 'srs37_cut_run']) {
  const spec = resolve(DIR, `${product}.qnt`)
  const source = readFileSync(spec, 'utf8')
  const guards = [...source.matchAll(/^ {2}const (G_\w+): bool/gm)].map((m) => m[1])
  const mutants = [...source.matchAll(/^module (mut_\w+) \{ \/\/ (\w+)\n([\s\S]*?)^\}/gm)]
    .map(([, main, inv, body]) => ({ main, inv, off: [...body.matchAll(/(G_\w+) = false/g)].map((m) => m[1]) }))
  const witnesses = [...source.matchAll(/^ {2}val (w_\w+) =/gm)].map((m) => m[1])
  if (!guards.length || !witnesses.length || guards.some((g) => mutants.filter((m) => m.off.length === 1 && m.off[0] === g).length !== 1)) {
    console.error(`${product}: every guard needs one mutant, and the model needs witnesses.`)
    process.exit(1)
  }
  const steps = source.match(/^\/\/ max-steps: (\d+)$/m)?.[1] ?? 30
  const expect = (main, inv, want) => {
    const got = violated(spec, main, inv, steps)
    if (got !== want) problems += 1
    console.log(`${got === want ? 'ok     ' : 'PROBLEM'} ${main} ${inv}: ${got ? 'violated' : 'holds'}`)
  }
  expect(product, 'all_inv', false)
  for (const { main, inv } of mutants) expect(main, inv, true)
  for (const w of witnesses) expect(product, w, true)
}
console.log(`${problems} problems`)
process.exit(problems ? 1 : 0)
