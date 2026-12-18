# SRS-3 "Code Mode" — Updated Implementation Plan (v2, after the M0 spike)

Repo: `/Users/newxesca/Repositories/penpot-wizard`. Requirements: `/Users/newxesca/Repositories/penpot-wizard/.gluecharm/docs/srs/srs-3.md` (v0.2).
This replaces my first plan. Nothing was modified. I read SRS v0.2, the spike code (`src/spike/SpikePanel.jsx`, `src/plugin/spikeHandlers.js`, the diffs to `plugin.js`, `types.js`, `main.jsx`, `vite.config.plugin.js`, `package.json`) and re-checked a few repo facts.

---

## 1. What changes, and the three decisions I need from you

**Primary engine is now B** (script evaluated in the plugin realm). **A (QuickJS) becomes a pluggable "safe mode" engine.** Both sit behind one `run-script` contract.

Three points where the spike results force a design choice:

1. **Evaluate in a child `Compartment`, not bare `new Function`, if M0 confirms it works.** S1 says `Compartment` is defined in the plugin realm. With bare `new Function`, script code resolves every ambient global by bare name (`setTimeout`, `setInterval`, the real `penpot`, `fetch` until deleted), and parameter shadowing has to list each one. A child compartment gets only what we hand it. This is the difference between "deny what we thought of" and "allow what we chose". `new Function` plus shadowing stays as the fallback evaluator.
2. **Two script surfaces, and only one is portable.** Raw `penpot.*` cannot exist in QuickJS (live objects do not cross). So "engine swappable per agent" only holds for scripts that use the tool facade `api.*` and `utils`. Plan: B offers `penpot` (guarded) **and** `api`; A offers `api` only. A script that touches `penpot` in A fails with a clear error.
3. **B cannot meet the memory cap or stop CPU burned inside native built-ins.** Loop instrumentation stops loops written by the model. It does not stop `'x'.repeat(2**30)`, a pathological regex, or `new Array(1e9).fill(0)`. This needs your explicit acceptance, or `quickjs` as the default engine for agents you do not trust. See section 11, item 1.

---

## 2. New repo facts found while re-reading (they simplify the plan)

| Fact | Evidence | Consequence |
|---|---|---|
| zod is already in the plugin bundle and runs under SES | `src/plugin/utils.js` imports `../types/shapeTypes` | Zod validation can run inside the plugin realm; no new SES risk |
| The scriptable tool modules import only `zod`, `@/types/*`, `./constants`, `@/utils/pluginUtils` | Import lines of `toolsCreateShapes`, `toolsModifyShapes`, `toolsCompoundShapes`, `toolsLayoutShapes`, `toolsInteractions`, `toolsFlows`, `toolsReorderShapes`, `toolsTokens`, `functionTools` | The same tool definitions can be bundled into `plugin.js` by aliasing `@/utils/pluginUtils` to a direct in-realm dispatcher. The facade is then generated from the registry in both engines with no duplicate |
| The plugin does not call `fetch` | grep of `src/plugin` | FR-4.7 (`delete globalThis.fetch`) is safe today |
| The plugin calls `penpot.uploadMediaUrl(name, url)` | `src/plugin/mainHandlers.js:282` | Penpot fetches a URL on our behalf. A script with access to it has a network channel. Must be on the deny list |
| `dist/plugin.js` currently has no `eval(`, `import(`, `<!--`, `-->` | grep on the built file | The CI check starts green |
| zod contains `import()` inside a comment | `node_modules/zod/v4/core/json-schema-generator.js:29` | Dev builds are not minified, so comments survive. Keep `z.toJSONSchema` out of the plugin bundle and run the bundle check on dev builds too |
| The spike left changes in tracked files | `package.json` (both QuickJS variants), `src/main.jsx`, `src/plugin/plugin.js`, `src/types/types.js`, `vite.config.plugin.js` | WP-1.0 cleans this up; the asyncify package must be removed |

Not verified by me: that SES also rejects `import(` and HTML-comment tokens (`<!--`, `-->`). I believe it does by default, including the false positive on `a-->b`, but the spike only proved `eval(`. Section 5 checks it.

---

## 3. Architecture

```
UI iframe                                         Plugin realm (SES compartment)
---------                                         ------------------------------
run-script tool
  -> runScript (mutex, limits, result shaping)
       -> prepareScript (acorn: reject, sanitise, instrument)
       -> engine = plugin | quickjs
          plugin engine  --SCRIPT_RUN-------------> scriptRunner
                         <--result---------------     undo block, flags, waitForSave
                         --SCRIPT_ABORT---------->    evaluator: child Compartment | new Function
                                                      endowments: penpot (guarded), api (facade),
                                                                  utils, console, guard
          quickjs engine (main thread, lazy)
              host fn -> UI tool function --bridge-> existing handlers
              --SCRIPT_BEGIN / SCRIPT_END---------> undo session
```

### 3.1 Engine B details

**Evaluator.** Preferred: `new Compartment(endowments).evaluate(source)` where `source` is `(async () => {\n<prepared code>\n})()`. After creating the compartment, delete `Function`, `eval` and `Compartment` from its `globalThis` if M0 shows that is possible. Fallback: `new Function(...names, '"use strict"; return (async () => {\n' + code + '\n})()')` with a shadow list (`fetch`, `setTimeout`, `setInterval`, `clearTimeout`, `clearInterval`, `globalThis`, `Function`, `Compartment`, `lockdown`, `harden`, `structuredClone`, `atob`, `btoa` passed as `undefined`, and `penpot` passed as the guarded proxy). The token `eval` cannot be a parameter name in strict mode, so the pre-scan rejects it.

**Plugin start-up hardening (FR-4.7).** First statements of `plugin.js`: `delete globalThis.fetch`; record `typeof fetch`, `typeof XMLHttpRequest`, `typeof WebSocket` into the capability report.

**Prepared code (UI side, `prepareScript`).** Three jobs, in this order:

1. *Reject* with line/column and a rule ID: `import`/`export` declarations, `import()`, `import.meta`, `with`, `debugger`, identifiers `eval`, `Function`, `globalThis`, `Compartment`, `lockdown`, `harden`, member access `.constructor` and `.__proto__` (dot form and string-literal computed form), top-level `this`, any identifier starting with the reserved prefix `__wz`.
2. *Sanitise* tokens that SES rejects in source text: inside string, template and regex literals, rewrite `eval(`, `import(`, `<!--`, `-->` with an escape (for example `--\x3e`). Blank out comments in place. Rewrite the code form `a-->b` to `a-- >b`. A model writing a button label "Next -->" must not kill the run.
3. *Instrument*:
   - every loop body (`while`, `do…while`, `for`, `for…in`, `for…of`, `for await`) starts with `__wz.g();`, wrapping non-block bodies in a block;
   - every function body starts with `__wz.g();`, and expression-bodied arrows become `(__wz.g(), expr)`;
   - every `await X` becomes `(await __wz.y(await X))`;
   - if M0 shows error stacks are unusable, every statement in a block also gets `__wz.l = <line>;`.

   Edits are made with `magic-string` so original line numbers are preserved.

**Guard (`__wz`, plugin side).**
- `g()`: increments the iteration counter; throws `LoopBudgetExceeded` over `maxIterations`; every 1024 calls reads `Date.now()` and throws `SyncSliceExceeded` if the script has run more than `maxSyncSliceMs` without yielding, or `Timeout` past the wall-clock deadline; throws `Aborted` if the abort flag is set or the run has ended.
- `y(v)`: called on every resumed `await`. Checks abort, deadline and "run ended". If more than `yieldEveryMs` of sync time has accumulated it returns a promise resolved by `setTimeout(0)` so Penpot repaints and the `SCRIPT_ABORT` message can be delivered; otherwise it returns `v`.
- After the run ends (any reason) the guard is poisoned: every later `g()`/`y()` throws. A continuation left over from a timed-out script dies at its next resume.

