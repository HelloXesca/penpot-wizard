/* eslint-disable no-console */
// Non-vacuity checks of the SRS-34 FR-4 test model (SRS-34 §9):
//   the real code is run by src/utils/__tests__/streamUpdates.model.test.js with one rule removed at a time,
//   one mutant for each guard of specs/quint/srs34_stream_updates.qnt. Every mutant must fail the test.
//   The source files are not written to: the change is made while vitest loads the module.
//
// Usage: node scripts/checkSrs34Mutants.js
// Exit 1 when the unchanged code fails, a mutant survives, or a mutant no longer matches the code.
import { startVitest } from 'vitest/node'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(fileURLToPath(import.meta.url), '../..')
const TEST = 'src/utils/__tests__/streamUpdates.model.test.js'
const GATE = 'src/utils/streamUpdates.js'
const HANDLER = 'src/utils/streamingMessageUtils.js'

const MUTANTS = [
  { guard: 'G_GROUP', inv: 'inv_rate', file: GATE, from: 'if (timer !== null) return\n', to: '\n' },
  { guard: 'G_TIMER', inv: 'inv_will_show', file: GATE, from: 'drawNow()\n    startTimer()\n  }', to: '}' },
  { guard: 'G_TOOL', inv: 'inv_order', file: HANDLER, from: "this.gate.flush(); // SRS-34 FR-4.3", to: '// SRS-34 FR-4.3' },
  { guard: 'G_END', inv: 'inv_complete', file: GATE, from: 'close() {\n      flush()', to: 'close() {\n      waiting = null', also: [{ file: HANDLER, from: 'this.gate.flush(); // before any error', to: '// before any error' }] },
  { guard: 'G_LATE', inv: 'inv_no_late', file: HANDLER, from: 'return !!current && current.id === messageId', to: 'return !!current' },
]

async function passes(mutant) {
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
  const vitest = await startVitest('test', [TEST], { root: ROOT, watch: false, reporters: [{}] }, { plugins: [plugin] })
  const modules = vitest.state.getTestModules()
  const ok = modules.length === 1 && modules[0].ok() && vitest.state.getUnhandledErrors().length === 0
  await vitest.close()
  if (applied.size !== changes.length) throw new Error(`${mutant.guard}: the text to change is not in the code any more`)
  return ok
}

let bad = 0
if (!(await passes(null))) {
  console.error('The model test fails on the unchanged code.')
  process.exit(1)
}
for (const mutant of MUTANTS) {
  const survived = await passes(mutant)
  if (survived) bad += 1
  console.log(`${survived ? 'SURVIVED' : 'killed  '}  ${mutant.guard} removed -> ${mutant.inv}`)
}
console.log(`${MUTANTS.length} mutants of the code, ${bad} problem(s).`)
process.exitCode = bad ? 1 : 0
