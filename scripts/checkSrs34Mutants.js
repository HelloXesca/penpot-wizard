/* eslint-disable no-console */
// Non-vacuity checks of the SRS-34 test models (SRS-34 §9): the real code is run by a model test with one rule
// removed at a time, one mutant for each guard of the Quint model beside it. Every mutant must fail its test.
//   FR-4: src/utils/__tests__/streamUpdates.model.test.js (specs/quint/srs34_stream_updates.qnt)
//   FR-9, FR-10: src/utils/__tests__/fixRun.model.test.js (specs/quint/srs34_fast_edit.qnt)
//   FR-11: src/utils/__tests__/fastEdit.model.test.js (the same model, kind "edit")
//   FR-8: src/assets/tools/__tests__/buildScreens.model.test.js (specs/quint/srs34_parallel_build.qnt)
// Not mutated: G_FRAMES, as the Drawers need the ids of the answer of the board message, so no single change
// starts them before the boards exist.
// The source files are not written to: the change is made while vitest loads the module.
//
// Usage: node scripts/checkSrs34Mutants.js
// Exit 1 when the unchanged code fails, a mutant survives, or a mutant no longer matches the code.
import { startVitest } from 'vitest/node'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(fileURLToPath(import.meta.url), '../..')
const GATE = 'src/utils/streamUpdates.js'
const HANDLER = 'src/utils/streamingMessageUtils.js'
const TOOL = 'src/assets/tools/buildScreensTool.js'
const PURE = 'src/utils/screenBuild.js'
const BOARDS = 'src/plugin/screenBoards.js'
const QUEUE = 'src/codeMode/runScript.js'

const PLAN = 'src/utils/fixPlan.js'
const RUN = 'src/utils/fixRun.js'
const WRITE = 'src/plugin/planWrite.js'
const EDIT = 'src/utils/fastEdit.js'
const ONE = 'src/utils/fastEditRun.js'
const ASK = 'src/utils/decisionClient.js'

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
  { guard: 'G_SAFE', inv: 'inv_safe', file: PLAN, from: "else if (damageOf(tree, next, { guard, targets, writes: c.writes, pageBackground: lintOptions?.pageBackground }).length || (c.finding.fix.action === 'margin' && spreadsLefts(state.tree, next, c.writes)))", to: 'else if (false)' },
  { guard: 'G_SAFE', inv: 'inv_safe', file: RUN, from: 'const harm = harmful(damageOf(before, after.tree, { targets: new Set(targets), asked, pageBackground: opts.lintOptions.pageBackground, meant }), { meant }).length > 0;', to: 'const harm = false;' },
  { guard: 'G_MINE', inv: 'inv_mine', file: WRITE, from: ' || changedOf(run.after).length', to: '' },
  { guard: 'G_UNDO', inv: 'inv_undo', file: WRITE, from: '  await waitForLayout(1000);\n  kept =', to: '  deps.end({ runId });\n  await waitForLayout(1000);\n  kept =' },
  { guard: 'G_STOP', inv: 'inv_stop', file: RUN, from: "if (stopped()) return result('stopped');\n\n    const message", to: 'const message' },
]

// the score of a goal edit on the real page, which the walks of the model test do not reach
const GOAL_SCORE_MUTANTS = [
  { guard: 'G_REAL', inv: 'inv_real', file: RUN, from: 'score[0] <= picked.base[0] && score[1] <= picked.base[1] && ', to: '' },
]

const DECISION_MUTANTS = [
  { guard: 'G_CONSENT', inv: 'inv_consent', file: ONE, from: "if (!enabled) return no('off');", to: '' },
  { guard: 'G_BUILT', inv: 'inv_consent', file: ONE, from: "if (!fastEditsBuilt()) return no('off');", to: '' },
  { guard: 'G_ONCE', inv: 'inv_one_request', file: ONE, from: 'mayRepeat: () => false', to: 'mayRepeat: () => true' },
  { guard: 'G_SURE', inv: 'inv_sure', file: EDIT, from: '(a.confidence ?? 0) >= limits[name]', to: 'true' },
  { guard: 'G_LATE', inv: 'inv_one_path', file: ASK, from: 'await Promise.race([exchange(), gone])', to: 'await exchange()' },
  { guard: 'G_STOP', inv: 'inv_stop', file: ONE, from: 'attachments, signal, conversationId }, {', to: 'attachments, conversationId, signal: unused }, {', also: [{ file: ONE, from: 'const no = (why) =>', to: 'const signal = undefined;\n  const no = (why) =>' }] },
  { guard: 'G_QUIET', inv: 'inv_stop_quiet', file: ONE, from: "return no(result.status === 'stopped' ? 'stopped' : result.why ?? result.status);", to: 'return { taken: false, why: result.why ?? result.status };' },
]

