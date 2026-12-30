# SRS-5: Drawer images and design review (layout check, visual preview)

**Document ID:** SRS-5
**Title:** Let the Drawer place real images, request image sizes the model accepts, and let building agents check their work the way a person sees it
**Version:** 0.2 (FR-7 added and implemented 2026-12-18)
**Status:** Implemented; the checks in Penpot in §8 passed 2026-12-30 (V-1 to V-4), with two faults noted under the table
**Last updated:** 2026-12-18

---

## 1. Purpose

A user asked PenpotWizard for a hotel booking website, then for "images of the demo hotels". The conversation had been handed to the Drawer, which had no image tool and cannot delegate. It drew vector illustrations instead, and later said "I don't have an image-generation tool". Once it had the tool, the first call failed with `Invalid size '512x512'. Requested resolution is below the current minimum pixel budget.` During the same session, layer-order mistakes (badges hidden behind artwork) went unnoticed: the agents only ever read the shape data, where a covered text still looks present.

This SRS records the changes that fix these problems:
1. The Drawer can fill shapes with generated or URL images (FR-1).
2. Image requests use a size the model accepts (FR-2).
3. A `check-layout` tool finds layer-order, clipping and overlap problems from the real stacking order (FR-3).
4. A `render-preview` tool shows the agent an image of the board (FR-4).
5. The building agents run both checks before they report (FR-5).
6. The user sees in the chat the preview image the agent saw (FR-6).
7. Each `run-script` row in the chat says, in one line, what the script does (FR-7).

None of these changes is specified in another SRS. SRS-4 §8.3 has a one-line note that the Drawer now also needs an image model (FR-1); this document is the specification.

## 2. Current state (before this SRS)

| Aspect | Before | Evidence |
|---|---|---|
| Drawer tools | Shape tools only; no `generate-image`, `set-image-from-url` | `src/assets/agents/drawerAgent.js` (`toolIds`) |
| Drawer delegation | `delegates: false`: no `send-query-to-agent` or `pass-conversation-to-agent` | `drawerAgent.js`; `src/stores/agentsStore.js` (`buildAgentRuntime`) |
| Image tools in scripts | Excluded on purpose (no network, no LLM, no keys in scripts) | `src/assets/tools/scriptableTools.js` header; SRS-3 NFR-1, S19 |
| Image size sent | The target shape's pixel size, e.g. `512x512` | `src/utils/imageUtils.js` (`size: \`${width}x${height}\``) |
| Review step | `get-current-page` (JSON: names, positions, sizes, layer tree) | Drawer prompt, workflow step 3 |
| Rendering in the plugin | Penpot offers `shape.export({ type: 'png', scale })`; unused | `node_modules/@penpot/plugin-types/index.d.ts` (`export(config: Export)`) |

## 3. Scope

### 3.1 In scope
- Drawer image tools and prompt rules (FR-1).
- Image size selection for OpenAI image models (FR-2).
- `check-layout` tool, plugin handler and pure analysis (FR-3).
- `render-preview` tool, plugin handler, model-only image output, cache (FR-4).
- Review steps in the Drawer, Modifier and ComponentBuilder prompts (FR-5).
- Preview images in the chat (FR-6).
- One-line intent for `run-script` calls in the chat (FR-7).

### 3.2 Out of scope
- How orchestrators hand work to the Drawer. PenpotWizard used `pass-conversation-to-agent`, so the Drawer, a leaf agent, owned the chat. Changing that is a separate decision (see §7, R-6).
- OpenRouter image generation size: that path sends no size (unchanged).
- Saving preview images with the conversation (FR-6.3 explains why not).
- Pixel-level checks (contrast, text overflow inside a text box): only the visual preview covers them, through the model.

## 4. Definitions

| Term | Meaning |
|---|---|
| **Paint order** | The order Penpot draws shapes. A shape painted later is on top. Within a parent, children are ordered bottom to top when `penpot.flags.naturalChildOrdering = true` (documented in `@penpot/plugin-types`, `Flags`). |
| **Content** | Something the user must see: a text, or a shape with an image fill. |
| **Opaque shape** | A non-text, non-group shape with a fill of opacity >= 0.9 (colour, gradient or image), whose cumulative opacity is >= 0.9. |
| **Clipping board** | A board with `clipContent` not `false`. Its children are cut to its rectangle. |
| **Covered** | Content of which at least 25% is under opaque shapes painted after it, not counting its own descendants. |
| **Model family** | gpt-image-* (and unknown ids), dall-e-3, dall-e-2, matched on the model id. |