**Guarded `penpot` (Open Question 1c).** A shallow `Proxy` over the real `penpot`:
- Deny (throws `ScriptPermissionError` naming the member): `ui`, `closePlugin`, `on`, `off`, `localStorage`, `history`, `flags` (writes), `uploadMediaUrl`, `openViewer`, `openPage`, `createPage`, `fonts` writes, and `penpotMgmt` if ever present.
- Count and ledger: `createRectangle`, `createEllipse`, `createPath`, `createBoard`, `createText`, `createShapeFromSvg`, `createShapeFromSvgWithImages`, `group`, `createBoolean` increment `ops`, record the new ID, and enforce `maxCreatedShapes` and `maxOps`.
- After the run ends every access throws.
- Limitation to document: `shape.clone()` and component instances are created through live shape objects and are not intercepted. A before/after ID diff of `penpot.currentPage.findShapes()` completes `createdShapeIds` for reporting. Rollback deletes only intercepted IDs plus facade-created IDs, never diff-only IDs, so a collaborator's shape is not deleted.

**In-realm tool facade (`api.*`).** `plugin.js` bundles the same tool definitions as the UI through a barrel `src/assets/tools/scriptableTools.js`. In `vite.config.plugin.js`, `@/utils/pluginUtils` is aliased to `src/plugin/inRealmPluginUtils.js`, whose `sendMessageToPlugin(type, payload)` calls the extracted dispatcher directly. `api.fn(args)` then does: `inputSchema.safeParse` → `tool.function(data)` → throw `ApiError` on `success: false` → return a JSON clone of `payload`. During each facade call `penpot.flags.naturalChildOrdering` is forced to `false` (the existing handlers were written for that) and restored afterwards.

**Run wrapper (FR-4.12, FR-5).** Order inside `handleScriptRun`: capability check → `waitForLayoutUpdate(10 s)` if present (errors logged, not fatal) → set `throwValidationErrors = true`, `naturalChildOrdering = true` → `undoBlockBegin()` → evaluate, raced against a `setTimeout` deadline → `finally`: optional rollback deletes, `undoBlockFinish()`, restore flags, poison guard → `waitForSave(30 s)` if present, reported as `saved: true | false | 'timeout' | 'unsupported'` → respond.

**Abort (FR-4.5).** The UI sends `SCRIPT_ABORT { runId }`. The plugin sets the flag when its event loop is free. A script that never awaits cannot be interrupted before `maxSyncSliceMs`. "Promptly" therefore means: at the next `await`, or within `maxSyncSliceMs`.

### 3.2 Engine A details (unchanged in substance, simplified)

- Sync single-file build, host functions return QuickJS promises, `executePendingJobs()` after each settle, every handle disposed (S9, S10). The spike's `runQuickJs` in `src/spike/SpikePanel.jsx` is the reference pattern.
- Runs on the UI main thread. The spike showed a 30 ms load and a working interrupt. I dropped the Web Worker from the first plan: the interrupt handler gets the same sync-slice budget, so a tight loop cannot hold the iframe for the full 60 s.
- Host functions call the UI-side tool functions over the existing bridge. Undo uses `SCRIPT_BEGIN`/`SCRIPT_END` messages, because the block lives in the plugin.
- No instrumentation needed; `prepareScript` runs in "lint" mode (syntax and `import` rejection only).

### 3.3 Engine selection and fallback (FR-7.3)

`codeMode.engine: 'auto' | 'plugin' | 'quickjs'`, default `auto`:
1. `plugin` if `SCRIPT_CAPS` reports a working evaluator and `fetch` removed.
2. else `quickjs` if the 8-byte WASM preflight compiles.
3. else classic tools, with a user notice and agent re-initialisation.

### 3.4 Batching is dropped

S7 shows the bridge is ~11 ms per call against ~12 ms of Penpot's own cost. B removes it entirely and A is "baseline + 80 ms". The first plan's `BATCH` message and micro-batching WP are removed. See section 11, item 6.

---

## 4. Shared contracts (give this section to every implementing agent with its WP)

### 4.1 Layout

```
src/codeMode/
  config.js              limits
  prepareScript.js       acorn reject / sanitise / instrument
  runScript.js           orchestrator (mutex, engine choice, result shaping)
  errorFormat.js         model-facing errors, code frames
  engines/pluginEngine.js
  engines/quickjsEngine.js
  engines/selectEngine.js
  status.js              $codeModeStatus, capability cache
  apiRegistry.js  naming.js  dtsEmitter.js  apiDocs.js
  agentMode.js  prompt.js
  testing/fakePenpotHost.js  testing/fakePenpotApi.js
  bench/
  __tests__/
src/assets/tools/scriptableTools.js   plugin-safe barrel
src/assets/tools/codeModeTools.js     run-script, describe-api
src/plugin/dispatch.js                extracted switch
src/plugin/inRealmPluginUtils.js      direct dispatcher behind the pluginUtils alias
src/plugin/script/scriptRunner.js     SCRIPT_RUN / SCRIPT_ABORT / SCRIPT_CAPS
src/plugin/script/evaluator.js        Compartment | new Function
src/plugin/script/guard.js
src/plugin/script/guardedPenpot.js
src/plugin/script/apiFacade.js
src/plugin/script/scriptUtils.js      utils helpers (shared source with QuickJS prelude)
src/plugin/script/undoSession.js      SCRIPT_BEGIN / SCRIPT_END (engine A)
scripts/checkPluginBundle.js
```

### 4.2 Limits (`src/codeMode/config.js`)

```js
export const DEFAULT_LIMITS = {
  timeoutMs: 60_000,
  maxSyncSliceMs: 5_000,      // longest stretch without yielding (B: tab frozen at most this long)
  yieldEveryMs: 50,           // B: y() yields to the event loop past this
  maxIterations: 2_000_000,   // B: loop + function-entry counter
  maxOps: 500,                // facade calls + intercepted penpot creates
  maxCreatedShapes: 300,
  memoryBytes: 64 * 1024 * 1024,   // quickjs engine only
  maxCodeBytes: 64 * 1024,
  maxLogLines: 200, maxLogBytes: 8 * 1024,
  maxResultBytes: 16 * 1024,
  maxSleepMs: 5_000,
};
```

`maxSyncSliceMs` is 5 s because S7 measured ~12 ms per shape: a legitimate non-awaiting script that creates 300 shapes runs ~3.6 s.

### 4.3 `run-script` I/O (same for both engines)

Input: `{ code: string, description?: string, onError?: 'keep' | 'rollback' }`.

Output (always returned, never thrown):
```js
{
  success: boolean,
  engine: 'plugin' | 'quickjs',
  result?: any,                    // JSON, or { truncated: true, bytes, preview }
  logs: string[],
  error?: {
    type: 'SyntaxError' | 'ScriptRejected' | 'ScriptError' | 'ApiValidationError' | 'ApiCallError'
        | 'PermissionError' | 'LoopBudgetExceeded' | 'SyncSliceExceeded' | 'Timeout'
        | 'MemoryLimit' | 'LimitExceeded' | 'Aborted' | 'EngineUnavailable' | 'Busy',
    message: string,
    line?: number, column?: number,          // in the model's code; column best-effort
    codeFrame?: string,
    rule?: string,                           // for ScriptRejected, e.g. 'no-constructor-access'
    call?: { fn, index, args?, issues?: [{ path, message, expected? }] },
    hint?: string,
  },
  createdShapeIds: string[],                 // capped at 200
  stats: { durationMs, ops, opsSucceeded, createdCount, iterations?, loadMs? },
  undo: { grouped: boolean, rolledBack: boolean, rollbackFailures?: string[] },
  saved?: true | false | 'timeout' | 'unsupported',
}
```

