# SRS-4: Guided AI setup (provider first, then key, then models)

**Document ID:** SRS-4
**Title:** Redesign Settings > AI Settings so that choosing a provider, adding a key and picking models is one guided flow
**Version:** 0.1 (draft)
**Status:** For review
**Last updated:** 2026-12-18

---

## 1. Purpose

Setting up the plugin today means reading two optional key fields, pressing "Check API Keys", then opening three collapsed sections to pick a text, embedding and image model from lists that silently mix OpenAI and OpenRouter. This SRS defines a flow where the user first chooses **where the AI runs** (OpenAI or OpenRouter), enters **one key**, and gets working defaults for text, embeddings and images from that provider. Using a different provider for embeddings or images stays possible, but only as an explicit choice.

## 2. Current state

| Aspect | Today | Evidence |
|---|---|---|
| Entry point | Two key inputs (OpenAI, OpenRouter), both optional | `src/components/LeftSidebar/SettingsForm/SettingsForm.jsx` |
| Key input | `type="text"` (the key is visible) | same, `id="openai-key"`, `id="openrouter-key"` |
| Validation | Manual: **Check API Keys** calls `fetchModels` for each key present | `src/stores/settingsStore.js` (`checkApiKeys`, `fetchModels`) |
| Model lists | Text, image and embedding lists are the union of both providers; each entry has `provider` | `settingsStore.js` (`$availableModels`, `$availableImageModels`, `$availableEmbeddingModels`) |
| Defaults | First model of the merged list; embedding default is `text-embedding-ada-002` whatever the provider | `settingsStore.js` (`models[0].id`, `$selectedEmbeddingModel`) |
| Gate | Agents and Tools tabs disabled until `$isConnected` (a valid key and a selected text model) | `src/components/SettingsPanel/SettingsPanel.jsx`, `settingsStore.js` (`$isConnected`) |
| Help text | Says OpenRouter has "no embeddings", while `fetchModels` loads OpenRouter embedding models | `SettingsForm.jsx`, `settingsStore.js` |
| Model construction | Uses the selected model's `provider` to pick the SDK | `src/utils/modelUtils.js` |

## 3. Scope

### 3.1 In scope
- A three-step setup page: provider, key, models, with a summary state once complete.
- A primary provider, plus optional per-capability overrides for embeddings and images.
- Automatic key checking, masked key input, per-provider model lists, sensible defaults.
- Migration of existing stored settings.
- Unlocking the Agents and Tools tabs on the new completion rule.

### 3.2 Out of scope
- Adding providers other than OpenAI and OpenRouter.
- Changing how models are called (`modelUtils.js`) or how keys are stored (browser local storage).
- Re-embedding the knowledge bases (see Open Question 2).
- Billing, usage or cost display.

## 4. Definitions

| Term | Definition |
|---|---|
| **Primary provider** | The provider chosen in step 1. It serves text models and is the default for embeddings and images. |
| **Capability** | One of text, embeddings, images. |
| **Override** | A capability served by the provider that is not the primary one. |
| **Provider in use** | The primary provider, plus any provider an override points at. |
| **Setup complete** | The condition in FR-6. |

## 5. Functional requirements

### FR-1: Provider first
- **FR-1.1** The page SHALL show only the provider choice (OpenAI or OpenRouter) until a primary provider is chosen. No key field or model field SHALL be shown before that.
- **FR-1.2** Each provider option SHALL state which capabilities it covers (text, embeddings, images) and what one key gives the user.
- **FR-1.3** After a primary provider is chosen, a key field SHALL be shown for that provider only.
- **FR-1.4** Choosing a different primary provider SHALL reset the overrides and clear the model selections of all capabilities. Stored keys SHALL be kept.

### FR-2: Key entry and checking
- **FR-2.1** A key SHALL be checked automatically when it is pasted or when its field loses focus. There SHALL be no "Check API Keys" button.
- **FR-2.2** A key field SHALL show one of: empty, checking, valid, invalid. An invalid key SHALL show an error message directly under its field with a suggested fix.
- **FR-2.3** The key field SHALL be masked, with a control to show it.
- **FR-2.4** Editing a key SHALL discard the models fetched with the old key and the selections that relied on it.

### FR-3: Fetch only what is needed
- **FR-3.1** Model lists SHALL be fetched only for a provider in use whose key is valid.
- **FR-3.2** When a provider stops being in use (FR-1.4, FR-5.3), its fetched lists SHALL be dropped.

### FR-4: Per-provider lists and defaults
- **FR-4.1** The model list for a capability SHALL contain only models of the provider serving that capability.
- **FR-4.2** After the lists are fetched, each capability without a selection SHALL receive a recommended default from its provider (the recommended models are Open Question 1).
- **FR-4.3** Each capability SHALL show its selected model, its provider and a **Change** control.