## 5. Functional requirements

### FR-1: Drawer images
- **FR-1.1** The Drawer's `toolIds` include `generate-image` and `set-image-from-url`.
- **FR-1.2** In code mode these stay classic tool calls next to `run-script`. Scripts cannot call them: they are not in `scriptableTools` (SRS-3 NFR-1 unchanged).
- **FR-1.3** Prompt rules: when the brief or user asks for photos or real images, use `generate-image`, and do not draw vector illustrations instead. Create the image frame first (in a script), return its id, then call `generate-image` once per frame, one at a time. Write detailed photographic prompts. Use `set-image-from-url` only with a public URL the user gave.
- **FR-1.4** If `generate-image` fails, keep the frame as a neutral placeholder, finish the view, and tell the user: "Image generation is off. Choose an image model in AI Settings."

### FR-2: Image size
- **FR-2.1** The size sent to an OpenAI image model is one of that family's accepted sizes: gpt-image `1024x1024`, `1536x1024`, `1024x1536`; dall-e-3 `1024x1024`, `1792x1024`, `1024x1792`; dall-e-2 `1024x1024`.
- **FR-2.2** For gpt-image models every size sent meets OpenAI's custom-size rules (edges multiples of 16, at most 3840 px, ratio within 3:1, 655,360 to 8,294,400 pixels; source: developers.openai.com, `images.generate`, read 2026-12-18).
- **FR-2.3** Orientation is kept: width/height >= 1.2 gives landscape, <= 1/1.2 portrait, otherwise square. A side that is 0 or not a number gives square.
- **FR-2.4** The tool's `width` and `height` inputs set the orientation only. The image fill keeps its aspect ratio, and Penpot scales it to the shape.

### FR-3: `check-layout`
- **FR-3.1** Reports `covered` content (error from 90% covered, warning from 25%), with up to 3 covering shapes and a fix ("bring-to-front-shape / bring-forward-shape, or send the covering shape back").
- **FR-3.2** A shape's own descendants never count as covering it (text on a hero image is fine).
- **FR-3.3** Reports `clipped` content: content not contained in the clip rectangle of its clipping board ancestors, when less than 98% is visible (error under 50%).
- **FR-3.4** Reports `outside-parent` content: content sticking out of its nearest non-clipping board (other than the checked root), when less than 98% is inside (warning).
- **FR-3.5** Reports `text-overlap` when two texts, neither inside the other, overlap by more than 15% of the smaller (error above 50%).
- **FR-3.6** Reads paint order with `naturalChildOrdering = true`, and restores the previous flag value afterwards, also on error.
- **FR-3.7** Hidden shapes (`hidden` or `visible: false`) and their subtrees are skipped. Shapes with cumulative opacity under 0.9 do not cover.
- **FR-3.8** Output: `checked` (shapes), `counts` (errors, warnings), `issues` (errors first, at most 40), `truncated`. At most 4000 shapes are read.
- **FR-3.9** Input: optional `shapeId`; without it the whole page is checked. Unknown ids return `success: false`.
- **FR-3.10** `check-layout` is a query tool and is scriptable (`api.checkLayout`).
- **FR-3.11** Geometry is axis-aligned bounding boxes; coverage is sampled on a 12 x 12 grid. The tool description says rotated shapes, ellipses and paths are approximate.

### FR-4: `render-preview`
- **FR-4.1** Exports the given shape as PNG through `shape.export`, at a scale that makes the longest side about `maxSize` px (default 1024, allowed 256 to 2048), never below 0.05x or above 2x. `shapeId` is required.
- **FR-4.2** The image goes to the model only, as an AI SDK `image-data` part through `toModelOutput`. The tool result the chat shows and stores is a JSON summary (name, size, scale, byte count) without image data.
- **FR-4.3** Images for the model are kept in memory, at most 8. A new preview is always available to the model right after its call. An evicted or unknown preview gives the model the JSON summary only.
- **FR-4.4** When the model list says the chat model cannot read images (OpenRouter `input_modalities` without `image`), the tool does not export and returns `success: false` with "Use check-layout". Unknown (all OpenAI models) counts as able.
- **FR-4.5** Plugin timeout 60 s. Export or plugin errors return `success: false` with a hint to use `check-layout`.
- **FR-4.6** `render-preview` is not scriptable.

