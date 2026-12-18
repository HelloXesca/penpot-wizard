# SRS-3 "Code Mode" — Implementation Plan

Repo: `/Users/newxesca/Repositories/penpot-wizard`. Requirements: `/Users/newxesca/Repositories/penpot-wizard/.gluecharm/docs/srs/srs-3.md`.
Nothing was modified. Nothing was executed beyond reading files and public Penpot sources.

---

## 1. Option A vs Option B — what the facts say

### 1.1 Verified (read from source today)

**Penpot MCP `execute_code`** (`penpot/penpot`, branch `develop`, `mcp/packages/plugin/src/task-handlers/ExecuteCodeTaskHandler.ts`):

- It evaluates LLM code inside the plugin realm with the `Function` constructor. The exact line is:
  `const fn = new Function(...Object.keys(ctx), \`return (async () => { ${code} })();\`); return fn(...Object.values(ctx));`
- Injected names: `penpot`, `penpotMgmt` (or `null`), `storage` (a plain object that persists across calls), `console` (a capturing class), `penpotUtils`.
- It sets `penpot.flags.naturalChildOrdering = true` and `penpot.flags.throwValidationErrors = true` during the run and restores them in `finally`.
- It awaits `penpot.waitForLayoutUpdate()` before the code and `penpot.waitForSave()` after it. A failed save fails the task.
- It has no undo block, no timeout, no memory limit and no loop interruption in the handler. The only timeout is server-side (`PENPOT_MCP_TOOL_TIMEOUT_S`, default 120 s).
- Result is `{ result, log }`, where `log` is one string of `[LEVEL] message` lines. Errors propagate to `plugin.ts`, which sends `Error handling task: <message (cljs ex-data)>` via `formatTaskError`. No line or column is reported.
- That plugin is an ordinary manifest plugin (`"version": 2, "scope": "global"`, with `content:read/write`, `library:*`, `comment:*`, `allow:localstorage`).

**API docs in Penpot MCP** (`mcp/packages/server/src`):

- `high_level_overview` returns a ~36 KB instructions file (`data/initial_instructions.md`) in which `$api_types` is replaced by the list of type names.
- `penpot_api_info({type, member?})` reads `data/api_types.yml` (~680 KB, generated from the plugin types). It returns the full text if it is ≤ 2000 chars, otherwise the overview plus "call again with a member name".
- This is the same progressive-discovery pattern FR-3 asks for: a name index in the prompt and details on demand.

**Penpot plugin runtime** (`plugins/libs/plugins-runtime/src/lib/create-sandbox.ts`, `ses.ts`, `modal/plugin-modal.ts`):

- Plugin code runs in a SES `Compartment` after `hardenIntrinsics()`.
- The compartment globals include `penpot` (a proxy), `fetch` (credentials omitted, any URL), `setTimeout`/`setInterval`, `console`, and the standard intrinsics.
- The UI iframe gets `sandbox="allow-scripts allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-storage-access-by-user-activation allow-same-origin"`. I found no `csp` attribute in `plugin-modal.ts`.

**Local `@penpot/plugin-types` 1.7.0** (`node_modules/@penpot/plugin-types/index.d.ts`):

- `HistoryContext` has only `undoBlockBegin(): Symbol` and `undoBlockFinish(blockId)`. There is no programmatic `undo()`.
- `penpot.flags.{naturalChildOrdering, throwValidationErrors}`, `waitForSave(timeout?)`, `waitForLayoutUpdate(timeout?)` and the `contentrollback` event are all present.

**This repo:**

- AI SDK is 6.0.350; `ToolLoopAgent` defaults to `stopWhen: stepCountIs(20)`.
- A tool's `execute` receives `(input, options)`. `ToolExecuteFunction` may return an `AsyncIterable`, and `toModelOutput` exists.
- zod is 4.6.7; `z.toJSONSchema` accepts `{ io, unrepresentable, reused, cycles }`.
- `ai/test` is exported (mock models are available for tests).

### 1.2 Assumed (must be confirmed in the M0 spike)

- `new Function` works from **our** plugin in the Penpot versions we support. It is very likely, since Penpot's own plugin relies on it, but I did not run it.
- `Compartment` is reachable from inside the plugin realm. That would allow a capability-restricted child compartment for Option B.
- WASM and a module Worker load in our UI iframe. The iframe document is served from our own origin, so the governing CSP should be our hosting headers and not Penpot's. I found no CSP config in this repo. Not tested in a browser.
- An undo block stays valid when it is opened in one `penpot.ui.onMessage` tick and closed many ticks later. This is the largest unknown for FR-5.1.
- quickjs-emscripten API names used below (`newPromise`, `executePendingJobs`, `setInterruptHandler`, `setMemoryLimit`, `setMaxStackSize`, the singlefile variants) are from memory. Confirm them against the version installed.

### 1.3 Recommendation: A, with a small plugin-side "script session"

Build **Option A**: QuickJS-WASM in a Web Worker inside the UI iframe, with a tool facade over the existing tool `function`s. Add three plugin-side message types (script begin, script end, batch) that are fixed handlers, not `eval`. Keep **Option B** as an M3 extension.

Reasons:

