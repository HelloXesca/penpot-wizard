# SRS-14: Cost per agent and per session

**Document ID:** SRS-14
**Title:** Show what each agent and each conversation has cost, using the cost OpenRouter returns with every call and, for OpenAI, an estimate from token counts and OpenRouter's public price list
**Version:** 0.5 (implemented 2026-12-20)
**Status:** Implemented, merged to `main` (PR #19, `27383b6`). D-1 decided; D-2 to D-5 implemented as proposed (to confirm, product owner). Spike S-1 run 2026-12-30 except BYOK and the comparison with OpenAI's usage page (§9.1). V-1 (against OpenRouter's own record per call), V-3 and V-4 passed 2026-12-30 (§9.2). Open: V-2
**Last updated:** 2026-12-20

### Changes from version 0.4 (implementation)
- D-2 to D-5 implemented as proposed (§9).
- FR-2.1, FR-2.2: a step writes a `pending` entry when it starts and replaces it when it ends, so a call cut by a reload is found on the next load and becomes `unknown` (FR-2.4, FR-6.2). A pending entry counts as running, not unknown.
- FR-4: the AI SDK gives the generation id only in `finish-step`, so the lookup can only fill in a step that finished without a cost. A step stopped midway has no id and stays unknown (FR-4.3). V-3 changed to match. Follow-up: read the id from the stream's first raw chunk (`includeRawChunks`) to cover stopped steps.
- FR-7.1: in the header the estimate mark is "~" ("~$0.42+"), because "about" squeezed the title to one letter at 320 px. The screen reader label and the breakdown say "about".
- FR-7.2: the breakdown has two columns (agent, cost); calls and tokens are on a second line under the agent, so it fits 320 px.
- R-2: the provider package does not pass `is_byok` on, so the cost shown is `usage.cost` for every OpenRouter call until S-1 settles BYOK.
- NFR-2 widened: recording never throws; a failure is logged and the turn goes on.
- SRS-15 FR-21.4: answers to the beauty review are tagged, and the breakdown shows their cost on one line ("included above").
- §11.3, §11.4: the model-based test and four code mutants; §12 lists where each requirement is implemented.

### Changes from version 0.3
- OpenAI's whole pricing page and model pages read on 2026-12-19. The 24 general text models on the page are all in OpenRouter's list, at exactly OpenAI's prices (input, cached input, output, and the long-context prices above 272K). The 16 specialized models (Cyber, Rosalind, Law, Healthcare, `chat-latest`, `gpt-5-search-api`) are not; their prices are now hardcoded (new FR-3.8).
- The models that showed as unknown in 0.3 (o-series, `gpt-4`, `gpt-4-turbo`, `gpt-3.5-turbo`, `dall-e-*`, `gpt-image-1*`, `chatgpt-image-latest`) are all shut down by OpenAI, so they cannot be called and need no price.
- FR-3.7 and FR-3.8 share one file, `src/assets/openaiPrices.js` (created with this version: data only, no code uses it yet). §2.1, R-1c and AC-10 updated.

### Changes from version 0.2
- New §2.1: which calls get a cost, and which stay unknown.
- New FR-3.7: OpenAI image models are not in OpenRouter's list, so their prices are hardcoded in `src/assets/openaiImagePrices.js`, read from OpenAI's pricing page on 2026-12-19. They are prices per token, not per image: OpenAI's current image models (`gpt-image-2`, `-2.5-*`, `-2.6-*`) are billed by tokens, and only the retired `gpt-image-1` had a per-image table. OpenAI returns the tokens of each image call, so the cost follows the real size and quality, `auto` included.
- §3 and R-5 corrected: OpenRouter images do not go through `createOpenAI`. `generateOpenRouterImage` calls `/chat/completions` with `fetch` (`stream: false`), so the reply carries `usage.cost`, which only needs to be read (FR-1.5).
- New AC-10 for FR-3.7.

### Changes from version 0.1
- D-1 decided (product owner, 2026-12-19): OpenAI has no price API, so estimates use the prices in OpenRouter's public model list, for every model, instead of a table shipped with the wizard. §2, FR-3 (renumbered), R-1, NFR-3, AC-4 and AC-8 changed; `src/assets/openaiPrices.js` is dropped.
- §2: OpenRouter's `/api/v1/models` checked on 2026-12-19: no key needed, `access-control-allow-origin: *`, cached 120 s, 92 `openai/…` entries.
- FR-3.1: the cache keeps only the OpenAI prices (about 11 KB), not the whole list (960 KB).

---

## 1. Purpose

The user pays the provider for every call the wizard makes, but the panel never says how much. A long design session with the High level and several specialists can cost much more than the user expects, and they only find out from the provider's billing page, hours later and without knowing which agent or conversation spent it.

With this SRS, the panel shows what the current conversation has cost so far and how that splits among the agents (the director, each specialist, and background work such as titles and images). The numbers update as each step of each agent ends.

## 2. Do OpenAI and OpenRouter return the cost of a call?

This was the first question for this SRS. The answer differs by provider.

| | OpenRouter | OpenAI |
|---|---|---|
| Money in the response | **Yes.** `usage.cost` on every completed response, streaming or not. No parameter is needed: `usage: { include: true }` and `stream_options.include_usage` are now deprecated and have no effect | **No.** Only token counts. No field in Chat Completions or the Responses API gives a price or an amount |
| Token details | `prompt_tokens`, `completion_tokens`, `prompt_tokens_details.cached_tokens`, `completion_tokens_details.reasoning_tokens`, `is_byok`, `cost_details.upstream_inference_cost` | Responses API (the AI SDK default): `input_tokens`, `input_tokens_details.cached_tokens` and `.cache_write_tokens`, `output_tokens`, `output_tokens_details.reasoning_tokens` |
| When streaming | Usage comes once, in the last chunk before `[DONE]` | Usage comes in `response.completed`. For Chat Completions it needs `stream_options.include_usage`, and "if the stream is interrupted, you may not receive the final usage chunk" |
| Stopped stream | No usage chunk arrives. The generation endpoint `GET /api/v1/generation?id=<gen-id>` returns `total_cost` (USD) for the generation afterwards | No usage. No per-call endpoint |
| Prices by API | `/api/v1/models` gives prices per token as strings: `prompt`, `completion`, `input_cache_read`, `input_cache_write`, `internal_reasoning`, `image_output`, `request`, and `overrides` (higher prices above `min_prompt_tokens`). Public: no key, CORS `*`. It also lists OpenAI's models as `openai/<id>` at OpenAI's list prices (the app already reads the list in `buildOpenrouterModels`) | None. `/v1/models` has no prices. The Costs API (`/v1/organization/costs`) needs an admin key and returns daily totals per organization, so it cannot give a per-call cost from the panel |
| Unit | The docs call `cost` "credits" in one place and the generation endpoint says USD. One credit is bought for one US dollar, so the panel treats it as USD (S-1 confirms) | n/a |

So the answer is **no, not in all cases**:
- OpenRouter returns the cost for every call that finishes. It does not when the stream is stopped (Stop, handoff, network error), and the cost then has to be fetched from the generation endpoint. For bring-your-own-key (BYOK) calls, `cost` may be only OpenRouter's fee, with the provider's charge in `upstream_inference_cost` (the docs contradict each other; S-1 checks it).
- OpenAI never returns the cost, and has no API for its prices (`/v1/models` gives only `id`, `created`, `object`, `owned_by`). The panel estimates it as tokens × the price OpenRouter lists for the same model (D-1, FR-3). OpenRouter's list has OpenAI's text models, dated versions included (`openai/gpt-4o-2024-08-06`), but not OpenAI's image models (`gpt-image-*`, `dall-e-*`) or the o-series; those show as unknown.

Sources (read 2026-12-19): OpenRouter "Usage accounting" (`openrouter.ai/docs/use-cases/usage-accounting`), API overview and "Get a generation"; OpenAI API reference for Chat Completions, Responses and the Usage/Costs API (`developers.openai.com/api/reference`); `openai` 6.x `ResponseUsage` type in `node_modules`; `@openrouter/ai-sdk-provider` 2.10.0, which copies `usage.cost` and `cost_details.upstream_inference_cost` into `providerMetadata.openrouter.usage`.

### 2.1 Coverage: which calls get a cost

Every call that costs money is recorded: agent steps (user's agent and specialists), titles and summaries, and images. Key checks and model lists only read `/models` and are free. The search tools use local embeddings (`embeddingModel: 'orama'`); the OpenRouter embeddings path in `src/utils/ragUtils.js` is not called by any tool today and must record its usage if it ever is.

| Call | Cost | How exact |
|---|---|---|
| Any call through OpenRouter that finishes (text or image) | Reported by OpenRouter | Exact: what is charged (BYOK to confirm in S-1) |
| OpenRouter call stopped mid-step | Generation lookup (FR-4) | Exact if the lookup works (CORS and id timing to confirm in S-1); else unknown |
| OpenAI text call that finishes, model in OpenRouter's list | Tokens × OpenRouter's list price | Estimate: list price, no batch, flex, priority or contract discounts |
| OpenAI specialized text model (Cyber, Rosalind, Law, Healthcare, `chat-latest`, `gpt-5-search-api`) | Tokens × hardcoded price (FR-3.8) | Estimate, as good as the table's date |
| OpenAI `gpt-image-2`, `-2.5-*`, `-2.6-*` | Tokens × hardcoded price (FR-3.7) | Estimate, as good as the table's date |
| An OpenAI model released after the table's date and not yet in OpenRouter's list | — | Unknown until one of them lists it |
| o-series, `gpt-4`, `gpt-4-turbo`, `gpt-3.5-turbo`, `dall-e-*`, `gpt-image-1*`, `chatgpt-image-latest` | — | Shut down by OpenAI: they cannot be called |
| OpenAI call stopped mid-step | — | Unknown (no usage, no lookup) |
| Messages sent before this SRS | — | Not counted ("No cost data for earlier messages") |

So the total is complete only when every call in the conversation finished and used a priced model. Otherwise it is shown as partial ("$0.42+", FR-7.1), never as a silently lower number.

## 3. Current state (before this SRS)

| Aspect | Today | Evidence |
|---|---|---|
| Text models | OpenAI via `@ai-sdk/openai` (Responses API), OpenRouter via `@openrouter/ai-sdk-provider` | `src/utils/modelUtils.js` (`createModelInstance`) |
| Agent calls | Each agent is a `ToolLoopAgent`; one turn makes several steps (one HTTP request each) | `src/stores/agentsStore.js` (`createAgentInstance`) |
| Streams read | The user's agent in `streamTurn`; sub-agents in `queryAgent` and `streamAgentWithMessages`. All go through `StreamHandler`, which ignores `finish-step` usage | `src/stores/conversationActionsStore.js`, `src/utils/agentUtils.js`, `src/utils/streamingMessageUtils.js` |
| Background calls | Titles and summaries with `generateText` (Low model); images: OpenAI with `generateImage` (returns `usage` with input and output tokens for `gpt-image-*`, and the size and quality used in `providerMetadata.openai.images`); OpenRouter with a plain `fetch` to `/chat/completions` (`generateOpenRouterImage`, `stream: false`), whose reply is read only for the image | `conversationActionsStore.js` (`generateConversationSummary`), `src/utils/imageUtils.js` |
| Prices | OpenRouter's price per 1M tokens is kept on each model in the list (`price`, prompt + completion); OpenAI models have none | `src/stores/aiSetupLogic.js` (`buildOpenrouterModels`, `buildOpenaiModels`) |
| Tokens anywhere | Only the benchmark reads `totalUsage` | `src/codeMode/benchmark/harness.js` |
| Storage | Messages per conversation in `localStorage` (`messages_v2_<id>`), metadata apart | `src/utils/messagesStorageUtils.js` |

## 4. Scope

### 4.1 In scope
- Reading usage and cost from every model call the panel makes: each step of every agent, titles and summaries, and images (FR-1, FR-2).
- An estimate for OpenAI from tokens and OpenRouter's public price list (FR-3).
- The late cost of stopped OpenRouter calls (FR-4).
- Totals per agent and per conversation (FR-5), saved with the conversation (FR-6).
- Showing them in the panel (FR-7).

### 4.2 Out of scope
- A total across all conversations, a budget or a spending limit. (A limit could build on this ledger later.)
- Reconciling with the provider's invoice. The panel shows what the calls report or what the price list gives; the invoice is the reference.
- Embeddings for the RAG search, which run in the browser and cost nothing.
- Currencies other than USD.

## 5. Definitions

| Term | Meaning |
|---|---|
| **Call** | One request to a model: one step of a `ToolLoopAgent`, one `generateText` or one `generateImage`. |
| **Ledger** | The list of usage entries of one conversation, one per call, saved with it. |
| **Entry** | `{ id, agentId, modelId, provider, at, inputTokens, cachedInputTokens, outputTokens, reasoningTokens, cost, costSource, generationId? }`. `costSource` is `provider` (OpenRouter's number), `estimate` (tokens × OpenRouter's list price), `lookup` (the generation endpoint, FR-4) or `unknown`. |
| **Agent total** | The sum of the known costs of the entries of one agent in a conversation. |
| **Session** | One conversation, from its first message to now, across reloads. |
| **Background** | The calls no agent makes for the user directly: titles, summaries and images. They have their own row. |
| **Partial** | A total that leaves out at least one call whose cost is unknown. |

## 6. Functional requirements

### FR-1: Read usage from each call
- **FR-1.1** Every stream handler (the user's agent, `queryAgent`, `streamAgentWithMessages`) reads the `finish-step` parts of `fullStream`: `usage` (input, cached input, output and reasoning tokens) and `providerMetadata`. It does not read the final `finish` part's `totalUsage` (FR-2.3).
- **FR-1.2** For OpenRouter, the cost is `providerMetadata.openrouter.usage.cost`. The generation id is the step's `response.id`.
- **FR-1.3** `generateConversationSummary` and `generateImageFromPrompt` record their usage too, under the agent `background`.
- *Added by SRS-34 FR-11.11 (built, switched off):* a fast edit's decision request is recorded as background under "Fast edits (Luna)" or "Fast edits (Jev)"; when fast edits are built in, the Background row reads "Background (titles, images, design judge, fast edits)".
- **FR-1.5** `generateOpenRouterImage` reads `usage.cost` and `id` from the reply it already parses. `generateImageFromPrompt` for OpenAI reads `result.usage` (input and output tokens) and the size and quality from `providerMetadata.openai.images`.
- **FR-1.4** Each entry names the agent that ran the call (its `agentId`) and the model the call used (the turn's model, SRS-7 FR-4).

### FR-2: The ledger
- **FR-2.1** A store `$usageLedger` holds the ledger of the active conversation. The entry id is `<stream id>:<step number>`, or a fresh id for a background call.
- **FR-2.2** An entry is added when its call ends. Entries are never edited except by FR-4.2.
- **FR-2.3** A call is written once. If two parts report the same call (for example `finish-step` and `finish`), only the first counts.
- **FR-2.4** A call that ends without usage (Stop, handoff, network error, reload during a stream) still gets an entry, with `costSource: unknown` and the tokens it has (none, if none arrived).

### FR-3: Estimates from OpenRouter's price list
- **FR-3.1** One price source for every model: OpenRouter's public `GET https://openrouter.ai/api/v1/models`, called without a key. From it the panel keeps a price cache: only the `pricing` of the `openai/…` models without a `:` variant, keyed by the OpenAI id (`gpt-5.4-mini`), with the time it was fetched. That is about 11 KB, against 960 KB for the whole list (measured 2026-12-19). The cache is saved in `localStorage` as `openrouter_prices_v1` and refreshed when it is older than 1 hour, when a conversation opens or a call needs a price. A user with an OpenRouter key already fetches the list for the model picker (`buildOpenrouterModels`); that fetch fills the cache too. If a refresh fails, the saved cache is used whatever its age; with no cache, estimates are `unknown`. Example (prices of 2026-12-19): `gpt-5.4-mini` with 12,000 input tokens (8,000 cached) and 800 output tokens is 4,000 × $0.00000075 + 8,000 × $0.000000075 + 800 × $0.0000045 = about $0.0072.
- **FR-3.2** An OpenAI model id maps to the list as `openai/<id>`. If that is missing and the id ends in a date (`-YYYY-MM-DD`), the id without the date is tried. `:batch`, `:free` and other `:` variants are never used. With no match, the cost is `unknown`.
- **FR-3.3** The estimate is `(input − cached − cacheWrite)` × `prompt` + `cached` × `input_cache_read` + `cacheWrite` × `input_cache_write` + `output` × `completion` + `request`. Reasoning tokens are part of output (priced with `internal_reasoning` when it is listed). A missing cache price falls back to `prompt`. When the call's input tokens reach an `overrides[].min_prompt_tokens`, that override's prices are used. Image calls add `image_output` × image output tokens; if the call reports no image tokens, the cost is `unknown`.
- **FR-3.4** An estimated cost is marked `estimate`. Any total that includes an estimate says so ("about").
- **FR-3.5** Calls made through OpenRouter use the cost OpenRouter reports, never the list: it is the amount charged, and it accounts for the provider OpenRouter routed to. If OpenRouter gives no cost and FR-4 does not find one, the entry is `unknown`.
- **FR-3.6** The entry keeps the prices it was estimated with and the list's date, so a later price change does not change past entries.
- **FR-3.7** OpenAI image models are not in OpenRouter's list. Their prices are hardcoded in `OPENAI_IMAGE_PRICES` in `src/assets/openaiPrices.js`, with the date they were read from OpenAI's pricing page (`developers.openai.com/api/docs/pricing`, Images, Standard tier, 2026-12-19), in USD per 1M tokens:

  | Models | Text input | Image input | Image output |
  |---|---|---|---|
  | `gpt-image-2`, `gpt-image-2.5-sunburst`, `gpt-image-2.5-flare`, `gpt-image-2.6-sunburst`, `gpt-image-2.6-flare` | $5.00 | $8.00 | $30.00 |

  The cost is input tokens × text input price + output tokens × image output price. (The wizard only generates from text, so all input is text; input images would use the image input price.) OpenAI prices image models per token, not per image: the same size and quality can use different token counts, and quality `auto` (the wizard's default) depends on the image. A per-image table would therefore be less exact than the tokens OpenAI returns. Cached input prices do not apply to the Images API. Image models not in the table, or a call without `usage`, give `unknown`. (`dall-e-*`, `gpt-image-1*` and `chatgpt-image-latest` are shut down.) A test fails when the table is older than 90 days (R-1c).
- **FR-3.8** OpenAI text models that OpenRouter's list does not have are priced from `OPENAI_TEXT_PRICES` in the same file, read from OpenAI's pricing page (Standard tier, "Specialized models") on 2026-12-19: `gpt-6-cyber`, `gpt-5.5-cyber-preview`, `gpt-6-rosalind`, `gpt-rosalind-research`, `gpt-rosalind-discovery`, `gpt-6.2-astra-law`, `gpt-6-astra-law`, seven `…-healthcare` models, `chat-latest` and `gpt-5-search-api`. Each entry has input, cached input, output and 30-minute cache write prices, and long-context prices above 272K input tokens where the page lists them. The formula is that of FR-3.3. Lookup order for an OpenAI text model: OpenRouter's list (FR-3.2), then this table, else `unknown`. The general models are left out of the table on purpose, so the live list stays the one source for them. OpenAI's tool fees (web search, file search, containers) are not counted: the wizard does not use OpenAI's built-in tools.

### FR-4: Late cost for stopped OpenRouter calls
- **FR-4.1** When an OpenRouter call ends without usage but a generation id is known, the panel asks `GET https://openrouter.ai/api/v1/generation?id=<id>` after 2 s, then 5 s, then 15 s, and stops after the third try.
- **FR-4.2** If it returns `total_cost`, the entry gets that cost and `costSource: lookup`, and the totals update.
- **FR-4.3** If the generation id is not known (the stream stopped before the first chunk), the entry stays `unknown`. (S-1 checks whether the id arrives before the end.)

### FR-5: Totals
- **FR-5.1** A call counts for the agent that ran it. A specialist's calls count for the specialist, not for the agent that delegated to it.
- **FR-5.2** The session total is the sum of the agent totals, background included.
- **FR-5.3** Totals are computed from the ledger (single source of truth) and kept up to date as entries arrive.

### FR-6: Saving
- **FR-6.1** The ledger is saved in `localStorage` as `usage_v1_<conversation id>`, after each entry and when the conversation is saved. Deleting the conversation deletes it. Amended by [SRS-33](srs-33.md): the same when it removes a conversation to make room, and the ledger comes back with a conversation that is put back.
- **FR-6.2** Opening a conversation reads its ledger and rebuilds the totals from it. Conversations from before this SRS have no ledger and show "No cost data for earlier messages".
- **FR-6.3** A ledger keeps at most 2,000 entries. Past that, the oldest are folded into one entry per agent (`costSource` kept as the weakest of those folded: `unknown` over `estimate` over `provider`/`lookup`), so the totals do not change.

### FR-7: In the panel
- **FR-7.1** The chat header shows the session total, for example "$0.42". Under $0.01 it shows "<$0.01". With an estimate it shows "~$0.42" (the accessible name says "about $0.42"); when partial, "$0.42+" and the tooltip says how many calls have no cost (D-3).
- **FR-7.2** Clicking it opens a breakdown: one row per agent with the agent's name, and under it its calls and its input and output tokens, and its cost; "Background" is a row like the others; then the total. Rows are sorted by cost, highest first.
- **FR-7.3** A row with an unknown cost shows "—" for its unknown part and a note: "Cost not reported for <n> calls (stopped or not in the price list)".
- **FR-7.4** The breakdown shows where the numbers come from: "Reported by OpenRouter" or "Estimated from OpenRouter's list prices of <date>".
- **FR-7.5** The total updates when each step ends, not at the end of the turn.
- **FR-7.6** (D-2) Each assistant message shows its own cost in its agent badge's tooltip.

## 7. Non-functional requirements
- **NFR-1** Recording a step takes under 2 ms and does not delay the stream.
- **NFR-2** The generation lookup (FR-4) never blocks a turn and never shows an error to the user; failures are logged.
- **NFR-3** No key or usage data leaves the browser except to the provider the key belongs to. The price list request (FR-3.1) carries no key, no model id and no usage: it fetches the whole public list.
- **NFR-4** The header and breakdown work at the panel's narrowest width (320 px) and with the keyboard; the breakdown is a dialog with a title and closes with Escape.
- **NFR-5** Amounts use the browser's locale for number format (`Intl.NumberFormat`, currency USD).

## 8. Constraints and risks
- **R-1** OpenRouter's list may differ from OpenAI's own price or lag behind a price change, and OpenAI-only prices (batch, flex, priority, enterprise discounts) are not in it. Mitigation: the estimate is marked "about" and names its source and date (FR-7.4); V-2 compares it with OpenAI's usage page. Models not in the list show no cost rather than a wrong one.
- **R-1b** The wizard now depends on OpenRouter even for users with only an OpenAI key. If the list is down or its format changes, estimates become `unknown` (FR-3.1), never wrong; the parser ignores fields it does not know.
- **R-2** OpenRouter's BYOK semantics are unclear (docs disagree on `cost` vs `upstream_inference_cost`), and `@openrouter/ai-sdk-provider` 2.10 does not pass `is_byok` on. Mitigation: S-1 with a BYOK key; until then the cost shown is `usage.cost` for every OpenRouter call.
- **R-3** CORS on `/api/v1/generation` is not documented. If the browser cannot call it, FR-4 is dropped and stopped calls stay unknown.
- **R-4** `@openrouter/ai-sdk-provider` only asks for `include_usage` when `usage.include` is set. OpenRouter says usage is always sent now, so this should not matter; S-1 confirms that `providerMetadata.openrouter.usage.cost` is present without it. If not, set `usage: { include: true }` in `createOpenRouter`.
- **R-5** (corrected in 0.3) OpenRouter images are a plain `fetch` with `stream: false`, so `usage.cost` should be in the reply, image output included; S-1 confirms. OpenAI's `generateImage` returns tokens only for `gpt-image-*`; DALL·E returns none.
- **R-1c** The hardcoded OpenAI prices (FR-3.7, FR-3.8) go stale when OpenAI changes them or adds a model. Mitigation: the date in the table and in the breakdown; a test fails after 90 days; a model not in the table gives `unknown`, not a wrong cost.
- **R-6** Stopping mid-step loses that step's usage on OpenAI. The total is then marked partial, not silently low.

## 9. Decisions, spikes and checks

| ID | Question | Proposal |
|---|---|---|
| D-1 | OpenAI has no cost in its responses and no price API. Where do prices come from? | **Decided (2026-12-19):** OpenRouter's public price list, for all estimates (FR-3). Calls through OpenRouter keep the reported cost (FR-3.5) |
| D-2 | Show cost per message too, not only per agent and session? | Implemented as proposed (2026-12-20, to confirm): in the agent name's tooltip only (FR-7.6), so messages stay clean |
| D-3 | How to show a partial total? | Implemented as proposed (to confirm): "$0.42+" with a tooltip, rather than hiding the total |
| D-4 | Where does the session total live? | Implemented as proposed (to confirm): in the chat header, right after the conversation title (the right-hand buttons are styled by position, so it is not among them) |
| D-5 | Count titles, summaries and images? | Implemented as proposed (to confirm): yes, as a "Background" row (FR-1.3) |

### 9.1 Spike S-1: what the providers really send (before implementation)
With a real key for each provider, in the panel:
1. OpenRouter, streaming text through `@openrouter/ai-sdk-provider` 2.10 without `usage.include`: is `providerMetadata.openrouter.usage.cost` present in every `finish-step`? Is it in USD?
2. OpenRouter, Stop mid-step: does `response.id` (the `gen-…` id) arrive before the stream ends? Does `GET /api/v1/generation` answer from the browser (CORS), and how long until it has `total_cost`?
3. OpenRouter BYOK key: values of `cost`, `upstream_inference_cost`, `is_byok`.
4. OpenRouter `:free` model: is `cost` 0 or missing?
5. OpenAI Responses API, streaming: `usage.inputTokenDetails.cacheReadTokens` and `outputTokenDetails.reasoningTokens` in `finish-step`.
6. Images: does OpenRouter's image reply carry `usage.cost`? Does OpenAI's `generateImage` return `usage` for every `gpt-image-*` model in the table, and does the cost from FR-3.7 match OpenAI's usage page?

**Results (2026-12-30).** With real keys, `gpt-6-luna` unless named; step 2 also from the panel in Penpot.

| Step | Result |
|---|---|
| 1 | Yes. `usage.cost` is in every `finish-step`, in USD |
| 2 | The `gen-…` id is in the first raw chunk (1.6 to 3.7 s after sending). A stopped stream ends without it. The panel may read `/api/v1/generation`. The cost was there 8 s after the stop in one run and between 10 and 15 s in the other; before that the answer is 404 |
| 3 | **Not run:** there is no BYOK key |
| 4 | `cost` is there and is 0 (2 models) |
| 5 | Yes, both numbers are in `finish-step` |
| 6 | OpenRouter's image reply has `usage.cost` ($0.0341 for one 1,024 px picture). OpenAI returns `usage` (12 tokens in, 824 out, $0.0248 by FR-3.7), tried with one model. **Not compared** with OpenAI's usage page, which needs a sign-in |

**Meaning.** FR-2 and FR-3 stay. The fallback of FR-2.4 (an `unknown` entry and a "+") still applies to stopped steps. It can be removed for most of them by reading the id from the first raw chunk (`includeRawChunks`). The lookups after 2, 5 and 15 s (`usageRecorder.js`) are only just late enough: one more at about 30 s would be safer.

### 9.2 Checks in Penpot
- **V-1** A turn with the director and one specialist on OpenRouter: the breakdown has two rows, and the total matches the OpenRouter activity page for those generations within $0.0001. **Pass, 1 run** (2026-12-30, build 17:23:20Z of `c9e1867`, Luna), compared with OpenRouter's `/api/v1/generation`, not with the activity page (needs a sign-in). Two rows: Director 3 calls $0.0015, Planner 1 call $0.0007. All 4 costs are equal to OpenRouter's; total $0.002239155 on both sides.
- **V-2** The same on OpenAI: the estimate is within 5% of the usage page for that day's calls (when they are the only calls). **Not run:** the usage page needs a sign-in.
- **V-3** Stop mid-turn on OpenRouter: the total shows "+" and stays so (the stopped step has no generation id, FR-4.3). A step that finished without a cost (if S-1 finds any) gets it within about 20 s (FR-4). **Pass, 3 of 3** (2026-12-30, build 17:23:20Z of `c9e1867`, Luna): "<$0.01+" at once and unchanged after 22 to 35 s, and still there after another message (2 of 2). No finished step came without a cost, so the late lookup was not seen. Remark: the stopped message says "Cancelado por el usuario" in the English app (`src/stores/conversationActionsStore.js:414` and `:494`). *The text is repaired since; checked again: "Stopped by you." (build 18:32:21Z of `ccb2821`, 1 run).*
- **V-4** Reload the panel and reopen the conversation: the same totals. **Pass** (2026-12-30, 2 conversations): the same rows and totals, also the "+".

## 10. Acceptance criteria

| ID | Criterion | How it is checked |
|---|---|---|
| AC-1 | Each `finish-step` of every agent stream adds exactly one entry with the right agent, model, tokens and cost; `finish` adds none | Unit tests on `StreamHandler` and the ledger with scripted streams |
| AC-2 | A specialist's steps count for the specialist (FR-5.1) | Integration test with a delegating agent and a mock model |
| AC-3 | A stopped stream adds an `unknown` entry and the total is partial (FR-2.4) | Unit test |
| AC-4 | The estimate matches FR-3.3 for cached, uncached and cache-write input, an `overrides` tier and an image call; the id mapping of FR-3.2 (dated id, `:batch` skipped); unknown models give `unknown` | Unit tests on the price function with a saved copy of the list |
| AC-5 | The late lookup sets the cost, updates the totals and clears "partial" when it was the only unknown entry (FR-4) | Unit test with fake timers and a mocked `fetch` |
| AC-6 | After a reload the totals equal those before (FR-6.2) | Unit test with `MemoryStorage` |
| AC-7 | Header and breakdown show the formats of FR-7.1 to FR-7.4, at 320 px and by keyboard | Component tests; breakdown seen in Penpot at 320 px (V-1, 2026-12-30) |
| AC-8 | The price cache holds only `openai/…` prices keyed by OpenAI id, is refreshed after 1 hour, falls back to the saved copy when the fetch fails, and gives `unknown` with neither (FR-3.1); the request has no `Authorization` header | Unit tests with a mocked `fetch` and `MemoryStorage` |
| AC-9 | The model's invariants hold on the real store (FR-2, FR-5, FR-6) | Model-based test (§11.4) |
| AC-10 | OpenAI image cost follows FR-3.7 for a `gpt-image-2` call with usage; a specialized text model (FR-3.8) is priced from the table, with its long-context price above 272K; the lookup order is OpenRouter's list, then the table, then `unknown`; `CHECKED_ON` in `src/assets/openaiPrices.js` is not older than 90 days | Unit tests on the price functions |

## 11. Formal verification

Model: [`specs/quint/srs14_session_cost.qnt`](../../../specs/quint/srs14_session_cost.qnt) (Quint 0.33.1).

State: four calls of one conversation (not started, running, ended; who ran each and who started it), the saved ledger, the totals the panel shows (per agent and per session) and its "partial" and "estimate" marks, and a ghost count of writes per call. Agents: the user's agent, one specialist it delegates to, and Background. Actions: a call starts; its `finish-step` arrives with a provider cost or an estimate; the stream's `finish` repeats the total; the call is stopped without usage; a late cost arrives from the lookup; the panel reloads (running calls are cut, totals rebuilt from storage).

### 11.1 Requirements covered

| Requirement | Invariant (all in `all_inv`) | Guard |
|---|---|---|
| FR-5.2 | `inv_sessionIsSum`: the session total is the sum of the agents' totals | (structural) |
| FR-2.3, FR-5.3, FR-6.2 | `inv_matchesLedger`: every shown total equals what the saved ledger adds up to, after any mix of steps, stops, late costs and reloads | `G_DERIVE`, `G_LATE` |
| FR-2.3 | `inv_once`: each call is written at most once | `G_ONCE` |
| FR-5.1 | `inv_attribution`: every entry counts for the agent that ran the call | `G_ATTR` |
| FR-2.4 | `inv_noSilentGap`: every ended call has an entry | `G_ABORT` |
| FR-7.1, FR-7.3 | `inv_partialHonest`: "partial" is shown exactly when an entry has no cost | `G_ABORT`, `G_LATE` |
| FR-3.4 | `inv_estimateHonest`: "about" is shown exactly when an entry is an estimate | `G_EST_MARK` |

### 11.2 Not covered (not formalized)
- FR-1.1, FR-1.2, FR-1.4 (which fields are read from which part): unit tests (AC-1) and S-1.
- FR-3.1 to FR-3.3, FR-3.6, FR-3.7 (the price list, id mapping, formulas and the image table): unit tests (AC-4, AC-8, AC-10). The formula is simple arithmetic; a Lean proof would add little.
- FR-4.1 (retry times), FR-4.3: unit test (AC-5).
- FR-6.1, FR-6.3 (storage key, folding past 2,000 entries): unit tests. Folding keeps totals by construction; it is not modelled.
- FR-7 (formats, layout, tooltip, dialog), NFR-1 to NFR-5: visual and timing requirements; component tests (AC-7) and V-1 to V-4.
- Whether providers send what §2 says: S-1. The model assumes a call ends with a cost, an estimate or nothing.
- Amounts are abstracted to whole units 0..2; tokens, prices and models are not modelled.

### 11.3 Checks (run from the repo root, 2026-12-19)

| Check | Command | Bounds | Result |
|---|---|---|---|
| Typecheck | `quint typecheck specs/quint/srs14_session_cost.qnt` | none | Pass |
| Simulation | `quint run specs/quint/srs14_session_cost.qnt --invariant=all_inv --max-samples=5000 --max-steps=25` (also `npm run test:formal:srs14`) | 5000 traces, 25 steps, 4 calls, 3 agents, costs 0..2 | No violation (about 4 s) |
| Apalache | `quint verify specs/quint/srs14_session_cost.qnt --invariant=all_inv --max-steps=4` | 4 steps (about 88 s). A run at 8 steps did not finish in 12 minutes and was stopped | No violation |
| Witnesses | `quint run ... --invariant=<w> --max-samples=20000 --max-steps=25` for `w_delegated`, `w_partial`, `w_late`, `w_estimate`, `w_allEnded` | as shown | Each is violated, so each state is reachable: a specialist's call is recorded; a partial total with some cost; a late cost clears "partial"; an estimated total; a session where all four calls ended with a cost of 3 or more |
| Non-vacuity (mutants) | `sed -E "s/val G_x( *)= true/val G_x\1= false/"` into a scratch copy, then `quint run <copy> --invariant=<inv> --max-samples=5000 --max-steps=25` | as above | See table |

| Guard removed | Invariant | Simulation |
|---|---|---|
| `G_ONCE` (the `finish` total is added again) | `inv_once` | violation |
| `G_ATTR` (cost goes to the calling agent) | `inv_attribution` | violation |
| `G_ABORT` (a stopped call writes nothing) | `inv_noSilentGap` | violation |
| `G_DERIVE` (totals not rebuilt after reload) | `inv_matchesLedger` | violation |
| `G_LATE` (a late cost does not update totals) | `inv_matchesLedger` | violation |
| `G_EST_MARK` (no "about" for estimates) | `inv_estimateHonest` | violation |

A passing bounded check is evidence, not proof. The bounds are those in the table: 5000 random traces of 25 steps for simulation, 4 steps for Apalache (enough for start, stop, late cost and reload in one trace), with 4 calls, 3 agents and costs of 0 to 2 units.

### 11.4 Code and model

`src/stores/__tests__/srs14.model.test.js` runs the model's actions on the real `UsageRecorder` (`src/utils/usageRecorder.js`) and store (`src/stores/usageStore.js`): `start` makes a recorder and feeds it `start-step`; `finishStep` feeds `finish-step` (an OpenRouter cost, or an OpenAI estimate priced at one unit per token) and then the repeated `finish`; `stop` closes the recorder as aborted; `lateCost` updates the entry as the lookup does; `reload` drops the page's running calls and loads the ledger from `MemoryStorage`. After every step it checks the seven invariants (the shown totals against the saved ledger, among others).

| Check | Command | Bounds | Result (2026-12-20) |
|---|---|---|---|
| Model-based test | `npx vitest run src/stores/__tests__/srs14.model.test.js` | 1000 random sequences of 30 steps (seeds 7 to 1006), 4 calls, 3 agents, costs 0..2 | Pass; the states of all the model's witnesses are reached (delegated call, partial with cost, estimate, late cost, late cost clearing "partial") |
| Code mutants | Each change made by hand in the code, the test run, the code restored | as above | Each fails the test: M1 `recordUsage` appends instead of replacing (`inv_once`); M2 cut calls not settled on load (`inv_noSilentGap`); M3 a specialist's cost goes to the director (`inv_attribution`); M4 unknown calls not counted (`inv_partialHonest`) |
| Whole suite | `npm run test:formal` | as in each SRS | Pass (exit 0, 2026-12-20) |

## 12. Implementation notes (version 0.5, 2026-12-20)

| Requirement | Where |
|---|---|
| FR-1.1, FR-1.2, FR-2.4, FR-4 | `src/utils/usageRecorder.js` (`UsageRecorder`, `scheduleCostLookup`); fed by `StreamHandler` (`src/utils/streamingMessageUtils.js`, third argument) and `consumeStreamToText` (`src/utils/agentUtils.js`) |
| FR-1.3 | `generateConversationSummary` in `src/stores/conversationActionsStore.js` calls `recordBackgroundTextCall` |
| FR-1.4, FR-5.1 | the user's agent: `streamTurn`; sub-agents: `queryAgent` and `streamAgentWithMessages` make a recorder with the sub-agent's id |
| FR-1.5, FR-3.7 | `src/utils/imageUtils.js` calls `recordImageCall` (OpenRouter: `usage.cost` of the reply; OpenAI: `result.usage`) |
| FR-2, FR-5, FR-6.2 | `src/stores/usageStore.js` (`$usageLedger`, `$usageSummary`, `recordUsage`, `updateUsageEntry`, `loadUsage`); `initUsageStore()` in `src/main.jsx` |
| FR-5, FR-6.3, FR-7.1 | `src/utils/usageLedger.js` (`summarizeUsage`, `foldLedger`, `formatCost`) |
| FR-6.1 | `src/utils/usageStorage.js`; `deleteConversationData` deletes the ledger; `writeWithRoom` when SRS-33 removes a conversation |
| FR-3.1 to FR-3.8 | `src/utils/usagePricing.js`; prices in `src/assets/openaiPrices.js`; the model picker's OpenRouter fetch fills the cache (`src/stores/settingsStore.js`) |
| FR-7.1 to FR-7.5, NFR-4 | `src/components/Chat/Header/SessionCost.jsx` and `.module.css`, in `Header.jsx`; words in `src/utils/usageLabels.js` |
| FR-7.6, D-2 | each stream sets a cost key (`setCostContext`) that its entries and its assistant messages carry; `AgentBadge.jsx` shows the answer's cost |
| Tests | `src/utils/__tests__/usagePricing.test.js` (AC-4, AC-8, AC-10), `src/utils/__tests__/usageRecorder.test.js` (AC-1, AC-3, AC-5, AC-6), `src/assets/__tests__/srs14.delegation.test.js` (AC-2), `src/components/Chat/Header/__tests__/SessionCost.test.jsx` (AC-7), `src/stores/__tests__/srs14.model.test.js` (AC-9) |

Checked by hand in the browser (standalone mode, seeded ledger, panel at 320 px): the header shows the title and "~$0.07+", and the breakdown fits without breaking words. Not checked with real providers: S-1 and V-1 to V-4.
