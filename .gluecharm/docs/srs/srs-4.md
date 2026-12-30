# SRS-4: Guided AI setup (provider first, then key, then models)

**Document ID:** SRS-4
**Title:** Redesign Settings > AI Settings so that choosing a provider, adding a key and picking models is one guided flow
**Version:** 0.6 (implemented 2026-12-18; S-2 and S-3 closed 2026-12-30; AC-12 checked in Penpot 2026-12-30)
**Status:** Implemented; the key checks in §8 are done
**Last updated:** 2026-12-18

---

## 1. Purpose

Setting up the plugin today means reading two optional key fields, pressing "Check API Keys", then opening three collapsed sections to pick a text, embedding and image model from lists that silently mix OpenAI and OpenRouter. This SRS defines a flow where the user first chooses **where the AI runs** (OpenAI or OpenRouter), enters **one key**, and gets working defaults for text and images from that provider. Using a different provider for images stays possible, but only as an explicit choice. The embedding setting is removed: the knowledge bases do not use it (Spike S-1, decision D-1).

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
| Embedding setting | Stored and shown, but read by no code at run time: the RAG tools use Orama's in-browser model (Spike S-1) | `src/assets/tools/ragTools.js`, `src/utils/ragUtils.js` |
| Model construction | Uses the selected model's `provider` to pick the SDK | `src/utils/modelUtils.js` |

## 3. Scope

### 3.1 In scope
- A three-step setup page: provider, key, models, with a summary state once complete.
- A primary provider, plus an optional override for images.
- Removing the embedding setting from the page and the settings store (D-1).
- Deleting the unused `public/iconsRagToolContents.zip` (D-2).
- Automatic key checking, masked key input, per-provider model lists, sensible defaults.
- Migration of existing stored settings.
- Unlocking the Agents and Tools tabs on the new completion rule.

### 3.2 Out of scope
- Adding providers other than OpenAI and OpenRouter.
- Changing how models are called (`modelUtils.js`) or how keys are stored (browser local storage).
- Re-embedding the knowledge bases: they use Orama's in-browser model and need no user setting (§8.1).
- The unused code path in `ragUtils.js` that calls a provider for query vectors (`getQueryEmbedding`): kept as it is.
- Billing, usage or cost display.

## 4. Definitions

| Term | Definition |
|---|---|
| **Primary provider** | The provider chosen in step 1. It serves text models and is the default for images. |
| **Capability** | One of text, images. |
| **Override** | A capability served by the provider that is not the primary one. |
| **Provider in use** | The primary provider, plus any provider an override points at. |
| **Setup complete** | The condition in FR-6. |

## 5. Functional requirements

### FR-1: Provider first
- **FR-1.1** The page SHALL show only the provider choice (OpenAI or OpenRouter) until a primary provider is chosen. No key field or model field SHALL be shown before that.
- **FR-1.2** Each provider option SHALL state which capabilities it covers (text, images) and what one key gives the user.
- **FR-1.3** After a primary provider is chosen, a key field SHALL be shown for that provider only.
- **FR-1.4** Choosing a different primary provider SHALL reset the image override and clear the model selections of all capabilities. Stored keys SHALL be kept.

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
- **FR-4.2** After the lists are fetched, each capability without a selection SHALL receive a recommended default from its provider. The rule (decided 2026-12-18): **the cheapest model of the latest generation** that the provider offers for that capability.
- **FR-4.2a** The defaults SHALL come from a small table kept in code, one entry per provider and capability, chosen by the FR-4.2 rule and checked against the provider's price page whenever the table is updated. OpenAI's `/v1/models` returns no prices or generations, so the rule cannot be computed at run time for OpenAI.
- **FR-4.2b** If the table's model is missing from the fetched list (retired, or not available to this key), the default SHALL fall back to the cheapest model of that capability in the fetched list. For OpenRouter this uses the `pricing` field of `/api/v1/models`. For OpenAI, which has no prices, it uses the first model of the newest family in the table's fallback order.
- **FR-4.3** Each capability SHALL show its selected model, its provider and a **Change** control.

### FR-5: Overrides
- **FR-5.1** Images SHALL be served by the primary provider unless the user opens "Use a different provider for images" and picks the other one.
- **FR-5.2** Choosing the override SHALL show the key field for the other provider and clear the image selection.
- **FR-5.3** The user SHALL be able to return images to the primary provider.
- **FR-5.4** Text models SHALL always come from the primary provider.

