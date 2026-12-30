# SRS-7: Intelligence levels (choose how smart the AI is, per message)

**Document ID:** SRS-7
**Title:** A small picker in the message box (Ultra, High, Medium, Low) chooses the model for each message, and Settings chooses which model each level uses
**Version:** 0.2 (implemented 2026-12-19)
**Status:** Implemented; Spike S-1 passed 2026-12-30 (§8.1). V-1, V-2 and V-3 passed the same day (§8.2)
**Last updated:** 2026-12-19

---

## 1. Purpose

Before this SRS, every message went to the one text model picked in Settings, by default `gpt-6-luna`, the cheapest model OpenAI has (SRS-4 FR-4.2a). That model works well for quick edits, but not for hard jobs such as planning a whole multi-page design. To use a stronger model, users had to open Settings, change the model, and change it back afterwards.

This SRS adds an **intelligence level** that the user picks for each message from a small dropdown next to the send button: **Ultra, High, Medium, Low**. Each level maps to a model. The defaults follow OpenAI's four GPT-6 tiers: Low uses Luna, Medium uses Terra, High uses Sol and Ultra uses Astra (SRS-4 §8.2 lists these tiers). In Settings, the user can choose a different model for any level.

## 2. Current state (before this SRS)

| Aspect | Today | Evidence |
|---|---|---|
| Text model | One persisted selection, `$selectedLanguageModel` | `src/stores/settingsStore.js` |
| Default | First entry of `DEFAULT_MODELS[provider].text` that is in the list: `gpt-6-luna`, then `gpt-6.1-terra` (OpenAI); `openai/gpt-6-luna` (OpenRouter) | `src/stores/aiSetupLogic.js` (`DEFAULT_MODELS`, `pickDefaultModel`) |
| Model construction | `createModelInstance()` reads `$selectedLanguageModel` | `src/utils/modelUtils.js` |
| Agents | Built once with that model; rebuilt when the selection changes (`modelIdInitialized`) | `src/stores/agentsStore.js` (`initializeAgents`) |
| Sub-agents and handoffs | Use the same agent instances, so the same model | `src/utils/agentUtils.js` (`queryAgent`), `src/stores/conversationActionsStore.js` |
| Title and summary | `createModelInstance()`, so the same model | `conversationActionsStore.js` (`generateConversationSummary`) |
| Gate | `$isConnected`: valid key and a selected text model in the list | `settingsStore.js` |
| Message box | Text area and a send/stop button; no model control | `src/components/Chat/Footer/Footer.jsx` |
| SDK | `ToolLoopAgent.prepareCall` can return a `model` for one call (ai 6.0.350) | `node_modules/ai/dist/index.d.ts` |

## 3. Scope

### 3.1 In scope
- The level picker in the message box (FR-1).
- A model per level in Settings, replacing the single text model setting (FR-2).
- Default models per level and fallbacks when a tier is missing (FR-3).
- Using the chosen model for the whole turn, sub-agents and handoffs included (FR-4).
- The new connection rule and migration of the stored text model (FR-5).

### 3.2 Out of scope
- The image model (unchanged, SRS-4).
- Choosing the level automatically from the message.
- Showing a cost estimate per message.
- Per-agent models (for example, always using Ultra for the planner).

## 4. Definitions

| Term | Meaning |
|---|---|
| **Level** | One of `low`, `medium`, `high`, `ultra`. Labels: Low, Medium, High, Ultra. |
| **Tier** | One of OpenAI's GPT-6 text tiers: Luna, Terra, Sol, Astra, from cheapest to most capable. Each level has a tier: Low = Luna, Medium = Terra, High = Sol, Ultra = Astra. |
| **Text list** | The primary provider's text models, as fetched in SRS-4 (`$availableModels`). |
| **Override** | A model the user picked for a level in Settings. |
| **Level model** | The model a level uses: its override if it is set and in the text list, otherwise its default (FR-3). |
| **Turn** | Everything from one user message until the agents stop (as in SRS-6). |

## 5. Functional requirements

### FR-1: Level picker in the message box
- **FR-1.1** The message box shows a compact dropdown to the left of the send button. Closed, it shows the current level's label (for example "Medium") and a chevron.
- **FR-1.2** The options are listed from most to least capable: Ultra, High, Medium, Low. Each option shows the level's label, a short hint and its level model id, for example "High · Harder tasks, slower · gpt-6.3-sol". Hints: Ultra "Hardest tasks, slowest, highest cost"; High "Harder tasks, slower"; Medium "Most tasks"; Low "Quick edits, fastest, lowest cost".
- **FR-1.3** Every message starts at Low (decision D-1). The selected level applies to the next message the user sends. When that turn ends (answered, stopped or failed), the picker goes back to Low. The level is not stored across reloads.
- **FR-1.4** The picker can be used with the keyboard and a screen reader: its accessible name is "Intelligence level", and arrow keys, Enter and Escape work as in a native select. It fits in the message box at the narrowest plugin panel width (320 px) without pushing the send button off the row.
- **FR-1.5** While a turn runs, the picker is disabled, like the text area.