### 4.4 Engine interface

```js
// every engine module exports:
export const id                                   // 'plugin' | 'quickjs'
export async function probe()                     // -> { ok: boolean, reason?: string, caps?: object }
export async function run({ runId, code, prepared, limits, onError, surface, apiFnNames, signal })
// -> EngineOutcome = { ok, result?, error?: { name, message, line?, column?, stack?, call?, rule? },
//                      logs, ops, opsSucceeded, createdShapeIds, iterations?,
//                      undo: { grouped, rolledBack, rollbackFailures? }, saved?, durationMs }
```

`prepared` is the output of `prepareScript(code, { mode })`: `{ source, lineOffset, usesPenpot, usesApi }`, `mode: 'instrument' | 'lint'`.

### 4.5 Plugin messages (add to `ClientQueryType`)

```
SCRIPT_CAPS   payload {}  -> payload { evaluator: 'compartment' | 'function' | 'none', fetchRemoved, undoBlock,
                                        waitForSave, waitForLayoutUpdate, flags, penpotVersion }
SCRIPT_RUN    payload { runId, source, lineOffset, limits, onError, surface: 'penpot' | 'api' | 'both' }
              -> payload = EngineOutcome
SCRIPT_ABORT  payload { runId } -> payload { known: boolean }
SCRIPT_BEGIN  payload { runId, watchdogMs } -> payload { undoGrouped }            (engine A)
SCRIPT_END    payload { runId, deleteShapeIds? } -> payload { deleted, deleteFailures }   (engine A)
```

`sendMessageToPlugin(type, payload, { timeoutMs } = {})` gains an optional timeout. `SCRIPT_RUN` uses `limits.timeoutMs + 45 s` (layout wait, save wait, margin). Other callers are unchanged.

### 4.6 Script-visible surface

- `api.<fn>(args)`: async, Zod-validated, returns the tool `payload`, throws `ApiError`. Both engines.
- `utils`: `range`, `chunk`, `clamp`, `lerp`, `hexToRgb`, `rgbToHex`, `lighten`, `darken`, `grid(...)`, `sleep(ms)`, `yield()`. Both engines.
- `console`: `log`, `info`, `warn`, `error`, `debug`. Both engines.
- `penpot`: guarded raw Plugin API. Engine `plugin` only.
- Timing: `Date.now()` only (FR-4.11).

### 4.7 Agent config

```js
{
  executionMode: 'tools' | 'code' | 'hybrid',      // default 'tools'
  codeMode: {
    engine: 'auto' | 'plugin' | 'quickjs',         // default 'auto'
    surface: 'both' | 'api' | 'penpot',            // default 'both'; forced to 'api' on quickjs
    apiToolIds?: string[], apiGroups?: string[],
    limits?: Partial<DEFAULT_LIMITS>,
  },
}
```

---

## 5. Milestone M0 — finish the open B verifications

Reuse the spike harness (`?spike=1`). M0 produces a results table appended to SRS section 5.1 and these gates:

| Gate | Question | If the answer is no |
|---|---|---|
| G-U | One Ctrl+Z reverts a whole script run, including runs that `await` | FR-5.1 becomes best-effort; result reports `undo.grouped: false` |
| G-C | A child `Compartment` evaluates async code, sees only its endowments, and `Function`/`eval` can be removed or are inert | Use `new Function` + shadow list; the reject rules become load-bearing |
| G-L | Instrumented adversarial scripts never freeze the tab longer than `maxSyncSliceMs` | Lower budgets; if still failing, make `quickjs` the default engine |
| G-S | Runtime errors in evaluated code carry a usable line in `e.stack` | Enable `__wz.l` statement markers |
| G-V | The above hold on the oldest Penpot version you intend to support | Version gate in `SCRIPT_CAPS`; older versions use `quickjs` |

### WP-0.3 Extend the spike probes — MEDIUM
- **Files (throwaway):** `src/plugin/spikeHandlers.js`, `src/spike/SpikePanel.jsx`.
- **Add probes that return data, one button each:**
  1. `compartment`: `const c = new Compartment({ a: 1 }); c.evaluate('typeof a + typeof penpot + typeof fetch + typeof setTimeout')`; then an async IIFE through `c.evaluate`; then `delete c.globalThis.Function`, `delete c.globalThis.eval` and report `typeof` of each from inside the compartment.
  2. `ctorChain`: inside both evaluators, `(function(){}).constructor('return 1')()`, `(()=>{})['const'+'ructor']('return 1')()`, `(async()=>{}).constructor`, `(function*(){}).constructor`. Report value or error text for each.
  3. `sesTokens`: evaluate four tiny sources through each evaluator whose string literals contain `eval(`, `import(`, `<!--`, `-->`, plus the code form `let a=2,b=1; a-->b`. Report which throw and the message.
  4. `stack`: evaluate a 6-line script that throws on its line 4; report `e.stack`, `e.lineNumber`, `e.message`.
  5. `flagsAndWaits`: report `typeof penpot.waitForSave`, `typeof penpot.waitForLayoutUpdate`, current flag values, `penpot.version`; time `await penpot.waitForSave()` when nothing is pending and right after creating a shape.
  6. `timers`: from inside each evaluator, `typeof setTimeout`, `typeof setInterval`.
  7. `proxy`: wrap `penpot` in a `Proxy` with a deny set; confirm `createRectangle()` works through it, `ui` throws, and shapes returned are usable.
- **Acceptance:** a JSON dump per probe, pasted into the results note.

### WP-0.4 Loop-instrumentation prototype — HARD
- **Files:** create `src/codeMode/prepareScript.js` and `src/codeMode/__tests__/prepareScript.test.js` (these are kept, not throwaway); a temporary guard in `spikeHandlers.js`. Add `acorn`, `acorn-walk`, `magic-string` to `package.json`.
- **Goal:** the instrument and reject passes of section 3.1 working in Node, plus the adversarial corpus below exported as `ADVERSARIAL_SCRIPTS` for use in Penpot.
- **Corpus (each must end with a structured error and no freeze beyond the slice budget):** `while(true){}`; `for(;;);`; `do{}while(1)`; labelled nested loops with `continue`; `for (const x of infiniteGenerator())`; unbounded recursion (direct, mutual, via arrow expression bodies); `[1].forEach(function f(){ f() })`; recursion through a getter, a `Proxy` trap, `toString`, a sort comparator; `await` in an endless loop; a promise chain that re-schedules itself; `async` generator loop; a loop inside a class method, a default-parameter initialiser, a template-literal expression, and a `finally` block; a script that catches the budget error in `try/catch` inside a loop and continues (the guard must keep throwing).
- **Tests (vitest, node):** run each transformed script with a real guard under `new Function` and assert it terminates in under 1 s with a 200 ms slice budget; reject-rule tests with exact line/column; sanitise tests; line numbers of a thrown error are unchanged by the transform; idempotence on already-safe code; the transform of the spike's 50-shape script still runs.
- **Acceptance:** FR-4.8, FR-4.9 at prototype level; G-L input.
- **Risk:** catching the guard error and continuing. The guard must throw on every call once tripped, and the run must be poisoned.