### FR-6: Completion
- **FR-6.1** Setup SHALL be complete when the primary provider's key is valid and a text model of that provider is selected.
- **FR-6.2** Images SHALL be optional (decided 2026-12-18, D-3): setup is complete without an image model. The image row SHALL say that image generation is off until a model is chosen. With no image model, the `generate-image` tool keeps returning its current failure, "Selected image model not found. Configure an image model in settings." (§8.3).
- **FR-6.3** When setup is complete, the Agents and Tools tabs SHALL unlock and the page SHALL collapse to a summary (provider, text model, image model or "off") with an **Edit** control.
- **FR-6.4** While setup is incomplete, the locked tabs SHALL say why ("Finish AI setup first").

### FR-7: A key that stops working
- **FR-7.1** If a key that was valid is found invalid (rejected, revoked), the selections served by that provider SHALL be cleared, its lists dropped, and setup SHALL no longer count as complete until the key is replaced.

### FR-8: Migration
- **FR-8.1** On first load after the update, the primary provider SHALL be inferred from existing settings: the provider of the selected text model, else the provider whose key is present and validated, else unset.
- **FR-8.2** A stored image model whose provider differs from the primary provider SHALL be kept as an override only if that provider's key is present and valid; otherwise it SHALL be cleared.
- **FR-8.3** Migration SHALL NOT delete any stored key.
- **FR-8.4** Migration SHALL remove the stored embedding settings (`selectedEmbeddingModel`, `availableEmbeddingModels`) from local storage.

### FR-9: Copy
- **FR-9.1** The help text SHALL match what the code does. The statement that OpenRouter has no embeddings is wrong (§8.4) and SHALL be removed with the embedding setting.

### FR-10: Remove the embedding setting (D-1)
- **FR-10.1** The page SHALL NOT show an embedding model control.
- **FR-10.2** `fetchModels` SHALL NOT fetch embedding model lists (OpenAI's embedding split and OpenRouter's `/embeddings/models` call), and the settings store SHALL drop `$selectedEmbeddingModel` and `$availableEmbeddingModels`.
- **FR-10.3** The RAG tools SHALL keep working with no API key, as they do today (§8.1).

### FR-11: Remove the unused icons knowledge base (D-2)
- **FR-11.1** `public/iconsRagToolContents.zip` SHALL be deleted, and the README SHALL say that icons are searched through `iconsToolCatalog.json` and `public/icon-lists/`.

## 6. Non-functional requirements

- **NFR-1 Privacy:** Keys SHALL stay in the browser, as today, and the page SHALL say so in one line near the key field. The first RAG search downloads the Universal Sentence Encoder Lite model from `tfhub.dev` and `storage.googleapis.com` (§8.1); no user text is sent there, and this SRS does not change it.
- **NFR-2 Accessibility:** Provider cards, the show-key control, Change controls and the override disclosure SHALL be keyboard reachable with visible focus. Key status and errors SHALL be announced (`role="status"` / `aria-live`). Text contrast SHALL meet WCAG AA in both themes.
- **NFR-3 Responsiveness:** Key checking SHALL not block the page and SHALL show a checking state within 100 ms of entry.
- **NFR-4 Backwards compatibility:** Existing users with a working setup SHALL still have a working setup after migration, with no action.

## 7. Constraints and risks

| Risk | Mitigation |
|---|---|
| The RAG search needs the encoder hosts (`tfhub.dev`, `storage.googleapis.com`) to be reachable | Existing behavior, not changed here; the RAG tools already return a failure message when loading fails |
| Automatic checking can fire on every keystroke | Check on paste or blur only (FR-2.1) |
| A stale check result for a provider that is no longer in use | FR-3.1: lists are fetched only for providers in use; modeled in §10 |
| Migration picks the wrong primary provider | FR-8.1 order; the user can change it in step 1 |

## 8. Open questions

Each open question has a spike that resolves it. The spikes are time-boxed; each one ends by recording its outcome in its section and updating the requirements it names.

