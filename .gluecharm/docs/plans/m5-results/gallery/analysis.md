# Code-mode E2E runs: learnings and diagnostics

Scope: 5 agent runs through the real chat agent (`drawer`, code mode, `run-script` + `describe-api`).
Data: `gal/r1_full.json` (Nova Bank, 4 screens), `gal/r2_full.json` (Flowly landing page), `gal/r3_full.json` (Wanderly, stopped by the spend cap), `astra_run2_full.json` and `astra_run3_full.json` (Tasko kit).
Code read: `src/codeMode/prompt.js`, `src/assets/tools/codeModeTools.js`, `src/stores/agentsStore.js`, `src/assets/agents/drawerAgent.js`, `src/e2e/E2EPanel.jsx`, `src/plugin/drawHandlers/tokenHandlers.js`, `node_modules/@penpot/plugin-types` 1.7.0, `node_modules/ai`.

**Main limit of this analysis:** the harness does not record tool outputs. `E2EPanel.agentRun` keeps only `name/status/tMs/input` (the `keys` list shows `output` existed but was dropped). Every call's `status` is the AI SDK tool state (`success`), not the script result. Failed scripts below are **inferred** from what the agent did next (a diagnostic call, then a redo of the same code), not from observed errors.

## 1. Where the time goes

| Run | Wall (s) | Calls | Code chars generated | Build (kept) | Inspect + describe | Token setup | Redo after failure | Fix-up / hack | Verify | Final text |
|---|---|---|---|---|---|---|---|---|---|---|
| r1 Nova | 199 | 12 | 19.6k | 4 calls, 116 s | 2+1, 19 s | 2, 21 s | 1, 14 s | – | 2, 23 s | 6 s |
| r2 Flowly | 243 | 18 | 24.7k | 8, 157 s | 3+2, 24 s | 1, 14 s | 2, 21 s | 1, 12 s | 1, 9 s | 6 s |
| r3 Wanderly | 156 | 10 | 15.0k | 3, 97 s | 3+1, 14 s | 1, 18 s | 2, 21 s | – | 0 | (spend cap) |
| a2 Tasko | 220 | 19 | 25.9k | 4, 120 s | 5+1, 25 s | 4, 20 s | 1, 22 s | 2, 14 s | 2, 13 s | 6 s |
| a3 Tasko | 172 | 10 | 21.0k | 4, 119 s | 3+1, 22 s | 0 (set existed) | 1, 17 s | – | 1, 8 s | 6 s |

