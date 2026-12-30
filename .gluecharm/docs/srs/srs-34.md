# SRS-34: A faster wizard

**Document ID:** SRS-34
**Title:** Less waiting between the message and the finished screens
**Version:** 0.1
**Status:** For review. Nothing is implemented. The two formal models pass (§9.3)
**Last updated:** 2026-12-30
**Repository:** plugin `penpot-wizard`
**Depends on:** SRS-3 (code mode), SRS-6 (delegation), SRS-10 (pages, tool lists), SRS-14 (token records), SRS-15 (page check)
**Will amend, when built:** SRS-3 (time limit of a waiting script), SRS-6 (a second tool that delegates), SRS-10 FR-14 (tool lists), SRS-33 AC-3 (the greeting)

## 1. Purpose

The user waits too long for finished screens. Most of that time the model is writing code. This SRS makes the wizard ask for less code, take fewer steps and build several screens at once, and it removes delays the panel adds itself. Every phase is measured before and after, and a change that brings no clear gain is not kept.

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

- **Greeting.** Every new chat sends a hidden message that asks the model to greet (`src/stores/conversationActionsStore.js:85`, `:152`). The user cannot send until it ends (`Footer.jsx:75`). Every built-in agent has a written `greeting`, and nothing uses it. The hidden message also stays in the history sent with later messages.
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
- **Scripts.** One script runs at a time. A second one waits 5 s and is then refused with `Busy` (`src/codeMode/config.js:48`, `src/codeMode/runScript.js`).
- **Text.** Every piece of streamed text redraws the whole answer (`src/utils/streamingMessageUtils.js`). A new message redraws every message (`MessageHistory.jsx`).
- **Knowledge base.** Two searches at once load the same guide twice. Each of the two guides loads its own copy of the search model (`src/utils/ragUtils.js`). Files are unpacked with `pako`; the browser's `DecompressionStream` took 44 to 54 ms against 99 to 121 ms (Chromium in a container, 5 runs per file).
- **Measuring.** The E2E command `agent-run` records the first shape only for tools named `create-…` (`src/e2e/agentRun.js`), so it misses shapes drawn by a script.

## 3. Scope

**In scope**

| Phase | Content | Requirements |
|---|---|---|
| **0** | Baseline | FR-1 |
| **1** | Quick wins: greeting, page summary, streaming, chat drawing | FR-2 to FR-4 |
| **2** | Less to write and send: drawing helpers, smaller requests | FR-5, FR-6 |
| **3** | Screens at the same time | FR-8 |
| **4** | Knowledge base | FR-7 |

Each phase is one or more parts of the four-role process in `CLAUDE.md` and is checked by the product owner before the next one.

**Out of scope**

- Service workers and new WebAssembly code. The slow parts are the model, the network and drawing, not computing.
- Moving the knowledge base or QuickJS to a Web Worker. Looked at again if a freeze over 100 ms is still measured after phase 4.
- Reads inside Penpot's tab (P1 to P9 of the runtime testing plan). Its tests T0 to T6 come first.
- Changing the model of a sub-agent: SRS-7 uses one model for the whole turn.
- Reasoning effort, OpenAI Fast mode, OpenRouter `:nitro` and prompt cache settings. They change cost or quality, so they are experiments first (§6.2).

## 4. Requirements

### FR-1: Baseline and measuring

- **FR-1.1** `agent-run` also records:
  - time to the first text or tool call of the model
  - time to the first shape on the page, also when a script draws it
  - total time and number of model steps, per agent
  - input, cached input, output and reasoning tokens (from the SRS-14 records)
  - characters of script code
  - per script: time waiting for its turn, and time running
- **FR-1.2** Three fixed prompts, kept in the repo:
  - **A, one screen:** "1 Dashboard" of the Nova Bank brief, sent to the Drawer
  - **B, four screens:** the whole Nova Bank brief (`plans/m5-results/gallery/p1.txt`), sent to WebProjectsDirector
  - **C, an edit:** a change of colour and spacing on the result of A, sent to the Modifier
- **FR-1.3** Each prompt runs 3 times before and 3 times after a phase that affects it, with the same model, level, Penpot version and an empty test page. The median and all values are written in §10.
- **FR-1.4** The records hold times, counts and names of tools. They hold no message, design content or key, and stay on the computer. Production builds do not contain the extra recording.
- **FR-1.5** The runs use the product owner's key and cost money, so each round starts only after they agree.

### FR-2: Greeting without the model

- **FR-2.1** A new chat shows the agent's written `greeting` at once, as a message of that agent. No model is called and no hidden message is stored.
- **FR-2.2** An agent without a `greeting` (one the user made) gets: `I'm {name}. What would you like to do?`
- **FR-2.3** The user can type and send at once.
- **FR-2.4** The greeting has no cost entry. It is saved by the same rules as any message (SRS-33).
- **FR-2.5** Chats saved before this change open as before.