1. **B is feasible but cannot meet AC-4.** Plugin code runs on Penpot's main thread. A `while(true)` in an `execute_code`-style eval freezes the whole Penpot tab, and there is no interrupt or memory cap. Penpot MCP accepts that; SRS-3 FR-4.2/4.3 do not.
2. **B has ambient network.** The plugin realm has `fetch` to any URL, so a script could send design data out. The API keys are safe in B (they live in the UI iframe's `localStorage`, a different realm), but NFR-1 also covers design data.
3. **Our value is the curated tools.** The handlers encode Penpot quirks (z-index plugin data, layout sizing normalisation, token application). A keeps the Zod validation and those handlers.
4. **The bridge cost A keeps is small.** The handlers are synchronous, so each hop is milliseconds. Measure it in M0 before investing in batching.
5. **A's two real risks are narrow.** WASM load and the undo span each have a spike item and a fallback.

SRS risk C-1 ("dynamic evaluation may be prohibited") is contradicted by Penpot's own plugin; see section 10.

**Decision for you:** the script namespace. I recommend `api.*`, not `penpot.*`. Models know the real `penpot.createRectangle()` (no arguments, returns a live shape) and will mix the two up. Reserve `penpot` for the M3 raw API.

---

## 2. Codebase facts that shape the design

| Fact | Evidence | Consequence |
|---|---|---|
| Registry has 51 tools, not ~40 | `src/assets/tools/*.js` | Update the SRS; the index is larger than assumed |
| No `get-shape` tool exists | Only `ClientQueryType.GET_SHAPE` + `handleGetShape` in `src/plugin/mainHandlers.js` | FR-2.6 needs a new tool |
| `drawShape` returns `success: true` with `payload.pluginUnavailable` on error | `src/utils/pluginUtils.js` | The facade must treat `pluginUnavailable` as a failure, or scripts get no IDs silently |
| `sendMessageToPlugin` never rejects and has no abort | Same file; 20 s timeout resolves an error object | FR-6.3 already holds; abort means "stop dispatching new calls" |
| Standalone mode returns mocks for every message | `src/utils/standaloneUtils.js` | Tests and the benchmark need an in-memory fake Penpot |
| Agents are built once with a fixed tool set | `initializeAgents` in `src/stores/agentsStore.js` | Mode and fallback are resolved at init; a fallback needs a re-init |
| Tools get no agent identity | `toolsStore.js` passes `toolDef.function` as `execute` | Per-agent API scoping needs per-agent tool instances |
| History sent to the model drops tool calls | `convertMessagesForAgent` in `src/utils/messagesForAgentUtils.js` | The model sees a script's result only inside the same agent run |
| Tool calls are persisted in `localStorage` (5 MB budget) | `src/utils/messagesStorageUtils.js` | Cap stored code and logs |
| Source uses extensionless imports and the `@` alias | `src/types/shapeTypes.js` fails under plain `node` | Generate the `.d.ts` at runtime and test it in vitest; no plain-node build script |
| `ToolCallDetails` prints input as JSON | `src/components/Chat/ChatMessages/ToolCallDetails/ToolCallDetails.jsx` | Code would show as one escaped string; needs a dedicated view |
| Abort signal is global per stream | `getAbortSignal()` in `src/stores/streamingMessageStore.js` | `run-script` subscribes to it |
| Some tools do network or LLM work with script-controlled input | `imageTools.js` (`generate-image`, `set-image-from-url`), `iconsTool.js` (`fetch`), `ragTools.js` | Exclude them from scripts by default; they are exfiltration channels |
| A Quint model exists but the SRS has no "Formal verification" section | `specs/quint/srs3_code_mode.qnt`; `CLAUDE.md` rule | WP-1.13 |
| Only one test file exists | `src/assets/__tests__/ragTools.test.js`; vitest uses `jsdom`, `globals: true` | New tests set `// @vitest-environment node` where they need WASM |

---

## 3. Shared contracts

**Give this whole section to every implementing agent together with its WP text.** The WPs refer to it instead of repeating it.

### 3.1 Directory layout (all new unless marked)

```
src/codeMode/
  config.js                 limits + constants
  naming.js                 toolId <-> function name
  apiRegistry.js            registry -> exposed API entries
  dtsEmitter.js             JSON Schema -> TypeScript text
  apiDocs.js                index + describe
  hostBridge.js             validate, call tool, limits, ledger
  errorFormat.js            model-facing error objects
  scriptSession.js          mutex + undo begin/end + rollback
  runScript.js              orchestrator
  agentMode.js              executionMode resolution
  prompt.js                 code-mode system prompt block
  status.js                 $codeModeStatus atom + preflight
  sandbox/prelude.js        JS source injected into the VM
  sandbox/sandboxCore.js    QuickJS runner (runs in Node and in a Worker)
  sandbox/sandbox.worker.js Worker entry
  sandbox/sandboxClient.js  main-thread client
  testing/fakePenpotHost.js in-memory Penpot for tests/bench
  bench/                    benchmark harness (M2)
  __tests__/
src/assets/tools/codeModeTools.js   run-script, describe-api
src/plugin/scriptHandlers.js        SCRIPT_BEGIN / SCRIPT_END / BATCH
```

### 3.2 Limits (`src/codeMode/config.js`)

```js
export const DEFAULT_LIMITS = {
  timeoutMs: 60_000,          // wall clock, includes host calls and sleep
  memoryBytes: 64 * 1024 * 1024,
  maxStackBytes: 512 * 1024,
  maxHostCalls: 500,
  maxCreatedShapes: 300,
  maxCodeBytes: 64 * 1024,
  maxLogLines: 200,
  maxLogBytes: 8 * 1024,
  maxResultBytes: 16 * 1024,
  maxSleepMs: 5_000,          // per sleep() call
  abortGraceMs: 300,          // before worker.terminate()
};
export const SCRIPT_FILENAME = 'script.js';
```

### 3.3 Tool definition additions (optional fields on existing tool objects)

```js
{
  id, name, description, inputSchema, function,   // existing
  group: 'shapes',            // set centrally in src/assets/tools/index.js
  codeMode: {
    expose: true,             // default true; false = never callable from scripts
    effect: 'read' | 'create' | 'modify' | 'delete',   // default 'modify'
    returns: '{ shape: Shape }',   // TS text for the d.ts; default 'Record<string, any>'
    createdIds: (payload) => string[],   // default extractor used if absent
  },
}
```

Groups (by source file): `query` (functionTools), `images`, `shapes` (create), `modify`, `compound`, `layout`, `interactions`, `flows`, `reorder`, `tokens`, `rag`, `icons`, `agents`, `codeMode`.

Default `expose: false` for: both `agents` tools, both `rag` tools, `generate-image`, `set-image-from-url`, `draw-icon`, `get-icon-list`, `run-script`, `describe-api`.

Default created-ID extractor reads `payload.shape.id`, `payload.group.id`, `payload.board.id`, `payload.component.id`, and only when `effect === 'create'`.

### 3.4 API entry (`apiRegistry.js`)

```js
/** @typedef {{ fnName, toolId, group, description, inputSchema, effect, returns, tool }} ApiEntry */
export function toFnName(toolId)          // 'create-rectangle' -> 'createRectangle'
export function buildApiEntries(tools, { groups, toolIds } = {})   // -> ApiEntry[]
```

`buildApiEntries` takes the tool array as a parameter. It must not import `src/assets/tools/index.js` (import cycle; see WP-1.8).

### 3.5 Script contract (what the model writes)

- `code` is the body of an async function. `await` and `return` work at top level. `import`, `require` and dynamic `import()` are rejected.
- Globals: `api` (async functions), `console` (`log`/`info`/`warn`/`error`/`debug`), `utils` (`range(n|start,end,step)`, `chunk`, `clamp`, `lerp`, `hexToRgb`, `rgbToHex`, `lighten`, `darken`, `grid({cols, cellW, cellH, gapX, gapY, originX, originY}) -> (i) => ({x, y, row, col})`, `sleep(ms)`).
- `api.fn(args)` resolves to the tool's `payload` (not the `{success, message, payload}` wrapper). It throws `ApiError` when the tool reports `success: false`, when validation fails, or when the plugin is unavailable.
- Only JSON values cross the boundary in either direction.

### 3.6 `run-script` tool I/O

Input:
```js
z.object({
  code: z.string().min(1),
  description: z.string().optional(),
  onError: z.enum(['keep', 'rollback']).optional(),   // honoured from WP-2.3; default 'keep'
})
```

Output (always this shape; `success: false` is returned, never thrown, so the model sees it):
```js
{
  success: boolean,
  result?: any,                       // JSON; or { truncated: true, bytes, preview }
  logs: string[],                     // '[warn] text'; last line '… N more lines truncated'
  error?: ScriptError,                // section 3.7
  createdShapeIds: string[],
  stats: { durationMs, hostCalls, hostCallsSucceeded, createdCount, sandboxMs, hostMs },
  undo: { grouped: boolean, rolledBack: boolean, rollbackFailures?: string[] },
}
```

### 3.7 Error format (`errorFormat.js`), designed for self-correction

```js
{
  type: 'SyntaxError' | 'ScriptError' | 'ApiValidationError' | 'ApiCallError'
      | 'Timeout' | 'MemoryLimit' | 'LimitExceeded' | 'Aborted'
      | 'SandboxUnavailable' | 'Busy',
  message: string,
  line?: number, column?: number,     // in the model's code, 1-based; column best-effort
  codeFrame?: string,                 // 2 lines before/after, '>' marks the line
  call?: { fn: string, index: number, args?: string /* <= 500 chars */,
           issues?: [{ path: string, message: string, expected?: string[] }] },
  hint?: string,
}
```

Hints are fixed strings per type. Example for `ApiValidationError`: "Call describe-api with names:['createText'] to see the exact signature." Example for any failure with `createdShapeIds.length > 0`: "Shapes listed in createdShapeIds already exist. Inspect with api.getShape before recreating them."

### 3.8 Sandbox core contract (`sandbox/sandboxCore.js`)

```js
export async function loadEngine()   // -> engine; caches the QuickJS module
export async function runInSandbox(engine, {
  code, apiFnNames, limits,
  onHostCalls,        // (calls: [{ callId, fn, args }]) => void   (batched per job pump)
  onLogs,             // (lines: string[]) => void
  isAborted,          // () => boolean, checked in the interrupt handler and between pumps
}) // -> { ok: true, result } | { ok: false, error: { name, message, stack, line, column } }
export function deliverHostResult(callId, { ok, value, error })   // resolves/rejects the VM promise
```

### 3.9 Worker protocol (`sandbox.worker.js` ↔ `sandboxClient.js`)

```
main -> worker   { t: 'run', runId, code, apiFnNames, limits }
                 { t: 'hostResults', runId, results: [{ callId, ok, value?, error? }] }
                 { t: 'abort', runId }
worker -> main   { t: 'ready' } | { t: 'initError', message }
                 { t: 'hostCalls', runId, calls: [{ callId, fn, args }], logs: string[] }
                 { t: 'logs', runId, logs: string[] }
                 { t: 'done', runId, outcome }        // outcome = runInSandbox return value
```

Client API:
```js
export function createSandboxClient()   // -> { run({ code, apiFnNames, limits, onHostCall, signal }), dispose() }
// onHostCall: async ({ fn, args }) => value   (throws { name, message, issues? } on failure)
```

### 3.10 Plugin messages (add to `ClientQueryType` in `src/types/types.js`)

```
SCRIPT_BEGIN  payload { runId, watchdogMs }      -> { success, payload: { runId, undoGrouped: boolean } }
SCRIPT_END    payload { runId, deleteShapeIds? } -> { success, payload: { runId, deleted: string[], deleteFailures: string[] } }
BATCH         payload { ops: [{ type, payload }] } -> { success: true, payload: { results: [response, ...] } }   (WP-2.2)
```

### 3.11 Agent config additions

```js
{
  executionMode: 'tools' | 'code' | 'hybrid',     // default 'tools'
  codeMode: { apiGroups?: string[], apiToolIds?: string[], limits?: Partial<DEFAULT_LIMITS> },
}
```

Resolution (`agentMode.js`, pure):
```js
export function resolveAgentToolset(agent, { sandboxAvailable, allTools })
// -> { effectiveMode, llmToolIds: string[], apiEntries: ApiEntry[] }
```
- `tools`, or sandbox unavailable: `llmToolIds = agent.toolIds`; `apiEntries = []`.
- `hybrid`: `llmToolIds = agent.toolIds + ['run-script', 'describe-api']`.
- `code`: `llmToolIds = ['run-script', 'describe-api'] +` those of `agent.toolIds` whose tool has `codeMode.expose === false` (they can only be called classically).
- `apiEntries` = exposed tools from `agent.codeMode.apiToolIds ?? agent.toolIds`, widened by `apiGroups` if given. Always add `get-current-page`, `get-selected-shapes`, `get-shape`.

---

## 4. Design details

### 4.1 Execution flow

1. The model calls `run-script({ code })`.
2. `runScript` takes the global mutex. The AI SDK runs parallel tool calls in one step, and sub-agents share the plugin, so two scripts must never overlap. A second script waits up to 5 s, then returns `Busy`.
3. `acorn` parses `(async () => {\n<code>\n})()`. This gives exact line and column for syntax errors and rejects `import`. It is defence in depth, not the security boundary.
4. `SCRIPT_BEGIN` goes to the plugin, which opens the undo block and arms a watchdog.
5. The sandbox client posts `run` to the worker. QuickJS evaluates the wrapped code. Each `api.fn(args)` creates a VM promise and queues `{callId, fn, args}`.
6. After each job pump the worker posts one `hostCalls` message. The main thread runs `hostBridge.call` for each and posts `hostResults`. The worker resolves the promises and pumps again.
7. On completion, error, timeout or abort, `runScript` waits for in-flight host calls to settle, sends `SCRIPT_END` (in `finally`), builds the result and releases the mutex.

### 4.2 Async bridge: no asyncify

Use the sync QuickJS build and QuickJS promises (`vm.newPromise()`, `runtime.executePendingJobs()`). Host calls resolve from outside. This avoids the larger, slower asyncify build (SRS C-3) and lets `Promise.all` in a script run host calls concurrently. Confirm in WP-0.1.

### 4.3 Limits and termination: three layers

| Layer | Covers | Mechanism |
|---|---|---|
| VM interrupt handler | Sync infinite loops, abort flag | Deadline check; returns true to interrupt |
| VM memory and stack limit | Allocation bombs, deep recursion | `setMemoryLimit`, `setMaxStackSize` |
| Main-thread timer + `worker.terminate()` | Script idle in `await`, a hung worker | Timer at `timeoutMs`; terminate after `abortGraceMs` with no `done` |

After a terminate, the main thread builds the result from its own bookkeeping (host-call count, ledger, logs received so far). That is why logs travel with every `hostCalls` message. The worker is recreated lazily.

### 4.4 Abort (FR-4.5)

`run-script` reads `options.abortSignal` and falls back to `getAbortSignal()` from the streaming store. On abort:

1. The host bridge stops dispatching new calls (each returns `Aborted`).
2. `abort` is posted to the worker. If the VM is idle it rejects pending promises and returns. If it is in a sync loop, the terminate timer handles it.
3. In-flight plugin calls cannot be cancelled. The orchestrator waits for them, so the ledger and the undo block are complete.
4. `SCRIPT_END` runs. The result has `error.type: 'Aborted'` and `stats.hostCallsSucceeded`.

The stream is being aborted at the same time, so the model may never read this result. It is still stored on the tool call and shown in the UI.

### 4.5 Undo (FR-5)

- Plugin side keeps `Map<runId, { blockId, timer }>`. `SCRIPT_BEGIN` calls `penpot.history.undoBlockBegin()`. `SCRIPT_END` calls `undoBlockFinish(blockId)`.
- The watchdog (`setTimeout`, available in the plugin realm) closes the block after `watchdogMs = timeoutMs + 25 s` if the UI dies.
- If a `SCRIPT_BEGIN` arrives while a block is open, the old block is finished first.
- `SCRIPT_END` is sent from a `finally` in `runScript`, so error, timeout and abort all close the block (FR-5.2).
- Rollback (FR-5.3): `deleteShapeIds` is the created-ID ledger in reverse order. The plugin removes those shapes before finishing the block. This reverts creations only. Modifications and deletions of pre-existing shapes are not reverted, because the Plugin API has no `undo()`.
- If gate G3 fails (the block does not survive across ticks), the result reports `undo.grouped: false` and FR-5.1 becomes "best effort". See section 10.

### 4.6 Registry → TypeScript (FR-2.4, AC-7)

- Per entry: `z.toJSONSchema(entry.inputSchema, { io: 'input', unrepresentable: 'any' })`, then the custom emitter.
- The emitter supports: `object` (`properties`, `required`, `additionalProperties`), `array`, `enum`, `const`, `type` as string or array, `anyOf`/`oneOf` (union), `allOf` (intersection), `$ref`/`$defs`, `description` (JSDoc), `default` (`@default`), `format: 'uuid'` (comment `/* uuid */`), `minimum`/`maximum` (JSDoc).
- Output per function:
  ```ts
  /** Creates a single rectangle in Penpot. … */
  createRectangle(args: { name?: string; parentId?: string /* uuid */; … }): Promise<{ shape: Shape }>;
  ```
- Tool descriptions already interpolate `positionAdvice`/`parentAdvice`, so FR-8.2 is met by reusing `description` as JSDoc (whitespace collapsed).
- Generated at runtime, memoised per entry. A vitest snapshot guards drift. No hand-kept copy.
- `json-schema-to-typescript` is not used: it is Node-oriented, and the registry cannot be imported from a plain-node script here.

### 4.7 Progressive discovery (FR-3)

- The system prompt gets only the **index**, one line per function, grouped: `createRectangle(args) — Creates a single rectangle in Penpot.` (first sentence, ≤ 100 chars).
- `describe-api` input: `{ names?: string[], query?: string, group?: string }`. Output: `{ success, signatures: string /* d.ts text */, notFound: string[], suggestions: string[] }`.
  - `names`: exact functions, with "did you mean" for misses (case-insensitive, accepts kebab tool IDs).
  - `group`: all functions in a group.
  - `query`: substring/token match over name and description, top 8.
  - Output over ~6000 chars returns the first N signatures in full and the rest as index lines.
- The API is scoped per agent (section 3.11).

### 4.8 Fallback (FR-7.3) — tiered

1. Worker + WASM (preferred).
2. Main-thread WASM, if Worker construction is blocked. The interrupt handler still stops loops; only the hard terminate is lost.
3. Classic tools, if WASM itself is blocked.

`status.js` holds `$codeModeStatus: 'unknown' | 'worker' | 'main-thread' | 'unavailable'`. A cheap preflight compiles the 8-byte empty WASM module at agent init, without loading QuickJS, so NFR-3 lazy loading holds. If the real load later fails, the status becomes `unavailable`, agents are re-initialised in `tools` mode, the user sees a notice, and the failed call returns `SandboxUnavailable`.

### 4.9 Threat model (NFR-1)

The script is written by the same model that already holds the agent's tools. The sandbox must stop it from gaining more authority: API keys, arbitrary network, the DOM, storage, other conversations. It does not stop the model from using tools it was granted. Host functions that reach the network with script-controlled input are therefore excluded from scripts by default (section 3.3).

### 4.10 Benchmark harness (AC-2)

- `src/codeMode/bench/benchRunner.js`: `runBenchmark({ taskId, modes: ['tools', 'code'], runs, modelId })`.
- For each run it builds a fresh `ToolLoopAgent` with the mode's tool set (via `resolveAgentToolset`), calls `agent.generate` with the task prompt, and records: step count (`result.steps.length`), tool-call count, `totalUsage` input/output tokens, wall time, and a success flag.
- Success is checked by a per-task function over `get-current-page` (for example: one new board, ≥ 30 descendants, 3 cards with a title text each).
- Each run starts on a clean area: the harness creates a container board, runs the task inside it, then deletes it.
- Output: a JSON report and a console table with medians and success rate per mode. Exposed as `window.__wizardBench` in dev builds only.
- Tasks live in `src/codeMode/bench/tasks.js`: `pricing-grid-30`, `icon-grid-50`, `modify-20-existing`.
- An offline test uses a mock model from `ai/test` and the fake host to check the plumbing. Real numbers need a real model and, for wall time, a real Penpot.
- Report both modes with the same model and the same step cap. Note that classic mode may emit several tool calls per step, so "round trips" means steps, not tool calls.

---

## 5. Milestone M0 — Spike (throwaway branch, no production code)

Three decision gates come out of M0:

| Gate | Question | If no |
|---|---|---|
| G1 | Do WASM and a Worker load in the UI iframe inside Penpot (Chrome, Firefox, Safari)? | Use the main-thread tier; if WASM fails, stop and reconsider SES |
| G2 | Is the promise bridge fast enough (< 2 ms overhead per host call)? | Try the asyncify build |
| G3 | Does one undo block opened and closed in different message ticks give one undo step? | FR-5.1 becomes best-effort; prioritise WP-2.2 batching, which runs a batch inside one tick |

### WP-0.1 QuickJS in the iframe — HARD
- **Goal:** prove G1 and G2 and record numbers.
- **Files:** temporary only, e.g. `src/codeMode/spike/` plus a temporary dev button in `src/components/Chat/Header/`. Add `quickjs-emscripten` and a sync variant to `package.json`.
- **Do:** load QuickJS in a module Worker (`new Worker(new URL('./x.worker.js', import.meta.url), { type: 'module' })`). Try the wasm-file variant and the singlefile variant. Run a hand-written script that creates a board and 50 rectangles through 5 existing tool functions via the promise bridge. Record WASM bytes, load ms, per-host-call ms, total ms. Run an infinite loop and a 200 MB allocation and confirm both are stopped.
- **Depends on:** nothing.
- **Tests:** manual, in real Penpot (`npm run dev:penpot`) and in standalone.
- **Acceptance:** a short results note with the numbers and a G1/G2 verdict. Feeds AC-1, AC-4, NFR-3.
- **Risk:** Vite worker bundling plus `vite-plugin-node-polyfills` interplay.

### WP-0.2 Plugin-realm facts — MEDIUM (needs a human in Penpot)
- **Goal:** answer G3 and the Option B questions.
- **Files:** temporary edits to `src/plugin/plugin.js`.
- **Do:**
  1. Open an undo block on one message, create 3 shapes over 3 later messages 500 ms apart, finish on a fifth message. Press Ctrl+Z once. Record what disappears.
  2. Repeat while the user moves another shape mid-script. Record whether the user's edit joins the block.
  3. Leave a block open and close the plugin. Record what undo does.
  4. Create 3 shapes in a block, remove them in the same block, finish. Record whether an empty undo entry appears.
  5. Run `new Function('return 1+1')()` and `typeof Compartment` in the plugin and log the results.
- **Acceptance:** written answers to 1–5 and a G3 verdict. Feeds AC-5, FR-5.3 and SRS open question 1.

---

## 6. Milestone M1 — MVP

Parallel groups (disjoint files):
- **Wave 1:** WP-1.1, WP-1.3, WP-1.6, WP-1.10, WP-1.12, WP-1.13.
- **Wave 2:** WP-1.2 and WP-1.5 (after 1.1); WP-1.4 and WP-1.11 (after 1.3).
- **Wave 3:** WP-1.7 (after 1.4, 1.5, 1.6).
- **Wave 4:** WP-1.8 (after 1.2, 1.7), then WP-1.9.

### WP-1.1 Registry metadata, naming, `get-shape` — MEDIUM
- **Goal:** make every tool describable as a script function.
- **Files:** create `src/codeMode/naming.js`, `src/codeMode/apiRegistry.js`, `src/codeMode/config.js`, `src/codeMode/__tests__/apiRegistry.test.js`. Modify `src/assets/tools/index.js` (wrap each spread with a helper that sets `group`), `src/assets/tools/functionTools.js` (add `get-shape`: `z.object({ shapeId: z.uuid() })`, calls `sendMessageToPlugin(ClientQueryType.GET_SHAPE, { shapeId })`), and add `codeMode` flags to the tools listed in section 3.3 plus `effect: 'create'` on create/clone/group/boolean/convert tools and `effect: 'read'` on get tools.
- **Design:** section 3.3 and 3.4. `toFnName` must be collision-checked; `buildApiEntries` throws on a duplicate name.
- **Depends on:** nothing.
- **Tests (vitest, no Penpot):** every registry tool has a group; names are unique and valid identifiers; excluded tools are absent; a fake new tool added to the input array appears in the output with no other change (AC-7).
- **Acceptance:** FR-2.1 (exposure half), FR-2.2, FR-2.6, AC-7 (half).
- **Risk:** importing the full registry in a test pulls in Orama/TensorFlow; copy the `vi.mock` lines from `src/assets/__tests__/ragTools.test.js`.

### WP-1.2 d.ts emitter and API docs — MEDIUM
- **Goal:** produce the index and signatures as text.
- **Files:** create `src/codeMode/dtsEmitter.js`, `src/codeMode/apiDocs.js`, tests for both.
- **Interfaces:**
  ```js
  export function jsonSchemaToTs(schema, { indent } = {})        // -> string (type expression)
  export function emitFunctionSignature(entry)                    // -> string (JSDoc + signature)
  export function buildApiIndex(entries)                          // -> string (grouped one-liners)
  export function describeApi(entries, { names, query, group })   // -> { signatures, notFound, suggestions }
  export function buildFullDts(entries)                           // -> string
  ```
- **Design:** section 4.6 and 4.7. `query` search can be the simple substring version here; ranking is WP-2.1.
- **Depends on:** WP-1.1.
- **Tests:** unit tests per JSON Schema construct; a snapshot of `buildFullDts` over the real registry; a check that every registry schema converts without throwing (schemas use `.refine`, `.merge`, `.partial`, `.default`); log the total character count of the index and of the full d.ts.
- **Acceptance:** FR-2.4, FR-3.1 (text half), FR-8.2, AC-7.
- **Risk:** large repeated sub-types (`Fill`, `Stroke`, layout) inflate signatures. Inline for now; WP-2.1 shrinks them.

### WP-1.3 Sandbox core — HARD
- **Goal:** run a script in QuickJS with limits and an async host bridge, with no browser dependency.
- **Files:** create `src/codeMode/sandbox/sandboxCore.js`, `src/codeMode/sandbox/prelude.js`, `src/codeMode/__tests__/sandboxCore.test.js`. Add the dependencies chosen in WP-0.1 and `acorn` to `package.json`.
- **Design:**
  - Contract in section 3.8. A fresh context per script; the WASM module is cached.
  - The VM exposes one native function `__host(fnName, argsJson) -> Promise<string>` and one `__log(level, text)`. `prelude.js` (plain JS evaluated in the VM) builds `api` from `apiFnNames`, `console`, and `utils`; it JSON-encodes arguments and decodes results, and turns host errors into `ApiError` objects carrying `fn`, `issues` and `callIndex`. Then it deletes `__host`/`__log` from `globalThis` after capturing them in a closure.
  - User code is evaluated as `(async () => {\n` + code + `\n})()` with filename `script.js`. Line numbers reported to the caller are shifted by −1.
  - Syntax is pre-checked with `acorn` for exact line/column.
  - The interrupt handler checks the deadline and `isAborted()`.
  - `sleep(ms)` is a host-resolved promise capped by `maxSleepMs` and by the remaining deadline.
  - The return value is JSON-serialised inside the VM; non-serialisable values become `null` with a log warning.
  - Every handle is disposed, including on error paths. Dispose the context even when promises are still pending.
- **Depends on:** WP-0.1 verdict.
- **Tests (vitest, `// @vitest-environment node`):** return value; `await` on a host call; `Promise.all` of 20 host calls arrives as one `onHostCalls` batch; a host rejection becomes a catchable `ApiError`; an uncaught error returns the line in the model's code; a syntax error returns line and column; `while(true){}` ends at the deadline; an allocation loop ends with a memory error; deep recursion ends with a stack error; `isAborted` stops a loop; logs are captured and capped; two sequential runs share no globals.
- **Acceptance:** FR-1.2, FR-2.5, FR-4.1, FR-4.2 (time, memory), FR-4.3, FR-4.4 (JSON only), AC-4.
- **Risks:** handle leaks; pump re-entrancy (delivering a result while a pump runs); column numbers may not be available from QuickJS stacks.

### WP-1.4 Worker wrapper and client — HARD
- **Goal:** run the core off the main thread, lazily, with hard termination and tiered fallback.
- **Files:** create `src/codeMode/sandbox/sandbox.worker.js`, `src/codeMode/sandbox/sandboxClient.js`, `src/codeMode/status.js`, `src/codeMode/__tests__/sandboxClient.test.js`. Possibly modify `vite.config.js` (`worker: { format: 'es' }`).
- **Design:** protocol in section 3.9; tiers in section 4.8; termination in section 4.3. The client loads the worker with a dynamic `import()` boundary so the WASM is not in the main chunk. `run()` resolves with the outcome plus `{ terminated: boolean }`. The `signal` option triggers the abort path in section 4.4. `status.js` exports `$codeModeStatus`, `preflightWasm()` and `markSandboxUnavailable(reason)`.
- **Depends on:** WP-1.3.
- **Tests:** inject a fake Worker (an object with `postMessage`/`onmessage`/`terminate`) to test the protocol: normal run, host-call round trip, abort while idle, no `done` after abort leads to `terminate` and a synthesized outcome, `initError` falls back to the main-thread tier, a preflight failure sets `unavailable`. The real Worker path is manual.
- **Acceptance:** FR-4.3, FR-4.5 (sandbox half), FR-7.3 (detection), NFR-3, AC-4 (app stays responsive), AC-9 (half).
- **Risk:** a real Worker cannot be exercised in vitest/jsdom, so keep the wrapper thin.

### WP-1.5 Host bridge and error format — MEDIUM
- **Goal:** turn `{fn, args}` from a script into a validated tool call with limits and a ledger.
- **Files:** create `src/codeMode/hostBridge.js`, `src/codeMode/errorFormat.js`, tests for both.
- **Interfaces:**
  ```js
  export function createHostBridge({ entries, limits, signal })
  // -> { call({ fn, args }) : Promise<any>,   // throws { name, message, issues?, fn, index }
  //      stats() : { hostCalls, hostCallsSucceeded, hostMs },
  //      createdIds() : string[], inFlight() : Promise<void> }
  export function buildScriptError({ outcome, code, bridgeStats, createdIds })   // -> ScriptError (section 3.7)
  export function buildCodeFrame(code, line)
  ```
- **Design:**
  - Unknown `fn`: `ApiCallError` with the three closest names.
  - `entry.inputSchema.safeParse(args)`; on failure throw `ApiValidationError` with `issues` mapped to `{ path, message, expected }`. Reuse the idea in `src/utils/validationErrorFormatter.js`.
  - Call `entry.tool.function(parsed.data, { toolCallId })`.
  - Treat as failure: `success === false`, or `payload.pluginUnavailable === true`. Message comes from `response.message` and `response.payload.error`.
  - Count calls; over `maxHostCalls` throws `LimitExceeded`. Extract created IDs when `effect === 'create'`; over `maxCreatedShapes` throws `LimitExceeded` after recording the ID.
  - After `signal` aborts, every new call throws `Aborted` without calling the tool.
  - Return `response.payload` only.
- **Depends on:** WP-1.1.
- **Tests (stub tools, no Penpot):** each failure path; counters; ledger; abort; the returned value is the payload; code frames for the first, a middle and the last line.
- **Acceptance:** FR-2.1 (validation), FR-2.3, FR-4.2 (call and shape caps), FR-4.4, FR-1.4, NFR-6, C-6, AC-6 (half).

### WP-1.6 Plugin script session and dispatch refactor — HARD
- **Goal:** undo grouping and rollback deletion on the plugin side, and a reusable dispatcher.
- **Files:** create `src/plugin/scriptHandlers.js`. Modify `src/plugin/plugin.js` (extract the `switch` into `export async function dispatchClientQuery(type, payload)`; add the new cases) and `src/types/types.js` (three new `ClientQueryType` values, section 3.10). Modify `src/utils/standaloneUtils.js` (mock responses for `SCRIPT_BEGIN`/`SCRIPT_END`).
- **Design:** section 4.5. `handleScriptBegin({ runId, watchdogMs })`, `handleScriptEnd({ runId, deleteShapeIds })`. Wrap `undoBlockBegin` in try/catch; on failure return `undoGrouped: false` and continue. `handleScriptEnd` for an unknown `runId` returns success with `undoGrouped: false` (the watchdog may have fired). Deletion uses `penpot.currentPage.getShapeById(id)?.remove()` per ID, collecting failures. Behaviour of existing message types must not change.
- **Depends on:** WP-0.2 verdict.
- **Tests:** unit-test `scriptHandlers.js` with a stub global `penpot` (`history.undoBlockBegin/Finish` spies, fake timers for the watchdog): begin/end pairing, double begin, end without begin, watchdog, delete order and failures. The refactor is checked by `npm run build` and the manual script.
- **Acceptance:** FR-5.1, FR-5.2, FR-5.3 (plugin half), AC-5 (plugin half), AC-10 (dispatch unchanged).
- **Risk:** `plugin.js` is built as an IIFE by `vite.config.plugin.js`; keep imports relative and browser-free.

### WP-1.7 `runScript` orchestrator — HARD
- **Goal:** one function that runs a script end to end and always returns the section 3.6 result.
- **Files:** create `src/codeMode/scriptSession.js`, `src/codeMode/runScript.js`, `src/codeMode/__tests__/runScript.test.js`.
- **Interface:**
  ```js
  export async function runScript({ code, onError = 'keep', entries, limits, signal, toolCallId,
                                    deps = { sandboxClient, sendMessageToPlugin } })   // -> RunScriptResult
  ```
- **Design:** flow in section 4.1. Size check, mutex, parse, `SCRIPT_BEGIN`, run, wait for `bridge.inFlight()`, `SCRIPT_END` in `finally`, truncate result and logs, build stats, release mutex. It never throws. If `SCRIPT_BEGIN` fails, the script still runs and `undo.grouped` is `false`. If the sandbox load fails, call `markSandboxUnavailable` and return `SandboxUnavailable`. Dev-only `console.debug` of stats (NFR-4).
- **Depends on:** WP-1.4, WP-1.5, WP-1.6 (message names only).
- **Tests:** use the real `sandboxCore` through a main-thread client and a stubbed `sendMessageToPlugin`. Cases: success; script throws after 3 creates (ledger has 3, `SCRIPT_END` sent once); timeout; abort mid-run; two concurrent calls are serialised; `SCRIPT_END` is sent exactly once on every path; result truncation. Map each case to an invariant of `specs/quint/srs3_code_mode.qnt`.
- **Acceptance:** FR-1.3, FR-1.4, FR-4.5, FR-5.1, FR-5.2, FR-6.3, AC-1 (logic), AC-5 (logic), AC-6, AC-8.

### WP-1.8 `run-script` and `describe-api` tools — MEDIUM
- **Goal:** register both tools.
- **Files:** create `src/assets/tools/codeModeTools.js`. Modify `src/assets/tools/index.js` (add to the array with group `codeMode`).
- **Design:** schemas in section 3.6 and 4.7. Export a factory `createCodeModeTools({ getEntries })` returning the two tool definitions, plus default registry instances whose `getEntries` covers all exposed tools. **Import cycle:** `index.js` imports this file, so this file must not import `index.js` or `toolsStore.js` at module top level. Resolve the registry inside the function with `await import('@/stores/toolsStore')`. `run-script` passes `options.abortSignal ?? getAbortSignal()` and `options.toolCallId`.
- **Depends on:** WP-1.2, WP-1.7.
- **Tests:** tool definitions have valid schemas; `describe-api` returns signatures for `createRectangle`; `run-script` with a stubbed `runScript` forwards the signal.
- **Acceptance:** FR-1.1, FR-3.1 (tool half).

### WP-1.9 `executionMode`, prompt, agent configs — MEDIUM
- **Goal:** per-agent opt-in and the code-mode prompt.
- **Files:** create `src/codeMode/agentMode.js`, `src/codeMode/prompt.js`, tests. Modify `src/stores/agentsStore.js` (use `resolveAgentToolset`; for `code`/`hybrid` agents build per-agent `tool()` instances from `createCodeModeTools` so the API is scoped; append `buildCodeModeInstructions(entries)` to `instructions`; subscribe to `$codeModeStatus` and re-initialise on change), `src/assets/agents/drawerAgent.js` and `src/assets/agents/componentBuilderAgent.js` (`executionMode: 'hybrid'`).
- **Design:** section 3.11. The prompt block contains: the API index; rules (use returned IDs; keep scripts under ~80 lines; create in ascending z-order as the existing board guidance says; `console.log` a short summary; return only what you need; on failure read `createdShapeIds` and inspect before recreating; call `describe-api` before using a function for the first time); two worked examples (board with a grid of cards using `utils.grid`; read with `getCurrentPage` then modify in a loop).
- **Depends on:** WP-1.8.
- **Tests:** `resolveAgentToolset` for the three modes and the unavailable case; an agent without `executionMode` gets exactly its current tool list (AC-10); the prompt includes every scoped function name and none out of scope.
- **Acceptance:** FR-3.2, FR-7.1, FR-7.2, FR-7.3 (re-init), FR-8.1, AC-9, AC-10.
- **Risk:** user-created agents persisted in `localStorage` have no `executionMode`; the default must be `tools`.

### WP-1.10 Conversation UI — EASY
- **Goal:** show script, logs, result and stats readably.
- **Files:** create `src/components/Chat/ChatMessages/ToolCallDetails/ScriptCallDetails.jsx`. Modify `ToolCallDetails.jsx` (delegate when `toolCall.toolName === 'run-script'`) and `src/components/Chat/ChatMessages/ChatMessages.module.css`. Add a small notice component for `$codeModeStatus === 'unavailable'`.
- **Design:** collapsible like today. Sections: description, code in `<pre>` with line numbers, logs, result JSON, error (type, message, code frame), stats line ("12 calls · 10 shapes · 840 ms · one undo step"). Works from the section 3.6 result and from the `{ code, description }` input. It can be built against a hard-coded sample object.
- **Depends on:** nothing (contract only).
- **Tests:** a render test with sample success and failure objects.
- **Acceptance:** FR-4.6, NFR-2 (display), SRS open question 4 (basic).

### WP-1.11 Security test suite — MEDIUM
- **Goal:** the penetration-style tests NFR-1 requires.
- **Files:** create `src/codeMode/__tests__/sandboxSecurity.test.js`.
- **Cases (each must fail cleanly with zero host calls):** `fetch`, `XMLHttpRequest`, `WebSocket`, `localStorage`, `indexedDB`, `document`, `window`, `postMessage`, `setTimeout`, `process`, `require`, `import()`; `globalThis.constructor.constructor('return this')()` returns the VM global, not the host; `({}).constructor.constructor`; `eval`/`Function` inside the VM cannot reach host objects; prototype pollution inside the VM does not affect the host `Object.prototype` (assert on the host after the run); a host-call result object cannot carry functions; `__host`/`__log` are not reachable after the prelude; a secret placed in the host test's `globalThis` and `localStorage` is not readable; 100 MB string build; infinite loop; infinite promise chain; 10 000 pending host calls hit `maxHostCalls`.
- **Depends on:** WP-1.3.
- **Acceptance:** AC-3, AC-4, NFR-1.

### WP-1.12 Fake Penpot host and integration test — MEDIUM
- **Goal:** test and benchmark without Penpot.
- **Files:** create `src/codeMode/testing/fakePenpotHost.js`, `src/codeMode/__tests__/codeMode.integration.test.js`.
- **Design:** `createFakePenpotHost()` returns `{ sendMessageToPlugin(type, payload), state }`. It implements in memory: `DRAW_SHAPE`, `MODIFY_SHAPE`, `MODIFY_BOARD`, `DELETE_SHAPE`, `CLONE_SHAPE`, `GET_SHAPE`, `GET_CURRENT_PAGE`, `GET_SELECTED_SHAPES`, `CREATE_GROUP`, `SCRIPT_BEGIN`, `SCRIPT_END`. It tracks an `undoStack` where operations between begin and end form one entry. Responses use the same `{ success, message, payload: { shape: { id, type, name, x, y, width, height, parentId } } }` shape as `curateShapeOutput` output. In tests it is installed with `vi.mock('@/utils/pluginUtils')`.
- **Integration test (after WP-1.7):** a script creates a board and 12 children using returned IDs; assert 13 shapes, correct `parentId`s and `undoStack.length === 1`. A script that throws after 5 creates: 5 shapes, one undo entry, `createdShapeIds.length === 5`.
- **Depends on:** nothing for the fake; WP-1.7 for the integration test.
- **Acceptance:** AC-1 (automated half), AC-5 (model half), AC-6.

### WP-1.13 SRS edits and formal verification — MEDIUM
- **Goal:** satisfy the project rule in `CLAUDE.md` and apply section 10.
- **Files:** modify `.gluecharm/docs/srs/srs-3.md` and `specs/quint/srs3_code_mode.qnt`.
- **Do:** add a "Formal verification" section naming the model, the requirement IDs covered, the exact command, the bounds and the result. Extend the model with: the mutex (at most one script running), the plugin watchdog closing an orphaned block, rollback (created shapes return to 0 while the ledger is reported), and abort waiting for in-flight calls. List what is not formalised (sandbox isolation, visual results, performance). Use the `quint` skill, run the check, record the output.
- **Depends on:** nothing.
- **Acceptance:** the project rule; FR-5.x and FR-4.5 traceability.

---

## 7. Milestone M2 — Optimise

Parallel: WP-2.1, WP-2.3, WP-2.4, WP-2.6 are disjoint. WP-2.2 touches `pluginUtils.js` and `plugin.js` and should run alone. WP-2.5 touches `runScript.js` and the UI.

### WP-2.1 Better discovery and smaller signatures — MEDIUM
- **Files:** `src/codeMode/apiDocs.js`, `src/codeMode/dtsEmitter.js`, `src/types/shapeTypesSupport.js`, `src/types/shapeTypes.js`, tool files (add `codeMode.returns`).
- **Do:** give shared sub-schemas IDs (`.meta({ id: 'Fill' })`) and convert with `reused: 'ref'` so signatures reference named types; `describe-api` returns referenced type definitions once. Add ranked `query` search. Add `returns` hints for create/modify/get tools. Add a `Shape` type derived from the existing `ShapeBase`.
- **Acceptance:** FR-3.1, FR-3.2, C-10. Report index and average signature size before and after.
- **Risk:** adding `.meta` must not change classic-mode tool schemas sent to providers; check with a snapshot of `z.toJSONSchema` for three tools before and after.

### WP-2.2 Transparent micro-batching — HARD (only if M0 shows the hop cost matters, or G3 failed)
- **Files:** `src/utils/pluginUtils.js`, `src/plugin/plugin.js`, `src/plugin/scriptHandlers.js`, tests.
- **Design:** while a script session is active, `sendMessageToPlugin` calls made in the same tick are queued and flushed with `queueMicrotask` as one `BATCH` message. Each caller keeps its own promise. The plugin runs the ops in array order through `dispatchClientQuery` and returns per-op responses. One failing op does not fail the others. Outside a session, behaviour is unchanged. A script gets batching by writing `await Promise.all([...])`; `utils.batch(calls)` is sugar that returns settled results.
- **Acceptance:** FR-6.2, FR-6.3 (timeout applies per batch of N as `20 s`), AC-10.
- **Risk:** ordering and z-index within a batch; partial failure reporting; tools that `await` before sending fall into a later batch (acceptable).

### WP-2.3 Rollback mode — MEDIUM
- **Files:** `src/codeMode/runScript.js`, tests; uses WP-1.6's `deleteShapeIds`.
- **Do:** when `onError: 'rollback'` and the script fails, times out or is aborted, send the ledger in reverse order. Report `undo.rolledBack` and `rollbackFailures`. The error hint states that modifications and deletions of pre-existing shapes were not reverted.
- **Acceptance:** FR-5.3, C-5.

### WP-2.4 Benchmark harness — MEDIUM
- **Files:** `src/codeMode/bench/benchRunner.js`, `tasks.js`, `checks.js`, `report.js`, a test with a mock model, and a dev-only hook in `src/main.jsx`.
- **Design:** section 4.10.
- **Acceptance:** AC-2 (tooling), FR-6.1, NFR-5 (a results table per model in `docs/`).

### WP-2.5 Live progress — MEDIUM (optional)
- **Do:** `runScript` accepts `onProgress({ hostCalls, created })`; `run-script` updates the streaming tool call via `updateToolCall(toolCallId, { progress })`; `ScriptCallDetails.jsx` shows "23 calls, 18 shapes…".
- **Acceptance:** SRS open question 4.

### WP-2.6 Observability and docs — EASY
- **Do:** dev-log stats including an estimated "tokens saved" (host calls × average classic tool-result size); write `docs/code-mode.md` (how to enable, limits, model notes, troubleshooting).
- **Acceptance:** NFR-4, NFR-5.

---

## 8. Milestone M3 — Extend

### WP-3.1 Raw Penpot API in the plugin realm (Option B) — HARD
- Gate: WP-0.2 item 5.
- Design sketch: a `run-penpot-code` path that evaluates code in a child `Compartment` whose only globals are a read-only proxy of `penpot` (allow-list of getters and query methods, no `ui`, no `fetch`, no timers) and a capturing `console`. Follow Penpot MCP for flags and `waitForLayoutUpdate`. Read-only first; writes later and only inside an undo block.
- Known limits to document: no loop interruption and no memory cap (a bad script can freeze the tab). Mitigate with acorn static checks and a user confirmation toggle. This cannot meet AC-4 and must be labelled so.

### WP-3.2 Named session state — MEDIUM
- A `session` object in the VM, JSON-snapshotted at the end of a run and restored at the next run with the same `sessionId`, capped at 64 KB, cleared per conversation.

### WP-3.3 TypeScript input — EASY
- Strip types with `sucrase` before evaluation, only if benchmark data shows models emit TS often.

---

## 9. Manual verification in a real Penpot instance

These cannot be automated here: WASM/Worker loading in the real iframe, real undo behaviour, real timing, and responsiveness.

**Setup:** `npm run dev:penpot`, load `http://localhost:5174/manifest.json` in Penpot (Plugins menu), open an empty file, set an API key, select the Drawer agent (hybrid).

| # | Step | Expected | Covers |
|---|---|---|---|
| 1 | Open DevTools Network, send "hello" | No `.wasm` or worker chunk requested | NFR-3 |
| 2 | Ask: "Create a 3×4 grid of cards in a new board, each with a title text" | One `run-script` call; board with ≥ 12 children, correctly nested; WASM loaded now | AC-1 |
| 3 | Expand the tool call | Code with line numbers, logs, result, stats visible | FR-4.6 |
| 4 | Press Ctrl+Z once | The whole board and all children disappear; Ctrl+Shift+Z restores them | AC-5 |
| 5 | Ask for a script that creates 5 rectangles then calls `api.createText({ fontSize: "big" })` | Result has `ApiValidationError`, a line number, 5 `createdShapeIds`; the model fixes it in its next step | AC-6 |
| 6 | Press Ctrl+Z once after step 5's failed run (before the retry, by cancelling) | The 5 rectangles disappear in one step | AC-5 (error path) |
| 7 | Ask it to run `while(true){}` | Ends at ~60 s (or the configured limit) with `Timeout`; the Penpot canvas and the chat stay usable throughout | AC-4 |
| 8 | Ask it to run `const a=[]; while(true) a.push('x'.repeat(1e6))` | `MemoryLimit` within seconds; tab memory does not balloon | AC-4 |
| 9 | Ask for 200 shapes with `await utils.sleep(200)` between each; press Cancel after ~3 s | Stops within ~1 s; UI shows the count of completed operations; one Ctrl+Z removes what was created | AC-8, FR-5.2 |
| 10 | Ask it to run `return typeof fetch + typeof localStorage + typeof document` | `"undefinedundefinedundefined"`; no network request | AC-3 |
| 11 | During a long script, move an unrelated shape by hand, then undo after it ends | Record the behaviour (does the manual move join the block?) | FR-5.1 caveat |
| 12 | Start a long script, close the plugin window, then press Ctrl+Z after 90 s | Undo history is usable; no stuck block | Watchdog |
| 13 | Block WASM (serve the UI with `Content-Security-Policy: script-src 'self'`, no `wasm-unsafe-eval`), reload | Notice shown; agent works with classic tools only | AC-9 |
| 14 | Select an agent with `executionMode` unset and repeat an old classic task | Identical behaviour to before; no `run-script` offered | AC-10 |
| 15 | Run `__wizardBench.runBenchmark({ taskId: 'pricing-grid-30', modes: ['tools','code'], runs: 5 })` | Report with steps, tokens, wall time, success per mode | AC-2 |
| 16 | Repeat steps 2, 4, 7 in Firefox and Safari | Same results | G1 |

---

## 10. SRS-3 items that look wrong or unrealistic, with proposed edits

1. **C-1 and Option B "may be prohibited"** — contradicted by Penpot's own MCP plugin, which uses `new Function` in the plugin realm. Replace with the real risks: no interruption or memory cap, runs on Penpot's main thread, `fetch` is available there.
2. **"~40 tools"** — the registry has 51. Fix sections 1, 2 and FR-3.1.
3. **FR-2.6 `getShape`** — no such tool exists; only the plugin message does. State that a `get-shape` tool is added.
4. **FR-5.3 rollback** — `@penpot/plugin-types` 1.7.0 has no programmatic undo. State that rollback deletes shapes created by the script and does not revert modifications or deletions. Consider renaming the option to `'delete-created'`.
5. **FR-5.1 one undo step** — depends on gate G3. Add: "If the undo block cannot span message ticks, grouping is best-effort and the result reports `undo.grouped: false`." Add the caveat that user edits made during a script may join its undo step.
6. **FR-1.4 / AC-6 "line/column"** — line is reliable; column is exact for syntax errors (acorn) and best-effort for runtime errors. Make column optional. Add "code frame".
7. **AC-6 "recover in the next turn"** — `convertMessagesForAgent` strips tool calls from history, so the model sees a result only within the same agent run. Change to "in the next step of the same run", or add a requirement to carry a compact script summary across turns.
8. **FR-7.3 vs NFR-3** — lazy loading conflicts with a tool set fixed at agent init. Specify the cheap preflight plus re-initialisation on a late failure, and the middle tier (main-thread WASM).
9. **C-2 "host CSP"** — the UI iframe document is ours, so the relevant CSP is our hosting's. Reword and add "our deployment must allow `wasm-unsafe-eval` and `worker-src 'self'`".
10. **C-3 asyncify** — not needed with the promise bridge. Mark as the fallback, not the default.
11. **Section 7 `json-schema-to-typescript`** — not suitable for runtime in the browser, and a plain-node build script cannot import the registry here. Specify a small custom emitter at runtime.
12. **FR-2.1 namespace** — use `api`, reserve `penpot` for the raw API extension.
13. **NFR-1** — add the threat model and the rule that host functions with network or LLM side effects are excluded from scripts by default. Otherwise `set-image-from-url` is an exfiltration path that passes every sandbox test.
14. **C-6** — extend: `drawShape` returns `success: true` with `pluginUnavailable`; the facade must treat that as a failure too.
15. **FR-6.2 batching** — make it conditional on the measured hop cost in M0. The removed cost is the LLM round trip; batching may add little.
16. **AC-2 "≥ 3×"** — define the baseline: same model, same step cap (`ToolLoopAgent` defaults to 20 steps), "round trips" = agent steps. Classic mode can emit several tool calls per step, so the step ratio may be below 3× while tokens and reliability still improve. Suggest separate targets for steps, tokens and wall time, set after the first benchmark.
17. **FR-4.5 "promptly"** — define as: no new host calls after cancel, and the result within in-flight-call settle time plus 300 ms.
18. **Missing "Formal verification" section** — required by `CLAUDE.md`; the Quint model exists but is not referenced (WP-1.13).
19. **Open question 5 (sub-agents)** — answerable now: yes, since the mode is per agent and a global mutex serialises scripts. Recommend hybrid for Drawer and ComponentBuilder first.
20. **Phasing** — move a basic `describe-api` into the MVP. Without signatures the model cannot write correct calls, and the alternative is putting the full d.ts in the prompt.

---

## 11. Model assignment summary

| Difficulty | WPs |
|---|---|
| HARD (strongest model) | 0.1, 1.3, 1.4, 1.6, 1.7, 2.2, 3.1 |
| MEDIUM | 0.2, 1.1, 1.2, 1.5, 1.8, 1.9, 1.11, 1.12, 1.13, 2.1, 2.3, 2.4, 2.5, 3.2 |
| EASY | 1.10, 2.6, 3.3 |

Escalation candidates if the smaller model fails twice: WP-1.5 (error mapping and ledger edge cases) and WP-1.9 (`agentsStore` re-init and per-agent tool instances).

---

### Critical Files for Implementation
- /Users/newxesca/Repositories/penpot-wizard/src/stores/agentsStore.js
- /Users/newxesca/Repositories/penpot-wizard/src/utils/pluginUtils.js
- /Users/newxesca/Repositories/penpot-wizard/src/plugin/plugin.js
- /Users/newxesca/Repositories/penpot-wizard/src/assets/tools/index.js
- /Users/newxesca/Repositories/penpot-wizard/src/components/Chat/ChatMessages/ToolCallDetails/ToolCallDetails.jsx

Also relevant: /Users/newxesca/Repositories/penpot-wizard/.gluecharm/docs/srs/srs-3.md, /Users/newxesca/Repositories/penpot-wizard/specs/quint/srs3_code_mode.qnt, /Users/newxesca/Repositories/penpot-wizard/src/types/types.js, /Users/newxesca/Repositories/penpot-wizard/src/types/shapeTypes.js, /Users/newxesca/Repositories/penpot-wizard/src/assets/tools/functionTools.js, /Users/newxesca/Repositories/penpot-wizard/src/utils/messagesForAgentUtils.js, /Users/newxesca/Repositories/penpot-wizard/src/stores/streamingMessageStore.js, /Users/newxesca/Repositories/penpot-wizard/CLAUDE.md