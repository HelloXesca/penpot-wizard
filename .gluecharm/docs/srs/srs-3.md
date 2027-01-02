# SRS-3: Programmatic Tool Use ("Code Mode") — Agent-Written Scripts Executed in a Sandbox

**Document ID:** SRS-3
**Title:** Let agents write and run code that calls Penpot tools, instead of one LLM tool call per operation
**Version:** 0.2 (draft, spike results incorporated)
**Status:** For review
**Last updated:** 2027-01-02

---

## 1. Purpose

Today every Penpot operation (create rectangle, modify shape, align…) is a separate LLM tool call: model emits call → UI → `postMessage` → plugin → result → back into model context → next call. For designs with tens or hundreds of shapes this is **slow** (one LLM round trip per operation), **expensive** (context grows with every result), and **error-prone** (the model loses the plan, forgets IDs, repeats or skips steps).

This SRS defines a mode in which the agent writes a **short program** that calls the Penpot tool API directly, loops, branches and reuses results locally, and executes it in a sandbox in **one** tool call.

## 2. Current state

| Aspect | Today | Evidence |
|---|---|---|
| Agent loop | `ToolLoopAgent` from AI SDK; each tool call is one loop step | `src/stores/agentsStore.js` |
| Tool surface | ~40 tools with large Zod schemas; each agent receives its `toolIds` | `src/assets/tools/*.js`, `src/assets/issuedTools.js` |
| Execution path | Tool `function` → `sendMessageToPlugin` → `window.parent.postMessage` → `plugin.js` switch → handler | `src/utils/pluginUtils.js`, `src/plugin/plugin.js` |
| Timeout | 20 s per plugin call | `PLUGIN_TIMEOUT_MS` |
| Results | Tool returns `{success, message, payload}` into model context | `toolsCreateShapes.js` |
| Cross-step state | Only what the model remembers/copies (IDs in text) | — |
| Undo | Each tool call is its own history entry | — |

## 3. Scope

### 3.1 In scope
- A new tool, `run-script`, that executes agent-generated JavaScript in an isolated sandbox with a typed API that mirrors existing tools.
- Progressive discovery of the API (so schemas are not all pre-loaded in the prompt).
- Safety limits, error reporting, cancellation, undo grouping, UI display.
- Coexistence with classic tool calling (per-agent opt-in).

### 3.2 Out of scope
- Server-side code execution (the plugin has no backend and this SRS keeps it that way).
- Letting generated code reach the network, `localStorage`, the DOM, or provider API keys.
- Exposing destructive or UI-level parts of the raw Penpot Plugin API (e.g. closing the plugin, file-level operations): Option B scripts get the raw `penpot` API only through the allow-list/deny-list described in FR-4 and Open Question 1(c).
- Multi-user/collaborative script sharing.

## 4. Definitions

| Term | Definition |
|---|---|
| **Code mode** | Agent calls a single `run-script` tool whose argument is code; code calls typed functions. |
| **Host function** | A function injected into the sandbox that crosses into the host (UI/plugin) to perform an operation. |
| **Sandbox** | An isolated JS runtime with no ambient authority (no network, DOM, storage, `eval` of host objects). |
| **Tool facade (`penpot.*` in script)** | Generated, typed wrappers over existing tool functions. |

## 5. Feasibility

