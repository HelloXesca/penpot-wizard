/* eslint-disable no-console */
// Non-vacuity checks of the SRS-34 test models (SRS-34 §9): the real code is run by each model test with one rule
//   removed at a time, one mutant for each guard of its Quint model that the code has
//   (specs/quint/srs34_stream_updates.qnt for FR-4, srs34_fast_edit.qnt for FR-9 and FR-10). Every mutant must fail
//   the test.
//   The source files are not written to: the change is made while vitest loads the module.
//
// Usage: node scripts/checkSrs34Mutants.js
// Exit 1 when the unchanged code fails, a mutant survives, or a mutant no longer matches the code.
import { startVitest } from 'vitest/node'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(fileURLToPath(import.meta.url), '../..')
const GATE = 'src/utils/streamUpdates.js'
const HANDLER = 'src/utils/streamingMessageUtils.js'

const PLAN = 'src/utils/fixPlan.js'
const RUN = 'src/utils/fixRun.js'
const WRITE = 'src/plugin/planWrite.js'

const STREAM_MUTANTS = [
  { guard: 'G_GROUP', inv: 'inv_rate', file: GATE, from: 'if (timer !== null) return\n', to: '\n' },
  { guard: 'G_TIMER', inv: 'inv_will_show', file: GATE, from: 'drawNow()\n    startTimer()\n  }', to: '}' },
  { guard: 'G_TOOL', inv: 'inv_order', file: HANDLER, from: "this.gate.flush(); // SRS-34 FR-4.3", to: '// SRS-34 FR-4.3' },
  { guard: 'G_END', inv: 'inv_complete', file: GATE, from: 'close() {\n      flush()', to: 'close() {\n      waiting = null', also: [{ file: HANDLER, from: 'this.gate.flush(); // before any error', to: '// before any error' }] },
  { guard: 'G_LATE', inv: 'inv_no_late', file: HANDLER, from: 'return !!current && current.id === messageId', to: 'return !!current' },
]

const FAST_EDIT_MUTANTS = [
  { guard: 'G_BETTER', inv: 'inv_better', file: PLAN, from: 'if (better(score, state.score)) {', to: 'if (!better(state.score, score)) {' },
  { guard: 'G_BOUND', inv: 'inv_bounded', file: PLAN, from: 'if (depth >= maxSteps) {', to: 'if (depth >= 20) {' },
  { guard: 'G_PROTECT', inv: 'inv_protected', file: PLAN, from: 'writes.some((w) => protectedWhy(w, idx, locked))) continue;', to: 'false) continue;' },
  { guard: 'G_FRESH', inv: 'inv_fresh', file: WRITE, from: 'if (changed.length || locked.length)', to: 'if (locked.length)' },
  { guard: 'G_REAL', inv: 'inv_real', file: RUN, from: 'keep = !after.truncated && judged.helped;', to: 'keep = true;' },
  { guard: 'G_MINE', inv: 'inv_mine', file: WRITE, from: ' || changedOf(run.after).length', to: '' },
  { guard: 'G_UNDO', inv: 'inv_undo', file: WRITE, from: '    await waitForLayout(1000);\n    const after', to: '    deps.end({ runId });\n    await waitForLayout(1000);\n    const after' },
  { guard: 'G_STOP', inv: 'inv_stop', file: RUN, from: "if (stopped()) return result('stopped');\n\n    const message", to: 'const message' },
]

const SUITES = [
  { test: 'src/utils/__tests__/streamUpdates.model.test.js', mutants: STREAM_MUTANTS },
  { test: 'src/utils/__tests__/fixRun.model.test.js', mutants: FAST_EDIT_MUTANTS },
]

async function passes(test, mutant) {
  const changes = mutant ? [mutant, ...(mutant.also ?? [])] : []
  const applied = new Set()
  const plugin = {
    name: 'srs34-mutant',
    enforce: 'pre',
    transform(code, id) {
      let out = code
      for (const change of changes) {
        if (id !== resolve(ROOT, change.file) || !out.includes(change.from)) continue
        out = out.replace(change.from, change.to)
        applied.add(change)
      }
      return out === code ? null : { code: out, map: null }
    },
  }
  const vitest = await startVitest('test', [test], { root: ROOT, watch: false, reporters: [{}] }, { plugins: [plugin] })
  const modules = vitest.state.getTestModules()
  const ok = modules.length === 1 && modules[0].ok() && vitest.state.getUnhandledErrors().length === 0
  await vitest.close()
  if (applied.size !== changes.length) throw new Error(`${mutant.guard}: the text to change is not in the code any more`)
  return ok
}

let bad = 0
let count = 0
for (const { test, mutants } of SUITES) {
  if (!(await passes(test, null))) {
    console.error(`${test} fails on the unchanged code.`)
    process.exit(1)
  }
  for (const mutant of mutants) {
    const survived = await passes(test, mutant)
    count += 1
    if (survived) bad += 1
    console.log(`${survived ? 'SURVIVED' : 'killed  '}  ${mutant.guard} removed -> ${mutant.inv}`)
  }
}
console.log(`${count} mutants of the code, ${bad} problem(s).`)
process.exitCode = bad ? 1 : 0