### FR-5: Review in the building agents
- **FR-5.1** Drawer: after building, run `check-layout` on the view board and fix every error, repeating until none; then `render-preview` once and fix what is visible, at most 2 preview rounds; if the preview fails, rely on `check-layout` and say so. The final report includes the last `check-layout` result.
- **FR-5.2** Modifier: after changes that move, resize, restack or recolour, run `check-layout` on the affected board and fix errors; for visible changes, `render-preview` once.
- **FR-5.3** ComponentBuilder: run `check-layout` and `render-preview` once on the COMPONENTS board before reporting.
- **FR-5.4** The three agents have both tools in `toolIds`.

### FR-6: Preview images in the chat
- **FR-6.1** A successful `render-preview` call shows the image the agent received under its tool row, visible without expanding the row, with the caption "What the agent saw: <name> · <w>×<h> px" and alt text "Preview of "<name>" sent to the agent".
- **FR-6.2** Clicking the image toggles between a 220 px high view and full size. The toggle is a button with `aria-pressed` and a visible focus outline.
- **FR-6.3** Images are kept in memory only, the newest 20. Conversations are stored in localStorage (about 5 MB per origin); saving PNGs there would fill it. After a reload the row shows "Preview image not kept after reload."

### FR-7: Script intent in the chat
SRS-3 FR-1 defines `run-script` input as `{ code, description?, onError? }`; this SRS keeps that contract (`description` stays optional, so a missing one never fails the call) and makes the description visible and nearly always present.
- **FR-7.1** The `description` input and the code-mode prompt tell the agent to always pass one line, under 80 characters, starting with a verb, saying what the script does in the design.
- **FR-7.2** The `run-script` row shows the intent next to the tool name in the collapsed row, while the script runs and after it ends, on one line with an ellipsis when it does not fit, and the full text as a tooltip.
- **FR-7.3** Intent source, in order: the agent's `description` (whitespace collapsed to one line); the code's leading `//` or `/* */` comment; else "Script, N lines" in italics, so the user can tell the agent gave none.
- **FR-7.4** At most 120 characters, cut with "…". Works on partial input while the call streams; nothing is shown before any code arrives.
- **FR-7.5** The expanded view still shows the full description (SRS-3 FR-4.6 unchanged).

## 6. Non-functional requirements

- **NFR-1 Security.** No new capability for scripts: image and preview tools stay outside `scriptableTools`; scripts still cannot reach the network or keys (SRS-3 NFR-1).
- **NFR-2 Cost.** A preview costs roughly 1 to 2k input tokens and is resent on each later step of the same agent run; prompts limit previews to one per review round and 2 rounds. Image generation is one paid call per frame.
- **NFR-3 Compatibility.** Agents and tools not named here are unchanged. Tool definitions without `toModelOutput` are built exactly as before.
- **NFR-4 Size.** The analysis is O(content x opaque shapes) plus O(texts²), bounded by the 4000-shape limit.

## 7. Constraints and risks

| ID | Risk | Mitigation |
|---|---|---|
| R-1 | `shape.export` may use Penpot's server-side exporter: slow, or not configured on self-hosted instances | 60 s timeout; failure points to `check-layout`; verify in Penpot (V-1) |
| R-2 | Paint order depends on `naturalChildOrdering` semantics | Documented flag; flag restored; verify with a known wrong order (V-2) |
| R-3 | Bounding boxes over-report for ellipses, paths and rotated shapes | Stated in the tool description; issues are advice for the agent |
| R-4 | dall-e-3 and dall-e-2 sizes come from memory; OpenAI's current pages list no per-model sizes for them, and `gpt-image-1` is shut down (2026-10-23) | Default family covers gpt-image models, which the setup defaults to (`gpt-image-2.6-flare`) |
| R-5 | `gpt-image-2` is deprecated; its custom sizes stop on 2027-02-10 | The sizes used are standard sizes, accepted by gpt-image-2.5 and 2.6 too |
| R-6 | PenpotWizard still hands the whole chat to the Drawer, a leaf agent | Out of scope; the Drawer now has the image tools it needs |
| R-7 | OpenRouter `vision` is known only after models are fetched again; OpenAI lists have no such field | Unknown counts as able; a provider error then fails that step |

## 8. Checks to do in Penpot

