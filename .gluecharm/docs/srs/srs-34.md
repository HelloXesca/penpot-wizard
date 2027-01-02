# SRS-34: A faster wizard

**Document ID:** SRS-34
**Title:** Less waiting between the message and the finished screens
**Version:** 0.21
**Status:** For review. The recording of phase 0 is built (FR-1.1, FR-1.2, FR-1.4), and the baseline was run on 2026-12-30 (FR-1.3, §10). The recording and trials S-1, S-2, S-6, S-7 and S-9 were tried in Penpot on 2026-12-30 (§6.2.1): phases 3, 5 and 6 may be built, phase 6 after the product owner has checked the labels of S-6. The three formal models pass (§9.3). **Phase 6 is built, and on in develop** (below). **Phase 5, last repair round (2027-01-01):** the repair by code is built (FR-9.2 to FR-9.4, FR-9.6, FR-10.3; §10) and passes offline. It had no button and no tool then. The comparison of pictures in Penpot is still open. **Third repair (2027-01-01):** code now makes only some kinds of fix (FR-9.2); AC-20's two thresholds are no longer met. **Part 6.3 is merged switched off:** no button and no tool, as only about a quarter of the findings with a fix on real trees are repaired, two marks of AC-20 are not met and one harm is left (§10). **Since part 6.16 (1 January 2027) the button Fix now is on in develop**, with the known faults of SRS-37 §3; the agent tools `fix-findings` and `adjust` are still not built.
**Phase 1 (FR-2 to FR-4):** built. Unit and component tests, the model test of FR-4 and both builds pass. Measured in Penpot on 2026-12-31 (§10): AC-3, AC-5 and AC-8 pass. The greeting, the drawing rate, the formatting in blocks and the memo bring a clear gain (NFR-6). The page summary (FR-3) brings a gain for the Drawer and none that is clear for the Modifier; it is now sent to the Drawer only (D-15, taken by the agents, to confirm). The product owner's blind comparison of the pictures (NFR-3) was done on 1 January 2027 (§10): 3 pairs better after, 4 better before, 2 the same. Still open: a try with a real mouse wheel or trackpad. The new texts are drafts for the product owner (FR-2, FR-3)
**Phase 2 (smaller requests and scripts for two more agents, FR-6):** built, measured and not kept on 2026-12-31, measured again on 2027-01-01 (part 6.8), and **on in develop since 1 January 2027 by the product owner's order** (part 6.16): scripts for ComponentBuilder and scripts for Modifier. Each has one line in `src/utils/switches.js`; the known faults are SRS-37 §3, numbers 18 and 31 (§10). The product owner decides each one again before a release to `main`. **The drawing helpers (FR-5) are removed by the owner's decision, 1 January 2027**; the reason is in §10
**Phase 4 (knowledge base, FR-7):** built. Unit tests, the build check and the fourth formal model pass. Tried in Penpot on 2026-12-31: AC-13 passes and the gain is clear for the first search of a session (§10, NFR-6), so the phase is kept
**Phase 3 (screens at the same time, FR-8):** built on 2026-12-31, repaired and tried in Penpot on 2027-01-01, merged switched off (part 6.4), and **on in develop since 1 January 2027 by the product owner's order (part 6.16), with the known faults listed in [the test guide](../../../docs/testing.md#before-a-release-to-main); the product owner decides again before a release to main**. The wrong "failed" in files with many layers is gone, and the free checks passed, except the one with another page opened, which did not count (§10). The runs with a model did not: on prompt B the screens were not clearly faster and cost 47% more (2 runs a side, §10). One more fault found in those runs, a loose shape that a failed script left on the page, is repaired (FR-8.13). The change of the script queue (no `Busy` after 5 s, FR-8.4) is on for all. Unit and component tests, the model test of FR-8, both builds and the parallel model pass (§9.3). The new texts (the tool's description, the block of the directors, the message and rules of a Drawer, the words in the chat) are drafts for the product owner. **Part 6.18:** each Drawer reviews in one round (FR-8.11); this version is not yet tried in Penpot
**Phase 5, engine (FR-9, FR-10):** **Since 1 January 2027 the button Fix now is on in develop** by the product owner's order (part 6.16), with the known faults of SRS-37 §3, numbers 14 to 16; the tools `fix-findings` and `adjust` are still not built, and the owner decides again before a release to main. It was first built behind no button and no tool. The unit tests of AC-19, AC-20, AC-21 and AC-23, the model test on the real code with its mutants and both builds pass. **Tried in Penpot on 2026-12-31 and kept switched off (D-7):** writing, checking and undo work, but on 3 of 3 screens the repaired page looks worse although its score is better (§10). The tools and the prompts are not built; the texts of the button are drafts for the product owner
**Phase 6 (fast edits, FR-11):** built, and **on in develop since 1 January 2027 by the product owner's order** (part 6.16): there is a row in Models, on at first, and FR-11.9 ("off at first") is set aside for develop only. The owner's check of the labels (AC-26) is still open, D-11 is provisional, and the product owner decides again before a release to main (`fastEdits` in `src/utils/switches.js`). Unit, component and turn tests, the model test with its mutants, the formal model and the production build pass (§9.3, §10). **Tried in Penpot on 2026-12-31** through the test build (§10): the normal state and the free checks pass; with a model, a good part of the messages still goes to the agent. AC-26 is not claimed. The new texts (the row in Models, the sentence in the chat, "Fast edit" over it) are drafts for the product owner
**Changed in 0.21:** the drawing helpers are removed (FR-5, D-6, AC-9; FR-8.12; §9.4, §10); the product owner's look at the pictures is recorded (NFR-3, NFR-4, AC-11, §10); a failed script of a Drawer leaves nothing loose on the page (FR-8.13, AC-31)
**Changed in 0.20:** a library is used while drawing (FR-8.12, AC-30), and the row of a stopped screen says only "Stopped" (FR-8.9, §10)
**Changed in 0.19:** "quieter" and "stronger" make nothing disappear, part 6.36 (FR-10.7, AC-29, §9.2, §10)
**Changed in 0.18:** repair of fast edits, part 6.29 (FR-10, FR-11, §7, §9, §10)
**Changed in 0.17:** phase 2 measured again and on in develop (§4 FR-5 and FR-6, §7, §9.4, §10)
**Changed in 0.16:** spike 6.19 on the drawing helpers (§9.2, §10)
**Changed in 0.15:** one review round for the Drawers of build-screens (FR-8.11, AC-28, §9.2, §10)
**Changed in 0.14:** spike 6.17 on several screens at once (§7, §9.2, §10)
**Changed in 0.13:** spike 6.20 on fast edits (§5, §7, §9, §10)
**Changed in 0.12:** phase 6 tried in Penpot (§7, §10)
**Changed in 0.11:** phase 6 as built, off (FR-11, §5, §7, §9, §10)
**Changed in 0.10:** phase 2 measured and not kept (§4 FR-5 and FR-6, §7 to §10)
**Changed in 0.9:** phase 2 as built (§8, §9.2, §9.4)
**Changed in 0.8:** phase 3 as built (§2.2, FR-3.1, FR-8, §5 to §10) and the engine of phase 5 as built (§2.2, §5, §6.1, §7 to §10)
**Changed in 0.7:** the page summary goes to the Drawer only (FR-3, D-15, §10)
**Changed in 0.6:** phase 1 as built (§2.2, FR-2 to FR-4, §5, §7 to §10)
**Changed in 0.5:** the baseline and the answer to D-10 (§10); the record also lists the calls in order (§2.2); three free or cheap measurements of the panel (§2.2, §10)
**Changed in 0.4:** what `agent-run` records and how the four prompts are kept (§2.2, FR-1); the order of the runs and the name of the test page (FR-1.3); columns of §10
**Changed in 0.3:** the estimate for ten screens now covers every improvement, also workers and provider settings (§4); a test of scripts on full pages (S-9)
**Changed in 0.2:** what other projects do with decision models and what we tried ourselves (§2.3, §2.4), fixes without the model (FR-9), edits by goal (FR-10), fast edits (FR-11), and a list of later ideas (§6.3). FR-2 to FR-8 are unchanged
**Last updated:** 2027-01-02
**Repository:** plugin `penpot-wizard`
**Depends on:** SRS-3 (code mode), SRS-6 (delegation), SRS-10 (pages, tool lists), SRS-12 (selection, clean names), SRS-14 (token records), SRS-15 and SRS-17 (page check and its fixes), SRS-16 and SRS-20 (decision model and its settings)
**Will amend, when built:** SRS-3 (time limit of a waiting script), SRS-6 (a second tool that delegates), SRS-10 FR-14 (tool lists), SRS-15 FR-5.6 (a second button), SRS-16 FR-1 and NFR-6 (a request without a picture, with shape names), SRS-20 FR-9 (a new switch), SRS-33 AC-3 (the greeting)

## 1. Purpose

The user waits too long for finished screens. Most of that time the model is writing code. This SRS makes the wizard ask for less code, take fewer steps and build several screens at once, and it removes delays the panel adds itself. Small repairs and edits are worked out by code instead of being written by the model. Every phase is measured before and after, and a change that brings no clear gain is not kept.

This is the one place for speed work. Ideas that are not planned yet are in §6.3.

## 2. State before this SRS

### 2.1 What was measured earlier

| Fact | Source |
|---|---|
| In 69 calls of 5 runs, a step took about 3.7 s plus 6.6 ms per character of the script (r = 0.95). A screen of 4,000 characters costs about 30 s | `plans/m5-results/gallery/analysis.md` §1 (18 December) |
| Everything that is not a build script was 31 to 45% of the time | Same |
| The same drawing helpers were written again in every build script: 16 to 28% of the code, 20 to 35 s per run | Same |
| All 5 runs began by inspecting the page: 6 to 8 s | Same, §2 E and §4 |
| A streaming answer of 20,000 characters keeps the panel busy 98% of the time | `docs/penpot-research/runtime-testing-plan.md`, T7 |
| Adding a message to a chat of 120 takes 209 ms | Same, T8 |
| The first knowledge base search takes 4 to 8 s, nearly all of it downloading the search model | Same, T9 |

The runs of 18 December are older than several fixes (Drawer in code mode, no delegation from leaf agents, new prompt rules). **They explain where time goes; they are not the baseline.** FR-1 makes a new one.

### 2.2 What the code does today

- **Greeting.** A new chat shows the agent's written `greeting` with no model call (FR-2). Before phase 1, every new chat sent a hidden message that asked the model to greet, and the user could not send until it ended. Chats from then still hold that message and send it with later messages.
- **Request size.** Characters of instructions and tool schemas per request, counted on 30 December with the code engine available. Tokens are characters / 4, not the provider's count.

| Agent | Tools | Characters | About tokens |
|---|---|---|---|
| Modifier | 53 | 236,925 | 59,200 |
| ComponentBuilder | 46 | 209,366 | 52,300 |
| Designer | 32 | 57,717 | 14,400 |
| PenpotWizard | 36 | 45,803 | 11,500 |
| WebProjectsDirector | 36 | 45,564 | 11,400 |
| Prototyper | 21 | 40,932 | 10,200 |
| Illustrator | 12 | 29,007 | 7,300 |
| Drawer | 12 | 27,534 | 6,900 |
| Planner | 8 | 23,258 | 5,800 |