### FR-3: Page summary

- **FR-3.1** A message to an agent that draws starts with a `<penpot-page>` block, so that the agent does not have to inspect the page first. This also applies to work given to a sub-agent, with a new summary each time.
- **FR-3.2** Content: page name and id; up to 20 top-level boards with name, id, position and size, and how many more there are; the free place for a new board; up to 10 active token sets by name.
- **FR-3.3** The free place is 200 px to the right of everything at the top level of the page, at the height of the highest top-level board. On an empty page it is 0, 0.
- **FR-3.4** Names are data. They are cleaned like the names in the selection block (SRS-12 FR-5.2), and the common instructions say so.
- **FR-3.5** Only the top level of the open page is read. After 300 ms without an answer the message goes without a summary; it never holds up the chat.
- **FR-3.6** The block belongs to the newest message only. It is not stored and not shown to the user. It is never put in the instructions, so the start of the request stays the same for the provider's cache.
- **FR-3.7** The Drawer's prompt says to use the summary and not to inspect the page before building.

### FR-4: Smooth chat

- **FR-4.1** The first piece of streamed text is drawn at once. After that the answer is drawn at most once per interval. The interval is 50 ms, or twice the time the last draw took if that is longer, and never over 500 ms.
- **FR-4.2** Text that waits is always drawn, also when no more text arrives.
- **FR-4.3** Waiting text is drawn before a tool call is added to the message.
- **FR-4.4** Waiting text is drawn before the message is closed: at the end, after Stop, after an error and before a handoff. The saved message has all the text that arrived.
- **FR-4.5** A timer left from a closed message draws nothing.
- **FR-4.6** The same rule applies to the text of a sub-agent under its tool call.
- **FR-4.7** A new message draws only itself. Messages that did not change are not formatted again.

### FR-5: Drawing helpers for scripts

- **FR-5.1** Scripts get a frozen object `ui`, in both engines:

| Helper | What it does |
|---|---|
| `ui.box(parent, { x, y, width, height, fill, radius, stroke, shadow, name })` | A rectangle placed relative to its parent |
| `ui.text(parent, text, { x, y, width, size, weight, color, align, name })` | A text that takes the height it needs |
| `ui.icon(parent, name, { x, y, size, color })` | A built-in icon, at the size asked for |
| `ui.frame(parent, { …, layout, gap, padding })` | A board, with flex layout if asked |

- **FR-5.2** Positions are relative to the parent. Colours, sizes and tokens are checked with the same rules as the existing tools. A wrong value gives an error that names the helper and the option.
- **FR-5.3** `ui` is built on the `api.*` functions, so limits, undo, the list of created shapes and the page check work as today.
- **FR-5.4** About 40 common interface icons from Heroicons (MIT licence) are bundled. An unknown name gives an error with the closest names.
- **FR-5.5** The code-mode prompt describes `ui` in at most 1,200 characters and says to use it instead of writing helpers. `describe-api` gives the details.

### FR-6: Smaller requests

- **FR-6.1** Modifier and ComponentBuilder work in code mode, as the Drawer does. Tools that scripts cannot use stay as normal tools.
- **FR-6.2** The instructions and tool schemas of every built-in agent are at most 60,000 characters, counted as in §2.2. A test fails when an agent goes over.
- **FR-6.3** An agent changes to code mode only if it passes the quality gate (NFR-3) on 5 fixed edits (Modifier) or 5 fixed components (ComponentBuilder). If it does not, it keeps its present mode, and this SRS says so.

### FR-7: Knowledge base

- **FR-7.1** A guide that is being loaded is loaded once; other searches wait for the same load. A load that failed can be tried again.
- **FR-7.2** Both guides share one search model.
- **FR-7.3** The search model is downloaded once and kept in the browser between sessions. If the browser does not allow it, it is downloaded as today. Depends on S-1.
- **FR-7.4** The model starts loading in the background after the first answer of a chat whose agent can search a guide. A failure there is silent; the search tries again.
- **FR-7.5** Files are unpacked with `DecompressionStream`, or with `pako` where that is missing.
- **FR-7.6** The knowledge base code is not loaded when the plugin opens.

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

- **NFR-2 Panel.** Measured as in T7 and T8: an answer of 20,000 characters keeps the panel busy under 40% of the time, and adding a message to a chat of 120 takes under 50 ms.
- **NFR-3 Quality does not drop.** For the same prompts, before and after are shown to the product owner without saying which is which. A change is kept only if the results are not worse, the layout check reports no more errors, and no asked-for part is missing.
- **NFR-4 Cost.** Tokens per prompt are reported with every result. A change that makes the cost of a prompt over 10% higher needs the product owner's agreement.
- **NFR-5 Safety.** The limits of SRS-3, SRS-6 and SRS-10 stay: what scripts may do, the budget per message, questions before deleting, and undo.
- **NFR-6 Keep or remove.** A change stays only if its gain is larger than the spread between runs.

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