| # | Question | Spike | Status |
|---|---|---|---|
| 1 | Which model is the default per provider and capability? | Rule **decided 2026-12-18**: the cheapest model of the latest generation (FR-4.2). The model IDs come from **S-2** (§8.2) | Checked with real keys 2026-12-30 |
| 2 | Are the bundled knowledge bases tied to one embedding model? | **S-1** (§8.1) | **Closed: no.** D-1 and D-2 taken |
| 3 | Should setup require an image model, or is "images off" acceptable (FR-6.2)? | **S-3** (§8.3) | **Decided: optional** (D-3). Transcript recorded 2026-12-30 |
| 4 | Does OpenRouter serve embeddings for a normal key? | **S-4** (§8.4) | **Closed: yes**, and not needed after D-1 |
| 5 | Should the text model also be overridable (FR-5.4)? | **S-5** (§8.5) | **Closed: no.** FR-5.4 stands |

**Decisions (taken by the product owner, 2026-12-18):**
- **D-1** (S-1): embeddings are removed from the setup flow. Applied to FR-1.2, FR-1.4, FR-5, FR-6, FR-8, FR-10 and the Quint model (§10).
- **D-2** (S-1): `public/iconsRagToolContents.zip` is deleted and the README fixed (FR-11; done in the same change as this version).
- **D-3** (S-3): images are optional (FR-6.2).

**Steps that needed an API key** (run 2026-12-30, see §8.2 and §8.3): S-2 step 2 (IDs appear for a real key) and step 3 (one tool-calling agent turn per text default), and S-3 step 1 (Illustrator transcript with no image model). S-4 step 2 is no longer needed after D-1.

Order: S-1 first (it can remove embeddings from the setup and make S-4 unnecessary), then S-2 and S-3, then S-4 if still needed, then S-5.

### 8.1 Spike S-1: do the knowledge bases depend on the user's embedding model?

**Question.** If the user changes the embedding model (or its provider), do the bundled knowledge bases stop working, so the UI needs a warning or a re-embedding step?

**Early findings (2026-12-18, from reading the code and decoding the files):**

| Fact | Evidence |
|---|---|
| Both RAG tools search with `embeddingModel: 'orama'`, which is Orama's hybrid search (full text plus vectors). The query vector is made in the browser by `@orama/plugin-embeddings`. | `src/assets/tools/ragTools.js` (two calls), `src/utils/ragUtils.js` (`searchOramaDb`, `initializeOramaDb`) |
| `@orama/plugin-embeddings` uses TensorFlow.js Universal Sentence Encoder, which outputs 512-dimension vectors. | `node_modules/@orama/plugin-embeddings/package.json` (dependency `@tensorflow-models/universal-sentence-encoder`) |
| `penpotRagToolContents.zip` (525 docs) and `designRagToolContents.zip` (218 docs) store 512-dimension vectors. | decoded with gunzip, hex and msgpack, then the length of `embedding` on 200 docs each |
| `iconsRagToolContents.zip` (11 docs) stores 3072-dimension vectors, the size of OpenAI `text-embedding-3-large`. No tool loads this file. | same decoding; `grep RagToolContents src` finds only the two files above |
| `$selectedEmbeddingModel` is read nowhere outside the settings store and form. The code path that calls OpenAI or OpenRouter for a query vector (`getQueryEmbedding`) is reached only when `embeddingModel !== 'orama'`, and no caller does that. | `grep selectedEmbeddingModel src`; `src/utils/ragUtils.js` |

**Early answer.** No: the knowledge bases in use are tied to Orama's local model, not to the user's embedding model. Today the embedding setting has no effect at run time.

**Remaining steps (spike is open until these are done):**
1. In the running plugin with no API key, call both RAG tools and confirm they return results. This proves that no provider call is needed.
2. Find out how the three files were built (no build script is in the repo). Confirm the model behind the 512-dimension vectors and the one behind the icons file.
3. Decide what the icons file is for. Either wire it to a tool (it would then need OpenAI `text-embedding-3-large` query vectors, so the embedding provider matters) or remove it.
4. Record the outcome here and update the requirements.

**Effect on this SRS (applied in version 0.5).** Embeddings are not part of the setup: FR-6.1 has no embedding condition, the embedding control is removed (FR-10), the provider cards no longer list embeddings (FR-1.2), and the Quint model no longer has `embP`/`selE` (§10).