### FR-5: Overrides
- **FR-5.1** Embeddings and images SHALL be served by the primary provider unless the user opens "Use a different provider for embeddings or images" and picks the other one.
- **FR-5.2** Choosing an override SHALL show the key field for the other provider and clear the selection of that capability.
- **FR-5.3** The user SHALL be able to return a capability to the primary provider.
- **FR-5.4** Text models SHALL always come from the primary provider.

### FR-6: Completion
- **FR-6.1** Setup SHALL be complete when the primary provider's key is valid, a text model is selected, the embedding provider's key is valid, and an embedding model of that provider is selected.
- **FR-6.2** Images SHALL be optional: setup is complete without an image model. The image control SHALL say that image features are off until a model is chosen (Open Question 3).
- **FR-6.3** When setup is complete, the Agents and Tools tabs SHALL unlock and the page SHALL collapse to a summary (provider, three models) with an **Edit** control.
- **FR-6.4** While setup is incomplete, the locked tabs SHALL say why ("Finish AI setup first").

### FR-7: A key that stops working
- **FR-7.1** If a key that was valid is found invalid (rejected, revoked), the selections served by that provider SHALL be cleared, its lists dropped, and setup SHALL no longer count as complete until the key is replaced.

### FR-8: Migration
- **FR-8.1** On first load after the update, the primary provider SHALL be inferred from existing settings: the provider of the selected text model, else the provider whose key is present and validated, else unset.
- **FR-8.2** A stored embedding or image model whose provider differs from the primary provider SHALL be kept as an override only if that provider's key is present and valid; otherwise it SHALL be cleared.
- **FR-8.3** Migration SHALL NOT delete any stored key.

### FR-9: Copy
- **FR-9.1** The help text SHALL be consistent with what the code does (the "OpenRouter has no embeddings" statement SHALL be removed or confirmed, Open Question 4).

## 6. Non-functional requirements

- **NFR-1 Privacy:** Keys SHALL stay in the browser, as today, and the page SHALL say so in one line near the key field.
- **NFR-2 Accessibility:** Provider cards, the show-key control, Change controls and the override disclosure SHALL be keyboard reachable with visible focus. Key status and errors SHALL be announced (`role="status"` / `aria-live`). Text contrast SHALL meet WCAG AA in both themes.
- **NFR-3 Responsiveness:** Key checking SHALL not block the page and SHALL show a checking state within 100 ms of entry.
- **NFR-4 Backwards compatibility:** Existing users with a working setup SHALL still have a working setup after migration, with no action.

## 7. Constraints and risks

| Risk | Mitigation |
|---|---|
| Changing the embedding model may not match the embedded knowledge bases | Open Question 2; warn on change until answered |
| Automatic checking can fire on every keystroke | Check on paste or blur only (FR-2.1) |
| A stale check result for a provider that is no longer in use | FR-3.1: lists are fetched only for providers in use; modeled in §10 |
| Migration picks the wrong primary provider | FR-8.1 order; the user can change it in step 1 |

## 8. Open questions

1. Which model is the recommended default per provider and capability?
2. Are the bundled knowledge bases (`public/*RagToolContents.zip`) tied to one embedding model? If so, changing the embedding model needs a warning, or a re-embedding step.
3. Should setup require an image model, or is "images off" acceptable (FR-6.2)?
4. Does OpenRouter serve embeddings for this key type? The code calls `/embeddings/models`; the current help text says otherwise.
5. Should the text model also be overridable, for example text from OpenRouter and everything else from OpenAI? FR-5.4 says no for now.

## 9. Acceptance criteria

| ID | Criterion | Covers | Status |
|----|-----------|--------|--------|
| **AC-1** | A new user sees only the two provider options; after choosing one, only that provider's key field. | FR-1.1, FR-1.3 | Pending |
| **AC-2** | Pasting a valid key shows "Verified" and fills the three model rows with defaults of that provider, with no extra click. | FR-2.1, FR-4.2 | Pending |
| **AC-3** | The text, embedding and image lists contain only models of the provider shown beside each. | FR-4.1 | Pending |
| **AC-4** | Choosing OpenAI, then overriding images to OpenRouter, asks for the OpenRouter key and shows no OpenRouter model for text or embeddings. | FR-5 | Pending |
| **AC-5** | Switching the primary provider clears all selections and overrides and keeps both stored keys. | FR-1.4 | Pending |
| **AC-6** | A key rejected after being valid clears the models it served and re-locks the tabs. | FR-7.1 | Pending |
| **AC-7** | A user upgraded with OpenRouter-only settings lands on the summary state with OpenRouter selected and no action. | FR-8 | Pending |
| **AC-8** | The key is masked by default; the whole flow works with the keyboard only. | FR-2.3, NFR-2 | Pending |

## 10. Formal verification

