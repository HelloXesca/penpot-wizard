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

**Project search measurements (SRS-23).** SRS-23 is finished and its measurement checks (`build:e2e:srs23`, the `run-srs23-*` commands and their plugin probe) are removed; git history keeps them.

**By hand: changes in a connected library (SRS-23 AC-17(3)).** No group does this, because the plugin can change only the library of the open file. Make a library file for the test, share it, and connect it to a test file. In the test file send one chat message and ask the agent to search for a word that is not there yet. Then, in the library file, add a component, write a note on a component, rename one, change a library colour and change a token value. Go back to the test file and send a new message that asks the agent to find each of the five. Every one must be found, and the answer must not say that the library is out of date. Write down which were not found and whether Penpot asked you to update the library.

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
| Several screens at once | On | Ask PenpotWizard for two to eight screens in one message, for example "Design four screens of a banking app: login, home, transfer and profile" | Each drawer now reviews its screen in one round. In a test build, four screens took about 66 s instead of 188 s with one agent, and cost less; this version is not yet tried in Penpot. About 12% dearer than one agent is expected once one agent stops reading the whole page back. One small fault is kept with the test notes. SRS-37 faults 19-24 |
| Fast edits | On | It is on at first: **Settings**, then **Models**, shows **Fast edits** under the Decisions row. Select one shape and send a short request for one small change, for example "make this text bigger". The answer is marked "Fast edit". Your message and the names, texts, sizes and colours of the board's shapes are sent to OpenAI with an OpenAI key, and with an OpenRouter key to OpenAI through OpenRouter, or to TypeSafe through OpenRouter if the decision model is Jev. No picture is sent | Labels not checked by the owner. Large boards often fail because a reading stops at 150 ms. "Much bigger" took a text from size 13 to 14. "All alike" looks only at siblings. SRS-37 faults 25-30 |
| Fix now (fixes by code) | On | Open the **Page check** list (the row above the message box) and press **Fix now** at its end. The line at the top says what was fixed and what is left. One undo takes it all back. The button shows only when code can make the fix of an open finding | Repairs about 23% of the findings. On one real screen one of four equal texts becomes 15 px. The plugin closed during a fix can leave undo dead for about a minute. SRS-37 faults 14-16 |
| Scripts for the Component Builder | On | Ask the Component Builder for a component, for example "Create a primary button component in the design system". It builds it with a script | The pictures are not compared blind yet. With the pages read and the scripts of the joint repairs it is not tried in Penpot. SRS-37 faults 31 |
| Scripts for the Modifier | On | Draw a screen, then ask for a change to several things on it. The Modifier makes it with scripts | Details wait until the pictures are compared. SRS-37 faults 18 |
| Drawing helpers | On | Ask for a screen. The Drawer may draw with the `ui` helpers in its scripts | No gain seen. Requests with them were slower and dearer, and in the 6 last runs the agent called none of them. SRS-37 faults 17 |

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