## 5. Risks and limits

- **Screens may look less alike** when separate Drawers build them. `style` is the only thing they share. NFR-3 decides; one possible fix is to build the repeated parts first.
- **Nothing stops a script from drawing outside its board.** It is a rule in the prompt; the layout check only sees some cases.
- **The provider may refuse several calls at once** (rate limit). The SDK tries again; a screen that still fails is reported (FR-8.7).
- **More calls run when the user presses Stop**, so more tokens may be lost.
- **Undo.** Each script is its own undo step, so scripts of different screens alternate in the history.
- **If the user changes page during a build**, writes are refused by the check of SRS-10 FR-2.6, as today.
- **The summary can be old** when the user edits during a turn.
- **The greeting is in English only**, and always the same text.
- **Code mode may be worse for small edits**, because a script is longer than one tool call. FR-6.3 checks it.
- **Three runs are few.** Model times vary a lot. Results near a limit are run again.

## 6. Decisions and experiments

### 6.1 Decisions (proposed, for the product owner)

| ID | Decision |
|---|---|
| D-1 | One SRS for the plan, built and approved phase by phase |
| D-2 | The written greeting replaces the model's greeting |
| D-3 | 4 Drawers at a time. With 3, the fourth screen would have to wait for a place, and prompt B would miss its target |
| D-4 | Boards are created by code before the Drawers start, so they cannot overlap and the user sees something early |
| D-5 | A failed screen keeps what was drawn. Only empty boards are removed |
| D-6 | Heroicons for `ui.icon` |
| D-7 | Quality decides over speed: a faster result that looks worse is not kept (NFR-3) |

### 6.2 Experiments

| ID | Question | Needed for |
|---|---|---|
| S-1 | May we host or keep the search model? Licence, size, and does the browser keep it inside Penpot's iframe? | FR-7.3 |
| S-2 | Does Penpot give correct results when look, layout check and image calls of one Drawer run while another Drawer's script runs? | FR-8 |
| S-3 | How much time and quality does a lower reasoning effort change? | A later version |
| S-4 | What do OpenAI Fast mode and OpenRouter `:nitro` gain, and cost? They would be a choice of the user, off at first | A later version |
| S-5 | How much of the input is already read from the provider's cache? | A later version |

## 7. Acceptance criteria

Test titles carry `SRS-34 AC-n`.

| ID | Criterion | Covers | Check |
|---|---|---|---|
| AC-1 | `agent-run` returns every value of FR-1.1, also for shapes drawn by a script; the records hold no content; a production build has no recording code | FR-1.1, FR-1.4 | Unit tests, search in the build |
| AC-2 | §10 has the baseline: 3 prompts, 3 runs each | FR-1.2, FR-1.3 | Runs in Penpot |
| AC-3 | A new chat shows the greeting with no model call, no hidden message and no cost entry; the user can send at once; old chats open | FR-2 | Unit and component tests |
| AC-4 | The page block has the limits, the cleaned names and the free place of FR-3; it is missing after 300 ms; it is not stored and not in the instructions | FR-3 | Unit tests |
| AC-5 | In the runs of A after phase 1, the first tool call is not an inspection of the page | FR-3.7 | Runs in Penpot |
| AC-6 | With fake timers: draws per interval, all text drawn at the end, after Stop, error and handoff, text before a tool call, no late draw | FR-4.1 to FR-4.6 | Unit tests |
| AC-7 | A new message in a chat of 120 formats one message | FR-4.7 | Component test |
| AC-8 | NFR-2 is met | NFR-2 | T7 and T8 again |
| AC-9 | `ui` gives the same shapes in both engines; positions, icon size, errors and the frozen object are tested; the sandbox security tests pass with `ui` | FR-5 | Unit and security tests |
| AC-10 | Every built-in agent is within 60,000 characters | FR-6.2 | Unit test |
| AC-11 | The quality gate of Modifier and ComponentBuilder is recorded | FR-6.3 | Runs in Penpot, product owner |
| AC-12 | Two searches at once cause one load; both guides use one model; a failed load can be tried again; the start of the plugin does not load the code | FR-7 | Unit tests, build check |
| AC-13 | A second session searches without downloading the model, if S-1 allows it | FR-7.3 | Browser check |
| AC-14 | Boards are in one row, 60 px apart, right of everything, before any Drawer starts | FR-8.1, FR-8.2 | Unit tests |
| AC-15 | Never over 4 Drawers and never over the budget; scripts one at a time, in order, none refused as `Busy` | FR-8.3, FR-8.4 | Unit tests |
| AC-16 | One failure leaves the others alone; after Stop nothing starts; one result per screen; only empty boards of this call are removed | FR-8.5 to FR-8.8 | Unit tests |
| AC-17 | The page check runs once, after the last screen | FR-8.10 | Unit test |
| AC-18 | NFR-1, NFR-3 and NFR-4 are met for A, B and C | NFR-1, NFR-3, NFR-4 | Runs in Penpot, product owner |