| ID | Check | Status |
|---|---|---|
| V-1 | `render-preview` returns an image for a 1440 x 1770 board; record time taken | **Pass, 3 of 3** (2026-12-30, build 17:23:20Z of `c9e1867`, Luna). 1440 x 1770 px picture at scale 1 in 2.4, 2.4 and 2.8 s; it went to the model as a picture and shows in the chat |
| V-2 | `check-layout` flags a text under a later card background, and is quiet after `bring-to-front-shape` | **Pass** (2026-12-30, build 16:20:07Z of `93ccae0`, through `api.checkLayout`): "covered" error by "Later card"; no issue after `bringToFrontShape` |
| V-3 | `generate-image` with the default image model accepts the sizes of FR-2 | **Pass** (2026-12-30, build 17:23:20Z of `c9e1867`, Luna as chat model, default image model, one picture per size). 512 x 512 asked for 1024 x 1024, 600 x 400 for 1536 x 1024, 400 x 600 for 1024 x 1536; all HTTP 200, 5.4 to 7.1 s, about $0.053 each |
| V-4 | End to end: "hotel booking homepage with photos of the hotels" gives photos in the cards, a clean `check-layout` and a preview in the chat | **Pass, 1 run** (2026-12-30, build 17:23:20Z of `c9e1867`, Luna, Drawer). Three generated photos in three cards, last `check-layout` 0 errors and 0 warnings on 59 shapes, preview in the chat, `run-script` rows show their description. $0.32 for the turn, of which about $0.106 per photo (twice the figure of V-3; why was not looked into) |

**Faults found (2026-12-30).** (1) A create tool that fails while setting properties leaves its shape on the page and does not report it: `handleDrawShape` in `src/plugin/drawHandlers/shapeHandlers.js` creates the shape first and its `catch` does not remove it (3 of 3: font without that weight, unknown font, wrong fill). (2) `api.checkLayout` in the same script that draws a text misses "covered", because the text is still 1 x 1 px: `handleCheckLayout` in `src/plugin/reviewHandlers.js` does not wait for the layout (missed 2 of 2; found 2 of 2 after `waitForLayoutUpdate`) *Both repaired since. (1) Checked again (build 18:32:21Z of `ccb2821`): 5 of 5 failed creates left nothing on the page, but each answer wrongly said that the shape could not be removed; that answer is repaired since, and checked again (build 19:01:32Z of `dbcbb98`): 5 of 5 gave only the true reason. (2) Checked again (same build): "covered" found 3 of 3, script about 346 ms.*

## 9. Acceptance criteria

| ID | Criterion | Covers | Status |
|---|---|---|---|
| **AC-1** | In code mode the Drawer's tools include `run-script`, `describe-api`, `generate-image`, `set-image-from-url`; neither image tool is scriptable. | FR-1.1, FR-1.2 | Met (unit test) |
| **AC-2** | The Drawer prompt states the image rules and the fallback message. | FR-1.3, FR-1.4 | Met (unit test on the prompt) |
| **AC-3** | A 512 x 512 frame requests `1024x1024`; every gpt-image size meets the pixel budget; orientation is kept. | FR-2 | Met (Lean proof, model-based test, unit test); V-3 passed 2026-12-30 |
| **AC-4** | A text under a later opaque shape is reported as covered with the covering shape; the right order is quiet; a hero image's own children are not reported. | FR-3.1, FR-3.2 | Met (Lean proof, unit and model-based tests); V-2 passed 2026-12-30 |
| **AC-5** | Clipped, outside-parent and text-overlap cases are reported; content inside its clip, including 1 px thin shapes, is not. | FR-3.3 to FR-3.5 | Met (unit and model-based tests) |
| **AC-6** | The order flag is restored; an unknown id fails cleanly; the whole page is checked without `shapeId`. | FR-3.6, FR-3.9 | Met (unit tests with a fake Penpot) |
| **AC-7** | The chat result of `render-preview` holds no image bytes; the model gets text plus image; at most 8 cached; no export when the model cannot read images. | FR-4.2 to FR-4.4 | Met (Lean proof for the cache, unit and model-based tests) |
| **AC-8** | Export is called with `{ type: 'png', scale }` at the right scale; export errors become `success: false`. | FR-4.1, FR-4.5 | Met (unit tests); V-1 passed 2026-12-30 |
| **AC-9** | Drawer, Modifier and ComponentBuilder have both review tools and name `check-layout` in their prompts. | FR-5 | Met (unit test); V-4 passed 2026-12-30 with the Drawer |
| **AC-10** | The chat shows the preview with caption, alt text and a toggle; after a reload, a note; at most 20 kept. | FR-6 | Met (component and store tests); preview seen in the plugin 2026-12-30 (V-4) |
| **AC-11** | A `run-script` row shows the description in the collapsed row; without one, the leading comment, else "Script, N lines" marked as fallback; other tools show none; the prompt and input description ask for it; the schema still accepts a call without it. | FR-7 | Met (helper and row render tests); seen in the plugin 2026-12-30 (V-4) |