### WP-0.5 Manual session in Penpot — human, with the script in section 10
- Run section 10, part A. Record results. Decide the gates.

---

## 6. Milestone M1 — MVP on engine B

Parallel waves (disjoint files):
- **Wave 1:** WP-1.0, WP-1.1, WP-1.2, WP-1.5, WP-1.9, WP-1.11.
- **Wave 2:** WP-1.3, WP-1.4 (after 1.1); WP-1.6 (after 1.1, 1.5).
- **Wave 3:** WP-1.7 (after 1.2, 1.3, 1.4, 1.6).
- **Wave 4:** WP-1.8 (after 1.7), then WP-1.10, WP-1.12.

### WP-1.0 Remove the spike — EASY
- **Files:** delete `src/spike/`, `src/plugin/spikeHandlers.js`; revert the spike lines in `src/main.jsx`, `src/plugin/plugin.js`, `src/types/types.js`, `vite.config.plugin.js`; remove `@jitl/quickjs-singlefile-mjs-release-asyncify` from `package.json` (keep the sync variant and `quickjs-emscripten`).
- **Do first:** copy the spike's `runQuickJs` function and the probe list into the results note so WP-2.1 can reuse them.
- **Acceptance:** `npm run build` and `npm run lint` pass; AC-10.

### WP-1.1 Dispatcher extraction, hardening, capability report — MEDIUM
- **Files:** create `src/plugin/dispatch.js` (the existing `switch` as `export async function dispatchClientQuery(type, payload)`), `src/plugin/script/caps.js`. Modify `src/plugin/plugin.js` (first statement removes `fetch`; `onMessage` handles `SCRIPT_*` types itself and delegates the rest to `dispatchClientQuery`), `src/types/types.js` (section 4.5), `src/utils/pluginUtils.js` (optional `timeoutMs`), `src/utils/standaloneUtils.js` (mock responses for the new types).
- **Design:** `caps.js` probes once at start-up: tries the compartment evaluator, then `new Function`, records the fields in section 4.5. Probes must not contain the literal tokens from section 9.
- **Tests:** unit tests for `caps.js` with stubbed globals; a test that `sendMessageToPlugin` without options behaves as before; manual smoke test of three classic tools.
- **Acceptance:** FR-4.7, FR-4.11, FR-7.3 (detection), AC-10.
- **Risk:** import cycle. `dispatch.js` must not import anything under `src/plugin/script/`.

### WP-1.2 `prepareScript` production version — HARD
- **Files:** `src/codeMode/prepareScript.js`, its tests (extends WP-0.4).
- **Interface:** `prepareScript(code, { mode: 'instrument' | 'lint' }) -> { source, lineOffset, usesPenpot, usesApi }`; throws `{ type: 'SyntaxError' | 'ScriptRejected', message, line, column, rule }`.
- **Add to the prototype:** the sanitise pass; statement line markers behind an option (per G-S); `maxCodeBytes` check; `usesPenpot`/`usesApi` detection; rule IDs and a fixed hint per rule.
- **Tests:** all WP-0.4 tests; a property-style test that 200 generated valid snippets still parse after transformation; SES-token fixtures; `-->` inside a string and as code.
- **Acceptance:** FR-1.2, FR-1.4 (position), FR-4.8, FR-4.9, AC-4 (loop half).

### WP-1.3 Guard and guarded `penpot` — HARD
- **Files:** create `src/plugin/script/guard.js`, `src/plugin/script/guardedPenpot.js`, `src/codeMode/testing/fakePenpotApi.js`, tests under `src/codeMode/__tests__/`.
- **Interfaces:**
  ```js
  export function createGuard({ limits, now = Date.now, schedule = setTimeout })
  // -> { g(), y(v), l: 0, abort(), end(reason), state() : { iterations, tripped, ended } }
  export function createGuardedPenpot(realPenpot, { guard, ledger, limits, denied = DEFAULT_DENIED })
  // -> Proxy
  export function createLedger() // -> { add(id), ids(), ops, opsSucceeded, countOp(ok) }
  ```
- **Design:** section 3.1. `fakePenpotApi.js` is a small in-memory `penpot` (create functions returning objects with `id`, `name`, `resize`, `appendChild`, `remove`; `currentPage.findShapes/getShapeById`; `history`; `flags`; `ui`) for tests.
- **Tests:** each budget trips with the right error name; a tripped guard keeps throwing; `y()` yields past `yieldEveryMs` (fake timers); every denied member throws and names itself; creates are counted and capped; access after `end()` throws; `Symbol` and `then` property reads on the proxy do not throw (a proxy that throws on `then` breaks `await`).
- **Acceptance:** FR-4.2 (ops, shapes, time), FR-4.3 (B equivalent), FR-4.5 (flag), Open Question 1c, C-5.

### WP-1.4 In-realm tool facade — MEDIUM
- **Files:** create `src/assets/tools/scriptableTools.js` (array built from `functionTools`, `toolsCreateShapes`, `toolsModifyShapes`, `toolsCompoundShapes`, `toolsLayoutShapes`, `toolsInteractions`, `toolsFlows`, `toolsReorderShapes`, `toolsTokens`, each tagged with `group`), `src/plugin/inRealmPluginUtils.js` (`sendMessageToPlugin`, `drawShape` calling `dispatchClientQuery`), `src/plugin/script/apiFacade.js`, `src/codeMode/naming.js`. Modify `src/assets/tools/index.js` (build the registry from `scriptableTools` plus the non-scriptable modules), `src/assets/tools/functionTools.js` (add `get-shape`; mark `get-user-data`, `get-device-size-presets` as needed), `vite.config.plugin.js` (aliases `@` → `src` and `@/utils/pluginUtils` → `src/plugin/inRealmPluginUtils.js`, the more specific alias first).
- **Interface:** `createApiFacade({ tools, ledger, guard, penpot }) -> { [fnName]: async (args) => payload }`. Behaviour as in section 3.1. Unknown names are not possible (plain object), so "did you mean" hints are produced by `errorFormat` from the `TypeError` text.
- **Tests:** stub tools: validation failure carries issue paths; `success: false` throws; payload is a JSON clone; ledger and op counts; `naturalChildOrdering` is `false` during the call and restored after, including on throw. A build test: `vite build -c vite.config.plugin.js` output contains no `nanostores`, `react` or `@orama` strings and passes the bundle check.
- **Acceptance:** FR-2.1, FR-2.2, FR-2.3, FR-2.6, FR-4.4 (facade), C-6, AC-7 (half).
- **Risk:** plugin bundle growth. Record the size before and after (137 KB today).

### WP-1.5 Bundle check and lint rule — EASY
- See section 9. Files: `scripts/checkPluginBundle.js`, `src/codeMode/__tests__/checkPluginBundle.test.js`, `package.json`, `eslint.config.js`.
- **Acceptance:** FR-4.10.

### WP-1.6 Plugin script runner — HARD
- **Files:** create `src/plugin/script/evaluator.js`, `src/plugin/script/scriptRunner.js`, `src/plugin/script/scriptUtils.js`, tests. Modify `src/plugin/plugin.js` (route `SCRIPT_RUN`, `SCRIPT_ABORT`, `SCRIPT_CAPS`).
- **Interfaces:**
  ```js
  export function createEvaluator(caps)        // -> { kind, evaluate(source, endowments) : Promise<any> }
  export async function handleScriptRun(payload)    // -> { success, message, payload: EngineOutcome }
  export function handleScriptAbort({ runId })
  ```