**Results (2026-12-18):**
1. **No key needed: confirmed.** In a dev build (`vite` on a local port) with no OpenAI or OpenRouter key stored, both RAG tools were called with "how to create a flex layout board with components". `penpot-user-guide-rag` returned 10 sections (top: help.penpot.app flexible-layouts, score 0.500) and `design-styles-rag` returned 6 (top: `ai-driven-design:layout`, 0.893), in about 10 s on a cold start. The only network calls were the two `.zip` files and the Universal Sentence Encoder Lite model from `tfhub.dev` and `storage.googleapis.com`. No call went to OpenAI or OpenRouter.
2. **How the files were built: found.** The generator lived in `ragGenerator/` until commit `cebbd1b` (2026-02-17) removed it; the README points to the external `orama-persistence-generator` repository. In the last version (`git show cebbd1b~1:ragGenerator/...`): the v1 service (`embeddings-service.js`, `EMBEDDING_MODEL = 'orama'`) builds `penpotRagToolContents.zip` and `designRagToolContents.zip` with Orama's local model (512 dimensions). The v2 service (`embeddings-service.v2.js`, `config.iconsRAGv3.js`) uses `openai/text-embedding-3-large` through OpenRouter (3072 dimensions), which matches the vectors in `iconsRagToolContents.zip`.
3. **The icons file: unused.** The icon tools (`get-icon-list`, `draw-icon` in `src/assets/tools/iconsTool.js`) read `iconsToolCatalog.json` and `/icon-lists/*`, not the RAG file. The README line that says icons are searched through `iconsRagToolContents.zip` is out of date. Recommendation: delete the file (510 KB) and fix the README (decision D-2).
4. **Outcome.** The knowledge bases in use do not depend on the user's embedding model, and the embedding setting has no effect at run time. Recommendation: remove embeddings from the setup flow (decision D-1). New finding for NFR-1: the first RAG search downloads the encoder from Google-hosted URLs; no user text is sent, but the plugin needs those hosts to be reachable.

**Status:** closed 2026-12-18. D-1 and D-2 taken; requirements updated (FR-10, FR-11).

**Time box:** half a day. **Exit:** steps 1 to 4 recorded.

### 8.2 Spike S-2: fill in the default-model table

**Question.** Which model IDs does the FR-4.2 rule (cheapest model of the latest generation) give today, per provider and capability?

**What we know.** OpenAI's `/v1/models` returns IDs only (no price, no generation), so the table must be filled from the price pages. OpenRouter's `/api/v1/models` returns `pricing` and `created` per model; `fetchModels` already reads that endpoint (`src/stores/settingsStore.js`).

**Steps:**
1. For OpenAI and for OpenRouter, list the latest generation per capability (text, embeddings, images) from the provider's model and price pages, and pick the cheapest model in it.
2. Check that each pick appears in the list `fetchModels` returns for a normal key, and that it passes the current filters (for example `OPENAI_EMBEDDING_PATTERN` for embeddings).
3. Check that each text pick supports tool calling, which the agents need: run one short agent turn with it.
4. Write the table (provider, capability, model ID, price, date checked) here and in code as FR-4.2a describes, plus the fallback order for FR-4.2b.

**Results (2026-12-18).** Sources: OpenRouter `/api/v1/models` and `/api/v1/embeddings/models` (public, read on 2026-12-18), and OpenAI's pricing and model pages ([pricing](https://developers.openai.com/api/docs/pricing), [GPT-6 Luna](https://developers.openai.com/api/docs/models/gpt-6-luna), [GPT-Image-2.5 Flare](https://developers.openai.com/api/docs/models/gpt-image-2.5-flare), [image generation guide](https://developers.openai.com/api/docs/guides/image-generation)).

OpenAI's current text generation is GPT-6, in four tiers: Astra, Sol, Terra and Luna. The cheapest of them is Luna. "Latest generation" is read as the latest major version (GPT-6), because the newest point releases (6.2, 6.3) exist only for the expensive tiers.