### FR-2: Models per level in Settings
- **FR-2.1** In Settings > AI settings, the models step replaces the single "Text" model picker with four, labelled Ultra, High, Medium and Low, in that order, under "Text, by intelligence level". Each one is the searchable model picker from SRS-4 and shows the model the level uses now. The setup summary lists the four levels and their models.
- **FR-2.2** Under a level without an override, the note "Default" is shown. Under a level with an override, the button "Use the default (`<default model id>`)" clears it.
- **FR-2.3** Each picker lists only models from the text list. Choosing one stores it as the level's override (`localStorage` key `levelModels`, a map from level to model id).
- **FR-2.4** If a level's override is not in the text list (for example after the list was fetched again), the level uses its default and the note reads: "`<override id>` is no longer available. Using the default." The override is kept, so it applies again if the model comes back. A new key, a failed key check or another primary provider clears all overrides, as SRS-4 FR-1.4 and FR-2.4 clear the selections.
- **FR-2.5** The image model setting does not change.

### FR-3: Default model per level
- **FR-3.1** The default for a level is the newest model in the text list of the level's tier. A model is of tier `t` when its id matches `^gpt-<version>-<t>$` (OpenAI) or `^openai/gpt-<version>-<t>$` (OpenRouter), where `<version>` is digits with an optional `.digits` (for example `6`, `6.1`, `6.3`). The newest is the highest version. Expected today (to confirm in Spike S-1): Low `gpt-6-luna`, Medium `gpt-6.1-terra`, High the newest Sol, Ultra the newest Astra.
- **FR-3.2** If the list has no model of the level's tier, the default is the newest model of the nearest lower tier that has one. If there is none, it is the nearest higher tier. If the list has no tier model at all, it is the cheapest priced model on OpenRouter (without `:batch` variants) and the first model of the list on OpenAI (newest first), as SRS-4 FR-4.2b did.
- **FR-3.3** The level model is the override if it is set and in the text list, otherwise the default.
- **FR-3.4** One pure function, `resolveLevelModel(provider, list, overrides, level)`, in `src/stores/aiSetupLogic.js`, implements FR-3.1 to FR-3.3. `DEFAULT_MODELS.*.text` and `pickDefaultModel(..., 'text', ...)` are replaced by it.

### FR-4: The chosen model runs the whole turn
- **FR-4.1** When the user sends a message, the level model of the selected level is resolved once. The user-facing agent uses it for every step of the turn.
- **FR-4.2** Sub-agents called through `send-query-to-agent` and agents that receive the conversation through `pass-conversation-to-agent` in the same turn use the same model. The model id travels with the delegation chain in `experimental_context` (`{ delegationChain, modelId }`, SRS-6 FR-2).
- **FR-4.3** Changes to the picker or to Settings during a turn apply from the next user message.
- **FR-4.4** Each user message stores the level and the model id it was sent with (`level`, `modelId` on the message). They are not shown in the chat in this version (D-3).
- **FR-4.5** Conversation titles and summaries use the Low level model.

### FR-5: Connection and migration
- **FR-5.1** `$isConnected` is true when the primary key is valid and the text list is not empty. Every level then has a level model (FR-3.2).
- **FR-5.2** On first load after this change, a stored `selectedLanguageModel` that is in the text list and is not the SRS-4 default (`gpt-6-luna`, `openai/gpt-6-luna`) becomes the Low override, so a user who chose a model keeps it at the starting level. Then `selectedLanguageModel` is removed. Keys and the image model are not touched. Existing overrides are never replaced.
- **FR-5.3** `createModelInstance(modelId)` takes the model id to build. It no longer reads a selection.

## 6. Non-functional requirements

- **NFR-1 No rebuild per message.** Each agent keeps one `ToolLoopAgent`. Its `prepareCall` returns the model for `experimental_context.modelId`, and model instances are cached per id. Changing the level or a level model does not rebuild the agents.
- **NFR-2 Cost is visible.** The picker shows the model id of every level, and the hints name the cost of Ultra and High.
- **NFR-3 Compatibility.** Agent prompts, tools and the image model are unchanged. A user who never opens the picker gets Low, which is the previous default model (`gpt-6-luna`), so cost does not change.
- **NFR-4 Response time.** Opening the picker or switching levels adds no network request.