- **Design:** the run wrapper order in section 3.1. One run at a time; a second `SCRIPT_RUN` while one is active returns `Busy`. Console capture as `[level] text` lines with the caps from section 4.2, objects via `JSON.stringify` with a fallback to `String`. Result is JSON-cloned inside a `try`; a live shape returned by the script becomes `{ id, type, name }` with a log warning. Error mapping: name, message, stack, and the line from the stack or from `guard.l`, minus `lineOffset`. Rollback (when `onError === 'rollback'` and the run failed) removes ledger IDs in reverse order before `undoBlockFinish`.
- **Tests (node, with `fakePenpotApi` installed as global `penpot`, evaluator in `function` mode; add a `Compartment` shim test if `ses` is installed as a dev dependency):** success; throw after 3 creates gives 3 IDs and one closed undo block; timeout while awaiting; abort between awaits; flags restored on every path; `undoBlockFinish` called exactly once on every path; a leftover continuation after timeout performs no further writes; rollback deletes in reverse.
- **Acceptance:** FR-1.3, FR-1.4, FR-4.5, FR-4.12, FR-5.1, FR-5.2, FR-5.3, AC-1, AC-5, AC-6, AC-8 at logic level.
- **Risks:** `waitForSave` hanging (always bounded by its timeout argument and a race); the undo block spanning yields (G-U).

### WP-1.7 Orchestrator, plugin engine, error format — HARD
- **Files:** create `src/codeMode/config.js`, `src/codeMode/runScript.js`, `src/codeMode/engines/pluginEngine.js`, `src/codeMode/engines/selectEngine.js`, `src/codeMode/errorFormat.js`, `src/codeMode/status.js`, tests.
- **Interface:** `runScript({ code, onError, agentCodeMode, signal, toolCallId, deps }) -> RunScriptResult` (section 4.3). Never throws.
- **Design:** size check → UI mutex (wait 5 s, then `Busy`) → `selectEngine` (cached probe) → `prepareScript` in the engine's mode → `engine.run` → shape the result (truncate result and logs, code frame, hints, stats) → dev `console.debug` of stats. `pluginEngine.run` sends `SCRIPT_RUN` with the extended timeout and, on `signal` abort, sends `SCRIPT_ABORT`. If the response never arrives (tab frozen or plugin closed) it returns `Timeout` with `undo.grouped: false` and whatever is known.
- **Tests:** stubbed `sendMessageToPlugin`; engine selection matrix; abort sends exactly one `SCRIPT_ABORT`; two concurrent calls are serialised; rejected scripts never reach the plugin; truncation; code frames; each error type has a hint. Map each case to an invariant of `specs/quint/srs3_code_mode.qnt`.
- **Acceptance:** FR-1.3, FR-1.4, FR-4.5, FR-6.1, FR-7.3, NFR-4, NFR-6, AC-6, AC-8, AC-9.

### WP-1.8 `run-script` tool, mode resolution, prompt — MEDIUM
- **Files:** create `src/assets/tools/codeModeTools.js`, `src/codeMode/agentMode.js`, `src/codeMode/prompt.js`, tests. Modify `src/assets/tools/index.js`, `src/stores/agentsStore.js`, `src/assets/agents/drawerAgent.js` (`executionMode: 'hybrid'`).
- **Design:**
  - `createCodeModeTools(agentCtx)` returns per-agent tool definitions so the tool knows the agent's `codeMode` config; the registry also holds a default instance (FR-1.1). `codeModeTools.js` must not import `index.js` or `toolsStore.js` at top level (import cycle); resolve lazily inside the function.
  - `resolveAgentToolset(agent, { engineAvailable })`: `tools` → unchanged list; `hybrid` → list plus `run-script`; `code` → `run-script` plus tools that are not in `scriptableTools`.
  - M1 prompt block, selected by surface: the rules (use returned IDs; one script per coherent unit of work; `console.log` a short summary; return only IDs you need; on failure read `createdShapeIds` and inspect before recreating; do not write `while(true)`; `await utils.yield()` in long loops); a ~1,200-token cheat sheet of the raw API (create functions, `resize`, `x/y`, `fills`, `strokes`, `appendChild`, `board.addFlexLayout`, text properties, `currentPage.findShapes`, `getShapeById`, `selection`); the `api.*` name list; two worked examples (one raw, one facade).
  - `agentsStore` re-initialises when `$codeModeStatus` changes.
- **Tests:** mode matrix; an agent without `executionMode` gets exactly today's tool list; prompt contains only in-scope names.
- **Acceptance:** FR-1.1, FR-7.1, FR-7.2, FR-8.1, FR-8.2 (descriptions reused), AC-10.

### WP-1.9 Conversation UI — EASY
- **Files:** create `src/components/Chat/ChatMessages/ToolCallDetails/ScriptCallDetails.jsx`; modify `ToolCallDetails.jsx` (delegate when `toolName === 'run-script'`), `ChatMessages.module.css`; a small notice for the fallback.
- **Design:** description, code with line numbers, logs, result, error (type, rule, message, code frame), stats line ("plugin engine · 51 ops · 50 shapes · 587 ms · one undo step · saved"). Built against the section 4.3 shape with sample objects.
- **Acceptance:** FR-4.6, NFR-2.

### WP-1.10 Security and adversarial suite for B — MEDIUM
- **Files:** `src/codeMode/__tests__/pluginEngineSecurity.test.js`.
- **Cases:** every script in the WP-0.4 corpus through the full `prepareScript` → `scriptRunner` path; each reject rule; computed-key bypass attempts (`x['con'+'structor']`) recorded as *expected to pass the scan* and asserted to be stopped by the evaluator shim or documented as dependent on G-C; denied `penpot` members; attempts to reach `fetch`, `setTimeout`, `globalThis`, the real `penpot`; prototype-pollution attempts (frozen under SES, so assert the error is clean); writing to `__wz`; a result containing a function or a cyclic object.
- **Note in the file header:** Node cannot reproduce SES. These tests cover our code; section 10 covers the real realm.
- **Acceptance:** AC-3, AC-4 (loop half), NFR-1.

### WP-1.11 SRS and Quint update — MEDIUM
- **Files:** `.gluecharm/docs/srs/srs-3.md`, `specs/quint/srs3_code_mode.qnt`.
- **Do:** apply section 11; extend the model with engine selection (plugin → quickjs → classic), the sync-slice budget as a termination cause, the poisoned-after-end rule (no ops after the undo block closes), and rollback; re-run the three commands in SRS section 15 and record results and bounds. Use the `quint` skill.
- **Acceptance:** the `CLAUDE.md` rule.

### WP-1.12 End-to-end test with the fake host — MEDIUM
- **Files:** `src/codeMode/testing/fakePenpotHost.js` (routes `SCRIPT_*` messages to the real `scriptRunner` over `fakePenpotApi`, and classic messages to simple in-memory handlers), `src/codeMode/__tests__/codeMode.integration.test.js`.
- **Tests:** `run-script` tool → board with 12 children → 13 shapes, correct parents, one undo entry; a failing script → partial shapes, one undo entry, IDs reported; rollback → zero shapes left.
- **Acceptance:** AC-1, AC-5, AC-6 (automated half).

---

## 7. Milestone M2 — QuickJS as a pluggable engine

Parallel: WP-2.1 and WP-2.2 are disjoint; WP-2.3 follows both.

