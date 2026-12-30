# SRS-3 Code Mode: test strategy

Four layers. Every acceptance criterion (AC) must be covered by at least one automated layer, or be explicitly marked as manual or not covered. A traceability script (WP-T.1) enforces this.

| Layer | What it proves | Where | Command |
|---|---|---|---|
| **L1 Unit** | One module behaves as specified (guard, prepareScript, guardedPenpot, apiFacade, naming, caps, errorFormat, scriptRunner, scriptCallHelpers, checkPluginBundle) | `src/**/__tests__/*.test.js` | `npx vitest run` |
| **L2 Integration** | Modules work together in one process with a fake Penpot: UI orchestrator -> prepareScript -> in-realm plugin runner -> guarded penpot / facade -> fake penpot, including the adversarial corpus and the undo/rollback ledger; the built `plugin.js` bundle loads and passes the token check; classic tools still dispatch after realm hardening | `src/integration/__tests__/` (WP-1.12) and `facadeBundle.test.js` | `npx vitest run src/integration` and `npm run build` |
| **L3 End to end** | The real thing: real Penpot, real plugin build, real model. (a) manual-script suite inside Penpot (adversarial corpus, undo, deny-list, stack lines), (b) agent builds the to-do mobile mockup (AC-18), with classic-mode control run | browser harness (WP-5.x), results published as a Claude artifact | `npm run build` + Chrome-driven run, see plan v2 section 13 |
| **L4 Formal** | Design-level invariants of the lifecycle and hardening (bounded) | `specs/quint/srs3_code_mode.qnt`, `specs/quint/srs3_hardening.qnt` | commands in SRS-3 section 15 |

A passing bounded formal check is evidence, not proof. Real-sandbox isolation, SES behaviour and native-call limits can only be tested at L3.

## Requirement traceability (target state)

| AC | L1 unit | L2 integration | L3 end to end | L4 formal |
|---|---|---|---|---|
| AC-1 board with >=10 children in one step | scriptRunner | WP-1.12 50-shape script | to-do mockup | |
| AC-2 round trips and time vs classic | | | benchmark WP-3.3 | not covered (performance) |
| AC-3 no fetch/localStorage/document/constructor escape | prepareScript reject rules, guardedPenpot deny-list | WP-1.12 adversarial | in-Penpot suite | hardening: denyListHolds |
| AC-4 infinite loop and memory | guard, prepareScript corpus | WP-1.12 corpus | in-Penpot corpus; memory only on QuickJS | hardening: syncCapHolds, noWorkAfterTrip; memory not covered |
| AC-5 one undo step incl. on throw | scriptRunner | WP-1.12 | manual Ctrl+Z check | lifecycle: undo block invariants |
| AC-6 error with line/column and created ids | errorFormat, scriptRunner | WP-1.12 | in-Penpot | lifecycle |
| AC-7 API generated from registry | apiFacade, naming, toolRegistry | M3 discovery tests | | not covered |
| AC-8 cancel aborts, reports completed ops | runScript abort | WP-1.12 | in-Penpot | lifecycle |
| AC-9 fallback when engine unavailable | selectEngine | WP-1.12 | | lifecycle |
| AC-10 classic mode unchanged | dispatch, toolRegistry, pluginUtils | existing + WP-1.12 classic dispatch after hardening | classic control run | not covered |
| AC-11 globals deleted, not recoverable | hardening tests | WP-1.12 | in-Penpot adversarial | hardening: hardeningFirst, refsBeforeDelete |
| AC-12 deny-list; network creators blocked | guardedPenpot | WP-1.12 | in-Penpot | hardening: denyListHolds |
| AC-13 adversarial corpus ends with structured error | guard, prepareScript | WP-1.12 | in-Penpot | hardening: noWorkAfterTrip, noLateShapes |
| AC-14 build fails on forbidden tokens | checkPluginBundle, facadeBundle | `npm run build` | | not covered |
| AC-15 one Ctrl+Z incl. awaits | scriptRunner | | manual | hardening: undoMatchesRun |
| AC-16 validation flag surfaced and restored | scriptRunner, fakePenpot | WP-1.12 | in-Penpot | not covered |
| AC-17 error positions match source | prepareScript | WP-1.12 | in-Penpot (gate G-S) | not covered |
| AC-18 to-do mockup | | | M5 | not covered |