**Overall: High.** The idea is established (e.g. Anthropic's "code execution with MCP" write-up, Cloudflare "Code Mode", Hugging Face `smolagents` CodeAgent all report large reductions in tokens/latency and better multi-step reliability). Two project-specific facts make it particularly attractive:

1. The Penpot Plugin API is already a rich, typed, imperative JS API (`@penpot/plugin-types` 1.7.0 is a dependency), so generated code is natural for it.
2. The project already centralises every operation behind a registry with Zod schemas, which can be **mechanically converted into TypeScript declarations** for the model.

Key risks: (a) safe execution inside Penpot's plugin iframe; (b) model quality writing code against our API; (c) partial failure leaving a half-built design.

### 5.1 Spike results (2026-12-18, real Penpot 2.20.1-RC1 on design.penpot.app, Chrome)

Throwaway harness (`?spike=1`, `src/spike/SpikePanel.jsx`, `src/plugin/spikeHandlers.js`), run inside a real Penpot file. **Verified** = observed in Penpot; **Node** = observed only in a Node harness.

| # | Finding | Status |
|---|---|---|
| S1 | Plugin code runs in a **SES compartment** (`Compartment`, `lockdown`, `harden` are defined; `Object.prototype` frozen; `globalThis` itself not frozen). | Verified |
| S2 | **Option B is feasible**: `new Function(...)` and indirect eval work in the plugin realm; the evaluated code sees `penpot` and does **not** see `window`/`document`/`localStorage`/`XMLHttpRequest`/`WebSocket`. Penpot's own MCP `execute_code` uses `new Function`. | Verified |
| S3 | **SES statically rejects any plugin source containing a direct `eval(` token** (`SES_EVAL_REJECTED`; the whole plugin then fails to start with no UI). The scan also hits strings/comments and constant-folded output (`globalThis['ev'+'al']` → `globalThis.eval(`). The build output MUST be checked for it. | Verified |
| S4 | **The `AsyncFunction` constructor is blocked** (`Function.prototype.constructor is not a valid constructor`). Use `new Function('penpot','console', 'return (async () => {…})()')`. Wrapper adds a line offset to error positions. | Verified |
| S5 | Globals in the plugin realm: `fetch` **exists**, `setTimeout` exists, `structuredClone` exists, `performance` is **undefined** (use `Date.now()`). | Verified |
| S6 | **`fetch` can be removed** (`delete globalThis.fetch`); afterwards neither a strict `new Function`, a sloppy `this.fetch` (`this` is undefined inside `new Function`) nor `(function(){}).constructor('return typeof fetch')()` can recover it, and `penpot` keeps working. | Verified |
| S7 | A 50-shape board built by **one script in the plugin realm (B): 587 ms**. Baseline of 50 separate `DRAW_SHAPE` bridge calls (today's path, minus the LLM): **1,181 ms** (~23 ms/call, 0 failures). Penpot's own shape-creation cost (~12 ms/shape) is the floor; the dominant saving in real use is the **removed LLM round trips**, not the bridge. | Verified |
| S8 | **Option A works in Penpot**: QuickJS-WASM single-file build loads in **30 ms** (≈1.3 MB lazy chunk; WASM instantiation is allowed in the plugin iframe), 50-shape script **1,261 ms** with 51 host calls (baseline + ≈80 ms). Sandbox has no `fetch/window/document/localStorage`; an infinite loop is **interrupted** by the deadline handler. | Verified |
| S9 | QuickJS **asyncify build crashes** (`memory access out of bounds`) when a host call is awaited from inside JS `await`. Working pattern: **sync build + host functions returning QuickJS promises** (`vm.newPromise()`, `executePendingJobs()` after each settle). | Node (and Penpot for the working pattern) |
| S10 | QuickJS handle hygiene is mandatory: undisposed deferred promises/result handles make `runtime.dispose()` abort (`list_empty(&rt->gc_obj_list)`). | Verified |
| S11 | `penpot.history.undoBlockBegin()/undoBlockFinish()` ran without error around a script. **Undo grouping (one Ctrl+Z) not yet confirmed manually.** | Partially verified |
| S12 | Option B has **no timeout, memory cap or loop interruption** (it runs on Penpot's main thread; Penpot's own MCP has none either, only a server-side 120 s tool timeout). A synchronous infinite loop would freeze the Penpot tab. This is inferred from architecture, not tested. | Inferred |
| S13 | The plugin realm holds **no secrets**: provider API keys live in the UI iframe's own origin (`localhost`/hosted origin), not in the plugin realm. Main exposure of B is therefore exfiltration of design data via `fetch` (removable, S6) and edit authority (inherent to the plugin permissions). | Reasoned |
| S14 | Penpot's MCP `execute_code` also sets `penpot.flags.naturalChildOrdering=true` and `throwValidationErrors=true` during a run, awaits `penpot.waitForLayoutUpdate()` before and `penpot.waitForSave()` after, and exposes a persistent `storage` object across calls (source read from the `penpot/penpot` repo, `mcp/` directory). | Source-read |

| S15 | **Undo grouping VERIFIED** with `undoBlockBegin/Finish`: 10 shapes → one Ctrl+Z → 0 left; script that throws after 5 shapes with the block closed in `finally` → one Ctrl+Z removes all; across `await sleep(300)` + `await penpot.waitForLayoutUpdate()` still one step; board with 6 children → one step. **Without a block ~30 undo steps for a 5-shape script** (create, name, resize, x, y each separate). | Verified |
| S16 | **Loop instrumentation works inside the plugin**: `while(true)`, `for(;;)`, do-while, 1e10 `for`, infinite generator, catch-and-continue, loop in `finally`, `Array.from({length:5e6}, cb)` all throw `PW_BUDGET_EXCEEDED` in 3–25 ms (limit 1e6); runaway recursion → `RangeError` at ~14k frames; wall-clock `PW_TIMEOUT` at ~2 s, also for an await on a never-settling promise. Penpot stays usable. | Verified |
| S17 | **Gaps in B**: (1) synchronous script time **freezes the Penpot tab** for exactly its duration (a page timer stalled 1,509 ms for a 1.5 s busy loop; a loop reading `penpot.root.children` ~0.47 ms/read took 10.3 s), so the time limit ends a freeze but cannot prevent one; (2) native calls cannot be interrupted (`"x".repeat(2**26)`); (3) code created through `Function(...)`, `globalThis['ev'+'al']`, `new Compartment().evaluate` has **no counters** (a 5e6 loop ran under a 1000 limit) — closed by deleting those globals (S18); (4) **timers outlive the run**: `setTimeout(penpot.createRectangle.bind(penpot), 300)` created a shape after the run ended, outside the undo block. | Verified |
| S18 | Deleting `Function`, `eval`, `Compartment`, `lockdown`, `harden`, `setTimeout`, `setInterval`, `fetch` from the plugin global is **safe**: `penpot` keeps working, a `Function` reference captured beforehand still works, and today's 50-call DRAW_SHAPE path still passes (0 failures). No fetch/XHR/WebSocket/Worker/importScripts/navigator/Image/WebAssembly/window/document anywhere; a walk of all 357 objects reachable from `penpot` found no window/document/fetch (only `penpot.location`). | Verified |
| S19 | **Network leak through Penpot's own API**: `penpot.uploadMediaUrl(name, url)` and `createShapeFromSvgWithImages` with `<image href>` make the browser POST to `/api/main/methods/create-file-media-object-from-url`, so **Penpot's server fetches an arbitrary URL** (data can leave in the query string). Also readable: `penpot.currentUser` (id, name, avatarUrl, sessionId). Scripts can keep state across runs via `globalThis`; plugin's `__zod_globalConfig` is unfrozen. | Verified (request observed; remote fetch not reached, `.invalid` host) |
| S20 | A Proxy deny-list over `penpot` (revocable Proxy on an empty target forwarding to `penpot` with bound methods) works for createBoard/Rectangle/Text/Ellipse, appendChild, fills, resize, selection, findShapes, getShapeById, align, group, `utils.types.*`; no SES/frozen-object problems; a Proxy-wrapped shape is accepted by `appendChild`, a fake object is rejected. **Penpot returns a fresh wrapper per access: `board.children[0] === r` is false; scripts must compare `.id`.** Shapes returned through the wrapper are not themselves wrapped. | Verified |
| S21 | `penpot.flags.throwValidationErrors` and `naturalChildOrdering` **default to false** (our manifest has no `"version"`). With validation off, bad input is silently ignored (resize(-10), invalid fill colour, x='abc', opacity=5, appendChild('x'), blendMode='banana'); with it on each throws a usable message, e.g. `[PENPOT PLUGIN] Value not valid: -10. Code: :resize`. | Verified |
| S22 | Error positions: a one-line `new Function` wrapper shows model line L as `<anonymous>:(L+2):C` (+4 for a multi-line wrapper); instrumentation that adds no newlines only shifts columns on lines where text is inserted; acorn gives positions for syntax errors, plain `new Function` gives none. Errors after an `await` keep message and stack. `waitForLayoutUpdate` + `waitForSave` + tiny script ≈ 89 ms. | Verified |
| S23 | **SES also rejects `<!--`/`-->` (`SES_HTML_COMMENT_REJECTED`) and `import(` (`SES_IMPORT_REJECTED`)**, including inside strings/regexes: acorn bundled into `plugin.js` was rejected twice. Workarounds: post-process the bundle (`<!--`→`<\!--`, `-->`→`--\>`, `import()`→`import\x28)`) **or keep acorn out of the plugin and run the pre-scan/instrumentation in the UI iframe** (preferred), sending the plugin only the already-instrumented source plus a tiny guard helper. | Verified |
| S24 | Penpot's plugin runtime (source, not run): `evalTaming:'unsafeEval'` since the first runtime commit (2024-02), `fetch` since 2024-05; the sandbox endows `penpot` (wrapped; every returned value frozen, hence "not extensible"), a wrapped `fetch` (drops cookies/Authorization, any URL allowed), timers (non-function handlers ignored, cleared on unload), standard built-ins, console, atob/btoa, structuredClone. Self-hosted runs the same frontend code. Not run on older/self-hosted versions. | Source-read |
| S25 | `penpot.ui.sendMessage` from a script reaches our UI iframe as an unexpected message; a script can register `penpot.ui.onMessage` that **outlives the run** and reads later UI→plugin messages. Provider API keys never pass through it. Blocking `ui` in the wrapper closes it. | Verified |

Operational learnings: the installed "Penpot Wizard" on the test account loaded from the hosted Vercel deployment, so a local build needs a **second plugin install from `http://localhost:5174/manifest.json`** (Chrome allowed the https page to frame `http://localhost`); a failed dynamic `import()` is cached for the life of the iframe (reopen the plugin); `vite build -c vite.config.plugin.js` empties `dist/` (build the UI afterwards).

## 6. Architecture options

### Option A — Sandbox in the UI, tool facade over existing bridge (**recommended for v1**)
- Script runs in a WASM JS engine (QuickJS) inside the UI iframe (or a Web Worker).
- Host functions forward to the **existing tool `function`s** (validated with the existing Zod schemas), which use the existing `postMessage` bridge.
- Pros: strongest isolation; reuses all existing handlers/validation; no change to Penpot-side trust model; deterministic limits (memory, interrupt on time).
- Cons: still one `postMessage` hop per operation (≈ms, not seconds — the large cost removed is the **LLM round trip**); no direct access to un-wrapped Penpot API.
- Mitigation: **batching** host function (`penpot.batch([...])`) and an in-plugin "execute many ops" handler as a later optimisation.

### Option B — Execute generated code inside the plugin context against the raw `penpot` API (**feasible, verified by spike S2–S7**)
- Mechanism: `new Function('penpot','console', 'return (async () => {' + code + '})()')` inside `plugin.js` (same approach as Penpot's own MCP). No literal `eval(` in the bundle (S3); no `AsyncFunction` constructor (S4).
- Pros: no bridge cost (587 ms vs 1,181 ms for 50 shapes); full Plugin API surface that models already know; no UI↔plugin round trips per operation; no WASM to ship.
- Cons: no resource limits (S12): needs loop instrumentation/watchdog; no Zod validation unless a facade is layered on top; code runs with the plugin's `content:write`/`library:write` authority; `fetch` must be removed (S6).
- Required mitigations (see FR-4.7–4.11): remove `fetch` at plugin start; run as strict-mode `new Function` with shadowed parameters; static pre-scan with `acorn` and **loop-iteration instrumentation**; operation/shape budget; undo block; abort flag checked by instrumented loops.

### Option C — `new Function`/`eval` in the UI
- **Rejected.** Ambient authority (reads API keys from `localStorage`, can `fetch` anywhere). Would let agent-written code exfiltrate user credentials.

### Option D — Hardened JS (`ses` / Endo Compartments) in UI
- Lighter than WASM, strong object-capability model, but weaker resource limiting (no memory cap, infinite-loop interruption is hard) than QuickJS.

**Decision proposal (updated after spike):** **Option B is the primary path** (owner preference; verified feasible; fastest; richest API), implemented with the mandatory mitigations above. **Option A is retained as a fallback / "safe mode"** (hard timeouts and memory caps, Zod-validated tool facade) because it is the only option with real resource limits (S8, S12) and is already proven. The two share the same `run-script` tool contract, API index and error format, so the engine is swappable per agent via configuration. Final choice is confirmed at the end of milestone M0 after the open verifications below.

## 7. Candidate libraries

| Need | Library | Notes |
|---|---|---|
| Sandboxed JS engine (WASM) — Option A | `quickjs-emscripten` + `@jitl/quickjs-singlefile-mjs-release-sync` | **Use the sync build with promise-returning host functions** (S9); the asyncify build crashes under `await`. Single-file variant embeds the WASM (works in the Penpot iframe, 30 ms load, ≈1.3 MB lazy chunk). Memory limit + interrupt handler built in. Dispose every handle (S10). |
| Alternative engines | `ses` (Endo), `@sebastianwessel/quickjs` (higher-level wrapper over QuickJS) | See Option D. |
| Zod → JSON Schema | `zod` v4 native `z.toJSONSchema()` (already on Zod 4.x) | Source of truth for the API. |
| JSON Schema → TypeScript declarations | `json-schema-to-typescript` (build-time), or a small custom emitter | Produces the `.d.ts` shown to the model; tool descriptions become JSDoc. |
| TS → JS (if model writes TS) | `sucrase` or `esbuild-wasm` | Cheaper than shipping the full TypeScript compiler. |
| Static checks / loop instrumentation (Option B) | `acorn`, `acorn-walk`, `astring` (or `magic-string`) | Parse the model's code, reject syntax errors early, forbid `import`/dynamic import and references to `fetch`/`globalThis`/`constructor` chains, and **inject an iteration/op counter into every loop body** so a runaway loop throws instead of freezing the tab (S12). Part of the security boundary for B, not just defence in depth. |
| Type checking (optional) | `typescript` (language service in a Worker) | Heavy (~3 MB+); only if it demonstrably improves success rate. |
| Agent loop | `ai` (already used) | `run-script` is just another `tool()`. |
| Prior art to study | Cloudflare Code Mode, Anthropic "code execution with MCP", `smolagents` | Design patterns, prompts, failure modes. |

*Note:* Anthropic's server-side "programmatic tool calling" is a provider feature; it is **not** usable here because it requires a provider-side code-execution container and conflicts with keeping the plugin client-only.

## 8. Functional requirements

### FR-1: `run-script` tool
- **FR-1.1** A new tool `run-script` SHALL accept `{ code: string, description?: string }` and be addable to any agent through `toolIds`.
- **FR-1.2** `code` SHALL be an async function body (top-level `await` allowed) executed in the sandbox.
- **FR-1.3** The tool SHALL return `{ success, result?, logs[], error?, stats }` where `result` is the JSON-serialisable return value (truncated to a configured byte limit), `logs` are captured `console.log/warn/error` lines (truncated), `stats` includes duration and number of host calls.
- **FR-1.4** A failing script SHALL return the error message, the error line/column in the *model's* code (reported line = stack line − 2 for the one-line wrapper; adjusted for inserted text; acorn position for syntax errors, S22), and the count of operations that had already succeeded.

### FR-2: Typed API for scripts
- **FR-2.1** Every tool in the registry SHALL be automatically exposed to scripts as an async function on a `penpot`-like namespace (e.g. `await api.createRectangle({...})`), with inputs validated against the tool's existing Zod `inputSchema` before crossing into the host.
- **FR-2.2** The API SHALL be generated from the registry (no hand-maintained duplicate) so that new tools appear automatically; opt-out flag per tool (e.g. destructive or UI-only tools, `agentsTools`).
- **FR-2.3** Return values of creation tools SHALL include shape IDs so that scripts can chain operations (create board → create children with `parentId`).
- **FR-2.4** A generated TypeScript declaration file for the API SHALL be available as text for inclusion in agent context.
- **FR-2.5** Scripts SHALL have helper utilities that do not need the host: e.g. `range`, color helpers, simple layout math, `sleep` limited by the global time budget.
- **FR-2.6** A query API (`getCurrentPage`, `getSelectedShapes`, `getShape`) SHALL be available so scripts can read before writing.

### FR-3: Progressive API discovery
- **FR-3.1** The agent SHALL NOT have all ~40 schemas in its prompt when in code mode. Instead it SHALL receive a compact index (function names + one-line descriptions) and SHALL be able to fetch full signatures via `describe-api({names|query})` (or equivalent).
- **FR-3.2** Per-agent configuration SHALL select which API groups are available (e.g. shapes, layout, tokens, interactions).

### FR-4: Sandbox and safety
- **FR-4.1** Scripts SHALL run in an isolated runtime with no access to `window`, `document`, `fetch`, `XMLHttpRequest`, `WebSocket`, `localStorage`, `indexedDB`, `postMessage`, timers beyond a controlled `sleep`, or provider API keys.
- **FR-4.2** The runtime SHALL enforce: wall-clock timeout (default 60 s, configurable), memory limit (default 64 MB), maximum host calls per script (default e.g. 500), maximum created shapes per script (configurable), max log/result size.
- **FR-4.3** Infinite loops SHALL be terminated via the engine's interrupt mechanism.
- **FR-4.4** Host functions SHALL validate arguments (Zod) and SHALL NOT pass host object references into the sandbox — only JSON values.
- **FR-4.5** The user's abort/cancel action (existing streaming-cancel dialog) SHALL abort a running script promptly and report how many operations completed.
- **FR-4.6** Script text SHALL be shown to the user in the conversation UI (collapsible, like current `ToolCallDetails`) together with logs and result, for auditability.

- **FR-4.7** (Option B) At plugin start-up the plugin SHALL first keep private references to what its own code needs (`Function`, `setTimeout`), then delete `fetch`, `Function`, `eval`, `Compartment`, `lockdown`, `harden`, `setTimeout`, `setInterval` from its realm (S6, S18), verify `XMLHttpRequest`/`WebSocket` stay undefined, and freeze `__zod_*` globals. The plugin's own code SHALL NOT depend on `fetch`. Scripts get a controlled `sleep()` instead of timers; all timers/listeners created during a run SHALL be unreachable after it ends (S17.4, S25).
- **FR-4.8** (Option B) Scripts SHALL be evaluated via `new Function` in strict mode with injected parameters only (`penpot`, `console`, helper utilities). The pre-scan SHALL reject `import`, `import.meta`, `with`, identifiers starting `__pw`, the identifiers `eval`, `Function`, `globalThis`, `Compartment`, `lockdown`, `harden`, `fetch`, `setTimeout`, `setInterval`, `queueMicrotask`, `Reflect`, `Proxy`, `WebAssembly`, `self`, `window`, `document`, and the property names `constructor`, `__proto__`, `prototype`. The pre-scan is defence in depth; the global deletions of FR-4.7 are the boundary.
- **FR-4.9** (Option B) Parse with acorn (`allowAwaitOutsideFunction`, `allowReturnOutsideFunction`); insert text only, **never newlines**: `__pwChk();` at the start of every loop body and function body (single statements wrapped in braces; arrow expression bodies become `(__pwChk(),expr)`). The checker counts calls, reads `Date.now()` every 1024 calls, throws a structured `PW_BUDGET_EXCEEDED`/`PW_TIMEOUT`, and an outer `Promise.race` covers awaits that never settle (S16). Reference prototype: `.gluecharm/docs/plans/spike-results/instrument-prototype.js`.
- **FR-4.10** (Option B) The plugin bundle SHALL be checked in CI for every token class SES rejects, including inside strings, comments and regexes: `eval(`, `<!--`, `-->`, and `import` followed by `(` (S3, S23). The parser/instrumenter (acorn) SHALL run in the UI iframe, not in the plugin bundle.
- **FR-4.11** (Option B) The script shall use `Date.now()` for timing; `performance` is unavailable (S5).
- **FR-4.12** During a run the plugin SHALL set `penpot.flags.throwValidationErrors = true` (without it model mistakes are silently ignored, S21) and restore it afterwards, SHALL evaluate `naturalChildOrdering`, and SHALL `await penpot.waitForLayoutUpdate()` before and `await penpot.waitForSave()` after a script (S14). After a script that wrote something it SHALL also wait for the layout again, at most 3 s, before the undo block is closed. A script that uses `api.*` waits too, even when it only reads. When Penpot rolls changes back during the run, or rejects `waitForSave` for that, the run is not a success: it says that Penpot undid recent changes and that the page must be read again, and lists only created ids that are still there (SRS-10 FR-12.3 and AC-3; `scriptRunner.test.js`). The QuickJS engine has no such wait (an older gap). Prompting guidance SHALL tell the model to compare shapes by `.id`, never `===` (S20).
- **FR-4.13** *(SRS-38 FR-1 adds which deletions are refused.)* (Option B) Scripts SHALL receive `penpot` only through a revocable Proxy deny-list (S20). Blocked: `closePlugin`, `on`, `off`, `addListener`, `removeListener`, `ui`, `localStorage`, `management`, `uploadMediaUrl`, `uploadMediaData`, `createShapeFromSvgWithImages`, `openViewer`, `openPage`, `history`, `flags`, `currentUser`, `activeUsers`; on `currentFile`: `export`, `saveVersion`, `findVersions`. Further candidates by product scope: `createPage`, comment APIs, shape `.export`, library writes. `uploadMediaUrl`/`createShapeFromSvgWithImages` are blocked because Penpot's server would fetch an arbitrary URL (S19); image placement SHALL go through our own tool path.
- **FR-4.14** (Option B) The checker SHALL be **sticky** (once tripped or once the run has ended it always throws), SHALL cap continuous synchronous time at about 1–2 s (S17.1), and the SRS SHALL state that native calls and memory cannot be limited in Option B (S17.2); untrusted agents SHOULD default to Option A.

### FR-5: Transactionality and undo
- **FR-5.1** One script execution SHALL map to **one undo step** in Penpot, using `penpot.history.undoBlockBegin()` / `undoBlockFinish()` (present in plugin-types 1.7.0).
- **FR-5.2** The undo block SHALL be closed also on error/abort.
- **FR-5.3** (rollback is NOT possible via the plugin API; it means deleting shapes from the ledger of created IDs) On failure, the system SHALL support an optional **rollback** mode (undo the partial block) selectable per call (`onError: 'keep' | 'rollback'`, default `keep` with a clear report). *Feasibility of programmatic undo through the plugin API is to be confirmed; if unavailable, rollback SHALL be done by deleting shapes created in the script (the host tracks created IDs).*
- **FR-5.4** A rollback SHALL delete only what the run's calls made (what they returned, and what was inside it right after), on whatever page the run was. What was made out of older layers (flatten) counts as theirs. A layer that cannot be told to be the run's own is the user's: it SHALL NOT be deleted, nor reported as created, and a rollback that keeps a shape SHALL name it (in `rollbackFailures` and the log). Both engines.
- **FR-5.5** A change of ours stays one undo step for as long as it runs. Penpot 2.20.2 closes an undo block by itself 20 s after the last one begun (spike 6.37, confirmed in Penpot with the 60 s script limit), so while one of our blocks is open the plugin begins and finishes an empty one every 5 s (`src/plugin/undoKeep.js`). The beat stops when our last block is finished, when Penpot refuses, and when the plugin is closed. At the block's own time (a script's limit plus 30 s, 120 s for a tool) the plugin finishes that block itself, so that a call that never settles does not take in later work; what it writes after that is not in the step. It rests on Penpot's behaviour, not its API.
  - **Known effects, for the whole run** (before: the first 20 s). What the user changes by hand joins the same undo step. Ctrl+Z pressed during a run takes back the step before the run, not the last hand edit, and that step cannot be redone after the run ends.
  - **Not covered:** timers of a tab hidden for more than 5 minutes; tools that run over 120 s; a hung call still joins what is done in its first 120 s.
  - **In Penpot 2.20.2** (part 6.38): the beat kept the step in the first try (2 of 2), and Ctrl+Z during a run took back the user's last change from before it, which the run then made impossible to redo (2 of 2).
  - **In Penpot, 2 January 2027:** a script of 30 s, a script of 55 s, and a recolour of 1,980 shapes by a script (21 and 24 s) and by the tool (browser slowed to half speed, done after about 60 s) were each taken back by one undo and redone by one redo, exactly, 2 of 2 each, with no forced commit in the console. Before the repair the tool too needed more than one undo, 2 of 2. A script that only reads kept the redo list. After Stop, one undo took the script back. With the plugin closed, Penpot closes the block after about 25 s. A move by hand during a run goes back with the run. Undo during a run loses the last change from before it, 2 of 2, also in the build before the repair (pressed at 10 s and at 25 s). Still open: a hidden tab; 25 × 200.
- **FR-5.6** While the wizard changes the file with a script or a long tool, from about 3 s on, the panel shows one line, without opening any details, announced politely to screen readers: "Please don't press undo in Penpot until the wizard is done. It would take back the change before this one, for good." It has two sources: the scripts and long tools the panel has asked for, and the plugin, which says while one of its undo blocks is open (a script that timed out while a call writes on, a fix started from the panel). It goes away when both are over, also after an error or Stop; a call that never settles lets it go at its block's own time (FR-5.5). Several runs at once show one line. The same line is shared with SRS-37 FR-5.3 and FR-5.5, and shows one text: while writes wait after a cut run, "The last run was cut off. Please wait about N seconds, until this line goes, before you undo or draw in Penpot. The wizard waits too." (this one goes first); else, while the wizard works and the work may not be saved, "Still working, not saved yet. Until this line goes, don't undo, and don't close or reload Penpot. Undo would take back the change before this one, for good." (once shown, this one stays until there has been no write for 3 s, so that the line does not change with every script); else the text above; else, after the writes, "This work is not saved yet. Please don't close or reload Penpot until this line goes." **Limit:** it warns and cannot prevent: the Plugin API neither notices an undo nor restores what it took. Scripts show it also when they only read. **Not covered:** a call that writes on after its block's own time and after the panel gave up waiting; while a settings, history or file panel covers the chat.

### FR-6: Performance
- **FR-6.1** A typical "create 50 shapes" task SHALL complete in a single agent step and SHALL be measurably faster than the one-call-per-shape baseline (target defined in AC-2).
- **FR-6.2** The host SHALL support **concurrent/batched** host calls where order does not matter, and SHALL expose a batch primitive that sends multiple operations in one `postMessage`.
- **FR-6.3** `PLUGIN_TIMEOUT_MS` (20 s) SHALL apply per host call, not per script.

### FR-7: Coexistence and fallback
- **FR-7.1** Classic tool calling SHALL remain available; code mode SHALL be enabled per agent via config (e.g. `executionMode: 'tools' | 'code' | 'hybrid'`).
- **FR-7.2** In `hybrid`, the agent keeps simple single-operation tools and gets `run-script` for bulk work. One exception in `code` mode: `check-layout` stays a direct tool too (SRS-20 FR-7.1).
- **FR-7.3** If the sandbox fails to initialise (e.g. WASM blocked by CSP), the app SHALL fall back to classic mode and tell the user.

### FR-8: Prompting guidance
- **FR-8.1** Agent system prompts for code mode SHALL include: the API index, rules (create foreground before background per existing guidance, use returned IDs, keep scripts small and idempotent, log what was done), and 1–3 worked examples.
- **FR-8.2** Existing positional advice constants (`positionAdvice`, `parentAdvice`) SHALL be reused in generated JSDoc.

## 9. Non-functional requirements

- **NFR-1 Security:** The sandbox is the security boundary (not static analysis). A malicious or hallucinated script SHALL NOT be able to exfiltrate API keys, design data, or perform network I/O. Penetration-style tests SHALL be part of the test suite (attempt `fetch`, `globalThis` escapes, prototype pollution, large allocations, infinite loops).
- **NFR-2 Determinism & reproducibility:** The script and results SHALL be stored in conversation history to allow replay/audit.
- **NFR-3 Bundle size:** The QuickJS WASM SHALL be lazy-loaded only when code mode is first used.
- **NFR-4 Observability:** Per-script stats (duration, host-call count, tokens saved estimate) SHALL be available in dev logs.
- **NFR-5 Model compatibility:** Code mode SHALL be validated at least with the models currently offered (OpenAI GPT-4o class and above); documentation SHALL list models where it is known to work poorly.
- **NFR-6 Accessibility of errors:** Error messages SHALL be written so that the model can self-correct in the next step (name of failing call, validation issue paths, hint).

## 10. Constraints and risks

| ID | Constraint / risk | Mitigation |
|---|---|---|
| C-1 | Penpot plugin runtime is a **SES compartment**: dynamic evaluation via `new Function` works; a literal `eval(` token anywhere in the bundle kills the plugin; the `AsyncFunction` constructor is blocked; `fetch` is present (S1–S6). | FR-4.7–4.10; CI check of the bundle; Option A as fallback. |
| C-2 | WASM instantiation in the UI iframe worked on Penpot 2.20.1-RC1 (S8); other versions and self-hosted Penpots are unverified. | Detect at runtime, fall back (FR-7.3); verify on supported versions. |
| C-3 | Async host calls from QuickJS: the asyncify build is unusable (S9). | Sync build + promise-returning host functions; dispose handles (S10). |
| C-4 | Model-written code may be wrong more often than structured tool calls (bad IDs, wrong coordinates). | Strong validation errors, small scripts, examples, ability to inspect results (`getShape`), hybrid mode. |
| C-5 | Half-built designs on error. | Undo block, rollback option, created-IDs ledger. |
| C-6 | Tool functions currently return `{success:false}` instead of throwing, so scripts could silently ignore errors. | Facade SHALL throw on `success:false` by default (opt-out), carrying the message. |
| C-7 | Some tools are not idempotent (clone, create). Retry by the model after partial failure could duplicate shapes. | Report created IDs on failure; encourage "inspect then continue". |
| C-8 | Tools that call other agents (`agentsTools`) or the LLM are not safe or useful inside scripts. | Excluded by default (FR-2.2). |
| C-9 | Large reads (e.g. whole page) could flood the model. | Result truncation, `summarize` helpers, pagination in query API. |
| C-10 | Context/token savings depend on keeping the API index small. | Progressive discovery (FR-3). |

## 11. Open questions

1. ~~Can a script run in the plugin realm?~~ **Answered: yes** (S2). Remaining Option B verifications: (a) one Ctrl+Z reverts a whole script run when wrapped in `undoBlockBegin/Finish` (S11); (b) loop instrumentation actually prevents tab freezes on adversarial code; (c) a capability-restricted proxy around `penpot` (deny list for destructive/UI calls such as `closePlugin`, file-level operations) is practical; (d) behaviour on self-hosted/older Penpot versions; (e) `penpot.ui.sendMessage` as a possible side channel (UI is ours, so low risk).
2. Should scripts persist variables across `run-script` calls (REPL-style session) to allow incremental building? Pros: fewer re-reads; cons: hidden state, harder replay. Proposal: v1 stateless, v2 optional named session.
3. TypeScript vs JavaScript for the model's output; is type-checking worth its weight?
4. How should the conversation UI visualise the work done by a script (progress per host call, live shape count)?
5. Should `run-script` be allowed in sub-agents (Planner/Drawer) or only in the director?
6. **Open, for the owner (FR-5.5, FR-5.6):** two losses. One Ctrl+Z after a long run also takes back what the user did by hand while it ran. And Ctrl+Z during a run takes back the user's last change from before the run, for good. Recommendation: accept both, say it in the docs, and show the line of FR-5.6 while a run lasts: "Please don't press undo in Penpot until the wizard is done. It would take back the change before this one, for good." The other way is Penpot's cut at 20 s, which leaves a long change that cannot be taken back.

## 12. Acceptance criteria

| ID | Criterion | Status |
|----|-----------|--------|
| **AC-1** | `run-script` executes a script that creates a board with ≥10 children using returned IDs, in one agent step, with correct result in Penpot. | Pending |
| **AC-2** | On a benchmark task (e.g. "create a pricing card grid with 30+ shapes"), code mode reduces **LLM round trips** and **total wall time** by an agreed factor (target ≥ 3×) and prompt-token usage by an agreed factor versus classic mode, with equal or better success rate over N runs. | **Partially met** (live run 2026-12-18, see §16.7): efficiency target met on 2 of 3 tasks; success rate NOT yet equal or better |
| **AC-3** | Scripts attempting `fetch`, `localStorage`, `document`, `globalThis.constructor` escapes, or reading API keys fail without side effects. | Pending |
| **AC-4** | A script with an infinite loop is terminated within the timeout; a script allocating beyond the memory limit is terminated; the app remains responsive. | Pending |
| **AC-5** | One script = one undo step in Penpot (verified manually and by test where feasible), including when the script throws. | Pending |
| **AC-6** | A failing script returns error message with line/column and the list of already-created shape IDs; the model can recover in the next turn. | Pending |
| **AC-7** | The `.d.ts`/API index is generated from the registry; adding a new tool to the registry exposes it to scripts without further code changes. | Pending |
| **AC-8** | User cancel aborts a running script and reports the number of completed operations. | Pending |
| **AC-9** | If WASM sandbox init fails, the app falls back to classic tools and informs the user. | Pending |
| **AC-10** | Classic mode behaviour and existing tests are unchanged when code mode is disabled. | Pending |
| **AC-11** | Plugin start-up deletes `fetch`, `Function`, `eval`, `Compartment`, `lockdown`, `harden`, `setTimeout`, `setInterval`; a script cannot recover any of them (adversarial suite from the verification run passes inside real Penpot) (FR-4.7, S17–S18). | Pending |
| **AC-12** | `penpot` reaches scripts only through the deny-list Proxy; every blocked member throws a clear message; `uploadMediaUrl` and `createShapeFromSvgWithImages` cannot be called from scripts (FR-4.13, S19–S20). | Pending |
| **AC-13** | The adversarial corpus (infinite loops, recursion, catch-and-continue, late timers, never-settling awaits) always ends in a structured error; continuous synchronous time stays under the configured slice (FR-4.9, FR-4.14, S16–S17). | Pending |
| **AC-14** | `npm run build` fails when `plugin.js` contains `eval(`, `<!--`, `-->` or `import(` anywhere, and passes on the real bundle; the parser (acorn) is not part of the plugin bundle (FR-4.10, S23). | Pending |
| **AC-15** | One Ctrl+Z reverts a whole script run, including runs that throw midway and runs that await (FR-5.1, FR-5.2, S15). | Verified in spike; re-verify on the product build |
| **AC-16** | With `throwValidationErrors` on, invalid shape input surfaces as an error the model can act on in the next step; the flag is restored after the run (FR-4.12, S21). | Pending |
| **AC-17** | Reported error line/column match the model's source (wrapper and inserted-text offsets corrected; syntax errors positioned by the parser) (FR-1.4, S22). | Pending |
| **AC-18** | End-to-end: with a real model, the plugin builds a mobile to-do list mockup through `run-script`, rubric in plan v2 §13 passes, evidence (screenshots, recordings, metrics, classic-mode control run) is published in a private Claude artifact. | Pending |
| **AC-19** | A script of 55 s and a `replace-color` that writes for more than 20 s are each taken back by one Ctrl+Z, and redone by one redo, with no `FORCE COMMIT` line in the console; after a call that never settles, a hand edit made 120 s later is its own step (FR-5.5). | Unit tests pass. In Penpot, 2 January 2027: the 55 s script and the `replace-color` parts pass, 2 of 2, with no forced commit; the hand edit after a call that never settles was not tried |
| **AC-20** | A script that runs for more than 3 s shows the line of FR-5.6 until it ends, and a short one never does (FR-5.6). | Unit tests pass (`UndoWarning.test.jsx`). In Penpot, 2 January 2027: the line shows after about 3 s, stays until a recolour that timed out is done, goes after Stop and is not there after the plugin is opened again; it fits at 300 × 400, light and dark |

## 13. Suggested phasing

1. **Spike (≈ days):** QuickJS-in-iframe inside real Penpot; measure WASM load, async bridge overhead; try Option B feasibility; hand-write a script against 5 tools.
2. **MVP:** `run-script` + generated API + limits + undo block + UI display (FR-1, 2, 4, 5.1/5.2) for the Designer/Drawer agents, hybrid mode.
3. **Optimise:** progressive discovery (FR-3), batching (FR-6.2), rollback (FR-5.3), benchmark harness (AC-2).
4. **Extend:** read-only/proxied raw Penpot API (Option B), optional session state.

## 14. Related benefit

Fewer model turns and no up-front loading of ~40 tool schemas also make smaller or cheaper models more viable. No new network surface is introduced: the sandbox SHALL be fully local.

## 15. Formal verification

Three Quint models (Quint 0.33.1), each checked with its own `all_inv`:

- [`specs/quint/srs3_code_mode.qnt`](../../../specs/quint/srs3_code_mode.qnt): run-script lifecycle (cap, undo block, ledger, fallback).
- [`specs/quint/srs3_hardening.qnt`](../../../specs/quint/srs3_hardening.qnt): Option B hardening (start-up ordering, sticky checker and sync cap, late callbacks, deny-list and revoked proxy, undo block vs. shape creation, ledger rollback).
- [`specs/quint/srs3_orchestration.qnt`](../../../specs/quint/srs3_orchestration.qnt): orchestration (UI mutex, FIFO queue, Busy after the wait, engine selection matrix auto/plugin/quickjs with status store, QuickJS undo session with watchdog and rollback after close, at most one SCRIPT_ABORT).
- **Changed by SRS-34 FR-8.4:** the product's queue has no time limit, so a waiting script is not refused with `Busy`; `createMutex` still takes `waitMs`, and `srs3_orchestration.qnt` describes it with one. The model is unchanged.

| Check | Command (run from repo root) | Bounds | Result (2026-12-18) |
|---|---|---|---|
| Typecheck (lifecycle) | `quint typecheck specs/quint/srs3_code_mode.qnt` | none | Pass |
| Simulation (lifecycle) | `quint run specs/quint/srs3_code_mode.qnt --invariant=all_inv --max-samples=3000 --max-steps=20` | 3000 random traces | No violation |
| Apalache (lifecycle) | `quint verify specs/quint/srs3_code_mode.qnt --invariant=all_inv --max-steps=10` | 10 steps | No violation |
| Typecheck (hardening) | `quint typecheck specs/quint/srs3_hardening.qnt` | none | Pass |
| Simulation (hardening) | `quint run specs/quint/srs3_hardening.qnt --invariant=all_inv --max-samples=5000 --max-steps=25` | 5000 random traces, 25 steps | No violation |
| Apalache (hardening) | `quint verify specs/quint/srs3_hardening.qnt --invariant=all_inv --max-steps=10` | 10 steps (Apalache ran, about 6 s) | No violation |
| Witness test | `quint test specs/quint/srs3_hardening.qnt --match=lateRejectedReachable` | 10000 runs | Pass: a callback after the run ends is reachable and creates no shape |
| Non-vacuity (mutants) | for each guard `G_*` set `val G_x = false` in a scratch copy, then `quint run <copy> --invariant=<inv> --max-samples=5000 --max-steps=25` and `quint verify <copy> --invariant=all_inv --max-steps=10` | same as above | All 8 mutants violate the matching invariant in both simulation and Apalache (table below) |
| Typecheck (orchestration) | `quint typecheck specs/quint/srs3_orchestration.qnt` | none | Pass |
| Simulation (orchestration) | `quint run specs/quint/srs3_orchestration.qnt --invariant=all_inv --max-samples=5000 --max-steps=25` | 5000 random traces, 25 steps, 2 runs, 2 engines, 3 shapes | No violation (18 invariants) |
| Apalache (orchestration) | `quint verify specs/quint/srs3_orchestration.qnt --invariant=all_inv --max-steps=8` | 8 steps (160 s) | No violation. `--max-steps=4` (7 s) and `--max-steps=6` (25 s) also pass. `--max-steps=10` was not completed (stopped after about 6 min), so it is not claimed |
| Witnesses (orchestration) | `quint run specs/quint/srs3_orchestration.qnt --invariant=<w_*> --max-samples=20000 --max-steps=25` for `w_busy`, `w_queuedGranted`, `w_fallback`, `w_unavail`, `w_abortSent`, `w_watchdog`, `w_secondBegin`, `w_rollback2` (`w_rollback3` needed `--max-samples=200000`) | as shown | Every `w_*` invariant is violated, so each state is reachable: Busy after the wait, a queued run granted and finished, fallback to quickjs, no engine available, one SCRIPT_ABORT sent, orphan block closed by the watchdog, orphan block closed by a second begin, rollback of 2 and 3 shapes |
| Non-vacuity (orchestration) | for each guard `G_*` set `val G_x = false` in a scratch copy, then `quint run <copy> --invariant=<inv> --max-samples=5000 --max-steps=25` | same | 17 of 17 mutants violate the matching invariant (table below) |

Mutant results (guard removed, invariant that must break, observed). The unmodified model passes every one of these invariants individually (simulation, 2000 traces, 25 steps).

| Guard removed | Invariant | Observed |
|---|---|---|
| `G_ORDER` (delete globals before keeping private refs) | `refsBeforeDelete` | violation |
| `G_GATE` (script may start before hardening is done) | `hardeningFirst` | violation |
| `G_STICKY` (tripped checker stops throwing) | `noWorkAfterTrip` | violation |
| `G_SYNCCAP` (no sync-time cap) | `syncCapHolds` | violation |
| `G_LATE` (late callback accepted) | `noLateShapes` | violation |
| `G_DENY` (blocked member callable) | `denyListHolds` | violation |
| `G_REVOKE` (proxy not revoked at run end) | `proxyRevoked` | violation |
| `G_REPORT` (rollback failures not reported) | `rollbackSound` | violation |
| `G_OWN` (own is more than what the run's calls made, FR-5.4) | `userLayerKept` | violation |

Orchestration mutants (the unmodified model passes every invariant individually, 5000 traces, 25 steps). Simulation is random: `G_SECOND` was caught in 3 of 4 runs of 5000 traces and in the 50000-trace run; `quint verify --max-steps=9` finds it deterministically (counterexample at state 7). The other mutants were caught in the 5000-trace run.

| Guard removed | Invariant(s) that break | Observed |
|---|---|---|
| `G_MUTEX` (grant while the mutex is held) | `oneRunAtATime` | violation |
| `G_BUSY` (Busy before the full wait) | `busyOnlyAfterWait` | violation |
| `G_RELEASE` (mutex kept when no engine is available) | `endOfRunReleasesMutex`, `oneRunAtATime` | violation |
| `G_PROBE` (engine chosen without an ok probe) | `noFallbackToUnavailable` | violation |
| `G_NOFALL` (explicit preference falls back) | `prefRespected` | violation |
| `G_ORDER` (auto prefers quickjs) | `autoPrefersPlugin` | violation |
| `G_AVAIL` (available computed from the chosen engine only) | `statusAvailable` | violation |
| `G_RECFB` (fallback not recorded) | `fallbackRecorded` | violation |
| `G_ABORT1` (SCRIPT_ABORT may repeat) | `abortAtMostOnce` | violation |
| `G_ABORTPLG` (quickjs engine sends SCRIPT_ABORT) | `abortOnlyPlugin` | violation |
| `G_SECOND` (second begin does not close the first) | `undoBlocksBalanced` | violation (see note) |
| `G_ENDONCE` (SCRIPT_END finishes a block already closed) | `undoBlocksBalanced`, `orphanClosedOnce` | violation |
| `G_WDONCE` (watchdog finishes a block already closed) | `undoBlocksBalanced`, `orphanClosedOnce` | violation |
| `G_ENDCLOSE` (SCRIPT_END does not close the block) | `doneClosesBlock` (and `rollbackAfterClose`) | violation |
| `G_CLOSEFIRST` (rollback deletes before the block is closed) | `rollbackAfterClose` | violation |
| `G_REV` (rollback deletes oldest first) | `rollbackReverse` | violation |
| `G_RBONLY` (rollback without a failed run) | `rollbackOnlyOnFailure` | violation |

`queueConsistent` and `rollbackComplete` hold in the product model but no single guard mutant targets them. FIFO order of the queue is not distinguishable with 2 runs (at most one waiter), so it is not checked.

**Undo beat (FR-5.5):** [`specs/quint/srs3_undo_keep.qnt`](../../../specs/quint/srs3_undo_keep.qnt). Command: `npm run test:formal:srs3-undo` (part of `npm run test:formal`). Bounds: one block, one step a second, the call's end and the plugin's close drawn from 0 to 300 s, 20,000 random traces of 400 steps, seed `0x37`. Result (2027-01-02): `inv_oneStep`, `inv_closes` and `inv_plugin` hold; with no beat (`mut_no_beat`), with no time limit (`mut_no_limit`) and with a beat that goes on after the close (`mut_beats_after_close`) the matching invariant is violated; the three witnesses are reached. Not modelled: several blocks (a unit test has the hung tool), a history that throws, late timers, Penpot's own blocks. **FR-5.6 is not formalized** (a line shown in the panel): unit tests in `src/components/Chat/UndoWarning/__tests__/UndoWarning.test.jsx`.

**Covered requirements:**

- Lifecycle model: FR-1.4 (failure reports completed operations), FR-4.2 (call cap), FR-4.3 and FR-4.5 (timeout and cancel end the script), FR-5.1 and FR-5.2 (one undo block per script, closed on every exit path), FR-7.3 (clean fallback to classic mode), C-5 (created-ID ledger matches created shapes).
- Hardening model: FR-4.7 (private references are kept before dangerous globals are deleted; no script starts until hardening is complete), FR-4.9 and FR-4.14 (sticky checker: once tripped or ended nothing executes, including catch-and-continue; sync-time cap; a late timer/callback after the run ends is rejected and creates no shape outside an undo block), FR-4.13 (blocked members never execute; proxy revoked when the run ends), FR-5.1 and FR-5.2 (undo block open exactly while running), FR-5.3 (after a rollback, the shapes that remain equal the reported `rollbackFailures`; zero failures means no ledger shape remains; rollback only after a failed run), FR-5.4 (`userLayerKept`: a layer that is not the script's own, drawn during the run or older, inside a shape of the script survives the rollback; mutant `G_OWN`, every new layer counts as the script's).
- Acceptance criteria at the logic level: AC-5, AC-6, AC-8, AC-9, AC-11, AC-12, AC-13, AC-15.
- Orchestration model: FR-1.3 (one run at a time, queue, Busy only after the wait, mutex released on every end), FR-6.1 and FR-7.3 (engine selection matrix, no engine without an ok probe, explicit preference never falls back, fallback and availability recorded in the status store), FR-5.1, FR-5.2 and FR-5.3 for engine A (every SCRIPT_BEGIN has exactly one finish, never two open blocks, watchdog and second begin close an orphan once, rollback after the block is closed and newest first, only after a failed run with `onError=rollback`), at most one SCRIPT_ABORT per run (plugin engine only), at the logic level AC-5, AC-6, AC-8, AC-9.


**Not covered (cannot or not yet formalized):** real sandbox isolation and SES behaviour (NFR-1, AC-3, AC-11 and AC-12 inside real Penpot: whether a script can actually recover a deleted global or reach a blocked member by other means); native-call and memory limits (FR-4.14, AC-4); the acorn pre-scan and instrumentation correctness (FR-4.8, FR-4.9 text insertion, AC-17); bundle token checks (FR-4.10, AC-14); `throwValidationErrors` handling (FR-4.12, AC-16); visual rubric and model quality (AC-18, AC-1, AC-2); FR-2, FR-3, FR-6 except FR-6.1, FR-8 and the UI (FR-4.6); FR-4.1, FR-4.4, FR-7.1 and FR-7.2; AC-7, AC-10. These need the adversarial suite inside Penpot, penetration-style tests (NFR-1), build checks and benchmark runs.

**Model notes (bounds):** Lifecycle model: call cap 5 (default is 500), 3 scripts. Hardening model: 2 runs, call cap 3, sync-time cap 2 abstract ticks (stand-in for 1 to 2 s), at most 2 pending timers, 5 `penpot` members of which 3 are blocked, start-up as 3 abstract stages. Counts stand in for sets of shape IDs, so ID identity is abstracted away. A rollback may fail on any subset of shapes (nondeterministic), and failed deletions must be reported. Time is abstract; the model does not show that real timers are unreachable, only that a callback that does fire is rejected.

Orchestration model: 2 runs, 3 shape ids, wait of 2 abstract ticks (stand-in for the 5 s mutex wait), probe cache and probe timeouts not modelled (each selection reads the current probe result, which may flip at any step), a failed SCRIPT_BEGIN is a nondeterministic branch, shape deletion never fails (failures are in the hardening model), the plugin engine's own undo block and its abort timeout path are not modelled, the quickjs run is abstracted to begin, create, end/lost. Not covered there: real timing (watchdog, 5 s wait), FIFO order beyond one waiter, engine invalidation after `EngineUnavailable`.

A passing bounded check is evidence, not proof: it shows no violation within the stated number of steps over the abstract model, not that the implementation matches the model.

## 16. Implementation learnings and decisions log

Running log of facts and decisions that came out of the spike, the verification run and the first work packages. Dates are 2026-12-18.

### 16.1 Repo facts (from the plan review)
- `zod` is already inside the plugin bundle (via `src/plugin/utils.js` → `src/types/shapeTypes`) and runs under SES, so Zod validation can also run in the plugin realm and the tool definitions can be bundled into the plugin with `@/utils/pluginUtils` aliased to an in-realm dispatcher; the tool facade can then be generated from the one registry for both engines.
- The scriptable tool modules import only `zod`, `@/types/*`, `./constants`, `@/utils/pluginUtils`.
- The plugin does not call `fetch` today (FR-4.7 is safe). It calls `penpot.uploadMediaUrl(name, url)` in `src/plugin/mainHandlers.js` (our own image path): that API is denied to scripts (FR-4.13) but remains usable by our tools.
- Dev builds are not minified, so comments survive: `zod` contains `import()` in a comment (`v4/core/json-schema-generator.js`), so `z.toJSONSchema` must stay out of the plugin bundle and the bundle check must also run on dev builds.
- The baseline `dist/plugin.js` was clean of forbidden tokens before the work started (257.7 KB; check limit 400 KB).
- `@testing-library` is not installed: UI components are tested through extracted pure helpers.
- `vite build -c vite.config.plugin.js` empties `dist/`; always build the UI afterwards (`npm run build` does).

### 16.2 Contract details fixed by the first work packages
- `run-script` output gains an optional `fallback: { from, to, reason? }` (engine fallback notice); `engine` holds the engine that actually ran. The conversation UI (WP-1.9) relies on: `success`, `engine`, `result` (or `{ truncated: true, bytes, preview }`), `logs`, `error` (`type`, `message`, `rule`, `line`, `column`, `codeFrame`, `hint`), `createdShapeIds`, `stats` (`durationMs`, `ops`, `createdCount`), `undo` (`grouped`, `rolledBack`, `rollbackFailures`), `saved`.
- Bundle check (WP-1.5): fatal rules `direct-eval`, `import-expression`, `html-comment-open`, `html-comment-close`; warning rules for `fetch(`, `performance.`, `XMLHttpRequest`, `WebSocket`; a Rollup `ses-token-guard` plugin makes watch builds fail fast; `no-eval`/`no-new-func` lint rules apply everywhere except the allow-listed evaluator file; `ImportExpression` is restricted under `src/plugin/**`.

### 16.3 Decisions and defaults in force
1. **Engine B is primary, A is the safe-mode engine**, same `run-script` contract (S2–S8).
2. **Parser/instrumenter runs in the UI iframe** (S23); the plugin receives instrumented source plus a dependency-free guard.
3. **Child `Compartment` evaluator only if the remaining M0 check passes**; otherwise `new Function` with the global deletions of FR-4.7 (note: `Compartment` is deleted at start-up in that fallback, so the choice must be made before the deletion).
4. **Two script surfaces**: B offers the guarded `penpot` Proxy and the tool facade `api.*`; A offers `api.*` only (live Penpot objects cannot cross into QuickJS). Engine swapping per agent only holds for facade scripts.
5. **B's limits are accepted for trusted agents** (no memory cap, native calls not interruptible, tab freezes while synchronous code runs, S17); untrusted agents default to A. Final owner confirmation pending.
6. **Rollback** (FR-5.3) = deleting shapes from the created-ID ledger; the plugin API has no programmatic undo.

### 16.4 Process rules
- The owner's OpenAI key is in the git-ignored `.env` (`APIKEY_OPENAI`). Node-side tests read it through the environment and never print it. **Typing credentials into the plugin settings form in the browser is done by the owner**, not by automation (end-to-end step, plan v2 §13).
- A localhost build requires a second plugin install from `http://localhost:5174/manifest.json`; the account's existing install loads the hosted Vercel build. A failed dynamic `import()` is cached per iframe load, so reopen the plugin to retry.

### 16.5 Still open
- Other Penpot versions and self-hosted instances (source-read only, S24); memory cap for B; whether Penpot's server actually fetches a reachable attacker URL (request observed, not completed); whether a user's own edits during an awaited script end up inside the undo block; Compartment check (plan gate G-C); stack-line quality (gate G-S).

### 16.6 Realm hardening and caps (security suite findings)
Source: the WP-1.10 security suite (`src/security/__tests__/`) and a run of the real plugin bundle in Penpot 2.20.1, where scripts changed shared intrinsics persistently (every later run failed with `runner failure: the script run has ended` until reload) while the Function-constructor chain stayed blocked.
- **Intrinsic freeze (FR-4.7 extension).** `hardenRealm` (`src/plugin/script/hardening.js`) now ends by freezing, with `Object.freeze` and a bounded explicit list, the constructors and prototypes of Object, Function, Array, String, Number, Boolean, Symbol, BigInt, Promise, Map, Set, WeakMap, WeakSet, WeakRef, FinalizationRegistry, Error and all native error subclasses, Date, RegExp, ArrayBuffer, SharedArrayBuffer, DataView, Iterator, the typed arrays and %TypedArray%, the iterator prototypes, the async/generator function intrinsics, and JSON, Math, Reflect, Atomics, Intl; the matching global bindings become non-writable. They stay configurable (SRS-45 FR-1.1): Penpot deletes every name it gave when the plugin is closed, and defining a name anew needs the global object, which no script gets. The override mistake is tamed as in SES "moderate" (inherited members such as `toString`, `constructor`, `name`, `message` become accessors whose setter defines an own property on the instance). Order kept: private refs, deletions, then the freeze (G_ORDER). `penpot` is never touched. Proven on the built bundle in a `node:vm` realm (`hardening.test.js`, `pluginBundle.test.js`, which also replays the whole escape corpus in one realm and checks a normal run afterwards); the Node security suite cannot freeze its own realm, so its INTRINSICS rows stay listed as known gaps there.
- **Caps at call time.** `maxOps` and `maxCreatedShapes` are reserved when an `api.*` call or a penpot create starts (`ledger.beginOp`, `pendingCreates`), on both engines; 10 000 un-awaited `api.createRectangle` with `maxOps` 20 start at most 20 tool calls. The plugin runner now waits (bounded, 2 s, as QuickJS already did) for api calls still in flight before closing the undo block.
- **`throw null` / `throw undefined`** fail with a ScriptError on the plugin engine (failure is tracked apart from the thrown value); QuickJS already did.
- **Error type by identity.** Every host-created error (guard trips, permission/limit errors, ApiError, runner and evaluator errors) is registered at creation (`src/plugin/script/hostErrors.js`; in QuickJS a VM-private WeakMap in the prelude, read through a classifier handle). Only registered errors report their own type; anything else is a ScriptError with `originalName`, whatever its `name`, `code` or `issues`. EngineUnavailable and Aborted can therefore only come from the host.
- **Unhandled rejections.** Promises the host hands to scripts are marked handled, and scripts get a per-run frozen `Promise` subclass whose instances are marked handled, so fire-and-forget rejections and post-run microtask loops do not surface as host unhandled rejections. `api` has a null prototype.
- **Residual risks.** (1) Intrinsics outside the list stay mutable (Penpot-endowed host objects such as console, timers, structuredClone, atob/btoa, the `penpot` object graph) and new globals can still be added to the global object. (2) If the plugin realm shares its intrinsics with Penpot's own application code, the freeze also applies to Penpot; to be confirmed in the real-Penpot run. (3) A rejection of a script's own `async` function is created by the language from the intrinsic Promise and can still surface as an unhandled rejection (console noise; the run result is unaffected). (4) A tool that creates several shapes per call can overshoot `maxCreatedShapes` by that call's extra shapes. (5) QuickJS `MemoryLimit` is still recognised from the error text (a script can make a failure read as MemoryLimit; only the hint changes). (6) Under Node the plugin engine still shares the test realm (FN_CTOR rows).
- **Formal models.** No Quint invariant changed. The runner now matches the models more closely: a failed run is a failed run whatever was thrown (`rollbackSound`), and late api shapes land inside the undo block (`noLateShapes`). `npm run test:formal` passes (3 000 samples × 20 steps for `srs3_code_mode`, 5 000 × 25 for `srs3_hardening` and `srs3_orchestration`; bounded evidence, not proof).

### 16.7 AC-2 benchmark, first live run (2026-12-18)

Harness: `npm run benchmark` (`scripts/benchmarkCodeMode.js`, `src/codeMode/benchmark/`): real AI SDK `ToolLoopAgent` against an in-memory fake Penpot host, three tasks, a classic arm (all 23 scriptable tools) and a code-only arm (`run-script` + `describe-api`). Model gpt-4o-mini, 3 runs per cell, spend about 0.49 USD. Raw numbers are in git-ignored `benchmark-results/`.

| Task | Round trips classic / code | Input tokens ratio | Wall time ratio | Pass classic | Pass code |
|---|---|---|---|---|---|
| pricing-card-grid (31 shapes) | 16.0 / 2.0 (8.0x) | 96.8x | 6.8x | 0/3 | 0/3 |
| mobile-todo-screen | 9.0 / 2.0 (4.5x) | 53.4x | 4.9x | 0/3 | 0/3 |
| icon-grid (41 shapes) | 4.0 / 2.0 (2.0x) | 23.3x | 6.6x | 2/3 | 0/3 |

A smaller gpt-4.1-mini code-arm run (2 runs per task, 0.06 USD) passed 1 of 6.

Reading:
- **Efficiency target (>= 3x round trips, wall time, prompt tokens): met** for two tasks; icon-grid is 2.0x in round trips because the classic arm also finishes in few calls there. Token and wall-time ratios are far above 3x everywhere.
- **Success rate: not equal or better.** With one `run-script` call and no verification step, gpt-4o-mini mostly fails the strict structural checks (labels given as text content but not named `Label n`, children not appended to the board, duplicate boards after a retry). Classic also fails most checks, so the comparison is weak, but code mode is behind on icon-grid. This is model and prompt quality, not engine failure (0 script errors).
- **Finding, classic arm:** with all 23 classic tools OpenAI's Responses API returned an empty "incomplete" response (0 tokens) when `strict` was left unset; the benchmark now sets `strict: false` on tools. The classic tool definitions alone are about 35k tokens per request, which is the main saving of code mode.
- **Not done:** prompt tuning for the success rate (naming rule, verify-then-fix loop, rollback on retry), more runs and a stronger model. AC-2 stays open until the success rate is equal or better.

### 16.8 Changes from the design-run analysis (2026-12-18)

Small fixes taken from the process and agent analyses of the gallery runs (artifact "design experiments and gallery run"):
- **Controlled model errors** (`src/utils/modelErrors.js`): spend limit, quota, auth, rate limit, context window, outage, network and abort are classified, redacted and shown as one actionable sentence; the E2E `agent-run` returns `ok: false` with `errorType`.
- **Token handler** (`tokenHandlers.js`): uses the plugin API 1.7 object signatures `addSet({ name, active })` and `addToken({ type, name, value })` (positional fallback only on `TypeError`); new sets are active unless `activate: false`.
- **Drawer agent:** `executionMode` is now `code` (was `hybrid`), `maxSteps: 40`, `delegates: false`; the "tokens on EVERY shape" rule is replaced, an autonomy rule (never stop after empty boards) is added and the mandatory page inspection is removed.
- **Shared instructions:** delegate only when needed; carry out clear requests completely without asking for confirmation. Leaf agents (`delegates: false`: Drawer, ComponentBuilder, Modifier) no longer get `send-query-to-agent` and `pass-conversation-to-agent`.
- **Code-mode prompt:** look shapes up by name, never paste ids from memory, never re-create a board without checking, and the cheat sheet lists `createShapeFromSvg`, group, clone, shadows and gradients.
- **Agents:** per-agent step limit through `stopWhen: stepCountIs(agent.maxSteps ?? 20)`.
- **Not yet verified live:** the effect of these changes on run time, call count and success rate needs new E2E runs (key budget exhausted). Formal models are unchanged (no lifecycle or hardening behaviour changed).

### 16.9 Code execution for every agent (2026-12-19)

- Every predefined agent other than Drawer (PenpotWizard, WebProjectsDirector, Designer, Planner, ComponentBuilder, Modifier, Illustrator, Prototyper) now has `executionMode: 'hybrid'` (FR-7.2): it keeps all its classic tools and also gets `run-script` and `describe-api`. Drawer stays in `code` mode.
- Default `codeMode` config: engine `auto`, surface `both`, all scriptable tools. Image, RAG, icon and agent tools stay classic calls and never enter scripts (NFR-1, unchanged).
- With no script engine available, each agent falls back to its classic tools with the FR-7.3 notice (unchanged behaviour, now applying to every agent).
- Cost: hybrid adds the code-mode prompt block and two tool schemas to every request of these agents.
- Test: `src/assets/__tests__/agentsCodeTools.test.js` (every agent gets the code tools; hybrid agents keep every classic tool; fallback without an engine).
- Formal verification: no new model needed. Only agent configuration changed; the mode resolution (FR-7.1 to FR-7.3) and the script lifecycle and limits are covered by the existing SRS-3 models, which are unchanged. Not formalized: whether models use scripts well in practice (needs live runs).

### 16.10 Script-engine probe retry (2026-12-19)

- **Problem:** agents are built before the plugin answers the script-engine probe, so they start on the classic tools with the FR-7.3 notice "Code mode is unavailable (no script engine is reachable)". A failed first probe (plugin still loading, 5 s timeout) was never repeated, so the notice and the classic-only toolset stayed until the model changed or the plugin was reopened. Since 16.9 this affected every agent.
- **Change:** `src/codeMode/probeRetry.js` (`createProbeRetry`) repeats a failed probe after 5 s, 15 s, then every 30 s (`PROBE_RETRY_DELAYS_MS`) and stops at the first success. `agentsStore.triggerEngineProbe` uses it, clears the registry's cached failure before each probe, and does not probe while an engine is already available. A success flips `$codeModeStatus.available`, which already re-initialises the agents (code tools in, notice out).
- **Tests:** `src/codeMode/__tests__/probeRetry.test.js` (timing, throw/empty result as failure, no second loop, stop while in flight, and the end-to-end case: first probe fails, second succeeds, the agent gets `run-script` and loses the notice). Mutant (no reschedule): 4 of 7 tests fail.

#### Formal verification (16.10)

- **Model:** `specs/quint/srs3_probe_retry.qnt`. Covers FR-7.3 (fallback while no engine is reachable, and leaving it once one is). Invariants in `all_inv`: one live probe at most, a retry is only scheduled by a running loop and never with a probe in flight, **a running loop always has a probe in flight or a retry scheduled** (`inv_noStuckLoop`, the bug), nothing scheduled after success, stale probes bounded.
- **Commands and results (run 2026-12-19, Quint 0.33.1):**
  - `npm run test:formal:srs3-probe` (typecheck plus `quint run --invariant=all_inv --max-samples=5000 --max-steps=30`): `[ok] No violation found`.
  - `quint verify specs/quint/srs3_probe_retry.qnt --invariant=all_inv --max-steps=12` (Apalache): `[ok] No violation found`.
  - Witness `w_recover` (a failed probe, then available): violated as intended, so recovery is reachable.
  - Mutant `RETRY = false` (the pre-fix code): `all_inv` violated; the trace ends with `running: true, live: 0, timer: false`.
- **Bounds:** 5000 random traces of 30 steps, and exhaustive symbolic check to 12 steps. A bounded check is evidence, not proof.
- **Simplifications / not covered:** delays are abstract (the 5/15/30 s schedule is covered by the vitest fake-timer tests only); plugin readiness flips nondeterministically; the model assumes the engine stays available once it is (agentsStore probes only while unavailable); liveness ("eventually available if the plugin stays ready") is not checked as a temporal property, only reachability through the witness.

### 16.11 A rollback and the user's layers (2027-01-01, part 6.31)

- **Fault (2 of 2 in Penpot):** the run compared the layers of the open page before and after. After `create-variant-set` opened another page, every layer there counted as made by the script, so a rollback deleted a board together with a layer of the user that the script had moved into it, and reported nothing.
- **Found in review:** the same comparison counted a layer drawn during the run as the script's, and `penpot.flatten` of a user's layer put the result in the ledger.
- **Now (`api10/ownShapes.js`):** no comparison of pages. Own is the ledger plus what is inside a shape right after the call that made it. The result of a flatten of anything else is never deleted. Layers that cannot all be read are kept. The QuickJS engine uses the same rule (it had no check at all).
- **Limits:** Penpot ignores a removal on a page that is not open (SRS-10 S-2): the shape is reported as kept. Shapes no call returns are no longer listed as created. A script's own component copy whose layers Penpot replaces (a variant switch, a swap) is kept and named, as is a board that holds a shape from `draw-icon` or a screen tool. `create-variant-set` and `duplicate-component` results are never deleted by themselves, as before. A copy from `place-component` is deleted too (2027-01-01, it stayed 4 of 4 in Penpot): the tool made it, so its id is in the ledger. It is still kept and named when it holds a layer the script did not make (`deletionsAgents.test.js`).
- **Wrappers of the script's own layers** (a mask, a component, convert-to-board) count as the script's, the wrapper only; a layer such a tool only answers with ("already a board") does not. A mask, flattened path, wrapper, duplicated component or variant set left in place is named. **Limits:** the path of `api.flattenShapes` is never counted as the script's, even when all its sources were, so a board of the script that holds it is kept and named. The QuickJS engine cannot tell its own tool calls from another agent's made during the run: what those make counts as made: it is not deleted by itself, but **it is deleted when it sits inside a board of the run** (until part 6.26).
- **Tests:** `src/plugin/script/__tests__/ownShapes.test.js`. The model (`userLayerKept`) treats "content that is not the script's own" as one yes/no value: which calls make which layers, flatten's sources, pages and the QuickJS path are covered by the unit tests only. Not re-tried in real Penpot.