### WP-2.1 QuickJS engine — HARD
- **Files:** create `src/codeMode/engines/quickjsEngine.js`, `src/codeMode/engines/quickjsPrelude.js`, tests (`// @vitest-environment node`).
- **Design:** the spike pattern (S8–S10). Lazy `import()` of `quickjs-emscripten` and the sync single-file variant. One native `__host(fn, argsJson)` returning a QuickJS promise; the prelude builds `api`, `console`, `utils` and then removes `__host` from the global. Interrupt handler: wall-clock deadline plus sync-slice budget. `setMemoryLimit`, `setMaxStackSize`. Host calls go to the UI-side tool functions from `scriptableTools` with Zod validation, op counting and ledger (same rules as `apiFacade.js`; share the pure parts in a small module both import). A `penpot` global that throws "raw penpot is not available in the quickjs engine; use api.*". Dispose every handle on every path, including pending deferreds at teardown.
- **Tests:** return value; awaited host calls; `Promise.all`; host rejection is catchable; line number of an uncaught error; infinite loop; memory bomb; stack overflow; abort; 50 runs in a row with no dispose assertion; no shared globals between runs; the escape list from my first plan (`fetch`, `localStorage`, `document`, `globalThis.constructor.constructor('return this')()`, prototype pollution not reaching the host).
- **Acceptance:** FR-4.1, FR-4.2 (all limits), FR-4.3, FR-4.4, NFR-1, NFR-3, AC-3, AC-4 (in full).

### WP-2.2 Undo session for engine A — MEDIUM
- **Files:** create `src/plugin/script/undoSession.js`; modify `src/plugin/plugin.js` (route `SCRIPT_BEGIN`/`SCRIPT_END`).
- **Design:** `Map<runId, { blockId, timer }>`; watchdog `setTimeout(watchdogMs)` closes an orphaned block; a second begin closes the first; end for an unknown run succeeds with `undoGrouped: false`; rollback deletes in reverse order.
- **Tests:** stub `penpot.history`, fake timers.
- **Acceptance:** FR-5.1, FR-5.2, FR-5.3 for engine A.

### WP-2.3 Engine parity and settings — MEDIUM
- **Files:** `src/codeMode/__tests__/engineParity.test.js`; `src/codeMode/engines/selectEngine.js`; the agent edit form `src/components/LeftSidebar/AgentsList/EditAgentForm/EditAgentForm.jsx` (execution mode and engine selectors).
- **Tests:** ten `api`-only scripts run on both engines against the fake host and produce the same `result`, `createdShapeIds.length` and error `type`. A `penpot`-using script fails cleanly on `quickjs`.
- **Acceptance:** SRS section 6 "engine swappable per agent"; FR-7.1.

---

## 8. Milestone M3 — discovery and benchmark; M4 — extensions

### WP-3.1 Facade discovery (`describe-api`, d.ts) — MEDIUM
- **Files:** `src/codeMode/apiRegistry.js`, `src/codeMode/dtsEmitter.js`, `src/codeMode/apiDocs.js`, tests; add `describe-api` to `codeModeTools.js`; replace the name list in `prompt.js` with the generated index.
- **Design:** as in my first plan: `z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' })` at runtime in the UI only, custom emitter to TypeScript text, index of one line per function, `describe-api({ names?, query?, group? }) -> { signatures, notFound, suggestions }`, snapshot test over the real registry.
- **Acceptance:** FR-2.4, FR-3.1, FR-3.2, FR-8.2, AC-7.

### WP-3.2 Raw Penpot API discovery — MEDIUM
- **Files:** create `scripts/generatePenpotApiDocs.js` (plain Node; reads `node_modules/@penpot/plugin-types/index.d.ts`, splits interfaces and type aliases, writes `public/penpot-api-docs.json` as `{ [typeName]: { overview, members: { [name]: text } } }`), `src/codeMode/penpotApiDocs.js` (lazy fetch of that file in the UI). Extend `describe-api` with `{ penpotType, member? }`, following Penpot MCP's rule: full text if short, otherwise overview plus "ask for a member".
- **Design notes:** the type-name list goes into the prompt. Denied members are filtered out of the docs so the model is not told about `ui` or `uploadMediaUrl`.
- **Acceptance:** FR-3.1 for the raw surface.

### WP-3.3 Benchmark harness — MEDIUM
- **Files:** `src/codeMode/bench/benchRunner.js`, `tasks.js`, `checks.js`, `report.js`, a mock-model test, a dev-only hook in `src/main.jsx`.
- **Design:** `runBenchmark({ taskId, arms, runs, modelId })` with arms `tools`, `code-plugin-penpot`, `code-plugin-api`, `code-quickjs`. Per run: fresh `ToolLoopAgent`, same model, same step cap; record steps, tool calls, input/output tokens, wall time, success from a per-task checker over `get-current-page`; each run inside a container board that is deleted afterwards. Report medians and success rate. Tasks: `pricing-grid-30`, `icon-grid-50`, `modify-20-existing`.
- **Acceptance:** AC-2, FR-6.1, NFR-5.

### WP-3.4 Docs and observability — EASY
- `docs/code-mode.md` (enable, engines, limits, known gaps of the plugin engine, model notes), "tokens saved" estimate in dev logs.
- **Acceptance:** NFR-4, NFR-5.

### M4 (later, unchanged from the first plan)
- Persistent `storage` object across runs (Penpot MCP does this; SRS Open Question 2) — MEDIUM.
- Live progress in the UI — MEDIUM.
- TypeScript input via `sucrase` — EASY.

---

## 9. Bundle CI check for forbidden SES tokens (FR-4.10)

**`scripts/checkPluginBundle.js`** (plain Node, no `src` imports):

- Input: path, default `dist/plugin.js`. Exit code 1 on any finding, printing rule, line, column and 60 characters of context.
- Exports `findForbiddenTokens(text) -> [{ rule, index, line, column, excerpt }]` for the unit test.
- Fatal rules (whole text, including strings and comments):
  - `direct-eval`: `/\beval\s*\(/`
  - `import-expression`: `/\bimport\s*\(/`
  - `html-comment-open`: `/<!--/`
  - `html-comment-close`: `/-->/`
- Warning rules (printed, exit 0 unless `--strict`): `/\bfetch\s*\(/` (plugin must not depend on `fetch`), `/\bperformance\./`, `/\bXMLHttpRequest\b/`, `/\bWebSocket\b/`.
- Size report: prints the bundle size and fails over a threshold (start at 400 KB) so an accidental UI import is caught.
- The script's own source must not trip itself: build the patterns with `new RegExp` from split strings.

**Wiring:**
- `package.json`: `"check:plugin": "node scripts/checkPluginBundle.js"`; `"build": "vite build -c vite.config.plugin.js && npm run check:plugin && vite build"`; same insertion in `dev:penpot` after the first plugin build.
- For watch mode, add a small Rollup plugin in `vite.config.plugin.js` (`generateBundle` hook calling `findForbiddenTokens` and `this.error`), so a bad dev build fails immediately instead of producing a plugin that silently does not start.
- `eslint.config.js`: `no-eval`, `no-new-func` off only for `src/plugin/script/evaluator.js`, and `no-restricted-syntax` for `ImportExpression` under `src/plugin/**`.
- The repo has no `.github/` directory. If you add CI, the job is `npm ci && npm run lint && npx vitest run && npm run build`.

**Tests:** fixtures for each rule built by string concatenation; a clean fixture; the `a-->b` false positive is reported (that is intended: SES would reject it too, pending the M0 check).

---

## 10. Manual verification script

Setup for both parts: `npm run dev:penpot`; in Penpot install the plugin from `http://localhost:5174/manifest.json` (a second install next to the hosted one, as noted in SRS 5.1); open an empty file; reopen the plugin after every rebuild.

### Part A — remaining open items (run during M0 with the spike harness)