## Work packages added

- **WP-T.1 Traceability check (Sonnet, EASY):** `scripts/checkTraceability.js` parses AC IDs from SRS-3 section 12 and fails if an AC has no `AC-n` reference in a test file name/describe string, unless listed in an explicit allow-list with reason (manual / not covered). Tests name their AC in `describe`/`it` titles. Add `npm run test:all` = vitest + eslint + build + traceability + `quint typecheck/run` for both models.
- **WP-1.12 Integration suite (Sonnet, escalate to Opus):** in-process fake host, full path, every AC marked L2 above.
- **WP-T.2 Formal re-run gate:** `npm run test:formal` runs quint typecheck, run and verify for both models and fails on any violation; documented in SRS-3 section 15.
- **WP-T.3 In-Penpot suite (L3a):** the adversarial corpus and deny-list checks packaged as a manual-run script with a recorded result table (plan section 10), repeated after each wave that changes plugin code.

## Rules

- Every WP lands with its own L1 tests, green `npx vitest run`, `npx eslint . --quiet`, `npm run build` (includes the bundle check).
- New or changed requirements update the Quint model and SRS section 15 (CLAUDE.md rule), with the command and result recorded.
- L3 spend caps: at most 3 model runs per variant or about 2 USD. The OpenAI key is typed into the plugin settings by the owner, never by automation.

## E2E key seeding

Automated browser runs must never type a key into the settings form. A dev-only build mode seeds it instead.

1. The owner adds the keys to the git-ignored `.env.e2e.local`: `VITE_E2E_OPENAI_KEY`, `VITE_E2E_OPENROUTER_KEY`, or both. Use short-lived, low-budget keys. Optional: `VITE_E2E_PROVIDER` (`openai` or `openrouter`; without it OpenAI if its key is there), `VITE_E2E_MODEL` (every level), `VITE_E2E_OPENAI_MODEL` (default `gpt-4o-mini`), `VITE_E2E_OPENROUTER_MODEL` (without any model OpenRouter keeps the level defaults), `VITE_E2E_DECISION_MODEL` (`luna` or `jev`; Jev needs OpenRouter). The seed turns the Opinion rules (the judge) off.
2. Run `npm run build:e2e`, then `npm run preview:e2e` (serves `dist-e2e` on `http://localhost:5176`; set `PW_E2E_PORT` for both commands to use another port, 5175 is refused). The generated `dist-e2e/manifest.json` sets `host` to that origin; load it in Penpot from `http://localhost:5176/manifest.json`.
3. The keys exist only in the git-ignored `dist-e2e` (they are inlined into the UI bundle in mode `e2e`), and the seed uses them only when the UI is served from `localhost` or `127.0.0.1`. Normal builds do not contain the seed module or the variables (checked by `src/e2e/__tests__/seedNotInBundle.test.js`).
4. Afterwards delete `dist-e2e` and revoke the keys.

## Benchmark (AC-2)

WP-3.3. Measures SRS-3 AC-2 (and FR-6.1, NFR-4): the same drawing tasks run through a real AI SDK `ToolLoopAgent` in two modes, against the in-memory fake Penpot host.

**Command**

```
node scripts/benchmarkCodeMode.js [--tasks a,b] [--modes classic,code] [--runs N] [--model gpt-4o-mini] [--max-steps 25] [--budget-usd 1.5] [--dry-run]
npm run benchmark -- --dry-run
```