| Provider | Capability | Proposed default | Price (per 1M tokens) | Fits current filters? | Key check |
|---|---|---|---|---|---|
| OpenAI | Text | `gpt-6-luna` | $0.10 in, $0.50 out | Yes (not image, not embedding) | Listed 2026-12-30; text: tool-calling turn passed |
| OpenAI | Images | `gpt-image-2.6-flare` (the fast tier of the newest image family; same token rates as Sunburst) | $8 image in, $30 image out | Yes (`^gpt-image`) | Listed 2026-12-30 |
| OpenAI | Embeddings | none: removed by D-1 | | | |
| OpenRouter | Text | `openai/gpt-6-luna` (same model as the OpenAI default, so agent behavior is the same on both providers) | $0.10 in, $0.50 out | Yes: has `tools` and `structured_outputs` | Listed 2026-12-30; text: tool-calling turn passed |
| OpenRouter | Images | `google/gemini-3.1-flash-lite-image` (cheapest model of the newest image generation on OpenRouter) | $0.25 in, $1.50 out | Yes: output modality `image` | Listed 2026-12-30 |
| OpenRouter | Embeddings | none: removed by D-1 | | | |

Notes:
- OpenAI's image prices differ between OpenAI's own pages (pricing page: $4 in and $15 out for `gpt-image-2`; business page and model page: $8 in and $30 out for the 2.5 and 2.6 models). The table uses the model page. Check the price page again before the table goes into code.
- OpenRouter also offers `~openai/gpt-luna-latest`, an alias that always points at the newest Luna. It would apply the rule automatically, but a pinned ID keeps agent behavior reproducible. The proposal is the pinned ID; the alias is a candidate for the FR-4.2b fallback.
- Batch variants (`:batch`) are left out: they are not suitable for interactive use.
- Fallback order for FR-4.2b (OpenAI, no prices): text `gpt-6-luna`, then `gpt-6.1-terra`; images `gpt-image-2.6-flare`, then `gpt-image-2.5-flare`.

**Steps 2 and 3, run 2026-12-30 with real keys.** All four picks and both fallbacks are in the fetched lists (OpenAI 95 ids, OpenRouter 460) and pass the filters. One tool-calling turn passed with each text pick (also with the picks of SRS-7 §8.1).

**Status:** closed.

**Time box:** half a day. **Exit:** the table is in this section with the date checked, and every text pick completed a tool-calling turn. **Updates:** FR-4.2a (IDs), AC-9.

### 8.3 Spike S-3: is an image model required?

**Question.** Can setup be complete without an image model (FR-6.2), and what should the user see when an agent needs one?

**What we know (2026-12-18).** Only the Illustrator agent and the director agents' list reference the image tools (`generate-image`, `set-image-from-url`): `src/assets/agents/illustratorAgent.js`, `src/assets/directorAgents.js`. With no image model, `createImageModelInstance` throws "Selected image model … not found" (`src/utils/modelUtils.js`), so the tool fails rather than the whole setup.

**Steps:**
1. With no image model selected, run a request that routes to the Illustrator and record what the user sees: the tool error, the agent's reply, and whether the turn ends cleanly.
2. Check whether any other agent or code-mode script calls the image tools.
3. Decide: images optional with a clear message ("Image generation is off. Choose an image model in AI Settings.") or images required. Optional is the current proposal.
4. If optional, define the message and where it appears (tool result text, and a hint on the image row).

**Results (2026-12-18):**
- Step 2: the image tools appear in `illustratorAgent.js` and in two test directors (`test-tools-director`, `testnewtools` in `src/assets/directorAgents.js`). The production director `design-studio-director` does not list them. Code-mode scripts cannot call them: `scriptableTools.js` leaves image tools out. So only the Illustrator path needs an image model.
- Update (2026-12-18): the Drawer (`drawerAgent.js`) now also lists `generate-image` and `set-image-from-url`, as classic tool calls next to `run-script` (scripts still cannot call them). So the Drawer path needs an image model too when a view asks for photos. With no image model the Drawer keeps a placeholder frame, finishes the view and shows the D-3 message. D-3 (images optional) is unchanged.
- Step 1, in part: with no image model, `generateImageFromPrompt` throws "Selected image model not found. Configure an image model in settings." (called directly in a dev build). The `generate-image` tool catches it and returns `success: false` with the message "Error generating image: Selected image model not found. Configure an image model in settings." (`src/assets/tools/imageTools.js`). The full tool could not run outside Penpot (its first step reads the target shape from the plugin), and no agent turn was run (needs a key).
- Recommendation: images optional (D-3). The existing tool message already tells the user what to do; FR-6.2's row hint is the only addition.