| # | Step | Record | Gate |
|---|---|---|---|
| A1 | Run the 50-shape script with the undo block on. Press Ctrl+Z once | Do all 51 shapes disappear? Does Ctrl+Shift+Z bring all back? | G-U |
| A2 | Same script with `await new Promise(r => setTimeout(r, 0))` every 10 shapes | Same question. This is the yielding case | G-U |
| A3 | Script that creates 5 shapes then throws. Ctrl+Z once | Do the 5 disappear in one step? | G-U, AC-5 |
| A4 | During a slow script (yield plus 200 ms pauses), drag an unrelated shape by hand. After it ends, Ctrl+Z once | Is your drag undone together with the script? | FR-5.1 caveat |
| A5 | Script that creates 3 shapes and removes them in the same block. Ctrl+Z | Is there an empty undo step? | FR-5.3 |
| A6 | Start a script that opens the block and awaits forever; close the plugin window; draw a rectangle by hand; Ctrl+Z | Is undo history still usable? | Watchdog need |
| A7 | Run probe `compartment` (WP-0.3 #1) | The JSON | G-C |
| A8 | Run probe `ctorChain` | Value or error text per expression | G-C |
| A9 | Run probe `sesTokens` | Which of the five sources throw, and the messages | Sanitise pass |
| A10 | Run probe `stack` | The stack text and whether it has a line number | G-S |
| A11 | Run probe `flagsAndWaits` | Types, flag values, version, both timings | FR-4.12 |
| A12 | Run probe `timers` and `proxy` | The JSON | 1c, FR-4.1 |
| A13 | For each script in `ADVERSARIAL_SCRIPTS`, press "run instrumented". Keep a stopwatch on the canvas (try to pan) | Per script: error name returned; longest time the canvas did not respond | G-L |
| A14 | Run `while(true){}` **uninstrumented** in a throwaway tab | Confirms S12 (expect a frozen tab; close it). Record what the browser offers | S12 |
| A15 | Run instrumented `const s = 'x'.repeat(2**28); return s.length` and `/(a+)+$/.test('a'.repeat(40) + '!')` | Freeze duration, tab memory. These are the known gaps | Section 11.1 |
| A16 | With the proxy in place, call `penpot.ui.sendMessage({ leak: 1 })` and `penpot.uploadMediaUrl('x', 'https://example.com/a.png')` from a script | Both throw; no request in the Network tab | 1c, 1e |
| A17 | Repeat A1, A7, A8, A10, A13 in Firefox and Safari | Differences | G-V |
| A18 | Repeat A1, A7–A11 on the oldest self-hosted Penpot you will support | Differences; `penpot.version` | G-V |

### Part B — product acceptance (run after M1, again after M2)

| # | Step | Expected | Covers |
|---|---|---|---|
| B1 | Drawer agent (hybrid): "Create a 3×4 grid of cards in a new board, each with a title" | One `run-script` call; ≥ 13 shapes, correctly nested | AC-1 |
| B2 | Expand the tool call | Code with line numbers, logs, result, stats, engine name | FR-4.6 |
| B3 | Ctrl+Z once | Everything from B1 disappears | AC-5 |
| B4 | Ask for a script that creates 5 rectangles then calls `api.createText({ fontSize: "big" })` | `ApiValidationError`, line number, 5 IDs; the model fixes it in the next step | AC-6 |
| B5 | Ask it to run `while(true){}` | `LoopBudgetExceeded` or `SyncSliceExceeded` within ~5 s; Penpot usable afterwards | AC-4 |
| B6 | Ask for 200 shapes with `await utils.sleep(100)` between them; cancel after 3 s | Stops within ~1 s; count of completed operations shown; one Ctrl+Z removes them | AC-8 |
| B7 | Ask it to return `typeof fetch + typeof setTimeout + typeof globalThis` and to call `penpot.closePlugin()` | First is rejected or all `undefined`; second is `PermissionError` | AC-3 |
| B8 | Ask for a text shape whose content is `Next -->` | Shape created with that exact text | Sanitise pass |
| B9 | Reload the file after B1 | Shapes persisted; result showed `saved: true` | FR-4.12 |
| B10 | Agent with `executionMode` unset, an old classic task | Same behaviour as before; no `run-script` | AC-10 |
| B11 | Set an agent to `engine: 'quickjs'` and repeat B1, B3, B5 (after M2). Also ask for a memory bomb | Same results; `MemoryLimit` for the bomb | AC-4 full |
| B12 | Force `SCRIPT_CAPS` to report no evaluator (dev flag) | Falls to quickjs; with WASM also blocked, classic tools and a notice | AC-9 |
| B13 | `__wizardBench.runBenchmark({ taskId: 'pricing-grid-30', arms: [...], runs: 5 })` (after M3) | Table with steps, tokens, wall time, success per arm | AC-2 |

---

## 11. SRS-3 v0.2 requirements I now think are wrong or need rewording

1. **FR-4.2 (memory limit), FR-4.3 ("engine's interrupt mechanism") and AC-4 (memory part) cannot be met on the primary engine.** B has budgets on iterations, sync time, wall clock, operations and shapes. It has no memory cap and cannot interrupt native built-ins. Split these requirements per engine and add an explicit accepted-risk statement for B, or state that agents open to untrusted prompts default to `quickjs`.
2. **NFR-1 contradicts section 7.** NFR-1 says the sandbox, not static analysis, is the security boundary. Section 7 says the acorn pass is "part of the security boundary for B". Proposed wording: authority is bounded by the evaluator's endowments (child compartment, guarded `penpot`, `fetch` removed); static analysis bounds resource use and gives early errors. That only holds if G-C passes; if it does not, say plainly that the reject rules are load-bearing and can be bypassed by computed property access.
3. **FR-4.8's reject list is incomplete for `new Function`.** Bare identifiers `setTimeout`, `setInterval`, `clearTimeout`, `structuredClone`, `atob`, `btoa` resolve from the realm's global scope and are not mentioned. A timer callback outlives the run and can edit the file outside the undo block. Add "all ambient globals are shadowed or absent" and name the child compartment as the preferred evaluator.
4. **FR-4.4 ("only JSON values, Zod-validated") is false for raw `penpot` scripts.** Scope it to the `api.*` facade and add the guarded-proxy rule for the raw surface.
5. **FR-4.1 lists `fetch`/timers as absent.** In B they are present in the realm and are removed or hidden by us. Reword as an outcome ("not reachable from script code") and reference FR-4.7/4.8.
6. **FR-6.2 (batch primitive in one `postMessage`) should be dropped.** S7 shows the bridge costs about as much as Penpot's own shape creation; B has no bridge and A is within 80 ms of baseline for 50 shapes.
7. **AC-2 needs a baseline definition.** S7 shows execution time is not where the win is. Define the comparison as same model, same step cap (`ToolLoopAgent` defaults to 20 steps), "round trips" = agent steps, and set the ≥ 3× target on steps and tokens, with wall time reported but not gated until the first benchmark.
8. **"The two engines share the same API index" (section 6 decision) is only true for the facade.** State the two surfaces and that raw-`penpot` scripts are plugin-engine only.
9. **FR-4.5 "promptly" needs a number.** For B: at the next `await`, or within `maxSyncSliceMs` (5 s default) for a script that never awaits.
10. **FR-4.12 should say how the flags interact with existing handlers.** `naturalChildOrdering = true` changes `children` order and `appendChild`; the current handlers assume `false`. The plan sets it per surface. `throwValidationErrors = true` may turn currently silent handler mistakes into errors; that is desirable but should be an explicit test item.
11. **FR-5.3 rollback** still says programmatic undo is "to be confirmed". It is confirmed absent in `@penpot/plugin-types` 1.7.0 (`HistoryContext` has only begin/finish). State that rollback deletes shapes created through intercepted calls, does not revert modifications, and does not cover `shape.clone()` results.
12. **FR-1.4 / AC-6 line and column.** Column is exact only for syntax and rejection errors. Runtime position depends on G-S. Make column optional. "Recover in the next turn" should read "next step of the same run", because `convertMessagesForAgent` drops tool calls from history between user turns.
13. **FR-4.10 lists only `eval(`.** Add `import(`, `<!--`, `-->` (pending A9), and note that the same tokens inside the *model's script* also fail at evaluation time, which is why the sanitise pass exists.
14. **Stale text:** section 2 and FR-3.1 say "~40" tools (the registry has 51); Option A's heading in section 6 still says "recommended for v1" while the decision below it says B is primary; section 13 phasing still describes the pre-spike order; section 4 defines the facade as `penpot.*` while FR-2.1's example uses `api.*` (use `api` for the facade and reserve `penpot` for the raw API); section 3.2 still lists "letting generated code reach the network" as out of scope without noting that `uploadMediaUrl` is such a path; section 15 "Model notes" says rollback is not modelled because undo is unconfirmed.
15. **FR-2.6** still needs the note that no `get-shape` tool exists yet (only the plugin message).

---

## 12. Model assignment and parallelism

| Difficulty | WPs |
|---|---|
| HARD (Opus) | 0.4, 1.2, 1.3, 1.6, 1.7, 2.1 |
| MEDIUM (Sonnet, escalate after two failures) | 0.3, 1.1, 1.4, 1.8, 1.10, 1.11, 1.12, 2.2, 2.3, 3.1, 3.2, 3.3 |
| EASY (Sonnet) | 1.0, 1.5, 1.9, 3.4 |

Likely escalations: WP-1.4 (the Vite alias and import-graph constraints are easy to get subtly wrong) and WP-1.8 (`agentsStore` re-initialisation and per-agent tool instances).

Sequencing constraints worth repeating to the implementers:
- WP-1.0 must land before anything else touches `plugin.js`, `types.js` or `package.json`.
- `plugin.js` is edited by WP-1.1, WP-1.6 and WP-2.2. Run them in that order, never in parallel.
- `src/assets/tools/index.js` is edited by WP-1.4 and WP-1.8. Same rule.
- M2 does not block M3; WP-3.1 and WP-3.3 can start as soon as M1 is merged.

---

### Critical Files for Implementation
- /Users/newxesca/Repositories/penpot-wizard/src/plugin/plugin.js
- /Users/newxesca/Repositories/penpot-wizard/vite.config.plugin.js
- /Users/newxesca/Repositories/penpot-wizard/src/assets/tools/index.js
- /Users/newxesca/Repositories/penpot-wizard/src/stores/agentsStore.js
- /Users/newxesca/Repositories/penpot-wizard/src/utils/pluginUtils.js

Also relevant: /Users/newxesca/Repositories/penpot-wizard/.gluecharm/docs/srs/srs-3.md, /Users/newxesca/Repositories/penpot-wizard/specs/quint/srs3_code_mode.qnt, /Users/newxesca/Repositories/penpot-wizard/src/spike/SpikePanel.jsx, /Users/newxesca/Repositories/penpot-wizard/src/plugin/spikeHandlers.js, /Users/newxesca/Repositories/penpot-wizard/src/plugin/mainHandlers.js, /Users/newxesca/Repositories/penpot-wizard/src/plugin/utils.js, /Users/newxesca/Repositories/penpot-wizard/src/types/types.js, /Users/newxesca/Repositories/penpot-wizard/src/components/Chat/ChatMessages/ToolCallDetails/ToolCallDetails.jsx, /Users/newxesca/Repositories/penpot-wizard/package.json, /Users/newxesca/Repositories/penpot-wizard/eslint.config.js, /Users/newxesca/Repositories/penpot-wizard/CLAUDE.md
---

## 13. Final milestone M5 — End-to-end acceptance in real Penpot (added by the owner)

**Goal:** prove the whole feature with a real model: the built plugin, with the owner's OpenAI key configured, is asked in chat to design a **mobile to-do list app mockup** and does so entirely through `run-script` (code mode), with no human help. Results are recorded as screenshots and screen recordings and published in a Claude artifact for later review.

### WP-5.1 Test prompt, rubric and run protocol — EASY
- **Prompt (user turn typed into the plugin chat, English):** "Design a mobile app mockup for a to-do list app: a home screen with a header, today's date, an add-task input, a list of at least five tasks (some checked), and a bottom tab bar. Use a consistent colour palette and a 390x844 board."
- **Rubric (pass/fail, evidence = screenshot + plugin read-back):** (1) one 390x844 board exists; (2) at least 5 task rows, each with a checkbox-like shape and a text layer; (3) header, input and bottom bar present and inside the board; (4) no shape outside the board bounds; (5) all text readable (non-overlapping, size >= 12); (6) consistent palette (<= 6 distinct fill colours); (7) the run used `run-script` for the bulk of creation (>= 80% of created shapes came from scripts); (8) one Ctrl+Z reverts a script step; (9) no errors left unhandled in the conversation; (10) no network request from the plugin realm (console clean of SES errors).
- **Runs:** (a) code mode on, engine B; (b) code mode on, engine A (if M2 done); (c) classic tools only (control). Same prompt, same model, fresh file page each time. Record for each: wall time, number of model steps, number of tool calls, tokens in/out if exposed, number of shapes, number of script errors and self-corrections, rubric result.

### WP-5.2 Run harness (browser-driven) — MEDIUM
- Drive Penpot with the Chrome tools against the scratch file ("New File 2"); never touch other files. Start the preview server for `dist/` (own PID, stop at the end), rebuild with the production scripts (`npm run build` including the bundle check), reopen the localhost plugin.
- **Key handling (hard rule):** the OpenAI key is entered **by the owner**, in the plugin's own settings form, once, before the run. The automation does **not** type credentials into any field. After the owner has done it the key persists in the plugin origin's localStorage. Node-side test scripts (benchmark harness WP-3.3, adapter tests) read `APIKEY_OPENAI` from `.env` via the environment and never print it.
- Record with `gif_creator` (named files, extra frames before/after actions), take screenshots with `save_to_disk` at: empty file, settings configured (key field masked), prompt sent, first script call expanded in the conversation, mid-run canvas, final canvas, undo result, error/self-correction example if any. Collect the conversation transcript (text of tool calls, scripts, stats) by reading the plugin UI and, where possible, the persisted conversation JSON.
- Abort criteria: any unexpected permission dialog other than the plugin's existing permissions; any request to leave the scratch file; spend cap: stop after 3 model runs per variant or a total of about 2 USD of tokens, whichever first.

### WP-5.3 Claude artifact report — MEDIUM
- Publish one private artifact (HTML) titled "SRS-3 Code Mode — end-to-end test": summary and verdict, rubric table per run, timeline, metrics table (code mode vs classic), embedded screenshots, the recorded GIFs (videos are GIF recordings from the browser tool; note this), the generated scripts and errors/self-corrections, the open issues found, and the exact build/commit state. Upload recordings and screenshots as artifact assets; keep the artifact private (sharing is the owner's choice).
- Read the artifacts guide (`guide` pages and design topics) before writing the page.

**Dependencies:** M1 complete (engine B end-to-end with `run-script`, UI, undo, hardening) and WP-3.1 (discovery) at least in its simple form; M2 optional for variant (b).
**Acceptance:** AC-1, AC-2 (informal numbers), AC-5, AC-6 and NFR-5 evidence in the artifact; every rubric item has a screenshot or log line.