- `--dry-run`: scripted offline model (`MockLanguageModelV3`), no network, no key, `.env` is not read. Token counts are synthetic (characters / 4). Use it to test the harness, never to claim AC-2 numbers.
- Live run: the key is read only from `process.env.OPENAI_API_KEY`, else `process.loadEnvFile('.env')` and `process.env.APIKEY_OPENAI`. It is never printed, logged or written; error text goes through `redact()` (keys, bearer tokens, the key itself), request headers and bodies are never kept. A live run is started by the owner, not by automation.
- Defaults: `--runs 1`, `--model gpt-4o-mini`. Output: a table on stdout and `benchmark-results/<timestamp>.json` (git-ignored).

**Arms.** `classic`: the drawer agent's scriptable tools as individual tool calls (drawer system prompt). `code`: the same agent as hybrid, plus `run-script` and `describe-api`, with the production code-mode prompt block (`buildCodeModePrompt`, `agentMode.js`). The tools are the real in-realm tool functions over the fake host (real `dispatchClientQuery`, `scriptRunner`, `runScript`).

**Tasks** (`src/codeMode/benchmark/tasks.js`, each with an automatic checker over the fake page: counts, names, parents, colours, ordering, bounds): `pricing-card-grid` (3 cards, 31 shapes), `mobile-todo-screen` (390x844, header, 6 rows, add button, tab bar, 27 shapes), `icon-grid` (5x4 labelled tiles, 41 shapes).

**Spend guards.** `--max-steps 25` per run (the agent stops, the run is recorded as failed with `hitStepCap`). `--budget-usd 1.5`: cost is estimated from SDK token usage with a price table (gpt-4o-mini 0.15 / 0.60, gpt-4.1-mini 0.40 / 1.60 USD per 1M input / output tokens; unknown models are priced high). The benchmark aborts as soon as the estimate exceeds the budget (exit code 2, `meta.aborted` set, partial results kept). Prices are estimates: check the provider price list before relying on them. The L3 cap of this document (about 2 USD) still applies.

**Metrics per run:** LLM round trips (`steps`), input and output tokens, wall time, tool calls (and per tool), tool errors, script runs and script errors, shapes created, checker pass/fail with the failed checks, error text. Aggregates are medians over runs plus pass rate; the report also prints classic / code ratios.

**Mapping to AC-2.** The AC passes when, over N runs per task, with equal or better pass rate for `code`:

| AC-2 clause | Metric | Target |
|---|---|---|
| fewer LLM round trips | `comparison.stepsRatio` (classic median steps / code median steps) | >= 3 |
| less total wall time | `comparison.wallTimeRatio` | >= 3 (agreed factor, see caveat) |
| less prompt-token usage | `comparison.inputTokensRatio`, `totalTokensRatio` | agreed factor, recorded |
| equal or better success | `classicPassRate` vs `codePassRate` | code >= classic |

Use at least `--runs 3` for a real claim (about 18 runs; the estimated cost is a few tenths of a dollar for gpt-4o-mini, the guard stops at 1.5 USD). Wall time against the fake host contains no Penpot rendering latency, so it understates the classic arm's real cost per call; report it, but treat round trips and tokens as the primary evidence. Status of AC-2 stays "Pending" until a live run is recorded.

**Tests:** `npx vitest run src/codeMode/benchmark` (dry run over all tasks and modes, metric structure, checkers with a scripted perfect and a broken solution, step cap, budget abort, key redaction).

**Formal verification.** Not covered: the benchmark measures model behaviour and cost, which cannot be formalized. The orchestration it exercises is covered by `specs/quint/srs3_orchestration.qnt`. AC-2 is verified only by the live benchmark run above.

**Caveats.** The fake host has no layout engine and does not render; it accepts and remembers extra properties and mints UUID-shaped ids (`benchHost.js`), so checkers cover structure, names, parents, colours and positions, not looks (corner radius is not checked). The agent's tool list is the drawer's scriptable tools, not the full production list (no icon, RAG or agent-delegation tools).