**Step 1, run 2026-12-30 in Penpot** (Images off, Illustrator, `gpt-6-luna`, 3 runs). The tool answers "Image generation is turned off in Settings > Models." with the error `images-off` and sends no image request. The agent made the empty board and said, for example: "I couldn't add the photo because image generation is turned off in Penpot's Settings → Models. Once it's enabled, I can generate and place the red bicycle photo." The turn ended without an error in all 3 runs.

**Status:** closed (D-3, optional).

**Time box:** 2 hours. **Exit:** decision recorded with the step 1 transcript. **Updates:** FR-6.2, `inv_completeSound` stays as it is if images remain optional.

### 8.4 Spike S-4: does OpenRouter serve embeddings?

**Run only if S-1 keeps embeddings in the setup.**

**Question.** With a normal OpenRouter key, can the plugin list and call embedding models? The help text says no; `fetchModels` calls `https://openrouter.ai/api/v1/embeddings/models` and `ragUtils.js` has an OpenRouter embeddings URL.

**Steps:**
1. With a test OpenRouter key, call `/api/v1/embeddings/models` and record the status and the number of models.
2. Call `/api/v1/embeddings` with one listed model and a short input from the plugin's origin (to see CORS as well) and record the vector length.
3. Record which embedding models are available and their prices.

**Results (2026-12-18):**
1. `GET https://openrouter.ai/api/v1/embeddings/models` returns HTTP 200 **without a key** and lists 43 models (for example `openai/text-embedding-3-small` at $0.02 per 1M tokens, `qwen/qwen3-embedding-8b` at $0.01, and two free NVIDIA models).
2. Not run: an embeddings call needs a key. Not needed if D-1 removes embeddings from the setup.
3. See step 1.

**Outcome.** OpenRouter does serve embeddings; the help text "OpenRouter … (no embeddings)" is wrong and FR-9.1 applies. If D-1 removes embeddings from the setup, nothing else changes.

**Status:** closed. Step 2 is not needed after D-1.

**Time box:** 2 hours. **Exit:** steps 1 to 3 recorded. **Updates:** FR-1.2 (what the OpenRouter card lists), FR-9.1 (help text), and whether an embeddings override toward OpenAI is ever needed (FR-5).

### 8.5 Spike S-5: should text be overridable?

**Question.** Is there a real need for text from one provider and embeddings or images from the other, beyond what FR-5 allows (FR-5.4 fixes text to the primary provider)?

**Steps:**
1. List the realistic mixes: OpenRouter for text (more models) with OpenAI images, and OpenAI for text with OpenRouter images. Check which ones FR-5 already covers by choosing the right primary provider.
2. Find a case FR-5 cannot express. If there is none, FR-5.4 stands and the question closes.
3. If there is one, estimate the cost: a text override adds a provider row to step 3 and one more state variable to the Quint model.

**Results (2026-12-18):**

| Mix wanted | How FR-5 expresses it |
|---|---|
| Text from OpenRouter, images from OpenAI | Primary OpenRouter, images overridden to OpenAI |
| Text from OpenAI, images from OpenRouter | Primary OpenAI, images overridden to OpenRouter |
| Text from X, embeddings from Y | Not applicable after D-1 |
| Everything from one provider | Primary only |

With two providers and the primary provider always serving text, every mix is reached by choosing the text provider as the primary one and overriding the others. A text override would add nothing a user could not already do, and would add a state variable to the Quint model.

**Outcome:** no. FR-5.4 stands. **Status:** closed.

**Time box:** 1 hour. **Exit:** the cases from step 1, and a yes or no. **Updates:** FR-5.4 and, if yes, §10.

## 9. Acceptance criteria