(Time of a call = gap since the previous call's `tMs`. Call classification is manual, from the script content.)

- **The model writing code takes most of the time, not the scripts running.** Across all 69 calls, the gap fits `gap ≈ 3.7 s + 6.6 ms × chars of the new script` with **r = 0.95**, which is about 150 chars/s (about 38 output tokens/s). So a 4k-char screen script costs about 30 s, and a 100-char inspection still costs 3 to 8 s (round trip plus executing the previous script). Script runtime is hidden inside the 3.7 s floor and is not measured.
- **Each screen costs 26 to 34 s, consistently:** r1 30/28/28/30 s, a3 30/31/26/32 s, a2 30/28/29/34 s. Four mobile screens therefore have a floor of about 120 s unless the code gets shorter or is generated in parallel.
- **Overhead (everything except kept build calls) is 31 to 45% of wall time:** r1 83 s, r2 86 s, r3 59 s, a2 100 s, a3 53 s.
- **Time before the first kept screen content starts:** r1 54 s, r2 31 s, r3 36 s, a2 38 s, a3 15 s. a3 is fastest because the Tasko token set already existed, so it did no token work.
- **Boilerplate:** every build script re-declares the same helpers (`put/r/t/svg/icon/grad`). These are **16 to 28% of all generated code** (r1 28%, a3 22%, r3 19%, r2 18%, a2 16%), so about 3 to 5.5k chars, or 20 to 35 s per run.

## 2. Wasted calls and their root causes

**A. Token setup is broken for Penpot 1.7 (the biggest single waste).** `tokenHandlers.handleCreateTokensSet` calls `tokens.addSet(setName)` and `setProxy.addToken(type, name, value)`. Plugin-types 1.7.0 declares `addSet({ name, active })` and `addToken({ type, name, value })`, and the handler ignores the `activate` flag the agent passes.

- Evidence: in all 4 runs that created a set, the very next call is a token diagnostic (r1 #3, r2 #4, r3 #3–4, a2 #3).
- a2 then spent **calls #2–#8 (8.7 s → 37.8 s, 7 calls)** working out the native API. It read `String(c.addSet)` in #6, then succeeded with `c.addSet({name:'Tasko'})` and `s.addToken({type,name,value})` in #7–#8.
- r1/r2/r3 gave up on their own sets and applied **`tasko.visible`**, a token left over from a2 (r1 #10, r2 #5/#16, r3 #5). So the token library was not reset between runs, and the runs contaminated each other.

**B. The drawer prompt rule "Use tokens on EVERY shape" (drawerAgent.js:41) causes busywork in code mode.**

- To satisfy it, the agents invented a 100% opacity token (`nova.visible`, `flowly.visible`, `wander.solid`, `tasko.visible`) and applied it to every shape: r2 #16 loops over all shapes in chunks of 80 (12 s), and r1 #10 does the same.
- a2/a3 build scripts carry a per-colour "bucket" and an `applyTokens` loop at the end of every screen (24 and 18 token references).
- The same prompt's workflow ("use get-current-page to find an available spot") explains why **every run's call #0 is an inspection** (`getCurrentPage` + `getTokensSets` + `typeof penpot.createShapeFromSvg`).

**C. Partial failures lead to "inspect, then redo".** The script default is `onError: 'keep'`, so a failure leaves half-built output:

| Run | Failing call (inferred) | Likely cause (from the redo diff) | Cost |
|---|---|---|---|
| r1 | #2 boards+nav+tokens | token creation; #4 re-runs it with `try{createTokensSet}catch` | #3 + #4 + #5 = 25 s |
| r2 | #3 board+nav | `applyTokens('flowly.paper')`; #5 re-creates the **same "Flowly Landing" board at 0,0** | 13 s; probable duplicate board |
| r2 | #7 kanban mockup | unknown; #8 "Inspected partial dashboard", #9 re-creates from "New task action" on | 19 s |
| r3 | #2 boards+nav | `applyTokens('wander.canvas')` runs **after** 4 boards and nav were created; #5–#6 create 4 more boards and nav | 3 + 3 + 4 + 17 s; probable **8 boards** |
| a2 | #11 Home | `s.textDecoration='line-through'`; #13 replaces it with a "Strike /" rectangle | 7 + 22 s |
| a3 | #4 Home | same `textDecoration` (#6 wraps it in `try{}catch{}`, with a rectangle fallback) | 7 + 17 s |

The `textDecoration` failure repeats in 2 of 2 Tasko runs, although plugin-types declares the property. Either the guard or Penpot rejects it. Needs a unit test.

**D. Fix-up scripts after measuring.** a2 #10 re-centres text after reading the auto-width. a2 #17 resizes 14 kinds of icon: `createShapeFromSvg` with `viewBox="0 0 24 24"` came in at 24×24 whatever `width` was asked for (inferred from `if(z&&s.width==24)`). a3 used the same `i()` helper and never fixed it, so its 14-px clock icons are probably 24 px and overlap the time label 19 px to the right (a3 #4: clock at `81+w`, time at `100+w`). r2 #10 nudges the hero headline (`h[0].x=44; h[1].x=597`) after guessing widths.

**E. The model checks capabilities because the prompt omits them.** `typeof penpot.createShapeFromSvg` appears in 5 of 5 call #0s. The `CHEAT_SHEET` in prompt.js does not list `createShapeFromSvg`, `penpot.group`, `clone`, `shadows`, `fillColorGradient` or `textDecoration`, yet every build script uses them (createShapeFromSvg 6 to 14 times per run). `describe-api` was called once or twice per run just for token signatures (r2 also asked for `groupShapes`, then used raw `penpot.group`).

## 3. Recurring defects visible in the code

- **Hard-coded ids:** 3 to 12 `getShapeById('005c674d-…')` per run, copied from earlier outputs (the rule "Use the ids returned by earlier calls" encourages this). This is why replay fails. r2 also uses **positional** lookups (`b.children[4].children[1].children[0].clone()`, `b.children[0].children[2]`), which depend on z-order.
- **Text sized by guesswork:** fixed boxes `resize(w, z*1.45)` or `resize(w,20)`; manual `\n` wrapping (r2 #11/#12/#15); paragraphs split into two text shapes (a2 #14, a3 #7); strike widths guessed (`j==3?100:143`).
- **Coordinates:** every script repeats `s.x = board.x + x` (and `450+x`, `900+x`, `1350+x` in Tasko), which is error-prone.
- **Weak verification:** a2 #16/#18 and a3 #9 check only direct children against the hard-coded 390/844 size. r2 #17 checks one board. None detect overlap between siblings, clipped text, duplicate boards or empty groups. r3 never verified because it was cut off.
- **Step limit:** `ToolLoopAgent` defaults to `stepCountIs(20)` (node_modules/ai, index.mjs:9639) and the app does not override it (agentsStore.js:149, E2EPanel.jsx:131). a2 used **19 tool steps + 1 text step = the limit**. One more fix-up and the run would have ended with no summary.
- **Cost:** r3 hit the key's spend cap at 156 s, after 3 of 4 screens. Nothing records tokens or cost. Each extra inspection step resends the whole history (system prompt plus 15 to 26k chars of earlier code), so wasted steps cost money as well as time.

## 4. What would improve reliability and speed

- **Prompt (code-mode block plus drawer):**
  - In code mode, drop or soften "tokens on EVERY shape".
  - List `createShapeFromSvg`, `group`, `clone`, `shadows`, gradients and text decoration in the cheat sheet.
  - Say "look up shapes by **name** (`findShapes`), not by pasted ids".
  - Say "never re-create boards without first checking `createdShapeIds`".
  - Say "a page summary is provided; do not inspect".
  - State the step budget.
- **Context injection:** put the page summary (root boards, a free origin x, existing token sets) into the first turn. This removes call #0 (6 to 8 s, 5 of 5 runs).
- **Facade helpers (a `ui` namespace pre-loaded in the realm):**
  - `ui.place(parent, shape, x, y)` with **parent-relative** coordinates.
  - `ui.rect/text/svg` with fill, gradient, shadow and radius options.
  - `ui.icon(parent, nameOrPath, {x,y,size,color})` that sizes correctly, plus about 30 built-in stroke icons. Tab-bar, search, bell, plus, check and clock paths were re-invented in every run.
  - `ui.text(..., {maxWidth, align, autoHeight})` with a centre-after-measure step and a strikethrough that works.
  - `ui.screens(names, {w,h,gap})` to create screen boards.
  - `ui.applyPalette(root, palette)` to map fills to tokens in one call.
- **Batching:** one script per screen already works (about 4k chars each). The time to win is in boilerplate and setup, not in merging screens.
- **Verify step:** add `api.verifyLayout({boards})` that returns overflow, sibling overlaps, clipped text (text height vs content), duplicate names at the same position and missing required names. Add an optional PNG export per board (`shape.export`) fed back to a vision model once at the end.
- **Per-screen sub-tasks (hypothesis, untested):** generation, not execution, is the bottleneck, so generating the 4 screens in parallel (sub-agents sharing a `ui` kit and palette, with scripts serialised by the existing mutex) could cut the build phase from about 120 s to about 35 s.
- **Failure handling:** make the run-script error result name the failing statement and line, the shapes created so far and a hint to "continue from here, do not redo". Default to `rollback` for scripts that create top-level boards.

## 5. Harness and process improvements

- Record `output.success`, `error`, `logs`, `stats` (duration), `createdShapeIds.length` and the returned value (truncated) for every call. Record per-step token usage and cost (AI SDK `usage` / `totalUsage`), plus the model id and the executionMode.
- Reset between runs: a new page **and** a clean token library (or a fresh file). Today `tasko.*` tokens leak into every later run.
- Before a batch, check the remaining budget. Set a per-run token cap and stop cleanly with a recorded reason (r3 recorded the 429 text as `lastText` with `ok: true`).
- Capture one canvas screenshot per call (timeline) and per board at the end.
- Score each run with a rubric:
  - structural (boards with the right names and sizes and 60 px gaps; required elements by name; no overflow, overlap or duplicates; nothing clipped);
  - process (time to first content, redo count, overhead %, steps used / limit, cost);
  - visual (a vision-model or human score from 1 to 5).
- Run each prompt 3 or more times per model, because a single run cannot separate luck from the effect of a prompt change.
- Make replays robust: remap ids through `createdShapeIds` order, or (better) require name-based lookups.

## 6. Prioritised recommendations

| # | Recommendation | Effort | Expected impact (evidence) |
|---|---|---|---|
| 1 | Fix `handleCreateTokensSet` for plugin API 1.7 (`addSet({name,active})`, `addToken({type,name,value})`, honour `activate`) and add a test | S | Removes token diagnostics and redos: about 20 to 40 s and 2 to 7 calls per run (a2 #2–#8, r1 #2–#5, r3 #2–#6) |
| 2 | In code mode, drop "tokens on EVERY shape"; add `api/ui.applyPalette(root)` | S | Removes the opacity-token hack (r2 #16, r1 #10) and per-script token buckets |
| 3 | Harness: record outputs, script duration, usage/cost, model; reset page and tokens between runs | S | Makes every later diagnosis observed rather than inferred; stops cross-run pollution |
| 4 | Raise the step limit (`stopWhen: stepCountIs(40)`) and state the budget in the prompt | S | a2 finished at 19/20 steps |
| 5 | Extend the cheat sheet (`createShapeFromSvg`, `group`, `clone`, `shadows`, gradients, `textDecoration`) and add the name-lookup rule | S | Removes the capability probe in call #0 (5/5 runs), fewer hard-coded ids, replayable scripts |
| 6 | Inject a page and token summary into the first turn | S | Saves about 6 to 15 s and 1 or 2 calls per run |
| 7 | Pre-loaded `ui` helper kit (place relative, rect, text, svg, gradient, shadow, screens) | M | 16 to 28% less generated code, about 20 to 35 s per run, fewer coordinate bugs |
| 8 | `ui.icon` with correct sizing plus a built-in icon set | S–M | Removes icon resize fix-ups (a2 #17) and the probable 24-px icon overlap in a3 |
| 9 | Text helpers: fit or centre after measuring, auto-height paragraphs, working strikethrough | M | Removes the `textDecoration` redo (a2 #11–#13, a3 #4–#6, about 25 s each) and centring fix-ups (a2 #10) |
| 10 | Clearer partial-failure results plus rollback for board-creating scripts | M | Prevents duplicate boards (r2 #3/#5, r3 #2/#5) and blind redos |
| 11 | `api.verifyLayout` plus a per-board PNG check at the end | M–L | Real quality gate (current checks miss overlaps and clipping) |
| 12 | Rubric scoring, N repeats, budget preflight and per-run cap | M | Comparable experiments; no silent spend-cap deaths (r3) |
| 13 | Experiment: generate screens in parallel with sub-agents | L | Hypothesis: build phase about 120 s to about 35 s; needs testing |

Items 1 to 6 are all small and together target most of the 31 to 45% overhead measured above. Items 7 to 9 attack the generation floor (about 30 s per screen).
