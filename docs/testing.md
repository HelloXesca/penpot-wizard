# How we test it

[← Back to the README](../README.md#how-we-test-it)

An AI plugin that edits your files has to be boring in the right places: it must not lose your work, leak your key or let a model's script escape. We check that in layers, from fast checks that run on every change to slow ones that look at every state of a small model.

<img src="../.github/assets/readme/tech-pipeline.svg" alt="Pipeline from a change to confidence: tests (Vitest, more than 3,700), traceability to requirement IDs, a build check that the bundle has no eval, a run in a real Penpot with end-to-end and security checks, then a formal check in Quint and Lean 4. A dashed arrow loops back to the change: fix, repeat." width="100%">

## The numbers

| | |
|---|---|
| **3,700+** | unit and integration tests, run with Vitest |
| **900+** | of those are sandbox security tests, built on 382 escape scripts |
| **20+** | functional and performance runs in a real Penpot |
| **24** | formal models: 18 in Quint (checked within bounds) and 6 Lean 4 projects |

<img src="../.github/assets/readme/tech-quality.svg" alt="Four stacked layers of confidence, fast and many at the bottom, slow and few at the top: more than 3,700 unit and integration tests; more than 20 runs in a real Penpot; more than 900 sandbox security tests; 18 bounded Quint models and 6 Lean 4 projects. A panel explains why layers: unit tests are fast, a real Penpot catches what mocks miss, formal models check every state within bounds." width="100%">

Why layers? Unit tests are fast. A real Penpot catches what mocks miss. Formal models check every state, within bounds.

## Unit and integration tests

Vitest covers the agents, the tools, the stores, the beauty rules and the UI. The tests run against a fake Penpot host, so they are fast enough to run on every change.

## The sandbox

Agent scripts are untrusted code (see [code mode](code-mode.md)), so the sandbox has its own suite. It throws 382 escape scripts at both engines, the plugin realm and QuickJS: attempts to reach the network, the page around the plugin, the real `penpot` object or the JavaScript built-ins, plus endless loops and memory abuse. Each script must be stopped or must run harmlessly, and the next script must still work. Every script also runs a second time with the first check (the source scan) switched off, to prove the deeper layers hold on their own.

The test machine cannot reproduce Penpot's own lockdown of the plugin realm. Cases that only that lockdown stops are kept in the suite as expected failures, with the exact script, and are checked again in a real Penpot. When an engine closes one, its test flips and we remove it from the list.

## Traceability and the build

- Every requirement has an ID, and `npm run check:traceability` maps each one to a test.
- `npm run check:plugin` checks the built plugin bundle: it must contain no `eval(`.
- `npm run check:readme` checks this README: its links, its images and their size, and the commands it mentions.

## The size of plugin.js

The plugin file for users stays within 400 KB (`npm run check:plugin`), the end-to-end build within 440 KB. The plugin only checks the arguments of tools, so its builds (`vite.config.plugin.js`, also the end-to-end ones) cut what it cannot run or does not use: the texts for the model (`scripts/stripToolTexts.js`), zod's JSON-schema code (`scripts/stubJsonSchema.js`), and from zod's classic schemas the object code generator and the string formats other than `url` and `uuid` (`scripts/trimZod.js`). The panel keeps zod whole. After a zod update the build stops when a pattern no longer matches. A schema of the plugin that needs another string format must take it off the list in `scripts/trimZod.js`.

## In a real Penpot

A special end-to-end build of the plugin (`npm run build:e2e`) runs checks inside a real Penpot file: security, functional, performance, skills and saving to the file. Mocks cannot tell us how Penpot really lays out text or stores data, so these runs can.

**Project search measurements (SRS-23).** The end-to-end build also has measurement checks for project search. Their plugin side (`src/plugin/e2eSrs23Probe.js`) is left out of `npm run build:e2e`, to keep the test bundle under its 440 KB limit. To run these checks, build with `npm run build:e2e:srs23`, which sets the build flag `VITE_E2E_SRS23=1`. That build leaves out the SRS-34 speed-run probe instead. They are started one group at a time and are not part of "Run all". Two groups run by themselves: one records whether Penpot reports a change (the save event and the file's revision number) for scripts and for each agent tool, and one times the reads an index needs (libraries, screens, comments, the check of the libraries at the start of a turn, and the background read of comments and library lists). Three groups need a person: edits by hand in the same tab, an edit or a comment from a second tab or a second account, and a library edited in a second tab. While such a check waits, the panel shows what to do, step by step, and for how long. If nobody acts, the row ends as MANUAL ("not done"), never as PASS. Each check removes what it made and says so. One thing must be made by hand once, because Penpot's plugin API cannot delete it again: a library colour named `E2E-srs23-colour`. Results show counts, times and hashes, not design text. A seventh group, `srs23-search`, checks project search over the open file (SRS-23 step 2): it turns the switch on for each check and off again, and changes nothing in the file. It has no panel button yet; post `run-srs23-search` on the command channel. An eighth group, `srs23-index` (command `run-srs23-index`), checks the index of step 3: the privacy gate, the first build, search times, size, the turn summary, how soon a change makes the file dirty and clean again, `waitForFresh`, the library lists, that reading changes nothing, and the question before creating (`CARD-create`). Each check builds its own index, so the panel's own index and privacy setting are not touched. `INDEX-write`, `-kinds`, `-late-change`, `-wait` and `CARD-create` change the file and remove what they made: run the group on a file made for the run. `CARD-create` also adds two chats to the chat list and removes them. A ninth group, `srs23-scale`, measures the sizes step 4 needs. It is not run as a whole: post `run-srs23-scale` with `args: { "check": "SCALE-...", "target": n }`, one check per command. `SCALE-comments-make` adds marker comment threads on the open page until the file has `target` threads (default 300, one reply on every tenth). `SCALE-comments-read` times the thread list and the reading of the comments with 3, 6, 12 and 24 calls at a time, and adds one reply to one marker thread. `SCALE-comments-remove` removes its own marker threads. `SCALE-screens-make` adds boards of 100 layers on four new pages until there are `target` layers (default 2,000); nothing removes them, so use a file made for this. `SCALE-screens-read` times the walk, the rendering and a search over every page. `SCALE-library-check` times the connected list and the hash of each connected library. The two make checks and the remove check refuse a file whose name does not start with `E2E`. Results show counts and times only. A tenth group, `srs23-libraries` (command `run-srs23-libraries`), checks the turn-start check of the connected libraries (SRS-23 step 4): its time, a complete answer, a slow, failed and never-made check, that the open file is not counted as a library, and that every listed path opens. It changes nothing; use a file with at least one connected library. An eleventh group, `srs23-screens` (command `run-srs23-screens`), checks the screens and layers of the open file; some of its checks draw a marker shape and remove it, and `SCREENS-fresh` needs Penpot reloaded first. Two more groups check the comments: `srs23-comments` (command `run-srs23-comments`: the read, a slow and a failing read, a comment added by tool, which it removes) and `srs23-comments-person` (`run-srs23-comments-person`: a person adds a comment from a second tab).

**By hand: changes in a connected library (SRS-23 AC-17(3)).** No group does this, because the plugin can change only the library of the open file. Make a library file for the test, share it, and connect it to a test file. In the test file send one chat message and ask the agent to search for a word that is not there yet. Then, in the library file, add a component, write a note on a component, rename one, change a library colour and change a token value. Go back to the test file and send a new message that asks the agent to find each of the five. Every one must be found, and the answer must not say that the library is out of date. Write down which were not found and whether Penpot asked you to update the library. The older check `run-srs23-lib-writer` (run in the library file) can make the same changes while you watch.

## Formal models

Some parts of the plugin are state machines or small pieces of maths where a missed case is easy to miss in a test. We write those down as formal models:

- **Quint** models describe how a feature moves from state to state, and the checker explores random runs looking for a state that breaks a rule. They cover the privacy of the website analytics, the AI setup (providers, keys and models), code mode and its hardening, how agents hand off work, intelligence levels, skills and skills saved in the file, design-system building, the selection context, session cost, the guardrails and the design judge, the guardrails and models redesign, diagrams in the chat, and the file hierarchy.
- **Lean 4** proofs check every case of small, finite models: which permissions the install guide must list, the README's layout and links, the maths of the beauty and quality rules, the judge's request budget, and image sizes and caching.

`npm run test:formal` checks all of them. A passing bounded check is evidence, not proof: it says no rule broke in the runs and steps we explored, not that none ever can.

## Before a release to main

In `develop` everything built is on, including what missed a check, so that it can be tried by hand. Each feature has one line in `src/utils/switches.js`; setting it to `false` turns it off. Before a release to `main` the product owner decides about each one again: make the code say what was decided, commit it, write `"on"` or `"off"`, the date and that commit in `release-decisions.json` and run `npm run check:release`. The check also fails when `src` or the fault list (SRS-37 §3) changed since that commit: then the question is asked again. The check is also part of `npm run test:all` on `main`, on `release/*` or with `RELEASE=1`. No CI runs it, so run it by hand.

The numbers at the end of each row are the faults in SRS-37 §3.

Try the features on a copy of a design file.

| Feature | State in develop | How to try it in Penpot | Known faults |
|---|---|---|---|
| Moving components | Off: waits for your decision | When it is on: open **Diagnosis**, then **Design system**, and press **Plan the move**. Check the list and approve it. To try the interrupted move, close the plugin while it moves and open it again | New: after an interruption, **Continue** deletes a copy whose text or colour you edited, without saying so. New: undo pressed three times or more after **Continue** can leave a component missing without a question. After an interrupted move and a change by hand on a screen without layout, **Continue** can put a copy in a wrong place (if the screen was turned) or ask without end (if the copy was resized; **Ignore** ends it). The plugin can't move a component to another page: it shows the steps by hand. SRS-37 faults 1-13, 36, 37 |
| Several screens at once | On | Ask PenpotWizard for two to eight screens in one message, for example "Design four screens of a banking app: login, home, transfer and profile" | 47% dearer. The total time is not reliably lower, but you wait less on average for a screen. The cause, the long check-and-polish loop of each drawer, is being worked on. One small fault is kept with the test notes. SRS-37 faults 19-24 |
| Fast edits | On | It is on at first: **Settings**, then **Models**, shows **Fast edits** under the Decisions row. Select one shape and send a short request for one small change, for example "make this text bigger". The answer is marked "Fast edit". Your message and the names, texts, sizes and colours of the board's shapes are sent to OpenAI with an OpenAI key, and with an OpenRouter key to OpenAI through OpenRouter, or to TypeSafe through OpenRouter if the decision model is Jev. No picture is sent | Labels not checked by the owner. Large boards often fail because a reading stops at 150 ms. "Much bigger" took a text from size 13 to 14. "All alike" looks only at siblings. SRS-37 faults 25-30 |
| Fix now (fixes by code) | On | Open the **Page check** list (the row above the message box) and press **Fix now** at its end. The line at the top says what was fixed and what is left. One undo takes it all back. The button shows only when code can make the fix of an open finding | Repairs about 23% of the findings. On one real screen one of four equal texts becomes 15 px. The plugin closed during a fix can leave undo dead for about a minute. SRS-37 faults 14-16 |
| Scripts for the Component Builder | Off | Not offered yet | Missed its 20% mark (18% faster, 41% cheaper). Opens another page and does not come back. SRS-37 faults 31 |
| Scripts for the Modifier | Off | Not offered yet | Not decided yet. Details wait until the pictures are compared. SRS-37 faults 18 |
| Drawing helpers | Off | Not offered yet | Screens took longer with them (140 s against 79 s). SRS-37 faults 17 |

The locks and the question of a move, the approval before it, undo, the sandbox and the size limits are not behind any switch.

## Run it yourself

```bash
npm install
npx vitest run         # the unit, integration and sandbox tests
npm run test:formal    # the Quint and Lean 4 models (needs quint and lake)
npm run test:all       # everything: tests, lint, build, traceability, README, formal models
```

---

Next: [where everything runs](architecture.md) · [the agent team](agents.md) · [code mode](code-mode.md) · [guardrails](guardrails.md)