| ID | Criterion | Covers | Status |
|----|-----------|--------|--------|
| **AC-1** | A new user sees only the two provider options; after choosing one, only that provider's key field. | FR-1.1, FR-1.3 | Met (checked in a dev build, light theme) |
| **AC-2** | Pasting a valid key shows "Verified" and fills the text and image rows with defaults of that provider, with no extra click. | FR-2.1, FR-4.2 | Met with a mocked provider (unit test). In Penpot, 2026-12-30: Enter in the field with the key already there gave "Verified" in about 3 s and filled the rows, no extra click. Pasting a key was not done |
| **AC-3** | The text and image lists contain only models of the provider shown beside each. | FR-4.1 | Met (unit test) |
| **AC-4** | Choosing OpenAI, then overriding images to OpenRouter, asks for the OpenRouter key and shows no OpenRouter model for text. | FR-5 | Met (unit test; key field checked in a dev build, dark theme) |
| **AC-5** | Switching the primary provider clears all selections and the image override and keeps both stored keys. | FR-1.4 | Met (unit test) |
| **AC-6** | A key rejected after being valid clears the models it served and re-locks the tabs. | FR-7.1 | Met (unit test; the rejected-key message checked in a dev build with a fake key) |
| **AC-7** | A user upgraded with OpenRouter-only settings lands on the summary state with OpenRouter selected and no action. | FR-8 | Met (unit tests on the migration) |
| **AC-8** | The key is masked by default; the whole flow works with the keyboard only. | FR-2.3, NFR-2 | Masking met. Keyboard pass in Penpot 2026-12-30 (320 px): the whole form works, also the model lists, "Use the default" and the image switch. Left: typing a key (not allowed in the trial). Remark: focus drops to the page after "Use the default" and "Done" |
| **AC-9** | With fresh settings, each capability's default is the table entry for that provider (FR-4.2a). With the table entry removed from the fetched list, the default is the cheapest model of that capability (FR-4.2b). | FR-4.2 | Met (unit tests) |
| **AC-10** | Spikes S-1 to S-5 are closed: each section in §8 records its outcome and the requirements it names are updated. | §8 | S-1 to S-5 closed |
| **AC-11** | No embedding control on the page; with no API key at all, both RAG tools still return results; local storage has no embedding keys after migration. | FR-8.4, FR-10 | Met (page and migration test; RAG without a key checked in S-1, RAG code unchanged) |
| **AC-12** | `public/iconsRagToolContents.zip` is gone, the build passes, the icon tools still work, and the README describes the icon catalog. | FR-11 | Met. In Penpot (2026-12-30, build 17:23:20Z of `c9e1867`, Luna): the Drawer found and drew icons of Phosphor, Tabler and Lucide at 48 px |

## 10. Formal verification

Model: [`specs/quint/srs4_ai_setup.qnt`](../../../specs/quint/srs4_ai_setup.qnt) (Quint 0.33.1). It models the state of the flow: the primary provider, the image provider, per-provider key state (empty, checking, valid, invalid), per-provider "lists fetched" flags and the provider of each selected model. Actions: choose primary, enter key, key result, key invalidated, override images, fetch models, pick a text or image model. Two providers, so the state space is small. Version 0.5 removed embeddings from the model (D-1) and the checks below were run again on the new model.

### 10.1 Requirements covered

| Requirement | Invariant (all in `all_inv`) |
|---|---|
| FR-1.1, FR-1.3, FR-1.4 | `inv_noPrimaryNoState`, `inv_overridesFollowPrimary`; guard on `enterKey` (a key can be entered only once a primary exists and only for a provider in use) |
| FR-2.1, FR-2.2, FR-2.4 | key state machine (`enterKey`, `keyResult`); `inv_selectionNeedsValidKey` |
| FR-3.1, FR-3.2 | `inv_fetchedOnlyUsed`, `inv_fetchedNeedsValidKey` |
| FR-4.1, FR-5.4 | `inv_selectionMatchesProvider` |
| FR-5.1 to FR-5.3 | `overrideImg`, `inv_overridesFollowPrimary`, `inv_selectionMatchesProvider` |
| FR-6.1, FR-6.2 | `inv_completeSound` (complete needs the primary key valid and the text selection on the primary provider); witness `w_noImages` shows complete is reachable with no image model |
| FR-7.1 | `invalidateKey`, `inv_selectionNeedsValidKey` |

### 10.2 Not covered (not formalized)

FR-2.3 (masking), FR-3's timing and network behavior, FR-4.2 and FR-4.3 (which default is chosen, what the row shows; the model only checks that a pick comes from the right provider), FR-6.3 and FR-6.4 (tab locking and the summary view; only the completion predicate is modeled), FR-8 (migration: needs unit tests on the migration function), FR-9 (copy), FR-10 and FR-11 (code and file removal: checked by AC-11 and AC-12), NFR-1 to NFR-4 (privacy, accessibility, responsiveness, compatibility), the layout and visual design, and the default models (S-2). Automatic checking on paste or blur (FR-2.1) is modeled only as "a key can be in the checking state", not as an event.