## 7. Constraints and risks

| ID | Risk | Mitigation |
|---|---|---|
| R-1 | The Sol and Astra ids are not confirmed with a real key; the tier pattern may not match them (for example, dated snapshots) | Spike S-1; FR-3.2 falls back to the nearest tier, and Settings shows which model each level uses |
| R-2 | Choosing the model in `prepareCall` relies on ai 6.0.x passing `experimental_context` to `prepareCall` and honouring the returned `model` | Integration test with the real `ToolLoopAgent` and two mock models (AC-2) |
| R-3 | Ultra stays selected after a hard task, so later quick messages cost more than needed | Resolved: the picker goes back to Low after every turn (FR-1.3, D-2) |
| R-5 | A tier may not support tool calling on a provider | SRS-4's OpenRouter filter already requires `tools`; Spike S-1 runs one tool-calling turn per tier |

## 8. Decisions, spikes and checks

| ID | Decision | Date |
|---|---|---|
| D-1 | Every message starts at Low ("default always low", product owner) | 2026-12-19 |
| D-2 | The level is chosen per message: after each turn the picker goes back to Low (follows from D-1 and "select per each ask") | 2026-12-19 |
| D-3 | The level used is stored on each user message but not shown in the chat | 2026-12-19 |

### 8.1 Spike S-1: confirm the tier ids

**Question.** Which ids does FR-3.1 pick for each tier, on OpenAI and on OpenRouter, with a real key?

**Steps:**
1. Fetch the text list with a real OpenAI key and a real OpenRouter key.
2. Run the FR-3.1 pattern on each list and record the id picked per tier.
3. Run one tool-calling agent turn with each picked id.
4. If a tier has no match, record the ids that exist for it and change the pattern.

**Exit:** a table of provider, tier, id and date checked in this section, and a passing tool-calling turn per id. **Updates:** FR-3.1, AC-4.

**Status:** run 2026-12-30 with real keys, outside Penpot. **Pass:** FR-3.1 finds a model for every tier, and one tool-calling turn passed with each of the 8 ids (1.1 to 6.3 s). No fallback is needed.

| Tier | OpenAI (95 ids) | OpenRouter (460 ids) |
|---|---|---|
| Low | `gpt-6-luna` | `openai/gpt-6-luna` |
| Medium | `gpt-6.1-terra` | `openai/gpt-6.1-terra` |
| High | `gpt-6.2-sol` | `openai/gpt-6.2-sol` |
| Ultra | `gpt-6.3-astra` | `openai/gpt-6.3-astra` |

Ids with an ending, such as `-pro`, `-healthcare` and `:batch`, are in the lists and are rightly not picked.

### 8.2 Checks to do in Penpot

| ID | Check | Status |
|---|---|---|
| V-1 | The picker fits next to the send button at the narrowest panel width, opens, and shows four options with model ids | **Pass** (2026-12-30, build 16:20:07Z of `93ccae0`). At 320 px the picker is 59 x 38 px beside the send button; four options with model ids. The open native list itself does not show in a screenshot |
| V-2 | A message sent at High: the request goes to the High model (network panel); after the answer the picker shows Low | **Pass, 1 run** (2026-12-30, build 17:23:20Z of `c9e1867`, default models). The request went to `gpt-6.2-sol`, the picker was disabled during the turn and showed Low after it |
| V-3 | Settings: change Ultra's model, use "Use the default", and check the summary lists the four levels | **Pass** (2026-12-30), by keyboard: "Use the default (gpt-6.3-astra)" works and the summary lists Ultra, High, Medium and Low, then Images and Decisions |

## 9. Acceptance criteria

