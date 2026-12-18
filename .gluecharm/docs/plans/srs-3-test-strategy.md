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

1. The owner adds `VITE_E2E_OPENAI_KEY=...` (optionally `VITE_E2E_OPENAI_MODEL=...`, default `gpt-4o-mini`) to the git-ignored `.env`. Use a short-lived, low-budget key.
2. Run `npm run build:e2e`, then `npm run preview:e2e` (serves `dist-e2e` on `http://localhost:5175`). The generated `dist-e2e/manifest.json` sets `host` to that origin; load it in Penpot from `http://localhost:5175/manifest.json`.
3. The key exists only in the git-ignored `dist-e2e` (it is inlined into the UI bundle in mode `e2e`). Normal builds do not contain the seed module or the variables (checked by `src/e2e/__tests__/seedNotInBundle.test.js`).
4. Afterwards delete `dist-e2e` and revoke the key.