### 10.3 Checks (run from the repo root, 2026-12-18, on the version 0.5 model)

| Check | Command | Bounds | Result |
|---|---|---|---|
| Typecheck | `quint typecheck specs/quint/srs4_ai_setup.qnt` | none | Pass |
| Simulation | `quint run specs/quint/srs4_ai_setup.qnt --invariant=all_inv --max-samples=5000 --max-steps=25` | 5000 random traces, 25 steps | No violation |
| In `npm run test:formal` (2026-12-21) | `npm run test:formal:srs4` (typecheck plus the simulation above) | 5000 random traces, 25 steps | Pass, no violation. Run by `npm run test:all` from SRS-20 on |
| Apalache | `quint verify specs/quint/srs4_ai_setup.qnt --invariant=all_inv --max-steps=10` | 10 steps, 2 providers (about 7 s) | No violation |
| Witnesses | `quint run specs/quint/srs4_ai_setup.qnt --invariant=<w> --max-samples=20000 --max-steps=25` for `w_complete`, `w_mixedComplete`, `w_withImages`, `w_noImages` | as shown | Each `w_*` is violated, so each state is reachable: setup complete; complete with images from the other provider; complete with an image model; complete with no image model |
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

1. Done 2026-12-30: S-2 and S-3 with an API key (§8), and the default-model table (FR-4.2a).
2. Settings store: primary provider and image override, per-provider fetching and defaults, removal of the embedding setting, migration (FR-3 to FR-8, FR-10), with unit tests.
3. Setup page: provider cards, key step with automatic checking, model rows, summary state (FR-1, FR-2, FR-4, FR-6).
4. Unlock the tabs on the new rule and fix the copy (FR-6.4, FR-9).

Done with this version: FR-11 (icons file deleted, README fixed).

## 12. Implementation notes (version 0.6, 2026-12-18)

| Part | Where |
|---|---|
| Pure logic: default-model table (FR-4.2a), fallback (FR-4.2b), model parsing, migration (FR-8) | `src/stores/aiSetupLogic.js` |
| Store: primary provider, image override, per-provider catalog, key checks, selection rules, `$isConnected` = FR-6.1, one-time migration | `src/stores/settingsStore.js` |
| Page: stepper, provider cards (radio group), key field, model rows, image override, ready banner, summary | `src/components/LeftSidebar/SettingsForm/` (`SettingsForm.jsx`, `KeyField.jsx`, `providerInfo.js`) |
| Tab lock message (FR-6.4); the AI Settings tab is never disabled | `src/components/SettingsPanel/SettingsPanel.jsx` |
| E2E seed sets the primary provider | `src/e2e/seedE2E.js` |

Decisions taken while coding:
- **OpenRouter keys are now really checked.** The old code validated an OpenRouter key by calling `/api/v1/models`, which is public, so any text passed. The store now calls `GET /api/v1/key` first (401 for a bad key, CORS allowed for browsers), then fetches the models.
- **OpenAI text list leaves out non-chat models** (embedding, moderation, Whisper, TTS, transcription, realtime and audio models), not only images and embeddings.
- **The old exports stay.** `$availableModels`, `$availableImageModels`, `$isConnected`, `checkApiKeys`, `setOpenaiApiKey` and `setOpenrouterApiKey` keep their names, so `modelUtils.js`, `imageUtils.js` and `agentsStore.js` did not change. The two lists are now derived from the serving provider's catalog.
- **A stale key check is dropped** when the key was edited, or the provider stopped being in use, while the check was running.
- **"Turn image generation off"** sets the image model to none (FR-6.2).

Tests (all pass; full suite 44 files, 1617 tests):
- `src/stores/__tests__/aiSetupLogic.test.js`: parsing, default table and fallback, provider-in-use rules, migration cases.
- `src/stores/__tests__/settingsStore.aiSetup.test.js`: AC-1 to AC-7 scenarios on the real store with mocked OpenAI and OpenRouter, plus a model-based test: 300 seeded random sequences of 25 actions (choose provider, edit key, check key, override images, pick models, edit a key while its check is running), asserting the `all_inv` invariants of `specs/quint/srs4_ai_setup.qnt` after every step. This ties the Quint model to the code; it is bounded random testing, not proof.

Still open: AC-8 typing a key by keyboard.