## 8. Implementation plan

| Phase | Files |
|---|---|
| 0 | `src/e2e/agentRun.js`, `src/e2e/E2EPanel.jsx`, new `src/e2e/speedPrompts.js` |
| 1 | `src/stores/conversationActionsStore.js`, `StartPage.jsx`; new `src/utils/pageSummary.js` and a plugin handler; `src/utils/agentUtils.js`; `src/utils/streamingMessageUtils.js`; `MessageHistory.jsx`; `drawerAgent.js` |
| 2 | New `src/plugin/script/scriptUi.js`; `quickjsPrelude.js`; `src/codeMode/prompt.js`; `modifierAgent.js`, `componentBuilderAgent.js` |
| 3 | New `src/assets/tools/buildScreensTool.js` and a plugin handler; `src/codeMode/runScript.js`; the two directors; the tool call view |
| 4 | `src/utils/ragUtils.js`, `src/assets/tools/ragTools.js` |

Existing tests that will need a new expectation: the ones that expect a greeting from the model (`srs33.newChat.test.js`) and the ones that expect `Busy` after 5 s.

## 9. Formal verification

Two Quint models of the **design**; no code exists yet. When a phase is built, a test must follow the model's steps on the real code, as in the other SRSs (`*.model.test.js`).

- [`specs/quint/srs34_parallel_build.qnt`](../../../specs/quint/srs34_parallel_build.qnt): boards, Drawers, the script queue, the budget, failure and Stop.
- [`specs/quint/srs34_stream_updates.qnt`](../../../specs/quint/srs34_stream_updates.qnt): when streamed text is drawn.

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
| `inv_rate` | At most one draw of new text per interval | FR-4.1, AC-6 |
| `inv_will_show` | Waiting text always has a timer | FR-4.2, AC-6 |
| `inv_order` | Text before the tool call | FR-4.3, AC-6 |
| `inv_complete` | A closed message shows all its text | FR-4.4, AC-6 |
| `inv_no_late` | No draw into a closed or another message | FR-4.5, AC-6 |

### 9.2 Not covered (not formalized)

- **Speed, cost and quality:** FR-1, NFR-1 to NFR-4, NFR-6. They are measured.
- **FR-2, FR-3, FR-5, FR-6, FR-7:** simple rules, text or limits, checked by unit tests.
- **FR-4.6, FR-4.7** and the length of the interval in FR-4.1. The model has intervals, not milliseconds.
- **FR-8.1, FR-8.9, FR-8.10:** the tool's input, prompt text, the chat's view and the page check. That a Drawer stays inside its board is not guaranteed by anything.
- **FR-8.2:** the free place and the vertical position. The model has one row with any of three starting points.
- **FR-8.4:** that every wait ends. The invariants say what never happens; they do not prove progress.
- **NFR-5:** covered by the models of SRS-3, SRS-6 and SRS-10, not here.
- The provider, the user changing the page during a build, and the JavaScript itself.

### 9.3 Checks (2026-12-30, Quint 0.35.1, from the repo root)

```
npm run test:formal:srs34
```

| Model | Bounds | Result |
|---|---|---|
| `srs34_parallel_build` | 3,000 random runs of up to 40 steps; 4 screens, 3 Drawers at a time (3 and not 4, so that a screen has to wait), 2 scripts per screen, budget 6 with any use before, widths 390, 768 and 1440 | No violation (about 30 s) |
| `srs34_stream_updates` | 5,000 random runs of up to 40 steps; 3 messages, 6 pieces of text each | No violation (about 2 s) |

**This is evidence, not proof.** It is random simulation, so a rare order of events can be missed. `quint verify` was not run.

**Rules broken on purpose.** Each `G_*` value was set to false in a scratch copy, 13 in the first model and 5 in the second. All 18 copies violate the invariant named beside the value.

**States reached.** All `w_*` values are violated, so these states occur: three Drawers at once, two scripts waiting, all screens done (with `--step=stepNoTrouble`), done and failed together, a stopped build that keeps some boards, a used-up budget; and for the text: waiting text, a third message, a message closed with all its text.

`npm run check:traceability` covers only SRS-3, so it is no evidence for SRS-34.

## 10. Results

Filled in by FR-1.3. Nothing has been measured yet.

| Phase | Prompt | Model, level | First shape | Total | Steps | Input / cached / output tokens | Runs |
|---|---|---|---|---|---|---|---|
| Baseline | A | | | | | | |
| Baseline | B | | | | | | |
| Baseline | C | | | | | | |