## 10. Formal verification

Model: [`specs/lean/srs5`](../../../specs/lean/srs5) (Lean 4.37.1, core library only, no Mathlib). Three modules:
- `Srs5/ImageSize.lean`: `pick`, the integer form of `pickImageSize` (w/h >= 1.2 is 5w >= 6h), the families' accepted sizes and OpenAI's custom-size rules (`budgetOk`).
- `Srs5/Layout.lean`: shapes in paint order with integer rectangles; `candidate` (opaque, painted later, not a descendant, overlapping) and `flagged` (the code's `above` list is not empty); `contains` and `clipped`.
- `Srs5/Cache.lean`: the preview cache as an insertion-ordered list with JavaScript `Map` semantics (an existing key is updated in place, a new key is appended, the oldest entries are dropped beyond 8).

These are proofs about the model for all inputs, not bounded checks. How closely the model matches the code is checked separately, with seeded random tests (§10.4), which are bounded.

### 10.1 Requirements covered

| Requirement | Theorem |
|---|---|
| FR-2.1 | `ImageSize.pick_supported`: for every family and every w, h, the result is an accepted size |
| FR-2.2 | `ImageSize.pick_gpt_budget`: every gpt-image result meets all custom-size rules; `old_512_rejected`: the old behaviour fails them for 512 x 512 |
| FR-2.3 | `ImageSize.pick_landscape`, `pick_portrait` |
| FR-3.1 | `Layout.right_order_quiet` (no false positive when every later overlapping opaque shape is inside the content), `Layout.full_cover_flagged` (a later opaque non-descendant that contains the content flags it) |
| FR-3.2 | `Layout.own_children_ignored` |
| FR-3.3 | `Layout.inside_not_clipped` |
| FR-3.1 fix text | `Layout.bring_to_front_fixes` (top-level case), `Layout.send_back_fixes` (removing or lowering the covering shapes clears the flag) |
| FR-4.3 | `Cache.remember_bounded` (at most 8 from any state), `Cache.remember_new_available` (a new preview is available right after its call) |

Concrete examples (`example ... := by decide`) show the label under a later card background is flagged, and with nothing after it is not.

### 10.2 Not covered (not formalized)

- FR-1 (tool lists and prompt text): checked by unit tests (AC-1, AC-2), not formalized.
- FR-2.4 and the OpenRouter path: no size logic to model.
- FR-3.1 thresholds (25%, 90%) and the 12 x 12 sampling: the model proves the candidate set; the measured coverage is checked by unit and model-based tests only.
- FR-3.4, FR-3.5 (outside-parent, text-overlap), FR-3.6 to FR-3.11 (flag handling, hidden shapes, output shape, limits, scriptability): unit tests only.
- FR-3.1 fix text inside nested boards: `bring_to_front_fixes` states the top-level case only. Within nested boards, the content, or its board, must be raised above the covering shape's subtree; not formalized.
- FR-4.1, FR-4.2, FR-4.4 to FR-4.6 (export, model output shape, vision gating, timeout, scriptability): unit tests only.
- FR-5 (prompts) and FR-6 (chat display, 20-image cap, layout and visual design): unit and component tests only; the visual result is not formalizable.
- FR-7 (script intent in the chat): text selection and display rules, checked by helper and render tests (AC-11); not formalized, as it is presentation and wording.
- NFR-1 to NFR-4, and §8 V-1 to V-4: need Penpot and a real model.

### 10.3 Checks (run from the repo root, 2026-12-18)

| Check | Command | Bounds | Result |
|---|---|---|---|
| Build | `npm run test:formal:srs5` (= `cd specs/lean/srs5 && lake build`); also part of `npm run test:formal` | none (proofs) | Pass: `Build completed successfully (11 jobs)` |
| No `sorry` | `grep -rn "sorry\|^axiom" specs/lean/srs5/Srs5 specs/lean/srs5/Srs5.lean` | none | No matches |
| Axioms | `#print axioms` for all 15 theorems (scratch file importing `Srs5`, run with `lake env lean`) | none | Only `propext`, `Classical.choice`, `Quot.sound`, or none. No `sorryAx` |
| Non-vacuity (mutants) | Copy the project, apply one `sed` change, run `lake env lean <file>` | one change each | 5 of 5 mutants break the targeted theorem (table below) |
| Model-based tests | `npx vitest run src/assets/__tests__/srs5.model.test.js` | seeds 5, 42, 7, 9; 5000 sizes x 3 families; 3000 random layouts of 2 to 8 shapes; 2000 clip cases; 200 sequences of 10 previews | Pass (4 tests) |

| Mutant | Change | Theorem that breaks |
|---|---|---|
| M1 | gpt-image landscape `1536x1024` -> `768x512` | `pick_gpt_budget` |
| M2 | landscape branch returns portrait | `pick_landscape` |
| M3 | `candidate` no longer excludes descendants | `own_children_ignored` |
| M4 | `trim` keeps everything | `remember_bounded` |
| M5 | `trim` drops everything | `remember_new_available` |

### 10.4 Model-based tests and what they found

`src/assets/__tests__/srs5.model.test.js` runs the real code on seeded random inputs and asserts each Lean theorem's statement on the result: `pick_supported`, `pick_gpt_budget` and orientation for `pickImageSize`; `right_order_quiet`, `own_children_ignored`, `full_cover_flagged` and `inside_not_clipped` for `analyzeLayout`; `remember_bounded` and `remember_new_available` for the `render-preview` cache.

The first run failed `inside_not_clipped`: a text 1 px high, fully inside its clipping board, was reported as clipped with 0% visible. The clipping check used the overlap helper, which treats anything 1 px or thinner as no overlap. The code now reports clipping only when the clip rectangle does not contain the content (the model's `clipped`), and measures the visible share with no edge tolerance. Regression tests: `layoutCheck.test.js`, "thin shapes".

A passing bounded check is evidence, not proof. The Lean theorems are proofs about the model; the link between model and code rests on the bounds in §10.3.

## 11. Implementation notes

| Part | Where | Commit |
|---|---|---|
| Drawer image tools and prompt (FR-1) | `src/assets/agents/drawerAgent.js` | `fc9f51d` |
| Image size (FR-2) | `src/utils/imageUtils.js` (`pickImageSize`), `src/assets/tools/imageTools.js` (input descriptions) | `1d12e5e` |
| Layout analysis (FR-3), pure | `src/plugin/layoutCheck.js` (`analyzeLayout`, `toLayoutNode`) | this change |
| Plugin handlers (FR-3, FR-4) | `src/plugin/reviewHandlers.js`; `CHECK_LAYOUT`, `RENDER_PREVIEW` in `src/types/types.js` and `src/plugin/dispatch.js` | this change |
| `check-layout` tool | `src/assets/tools/functionTools.js` | this change |
| `render-preview` tool, cache, model output, vision gate | `src/assets/tools/previewTools.js`; `toModelOutput` passed through in `src/stores/toolsStore.js`; `vision` on OpenRouter models in `src/stores/aiSetupLogic.js` | this change |
| Agent review steps (FR-5) | `drawerAgent.js`, `modifierAgent.js`, `componentBuilderAgent.js` | this change |
| Chat previews (FR-6) | `src/stores/previewImagesStore.js`, `src/components/Chat/ChatMessages/ToolCallDetails/PreviewImage.jsx`, `ToolCallDetails.jsx`, `ChatMessages.module.css` | this change |
| Tests | `src/plugin/__tests__/layoutCheck.test.js`, `reviewHandlers.test.js`; `src/assets/__tests__/previewTools.test.js`, `srs5.model.test.js`, `agentRuntime.test.js`; `src/utils/__tests__/imageSize.test.js`; `ToolCallDetails/__tests__/previewImage.test.jsx`; `vitest.config.js` now uses React's automatic JSX runtime | |
| Script intent (FR-7) | `scriptIntent` in `ToolCallDetails/scriptCallHelpers.js`, row in `ToolCallDetails.jsx`, styles in `ChatMessages.module.css`; prompt rule in `src/codeMode/prompt.js`; input description in `src/assets/tools/codeModeTools.js`; tests in `scriptCallHelpers.test.js`, `scriptIntentRow.test.jsx` | this change |
| Formal model | `specs/lean/srs5/`; `test:formal:srs5` in `package.json` | this change |