Model: [`specs/quint/srs4_ai_setup.qnt`](../../../specs/quint/srs4_ai_setup.qnt) (Quint 0.33.1). It models the state of the flow: the primary provider, the embedding and image providers, per-provider key state (empty, checking, valid, invalid), per-provider "lists fetched" flags and the provider of each selected model. Actions: choose primary, enter key, key result, key invalidated, override embeddings, override images, fetch models, pick a text, embedding or image model. Two providers, so the state space is small.

### 10.1 Requirements covered

| Requirement | Invariant (all in `all_inv`) |
|---|---|
| FR-1.1, FR-1.3, FR-1.4 | `inv_noPrimaryNoState`, `inv_overridesFollowPrimary`; guard on `enterKey` (a key can be entered only once a primary exists and only for a provider in use) |
| FR-2.1, FR-2.2, FR-2.4 | key state machine (`enterKey`, `keyResult`); `inv_selectionNeedsValidKey` |
| FR-3.1, FR-3.2 | `inv_fetchedOnlyUsed`, `inv_fetchedNeedsValidKey` |
| FR-4.1, FR-5.4 | `inv_selectionMatchesProvider` |
| FR-5.1 to FR-5.3 | `overrideEmb`, `overrideImg`, `inv_overridesFollowPrimary`, `inv_selectionMatchesProvider` |
| FR-6.1, FR-6.2 | `inv_completeSound` (complete needs both keys valid and the text and embedding selections on the right providers; images are not required) |
| FR-7.1 | `invalidateKey`, `inv_selectionNeedsValidKey` |

### 10.2 Not covered (not formalized)

FR-2.3 (masking), FR-3's timing and network behavior, FR-4.2 and FR-4.3 (which default is chosen, what the row shows; the model only checks that a pick comes from the right provider), FR-6.3 and FR-6.4 (tab locking and the summary view; only the completion predicate is modeled), FR-8 (migration: needs unit tests on the migration function), FR-9 (copy), NFR-1 to NFR-4 (privacy, accessibility, responsiveness, compatibility), the layout and visual design, and the recommended models (Open Question 1). Automatic checking on paste or blur (FR-2.1) is modeled only as "a key can be in the checking state", not as an event.

### 10.3 Checks (run from the repo root, 2026-12-18)

| Check | Command | Bounds | Result |
|---|---|---|---|
| Typecheck | `quint typecheck specs/quint/srs4_ai_setup.qnt` | none | Pass |
| Simulation | `quint run specs/quint/srs4_ai_setup.qnt --invariant=all_inv --max-samples=5000 --max-steps=25` | 5000 random traces, 25 steps | No violation |
| Apalache | `quint verify specs/quint/srs4_ai_setup.qnt --invariant=all_inv --max-steps=10` | 10 steps, 2 providers (about 9 s) | No violation |
| Witnesses | `quint run specs/quint/srs4_ai_setup.qnt --invariant=<w> --max-samples=20000 --max-steps=25` for `w_complete`, `w_mixedComplete`, `w_allThree` | as shown | Each `w_*` is violated, so each state is reachable: setup complete; complete with embeddings on a different provider than text; complete with an image model selected |
| Non-vacuity (mutants) | for each guard `G_*`, `sed "s/val G_x = true/val G_x = false/"` into a scratch copy, then `quint run <copy> --invariant=<inv> --max-samples=5000 --max-steps=25` and `quint verify <copy> --invariant=<inv> --max-steps=10` | as above | 6 of 6 mutants violate the matching invariant in both simulation and Apalache (table below) |

| Guard removed | Invariant that breaks | Observed |
|---|---|---|
| `G_CLEARSEL` (changing the primary keeps the old selections) | `inv_selectionMatchesProvider` | violation |
| `G_FETCHCLEAR` (lists of providers no longer in use are kept) | `inv_fetchedOnlyUsed` | violation |
| `G_FETCHUSED` (fetch for a provider not in use) | `inv_fetchedOnlyUsed` | violation |
| `G_FILTER` (pick a model from any provider) | `inv_selectionMatchesProvider` | violation |
| `G_INVALIDATE` (an invalid key keeps its selections) | `inv_selectionNeedsValidKey` | violation |
| `G_KEYCLEAR` (editing a key keeps its selections) | `inv_selectionNeedsValidKey` | violation |

A passing bounded check is evidence, not proof. The bounds are those in the table: 10 steps for Apalache, 5000 traces of 25 steps for simulation, two providers.

## 11. Suggested phasing

1. Settings store: primary provider and overrides, per-provider fetching and defaults, migration (FR-3 to FR-8), with unit tests.
2. Setup page: provider cards, key step with automatic checking, model rows, summary state (FR-1, FR-2, FR-4, FR-6).
3. Unlock the tabs on the new rule and fix the copy (FR-6.4, FR-9).
4. Answer the open questions and tune the defaults.
