/* eslint-disable no-console */
// Non-vacuity checks of specs/quint/srs25_design_system_care.qnt (SRS-25 §10.3).
//   1. product: all_inv must hold, with all actions and with the relocation actions only. In srs25_one_page
//      one_page_inv must hold and v_same_moved be violated; other_page_left must be violated in the product.
//      Each `module one_mut_* { // <invariant>` is such a mutant of the one-page module.
//   2. mutants: each `module mut_* { // <invariant>` has one guard G_* off; that invariant must be violated.
//   3. witnesses: each w_* value must be violated in the product model, so the state it names is reached.
//
// Usage: node scripts/checkSrs25Mutants.js [samples] [steps]     (default 20000 and 40; quint must be on PATH)
// Exit 1 when a mutant survives, a witness is not reached, all_inv fails, or quint fails for another reason.
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const SPEC = resolve(fileURLToPath(import.meta.url), '../../specs/quint/srs25_design_system_care.qnt')
const PRODUCT = 'srs25_design_system_care'
const ONE_PAGE = 'srs25_one_page'
const samples = process.argv[2] ?? '20000'
const steps = process.argv[3] ?? '40'

const source = readFileSync(SPEC, 'utf8')
const guards = [...source.matchAll(/^ {2}const (G_\w+): bool/gm)].map((m) => m[1])
const mutants = [...source.matchAll(/^module (mut_\w+) \{ \/\/ (\w+)\n([\s\S]*?)^\}/gm)]
  .map(([, main, inv, body]) => ({ main, inv, off: [...body.matchAll(/(G_\w+) = false/g)].map((m) => m[1]) }))
const oneMutants = [...source.matchAll(/^module (one_mut_\w+) \{ \/\/ (\w+)$/gm)].map(([, main, inv]) => ({ main, inv }))
const witnesses = [...source.matchAll(/^ {2}val (w_\w+) =/gm)].map((m) => m[1])
const AUDIT = new Set(['w_complete', 'w_partial', 'w_rest_complete', 'no_false_health', 'old_is_marked']) // the others need only the relocation actions
const stepFor = (name) => (AUDIT.has(name) ? 'step' : name === 'w_all_moved' ? 'stepSmooth' : 'stepReloc')
const covered = new Set(mutants.filter((m) => m.off.length === 1).map((m) => m.off[0]))
if (!guards.length || !witnesses.length || mutants.length !== guards.length || !oneMutants.length || guards.some((g) => !covered.has(g))) {
  console.error(`Every guard needs one mutant: ${guards.length} guards, ${mutants.length} mutants, ${witnesses.length} witnesses.`)
  process.exit(1)
}

/** true: violated; false: no violation found; throws when quint fails for another reason. */
function violated(main, invariant, step = 'step') {
  const r = spawnSync('quint', ['run', SPEC, `--main=${main}`, `--step=${step}`, `--invariant=${invariant}`,
    `--max-samples=${samples}`, `--max-steps=${steps}`, '--verbosity=1', '--seed=0x25'], { encoding: 'utf8' })
  if (r.error) throw r.error
  const out = `${r.stdout}${r.stderr}`
  if (/\[violation\]|Invariant violated/i.test(out)) return true
  if (r.status === 0) return false
  throw new Error(out)
}

let bad = 0
const report = (ok, yes, no, text) => {
  if (!ok) bad += 1
  console.log(`${ok ? yes : no}  ${text}`)
}
for (const step of ['step', 'stepReloc']) report(!violated(PRODUCT, 'all_inv', step), 'holds   ', 'VIOLATED', `all_inv (${step})`)
// what is built (FR-5.11): the one-page module; other_page_left must depend on the constant, and a move must happen
report(!violated(ONE_PAGE, 'one_page_inv', 'stepReloc'), 'holds   ', 'VIOLATED', `one_page_inv (${ONE_PAGE})`)
report(violated(PRODUCT, 'other_page_left', 'stepReloc'), 'broken  ', 'HOLDS', 'other_page_left with CROSS_PAGE = true')
report(violated(ONE_PAGE, 'v_same_moved', 'stepReloc'), 'reached ', 'NOT REACHED', `v_same_moved (${ONE_PAGE})`)
for (const { main, inv, off } of mutants) report(violated(main, inv, stepFor(inv)), 'killed  ', 'SURVIVED', `${off[0]} = false -> ${inv}`)
for (const { main, inv } of oneMutants) report(violated(main, inv, 'stepReloc'), 'killed  ', 'SURVIVED', `${main} -> ${inv}`)
for (const w of witnesses) report(violated(PRODUCT, w, stepFor(w)), 'reached ', 'NOT REACHED', w)
console.log(`${mutants.length + oneMutants.length} mutants, ${witnesses.length} witnesses, ${bad} problem(s). ${samples} samples, ${steps} steps.`)
process.exit(bad ? 1 : 0)