| ID | Criterion | Covers | Status |
|---|---|---|---|
| **AC-1** | The picker shows Ultra, High, Medium, Low in that order with hints and model ids, starts at Low, goes back to Low after each turn (also a failed one), is disabled during a turn, and is a native select named "Intelligence level". | FR-1 | Met (`LevelPicker.test.jsx`, `settingsStore.levels.test.js`, `srs7.turn.test.js`); layout in Penpot: V-1 |
| **AC-2** | With mock models, one agent instance runs a call on High's model and the next on Low's; without a model in the call it uses the turn's model, then the picker's (integration test with the real `ToolLoopAgent`). | FR-4.1, NFR-1, R-2 | Met (`srs7.levels.integration.test.js`) |
| **AC-3** | In one turn, a sub-agent and a handoff target use the model captured at send, even when the picker or Settings change during the turn. | FR-4.2, FR-4.3 | Met (`srs7.levels.integration.test.js` with the real `send-query-to-agent`, which fails if the model is not forwarded; `srs7.turn.test.js` for the handoff) |
| **AC-4** | `resolveLevelModel` unit tests: all tiers present; each tier missing; no tier at all; several versions of one tier (newest wins); OpenRouter `openai/` prefix; override in and out of the list. | FR-3 | Met (`levels.test.js`); real ids: Spike S-1 |
| **AC-5** | The store keeps and uses an override, "" goes back to the default, models outside the list are refused, a missing override is kept but ignored, and a new key or provider clears the overrides. | FR-2 | Met for the store (`settingsStore.levels.test.js`); the Settings screen: V-3 |
| **AC-6** | Migration: a non-default stored model becomes the Low override; the default or a model not in the list gives no override; existing overrides are kept; `selectedLanguageModel` is removed; keys are kept. | FR-5.2 | Met (`levels.test.js`, `settingsStore.levels.test.js`) |
| **AC-7** | The Quint model's `all_inv` holds, each guard is shown to be needed, and a model-based test runs the real code against the same invariants. | FR-1.3, FR-1.5, FR-2.3, FR-3, FR-4 | Met (§10) |

## 10. Formal verification

Model: [`specs/quint/srs7_intelligence_levels.qnt`](../../../specs/quint/srs7_intelligence_levels.qnt) (Quint 0.33.1). State: the text list (any non-empty subset of five models: the four tiers and one other model), the per-level overrides, the picker's level (starting at Low), and the running turn (the model captured at send and the models used by the calls running in it). Actions: fetch the list again, set or clear an override, pick a level, send a message, a sub-call (delegation or handoff), finish the turn (which puts the picker back to Low). The list can change and Settings can be edited during a turn. The model-based test (§10.4) runs the same actions on the code.

### 10.1 Requirements covered

| Requirement | Invariant (all in `all_inv`) | Guard |
|---|---|---|
| FR-3.1, FR-3.3, FR-5.1 | `inv_resolvedInCatalog`: every level resolves to a model in the list | `G_FALLBACK`, `G_VALID` |
| FR-3.1 | `inv_defaultExact`: with no override, a level whose tier is in the list gets that tier | `G_NEAREST` |
| FR-3.2 | `inv_defaultMonotone`: defaults never get less capable as the level goes up | (definition of the fallback) |
| FR-4.1, FR-4.2, FR-4.3 | `inv_turnUsesOneModel`: every call in a turn uses the model captured at send | `G_CAPTURE` |
| FR-1.5 | `inv_pickerMatchesTurn`: during a turn the picker shows the level the turn uses | `G_LOCK` |
| FR-1.3 | `inv_lowUnlessChosen`: between turns the picker is at Low unless the user picked a level since the last turn | `G_RESET` |

### 10.2 Not covered (not formalized)

- FR-1.1, FR-1.2, FR-1.4, FR-2.1, FR-2.2, FR-2.4 (layout, labels, hints, notice, keyboard and screen reader): visual and interaction requirements, checked by component tests (AC-1, AC-5) and by hand in Penpot.
- FR-2.3 storage (`localStorage`): unit tests.
- FR-3.1 id matching and "newest version" ordering: the model treats each tier as one model; the pattern and version ordering are unit-tested (AC-4) and confirmed by Spike S-1.
- FR-4.4 (level and model id stored on the message): unit test (`srs7.turn.test.js`). FR-4.5 (titles use Low): reviewed only, no automated test.
- FR-5.2 migration and FR-5.3: unit tests (AC-6).
- NFR-1 (no rebuild), NFR-2, NFR-4, and the SDK plumbing of R-2: integration test (AC-2).
- Providers, keys, the image model, message text, abort and cancel are not modelled.

### 10.3 Checks (run from the repo root, 2026-12-19, on the version 0.2 model)