const BUILD_MUTANTS = [
  { guard: 'G_LAYOUT', inv: 'inv_apart', file: BOARDS, from: 'x + w + gap', to: 'x + w' },
  { guard: 'G_LIMIT', inv: 'inv_limit', file: PURE, from: 'if (active < max) {', to: 'if (true) {' },
  { guard: 'G_BUDGET', inv: 'inv_budget', file: TOOL, from: "if (takeTurnBudget('delegations')) return", to: "if (takeTurnBudget('delegations') && false) return" },
  { guard: 'G_ONE', inv: 'inv_one_script', file: QUEUE, from: 'if (!held) {', to: 'if (true) {' },
  { guard: 'G_NOBUSY', inv: 'inv_never_busy', file: QUEUE, from: 'createMutex({ waitMs } = {})', to: 'createMutex({ waitMs = 5000 } = {})' },
  { guard: 'G_FIFO', inv: 'inv_fifo', file: QUEUE, from: 'const next = queue.shift();', to: 'const next = queue.pop();' },
  { guard: 'G_RELEASE', inv: 'inv_no_ghost', file: TOOL, from: 'own.abort()\n    signal?.removeEventListener', to: 'signal?.removeEventListener' },
  {
    guard: 'G_ALONE', inv: 'inv_alone', file: TOOL, from: "return { status: 'failed', reason: String(error", to: "throw error\n    return { status: 'failed', reason: String(error",
    also: [{ file: TOOL, from: 'await Promise.allSettled(', to: 'await Promise.all(' }],
  },
  {
    guard: 'G_STOP', inv: 'inv_stop', file: TOOL, from: "if (isStopped()) return { status: 'stopped' }\n  const check", to: 'const check',
    also: [
      { file: PURE, from: "signal?.addEventListener('abort', leave, { once: true })\n", to: '\n' },
      { file: PURE, from: 'return signal?.aborted ? SKIPPED : await fn()', to: 'return await fn()' },
    ],
  },
  {
    guard: 'G_ALL', inv: 'inv_all', file: TOOL, from: 'await Promise.allSettled(', to: 'await Promise.race(',
    also: [{ file: TOOL, from: 'String(settled[i].reason?.message ?? settled[i].reason)', to: "String('early')" }],
  },
  { guard: 'G_CLEAN', inv: 'inv_clean', file: BOARDS, from: '(removeCreated(board).shapeId ? empty : removed).push(id)', to: 'kept.push(id)' },
  { guard: 'G_KEEP', inv: 'inv_keep', file: BOARDS, from: 'board.children?.length) kept', to: 'false) kept' },
  { guard: 'G_DRAWN', inv: 'inv_done_drawn', file: TOOL, from: 'if (layers > 0) return result', to: 'return result' },
  { guard: 'G_SETTLE', inv: 'inv_drawn_done', file: TOOL, from: 'if (holds > 0) return result', to: 'if (false) return result' },
  { guard: 'G_STUCK', inv: 'inv_done_drawn', file: BOARDS, from: '? empty : removed', to: '? kept : removed' },
]

const SUITES = [
  { test: 'src/utils/__tests__/streamUpdates.model.test.js', mutants: STREAM_MUTANTS },
  { test: 'src/assets/tools/__tests__/buildScreens.model.test.js', mutants: BUILD_MUTANTS },
  { test: 'src/utils/__tests__/fixRun.model.test.js', mutants: FAST_EDIT_MUTANTS },
  { test: 'src/utils/__tests__/fixRun.test.js', mutants: GOAL_SCORE_MUTANTS },
  { test: 'src/utils/__tests__/fastEdit.model.test.js', mutants: DECISION_MUTANTS },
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