- **Screens.** The AI SDK already runs several tool calls of one step at the same time, but no prompt asks a director to start several Drawers together.
- **Scripts.** One script runs at a time. Until FR-8.4 a second one waited 5 s and was then refused with `Busy`; now it waits its turn, or until Stop (`src/codeMode/runScript.js`, `createMutex`).
- **Text.** Until FR-4, every piece of streamed text redraws the whole answer (`src/utils/streamingMessageUtils.js`); FR-4.1 to FR-4.6 now limit this. A new message redraws every message (`MessageHistory.jsx`).
- **Knowledge base (before phase 4; FR-7 changes this).** Two searches at once load the same guide twice. Each of the two guides loads its own copy of the search model (`src/utils/ragUtils.js`). Files are unpacked with `pako`; the browser's `DecompressionStream` took 44 to 54 ms against 99 to 121 ms (Chromium in a container, 5 runs per file).
- **Measuring.** Every `agent-run` reply of the E2E build has `speed`, one record of the first turn (`src/e2e/speedRecord.js`): the values of FR-1.1, and the number of shapes at the top of the page before and after. A speed run starts only when the page probe answers and the page's name starts with `E2E-speed`; C also needs the board "1 Dashboard", and is refused with `clean`. With `speed: 'A'` to `'D'` the reply is `{ ok, speed }` only, so it holds no message or design content, and the run is kept in the browser (last 60). `speed-summary` gives the median, every value and a line for §10; `speed-clear` empties the list. The record also lists every call in order: tool, agent, start, end, size of the script and number of shapes it made, so the share of checks and repairs can be worked out. Four trial steps in `src/e2e/panelTimings.js` measure the panel: `panel-stream` (T7, also the number of draws and the usual time between them), `panel-chat` (T8), `panel-greeting` (also the number of answers started) and `panel-summary` (the page block of FR-3: time and counts). `speed-spike` checks the probe, the script queue and D's screen without a model.
- **Fixes and goal edits (phase 5, engine).** Planned in the panel: `src/utils/fixCopy.js` (the copy and its score), `fixPlan.js` (the linter's fixes as writes, the shapes left alone, the search), `goalEdits.js` (edits by goal) and `fixRun.js` (read, plan, write, check, settle). The plugin writes in `src/plugin/planWrite.js`, by two messages in one undo step: `PLAN_WRITE` compares what the plan expects and writes, `PLAN_SETTLE` keeps the change or puts the old values back. Nothing in the product calls them yet.

### 2.3 What other projects do with decision models

A decision model answers typed questions (pick one, yes or no, a score) in a fraction of a second and writes no text. The fast projects put it inside a loop in which code does the rest. All numbers are the authors' own.

| Project | How it works | Reported | Read |
|---|---|---|---|
| [Browser Use](https://github.com/browser-use/jev-ultrafast) | One request asks for the action and for the target of **every** possible action. Answers that are not needed are ignored. A small language model writes only what must be typed | A flight search in 7.1 s, with 17 decision requests and 2 text requests | README |
| [jev-browser](https://www.npmjs.com/package/jev-browser) | A language model sets a goal, the decision model does the steps, and a short status comes back instead of the page | 40 of 42 live tasks right | Package |
| [doom-jev](https://github.com/mikespins/doom-jev) | Code steers and reacts. The model picks one of 6 moves every 120 ms; late answers are dropped | About 8 decisions a second | README |
| [jev-snake](https://github.com/rumple/jev-snake) | Code plays out each safe move and describes the result in words. The model picks one | None found | Search results only |
| [Google A2UI](https://developers.googleblog.com/fast-reliable-a2ui/) | The model picks the parts of a screen, code draws it with placeholders, a small language model writes the words | Structure in 0.1 to 0.3 s, whole screen in 0.8 to 1.7 s | Package; times from search results |
| [jev-canvas](https://github.com/gaborishka/jev-canvas) | Drawing in tldraw by voice and pointing | About 350 ms per spoken word | Search results only |

**It does not work everywhere:**

| Finding | Source | Read |
|---|---|---|
| In 4,500 runs, success stayed close to the baseline in household tasks and fell more in two phone agents | [arXiv 2610.13092](https://arxiv.org/abs/2610.13092) | Abstract |
| Faster decisions, but fewer tasks solved, because errors add up over many steps | [arXiv 2610.03935](https://arxiv.org/abs/2610.03935) | Abstract |
| Leaving the choice of tool to a decision model cost 19 points of success when no confidence limit had been set from the agent's own runs | [arXiv 2610.21412](https://arxiv.org/abs/2610.21412) | Abstract |
| With a language model taking over when the answer is unsure: 95% success with 73% fewer calls to the strong model (100 tasks) | [arXiv 2609.26532](https://arxiv.org/abs/2609.26532) | Abstract |
| Good at judging what it is shown, poor at foreseeing what is not there | [arXiv 2610.01834](https://arxiv.org/abs/2610.01834) | Search results only |
| Tetris, where looking ahead matters: 167 points, against 2,333 for simple rules | [jev-arcade](https://github.com/CankatSarac/jev-arcade) | Search results only |

**What this SRS takes from it:**

1. Ask everything in one request, also what may not be needed.
2. Code looks ahead; a model only judges what is put in front of it.
3. No long chains of decisions. The language model takes over when an answer is unsure, with a limit measured on our own edits.
4. Code checks the result. A model never declares its own work done.

We also have something that browser agents lack: **an edit can be tried on a copy before the page is touched.**

### 2.4 What we tried ourselves

On 30 December, in Node, with throwaway scripts on the plain trees of the tests. Nothing ran in Penpot.

| Test | Result |
|---|---|
| Try 336 possible moves on the Search Results screen of SRS-17 (23 shapes) and lint each one | 0.5 s in all. 33 made the design better, 134 worse, 169 changed nothing |
| Apply the linter's own fixes one by one, keeping what helps, on the same screen (9 warnings) | 2 or 3 warnings left, depending on which fix is taken first. 0.1 to 0.3 s |
| The same on 20 copies of the clean screen, each with 4 shapes moved by a few pixels (120 warnings in all) | 2 left when following one sequence (21 ms per screen), 0 left when following the 4 best (64 ms) |
| Which findings of Search Results have a fix that code can carry out | All 9 warnings, 4 of the 9 hints |
| Size of one decision request: 11 questions and a table of shapes | About 1,000 tokens for 23 shapes, 2,400 for 89 and 4,800 for 199 (characters / 4) |
| Parameters of the 84 script tools that are free text | About 5% of 1,700, a rough count by name. The rest are lists, yes or no, existing shapes, colours, tokens and numbers |

From the browser model spike of 26 December (branch `spike/browser-ai-models`, `spike-results/browser-models/README.md`):

- `gpt-6-luna` answered 4 questions about a picture in 0.3 s (median) through our own `decisionClient.js`. The OpenRouter route, and so Jev, has never been tried.
- Penpot gives the plugin's iframe only clipboard permissions, so the plugin cannot use the microphone.

**Tried since, on 2026-12-30 (§6.2.1):** a decision model understands clear edits well enough on labels written by an agent (S-6), and the copy gave the same score as Penpot on half of the screens, and on 10 of 10 in a second, easier trial after a repair (S-7, §6.2.1).

## 3. Scope

**In scope**

| Phase | Content | Requirements |
|---|---|---|
| **0** | Baseline | FR-1 |
| **1** | Quick wins: greeting, page summary, streaming, chat drawing | FR-2 to FR-4 |
| **2** | Less to write and send: smaller requests, scripts for two more agents (the drawing helpers are removed) | FR-6 (FR-5 removed) |
| **3** | Screens at the same time | FR-8 |
| **4** | Knowledge base | FR-7 |
| **5** | Worked out by code: fixes without the model, edits by goal | FR-9, FR-10 |
| **6** | Fast edits with one decision request | FR-11 |

Phase 5 needs only phase 0, and no decision model. Phase 6 needs phase 5, a good result of S-6 and the product owner's yes to D-11.

Each phase is one or more parts of the four-role process in `CLAUDE.md` and is checked by the product owner before the next one.

**Out of scope**

- Service workers. They answer network requests and keep files, and the browser stops them when they are idle, so they cannot do the heavy work. The one file worth keeping is the search model, and FR-7.3 covers it.
- New WebAssembly code. The slow parts are the model, the network and drawing, not computing.
- Moving the knowledge base or QuickJS to a Web Worker. It removes freezes and saves no waiting time. Looked at again if a freeze over 100 ms is still measured after phase 4.
- Reads inside Penpot's tab (P1 to P9 of the runtime testing plan). Its tests T0 to T6 come first.
- Changing the model of a sub-agent: SRS-7 uses one model for the whole turn.
- Reasoning effort, OpenAI Fast mode, OpenRouter `:nitro` and prompt cache settings. They change cost or quality, so they are experiments first (§6.2).
- Letting a decision model run a whole task step by step (§2.3).
- The later ideas of §6.3.

## 4. Requirements

### FR-1: Baseline and measuring

- **FR-1.1** `agent-run` also records:
  - time to the first text or tool call of the model
  - time to the first shape on the page, also when a script draws it. A probe in the E2E plugin looks every 50 ms for a new shape at the top level of the open page; while a script runs it looks only when the script yields, so the time can be late by up to 5 s. Without the probe the time is the end of the first script or `create-` tool that drew, which is later than the shape. The record says which (`firstShapeSource`). A shape drawn inside a board that was already there (C, D) does not count
  - total time and number of model steps, per agent
  - input, cached input, output and reasoning tokens (from the SRS-14 records)
  - characters of script code
  - per script: time waiting for its turn, and time running
  - for phases 5 and 6: time to read, plan, write and check; findings fixed and left; whether code or the agent did the edit
- **FR-1.2** Four fixed prompts, kept in the repo:
  - **A, one screen:** "1 Dashboard" of the Nova Bank brief, sent to the Drawer
  - **B, four screens:** the whole Nova Bank brief (`.gluecharm/docs/plans/m5-results/gallery/p1.txt`), sent to WebProjectsDirector
  - **C, an edit:** a change of colour and spacing on the result of A, sent to the Modifier
  - **D, fix findings:** the message of "Ask the agent to fix these" for the Search Results screen (`srs17Fixtures.js`), sent to PenpotWizard
  - The texts are in `src/e2e/speedPrompts.js`. D's text holds shape ids, so it is made at run time: the run draws the screen, checks the page and takes the text of the button
- **FR-1.3** Each prompt runs 3 times before and 3 times after a phase that affects it, with the same model, level, Penpot version and an empty test page (for D, a page with only that screen). The median and all values are written in §10. The test page's name starts with `E2E-speed`; only such a page can be emptied by the run (`clean: true`). C edits what A left, so the runs are A, C, A, C, A, C. A, B and D start on an empty page, C on a page with the board of A. A turn stopped by the user, also during the automatic review, counts as failed; the record says if a review ran (`reviewed`).
- **FR-1.4** The records hold times, counts and names of tools. They hold no message, design content or key, and stay on the computer. Production builds do not contain the extra recording.
- **FR-1.5** The runs use the product owner's key and cost money, so each round starts only after they agree. On 30 December 2026 they agreed to paid runs within a budget.

### FR-2: Greeting without the model

- **FR-2.1** A new chat shows the agent's written `greeting` at once, as a message of that agent. No model is called and no hidden message is stored.
- **FR-2.2** An agent without a `greeting` (one the user made) gets: `I'm {name}. What would you like to do?`
- **FR-2.3** The user can type and send at once.
- **FR-2.4** The greeting has no cost entry. It is saved by the same rules as any message (SRS-33).
- **FR-2.5** Chats saved before this change open as before.

**Built.** `src/utils/greeting.js` and `createNewConversation`.

- The greeting is stored with `greeting: true` and is **not sent to the model**: some providers refuse a chat that starts with an assistant message, and it costs no tokens. The model therefore does not know that it greeted.
- It counts as one message (before, the hidden request and the answer counted as two), so the title of a chat can come one message later.
- No turn starts: no checkpoint, no skills, no project summary (SRS-23) and no usage record.
- **Drafts for the owner's review:** the nine `greeting.en` texts in `src/assets/agents/*Agent.js`, which the user now sees as they are, and `I'm {name}. What would you like to do?`.

### FR-3: Page summary

- **FR-3.1** A message to an agent on the page summary list carries a `<penpot-page>` block, so that the agent does not have to inspect the page first. The list holds the Drawer only (D-15). This also applies when the Drawer works as a sub-agent, with a new summary each time. All other agents get no block, and the prompts of the other built-in agents say nothing about it.
- **FR-3.2** Content: page name and id; up to 20 top-level boards with name, id, position and size, and how many more there are; the free place for a new board; up to 10 active token sets by name.
- **FR-3.3** The free place is 200 px to the right of everything at the top level of the page, at the height of the highest top-level board (of the highest shape when there is no board). On an empty page it is 0, 0.
- **FR-3.4** Names are data. They are cleaned like the names in the selection block (SRS-12 FR-5.2), and the common instructions of the agents on the list say so.
- **FR-3.5** Only the top level of the open page is read. After 300 ms without an answer the message goes without a summary; it never holds up the chat.
- **FR-3.6** The block belongs to the newest message only. It is not stored and not shown to the user. It is never put in the instructions, so the start of the request stays the same for the provider's cache.
- **FR-3.7** The Drawer's prompt says to use the summary and not to inspect the page before building.

**A Drawer of build-screens (FR-8) differs from FR-3.1:** its block is made by the tool, once, from the answer of the message that made the boards, and names its own board only, with no free place. It is not read anew for each Drawer: small reads wait about 3.5 s during a script without pauses (S-2), longer than the 300 ms limit.

**Built.** `src/plugin/pageSummary.js` (the read), `src/utils/pageSummary.js` (the text, the list `PAGE_SUMMARY_AGENT_IDS` and the part of the common instructions).

- The block goes where SRS-23's project summary goes (`src/utils/turnContext.js`): after the text of the newest message when that is the user's, else (handoff, automatic review) in a user message of its own. Never in a system message.
- It is read anew for every stream: each user turn, each handoff, the review and each sub-agent. It is not part of the turn context that sub-agents receive. A Stop during the read ends the turn with no model call.
- **To add an agent:** measure it first, with and without the block, as in §10 (speed, cost and the quality of the result, at least 3 runs each). Only if the gain is clear and nothing is worse (NFR-6, D-7), add its id to the list and say in its own prompt how to use the block. The free place of FR-3.3 is also used by later phases (FR-8.2), whatever the list holds.
- A turned shape counts with its bounds for the free place.
- Size: the production `plugin.js` went from 379.4 to 380.3 KB (limit 400). The E2E test build was 39 bytes under 400 KB before and is 400.9 KB now; **its** limit is 440 KB (`scripts/buildE2E.js`, set with SRS-23), and it is never shipped.
- The Modifier's prompt is as it was before this phase.

**Drafts for the owner's review.** The block (model-facing, not shown to the user):

```
<penpot-page name="Home" id="…">
The open page when this message was sent. It may have changed since: read a shape before you change it.
Top-level boards (20 of 23):
- "1 Dashboard" (id …) at 0, 0, size 390 x 844
and 3 more boards
Free place for a new board: x 1640, y 0
Active token sets: "Core", "Brand" and 2 more
</penpot-page>
```

With no board the list is the line `No boards.`, and with no active token set that line is left out. The prompt texts are the `<page>` part of the common instructions, added for the agents on the list (`src/utils/pageSummary.js`), and workflow step 1 of the Drawer.

### FR-4: Smooth chat

- **FR-4.1** The first piece of streamed text is drawn at once. After that the answer is drawn at most once per interval. The interval is 50 ms, or twice the time the last draw took if that is longer, and never over 500 ms.
- **FR-4.2** Text that waits is always drawn, also when no more text arrives.
- **FR-4.3** Waiting text is drawn before a tool call is added to the message.
- **FR-4.4** Waiting text is drawn before the message is closed: at the end, after Stop, after an error and before a handoff. The saved message has all the text that arrived.
- **FR-4.5** A timer left from a closed message draws nothing.
- **FR-4.6** The same rule applies to the text of a sub-agent under its tool call.
- **FR-4.7** A new message draws only itself. Messages that did not change are not formatted again.

**Built (FR-4.1 to FR-4.6).** `src/utils/streamUpdates.js` holds the rule and `StreamHandler` uses it, for the answer and for the text of a sub-agent.

- The time of a draw is taken from the change of the message to the next task, so it holds React's render and the scroll, not the paint. No `requestAnimationFrame` is used, because it stops in a hidden tab. A slow draw is known only after it: the interval that already runs is then made longer.
- The rate is per stream: when several sub-agents answer at once, each draws at its own rate.
- A draw made before another write of the stream starts the interval again.
- Waiting text is drawn before everything else the stream writes (tool call, tool result, tool error, error), not only before a tool call, and when the stream ends in any way.
- A handler draws only into the message that was streaming when it started. When that message is dropped from outside (the cancel dialog), its waiting text is dropped with it.
- Tested with fake timers (AC-6). The speed in Penpot is in §10 (AC-8).
- FR-4.7: each stored message is one memoised `MessageItem`. A reply with a search notice (SRS-23) is drawn again when the chat changes, but its text is not formatted again. The time of a new message in Penpot is in §10 (AC-8).
- While an answer streams, the chat follows its end only while the reader is there: a move up stops it, scrolling back to the end starts it again, and the user's own new message, another conversation, a new approval card and "Show in chat" move the chat as before. Tested with set scroll sizes (`ChatMessages.follow.test.jsx`) and in a browser with a stand-in stream, where one of ten scripted wheel notches was still pulled back; In Penpot, with a stand-in answer of 27,000 characters, a real Page Up key left the end and the view stayed there while the answer grew, and a real End key followed it again. Not tried with a real mouse wheel, trackpad or touch.
- While an answer streams it is formatted in blocks (`src/utils/markdownBlocks.js`): finished blocks are kept as formatted and only the last one is formatted again. The finished message is formatted whole, as before. Until the answer ends, a link or a footnote whose definition is in another block shows as plain text. This is only to meet NFR-2 and can be removed on its own. Tested: `markdownBlocks.test.js`, `StreamingMessageView.blocks.test.jsx`. Its gain in Penpot is in §10: without it the target of NFR-2 is just missed.

### FR-5: Drawing helpers for scripts (removed)

**Removed by the owner's decision, 1 January 2027.** The reason is what was measured (§10): requests with the helpers were slower and dearer, and in the 6 last runs the agent called none of them (spike 6.19). FR-5.1 to FR-5.5 (the object `ui`, its four helpers, its icons and its text in the prompt) are no longer requirements, and their code, switch (`drawingHelpers`), tests and build check are gone. Scripts draw with `api.*`.

### FR-6: Smaller requests

**On in develop** (1 January 2027, by the product owner's order, part 6.16): the switches are `scriptsModifier` and `scriptsComponentBuilder`, and FR-6.2 is met. ComponentBuilder met the number marks of its gate in the second measurement; the product owner compared the pictures of both on 1 January 2027 (FR-6.3, §10). Modifier did not meet its gate: with scripts it left a violet shape in 2 of 2 tries. With a script, an empty field inside `fills`, `strokes` or `shadows` of `propertiesToModify` counts as left out, as the model sends it in a tool call. The tools that ask on a card before they create stay normal tools, and so does ComponentBuilder's `create-page`.

- **FR-6.1** Modifier and ComponentBuilder work in code mode, as the Drawer does. Tools that scripts cannot use stay as normal tools. Since SRS-38 (part 6.26) they also keep `delete-shape` and `modify-tokens-set` as normal tools when they have them: only a tool call can ask the user before something protected is deleted.
- **FR-6.2** The instructions and tool schemas of every built-in agent are at most 60,000 characters, counted as in §2.2. A test fails when an agent goes over.
- **FR-6.3** An agent changes to code mode only if it passes the quality gate (NFR-3) on 5 fixed edits (Modifier) or 5 fixed components (ComponentBuilder). If it does not, it keeps its present mode, and this SRS says so.

### FR-7: Knowledge base

- **FR-7.1** A guide that is being loaded is loaded once; other searches wait for the same load. A load that failed can be tried again.
- **FR-7.2** Both guides share one search model.
- **FR-7.3** The search model is downloaded once and kept in the browser between sessions. If the browser does not allow it, it is downloaded as today. Depends on S-1.
- **FR-7.4** The model starts loading in the background after the first answer of a chat whose agent can search a guide. A failure there is silent; the search tries again.
- **FR-7.5** Files are unpacked with `DecompressionStream`, or with `pako` where that is missing.
- **FR-7.6** The knowledge base code is not loaded when the plugin opens.

How phase 4 does it:

- **The kept copy (FR-7.3)** is in the Cache API, cache `wizard-search-model-v1`, under the addresses the model loader asks for. The loader takes no address and no fetch function, so `fetch` is wrapped while the model loads, only for those two addresses, and put back after. A manifest with the size and SHA-256 of each file is written last. A copy with a missing file, another size or hash, a `model.json` without its list of weights, or one that the loader refuses is deleted and downloaded again. Without the Cache API, without room or on any write error the model is downloaded as before. One tab writes at a time. `navigator.storage.persist()` is not asked for, because it may show a question.
- **The background load (FR-7.4)** loads the model only, not the guides. It does not run after the greeting, after an answer with an error, or for an agent without a search tool. It starts when the panel is idle, and not if another answer has started by then (a handoff starts the next agent at once) or the user pressed Stop; the end of a later answer tries then. It is tried once per plugin session: after a try that failed, or whose copy could not be kept, there is no other background try in that session.
- **A time limit (FR-7.1).** A load is shared, so one that never ends would block every later search. A guide or the model that is not loaded after 180 s counts as failed and can be tried again. It is a total time, generous because the model is about 28 MB; on a line slower than about 1.3 Mbit/s the first search fails instead of waiting. What was already being downloaded is not stopped, and a kept copy is not deleted for being slow. The limit does not cover the calls to the Cache API.

### FR-8: Several screens at the same time

- **FR-8.1** The two directors get a tool `build-screens { style, screens: [{ name, width, height, content }] }`, for 2 to 8 screens. `style` is shared by all: colours, text sizes, spacing, token set and the parts that repeat, such as a tab bar. The directors' prompts say to use it when the screens are known.
- **FR-8.2** First, one message to the plugin creates an empty named board for every screen: in the order given, in one row from the free place (FR-3.3), 60 px apart. No Drawer starts before all boards exist. If they cannot be created, nothing starts and the tool says why.
- **FR-8.3** Each screen gets its own Drawer, with the style, its content, its board's id and the names of the other screens. At most 4 work at a time; the others wait. Each takes one call of the turn's budget and passes the checks of SRS-6. A screen without budget ends as failed.
- **FR-8.4** Scripts still run one at a time, in the order they arrive. A waiting script is no longer refused after 5 s. It waits until its turn or until Stop. Each script ahead of it has its own time limit, so the wait ends. A Drawer that ends gives its place back.
- **FR-8.5** A screen that fails does not stop the others.
- **FR-8.6** After Stop, no Drawer and no script starts, and the running ones are stopped.
- **FR-8.7** The tool returns when every screen has ended, with one result per screen: done, failed or stopped, the board's id, the layout check, and the reason if it failed.
- **FR-8.8** At the end, boards of this call with nothing in them are removed. A board with something in it always stays.
- **FR-8.9** A Drawer is told to draw only inside its board and to look only at its own board. The chat shows each screen's progress under its name.
- **FR-8.10** The page check of SRS-15 runs once, after all screens.
- **FR-8.11** A Drawer of `build-screens` reviews its screen in one round: the layout check, one picture, one repair, the layout check again. It goes on only while the layout check reports errors. It does not use `beauty-check`, `look-at` or `dismiss-suggestion`.
- **FR-8.12** In a file with library colours, text styles or components, the director is asked to name in the style the ones to use, and each Drawer is told to use them as it creates a layer (`libraryColorId`, `typographyId`, `place-component`) and to type a hex only for a colour the library lacks. What the user asked for comes first: with another look asked for, the library's items are not named or used. An id that was looked up is checked before it is used. Nothing is linked or recoloured after drawing.
- **FR-8.13** When a script of a Drawer of `build-screens` fails (an error, the time limit or Stop) and did not ask for `rollback`, the shapes it created that still lie loose on the page root are removed, with what is inside them, before its undo block is closed, so this adds no undo step. This includes a copy that `place-component` left loose, and also a part that the user drags out of a board onto the page while the script runs, if the script made it. What it made or changed inside a board stays, and so do the boards of the call. The reply does not list the removed shapes in `createdShapeIds`, and its error hint gives how many were removed, names the first ten and says that the rest is still there. What may be deleted is what SRS-3 FR-5.4 allows. A loose shape stays when: it is or holds a main component (its copies would lose their main); it holds a layer the script did not make, or was made out of such layers; the user has opened another page (Penpot ignores a removal on a page that is not open); a tool made it without recording it (the cases that a rollback names, FR-5.4), or a call was still running after the run had ended; the script ran on the second script engine (QuickJS), which does not do this; or the plugin was closed before the script ended. With `rollback` everything the script made is deleted, as in SRS-3 FR-5.3. **Stop:** the script that is running ends as failed, so its loose shapes go; finished parts in the boards stay, no later script starts (FR-8.6), and empty boards are removed (FR-8.8). A script that succeeds and leaves a loose shape is not covered by this requirement.

**Built, on in develop since 1 January 2027 by the product owner's order (part 6.16), with the known faults listed in [the test guide](../../../docs/testing.md#before-a-release-to-main); the product owner decides again before a release to main.** `BUILD_SCREENS_AGENT_IDS` (`screenBuild.js`) holds `web-projects-director` and `penpot-wizard` while `buildScreens` in `src/utils/switches.js` is true, so only they have the tool and its block. It was left empty after the runs of part 6.4 (§10). Also on for all: the tool-call row keeps its focus outline inside the row and cuts long names with an ellipsis in a narrow panel. Why it is still off is in §10. The change of the script queue (FR-8.4) does not depend on the switch: it is on for all.

`src/assets/tools/buildScreensTool.js` (the tool), `src/utils/screenBuild.js` (the limit of 4, the message of a Drawer, the block of the directors, the result), `src/plugin/screenBoards.js` (the boards), `src/codeMode/runScript.js` (the queue without a time limit), `src/utils/agentUtils.js`, `src/utils/pageSummary.js`, and `BuildScreensProgress.jsx` in the chat.

- **One switch.** The tool and the block are given to the agents of the list `BUILD_SCREENS_AGENT_IDS` (`screenBuild.js`), as the last part of their instructions; the director files are unchanged. An empty list takes both out. The tool is not offered to user-made agents.
- **One call per screen.** Under `build-screens` each screen has its own `build-screen` call, with its Drawer's calls inside, so a failure marks only that screen.
- **The 4 places are shared** by all `build-screens` calls of the panel.
- **The queue rule of FR-8.4 applies to every script,** not only to those of this tool. The board message and the removal of empty boards wait in the same queue.
- **A Drawer that drew nothing fails** ("Nothing was drawn inside its board.") and its board is removed. When the removal is refused or gets no answer (the user opened another page), the layers of each board are read without opening its page: a board with none is named as left on the page. A screen whose stream reported an error (for example a rate limit) also fails, with that text.
- **"Done" is said once the board is seen to hold something** (a read of at most 3 s as soon as its Drawer ends), so the count in the chat does not go back. A board with no layer leaves its screen failed.
- **A board that cannot be counted** (no answer, or the read ends before the board) says nothing about the screen. Its row stays Drawing, no other board is read so in this call, and the removal of the empty boards decides: kept is done, removed is failed. When the removal is refused or unanswered, the read made then decides, and a board it cannot count either is failed with "Could not be checked: <why>". Stop before the removal has answered makes such a screen stopped.
- **One review round (FR-8.11)** is two rules in the message of each Drawer (`DRAWER_RULES`), in the words measured in spike 6.17. The system prompt and the tools of the Drawer are unchanged, so a single screen and `send-query-to-agent` work as before. Nothing in code makes a Drawer follow the rules. The switch `buildScreens` takes them out with the tool.
- **A Drawer cut off at its step limit, or one that ends without text, has failed** (as with `send-query-to-agent`); its board stays when it holds something.
- **An empty board that Penpot did not remove** is named apart by the removal: its screen is failed and the board is counted as left on the page. **A board that is gone before the removal** is named too: a screen that is not done then fails with "Its board is gone: it was deleted during the build. Do not draw it again unless the user asks." When a screen "Could not be checked", the answer to the director says to look at its board, or to ask the user, before sending it to a Drawer again.
- **Another page during a build** (§5): the script of a screen carries the id of its board's page and the runner refuses to start it on another one. The screen fails with "The user opened another page. This screen is on page "<name>", so nothing was drawn." and its Drawer is ended.
- **Each Drawer has its own abort signal,** aborted when it ends, so no script of it waits or runs on. It gets the turn's project summary, not the selection block.
- The result's layout check is the plain plugin check of each board that stays, with counts only; after Stop there is none. The Drawer's report stays in the chat and is not in the answer to the director.
- Stop during the board message: the boards are made, no Drawer starts, and the empty boards are removed. A board message that times out leaves its boards on the page, as the tool has no ids for them.
- Size: the production `plugin.js` is 353.2 KB (limit 400), 0.9 KB more; the E2E build is 380.1 KB (limit 440).

### FR-9: Fixes without the model

Today "Ask the agent to fix these" writes a message for an agent, although the linter has often already worked out the change.

- **FR-9.1** The Page check list gets a button **Fix now**, and the agents that draw get a tool `fix-findings { shapeIds? }`. **Ask the agent to fix these** stays for what is left. The prompts of Drawer, Modifier and ComponentBuilder say to call the tool once after building, before repairing anything by hand. *As built (1 January 2027):* the button only, while `fixNow` in `src/utils/switches.js` is true. It is shown when an open finding of the list is of a kind that code makes (FR-9.2), and it works on what the list covers (the page, or the selected shapes), without the ignored and dismissed findings and without those the list hides because the user turned their level off; these are left by key, so a new finding of a hidden level still counts as harm. Its line goes when a later check lists a repaired finding again, as after an undo. It is off during a turn, another fix or a move, and stops when a turn starts or the page or file changes. The tool is not built.
- **FR-9.2** Code carries out a finding's `fix` when it gives the shape, the value and one of these actions: `move`, `align`, `inset`, `margin`, `resize`, `height`, `separate`, `spacing`, `padding`, `gap`, `radius`, `font-size`, `colour`. Findings with `none` or `use-value` (it does not say which property) stay for the agent or the user. **Only these kinds are made by code** (rule and action; `ALLOWED_KINDS` in `src/utils/fixPlan.js`, D-6.3-6): B-1 `move`, B-2 `align`, B-5 `font-size`, B-11 `font-size` and `move`, Q-1 `margin`, Q-2 `inset`, Q-4 `spacing`, Q-6 `resize`, Q-9 `font-size`. A finding of another kind keeps its text and "Ask the agent", and is left as `not-by-code`. **What is on a shape goes with it.** A later sibling **lies on** an earlier painted one (no text, no group) when it is not larger and its centre or most of its area is on it; the smallest such one is its surface. A floating button (round, 40 to 96 px, in the lower right corner of a surface ten times its size) lies on none. When a fix moves or resizes a shape whose parent has no layout and which covers less than 90% of it, what lies on it (also on what lies on it), and what is in a resized board without a layout, follows: it holds its left or right side, its top or bottom, or the middle; a plain shape that covers most of its surface's width or height holds both sides and is stretched with it. The only thing on a control (at most 80 px high), when it is a text, ends in the middle of its height, however far off it was. A shape the fix resizes grows away from the side it holds to on its surface (on a whole screen, only at the foot or the right edge). Text siblings in a row or column with one size and box get a new font size together or not at all, whatever their weight; siblings side by side of one type and size are resized together.
- **FR-9.3** Left alone: findings the user ignored or an agent dismissed, hidden and locked shapes, anything inside a component, and values that come from a token or the library. **Text styles (repaired 1 January 2027):** Penpot names no text style of a text (`typographyRefId` is undefined there), so the plugin writes no font size and no weight on a text whose font, size, weight, style, line height, letter spacing and case equal those of a text style of this file or of a connected library. It judges this when it writes; a fast edit then goes to the agent, once. A text that only happens to have the same values is left alone too, which is accepted. A property that reads `mixed` counts as equal: the plugin cannot tell. **What comparing cannot see:** a text that is still linked but whose values already differ from its style is still written. In real Penpot the link stays after a change of size or weight, nothing marks it, and a later change of the style silently undoes that change. A fill is safe. The position of a child of a group is not written (`in-group`): the plugin cannot write it yet. Such a fix is left and the others are made. A finding of a kind that code does not make (FR-9.2) is left as `not-by-code`.
- **FR-9.4** The plan is made in the panel, on a copy of the tree the lint has read. Every possible fix is tried on the copy and scored: layout errors first, then warnings, then hints. A fix is kept only if the score gets better. The 4 best sequences are followed side by side. The plan ends when nothing helps, after 20 fixes or after 300 ms. **Safety check** (`src/utils/fixGuard.js`): **nothing that a step touches may get worse**; else the step is not kept, whatever the score (`harm`), and when in doubt it is harm. The surface of a shape is as in FR-9.2, else the parent when painted or the region root, else the same one level up; a text counts by its letters. A shape is **in the middle** when its opposite insets differ by at most 2 px, and roughly so (not on a screen's own margins, not for what auto layout places, and across a surface not for a text that is not centred) by at most a quarter of their sum, between 4 and 8 px. Compared with the tree the lint read, these are harm:
  - **Edges:** a side brought closer than 16 px for a text (8 px on a surface at most 80 px high) or 8 px (4 px) for another shape, unless the shape only moved and its nearer side did not get closer (centring); a shape brought off its surface; a shape that hangs over an edge and hangs more or less than before; one pulled from one side of a card to the other; one that reached both edges and no longer does; a small square at the right of a screen (a floating button) that leaves its corner.
  - **Middle and held side:** a shape in the middle whose insets grow more than 2 px apart (not downwards on a whole screen); on a card, an inset on a side the shape holds to (both sides for a wide shape) that changes by more than 2 px. Allowed: the shape ends in the middle; it leaves a place that was too tight, by no more than needed; or, for a shape the fix moves itself on a card of the same size, it goes from an inset of its own to a margin on the 4 px grid that the card has elsewhere, or from off that grid into line with another shape.
  - **Behind:** any change to a shape under a see-through sheet across the screen (a dialog's scrim), or covered in part by a shape drawn later that is four times its size or more.
  - **Margins:** a `margin` move that keeps its size and spreads the left edges beside it further apart, or does not end on a left edge that a shape beside it has (it would only line up a right edge).
  - **Neighbours:** two close siblings that shared an edge or a middle no longer do (alike shapes may move into a new line one at a time); the space between two small ones changes by more than 2 px; three or more spread evenly are no longer so; alike shapes get different sizes or font sizes; a new overlap between two shapes of which neither is inside the other; letters cut.
- **FR-9.5** The plan is written with one message to the plugin, as one undo step. Before writing, the plugin compares the shapes with the values the plan started from. If one is different, nothing is written and the plan is made again, once.
- **FR-9.6** When Penpot has updated the layout, the shapes are read and scored again. If the score is not better than before, the old values are put back in the same undo step. If the user changed the page meanwhile, nothing is put back and the result says so: a change the user made is never overwritten. The old values are put back too when the real page shows harm as in FR-9.4 (`harm`).
- **FR-9.7** The user and the agent get a short result: what was fixed, what is left, and why. It includes the layout errors that are left, so the agent does not call `check-layout` as well.
- **FR-9.8** After Stop no plan and no write starts. A write that has begun is still checked (FR-9.6), so the page is not left half done.
- **FR-9.9** The lint itself still never changes the file (SRS-15 NFR-1). Fixing is a separate request that starts only from the button or an agent's tool call.

### FR-10: Edits by goal

The agent says what it wants in a few words, and code works out the numbers.

- **FR-10.1** The agents that draw get a tool `adjust { shapeIds, goal, amount, alike }`:
  - `goal`: `more-space`, `less-space`, `bigger`, `smaller`, `stronger`, `quieter` or `line-up`
  - `amount`: `a-little`, `clearly` or `a-lot`
  - `alike`: also change the shapes that repeat the same part
- **FR-10.2** Code makes up to 400 possible edits from values the design already uses: spacing steps, text sizes, colours and tokens.
- **FR-10.3** Each one is tried on the copy (FR-9.4). It is dropped if it goes the wrong way or adds a layout error or a warning. It is also dropped if it harms a shape on its surface (FR-9.4).
- **FR-10.4** Code takes the edit nearest to the asked amount, then the one with the best score, then the smallest change. If none is left, nothing is written and the tool says so.
- **FR-10.5** FR-9.3 and FR-9.5 to FR-9.8 apply. "Better" here means: nearer to the goal, with no new layout error or warning.
- **FR-10.6** The result is a status and what changed, in at most 500 characters. It does not repeat the shapes.
- **FR-10.7** (part 6.36) `stronger` and `quieter` change how much a shape stands out: the colour of a shape that is not a text goes to more or to less contrast with what is behind it; a text gets a heavier or lighter weight, or a colour with more or less contrast. **Nothing may disappear by it.** An edit is not offered when, after it, a shape has less contrast with what lies under its middle than before and under **1.05** (`SEEN_CONTRAST`, provisional), unless a border or a shadow that can be seen there shows it: `separates` of `beautyRules/paint.js`, given only a border that itself reaches 1.05 against the colour behind, and a drop shadow only where black of a quarter strength would reach 1.05 there (the tree holds no shadow colour, so no shadow counts on a nearly black background). This holds for the changed shapes, those changed as alike, the shapes lying on them and any other, whichever top board holds them. No text is spared the contrast rule (B-4) because it was asked for: one that passed stays passing, and one that failed is not made worse. With nothing left, nothing is written and the agent takes over. Limits: a drawn path counts as a box of its colour; a shape over a picture, a gradient or a turned or blended shape is not judged; only what lies under the middle of a shape counts; the floor is checked in the plan only, not again after writing.

*FR-10 as built after part 6.29 (1 January 2027):*

- **One list of harm (FR-10.3).** The plan drops an edit for every kind of harm the check after writing counts (`harmful` in `src/utils/fixGuard.js`), `apart`, `overlap`, `uneven`, `unlike` and `behind` too. Such an edit was written and taken back before; now the next value is tried. So a text is not made bigger than its equals in the same line.
- **The gap asked for (more and less space).** Between the shapes whose gap the edit changes (the children of the container, or the shapes spaced as a line), a changed gap is not harm, in the plan and in the check after writing. Every other harm counts: a shared line, overlap, leaving the container, gaps to shapes outside and in other containers. `goalGain.test.js`: on the whole screens and 400 random screens 537 of 4,044 spacing requests are taken, and their only damage is those gaps.
- **A text that is cut** is one whose lines do not fit its box, by the measure of Q-6 (`linesBox`, SRS-17 FR-7.1), not by the bounds of its letters; with sizes or line heights mixed, the bounds.
- **A fault that is there already may not grow (FR-9.4).** Lines that stick out may not stick out further, across or down. Two shapes that reach into each other may not reach deeper (the shorter side of what they share); a shape wholly on another may grow on it. A run of three or more whose steps differ by at most 4 px (B-3) may not get more uneven. A larger difference is not taken for a fault. No text may be left failing contrast (B-4) with a lower ratio than before, whether it failed before or not, also not by a new colour of what it lies on, unless its own colour is asked for.
- **Open question for the owner:** what should "Stand out less" do on a text that itself already fails contrast? Since part 6.36 no edit that makes it harder to read is offered, so the agent takes over. Not decided.
- **Several shapes (FR-10.1).** Equal siblings (type, size, font size) that are all asked for take one value and are judged as they will stand together; else each is picked by itself. When only some of a set of equals can change, none does (`unlike`).
- **One exception, in the plan and in the check:** one shape is lined up with a line that at least two of its siblings of the same type and size (texts: font size) already stand on. Its `anchor` and `apart` on the asked axis are then what was asked, as long as the space to the shape beside it stays at least what the shapes on that line have (8 px where they have no neighbour). Every other kind of harm and every other shape counts.
- **A fixed text box as high as its lines does not grow with its text.** Part 6.29 planned this and left it out: none of the 28 texts of the test page has such a box (§10).

### FR-11: Fast edits

A short request for one small change is understood by the decision model and carried out by code. The agent gets everything else.

- **FR-11.1** When **Fast edits** is on and a message has at most 300 characters and no attachment, the panel sends one decision request before the agent starts. It looks at the board of the selection, or at the only board of the page. With several boards and no selection, the agent gets the message at once.
- **FR-11.2** The request holds the message, the selection and a numbered table of up to 200 shapes: name, type, first 40 characters of text, size and colour. It has no picture.
- **FR-11.3** One request asks everything: the operation, the shape, only this one or all alike, the goal and amount of FR-10, a colour from the design, an edge to align to; and whether the message asks for more than one change, needs new words, or deletes something. Every list has "none of these". Answers the chosen operation does not need are ignored.
- **FR-11.4** The edit is carried out only if every answer it needs reaches its limit, it is one change, it needs no new words, it deletes nothing, and FR-9.3 allows the shape. Each question has its own limit, set from S-6 and kept in one versioned file with the questions, as in SRS-16 FR-13.
- **FR-11.5** Code carries it out with FR-10 or one existing tool, under FR-9.5 to FR-9.8. The chat shows a fixed sentence that says what changed. The message and that sentence stay in the conversation, so the agent knows about it later.
- **FR-11.6** In every other case the agent gets the message unchanged. This includes a failed request, no answer after 800 ms, and an edit that was put back. An answer that comes later, or after Stop, is ignored.
- **FR-11.7** A message is never carried out by both.
- **FR-11.8** One request per message: no loop and no retry.
- **FR-11.9** Fast edits has its own switch in Models > Decisions, off at first. Its text says that your message and the names, texts, sizes and colours of shapes are sent, and to whom: with Jev, to TypeSafe through OpenRouter. When it is off, nothing is sent. *Set aside for develop only, by the product owner's order of 1 January 2027:* the switch is **on at first** there, so the click that comes first is not asked for; the names and texts are sent only with the key the user has set up: to OpenAI, or with an OpenRouter key to OpenAI through OpenRouter, or to TypeSafe through OpenRouter when the decision model is Jev. A user who switched it off stays off. "Off at first" comes back at the gate before main.
- **FR-11.10** Names and texts are cleaned as in SRS-12 FR-5.2 and marked as data. An answer can only be an item of a list, so a text hidden in a layer can at worst cause one allowed edit, which undo takes back.
- **FR-11.11** The cost is recorded under "Fast edits" (SRS-14).
- **FR-11.12** `src/utils/decisionClient.js` stays the only code that sends decision requests. It learns to send one without a picture.

**Built.** FR-11 is built behind `fastEditsBuilt()`, whose value for a build is `fastEdits` in `src/utils/switches.js`: true in develop since 1 January 2027. Only tests and the trial step `panel-fastedit-set` of the test build call the setter. How the built code does it:

- **Where.** In the turn, after the user's message is stored and before anything goes to the agent; only for a message the user typed, not a hidden one and not the review round. It has at most 300 characters, is not a `/command` and has no attachment. More than 20 selected shapes: the agent. The two reads of the design have 400 ms together, the request 800 ms from the send (FR-11.6).
- **Taken.** The fixed sentence is stored as the answer, marked "Fast edit", and is sent to the model in later turns (FR-11.5). No agent is called, and there is no review round, no line about copied parts and no health check of the turn. The page is linted once, as after a turn.
- **Stop.** While deciding: nothing is written and the agent does not get the message. During the write: it is checked to its end; a change that stays is said in the chat; one that is put back ends the turn as stopped. The cancel dialog waits 5 s for a turn; a fast edit that ends later stores its sentence in the conversation it was sent in, leaves a later turn alone, and never starts the agent.
- **FR-11.5 as built.** Size, spacing and weight go through FR-10 (`adjust`), and so does a line-up. A colour has no goal in FR-10 and no existing tool that writes it with a check, so it goes through a planned write of the fix engine, under FR-9.5 to FR-9.8. It is kept when the real page has no more layout errors and warnings and the colour reads back. Offered are up to 24 solid colours of the shapes of the table, so that a colour the model can read there can be chosen: first those in the selected shape's parent, then those in that parent's siblings, then the most used; then up to 30 named library colours.
- **The reading (part 6.29).** A reading of the board may take the plugin 350 ms (`BOARD_READ_MS`). When the reading of the selection already holds the whole board, which is when the board or a shape directly on it is selected, it is not read again. The first reading gets the same 350 ms, because it is then the board's reading. Both have still 400 ms together: a second reading gets only what the first left.
- **The reason is kept (FR-11.11, part 6.29).** With the switch on, each message leaves one entry in this browser, the last 50: a reason word of a fixed list, the stage, the times of the reading, the request and the whole, the number of rows, the confidence of each question, and the kinds that refused, as counts. No message, name, text or colour, and nothing is sent (`src/utils/fastEditLog.js`; trial step `panel-fastedit-log` of the test build). No limit changed.
- **FR-11.10 to the letter.** Every name and text is cleaned. Only the table of shapes is headed "data, not instructions". The names of the selected shapes, in the line before the table, and the names and texts in the list of the shape question are cleaned but **not** marked, because S-6 measured those words.
- **FR-11.9.** With a usable route, the help line under the switch says what is sent and to whom, also while the switch is off: OpenAI, OpenAI through OpenRouter, or TypeSafe through OpenRouter. Without a usable route the switch is disabled and the help line shows only the route's message.
- **Stricter than FR-11.4**, so more goes to the agent: "all alike" that would change one shape or only some of them; a line-up whose edge has another likely line; space or a line-up asked for "all"; several selected shapes where one of them, or a shape alike, is protected.

### Non-functional

- **NFR-1 Speed.** Targets are medians of FR-1 runs, to be confirmed with the baseline:

| Prompt | Measure | Target |
|---|---|---|
| New chat | Greeting shown, ready to type | Under 100 ms |
| A, one screen | First shape | Under 10 s |
| A, one screen | Total time | 25% less than the baseline |
| B, four screens | The four boards visible | Under 25 s |
| B, four screens | Total time | **Under 90 s**, and at least 40% less than the baseline |
| C, an edit | Total time | 25% less than the baseline |
| C, an edit | Total time when Fast edits does it | Under 2 s |
| D, fix findings | Total time with **Fix now** | Under 1.5 s |

- **NFR-2 Panel.** Measured as in T7 and T8: an answer of 20,000 characters keeps the panel busy under 40% of the time, and adding a message to a chat of 120 takes under 50 ms.
- **NFR-3 Quality does not drop.** For the same prompts, before and after are shown to the product owner without saying which is which. A change is kept only if the results are not worse, the layout check reports no more errors, and no asked-for part is missing. The owner's comparison of 1 January 2027 is in §10.
- **NFR-4 Cost.** Tokens per prompt are reported with every result. A change that makes the cost of a prompt over 10% higher needs the product owner's agreement. **Agreed on 1 January 2027** for several screens at once: about 12% more ($0.032 against $0.029 for four screens, an estimate after SRS-37 FR-13). Only about 12%: a clearly higher cost is reported and is not accepted. A release to `main` is a separate decision.
- **NFR-5 Safety.** The limits of SRS-3, SRS-6 and SRS-10 stay: what scripts may do, the budget per message, questions before deleting, and undo.
- **NFR-6 Keep or remove.** A change stays only if its gain is larger than the spread between runs.
- **NFR-7 Privacy.** Phases 0 to 5 send nothing new to anyone. Phase 6 sends what FR-11.9 says, only when the user has turned it on (in develop since 1 January 2027: also while the user has not turned it off, see FR-11.9). With FR-7.4 the search model is also requested in chats that never search: the same request to the same hosts (`tfhub.dev`, `www.kaggle.com`, `storage.googleapis.com`) as today, with no data of the user in it. The background asks at most once per plugin session, also when that try fails or the copy cannot be kept; where the copy is kept, the model is downloaded once per browser while it lasts. A browser that cannot keep it downloads it once in each session with such a chat, and a search after a failed try asks again, as today.

### Where the 90 s comes from

An estimate with the formula of §2.1, not a measurement:

| Part of prompt B | Time |
|---|---|
| The director writes the style and 4 screens (about 2,000 characters) | 17 s |
| The slowest screen: 4,000 characters of code | 30 s |
| Its layout check, preview and report | 14 s |
| The director's answer | 6 s |
| **Sum** | **67 s** |

Questions to the user, repairs, slow answers and scripts waiting for each other come on top. The formula also depends on the model.

### What ten screens would gain

An estimate, not a measurement. No run of ten screens has been timed.

| Added in the order of the phases | Total time | Saves | Share of the saving | On its own |
|---|---|---|---|---|
| Today: a director gives each screen to a Drawer, one after another | about 12 min | | | |
| Phase 1: page summary (FR-3) | 11 min | 65 s | 12% | 65 s |
| Phase 2: `ui` helpers (FR-5, removed) | 10 min | 58 s | 10% | 58 s |
| Phase 3: parallel screens, 4 at a time (FR-8) | 3.2 min | 411 s | 75% | 497 s |
| Phase 5: fixes by code (FR-9) | 2.9 min | 17 s | 3% | 57 s |

- **Expect 3 to 4 minutes,** with the same margin as the 90 s of prompt B. That is about 3 to 4 times faster.
- **The parts overlap.** Once screens are drawn side by side, a second saved on every screen counts about 3 times instead of 10. Without phase 3 the total is about 9 min.
- **5 Drawers at a time** instead of 4 would save about 40 s more here: ten screens then take 2 rounds instead of 3 (D-14).
- **Assumed:** the formula of §2.1; 400 characters of brief and 650 of style per screen; per screen, 5 to 8 s of inspecting, 3,200 to 4,800 characters of code, 4 to 16 s of repairs, a check, a preview and a report; code fixes half to four fifths of the repairs.
- **Today may be faster than 12 min.** If one Drawer draws all ten screens, the runs of §2.1 suggest 7 to 9 min, and the gain is about 2 to 3 times.
- **Not counted:** questions to the user, a Planner or Designer run, images, components, and provider limits when several Drawers write at once. Two minutes of planning on both sides lower the gain from about 4 to about 3 times.
- **The largest unknown is Penpot itself.** In a test of 24 December, making components in batches of 100 went from 2 s for the first batch to 43 s for the twentieth. Scripts run one at a time, so phase 3 does not help here. If plain shapes slow down as much, ten screens of 90 shapes would need about 100 s of script time instead of 11 s, today and after the plan. S-9 measures it before phase 3.

**Everything else on the list, for the same ten screens:**

| Improvement | Saves here | What it is for |
|---|---|---|
| Written greeting (FR-2) | 4 to 6 s, before the user types | Every new chat |
| Streaming and chat drawing (FR-4) | About 0: the reports are short | Long answers. At 20,000 characters, 4 s of text took 6 to 12 s to show |
| Smaller requests (FR-6) | 0: no Modifier or ComponentBuilder here | Edits and components: faster starts, lower cost |
| Knowledge base (FR-7) | 4 to 8 s, once, if the director searches a guide | The first search of a session |
| Edits by goal, fast edits (FR-10, FR-11) | 0 | Changes after the build: 1 to 2 s for a small one |
| Service worker | 0 more than FR-7 | It could keep the search model and the guides in the browser. FR-7.3 does that without one |
| Web Worker for the knowledge base | 0 | No freeze of 0.2 to 0.6 s at the first search. The search takes as long as before |
| Web Worker for QuickJS | 0 | QuickJS is the backup engine. A script that hangs could no longer freeze the panel for up to 5 s |
| Web Worker for the page check and picture analysis | 0 | 22 to 58 ms each |
| New WebAssembly or Rust code | 0 | The search itself takes 0.4 ms |
| `DecompressionStream` (FR-7.5) | About 0.05 s, once | Part of FR-7 |
| Reading less in Penpot's tab (P1 to P9) | Unknown (S-9) | Large files |
| OpenAI Fast mode, OpenRouter `:nitro` (S-4) | 38 s more if the model writes 1.5 times as fast, 68 s if 2.5 times | Everything the model writes, at a higher price |
| Lower reasoning effort (S-3), more prompt cache (S-5) | About 8 s more for every 0.5 s a step gets shorter | Every step |

The last two rows start from the 2.9 min of the first table. The model speeds in them are examples. OpenAI names "up to 2.5 times" for one model in its [Fast mode](https://developers.openai.com/api/docs/guides/fast-mode); OpenRouter names no figure for [`:nitro`](https://openrouter.ai/docs/guides/routing/model-variants/nitro).

### Where the 1.5 s and 2 s come from

Also an estimate:

| Part | Time |
|---|---|
| Read the shapes (the limit of SRS-15) | 0.12 s |
| Make the plan (the limit of FR-9.4) | 0.3 s |
| Write 20 shapes at about 12 ms each (the time SRS-3 measured for creating one) | 0.25 s |
| Read and check again | 0.15 s |
| **Fix now** | **0.8 s** |
| The decision request (0.3 s measured with `gpt-6-luna`, limit 0.8 s) | 0.3 to 0.8 s |
| **Fast edits** | **1.1 to 1.6 s** |

## 5. Risks and limits

- **Screens may look less alike** when separate Drawers build them. `style` is the only thing they share. NFR-3 decides; one possible fix is to build the repeated parts first.
- **Nothing stops a script from drawing outside its board.** It is a rule in the prompt; the layout check only sees some cases.
- **The provider may refuse several calls at once** (rate limit). The SDK tries again; a screen that still fails is reported (FR-8.7).
- **A turn runs at most 80 scripts** for all agents together. 8 screens with 10 scripts each would reach it. The limit is not raised; the Drawer is told to use 2 to 4 scripts.
- **Pictures** (`look-at`, `render-preview`, the layout check's picture) of one Drawer wait for the scripts of the others (S-2), and a first picture that runs out of time turns pictures off for the message.
- **Steps and tokens per single Drawer are not recorded:** usage records carry the agent's id only, so the row `drawer` sums all of them.
- **A Drawer has no time limit of its own;** a provider that never answers holds the tool, as with `send-query-to-agent`.
- **More calls run when the user presses Stop**, so more tokens may be lost.
- **Fix now repairs less on large pages.** The plan stops after 300 ms (FR-9.4), and each step it tries is checked against the whole page, its contrast too. Above about 500 shapes one press makes fewer repairs, above about 1,800 often one or none. When something was repaired, pressing again goes on. When the time ends before the first repair, the user reads that the page is too large to fix at once. Measured in Node, not in Penpot.
- **Undo.** Each script is its own undo step, so scripts of different screens alternate in the history.
- **If the user changes page during a build,** `api.*` writes are refused by the check of SRS-10 FR-2.6, and a script of a screen does not start. **A script already running when the page changes is not covered:** its raw `penpot` calls can land on the new page. The page is checked once, at the start of the script. Empty boards then stay, and the result says how many.
- **The summary can be old** when the user edits during a turn, or another agent draws.
- **The greeting is not in the model's history**, so a reply to a question in it ("What do you need?") reaches the model without the question.
- **The page block changes the newest message only**, so in the next turn the provider's cache ends there, as with SRS-23's summary. At its largest (20 boards and 10 token sets with 80-character names) it is about 4,500 characters, about 1,100 tokens (characters / 4), on each request of the Drawer; with short names it is far less. Not measured on real pages.
- **The block does not stop a read.** The reading tools are still there; AC-5 measures whether the model uses them.
- **While an answer streams**, a link or footnote defined in another block shows as plain text until the answer ends (FR-4).
- **The greeting is in English only**, and always the same text.
- **Code mode may be worse for small edits**, because a script is longer than one tool call. FR-6.3 checks it.
- **The copy is not Penpot.** It does not model auto layout, text that wraps again, or constraints. FR-9.6 checks the real page, and S-7 measures how often the two differ.
- **Harm that the copy did not foresee puts back the whole plan** (FR-9.6): safe, but less useful. The safety check knows how shapes stand to their surface and their neighbours, not taste; the comparison of pictures decides. It refuses much: on whole screens more than half of the findings with a fix are left for the agent or the user (§10). What lies on what is worked out from boxes: a floating button of another shape or place, or something drawn later over a large panel, is taken for its content. A label beside a card drawn as a group does not follow it. The `moves` that agents read do not name the shapes that go with a moved surface. B-3 and Q-3 still report what only the engine refuses to do.
- **The copy models the simplest flex only** (as built): one line that does not wrap, children packed at the start, no margins, no fill sizes. A gap or padding fix in another layout does not improve the copy and is left to the agent.
- **A change that is put back leaves an undo step** that changes nothing.
- **Changes of the user that are not noticed or not apart.** A change to a shape that the plan does not write (nor its parent), made between the reading and the writing, is not noticed. The undo block is open between the write and the check, so an edit by the user in that moment joins the same step. A resize by hand during the wait for layout, of a shape that was just written, is not told apart from what the layout did; the same holds for a move by hand where a layout can move that shape (it is in a flex or grid board or in a group, or a board above it was resized).
- **A shape with a token is left alone whole**, and so are a component's root and turned shapes. Also left alone: a shape inside a locked or hidden parent, a radius where the four corners differ, and a resize of a shape whose size is fill or fit-content.
- **A check that cannot judge keeps the write** and says that it was not checked: the second reading fails, is of another page, or Penpot had not finished the layout. Nothing is planned from such a first reading; a Penpot that cannot report its layout at all (no `waitForLayoutUpdate`) gets no fix and no edit by goal, and is told so. A shape the user deleted, or another page opened, while the layout is awaited: the write stays and nothing is put back. A write that Penpot does not answer in time is reported as of unknown outcome.
- **An edit by goal for several shapes** changes each by its own value and names those it could not change. A shape alike is changed only when it starts from the same value and the new value takes it the asked way too, and padding and gaps are compared side by side. Shapes asked for and shapes already changed are not taken as alike. When the 300 ms are up, the shapes left are named and not tried. A group and a shape inside it are not written in one plan.
- **Tidy is not the same as good.** The linter measures order, not taste. A fix can remove something that was meant. The user can ignore a finding or undo, and NFR-3 decides.
- **Taking the best fix each time can get stuck** with a few warnings left (§2.4). Those go to the agent.
- **How well a decision model understands edits was tried only in S-6,** on invented screens and messages, with labels written by an agent (§6.2.1, AC-26). On real designs only 12 sentences on one dashboard were tried (§10). FR-9 and FR-10 do not depend on it.
- **"All alike" looks for shapes to leave as they are only among the siblings of the named shape** (FR-11, as built). A repeated shape elsewhere that differs a little, such as a wider label in one card, is missed and the rest are still changed.
- **"Left", "right", "top" and "bottom" mean the line of one neighbour within 24 px;** only "centre" can use the parent. With a neighbour 10 px away and the board's edge 50 px away, "left" takes the neighbour. When the parent's edge is as near or within 24 px, the message goes to the agent. On dense screens few line-ups are taken.
- **Several selected shapes** are lined up by the smallest change, which may not be the leftmost line. "Centre" is horizontal only.
- **A decision request that times out or fails has no cost entry,** though the provider may bill it.
- **Fast edits costs time when it does not take the message:** up to 400 ms for the readings and 800 ms for the request, and the reading of the page when code then refuses the edit. The share it takes is reported with the results.
- **OpenAI users get `gpt-6-luna`, not Jev.** Nearly all of §2.3 is about Jev.
- **Shape names and texts go to the provider of the decision model**, which SRS-16 rules out today (D-11).
- **Three runs are few.** Model times vary a lot. Results near a limit are run again.
- **The browser may remove the kept search model at any time.** Then it is downloaded once more.
- **The kept copy was tried on `localhost` only** (S-1, AC-13). Penpot's own address may keep storage apart per site; check again after deploy.
- **The files of the model are not pinned by hash.** The hashes find damage to our copy; they do not say what the server should send. This is as before.
- **A background load can add noise** to the speed runs of other phases (FR-1) in a new browser. No speed run was made with it.
- **The model library writes each search vector to the console** (`console.log` inside `@orama/plugin-embeddings`). Phase 4 does not change that.

## 6. Decisions and experiments

### 6.1 Decisions (proposed, for the product owner)

| ID | Decision |
|---|---|
| D-1 | One SRS for the plan, built and approved phase by phase |
| D-2 | The written greeting replaces the model's greeting |
| D-3 | 4 Drawers at a time. With 3, the fourth screen would have to wait for a place, and prompt B would miss its target. **As built:** 4 |
| D-4 | Boards are created by code before the Drawers start, so they cannot overlap and the user sees something early |
| D-5 | A failed screen keeps what was drawn. Only empty boards are removed |
| D-6 | Heroicons for `ui.icon` (removed with FR-5, 1 January 2027) |
| D-7 | Quality decides over speed: a faster result that looks worse is not kept (NFR-3) |
| D-8 | Fixes by code start only from the button or an agent's tool call, never by themselves |
| D-9 | 4 sequences side by side, 20 fixes and 300 ms at most (FR-9.4) |
| D-10 | The baseline decides whether phase 5 goes before phase 2: it does if repairs take a large part of A, B and D. **Measured (§10):** a large part of A and D, a small part of B. Proposed: phase 5 before phase 2 |
| D-11 | **Fast edits may send shape names and texts to the decision model.** SRS-16 NFR-6 promises today that no names are sent. Off at first. **Provisional for develop, 1 January 2027:** on at first, by the product owner's order |
| D-12 | No decision model runs a whole task step by step |
| D-13 | Fast edits uses the decision model chosen in Models (SRS-20 FR-9.3), Luna or Jev, each with its own limits. **Provisional for develop, 1 January 2027** |
| D-14 | **To decide:** 4 or 5 Drawers at a time (FR-8.3), and 8 or more screens per call (FR-8.1). As written, ten screens need two calls. **As built:** 4 and 8 |
| D-15 | **Taken by the agents, to confirm.** The page summary (FR-3) is sent to the Drawer only, by the rule of NFR-6 and D-7. Drawer: first shape 12.8 s with it, 20.5 s without. Modifier: no step saved, and 3 of 6 results had a serious fault with it against 0 of 6 without. The runs are few: the ranges of the Drawer only just miss each other (13.0 s against 13.6 s; 5 and 3 runs), and the faults of the Modifier may be chance. The other agents were not measured; the director, which draws prompt B itself, gets no summary either. To undo or widen it: the list in `src/utils/pageSummary.js` |
| D-16 | **Taken by the agents, to confirm,** in phase 3: (a) a Drawer of build-screens gets its page block from the tool, with its own board only (FR-3.1 asks for a new summary each time); (b) the queue without a time limit applies to every script; (c) a Drawer that drew nothing counts as failed and its board is removed; (d) `build-screens` is not offered to user-made agents |
| D-5.5-1 | **Taken by the agents, to confirm.** Layout warnings count as warnings in the score of FR-9.4, so a hint cannot be traded for a clipped text |
| D-5.5-2 | **Taken by the agents, to confirm.** The score is the sum over regions, each linted as a read of that board is |
| D-5.5-3 | **Taken by the agents, to confirm.** The copy places the children of the simplest flex again after a gap or padding fix; any other layout is marked as not modelled |
| D-5.5-4 | **Taken by the agents, to confirm.** Fewer than 4 sequences are followed when the clock is short |
| D-5.5-5 | **Taken by the agents, to confirm.** Two plugin messages in one undo block, write and then settle, because the score of FR-9.6 is worked out in the panel. An 8 s watchdog closes the block |
| D-5.5-6 | **Taken by the agents, to confirm.** A shape with any token is left alone whole, and a component's root too |
| D-5.5-7 | **Taken by the agents, to confirm.** FR-10 uses the 300 ms of FR-9.4; a-little, clearly and a-lot aim at the ratios 1.2, 1.5 and 2 |
| D-5.5-8 | **Taken by the agents, to confirm.** Token values are not yet candidate values of an edit by goal, and no token is linked |
| D-6.3-1 | **Taken by the agents, to confirm.** What lies on a card gives no side margin (SRS-17 FR-2.1) |
| D-6.3-2 | **Taken by the agents, to confirm.** Harm is a veto, not a part of the score: an error fixed could otherwise pay for it |
| D-6.3-4 | **Taken by the agents, to confirm.** What lies on a shape holds its side or the middle; a floating button is told by its shape and corner |
| D-6.3-5 | **Taken by the agents, to confirm.** When the safety check is unsure it refuses: a fix less is accepted, a worse screen is not |
| D-6.3-3 | **Taken by the agents, to confirm.** The owner's blind look (NFR-3) is replaced by two blind viewers |
| D-6.3-6 | **Taken by the agents, to confirm.** After three reviews still found harm, the engine is made narrower instead of getting more guards: only the kinds of FR-9.2 are made by code. Out for harm seen: paddings, radii, colours, `separate`, B-3 and B-6 `spacing`, Q-1 `move`, Q-5 `move`, Q-9 `resize`. Out as they repaired nothing alone or were not seen: Q-3 `height`, Q-12 `inset`, `gap` |

### 6.2 Experiments

| ID | Question | Needed for |
|---|---|---|
| S-1 | May we host or keep the search model? Licence, size, and does the browser keep it inside Penpot's iframe? | FR-7.3 |
| S-2 | Does Penpot give correct results when look, layout check and image calls of one Drawer run while another Drawer's script runs? | FR-8 |
| S-3 | How much time and quality does a lower reasoning effort change? | A later version |
| S-4 | What do OpenAI Fast mode and OpenRouter `:nitro` gain, and cost? They would be a choice of the user, off at first | A later version |
| S-5 | How much of the input is already read from the provider's cache? | A later version |
| S-6 | Does a decision model understand edits? 100 labelled edits on real screens, in English and Spanish: 50 to set the limits, 50 to check. Luna and Jev, with time and cost. This also tries the OpenRouter route (SRS-16 S-1) and its newer `v1` address. **It costs money and needs keys, so it starts after the product owner agrees** | FR-11 |
| S-7 | How often does the real page score differently from the copy? 10 screens, with auto layout and long texts | FR-9, FR-10 |
| S-8 | Can a decision model choose the parts of a whole screen well enough? | First idea of §6.3 |
| S-9 | How much slower do scripts get as the page fills? The same script with 0, 500, 1,000 and 2,000 plain shapes on the page, and how much of that is our own listing of shapes (T6 of the runtime testing plan) | FR-8 |

### 6.2.1 Results of the trials (2026-12-30)

Tried 2026-12-30 in Penpot (Chrome, e2e build of `62bb33c` plus the trial steps in `src/e2e/panelTrials.js`). Model `gpt-6-luna` at every level. File "E2E speed and trials", made for this.

| ID | Result | What it means for the build |
|---|---|---|
| Recording (FR-1) | **Pass.** The first shape is seen about 0.1 s after it is drawn (3 runs). Waiting and running time of two scripts are kept apart (the second waited 1,171 ms, as long as the first ran). `clear` works on an `E2E-speed` page and refuses on another page, where the shape stayed. The page of prompt D is drawn with 25 warnings and a request text of 5,285 characters. Every key has a value or a null that can be explained; agent rows add up to the totals; no prompt text is kept. Against the panel's Usage the record is short by exactly the greeting (52,103 tokens in), which it leaves out on purpose. A run that delegates gives the sub-agent its own row (5 steps, 2 scripts, both credited to it) | The baseline of FR-1.3 can be run |
| S-1 | **Pass.** The search model is Universal Sentence Encoder Lite, Apache 2.0, about 28.4 MB in 9 files. It is sent with `max-age=0`, so today it is downloaded again in each session. 25 MB in Cache API and in IndexedDB were both still there after a reload of Penpot, read back in 27 and 39 ms. The browser does not promise to keep them (`persisted` is false) | FR-7.3 and AC-13 can be built, with a download when the copy is gone. Tried on `localhost` only |
| S-2 | **Pass.** During a script that drew 120 shapes on board A (3 runs), the layout check, the page check, reading a shape and an image request on board B gave the same results as alone, and A was complete. The three small reads took 7 to 26 ms. `look-at` waits for the script: 6.8 to 7.3 s, against 2.3 to 2.5 s alone. During a script without pauses, small reads wait too (about 3.5 s) | Phase 3 (FR-8) may be built. Pictures of one Drawer wait for the scripts of the others |
| S-5 | **Seen on the way:** 90 to 95% of the input came from the provider's cache (4 runs) | Fewer steps save more time than shorter requests |
| S-6 | **Pass, with labels by an agent.** See the table below | Phase 6 may be built on this evidence, after the product owner has checked the labels (AC-26) and said yes to D-11 |
| S-7 | **Measured as far as possible** (FR-9 is not built). 10 screens: the copy and the real page scored the same on 5. On the other 5, all with auto layout, the real page had fewer warnings than the copy said (for example 6 became 4), and twice one hint more. On a dashboard drawn by an agent (122 shapes): 54 warnings before, 37 on the copy, 40 on the real page. No page became worse than before. Planning took 3 to 25 ms for 28 to 30 shapes and **1,544 ms for 122 shapes with 20 fixes** | Phase 5 can be built. FR-9.6 is needed: the copy is not exact with auto layout. The 300 ms of FR-9.4 does not hold on a full screen with one sequence, so the time limit must cut the search short. **Limit of this trial:** the reading of the real page asked for a wait for layout, which does not work today (SRS-15, FR-21.2, fault of 2026-12-30); only the wait for the save lay between writing and reading. Some of the differences with auto layout may come from that, so repeat S-7 after the repair (*repaired and repeated since, see "S-7, later the same day" below*). Not tried: 4 sequences side by side and putting back (AC-27 stays open) |
| S-9 | **Scripts get 3.2 times slower** from an empty page to 2,000 plain shapes. See the table below | Ten screens are slower at the end than at the start, but much less than the components of §5 |

**S-9.** A script that draws a board with 40 rectangles and waits for layout; median of 5. "Our listing" is `findShapes()`, which `scriptRunner.js` calls before and after each script.

| Shapes on the page | Script (ms) | Drawing alone (ms) | One listing (ms) | Our two listings, share of the script | Script that does nothing (ms) |
|---|---|---|---|---|---|
| 0 | 607 | 331 | 6 | 2% | 111 |
| 500 | 904 | 417 | 75 | 17% | 266 |
| 1,000 | 1,271 | 562 | 145 | 23% | 405 |
| 2,000 | 1,931 | 884 | 290 | 30% | 694 |

The first three script times are worked out: the time of the 6 listings that the trial script made itself is taken off. The same sum gives 1,927 ms for 2,000 shapes, and 1,931 ms was measured without them.

**S-6.** 100 edits in English and Spanish on 10 invented screens with numbered shape tables. **An agent wrote the edits and the labels, not a person**, and the messages are tidy. 50 edits set the limits; then the limits were frozen and 50 others, on other screens, checked them (40 that Fast edits could take, 10 that it must leave).

| Model and route | Taken | Right, of those taken | Median / longest time | Cost of 50 |
|---|---|---|---|---|
| Luna, OpenAI | 28 (56%) | 28 | 201 / 580 ms | $0.0122 |
| Luna, OpenRouter | 28 (56%) | 28 | 276 / 594 ms | about the same |
| Jev, OpenRouter | 26 (52%) | 26 | 191 / 525 ms | $0.0045 |
| Jev, OpenRouter's `v1` address | 23 (46%) | 23 | 182 / 317 ms | about the same |

With 28 of 28 right, the true share is above about 90% with 95% confidence; it does not prove 95%. Lists of 100 and 200 shapes were accepted and answered rightly. Limits, Luna: operation 0.95, shape 0.75, goal 0.95, amount 0.85, colour 0.5, edge 0.9, alike 0.95; several, words and deletes at most 0.05. Jev: operation 0.9, shape 0.7, goal 0.95, amount 0.55, colour 0.9, edge 0.95, alike 0.95; several and words at most 0.1, deletes at most 0.05.

**S-7, later the same day.** The wait for layout that the S-7 row calls broken is repaired since. *Run again on 2026-12-30 (`932545a`), 10 screens, 5 to 101 shapes, 5 of them with auto layout and wrapping texts: the copy and the real page gave **the same score on all 10**, and no box differed by more than 0.5 px. Only 5 screens had a fix to write, 2 of them with auto layout, so this is weaker than the first trial. Planning took 1 to 46 ms.*

**A cause of slow drawing that is not in this SRS.** A script that makes a text takes about 3 s longer than it needs to: 3,269 ms, against 300 ms when the same script ends with `await penpot.waitForLayoutUpdate(3000)` (median of 5). `scriptRunner.js:744` waits for the save without first waiting for layout. In a run of A this was about 15 to 18 s of 77 to 104 s. Proposed: wait for layout, with a limit, before the wait for the save. *Repaired since: after a script that wrote, the runner waits for layout (at most 3 s) before the wait for the save. Checked again (build 18:07:02Z of `0d82b45`, median of 5): a script that makes a text takes 245 ms and one that edits a text 240 ms, with `saved: true`.*

### 6.3 Later ideas

Not planned and not required. Kept here so that they are not lost.

| Idea | Comes from | What it could bring | Needed first |
|---|---|---|---|
| **Screens from ready-made parts.** A decision model picks the type of screen, its sections and its style; code draws it at once with placeholders; the language model writes only the words | Google A2UI; [Jev Paints](https://github.com/danmana/jev-paints), which picks a palette, a style and a composition in one request | Something to see within seconds, and far less code to write | A set of parts that look good; S-8 |
| **Several versions from one request.** The second and third choice of each answer give other designs | doom-jev also picks from the probabilities | Variety with no extra request | The idea above |
| **Offer the next step.** After two similar cards, offer the next ones, already lined up | "Next edit" in code editors; our rules B-11 and Q-7 already find repeats | Work saved for the user | FR-10; a test whether the offers annoy |
| **Same design, new data.** Only the texts and pictures of repeated parts change | Google A2UI skips the model when the shape of the data is the same | No drawing code for price or content changes | FR-10 |
| **Choose agent, skill and level in one request** before the first step | arXiv 2609.26532 | One model step less when a director only passes work on | S-6 |
| **Start while the user is still typing** | [A command palette](https://github.com/dabit3/macos-experiments/pull/250) that decides at every pause, in about 150 ms | The edit is ready when the user sends | FR-11; cost, and a yes to sending unsent text |
| **Edit by voice**, with the selection as the pointing finger | jev-canvas | Hands-free changes | **Blocked today:** Penpot gives the plugin's iframe no microphone |
| **A decision model in the browser** | Our spike of 26 December: a 15 MB image model with trained questions found 12 of 12 planted defects on synthetic screens, in 0.2 s in Node and 1.7 s in the iframe | No key, no cost, nothing sent | Real labelled screens; a test with text questions |

## 7. Acceptance criteria

Test titles carry `SRS-34 AC-n`.

**Part 6.3 (2027-01-01) is merged switched off:** no button and no tool. About a quarter of the findings with a fix on real trees are repaired, two marks of AC-20 are not met (its warning thresholds) and one harm is left (§10, `real-s7-6`). AC-22 stays open. **Since 1 January 2027 the button Fix now is on in develop** by the product owner's order (part 6.16), with the known faults of SRS-37 §3, numbers 14 to 16; the tools `fix-findings` and `adjust` are still not built, and the owner decides again before a release to main.

| ID | Criterion | Covers | Check |
|---|---|---|---|
| AC-1 | `agent-run` returns every value of FR-1.1, also for shapes drawn by a script; the records hold no content; a production build has no recording code | FR-1.1, FR-1.4 | Unit tests (`agentRun.test.js`, `commandChannel.test.js`, `speedRecord.test.js`, `speedPrompts.test.js`, `scriptTimings.test.js`, `e2eSrs34Probe.test.js`), search in the build (`seedNotInBundle.test.js`) |
| AC-2 | §10 has the baseline: 4 prompts, 3 runs each. **Met on 2026-12-30** | FR-1.2, FR-1.3 | Runs in Penpot |
| AC-3 | A new chat shows the greeting with no model call, no hidden message and no cost entry; the user can send at once; old chats open | FR-2 | Unit and component tests. **Passes:** `srs34.greeting.test.jsx`. Seen in Penpot (§10): the written text shows in 4 to 12 ms with no model call. That old chats open was checked only in the tests |
| AC-4 | The page block has the limits, the cleaned names and the free place of FR-3; it goes to the agents on the list only, whose instructions alone speak of it; it is missing after 300 ms; it is not stored and not in the instructions | FR-3 | Unit tests. **Passes:** `plugin/__tests__/pageSummary.test.js`, `utils/__tests__/pageSummary.test.js`, `srs34.pageSummary.turn.test.js`, `agentRuntime.test.js` (made-up page and plugin). Read from a real page in Penpot (§10) |
| AC-5 | In the runs of A after phase 1 (the Drawer, the one agent with the block), the first tool call is not an inspection of the page | FR-3.7 | Runs in Penpot. **Passes** (2026-12-31, §10): in 5 runs of 5 the first call reads skills, and no run inspects the page before it draws. Without the summary 5 runs of 6 did, with a script that was not the first call |
| AC-6 | With fake timers: draws per interval, all text drawn at the end, after Stop, error and handoff, text before a tool call, no late draw | FR-4.1 to FR-4.6 | Unit tests. **Passes:** `streamUpdates.test.js`, `streamingMessageUtils.updates.test.js`, `streamUpdates.model.test.js` |
| AC-7 | A new message in a chat of 120 formats one message | FR-4.7 | Component test. **Passes:** `MessageHistory.memo.test.jsx` (also with a search notice in the chat), `MessageItem.test.jsx` |
| AC-8 | NFR-2 is met | NFR-2 | T7 and T8 again. **Passes** (2026-12-31, §10): 20,000 characters keep the panel busy 7% of the time (5 to 7%), a new message in a chat of 120 takes 8.4 ms (8.2 to 9.2) |
| AC-9 | Removed with FR-5 by the owner's decision, 1 January 2027 (it was: `ui` gives the same shapes in both engines) | FR-5 | None. It passed while the helpers were there |
| AC-10 | Every built-in agent is within 60,000 characters | FR-6.2 | Unit test. **Met** since part 6.16: `requestSize.test.js` |
| AC-11 | The quality gate of Modifier and ComponentBuilder is recorded | FR-6.3 | Runs in Penpot, product owner. **Recorded** (§10). The owner compared the pictures on 1 January 2027: Modifier, C 1/2/0 and E2 to E5 0/0/4; Component Builder 3/1/1, and 5/5/5 in part 6.8 (new better / old better / same, §10). Both are on in develop before it |
| AC-12 | Two searches at once cause one load; both guides use one model; a failed load can be tried again; the start of the plugin does not load the code | FR-7 | Unit tests, build check. **Passes:** `ragUtils.test.js`, `ragUtils.model.test.js`, `ragWarmUp.test.js`, `ragWarmUp.turn.test.js`, `searchModelCache.test.js`, `ragTools.test.js`, `checkStartBundle.test.js`, `seedNotInBundle.test.js` and `npm run check:start` (part of `npm run build`). Seen in Penpot too: two searches at once made one load, and the second guide used the same model (§10). A retry after a failed load is only in the unit tests |
| AC-13 | A second session searches without downloading the model, if S-1 allows it | FR-7.3 | Browser check. **Passes** (2026-12-31, Penpot, `localhost` build, §10): after a reload of the tab the first search made no model request, also in the network list of the browser. `searchModelCache.test.js` covers the faults with a made-up Cache API |
| AC-14 | Boards are in one row, 60 px apart, right of everything, before any Drawer starts | FR-8.1, FR-8.2 | Unit tests. Built, switched off. **Passes:** `screenBoards.test.js`, `buildScreensTool.test.js`, `buildScreens.agents.test.js`, `buildScreens.model.test.js`. Seen in Penpot with stand-in Drawers (§10) |
| AC-15 | Never over 4 Drawers and never over the budget; scripts one at a time, in order, none refused as `Busy` | FR-8.3, FR-8.4 | Unit tests. Built, switched off. **Passes:** `screenBuild.test.js`, `buildScreensTool.test.js`, `runScript.test.js`, `buildScreens.model.test.js`. Seen in Penpot with stand-in Drawers (§10) |
| AC-16 | One failure leaves the others alone; after Stop nothing starts; one result per screen; only empty boards of this call are removed | FR-8.5 to FR-8.8 | Unit tests. Built, switched off. **Passes:** `buildScreensTool.test.js`, `screenBoards.test.js`, `buildScreens.model.test.js`. Seen in Penpot with stand-in Drawers (§10) |
| AC-17 | The page check runs once, after the last screen | FR-8.10 | Unit test. Built, switched off. **Passes:** `srs34.pageCheckOnce.test.js` |
| AC-18 | NFR-1, NFR-3 and NFR-4 are met for A, B, C and D | NFR-1, NFR-3, NFR-4 | Runs in Penpot, product owner. **Not met.** Only B was measured, 2 runs a side: not clearly faster, median after 98.9 s (NFR-1 asks under 90 s), mean cost 47% higher (§10). A, C and D were not measured. Spike 6.17 (§10) tried Drawers that review in one round, 3 runs, in a test build: median 66.5 s, lower cost than one agent, no layout errors. Part 6.18 built it (FR-8.11); it is not yet tried in Penpot. Looks: in the owner's blind comparison of 1 January 2027 all pairs of one agent against one review round, and of the runs of part 6.4, look about the same. The extra cost of about 12% is agreed (NFR-4) |
| AC-19 | Every action of FR-9.2 gives the expected copy; findings and shapes of FR-9.3 are never touched | FR-9.2, FR-9.3 | Unit tests. **Passes:** `fixCopy.test.js`, `fixPlan.actions.test.js`; `fixScreens.test.js`. For text styles it was marked as passing without proof until 1 January 2027 (the test made up a field that Penpot does not give); since then `planWrite.test.js` and `fastEditDuringMove.test.js`, on the fake Penpot |
| AC-20 | Every step of a plan improves the score, and the limits hold. Search Results ends with at most 3 warnings and no new layout error; 20 screens with moved shapes end with at most 2 warnings in all | FR-9.4 | Unit tests (`fixPlan.search.test.js`). Steps, limits and no new layout error **pass**. The two thresholds **are not met** with the kinds of FR-9.2: Search Results ends with 9 warnings (from 10) and the 20 screens with 50 (from 76). With every kind allowed, as the search itself is tested, they end with 7 (3 before the margin rule of the third review) and 2. Random screens with nothing worse: `fixRandom.test.js`, two generators with a judge each, 200 seeds each (`FIX_SEEDS=2000` for the full mark). Whole screens, with no shape harmed: `fixScreens.test.js`. A low label in a button is centred, but the button is no longer grown (Q-9 `resize` is out) |
| AC-21 | One undo step. A changed shape: nothing written, one new plan. A worse real page: old values back. A change by the user: never overwritten. After Stop: nothing starts | FR-9.5, FR-9.6, FR-9.8 | Unit tests with the fake Penpot, then in Penpot. **Passes** with the fake Penpot: `planWrite.test.js`, `fixRun.test.js`, `fixRun.model.test.js`. In Penpot: open (§10) |
| AC-22 | The button and the tool say what was fixed and what is left; the lint alone never writes | FR-9.1, FR-9.7, FR-9.9 | Component and unit tests. **Button half met** (1 January 2027): `FixNow.test.jsx`, `fixNow.plugin.test.js` (one undo block; a check never writes), `fixRun.test.js`. Open: the tool; not tried in Penpot |
| AC-23 | For every goal and amount the edit goes the right way, uses values of the design and adds no layout error or warning; "nothing fits" writes nothing; the result has at most 500 characters | FR-10 | Unit tests. **Passes:** `goalEdits.test.js` |
| AC-24 | With the switch off nothing is sent. With it on: one request, the limits and cleaned names of FR-11.2 and FR-11.10, no picture, a cost entry | FR-11.1 to FR-11.3, FR-11.8 to FR-11.12, NFR-7 | Unit tests |
| AC-25 | An unsure answer, two changes, new words, a deletion, an error, 800 ms or a change that was put back: the agent gets the message unchanged. A late answer does nothing. Never both | FR-11.4 to FR-11.7 | Unit tests |
| AC-26 | On the 50 check edits of S-6, at least 95% of the edits that Fast edits carries out are right. The share it takes is recorded | FR-11.4 | S-6, product owner |
| AC-27 | S-7 is recorded, and FR-9.6 put back every change that did not help | FR-9.6 | Runs in Penpot. **Recorded** (§10): put-back works; the phase is off for the way results look |
| AC-28 | A Drawer of build-screens has the rules of one review round: no `beauty-check`, `look-at` or `dismiss-suggestion`, and more work only while the layout check reports errors | FR-8.11 | Unit test of the text, and the calls counted in Penpot. **Passes:** `screenBuild.test.js`. In Penpot: open (§10) |
| AC-29 | "quieter" and "stronger" offer no edit that leaves a shape, or one lying on it, under 1.05 of contrast where it could be seen before; a border or a shadow that shows it is the exception; a text asked for is not taken under B-4, nor made worse when it fails already | FR-10.7 | Unit tests (`goalEdits.test.js`). **Passes**. In Penpot, 2 January 2027: "quieter" on four cards, 2 of 2 |
| AC-30 | The description of `build-screens` asks for the library's colours, text styles and components by name; a Drawer's rules name the calls that create a linked layer, and those calls link it, keep a see-through fill see-through and change nothing else | FR-8.12 | Unit test that runs the named calls on a stand-in Penpot. **Passes:** `screenBuild.library.test.js`. What a model does with it, 2 January 2027: 32 to 67 linked layers per screen, and 0 to 6 single library colours typed (§10) |
| AC-31 | After a failed script of a Drawer (error, time limit, Stop) no shape of it lies loose on the page; finished parts and replaced parts in the board stay; a loose copy made by `place-component` goes; a loose shape that is or holds a main component, or holds another layer, stays, as do the user's and another agent's layers; the reply names what was removed; it is one undo block | FR-8.13 | Unit tests with the real tool, plugin engine and script runner. **Passes:** `buildScreens.page.test.js`. In Penpot, 2 January 2027: a loose rectangle, a loose copy and a loose main component, 2 of 2; the undo of the main component case was tried once |

**Part 6.29.** AC-23 also: `goalGain.test.js` (no picked edit does harm on the saved page, the whole screens and random screens) and `lineUpAlike.test.js`. AC-24 also: `fastEditReading.test.js` (boards of 600 and 850 shapes are read once, within 400 ms on a made-up clock). AC-25 also: `fastEditLog.test.js`.

**Phase 6 as built.** AC-24 passes by unit, component and turn tests (`fastEditRun.test.js`, `decisionClient.test.js`, `SettingsForm.test.jsx`, `srs34.fastEdit.turn.test.js`). AC-25 passes by unit and turn tests (`fastEdit.test.js`, `fastEditRun.test.js`, `fastEdit.model.test.js`, `srs34.fastEdit.turn.test.js`), with a made-up plugin and made-up answers. In Penpot (§10): AC-24 was seen in the normal state (no row, no request) and by the limits tried there; of AC-25, the cases tried there (a forced worse result, an answer held 900 ms, Stop) pass, and the others rest on the tests. **AC-26 is not met and not claimed:** the labels of S-6 were written by an agent and no person has checked them, and S-6 scored what the model understood, not the edit that code carries out. Scored with the built decision (`npm run srs34:s6:score`, stored answers, no network): Luna understood 28 of the 28 check edits it takes on both routes, Jev 23 of 23 on OpenRouter's `v1` address; after the later rules 17 to 26 (Luna) and 15 to 22 (Jev) are still taken (`.gluecharm/docs/plans/spike-results/srs34-s6/`). The 26 of 26 that §6.2.1 reports for Jev on the plugin's address **cannot be reproduced:** those answers were replaced by the later run on the `v1` address. A later run on the plugin's address (31 December) is stored: 24 of 24 (`answers-jev-openrouter.json`, counted by `spike620.mjs`).

## 8. Implementation plan

| Phase | Files |
|---|---|
| 0 | `src/e2e/agentRun.js`, `src/e2e/E2EPanel.jsx`, `src/e2e/commandChannel.js`; new `src/e2e/speedPrompts.js`, `speedRecord.js`, `scriptTimings.js`, `panelTimings.js`, new `src/plugin/e2eSrs34Probe.js`; `src/plugin/plugin.js`, `src/codeMode/runScript.js` (both only in the E2E build) |
| 1 | `src/stores/conversationActionsStore.js`, `src/utils/messagesForAgentUtils.js`, new `src/utils/greeting.js`; new `src/plugin/pageSummary.js` and `src/utils/pageSummary.js`; `src/plugin/plugin.js`, `src/utils/agentUtils.js`; `agentsTools.js`, `drawerAgent.js`, `modifierAgent.js`; new `src/utils/streamUpdates.js` and `markdownBlocks.js`, `src/utils/streamingMessageUtils.js`; `MessageHistory.jsx`, new `MessageItem.jsx`, `SafeMarkdown.jsx`, `StreamingMessageView.jsx`; `src/e2e/panelTimings.js`; `scripts/checkSrs34Mutants.js`, `scripts/buildE2E.js` |
| 2 | Built, then removed (§10). Kept: `src/codeMode/agentMode.js` (`CODE_MODE_AGENTS`, empty), `prompt.js`, `codeModeTools.js`, `agentsStore.js`, `src/projectSearch/createAssetIds.js`, `src/utils/requestSize.js`, `scriptableTools.js`, the shadow offsets in `src/plugin`, and `src/e2e/speedPrompts.js`, `agentRun.js`, `speedRecord.js` |
| 3 | New `src/assets/tools/buildScreensTool.js`, `src/utils/screenBuild.js`, `src/plugin/screenBoards.js`, `BuildScreensProgress.jsx`; `src/codeMode/runScript.js`, `src/stores/agentsStore.js`, `src/utils/agentUtils.js`, `src/utils/pageSummary.js`, `ToolCallDetails.jsx`; `src/e2e/speedRecord.js`, new `src/e2e/panelBuild.js`; `specs/quint/srs34_parallel_build.qnt`, `scripts/checkSrs34Mutants.js` |
| 4 | `src/utils/ragUtils.js`, `src/assets/tools/ragTools.js`, `src/main.jsx`; new `src/utils/searchModelCache.js`, `src/utils/ragWarmUp.js`, `scripts/checkStartBundle.js` (in `build`); new `src/e2e/ragTrial.js` (only in the E2E build); `specs/quint/srs34_search_model.qnt` |
| 5 | New `src/utils/fixPlan.js` (pure) and `src/utils/goalEdits.js` (pure); a plugin handler that writes and puts back, with `src/plugin/script/undoSession.js`; `src/assets/tools/beautyTools.js`; the Page check list; `drawerAgent.js`, `modifierAgent.js`, `componentBuilderAgent.js`. Engine, as built: `src/utils/fixCopy.js`, `fixRun.js`, `src/plugin/planWrite.js`, `src/plugin/api10/index.js`, `touched.js`, `src/types/types.js`, `src/e2e/panelTrials.js`, `scripts/checkSrs34Mutants.js` |
| 6 | `src/utils/decisionClient.js`; new `src/assets/editQuestions.js` and `src/utils/fastEdit.js`; `src/stores/conversationActionsStore.js`; Models settings; `src/utils/usageRecorder.js` |

Existing tests that will need a new expectation: the ones that expect a greeting from the model (`srs33.newChat.test.js`) and, done in phase 3, the ones that expected `Busy` after 5 s.

## 9. Formal verification

Four Quint models: one of fast edits and the fix engine (phase 6, built and on in develop, and phase 5), and three of streamed text (FR-4), phase 3 and phase 4. When a phase is built, a test must follow the model's steps on the real code, as in the other SRSs (`*.model.test.js`); for FR-4 it is `src/utils/__tests__/streamUpdates.model.test.js` and for phase 4 `src/utils/__tests__/ragUtils.model.test.js`; for FR-9 and FR-10 it is `src/utils/__tests__/fixRun.model.test.js`.

- [`specs/quint/srs34_parallel_build.qnt`](../../../specs/quint/srs34_parallel_build.qnt): boards, Drawers, the script queue, the budget, failure and Stop.
- [`specs/quint/srs34_stream_updates.qnt`](../../../specs/quint/srs34_stream_updates.qnt): when streamed text is drawn.
- [`specs/quint/srs34_fast_edit.qnt`](../../../specs/quint/srs34_fast_edit.qnt): the plan on the copy, the write and its check, the decision request, the user's own changes, and Stop.
- [`specs/quint/srs34_search_model.qnt`](../../../specs/quint/srs34_search_model.qnt): loading the guides and the search model, failures and new tries, and the background load.

### 9.1 Requirements covered

| Invariant | What it states | Covers |
|---|---|---|
| `inv_apart` | Boards are at least 60 px apart | FR-8.2, AC-14 |
| `inv_framed` | A Drawer works only when its board exists | FR-8.2, AC-14 |
| `inv_limit`, `inv_budget` | Never more Drawers than the limit, never over the budget | FR-8.3, AC-15 |
| `inv_one_script`, `inv_fifo`, `inv_never_busy`, `inv_no_ghost` | One script at a time, in order, none refused, and no place held by a Drawer that ended | FR-8.4, AC-15 |
| `inv_alone` | A failure ends only its own screen | FR-8.5, AC-16 |
| `inv_stop` | Nothing starts after Stop | FR-8.6, AC-16 |
| `inv_all` | The tool returns only when all screens ended, with a result for each | FR-8.7, AC-16 |
| `inv_clean`, `inv_keep` | Empty boards go, drawn ones stay | FR-8.8, AC-16 |
| `inv_done_drawn` | No screen is done with nothing drawn | FR-8.7, FR-8.8, AC-16 |
| `inv_drawn_done` | Without Stop, a screen whose Drawer ended well and drew something is done, also when its board could not be counted | FR-8.7, FR-8.8, AC-16 |
| `inv_rate` | At most one draw of new text per interval | FR-4.1, AC-6 |
| `inv_will_show` | Waiting text always has a timer | FR-4.2, AC-6 |
| `inv_order` | Text before the tool call | FR-4.3, AC-6 |
| `inv_complete` | A closed message shows all its text | FR-4.4, AC-6 |
| `inv_no_late` | No draw into a closed or another message | FR-4.5, AC-6 |
| `inv_better`, `inv_bounded` | Every step of a plan improves the score, and a plan has a limit | FR-9.4, AC-20 |
| `inv_protected` | Ignored findings and protected shapes are left alone | FR-9.3, AC-19 |
| `inv_fresh` | Nothing is written from an old reading of the page | FR-9.5, AC-21 |
| `inv_real` | A change that stays has made the real page better, unless the user changed the page meanwhile | FR-9.6, AC-21, AC-27 |
| `inv_mine` | Putting back never overwrites a change of the user | FR-9.6, AC-21 |
| `inv_undo` | One undo step, always closed | FR-9.5, AC-21 |
| `inv_safe` | No step that harms a shape on the copy is kept, and a change that stays, with no change of the user, harms none on the real page | FR-9.4, FR-9.6, FR-10.3, AC-19, AC-21 |
| `inv_stop` (`srs34_fast_edit`) | Nothing is written after Stop | FR-9.8, FR-11.6, AC-21 |
| `inv_consent`, `inv_one_request` | Nothing is sent when the switch is off or fast edits are not built in, and never more than one request | FR-11.8, FR-11.9, NFR-7, AC-24 |
| `inv_sure` | An unsure or unsuitable answer is not carried out | FR-11.4, AC-25 |
| `inv_one_path` | When the agent has the message, no fast edit is on the page | FR-11.6, FR-11.7, AC-25 |
| `inv_stop_quiet` | After Stop the agent does not get the message, also after a put-back | FR-11.6, AC-25 |
| `inv_one_load` | A load in flight is shared, never started twice | FR-7.1, AC-12 |
| `inv_retry` | A search fails only when a load it waited on failed; a failed load is forgotten | FR-7.1, AC-12 |
| `inv_one_model` | One model, used by both guides | FR-7.2, AC-12 |
| `inv_silent` | A failed background load shows nothing | FR-7.4 |
| `inv_warm_gate` | A background load only after an answer of an agent that can search | FR-7.4 |

### 9.2 Not covered (not formalized)

- **Speed, cost and quality:** FR-1, NFR-1 to NFR-4, NFR-6. They are measured.
- **FR-2, FR-3, FR-5, FR-6, FR-9.1, FR-9.2, FR-9.7, FR-9.9, FR-10.1 to FR-10.4, FR-10.6, FR-11.1 to FR-11.3, FR-11.5, FR-11.10 to FR-11.12:** simple rules, text or limits, checked by unit tests (FR-5 is removed, §9.4).
- **FR-7.3, FR-7.5, FR-7.6:** browser storage, unpacking and build output. Checked by unit tests and the build check, and FR-7.3 also in Penpot (§10). The model of phase 4 has no bytes, no Cache API, no time and one tab. A search that waits on a background load that fails, fails with it; a later search tries again.
- **When the background load starts (FR-7.4):** not after a handoff while the next agent answers, not after Stop, not after an answer with an error, not after the greeting, and once per session. The model has only an answer that ends, of an agent that can search or not, and it allows a new try after a failure, so it allows more than the code does. Checked by `ragWarmUp.test.js` and `ragWarmUp.turn.test.js` (real turns). The **time limit** of a load is not modelled either; `ragUtils.test.js` checks it.
- **FR-4.6, FR-4.7** and the length of the interval in FR-4.1. The model has intervals, not milliseconds.
- **The cutting of a streaming answer into blocks** (FR-4, built for NFR-2) is not in the model. `markdownBlocks.test.js` checks on seeded random texts that no text is lost, that a block once cut stays, and that the blocks formatted one by one look like the whole formatted at once. That is a test of chosen kinds of Markdown, not of all Markdown.
- **FR-8.1, FR-8.9:** the tool's input, prompt text and the chat's view. That a Drawer stays inside its board is not guaranteed by anything. The layout of the list at 320 px is checked by hand.
- **FR-8.10:** checked by a unit test only (`srs34.pageCheckOnce.test.js`).
- **FR-8 in the model:** two calls sharing the 4 places, the layout check of the result, the child calls of the chat and the page block of a Drawer are not in it; unit tests cover them.
- **FR-8 in the model:** a board deleted during the build and a Drawer cut off at its step limit are not steps of their own (the second is a failure); `buildScreensTool.test.js` covers both.
- **FR-8.2:** the free place and the vertical position. The model has one row with any of three starting points.
- **A refused or unanswered removal of the empty boards** (FR-8.5, FR-8.8) is not a step of the model or of the model test, which always remove. `buildScreensTool.test.js` checks it, with the page changed through the real gate and with a time-out.
- **FR-8.4:** that every wait ends. The invariants say what never happens; they do not prove progress.
- **Part 6.29:** the time of a reading (FR-11.6), which colours are listed (FR-11.3), the entries that are kept (FR-11.11), which kinds of harm count and how shapes alike are found (FR-10.3) are not modelled; unit tests check them. `inv_safe`, `inv_undo`, `inv_stop` and `inv_consent` still hold of the models' one yes or no for harm; **no model changed**.
- **FR-8.11 (one review round)** is not covered. It is a text for a model: nothing in code makes a Drawer follow it. A unit test checks the text (`screenBuild.test.js`), and the calls of the Drawers are counted in Penpot. The order of Drawers, scripts, Stop and results is unchanged, so `srs34_parallel_build` is unchanged.
- **FR-8.13 (loose shapes of a failed script of a Drawer)** is not covered by a model of its own. The rule that a deletion never takes a layer the script did not make is modelled in SRS-3 (`userLayerKept`, FR-5.4); the choice of the loose shapes and the place inside the undo block are not. Unit tests check them on the real tool (`buildScreens.page.test.js`, AC-31).
- **Spike 6.17 (§10) adds nothing to the models** and changed no code of the product, so no model was changed or run for it. What it measured (time, cost, how a Drawer reviews) is not modelled: a model checks the order of events, not how long they take or whether an agent follows a text. Its numbers come from logs and timed runs: evidence, not proof.
- **Spike 6.19 (§10) adds nothing to the models** and changed no requirement and no code of the product, so no model was changed or run for it. Times, costs and whether an agent uses a helper are not modelled. Its numbers come from logs and timed runs: evidence, not proof.
- **Spike 6.20 (§10) adds nothing to the models** and changes no code, so no model was changed or run for it. The limits of time and of shapes, the colours that are offered, and the kinds of harm that the plan and the check after writing count are not modelled. Its counts come from a script, tries and logs: evidence, not proof.
- **FR-9.4, FR-10.5, FR-11.4:** the score, the goal and the certainty of an answer are one number or a yes or no in the model. Following 4 sequences and the time limits are not modelled. How well a decision model answers is measured in S-6.
- **NFR-5:** covered by the models of SRS-3, SRS-6 and SRS-10, not here.
- The provider, the user changing the page during a build, and the JavaScript itself.
- **FR-10.7 and AC-29 (part 6.36)** are not covered: the formal model has one yes or no for harm and does not choose edits, colours or contrast. Unit tests check them and a scan over the saved screens counts what changes (§10). Not judged at all: a shape over a picture, a gradient or a turned or blended shape, and what does not lie under a shape's middle. The floor is checked in the plan only. No model was changed or run for this part.

### 9.3 Checks (2026-12-30, run again on 2026-12-31, Quint 0.35.1, from the repo root)

```
npm run test:formal:srs34
```

| Model | Bounds | Result |
|---|---|---|
| `srs34_parallel_build` | 3,000 random runs of up to 40 steps; 4 screens, 3 Drawers at a time (3 and not 4, so that a screen has to wait), 2 scripts per screen, budget 6 with any use before, widths 390, 768 and 1440 | No violation (2026-12-31, about 15 to 20 s). With boards that cannot be counted (`inv_drawn_done`): no violation (2027-01-01, Quint 0.33.0, about 16 s, also with `--seed=0x64`). With a removal that Penpot ignores (`G_STUCK`, `inv_done_drawn`): no violation, same bounds |
| `srs34_stream_updates` (run again on 2026-12-31) | 5,000 random runs of up to 40 steps; 3 messages, 6 pieces of text each; with a message dropped from outside | No violation (about 2 s) |
| `srs34_fast_edit` | 10,000 random runs of up to 25 steps; the three ways in, scores 0 to 6, at most 2 changes per plan and 2 changes by the user, switch on and off, built in or not | No violation (about 5 s, Quint 0.33.0, 2026-12-31, with phase 6 built) |
| `srs34_search_model` | 5,000 random runs of up to 30 steps; 2 guides, 4 searches | No violation (about 8 s) |

**This is evidence, not proof.** It is random simulation, so a rare order of events can be missed. `quint verify` was not run.

**Rules broken on purpose.** Each `G_*` value was set to false in a scratch copy, 16 in the first model (2027-01-01), 5 in the second and 12 in the third. All 33 copies violate the invariant named beside the value. In `srs34_search_model` the 5 values were set to false in the same way: all 5 copies violate theirs.

**States reached.** All `w_*` values are violated, so these states occur: three Drawers at once, two scripts waiting, all screens done (with `--step=stepNoTrouble`), done and failed together, a stopped build that keeps some boards, a used-up budget, a board that could not be counted ending done and one ending failed, an unread board whose removal was ignored; and for the text: waiting text, a third message, a message closed with all its text; and for the edits: a fix and a fast edit that stay, a change that is put back, a second plan after the user changed the page, a user's change that is kept, the agent taking over with an answer still on its way, and that answer being ignored; and for the loads: both guides searched, a new try that worked, a background load done before the first search, a search that waited on it, and one that failed.

`streamUpdates.model.test.js` (2026-12-31, FR-4.1 to FR-4.5): 300 seeded walks (seeds 34000 to 34299) of up to 40 steps of the model's actions on the real `StreamHandler` and streaming store, with 3 messages and 6 pieces of text each, the pieces and the timers fired by the test, also timers that were cleared. All invariants hold after every step and `w_waiting`, `w_third_message` and `w_closed_after_wait` are reached. `npm run test:formal:srs34:mutants` (not in `test:all`) removes one rule at a time from the code, one per `G_*` value: all 5 copies fail the test. It does not cover the interval in milliseconds or the text of a sub-agent; `streamUpdates.test.js` and `streamingMessageUtils.updates.test.js` check those with fake timers.

`buildScreens.model.test.js` (2026-12-31, FR-8.2 to FR-8.8): 300 seeded walks of up to 40 steps (then drained until the tool returns) of the model's actions on the real `buildScreens`, limiter, script queue, `runScript`, turn budget, delegation check and board handler, on a fake page, with 4 screens, 3 places, 2 scripts per screen and 0 to 6 calls left; every tenth walk has no failure and no Stop. All invariants of the model hold after every step, and three Drawers at once, two waiting scripts, all done, done and failed together, a stopped build that keeps some boards and a used-up budget are reached. Since 2027-01-01 a walk may also make the count of a board fail, `inv_drawn_done` is checked after every step, and an unchecked screen ending done and one ending failed are reached too. `npm run test:formal:srs34:mutants` removes one rule at a time from the code, 15 mutants, one per guard: all fail the test (2027-01-01, after the merge with part 6.3: 37 mutants of all four suites, 0 problems). A walk may also have Penpot ignore the removal of an empty board. **Not mutated:** `G_FRAMES`, as the Drawers need the ids in the answer of the board message, so no single change starts them before the boards exist. It is seeded testing, evidence and not proof.

`ragUtils.model.test.js`: 200 seeded walks (seed 34) of 25 steps of the same actions on the real `ragUtils.js` and `shouldWarmUp`, with the network and the model library answered by the test. All pass. Five copies of the code with one rule removed (a failed model load kept, a failed guide load kept, a guide not shared, the model not shared, hooks added twice) each fail it.

`fixRun.model.test.js` (2026-12-31, FR-9.3 to FR-9.6, FR-9.8, FR-10.5): 300 seeded walks (seeds 34500 to 34799) of up to 25 steps of the model's actions on the real `fixRun.js`, the real plan and the real `planWrite.js` behind the message dispatcher, with the fake Penpot, a small made-up lint, shapes moved at random by the layout, and edits of the user and Stop between any two steps. All invariants hold after every step, and these are reached: applied, put back, read again and applied, a user's change kept, a full plan, stopped, nothing helps. `npm run test:formal:srs34:mutants` now has 8 more copies of the code with one rule removed (`G_BETTER`, `G_BOUND`, `G_PROTECT`, `G_FRESH`, `G_REAL`, `G_MINE`, `G_UNDO`, `G_STOP`): all 13 fail their test. It does not cover the score as three numbers, the 4 sequences, the clock, or a change by the user to a shape the plan does not write.

`fastEdit.model.test.js` (2026-12-31, FR-11.4, FR-11.6 to FR-11.9): 300 seeded walks (seeds 34600 to 34899) of up to 40 steps of the model's actions for a fast edit on the real `tryFastEdit`, decision client, fix engine and `planWrite.js` behind the message dispatcher, on a fake Penpot with made-up answers. The model's invariants are checked at each write and at the end of each walk. `srs34.fastEdit.turn.test.js`: 60 seeded turns (seeds 1 to 60) on the real turn code, with a good, unsure or failed answer and Stop never, while deciding or while writing; the agent is called only when no edit is on the page and nothing stopped the turn (FR-11.7). `npm run test:formal:srs34:mutants` removes 7 rules of fast edits one at a time (`G_CONSENT`, `G_BUILT`, `G_ONCE`, `G_SURE`, `G_LATE`, `G_STOP`, `G_QUIET`). **Run on 2026-12-31 with phase 6 built:** `npm run test:formal:srs34` passed (Quint 0.33.0, bounds in the table) and `npm run test:formal:srs34:mutants` found 0 problems in 33 mutants of the code. Seeded testing and random simulation: evidence, not proof. The fork in the turn and the row in Models are not in the Quint model; the turn and component tests cover them.

`npm run check:traceability` covers only SRS-3, so it is no evidence for SRS-34.

**Run on 2027-01-01 (Quint 0.33.0) with `inv_safe`:** `npm run test:formal:srs34` passed; `srs34_fast_edit` 10,000 random runs of up to 25 steps, no violation (seed `0x1d798160903621`). With `G_SAFE` false in a scratch copy `inv_safe` is violated (seed `0x38ec37aefb5d7`). The new `w_harm_left_by_user` and the other edit witnesses are violated; `w_edit_applied` is now rare and needs 100,000 runs (seed `0x17e16df8f69ba`). `npm run test:formal:srs34:mutants`: 35 mutants of the code, 0 problems, two of them for `G_SAFE` (the veto of the plan, the check of the real page). `fixRun.model.test.js` has a shape that a finding and the layout push to its board's edge. **Not covered:** what counts as harm and which shape is a surface (one yes or no in the model), and the shapes that go with a moved one; unit tests and `fixScreens.test.js` check them. Bounded testing and simulation: evidence, not proof.

Run again on 2027-01-01 after the repair of the first review (the model did not change): `npm run test:formal:srs34` passed, `srs34_fast_edit` with seed `0x6e074756c8887`; `test:formal:srs34:mutants` 35 mutants, 0 problems.

Run again on 2027-01-01 after the repair of the second review (the model did not change, its harm stays one yes or no): `npm run test:formal:srs34` passed with the bounds above and `npm run test:formal:srs34:mutants` found 35 mutants and 0 problems. What counts as harm (FR-9.2, FR-9.4) is checked outside the model by `fixRandom.test.js`: 2,000 seeded screens, no time limit, 0 screens with something worse (`FIX_SEEDS=2000 npx vitest run src/utils/__tests__/fixRandom.test.js`; 200 seeds in the normal run). Testing, not proof.

Run again on 2027-01-01 after the third repair (the model did not change; the list of kinds is not modelled, §9.2 FR-9.2): `npm run test:formal:srs34` passed with the bounds above and `npm run test:formal:srs34:mutants` found 35 mutants and 0 problems. `FIX_SEEDS=2000 npx vitest run src/utils/__tests__/fixRandom.test.js`: 2,000 seeded screens and 2,000 seeded desktop and phone pages (509 with a dialog), no time limit: 0 with something worse, nothing behind a scrim written. It covers FR-9.2, FR-9.3, FR-9.4 and AC-20 by testing, not proof.

Part 6.29 (1 January 2027), run after the repair of its first review: no model changed (one mutant of the code was given the new line of the check). `npm run test:formal:srs34` passed, no violation, with the bounds of `package.json` (seeds `0x1f267831f8ca67`, `0xc9ced717c418c`, `0x1d6dd94bbb89dd`, `0x413ef49f7f893`); `npm run test:formal:srs34:mutants` 37 mutants, 0 problems. A bounded check is evidence, not proof. **For the change of the gap that is asked for (FR-10.3), made after these runs, the two commands and lint have not been run yet.**

Part 6.29, run on 1 January 2027 at 289ec2b, after the last repairs and the merge of `feat/joint-repairs` (Quint 0.33.0), so the note above is closed: no model changed. `npm run test:formal:srs34` passed, no violation, with the bounds of `package.json` (seeds `0xe85feb951751b`, `0xf610b2dedc61`, `0x1e6912d4119639`, `0x121bb4b179e6df`); `npm run test:formal:srs34:mutants` 38 mutants, 0 problems, the new one for the score of a goal edit (FR-10.5). ESLint on the files that the branch changes: 0 errors, 23 warnings (`no-console`). What counts as harm, contrast included, is outside the models; unit and property tests check it (`goalEdits.test.js`, `contrastWhole.test.js`). A bounded check is evidence, not proof.

### 9.4 Phase 2 (2026-12-31)

No Quint model is new. FR-5 (removed) and FR-6 are simple rules, text and limits (§9.2). **Not covered by a formal model:** FR-6.1 to FR-6.3. FR-6 is checked by unit tests, and so is what was kept on 31 December. No model covered only the drawing helpers, so their removal takes nothing out of the formal models; their unit tests are deleted:

| What | Checked by |
|---|---|
| FR-6.1, the switches | `src/utils/__tests__/switches.test.js`, `src/assets/__tests__/codeModeAgents.test.js`, `agentsCodeTools.test.js`, `phase2Off.test.js` (off leaves every agent as before) |
| FR-6.1, empty fields in a script | `src/codeMode/__tests__/apiNullArgs.test.js`, both engines |
| FR-6.2, AC-10 | `src/assets/__tests__/requestSize.test.js` |
| FR-6.3, AC-11 | The checklists: `src/e2e/__tests__/speedPrompts.test.js`; the runs are in §10 |
| Shadow offsets (a repair, no requirement of this SRS) | `src/plugin/api10/__tests__/shadowOffsets.test.js` |
| `api.importSvg` in the ledger (a repair, SRS-10 FR-6) | `src/codeMode/__tests__/importSvgLedger.test.js`, both engines |

Run after the removal, `quint run` with the bounds of §9.3: `npm run test:formal:srs34` passed, and `srs3_code_mode` (3,000 runs of up to 20 steps), `srs3_hardening` and `srs3_orchestration` (5,000 runs of up to 25 steps each) with `--invariant=all_inv` found no violation. Evidence, not proof.

Run on 2027-01-01 with the three switches on (part 6.16 PR-4; the models did not change and cover none of FR-5 and FR-6): `npm run test:formal:srs34` passed with the bounds of `package.json`, and `srs3_code_mode` (3,000 samples, 20 steps), `srs3_hardening` and `srs3_orchestration` (5,000 samples, 25 steps) typechecked with no violation. Bounded checks, not proof.

Run on 2027-01-01 after the removal of the drawing helpers (no model changed): `npm run test:formal:srs34` and `npm run test:formal:srs37` passed with the bounds of `package.json`, `npm run test:formal:srs34:mutants` 38 mutants, 0 problems, and `npm run test:formal:srs37:mutants` 0 problems. Bounded checks, not proof.

## 10. Results

**The product owner's look at the pictures (1 January 2027).** All pairs were compared without knowing which was which. Nothing is blind any more. Counts are new better / old better / the same. No switch changes.

| Pictures | Counts |
|---|---|
| Phase 1, all | 3 / 4 / 2 (A 1/2/0, C 0/1/2, D 2/1/0) |
| Phase 2, drawing helpers (A, B) | 1 / 5 / 0, which supports their removal |
| Phase 2, scripts for the Modifier, build of 31 December | C 1/2/0, E2 to E5 0/0/4 |
| Phase 2, scripts for the Component Builder, build of 31 December | 3 / 1 / 1 |
| Part 6.8, scripts for the Component Builder | 5 / 5 / 5 (K1 0/0/3, K2 2/0/1, K3 1/2/0, K4 tab bar 0/3/0, K5 2/0/1) |
| Spike 6.17, one agent against one review round, 3 runs a side | 0 / 0 / 12: mark 5 passes |
| Part 6.4, one agent against several screens at once, 2 pairs | 0 / 0 / 2: M4 passes; M3 and M6 stay failed |

**Drawing helpers, removed (1 January 2027).** By the owner's decision FR-5 is removed. The measurements below (phase 2 and spike 6.19) are kept as the reason. Where they say that the helpers are on, they tell how it was then.

**After phase 1:** measured on 2026-12-31, see "Phase 1, in Penpot" below.

Filled in by FR-1.3. The baseline was run on 2026-12-30; the older trial runs are at the end.

The rows come from the `row` text of `speed-summary` (B: worked out in the same way from the records, because one run was replaced, see below). A `+` after a cost means that the price of at least one call is not known. Failed runs are left out of the numbers.

| Phase | Prompt | Model, level | First output | First shape | Total | Steps | Input / cached / output tokens | Script wait / run | Cost (USD) | Runs |
|---|---|---|---|---|---|---|---|---|---|---|
| Baseline | A | gpt-6-luna, low | 1.4 s | 21.8 s | 139.3 s | 13 | 384,734 / 348,520 / 9,383 | 0.0 s / 2.9 s | 0.0127 | 3: 139.3, 160.3, 106.6 s |
| Baseline | B | gpt-6-luna, low | 1.4 s | 86.0 s | 194.3 s | 25 | 1,411,181 / 1,282,545 / 23,688 | 0.0 s / 11.6 s | 0.0459 | 3: 197.0, 194.3, 180.2 s |
| Baseline | C | gpt-6-luna, low | 1.4 s | none (it edits inside a board) | 168.5 s | 15 | 1,735,284 / 1,651,917 / 14,519 | 0.0 s / 1.2 s | 0.0314 | 3: 168.5, 207.0, 166.1 s |
| Baseline | D | gpt-6-luna, low | 0.9 s | none (it repairs a board) | 144.1 s | 16 | 684,041 / 625,549 / 9,272 | 0.0 s / 2.2 s | 0.0182 | 3: 184.9, 144.1, 23.5 s |

**Every value, in the order of the runs**

| Prompt | First shape (s) | Steps | Input tokens | Output tokens | Cost (USD) | Findings on the page at the end |
|---|---|---|---|---|---|---|
| A | 21.8, 21.8, 16.6 | 14, 13, 12 | 384,734; 392,977; 284,610 | 9,383; 14,312; 8,245 | 0.0127, 0.0159, 0.0105 | 97, 116, 69 |
| B | 86.0, 104.3, 63.6 | 25, 31, 25 | 1,561,280; 1,411,181; 1,177,124 | 24,992; 23,361; 23,688 | 0.0539, 0.0406, 0.0459 | 300 or more in each (the check stops at 300) |
| C | none | 17, 15, 15 | 1,812,644; 1,735,284; 1,493,240 | 10,609; 19,359; 14,519 | 0.0314, 0.0366, 0.0298 | 95, 111, 68 |
| D | none | 18, 16, 6 | 832,495; 684,041; 125,947 | 17,478; 9,272; 2,645 | 0.0246, 0.0182, 0.0043 | 12, 11, 36 |

The findings are those of the page check, hints included. The layout check (`check-layout`) gave no errors and no warnings on the results of B, C3 and D, where it was asked again at the end; A1 ended with none in the run itself, and A2 and A3 were not noted.

**How it was run.** Build of `d2e2979` plus the list of calls in the record, Penpot 2.20.2, Chrome on a Mac, nothing else running. File "E2E speed baseline", made for this, with one page, `E2E-speed`. Order: A, C, A, C, A, C, D, D, D, B, B, B. No run failed. Images on, AI judge off. The costs are estimates from token prices and leave out the greeting.

**One run was replaced.** The second run of B left a token set in the file, so the third (154.7 s, first shape 28.5 s, $0.0384) did not start from the same state. It was left out and repeated with the file emptied. The first shape came early in it because the director did not ask the Planner and the Designer first. Its share of checks and repairs was 45%, against 16 to 20% in the runs that were kept, so "a small part of B" (below) rests on three runs.

**What stands out**

- **About a third of A is waiting for a picture that never comes.** With findings, `check-layout` and `beauty-check` also make a picture of the first 6 parts, with a limit of 12 s (`src/utils/guardrailPicture.js`). The plugin exports the parts one after the other (`src/plugin/lookAtHandlers.js`), at about 2.4 s each (6 parts: 14.1 s), so the limit runs out, the picture is dropped and the agent reads "No picture: it took too long". This cost 48, 48 and 36 s in the runs of A, and 24, 48 and 0 s in those of D. The failed picture also goes back into the budget, so each check waits again. It was read in the answers of the first run of A; for the others it is counted from the time (12.3 s or more). *Not repaired here.*
- **The runs of A are slower than the trial runs of the same day** (70 to 104 s). The lost pictures may explain most of it; whether the trial runs lost pictures too is not known.
- **B is drawn by the director, not by Drawers**, in 4 runs of 4. It writes about one script of 4,000 to 7,500 characters per screen (in two runs the first one failed and was written again), one after the other, and never calls the layout check.
- **D varies most.** The third run took 23.5 s because it wrote only two scripts, did not check again and left 24 warnings; the other two left 3. Read the time of D together with the findings that are left.
- **Quality to compare with (NFR-3).** In C1 the spending card ends under the tab bar, and in C2 the agent made the board 850 px high.

**D-10: how much of the time goes into checks and repairs.** A step's time runs from the end of the step before it, so it includes the model's writing. The build ends with the last script that adds at least 20 shapes. What comes after it, except the closing answer, counts as check and repair, and so do earlier scripts that failed or added nothing once shapes were on the page. All of D counts.

| Prompt | Checks and repairs, share of the time | Median | Median without the lost pictures |
|---|---|---|---|
| A | 61%, 66%, 57% | 61% (85 s of 139 s) | 41% |
| B | 20%, 16%, 19% | 19% (35 s of 180 s) | 19% |
| D | 97%, 98%, 91% | 97% | 97% |

Repairs take a large part of A and D and a small part of B. **Recommendation:**

1. Repair the lost picture first. It is small and saves at most about 36 to 48 s in A: a repaired picture still takes time to export.
2. Then build **phase 5 before phase 2**. It takes nearly all of D, and the check and repair rounds of A.
3. Do not let phase 3 wait for either of them. About half of B (45 to 56%) is drawing the screens, one after the other, and phase 5 hardly helps it. Planning, by the Planner and the Designer, takes another 23 to 43%, and phase 3 does not shorten that.

The rule that sorts the steps is ours and simple, and three runs per prompt are few. The order is clear; the exact shares are not.

**The panel, before phase 1**

| Measure | Values | Median | Target |
|---|---|---|---|
| New chat (PenpotWizard): greeting starts to show | 1,337, 445, 682 ms | 682 ms | Under 100 ms |
| New chat: ready to type | 2,127, 1,177, 1,304 ms | 1,304 ms | Under 100 ms |
| Answer of 20,000 characters, 50 updates per second: panel busy | 100%, 100%, 100% (4 s of text took 4.7 to 4.8 s) | 100% | Under 40% |
| Answer of 5,000 characters: panel busy | 40%, 37%, 36% | 37% | none |
| Add a message to a chat of 120 | 15 values, 156 to 192 ms | about 180 ms | Under 50 ms |

Measured inside Penpot with `panelTimings.js` and made-up text, so compare them with a repeat of the same steps, not with the numbers of 25 December. One of the three greetings came in Spanish, although nothing had been written in the chat.

**Not measured:** other models and levels, a slower computer, and a blind comparison of the pictures (NFR-3), which needs the results of a later phase. The speed records (times and counts, no content), a log of the test steps, the pictures and the scripts are kept outside the repository, on the computer of the run.

**Trial runs, 2026-12-30.** Made to try the recording, not the baseline. Level Low, `gpt-6-luna`.

| Prompt | First output | First shape | Total | Steps | Input / cached / output tokens | Script run | Cost (USD) |
|---|---|---|---|---|---|---|---|
| A | 1.2 s | 18.0 s | 103.8 s | 16 | 331,173 / 309,162 / 9,790 | 21.7 s | 0.0107 |
| A | 1.0 s | 16.8 s | 77.3 s | 11 | 210,726 / 191,671 / 7,454 | 17.7 s | 0.0080 |
| A | 1.3 s | 21.4 s | 70.5 s | 10 | 180,515 / 162,414 / 7,445 | 11.9 s | 0.0076 |
| C | 0.9 s | none (it edits inside a board) | 91.2 s | 13 | 1,277,816 / 1,216,470 / 6,142 | no scripts | 0.0229 |

**Phase 1, in Penpot, 2026-12-31.** Before: `9e0efbc`. After: `d2a027b` (phase 1 with that same `develop` in it). E2E builds from `localhost`, Chrome on a Mac, the file and the page of the baseline, `gpt-6-luna`, level Low, no tests or builds running, load of the computer 2.4 to 5.1. The builds took turns in blocks of A, C, D (before, after, after, before, before, after). 18 runs, none failed, none repeated, $0.34 in all. The times cannot be compared with the baseline of 2026-12-30: that one lost pictures in the checks, which has been repaired since, so both builds were run again.

The panel, 3 times each (median, lowest to highest):

| Measure | Before | After | After, without the formatting in blocks | Target |
|---|---|---|---|---|
| New chat: ready to type | 1,309 ms (1,197 to 2,883) | 10 ms (4 to 12), no model call | 10 ms (one run) | Under 100 ms |
| Answer of 20,000 characters: panel busy | 100% (100 to 100) | **7%** (5 to 7) | 42% (42 to 43) | Under 40% |
| Answer of 20,000 characters: longest task | 60 to 72 ms | 70 to 79 ms | not noted | none |
| Answer of 5,000 characters: panel busy | 29% (29 to 31) | 4% (4 to 6) | 16% (15 to 16) | none |
| Add a message to a chat of 120 | 183 ms (179 to 186) | **8.4 ms** (8.2 to 9.2) | not run | Under 50 ms |
| Open a chat of 120 | 308 ms (291 to 313) | 305 ms (288 to 311) | not run | none |
| Read the page summary | none | 4.1 ms (3.7 to 8), a block of 337 characters | not run | none |

The prompts, 3 runs each (median, lowest to highest):

| Measure | A before | A after | C before | C after | D before | D after |
|---|---|---|---|---|---|---|
| Total time (s) | 104.6 (98.5 to 139.4) | **81.8** (75.9 to 87.8) | 106.9 (77.1 to 109.4) | 55.9 (48.5 to 96.1) | 103.3 (80.8 to 131.6) | 59.8 (46.8 to 108.7) |
| First output (ms) | 1,752 (1,723 to 1,778) | 1,018 (964 to 1,049) | 1,069 (1,025 to 1,513) | 985 (843 to 1,242) | 812 (786 to 1,701) | 945 (759 to 1,358) |
| First shape (s) | 20.3 (18.8 to 21.2) | **12.9** (10.1 to 13.0) | none | none | none | none |
| Input tokens, thousands | 532 (369 to 684) | 380 (361 to 538) | 1,301 (1,112 to 1,438) | 1,029 (692 to 1,483) | 656 (343 to 717) | 428 (337 to 937) |
| Output tokens, thousands | 11.6 (10.3 to 15.6) | 10.0 (8.4 to 11.3) | 10.2 (7.4 to 11.3) | 5.3 (4.3 to 10.0) | 11.2 (9.0 to 14.4) | 8.0 (6.4 to 14.4) |
| Cost (USD) | 0.0169 (0.0135 to 0.0212) | 0.0132 (0.0131 to 0.0163) | 0.0258 (0.0221 to 0.0269) | 0.0212 (0.0195 to 0.0275) | 0.0194 (0.0127 to 0.0214) | 0.0132 (0.0125 to 0.0237) |
| Checks and repairs, share of the time | 47% (41 to 66) | 53% (50 to 57) | 92% (91 to 95) | 94% (89 to 96) | 95% (82 to 96) | 96% (95 to 100) |
| Failed tool calls | 0, 0, 0 | 0, 1, 0 | 1, 2, 2 | 1, 7, 4 | 1, 1, 1 | 0, 1, 3 |

- **Only A is faster by more than the spread.** The medians of C and D are much better, but their ranges overlap.
- **The model's text comes in faster** in A (190 to 196 output tokens per second of model time, before 147 to 152) and in D (184 to 198, before 137 to 145), hardly in C (121 to 131, before 116 to 127). This is **not** the freer panel: a build with the freer panel and without the page summary has the old rate (see FR-3 below). Why the rate differs is not known. It can lie with the provider, so part of the shorter totals may not come from phase 1.
- **Cost (NFR-4):** no prompt costs more by the median; the limit of 10% is met.
- **NFR-1:** the greeting meets its target. The first shape of A (under 10 s) does not yet. The targets of the total times are for all phases together.
- **Quality (NFR-3), seen by the tester, who knew which was which:** no layout errors or warnings in any run and no asked-for part missing. A and D look about equal. For C see FR-3 below. The blind comparison by the product owner was done on 1 January 2027 (below).
- **AC-3:** the greeting shows the written text of the agent. **A real search question** (SRS-23) in the new build gave the right answer.

**Is the gain clear (NFR-6)?**

| Part | Gain larger than the spread? |
|---|---|
| FR-2, greeting | **Yes.** 1.3 s to 10 ms |
| FR-3, page summary | **Yes for the Drawer** (first shape, narrowly). **Not shown for the Modifier** |
| FR-4.1 to FR-4.6, drawing rate | **Yes.** From 100% busy to 42%, on its own not enough for the target |
| FR-4, formatting in blocks | **Yes.** From 42% to 7%; needed for the target |
| FR-4.7, a new message draws only itself | **Yes.** 183 to 8.4 ms (not tested alone). Opening a chat is not faster |

**FR-3 on its own.** A third build has all of phase 1 except the page summary and its prompt texts (`bb9e2fe`, only for this measurement). It ran A and C three times, in turns with new runs of the full phase 1 (A twice, C three times), 11 runs, $0.22, none failed. The numbers of the full phase 1 below hold all its runs, so A differs a little from the table above. The last C of the full phase 1 started from the same screen as the last C without the summary, put back with undo.

| Measure (median, lowest to highest) | Before (3 runs) | Phase 1 without FR-3 (3 runs) | Phase 1 (A 5 runs, C 6 runs) |
|---|---|---|---|
| A, first shape (s) | 20.3 (18.8 to 21.2) | 20.5 (13.6 to 23.2) | **12.8** (10.1 to 13.0) |
| A, total (s) | 104.6 (98.5 to 139.4) | 126.9 (93.3 to 155.2) | 81.8 (68.0 to 104.2) |
| A, first output (ms) | 1,752 (1,723 to 1,778) | 1,728 (1,434 to 2,674) | 964 (915 to 1,049) |
| A, input / output tokens, thousands | 532 / 11.6 | 715 / 13.2 | 380 / 10.0 |
| A, cost (USD) | 0.0169 (0.0135 to 0.0212) | 0.0198 (0.0136 to 0.0238) | 0.0132 (0.0098 to 0.0193) |
| A, output tokens per second of model time | 147 to 152 | 137 to 159 | 177 to 205 |
| A, runs with a script that inspects the page first | 2 of 3 | 3 of 3 | **0 of 5** |
| C, total (s) | 106.9 (77.1 to 109.4) | 104.3 (62.9 to 119.5) | 58.4 (48.5 to 96.1) |
| C, input / output tokens, thousands | 1,301 / 10.2 | 1,286 / 9.3 | 1,022 / 6.5 |
| C, cost (USD) | 0.0258 (0.0221 to 0.0269) | 0.0237 (0.0179 to 0.0354) | 0.0205 (0.0190 to 0.0275) |
| C, runs that still call `get-current-page` | 3 of 3 | 3 of 3 | 6 of 6 |
| C, gradient of the balance card kept | 3 of 3 | 3 of 3 | **4 of 6** |
| C, circles on the balance card kept, where there were any | 3 of 3 | 1 of 1 | **2 of 5** |
| C, a donut segment out of place | 1 of 3 | 3 of 3 | 4 of 6 |
| C, icons that can no longer be seen | 0 of 3 | 0 of 3 | 1 of 6 (two icons in the colour of their background) |

- **A, for the Drawer: the summary helps.** Without it the Drawer first reads the script guide and runs a small script that only inspects the page, and then draws. With it the first script draws. The ranges of the first shape do not overlap, but the gap is small (13.0 against 13.6 s) and the runs are few. The totals and the cost are better by the median, with ranges that overlap.
- **C, for the Modifier: no step is saved.** The block lists only top-level boards and an edit needs what is inside, so it reads the page in every run. The time and the cost are better by the median, but the ranges overlap and no cause was found.
- **C, quality.** 3 of the 6 results have a serious fault (the gradient lost twice, two icons lost once), against none of the 6 without the summary. That may be chance. The donut segment out of place is not caused by FR-3: it happens in every build.
- **Decision (D-15, taken by the agents, to confirm), by NFR-6 and D-7:** the summary stays for the Drawer only (first shape 12.8 s against 20.5 s). For the Modifier it brought nothing that is clear, and its quality was worse, so the block and the new prompt texts are taken away from it. The other agents get no block until they are measured. The Drawer's prompt and block are the measured ones, and the Modifier's prompts are those from before phase 1.
- **This mix, checked in Penpot on 2026-12-31 (`23119ed`, one run each of A and C, no timing, $0.064 with one search question): works.** In the request bodies the Drawer gets the block and its prompt text, also as a sub-agent; the Modifier, PenpotWizard and the ComponentBuilder get neither. A and C ended without a failed call and with 0 layout errors; the first drawing script of A used the free place from the block. In the picture of C the gradient is kept, but the circles on the balance card can no longer be seen and a donut segment is out of place. Greeting, streaming, Page Up, End and the search question work, and the console shows no error of the plugin. One run each says nothing about how often a fault comes; a real mouse wheel was not tried.

**Not measured:** B, other models and levels, a slower computer, a page with many boards (the summary was read on a page with at most one), and a real mouse wheel or trackpad.

**Phase 3: built, switched off** (31 December 2026). The last review found a fault, and the two repair rounds of the run were used: when `GET_FILE_TREE` cannot count the layers of a board (for example over 5,000 nodes in all pages), a screen that was drawn is called failed ("Could not be checked"). Known repair, not made: when the count is null, leave the screen's row as Drawing and decide from the answer of the removal: kept is done, removed is failed, a refused removal is "Could not be checked". The change of the script queue (no `Busy` after 5 s) is on for all.

**Phase 3: the fault measured and repaired (1 January 2027).** The words "over 5,000 nodes in all pages" above are wrong: the read counts top-level layers first, page by page, so what matters is 5,000 top-level layers on the pages read before the screens. Measured in Penpot before the repair, 4 screens, 3 runs each, no model: 5,200 layers at the top level of a page before the screens gave a wrong "failed" for 12 of 12 screens (the board was not in the answer). 6,000 layers inside 12 boards, 600 boards of 10 layers and 5,200 top-level layers on the screens' own page gave 0 of 12. Reads with a right answer took 830 to 1,458 ms in big files, so a read of one board now has 3 s. The repair is made (FR-8 above), with tests and the model (§9), and was then tried in Penpot (below). The trial step `panel-build` now also reports each read (`reads`) and takes `blind: true`; `panel-build-set` switches the tool on until the panel reloads.

**Phase 3, in Penpot: the free trial, 31 December 2026** (no model). 10 of 12 steps passed. The boards were made in 78 ms. 8 screens with scripts of 8 s took 134.6 s, with waits up to 25.4 s, none refused and never more than 4 at once. Stop was answered after 3.4 s. 9 undos. `saved` was true for every script that ended well; the longest time without a save was 1.5 s, or 8.5 s with the 8 s scripts, so no pause is needed. Among what failed: after another page was opened, raw calls of the running Drawers drew on it (a loose shape from each of 8). Changed since and not run again in Penpot: that, "Done" before the board check, and the list at 320 px.

**Phase 3, in Penpot: after the repair, 1 January 2027** (no model, stand-in Drawers). On each of five files (an empty one, three with about 6,000 layers arranged in different ways before the screens' page, and one with them on that page) 4 screens, 3 runs: **0 of 12 screens wrongly failed**; before the repair the file with 5,200 top-level layers had 12 of 12. 8 screens with scripts of 8 s in a big file: 8 of 8 done, never more than 4 at once, 155.1 s. Also seen: Stop, a screen that fails alone, an empty screen, a board deleted by hand (said to be gone), 9 undos for a run of 4 screens, and at 320 px names cut with an ellipsis and nothing overlapping. After a reload of the tab nothing more is drawn; empty boards stay (known limit). On the keyboard, the focus ring of the `build-screens` row was cut off on three sides at 320 px. The check with another page opened during a build did not count: the stand-in Drawers did not pass the page guard to their scripts. They do now (test build only), and it was not run again.

**Phase 3: on in develop since 1 January 2027 by the product owner's order (part 6.16), with the known faults listed in [the test guide](../../../docs/testing.md#before-a-release-to-main); the product owner decides again before a release to main.** Known faults: 47% dearer and the total time not reliably lower, though the average wait is shorter. The cause is the long check-and-polish loop of each Drawer (spike 6.17, below). Part 6.18 (below) repairs it with one review round. The fault listed below as open is not repaired.

**Phase 3, in Penpot, with a model, 1 January 2027.** Prompt B, `gpt-6-luna`, level low, one build, the switch off (before) and on (after) in turns, **2 runs a side**, so a small sample.

| Measure | Before | After |
|---|---|---|
| B: total time | 126.0 and 96.8 s | 86.9 and 110.9 s |
| B: first shape | 38.8 and 22.0 s | 4.8 and 6.9 s |
| B: model steps of a run | 23 and 12 | 57 and 62 (55 and 60 of them by the four Drawers) |
| B: cost, mean | $0.0398 | $0.0584 (+47%) |
| B: `build-screens` called first, Drawers at once | not offered | 2 of 2 runs, 4 at once |
| B: screens built, layout errors, missing asked-for parts | 8 of 8, 0, none | 8 of 8 reported done, 0, none |
| Saving: scripts with `saved` other than true | 0 of 13 | 0 of 41 |

**Result: switched off.** The rule fixed before the runs was that the slowest run after is faster than the fastest run before (mark M3): it failed (110.9 s against 96.8 s), so the third pair, prompt D, the runs in the big file and the page guard with real Drawers were not run. The mark on cost (M6, at most 10% more) failed too. The mark on looks (M4) passes by the product owner's blind comparison of 1 January 2027 (2 of 2 pairs about the same); the tester had noted a header that differed on one screen of one run. M3 and M6 stay failed. It was not faster because the four Drawers take many more model steps together than one director and its helpers, and one slow screen sets the total.

**Open before it is switched on:**
- **One more fault, repaired (FR-8.13: a loose shape of a failed script is now removed; tried in Penpot on 2 January 2027, below).** In one run with a model, a script of a Drawer failed after it had made a rectangle and before it had put it into its board, and it had not asked to be rolled back. A loose grey rectangle stayed on the page over a screen, and the screen was reported done.
- **Known limit: Stop during the removal of the empty boards.** When a board could not be counted, the answer says "Stopped by the user. 0 of 4 screens built." although the screens stay on the page.
- The page guard with real Drawers (another page opened during a build) is not measured.

**Spike 6.17 (1 January 2027): why several screens at once cost more, and why they were not reliably faster.** Two parts: an analysis of the logs of the runs above (free), then 14 counted runs in Penpot.

*The causes, from the 4 runs above.* Side by side does not slow a screen down. The 24 to 32 s for a screen drawn by one agent is the whole run divided by four: one script per screen and one check for all. Side by side, each Drawer also runs its own round of checks and polishing. All four screens were drawn after 41 and 44 s, against 71 and 69 s with one agent, but the Drawers went on for another 44 and 65 s.

| Cause | Share of the extra time of the slowest screen, two runs | Certainty |
|---|---|---|
| Checks and polishing, mostly suggestions. On both slowest screens the layout check had 0 errors from the first check on | 74% and 80% | Proven by the logs |
| Dismissing suggestions and the report | 18% and 10% | Proven |
| Drawing in 2 or 3 scripts instead of one | 6% and 8% | Proven |
| Start and look-ups of each Drawer | 3% and 3% | Proven |
| Waiting for the script queue | 0.2 s and 0 s | Proven |
| Limits or retries of the provider | No sign: a step took as long as with one Drawer | Retries are not recorded |

*The three ways that were tried,* in a test build (`c1874e9`, branch `trial/srs34-screens-polish`), beside one agent:

- **As it is:** the Drawers of FR-8 as in develop.
- **One review round:** two rules more for each Drawer. Check the layout, look at one picture, repair in one script, check again; go on only while the layout check reports errors. No `beauty-check`, `look-at` or `dismiss-suggestion`.
- **One review round and one script:** also draw the whole screen in one script.

**Ready** is the moment the last script that changes a screen ends. It is not the moment the chat says Done, which comes later, and a screen is not known to be usable before it. The record takes it from the calls of each Drawer. With one agent, three runs end with a script that touches several screens; there the screens were read from the script.

Prompt B, `gpt-6-luna`, level low. Medians, with the lowest and highest value:

| Measure | One agent (5 runs) | As it is (2) | One review round (3) | One round, one script (4) |
|---|---|---|---|---|
| First screen ready (s) | 52.1 (47.3 to 201.2) | 59.8 (58.1 to 61.5) | 33.5 (33.4 to 51.8) | 34.8 (31.3 to 39.4) |
| Average wait until a screen is ready (s) | 118.1 (89.5 to 201.2) | 86.5 (84.5 to 88.4) | 45.2 (42.8 to 60.1) | 55.1 (41.0 to 84.3) |
| Total (s) | 187.6 (138.5 to 201.4) | 132.6 (125.7 to 139.4) | 66.5 (64.5 to 87.5) | 94.4 (82.5 to 125.9) |
| Cost (USD) | 0.051 (0.032 to 0.065) | 0.052 (0.048 to 0.056) | 0.032 (0.029 to 0.051) | 0.043 (0.035 to 0.073) |
| Layout errors | 0 | 0 | 0 | 0 |

| Mark, fixed before the runs, each against one agent | As it is | One review round | One round, one script |
|---|---|---|---|
| 1. First screen ready sooner (median) | **Fails** | Passes | Passes |
| 2. Average wait: every run better than the best run of one agent | Passes, by 1 s | Passes, by 29 s | Passes, by 5 s |
| 3. Total: median at least 20% lower, and no run slower than the slowest of one agent | Passes | Passes | Passes |
| 4. Cost: median at most 10% higher (NFR-4) | Passes | Passes | Passes |
| 5. Looks: no more layout errors, and not worse in the blind look (NFR-3) | Errors pass, look open | Passes (blind, 1 January: 12 of 12 pairs about the same, 3 runs a side) | Errors pass, look open |

**Result.** One review round is the way to build (part 6.18). One script on top brought no gain that can be seen: its medians are worse in all four measures and the ranges overlap. In the drawings, one run as it is left one text outside every screen; the records note no other difference.

**Limits.**

- For the first ready screen the ranges overlap: one of the 3 runs of one review round took 51.8 s, the best run of one agent 47.3 s.
- One prompt, one model, one level, four screens, and 2 to 5 runs a side. Other numbers of screens, other models and a file with a design system were not tried.
- The load of the computer was 4.9 to 7.9 at the start of the runs. A first try of two runs is not counted because of the load, though both finished: one agent 154.2 s, $0.054, load 10.5 at the end; as it is 114.9 s, $0.085, load 8.6. The load cannot explain the result of one review round: its slowest run (87.5 s) is 51 s faster than the fastest run of one agent.
- A test suite ran by accident from about 20:06 to 20:09:40. It touches the end of one run as it is, the second run as it is, which ended at a load of 10.8, and one run of one agent, whose load stayed under the limit set before. Without that run of one agent the marks come out the same.
- For one run of one round, one script the load at the end was not recorded.
- The times of one agent are longer than in the runs above (97 and 126 s), on another build. Compare only inside one table.
- **The cost of one agent will fall.** In 4 of its 5 runs the director read the whole page back near the end, which cost about $0.025 to $0.036 a run; it also happened in 1 of 3 runs of one review round ($0.015) and in 2 of 4 runs of one round with one script (about $0.017 each). SRS-37 FR-13 limits such reads. Without them, by our estimate, the medians would be about $0.029 for one agent and $0.032 for one review round, about 12% more. Mark 4 would then narrowly fail, and NFR-4 asks for the product owner's agreement.

**Decided by the product owner (1 January 2027):** mark 5 passes for one review round (blind, all about the same), and about 12% more cost than one agent is accepted (NFR-4). Clearly more would be reported and is not accepted.

**Part 6.18 (1 January 2027): one review round is built** (FR-8.11) and goes to `develop`; nothing goes to `main` without the owner's decision. The two rules are those of the spike, word for word and in the same place. Nothing else of the trial build came along. **Not yet tried in Penpot with this version.** The tries, one run each unless said, own file, `gpt-6-luna` low: four screens (prompt B); two, three and six screens; four screens in a file with a design system (2 runs); Stop after the first screen has content; undo after a build; and the switch off. In every run the calls of `beauty-check`, `look-at` and `dismiss-suggestion` by Drawers, the layout errors, missing asked-for parts, total time and cost are recorded. They show that the build works, not how fast it is.

**Part 6.18, tries and repair (1 January 2027).** Of 8 tries 7 passed. With a library in the file (2 runs), one screen of 8 typed the library's hex values (82 fills not linked) and used the default font, and one placed no component. In each run the four Drawers got the same style and rules. Both styles named the colour groups (Brand, State, Surface, Text) and told the Drawer to reuse them, with no id or name of a single colour, text style or component; the second also gave nine hex values of its own as a fallback. The screen with the hex values had read all the colour and text style files itself, so the library was within reach. It drew everything with `ui.*` (about 50 calls), which takes only hex values and has no text style or font; the seven other screens used `api.create...`. That is strong evidence for the cause, from one screen, and no proof. A first repair, linking colours after drawing with `replace-color`, was taken out at review: with a hex it also makes see-through fills of that colour solid and can change fills in copies (its own part, 6.35). The repair now helps while drawing (FR-8.12). **Not yet tried in Penpot.** The row of a stopped screen said "Failed" and ": Stopped"; it now says "Stopped".

**In Penpot, 2 January 2027** (parts 6.18, 6.36 and FR-8.13).

- **FR-8.13, AC-31:** a loose rectangle, a loose copy and a loose main component after a failed script, 2 of 2. The undo of the main component case was tried once.
- **"Quieter" (part 6.36, FR-10.7):** four cards, 2 of 2.
- **Several screens with a library (part 6.18, FR-8.12):** 3 runs of 2 screens. Each screen had 32 to 67 layers linked to the library and 0 to 6 single library colours typed by hand. Icons and charts were typed every time.

**Phase 4, size of the start, 2026-12-30** (`npm run check:start`, production build).

| | Entry chunk | All files loaded at the start |
|---|---|---|
| Before | 2,514,552 bytes | 3,176,786 bytes |
| After | 1,457,199 bytes | 2,122,033 bytes |

**Phase 4, in Penpot, 2026-12-31.** Before: `94173ed` (the measuring step only). After: `71938be`. E2E builds from `localhost`, Chrome 159 on a Mac, one test file, builds alternated, 3 runs each. A session is the panel closed and opened again. The load of the computer was 2.5 to 4.7 and no tests or builds were running. Trial step `panel-rag`, no model call. Each cell has the three runs, then the median.

| Measure | Before | After |
|---|---|---|
| First search, model not in the browser | 8.1, 10.4, 9.8 s: **9.8 s** | 10.3, 8.8, 8.7 s: **8.8 s** (no clear difference) |
| First search of a later session | 1.7, 3.0, 13.2 s: **3.0 s** if the panel is opened again at once; as the row above after some minutes | 0.68, 0.60, 0.66 s: **0.66 s** |
| First search after the background load (from the kept copy) | none | 0.53, 0.55, 0.48 s: **0.53 s**; the load took 0.13 s, with no long task |
| Later searches, same guide (5 in a row) | 20 to 39 ms, median **23 ms** | 21 to 38 ms, median **23 ms** |
| First search of the second guide | 6.4, 1.6, 2.3 s: **2.3 s** | 0.35, 0.35, 0.37 s: **0.35 s** |
| Longest freeze, first search (all sessions) | 313 to 336 ms: **318 ms** | 207 to 276 ms: **218 ms** with the kept copy, 214 ms with a download, 265 ms after the background load |
| Longest freeze, first search of the second guide | 216, 220, 218 ms: **218 ms** | 153, 153, 175 ms: **153 ms** |
| Model requests, first search of a later session | 9 | **0** |
| Two searches at once, new session (one run) | 2 guide loads, 18 model requests | 1 guide load, 9 model requests |
| Start of the panel: first text field | 231 to 315 ms, 6 runs: 250 ms | 146 to 319 ms, 9 runs: 214 ms (inside the spread) |
| Script files loaded until then (E2E build) | 3,609,931 bytes | 2,556,070 bytes |

A quick reopening is faster in the build before because the browser's own cache can still answer: the server hands out the same signed address for a short time, and the files then come back as "not changed" (304). Later the address changes and all 28 MB are downloaded again. So the first-search row is the fair comparison for a session on another day.

**Is the gain clear (NFR-6)? Yes, for the first search of a session:** 0.60 to 0.68 s against 8.1 to 10.4 s on another day, and against 1.7 s in the best quick reopening. The second guide and the freeze are also better by more than the spread. There is **no gain** in the very first download, in later searches, or that can be shown in the start of the panel on this computer: there the files come from `localhost`, so 1 MB less costs almost nothing. Over a real network it was not measured. A freeze of more than 100 ms is still there in the first search of each guide (§3, Web Worker).

**The other checks (AC-12, AC-13)**

- After a reload of the tab: `source: 'kept'`, 0 model requests, and none to `tfhub.dev`, `www.kaggle.com` or `storage.googleapis.com` in the network list. In a session that downloads, the same list shows them.
- The cache holds 10 entries: the 9 files (28,369,009 bytes) and the manifest, each file with its hash.
- `forget`, then a search: downloaded again and kept again.
- A damaged copy, one session each: one byte changed at the same size, a file deleted, the manifest deleted, `model.json` cut in half. Each time the model was downloaded again, the search worked with the same results, and the copy was whole again.
- The results of three queries (two guides) are the same before and after: same ids, order and addresses, and scores that differ by at most 0.00001.
- **The background load (FR-7.4)**, in one real chat with PenpotWizard (`gpt-6-luna`, Low, about $0.002 with the greeting; the answer alone $0.0001), with the kept copy deleted first. The greeting ended, and nothing was loaded in the 7 s before the question was sent. The search code started to load when the answer ended, then the model (4.1 s). The next search made no model request and took 0.54 s.

**Not run:** the build on its public address, another browser or computer, a full disk, two tabs at once, a handoff or Stop in a real chat, and the retry after a failed download. The unit tests cover a full disk, the lock between tabs, the handoff, Stop and the retry, with made-up browser parts.

**Phase 2, in Penpot: measured, not kept** (31 December 2026, `gpt-6-luna`, Low). Before is the branch's base, after is the branch with the part. Medians of 3 runs each for A to C. Two runs before and one more were replaced (load of the computer, a network error). One kept run before also had a high load, which favours the build after, so the outcome does not depend on it.

| Prompt | Measure | Before | After |
|---|---|---|---|
| A, one screen (Drawer) | Build part | 32.8 s | 57.9 s |
| | Total time | 78.7 s | 140.0 s |
| | Cost | $0.0121 | $0.0184 |
| | Script characters | 11,627 | 15,117 |
| B, four screens (the director draws itself) | Build part (the ranges overlap) | 124.3 s | 165.9 s |
| | Total time | 150.2 s | 209.7 s |
| | Cost | $0.0467 | $0.0530 |
| | Script characters | 33,327 | 39,310 |
| C, recolour (Modifier in code mode) | Total time | 128.2 s | 94.3 s |
| | Cost (neither the times nor the costs overlap) | $0.0291 | $0.0154 (-47%) |

| Edits E2 to E5 (Modifier, once each) | E2 | E3 | E4 | E5 |
|---|---|---|---|---|
| Total time before | 22.6 s | 20.4 s | 15.1 s | 72.3 s |
| Total time after | 47.0 s | 31.6 s | 19.2 s | 64.6 s |

E2 misses its checklist in both builds.

**Components K1 to K5** (ComponentBuilder, once each; K1 to K3 run again after, and the repeats count, as fixed beforehand, because another job had run on the computer). Sum 360.8 s before, 295.2 s after (-18.2%; the rule asks for -20%), faster in 4 of 5, 5 of 5 checklists in both, cost $0.0769 before and $0.0454 after (-41%). With the first times: faster in 3 of 5, -19.6%.

**Outcome, by the rule fixed before the runs (NFR-6, D-7):**

- **`ui` helpers: not kept.** Both prompts were slower and dearer, with longer scripts. A used the helpers in 2 of 3 runs after; the run without them was slow too (124.4 s), so the slowdown of A cannot be put on the helpers alone. In B, asked parts were missing in 3 of 3 runs after.
- **Code mode for Modifier: not kept.** The gate of FR-6.3 fails. C was quicker and cheaper, but its checklist was missed in 3 of 3 runs after; before, 2 of 4 met it. The edit E5 met its checklist after (4 of 4) and not before (3 of 4), but ended at the step limit without a closing answer; E2 missed its checklist in both builds. One run after was quick partly because it recoloured less.
- **Code mode for ComponentBuilder: not kept, narrowly.** It meets every checklist and is much cheaper, but the gain in time is under the mark. One run each is weak evidence. **Question for the product owner:** measure it again with 3 runs each?

**Checked without a model, and passed:** positions, icons, shadows, one undo, rollback, the error texts, and both script engines alike. The helper for texts took 70 ms per text, because it waits until Penpot has measured the text. Spent on this phase: $0.79. **Not done, though the plan had it:** two more runs of B where the ranges overlapped, and a second try of the missed edit E2 in both builds; neither could change the outcome. **Not checked:** without a script engine; the request sizes from the network; a blind look at the pictures (the product owner's; done on 1 January 2027, below).

**Faults found on the way that are older than this phase (open):**

- A call without `await` in a script puts the raw shapes drawn after it at the bottom of the board, hidden.
- The page check reports 0 errors on screens with missing charts, icons or buttons.
- Weight 500 with "Source Sans Pro" fails and costs a script.

**Spike 6.19 (1 January 2027): why the drawing helpers brought no gain.** Two parts: an analysis of the logs of the phase 2 runs above (free), then 10 runs of prompt A in Penpot with three smaller sets of helpers ($0.18).

*The causes, from the phase 2 runs.* Six runs had the helpers on offer, and five of them used them.

| Cause | What the logs show | Certainty |
|---|---|---|
| A text weight that the font does not have stops the script, which is then written again | Once in each of the 5 runs that used helpers, 11 to 29 s each time | Proven |
| `ui.text` waits until Penpot has measured the text | 65 to 70 ms per text. All scripts together ran about 3 s longer in A and 12 s longer in B; the wait is part of that | Wait proven, its exact share not |
| A call of `ui.text` is longer than a call of the agent's own short helper | About 110 to 120 characters against 60 to 80 | Proven |
| `ui.icon` was never used, so icons were still written out as SVG | 0 calls in 6 runs | Proven; the reason is not known |
| More reasoning. The largest block of extra time in A, a little under half | 7,207 tokens on average against 3,733 in A | Measured; the reason is not known |

*The three sets that were tried,* each with one change more than the one before: **U1** only `ui.text` and `ui.icon`, with the icon names in the prompt; **U2** also the nearest weight the font has, instead of an error; **U3** also no wait for a text without a width.

Prompt A, `gpt-6-luna`, level low, one build. Each set ran twice, between runs without helpers:

| | Without helpers (4 runs) | U1 (2) | U2 (2) | U3 (2) |
|---|---|---|---|---|
| Total time (s) | 149.0, 69.2, 109.8, 71.4; median 90.6 | 143.3, 208.5 | 137.7, 153.5 | 97.6, 114.9 |
| Cost (USD), median | 0.0120 | 0.0256 | 0.0209 | 0.0148 |
| Calls of a helper | not offered | **0 and 0** | **0 and 0** | **0 and 0** |
| Layout errors at the end | 0 | 0 | 0 | 0 |

By the rule fixed before the runs (a set is dropped when both its runs are slower than the median without helpers) **all three are dropped**, and prompt B was not run.

**Result: no gain seen. It is not proven that the helpers make a run slower.**

- **No helper was called in the 6 runs**, although their description was in the request and they worked in a check without a model. So these runs measure a longer prompt, not the helpers. U2 and U3 were never put to the test by an agent.
- **The times overlap:** 97.6 to 208.5 s with a set, 69.2 to 149.0 s without. Chance alone gives a difference this large about once in 15 times.
- **Why no helper was called is not known.** Prompt A asks for icons drawn with `createShapeFromSvg`, which may explain `ui.icon` but not `ui.text`. On 31 December 5 of 6 runs did use helpers, with the same prompts A and B but a longer description with all four helpers.

*Failed scripts.* 9 scripts failed in the 10 runs, all in lines that call Penpot directly: a weight the font does not have (2), `verticalAlign` "middle" (2), a colour with its opacity in the hex (1), broken SVG (1), a syntax error (1), `appendChild` on something that is not a board (1), a colour given as a weight (1). In both cases of the weight the script set the weight before the font. A change in `api.createText` would have prevented none of the 9.

*Checked without a model.* `api.createText` takes "Inter" with the weights 400 and 500. It refuses "inter" in lower case. It rightly refuses "Inter" 450, but the message speaks of "Inter Tight": `pickFontVariant` takes Penpot's first partial match, not the exact name.

**What follows.** The spike found no proven way to make the helpers faster, so the product owner decides about them. Two small faults of the font tools are proven and can be repaired under SRS-10 (FR-1.6, FR-6.3). The nearest weight is proven to work without a model, but not to save time.

**Scripts for the Modifier:** the step that drops the places is a list typed by hand. The agent reads all the violets, then types hex codes into the writing script and leaves some out (5 of 5 script runs, proven). The check afterwards repeats the same list or is missing, and `replace-color` takes one hex at a time and skips gradients. It is not shown that scripts do worse: without them 2 of 4 runs passed the checklist, with them 0 of 5, which chance alone gives about 1 time in 6. Proposed, not built: an option of `replace-color` for all shades of a colour. Open for the product owner: whether pale shades and colours inside imported drawings belong to "everywhere".

**Limits.** One prompt, one model, one level, 2 runs for each set. The shares of time are worked out from the records, not measured directly. The runs of 31 December did not strictly alternate.

**Phase 2 again, in Penpot (part 6.8, 1 January 2027, `gpt-6-luna`, Low).** Then on in develop by the product owner's order (part 6.16), whatever the marks said.

- **Code mode for ComponentBuilder.** Five fixed components per set, 3 sets with scripts against 4 without. Median sum of a set 258.0 s and $0.0498 against 370.8 s and $0.0789: 30% faster and 37% cheaper. The slowest set with scripts took 315.3 s and the fastest without 321.0 s, so "clearly faster" is met only just. Checklists 15 of 15, and the user was back on their own page 15 of 15. The first round, on an earlier build, did not end with the user on their page; `create-page` stays a normal tool for that reason. The product owner's comparison of the pictures: 5 better with scripts, 5 better without, 5 the same.
- **Code mode for Modifier:** not kept by its own rule. C missed its checklist in 2 of 2 runs with scripts (one dark violet shape left in the avatar drawing, the second time also one in the card's chip icon); E2 passed 3 of 3. The measurement stopped there, so no run without scripts was made.
- **`ui` helpers:** the three smaller sets were dropped and no helper was called (spike 6.19, above). The set that is on has the four helpers and, from the second smaller set, the nearest font weight (FR-5.2), which is proven without a model and not shown to save time. Those four were slower and dearer on 31 December.
- **Not measured:** the version that is on, together with the pages read in parts and the scripts without `await` of the joint repairs.

**Phase 5: the button Fix now, on in develop (1 January 2027).** By the product owner's order (part 6.16) the button is built although the marks of AC-20 are not met; SRS-37 §3, numbers 14 to 16, are its known faults. It needed the repair of FR-9.3 for text styles first. The agent tools are not built. Tested on the fake Penpot only.

**Phase 5, engine, in Penpot: works, but not kept for users** (31 December 2026, build 0cd1d63, load 6 to 18, so times are rough).

- **Why it stays off (D-7, NFR-3).** The score got better and the picture worse on all 3 screens that were compared: a dashboard drawn by an agent (24 to 11 warnings) with the icon of one tile 24 px off, nearly outside it, three labels 4 px off centre and a bottom bar that no longer reaches the edge; a page of 5 panels (6 to 4) with the text of 3 panels on the panel's edge; a list of cards (17 to 3) with every dot at the card's edge. Better: contrast, small text, card edges.
- **Cause.** When a card, its icon and its text are siblings, the rule for side margins (Q-1) takes the content of the card for a part of the screen, and no rule counts the damage. The same finding goes to agents today.
- **What it needs before it can be on:** Q-1 must leave out what lies on a card; a fix must not move content nearer to the edge of the surface under it; then a new comparison of pictures.
- **A child of a group cannot be moved:** Penpot gives `boardX` relative to the parent when read, and takes it relative to the board when written, so the compare refuses (safe, but one such move blocks its plan).
- **The three causes, found offline on 2027-01-01 and repaired by code:** (1) icons 24 px off: Q-1 took the inset of an icon on a tile for a side margin of the screen (now SRS-17 FR-2.1); (2) labels 4 px off centre: B-3 `spacing` moved the three good labels to match the odd one; (3) the bar ending early: Q-3 `height` shortened the bar and its background. Panels and cards: a moved panel left its text behind, and dots and texts reached the edge. (2) and (3) are refused by the safety check of FR-9.4. The whole screens rebuilt offline (`fixScreens.test.js`) show no harm; new pictures in Penpot are open. **After the first review (2027-01-01):** what follows a surface now follows its side or middle, also when the surface changes size; centring is no longer taken for harm; a label left off centre in a grown button, a badge pulled across its tile are repaired. **This said too that a tab label left smaller than the others was repaired; it was not** (the active tab is bolder, and only it grew).

**After the second review (2027-01-01):** the safety check was turned around (FR-9.4): from known kinds of damage to nothing that a step touches may get worse. The tab labels are now treated alike whatever their weight; on the dashboard they stay at 10 px together, as 12 px does not fit their boxes. Q-1 gives no side margin to items spread evenly over a band (SRS-17 FR-2.1). Measured offline with the same screens before and after:

| | Before | After |
|---|---|---|
| Random screens with something worse, 2,000 seeds (`fixRandom.test.js`) | 970 | 0 |
| Findings with a fix that the plan repairs, random screens | 9,494 of 19,763 (48%) | 8,419 of 19,009 (44%) |
| The same on the 11 trees read from Penpot | 183 of 384 (48%) | 170 of 381 (45%) |
| The same on the 9 rebuilt screens | 58 of 85 (68%) | 51 of 83 (61%) |

About nine of ten repairs are kept. The judge and the check were written by the same hand, so 0 shows that the known kinds of harm are gone, not that there is none. In the generator, the rows of a card inside a card were given equal gaps (they were drawn 12 and 8 px apart, and evening them out was judged worse). New pictures in Penpot are open.

**After the third review (2027-01-01):** code makes only the kinds of FR-9.2. Each kind was run alone on the random screens of three generators and on the 20 trees, and the flagged pictures were looked at; then the allowed kinds together. Flags left: 26 of 400 pages with a dialog, all a dialog's shape judged against the hidden page behind it, none harm to the eye (looked at as pictures). The 20 trees were looked at before and after: nothing worse but for one. **Harm left:** on `real-s7-6` B-5 makes one of four equal row texts 15 px while the others are 14, 13 and 14, because the check for alike texts only looks inside one parent. It must be repaired before the engine is ever switched on. A looser margin rule left more repairs but moved an icon 4 px out of the column of the icons in the other input fields (seeds 905 and 1817 of the desktop pages), so it was not taken.

| Repaired of the findings with a fix, 2,000 seeds | Before | After |
|---|---|---|
| Random screens | 8,419 of 19,009 (44%) | 5,261 of 19,009 (28%) |
| The 11 trees read from Penpot | 170 of 381 (45%) | 76 of 298 (26%), 70 of them (23%) of an allowed kind |

**Little is left:** on real trees about one finding in four that has a fix is repaired. Whether a button is worth that is the product owner's call.

| Kind (all allowed together) | Real trees: repaired of found | Random screens (three generators) |
|---|---|---|
| B-1 `move` | 10 of 13 | 5,408 of 7,276 |
| B-2 `align` | 33 of 63 | 14,893 of 31,237 |
| B-5 `font-size` | 6 of 18 | 415 of 2,373 |
| B-11 `font-size`, `move` | 1 of 1 | 857 of 1,371 |
| Q-1 `margin` | 2 of 10 | 1,118 of 4,702 |
| Q-2 `inset` | 0 of 1 | 199 of 283 |
| Q-4 `spacing` | 3 of 3 | 983 of 2,659 |
| Q-6 `resize` | 1 of 56 | none found |
| Q-9 `font-size` | 14 of 26 | 0 of 8,998 |
| All other kinds, repaired on the way | 6 of 107 | 2,927 of 34,701 |

Real time of one plan (`fixTime.test.js`): the largest real tree (117 layers) about 0.1 s; a page of 381 layers stops at the 300 ms of FR-9.4 with part of the fixes, and takes 2.3 to 5.6 s without the limit.
- After a put-back, the first Cmd+Z shows nothing (an empty step). A hand edit made in the about 0.1 s between writing and checking joins the undo step.

Free, no model, e2e build, with the trial steps `panel-copy`, `panel-fix` and `panel-adjust`. Plugin size: 359.7 KB of 400 KB in the production build, 388.0 KB of 440 KB in the test build.

| Check | Pass | Result |
|---|---|---|
| `panel-copy` on the 10 screens of S-7 and the 122-shape dashboard: shapes, before, copy, real, planning time, depth, width, lints, cut | Planning at most 300 ms plus one try on every screen; no screen worse than before | No screen worse by score. 2 to 58 ms, dashboard (118 shapes) 215 ms. Copy and real page scored the same on 5 of 13 |
| `panel-fix` on the same screens: status, the four times, copy and real score the same or not (AC-27) | Recorded | 12 of 13 applied, 1 without a helpful fix. Dashboard: read 76, plan 246, write 252, check 54 ms |
| One undo after an applied fix with moves, with a gap in auto layout, and with a font size; one more undo | The page is as before, layer by layer; the second undo takes nothing of the fix | Passes: 0 differences for font size, move, resize, radius with colour, gap with padding, group, text |
| `panel-fix` with `forceWorse` | `unchanged`, the page as before; whether Penpot shows an empty step | Passes; an empty undo step is left |
| `panel-fix` with `forceWorse` and `holdMs`, a written shape moved by hand meanwhile | `kept`, the move by hand is still there | Passes, also for a deleted shape and another page opened |
| A shape moved between the reading and the writing | Nothing written the first time, then a new plan | Not tried as a real race; wrong old values are refused |
| A fix in a card that its board's layout moves (gap change and a move inside the card) | The page ends as the copy said; `forceWorse` puts it back | Passes, exact place, no extra 8 px (sent by hand) |
| A resize of a fill and of a fit-content child; a radius with four different corners | Not written | Passes: left alone |
| A locked shape, a shape in a locked board and a component copy among the findings | Neither is written; the others are | Passes: left alone, the others fixed |
| `panel-adjust`, the 7 goals on a flex card, a row of 3 texts and a text | Right way, a value of the design, one undo | Right way, 41 to 222 ms, often nothing that fits; undo not tried here |
| Panel reloaded during `holdMs` | 8 s later the undo block is closed | **Fails:** the block was still open after 12 s and closed at 27 s, not by the plugin's own 8 s timer |
| Plugin reads: padding and gap of a flex, `fontWeight` as text, `borderRadius` 0, a layer that is hidden, `parentX` and `boardX` in a board and in a group, `horizontalSizing` of a layout child | What is written compares equal when read back | Exact in a board; a child of a group is refused (above). Sizing reads `fill`, `fix`, `auto` |
| Does `penpot.currentFile.revn` rise after a hand edit before the save? | Recorded | It rises about 3 s after the edit: of no use |

**Phase 6, fast edits: built, switched off** (31 December 2026). Production build: phase 6 adds no plugin code (`dist/plugin.js` is byte for byte the one without it), and the engine is a file of its own that is loaded only when fast edits are built in. To turn it on: the product owner checks the labels of S-6 and says yes to D-11, the edits made on real designs are looked at (AC-26), then `fastEditsBuilt()` is changed.

**Part 6.29, repair of fast edits (1 January 2027), in Node only; not tried in Penpot.** "Bigger, clearly" on the 28 texts of the saved test page (`goalGain.test.js`), as saved (boxes fixed) and with every box growing with its text:

| After step | Kept, as saved | Kept, growing boxes | Taken by the plan, then refused by the check (growing) |
|---|---|---|---|
| Before | 6 | 13 | 4 |
| 1 reason kept, 2 reading | 6 | 13 | 4 |
| 3 one list of harm | 6 | 10 | 0 |
| 4 tight boxes grow | left out: 0 boxes are as high as their lines (the mark was at least 9 kept) | | |
| 5 colours, 6 line-up | 6 | 10 | 0 |

Of the kept edits 6 of 6 (as saved) and 4 of 10 (growing) grow the text by less than 25%. On the 11 real screens the plan takes fewer edits than before (757 to 463), but more than the check would have kept of them (433), and 468 after the repair of the first review, plus 4 on `legend.json`. Several texts asked for at once (`goalGain.test.js`): 65 of 124 requests taken, 287 texts changed, none with harm, and no request refused where one size for all equal texts would be kept. On 400 random screens, one text or shape each: 280 taken before (not all would stay), 127 after. Three sentences of the spike: "use the orange of the bills swatch here" and "make it purple like the shopping swatch" now find their colour in the list and **still go to the agent**, the shape being under its limit (0.70 and 0.49, limit 0.75); a legend name 5 px off is lined up in one write that the check keeps (`lineUpAlike.test.js`, an invented copy of the legend, made-up answers).

**With the lines of Q-6 as the measure of a cut text** (after part 6.28 was merged): of the 28 texts 13 are kept as saved (was 6) and 13 with growing boxes (was 10), none refused by the check; 10 and 5 of them grow by less than 25%. Whole screens: `real-agent-hotel` 118 (was 112), the others unchanged; several texts at once 70 of 124 requests, 297 texts. This is Node only, with the saved bounds; not tried in Penpot.

**With faults that may not grow** (part 6.29, big repair 2): the 28 texts unchanged (13 and 13). Whole screens: `real-agent-zine` 99 (was 102), the others unchanged; the 3 are texts that would reach deeper into a shape they already touched. Several texts at once: 70 of 124 requests, 296 texts (was 297). Spacing 537 of 4044 requests and random screens 127, unchanged. Node only.

**Part 6.36, nothing disappears (1 January 2027), in Node only; not tried in Penpot.** Found in Penpot: "quieter" turned a #dddddd card on a white board into #ffffff. Older than part 6.29: the same at `acf0be0`. A scan of `stronger` and `quieter`, three amounts, on every shape with a fill of the saved screens: 4,032 requests, 2,007 accepted before. After: 1,725 accepted, **462 answers changed** (282 now nothing, 180 another edit, none newly offered). By step: the floor on the changed shape itself 351; the shapes lying on it 93 more; the contrast rule for a text asked for 27 more. **After the two repairs of the review** (a shape over a drawn path is judged; a border or shadow counts only where it can be seen): still 1,725 accepted, 18 answers moved from a colour that left a shape unseen to another one, so **480 changed** from before the part (282 nothing, 198 another edit).

**Phase 6: on in develop (1 January 2027)** by the product owner's order (part 6.16), with the user's switch on at first. The steps above are not done. Known faults: labels of S-6 not checked by the owner (AC-26); large boards often fail because a reading stops at 150 ms; "much bigger" took a text from size 13 to 14; "all alike" looks only at siblings. While a move runs or a script writes, the plugin refuses the planned write and the agent gets the message (`fastEditDuringMove.test.js`). In the model `inv_consent` is unchanged; its tests run with the switch off. Run on 1 January 2027 with the bounds of `package.json`: `npm run test:formal:srs34` found no violation and `npm run test:formal:srs34:mutants` reported 37 mutants, 0 problems.

**Phase 6 in Penpot** (31 December 2026).

- **Normal state:** no row in Models and no decision request, also with a stored "on".
- **Free checks that passed** (trial steps of the test build): an adjust, a colour change and a line-up; undo after the adjust and after the colour change (**undo after the line-up was not tried**); a forced worse result changed nothing (by the trial step, not in the chat); a locked shape, a component copy, a message over 300 characters and a `/skill` message were not taken; with two boards and no selection there was no request; Stop aborts and nothing is written; an answer held 900 ms was not taken; the row in Models works by keyboard. **No screen reader was tried.**
- **Weak: large boards.** On a board of 425 shapes the two reads took 299 to 388 ms of the 400 ms allowed, and 2 of 3 chat messages went to the agent (the cause is the limit of 150 ms for each reading, see spike 6.20 below). On a small board they took 15 to 22 ms.

With a model, paid:

| Check | Model | Result |
|---|---|---|
| The 50 check edits of S-6 | Luna (OpenAI) | 28 taken, 28 of 28 right; answer median 192 ms, longest 1,629 ms, 2 over 800 ms. The trial step waits longer than the chat does, so in the chat 1 of the 28 would go to the agent (the other slow answer was for a message that the agent gets anyway) |
| The same | Jev (OpenRouter) | 24 taken, 24 of 24 right; median 174 ms, longest 615 ms, none over 800 ms |
| 12 real edits on a dashboard of 97 shapes, once each | Luna | 7 taken, all on the right shape and in the right direction: 4 of 4 adjust, 1 of 3 colour, 2 of 3 line-up; 0.9 to 1.4 s, median 1.2 s. 5 went to the agent with nothing changed: 2 were meant to, 3 were not. "Much bigger" took a text from size 13 to 14, so 1 px |

The real edits cost about $0.022. **The labels are the agents' own and the product owner has not checked them;** "right" on the 50 means the change was understood, not that the edit on a design is good. **AC-26 is not met and not claimed.** The 12 edits are not FR-1 runs, so NFR-1 (under 2 s when Fast edits does the edit) is not shown by them, though each taken one was under 2 s. The share taken on users' own messages is not measured.

**Spike 6.20 (1 January 2027): why fast edits often leave a message to the agent.** Two parts: an analysis of the code, the logs and the stored answers (free), then tries in Penpot with Luna (about $0.015). The counts marked * are repeated by `node .gluecharm/docs/plans/spike-results/srs34-s6/spike620.mjs` (no network).

| Question | Cause | Evidence | Proven? |
|---|---|---|---|
| Large boards | Each reading of the board stops at 150 ms, once 200 shapes are read. A selected shape near the top of the layer list is read last, so it is missing and the agent gets the message. The board is also read twice when the selected shape lies directly on it | In the 2 failed chat tries of 31 December the agent was called 166 and 186 ms after the message, with no decision request, so the limit of 400 ms was not reached. The real reading code on a made-up clock loses the top shape from about 380 shapes at 0.40 ms a shape, and from 270 at 0.57 ms* | The limit and its effect: yes, by code. That it caused those 2 tries: very likely. The shape counts are estimates |
| Large pages | After the paid request the whole page is read, within 1 s and up to 4,000 shapes. If it is cut, the agent gets the message | Code. About 1,750 to 2,500 shapes at the same speeds | The limit: yes. The counts are estimates, not tried in Penpot |
| "Much bigger" gave 1 px | Code uses only sizes the design has, drops those that fail a check, and takes the nearest one left. No minimum is asked, so 13 to 14 counts as "a lot" | One try in Penpot, repeated on a copy of that dashboard: 14 passes, 20 and 26 do not fit the text box. Of 173 texts on 11 real screens, 89 find no size, 47 grow by less than 25% and 37 by 25% or more* | Yes, by code |
| `nothing-fits` | The safety check and the page check refuse nearly every bigger size. **The fixed text box is one of the causes:** for 10 of the 22 refused texts it is the only one; 11 fail other checks too, and 1 already has the largest size | Two drawn screens: 6 of 28 texts can be made bigger, in Penpot and in Node. Of 164 sizes, 124 fail both checks, 17 only the safety check, 17 only the page check, 6 pass* | Yes, for these two screens |
| Growing boxes do not help much | The plan leaves out two kinds of harm, `apart` and `overlap`, that the check after writing counts. Such an edit is written and taken back every time | With boxes that grow in height the plan accepts 13 of the 28 and Penpot takes back 7. For 3 of the 7 the real page was read: each time the only harm was `apart` | Yes for the 3, assumed for the other 4 |
| A colour named after another shape | The colour is not offered: the list holds the 12 colours used most on the board. The shape answer is also under its limit (0.70 and 0.49, limit 0.75) | 2 sentences, 3 requests each, the same answers. With the two colours added, Luna picks the right one 4 of 4 times for each, at 0.96 or more | Yes for these 2. Adding the colours alone is not enough |
| A line-up with the names of a legend | Luna's answer is right and sure. Code refuses the move: the safety check (`anchor`), and behind it the check after writing (`apart`) and the rule about a second line (`edge`) | 1 sentence, 3 of 3 `nothing-fits` | Yes for today's code. On 31 December the safety check did not exist, and the reason of that try was not stored |

**The limit of 800 ms.** With the computer under load (7 to 18), 9 of 14 requests from the panel passed it, and the agent got the message for that reason alone. Without the limit, 14 of 14 requests of the same kind were answered in 159 to 587 ms. So it is not proven that the model is slow: the load is the likely cause. To be measured again on a quiet computer before the limit is changed.

**Models.** On the 50 check edits Luna takes 28 in each of 3 runs and Jev 23 to 26 in 3 runs, all understood as our labels say. The difference is small. Luna through OpenAI costs about $0.00024 a message on the small tables of S-6 and $0.00045 on a dashboard of 97 shapes; Jev about $0.00009 on the small ones. Jev was not tried on real designs.

**What the repair (part 6.29) does.** A reading may take 350 ms and is used again where possible, by our estimate enough for about 620 to 880 shapes with the top one selected. The reason is stored when the agent gets the message. The cause of `nothing-fits`, which 6.29 had to find first, is the one above. Proposed for 6.29: the plan counts the same kinds of harm as the check after writing, so that no edit is written only to be taken back. That alone makes no more texts bigger.

**Waits for the product owner.**

1. "Much bigger" goes to the agent when less than 25% is possible.
2. When Luna is unsure how much and its best guess is not "a lot", code takes "clearly". On the stored answers Luna then takes 36 of 50 instead of 28 (35 through OpenRouter), all as our labels say; Jev stays at 24*. The rule was found on the sentences it was scored on, so it needs new ones first.
3. The default model. Proposed: Luna for both companies. It is the default today, and with an OpenAI key the only one possible.
4. The limit of 800 ms (FR-11.6): keep it until it is measured on a quiet computer, or make it longer now.

**An older fault, found while building phase 6, not repaired:** the cancel dialog waits 5 s for a turn to stop. An agent's reply that arrives after that is stored in the conversation that is then open, not in the one the message was sent in, and the late turn can close the answer of a newer turn. Fast edits does not do this (FR-11, as built).

**Part 6.29, measured in Penpot (2 January 2027).**

| Case | Result |
|---|---|
| Board of 425 shapes | Taken 6 of 6, 735 to 762 ms; longest freeze 207 to 233 ms |
| Board of 797 shapes, the top shape selected | Taken 3 of 3, 1.28 to 1.41 s; freeze 370 to 385 ms |
| Board of 797 shapes, the bottom shape selected | Not taken 3 of 3 (reading limit 350 ms): the words go to the agent and nothing is written |
| A refused case | The message reaches the agent once, 6 of 6 |
| **Fix now** on 1,401 shapes in 14 boards | 3.0 and 3.2 s, freeze about 0.6 s; one undo gives back the page exactly |