| Check | Command | Bounds | Result |
|---|---|---|---|
| Typecheck | `quint typecheck specs/quint/srs7_intelligence_levels.qnt` | none | Pass |
| Simulation | `quint run specs/quint/srs7_intelligence_levels.qnt --invariant=all_inv --max-samples=5000 --max-steps=25` (also `npm run test:formal:srs7`, part of `npm run test:formal`) | 5000 traces, 25 steps | No violation |
| Apalache | `quint verify specs/quint/srs7_intelligence_levels.qnt --invariant=all_inv --max-steps=10` | 10 steps, 5 models, 4 levels (about 6 s) | No violation |
| Witnesses | `quint run ... --invariant=<w> --max-samples=20000 --max-steps=25` for `w_fallbackUsed`, `w_staleOverride`, `w_settingsChangedMidTurn`, `w_ultraTurn` | as shown | Each is violated, so each state is reachable: a level falls back to another tier; an override is no longer in the list; Settings changed during a turn; a whole turn ran on Ultra |
| Non-vacuity (mutants) | `sed "s/val G_x = true/val G_x = false/"` into a scratch copy, then `quint run <copy> --invariant=<inv> --max-samples=5000 --max-steps=25` and `quint verify <copy> --invariant=<inv> --max-steps=10` | as above | See table |
| Model-based test | `npx vitest run src/stores/__tests__/srs7.model.test.js` | 1000 random sequences of 30 steps, 5 models, seeds 7 to 1006 | Pass; fallbacks and mid-turn Settings changes reached. With `resolveLevelModel` changed to trust any override, the test fails |

| Guard(s) removed | Invariant | Simulation | Apalache |
|---|---|---|---|
| `G_CAPTURE` | `inv_turnUsesOneModel` | violation | violation |
| `G_LOCK` | `inv_pickerMatchesTurn` | violation | violation |
| `G_FALLBACK` | `inv_resolvedInCatalog` | violation | violation |
| `G_NEAREST` | `inv_defaultExact` | violation | violation |
| `G_RESET` | `inv_lowUnlessChosen` | violation | violation |
| `G_VALID` alone | `inv_resolvedInCatalog` | no violation | no violation |
| `G_VALID` + `G_FALLBACK` | `inv_resolvedInCatalog` | violation | violation |

The `G_VALID` row is expected: an override is checked when it is set (FR-2.3) and again when it is used (FR-3.3). The second check alone is enough because the list can change after an override is set. The first check stays for the Settings select.

`G_NEAREST` was first expected to break `inv_defaultMonotone`, but it did not. With the guard off, the fallback takes the lowest tier at or below the level, so every level gets the same tier. That is monotone, but wrong when the level's own tier is present, and `inv_defaultExact` catches it.

A passing bounded check is evidence, not proof. The bounds are those in the table: 10 steps for Apalache, 5000 traces of 25 steps for simulation, 5 models and 4 levels; the model-based test is 1000 sequences of 30 steps.

### 10.4 Code and model

`src/stores/__tests__/srs7.model.test.js` runs the model's actions on the real settings store, `aiSetupLogic`, the turn model store and `agentsStore.modelIdForCall`, and checks the model's invariants after every step. `G_LOCK` is a UI guard (the picker is disabled during a turn); the test applies it as the UI does, and `LevelPicker.test.jsx` checks the UI side.

## 11. Implementation notes (version 0.2, 2026-12-19)

| Requirement | Where |
|---|---|
| FR-1 picker | `src/components/Chat/Footer/LevelPicker.jsx` (native select over a compact label), styles in `Footer.module.css` |
| FR-1.3 level state | `settingsStore.js`: `$intelligenceLevel` (not persisted), `setIntelligenceLevel`, `resetIntelligenceLevel` |
| FR-2 Settings | `SettingsForm.jsx` (`LevelModelRows`, summary); store: `$levelModels`, `$levelModelIds`, `setLevelModel` |
| FR-3 resolution | `aiSetupLogic.js`: `LEVELS`, `LEVEL_INFO`, `TIERS`, `newestTierModel`, `defaultModelForLevel`, `resolveLevelModel`, `resolveAllLevels`; `DEFAULT_MODELS` keeps images only |
| FR-4.1, FR-4.4, FR-4.5 turn | `conversationActionsStore.js`: `addMessageAndStreamResponse` captures `{ level, modelId }`, sets the turn model, and resets both in `finally`; `streamTurn` carries the turn through handoffs; titles use `getLevelModelId('low')` |
| FR-4.2 sub-agents | `streamingMessageStore.js` (`getTurnModelId`); `agentsTools.js` and `agentUtils.js` pass `modelId` in `experimental_context` |
| NFR-1 one instance | `agentsStore.js`: `createAgentInstance` (`prepareCall` returns the model of `modelIdForCall`); agents are built once; `modelUtils.js` caches instances per provider, key and id |
| FR-5 | `$isConnected` no longer needs a selected model; `migrateTextModelToLevels` (FR-5.2) runs on load; `$selectedLanguageModel` is gone |
| Other callers | `previewTools.js` reads the turn's model to know whether it reads images; the E2E seed sets all four levels to the E2E model |

`npm run test:formal:srs7` runs the Quint typecheck and simulation and is part of `npm run test:formal`.
