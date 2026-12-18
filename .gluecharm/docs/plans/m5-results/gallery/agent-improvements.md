# Agent improvements from the design runs so far

Evidence: `gal/analysis.md` (5 code-mode runs: r1 Nova 199 s, r2 Flowly 243 s, r3 Wanderly 156 s cut by the spend cap, a2 Tasko 220 s, a3 Tasko 172 s), `gal/r1..r3_full.json`, `astra_run2/3_full.json`, `gal/p1..p5.txt`, `todo2_prompt.txt`, `.gluecharm/docs/plans/m5-results/README.md`, `srs-3.md` §16.7. Code read: `src/assets/agents/*.js`, `src/assets/tools/agentsTools.js`, `src/codeMode/prompt.js`, `src/codeMode/agentMode.js`, `src/stores/agentsStore.js`, `src/utils/agentUtils.js`, `src/e2e/E2EPanel.jsx`, `src/assets/tools/scriptableTools.js`.
Facts marked *(reported)* come from the run notes I was given, not from files I could check: gpt-4.1 drew empty boards and then asked for confirmation, and one run called `send-query-to-agent`.

## 1. What the runs tell us about each agent

| Agent | Exercised? | What the evidence supports |
|---|---|---|
| Drawer (`hybrid`, run as `code` by the E2E override, `E2EPanel.jsx:126-132`) | **Yes, the only one** | With a complete user brief it builds good multi-screen designs in 156 to 243 s, with 10 to 19 calls. Overhead is 31 to 45% of wall time. Every run starts with an inspection call (5 of 5), which follows `drawerAgent.js:48`. "Tokens on EVERY shape" (`:41`) made the model invent opacity tokens and loop over every shape (r1 #10, r2 #16). It redoes work after partial failures, which creates duplicate boards (r2, r3), and it reuses hard-coded ids. a2 used 19 of the 20 default steps. With gpt-4.1-mini: classic mode failed (20 steps, then a context overflow) and code mode needed 3 scripts and 83 s. gpt-4.1 drew empty boards and stopped to ask *(reported)*. It called `send-query-to-agent` *(reported)*. |
| Designer | Untested | Static risk: its core step `create-tokens-set` (`designerAgent.js:47`) goes through `tokenHandlers.js:27,43` (`addSet(name)`, `addToken(type,name,value)`). That call shape failed for the Drawer in 4 of 4 runs that created a set. The Designer's main output is therefore probably broken today. |
| Planner, ComponentBuilder, Modifier, Prototyper, Illustrator | Untested | Static observations only (see §2). |
| PenpotWizard, WebProjectsDirector | Untested | They have never been used to route a design brief. Their prompts require user validation after every step (`penpotWizardAgent.js:47-49`, `webprojectsDirectorAgent.js:48`). That rule would have produced the same "stop and ask" behaviour that the brief prompts had to suppress by hand ("Work fully autonomously…" in `p1.txt` and `todo2_prompt.txt`). |
| Hand-off plumbing | Static | `queryAgent` sends only `JSON.stringify({query})` (`agentUtils.js:59`). Nothing checks or uses the agents' `inputSchema`, such as the Drawer's `view/tokenSet/style` (`drawerAgent.js:24-28`) or the Planner's `projectDescription`. Every agent, including leaf and code-mode agents, gets `send-query-to-agent` and `pass-conversation-to-agent` (`agentsStore.js:59`, kept by `agentMode.js:44`). |

## 2. Per-agent changes (exact edits)

**Drawer (`src/assets/agents/drawerAgent.js`)**
- `:41` "Use tokens on EVERY shape you create. Call get-tokens-sets…". Replace with: "If a token set is active, bind tokens to brand colours, the font family and type sizes on the main shapes. Never create tokens only to satisfy this rule (no opacity or 'visible' tokens). In code mode, bind them in one pass at the end of each screen."
- `:48` "create a board … in a free area (use get-current-page to find an available spot)". Replace with: "Place new boards at the free origin given in the page summary of the first message. Call get-current-page only if no summary is given." This needs the page-summary injection from analysis.md §6 #6.
- `:4`, `:13`, `:32`: the role is written as "from the Planner's output … Components are already created by ComponentBuilder". Replace with: "You receive either a Planner view spec or a complete user brief. Treat a user brief as the spec. If no component is referenced, build everything inline."
- `:50` "Review with get-current-page and correct…". Replace with: "Verify once at the end: board names and sizes, children inside board bounds, no duplicate boards, no empty boards. Fix only what fails."
- Add `<autonomy>`: "Build until the brief is complete. Do not reply with a plan, do not ask for confirmation, and never stop with empty boards. Stop early only if a required input is missing or a tool error cannot be worked around, and then say exactly what is blocked."
- Add `<scope>`: "You are a leaf agent: never call send-query-to-agent or pass-conversation-to-agent." Back this with config, not only prose (see §3).
- `:21` `executionMode: 'hybrid'`. Change to `'code'`: hybrid keeps all 23 classic tools (about 35k tokens per request, srs-3 §16.7) on top of run-script, and only code mode was tested. Also add `maxSteps: 40` (see §4).

**Code-mode block (`src/codeMode/prompt.js`, shared by every hybrid or code agent)**
- `:16` "Use the ids returned by earlier calls". Replace with: "Inside one script, use the ids you just created. Across scripts, look shapes up by name (`findShapes`) and never paste ids from earlier outputs." Each run had 3 to 12 pasted ids.
- `:17` "keep scripts small". Replace with: "Use one script per screen or major section (up to about 5k characters)." One script per screen worked in all 5 runs.
- `:19`: append "Before re-creating any top-level board, check with `findShapes({ name })`. Continue from the failing statement and do not redo the whole script." This targets the r2 #3/#5 and r3 #2/#5 duplicates.
- `CHEAT_SHEET` (`:25-36`): add `penpot.createShapeFromSvg`, `penpot.group`, `shape.clone()`, `shadows`, gradient fills and `textDecoration` (verify this one first, because it failed in a2 and a3). Every run probed `typeof penpot.createShapeFromSvg` in call #0.
- Add the line "Step budget: N tool calls. Spend at most 1 call on inspection and 1 on verification."

**COMMON_AGENT_INSTRUCTIONS (`src/assets/tools/agentsTools.js:16`)**
- "Teamwork is essential: use the rest of the team agents whenever you need them." Replace with: "Delegate only when the task needs a capability you do not have. Capability agents do not delegate unless told to." Then add the autonomy rule: "If the request is complete enough to act on, act. Ask only when blocked: a required input is missing, the change would destroy existing user content, or an ambiguity would change the result."

**Designer (`designerAgent.js`)**: fix `tokenHandlers.js` before Designer is used (analysis #1). At `:37` "NEVER recommend styles from your own knowledge", add: "If the user gives explicit colours or fonts (as every gallery prompt did), use them verbatim and skip design-styles-rag." In the output (`:54`), require the exact token names that were created, so the Drawer can bind them without calling get-tokens-sets.

**Planner (`plannerAgent.js:41-45`)**: add "Name views `<n> <Title>` and lay them out left to right with 60 px gaps." This matches the naming in the briefs (`p1.txt`), which the verify steps depend on. Also add: "If the brief already lists screens and their contents, return them unchanged."

**ComponentBuilder (`componentBuilderAgent.js:42`)**: the fixed `x: -1100` COMPONENTS board can collide with existing content. Use the free origin from the page summary instead. Untested: run it in E2E before changing its mode.

**Illustrator / icons**: the Drawer hand-wrote SVG icon paths 6 to 14 times per run. `draw-icon` (`iconsTool.js:167`) exists, but it is not scriptable (it uses the network, `scriptableTools.js:1-2`) and it is not in the Drawer's toolIds. Choose one of two options: (a) a `ui.icon` helper in scripts backed by a bundled icon set (analysis #8), or (b) the Drawer names placeholders `icon/<name>` and the Illustrator fills them in a single post-pass. Both are untested.

**Prototyper, Modifier**: untested. The Prototyper (7 tools) can stay in `tools` mode. The Prototyper relies on name-to-id mapping (`prototyperAgent.js:34`), so the Drawer's naming rule above is a prerequisite.

## 3. Orchestration and hand-offs

- **Fast path for precise briefs.** Add this rule to both directors: if a brief names the screens, sizes, palette and contents (as in `p1..p5`), send it straight to the Drawer as one `send-query-to-agent` per run. Skip the Planner and the Designer, and skip "present the plan for validation". Use the full pipeline only for open-ended requests ("I need a banking app").
- **One pipeline order.** `designerAgent.js:5` says "Every complex project MUST start with the Designer", but `webprojectsDirectorAgent.js:41-42` calls the Planner before the Designer. Pick one order and write it in both places: Designer (tokens) → Planner (views) → ComponentBuilder (only if components exist) → Drawer, one view per call → Prototyper/Illustrator (optional).
- **Autonomy in the directors.** `penpotWizardAgent.js:47-49` ("Present the plan…", "request validation before continuing") and `webprojectsDirectorAgent.js:48`. Change these to: "Confirm once at the start, and only for open-ended requests. Then run the pipeline without stopping between steps."
- **Leaf agents do not delegate.** Add `delegates: false` to the Drawer, Modifier, ComponentBuilder, Prototyper, Illustrator and Planner. In `agentsStore.js:59`, use `[...(agent.delegates === false ? [] : AGENT_TOOL_IDS), ...]`. This removes the unnecessary `send-query-to-agent` call *(reported)* and two tool schemas from every request.
- **Typed hand-off.** `queryAgent` (`agentUtils.js:59`) should validate against the target's `inputSchema` when one exists, and send the fields to the agent (for example view, tokenSet, style). Then the Drawer always receives the token names and the style instead of free text.
- **Sub-agent results.** A sub-agent should return board names and ids, plus its own verify result, so that the director can decide whether to retry without inspecting the page.

## 4. Execution mode, models, steps and cost

| Agent | Now | Proposed | Reason |
|---|---|---|---|
| Drawer | hybrid | **code** | Tested and successful in code mode. Hybrid sends about 35k tokens of classic schemas per request, against about 6k in code mode. |
| ComponentBuilder, Modifier | tools (22 and 23 tools) | code, after one E2E run each | Same tool family as the Drawer and the same cost problem. Untested. |
| Designer | tools | tools (later code for bulk token sets) | Its RAG tools are not scriptable. |
| Planner, Prototyper, Illustrator, directors | tools | tools | Small tool sets. Their RAG, network and agent tools cannot run in scripts. |

- **Steps:** `new ToolLoopAgent({ model, instructions, tools })` at `agentsStore.js:149` (and `E2EPanel.jsx:131`) has no `stopWhen`, so the 20-step default applies. Add a per-agent `maxSteps` setting, passed as `stopWhen: stepCountIs(agent.maxSteps ?? 20)`: Drawer 40, ComponentBuilder and Modifier 30, directors 15. State the same budget in the prompt.
- **Cost cap:** add up `usage` in `onStepFinish`. Abort with the controlled-error path (commit 98b522f) when a per-run token cap is reached, so a run that hits the cap ends as `ok=false` with a recorded reason and is not cut off part-way (r3).
- **Models:** all agents share one model instance (`agentsStore.js:141`). Allow an optional per-agent `model`. Use a cheaper model for the Planner, Prototyper and directors (short text output). The Drawer needs a strong code model: gpt-4o-mini passed 0 of 9 strict code-mode checks, and gpt-4.1-mini passed 1 of 6 (§16.7). The gallery JSONs do not record which model produced the good designs. Record it (analysis §5).

## 5. Prioritised changes

| # | Change | Effort | Expected impact | How to verify |
|---|---|---|---|---|
| 1 | Fix `tokenHandlers` for plugin 1.7 (prerequisite for the Designer and for token binding) | S | Saves 2 to 7 calls and 20 to 40 s per run, and makes the Designer usable | Unit test; E2E Tasko run: no token diagnostic call after set creation |
| 2 | Drawer `:41` token rule rewrite | S | No opacity-token loops (r1 #10, r2 #16) | Grep the E2E scripts for `.visible`, `wander.solid` and all-shape token loops: 0 |
| 3 | Autonomy rule in COMMON instructions, the Drawer and the directors | S | No empty-board stops (gpt-4.1) | Re-run p1 on gpt-4.1 without the "Work fully autonomously" sentence: `ok=true`, 4 boards with children |
| 4 | `delegates: false` on leaf agents | S | No stray `send-query-to-agent`; smaller requests | E2E call list contains no agent tools; check tool count in the request |
| 5 | Drawer `executionMode: 'code'` | S | About 35k tokens fewer per request than hybrid | Benchmark input tokens, hybrid vs code, Drawer config |
| 6 | Per-agent `maxSteps` (Drawer 40) plus the budget stated in the prompt | S | No cut-offs at step 20 (a2 at 19 of 20) | E2E record `steps/limit`; a2-style run finishes with a summary |
| 7 | Code-mode prompt edits (name lookups, no-redo rule, extended cheat sheet) | S | No call #0 probe, fewer duplicate boards, replayable scripts | 3 repeats each of p1 and p2: 0 `getShapeById('<uuid>')` across scripts, 0 duplicate board names |
| 8 | Page-summary injection plus the Drawer `:48` rewrite | S | Saves 6 to 15 s and 1 or 2 calls | E2E: first call is a build script, not `getCurrentPage` |
| 9 | Fast path in the directors plus one pipeline order | M | Directors become usable for precise briefs without Planner/Designer overhead | E2E `agent-run` with `agentId: web-projects-director` and p1: exactly one Drawer delegation, wall time within 20% of a direct Drawer run |
| 10 | Typed hand-off (`inputSchema` used by `queryAgent`) | M | The Drawer gets token names and style reliably | Unit test on `queryAgent`; E2E full pipeline: the Drawer makes no get-tokens-sets call |
| 11 | Per-run token cap plus a per-agent model | M | No silent spend deaths; cheaper planning steps | Set a low cap in E2E: `ok=false` with reason `budget`; usage recorded per agent |
| 12 | First E2E runs for the Designer, Planner, ComponentBuilder, Prototyper and Illustrator | M–L | Turns the "untested" rows into evidence | One `agent-run` per agent with a fixed brief and rubric (analysis §5), 3 repeats |
