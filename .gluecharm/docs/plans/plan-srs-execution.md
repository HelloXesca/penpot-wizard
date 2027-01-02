# Plan: finish every SRS in `develop`

**Status:** Approved by the product owner on 30 December 2026. In progress.
**Goal:** every SRS in scope is built, tested in Penpot and merged into `develop`. Nothing goes to `main`; the product owner tests `develop` and decides on the release.
**How it runs:** started once, then run to the end without questions.

## 1. Scope

| In scope | Work |
|---|---|
| SRS-4 to SRS-21, SRS-24, 28, 29, 31, 32, 33 | Already built. Run their open checks and fix what fails |
| SRS-23, project search | Step 2 (part 2) to step 5 |
| SRS-34, a faster wizard | Phases 0 to 6. The document is still on its own branch and is merged first |
| SRS-26, reuse guardrails | All parts, including the "later" items |
| SRS-25, design system care | All parts, including the "later" items |
| SRS-35, changelog on the website | Page, posts and the step for every finished part. Added on 31 December 2026 at the request of the product owner |
| SRS-36, a move that survives an interruption | Spike on timing (6.10), then the double lock, the question and the repair of SRS-25 parts 3 and 4 (6.11). Added on 31 December 2026 at the request of the product owner |
| SRS-37, known faults and switches | One document for what is not under control yet: known faults, the switches of part 6.16, when a switch stops, what counts as evidence, and the gate before a release. Added on 1 January 2027 at the request of the product owner |

**Out of scope:** SRS-27 (stays a draft), releasing to `main`, the tasks of SRS-30, which need the product owner's accounts, and the website except for the changelog (SRS-35) and the pages of the new rules of SRS-26 and SRS-25 (part 6.7).

## 2. Flow

There are three lanes. Two write code and one tests in the browser.

- **Code lane A:** search, reuse and design systems (SRS-23, then 26, then 25).
- **Code lane B:** speed (SRS-34), and fixes to finished SRSs.
- **Browser lane:** trials and tests in Penpot, one at a time.

```mermaid
flowchart TD
  S0["Stage 0: setup<br/>Save SRS-23 part 1, icon skill fix,<br/>keys in the test build, merge SRS-34 document"]

  subgraph ST1["Stage 1: in parallel"]
    A1["Lane A<br/>SRS-23 step 2 part 2<br/>(switched off)"]
    B1["Lane B<br/>SRS-34 phase 0: recording<br/>Fixes to finished SRSs"]
    C1["Browser<br/>Checks of finished SRSs<br/>Trials for SRS-16, 34, 26, 25"]
    C1 -. "bugs found" .-> B1
  end

  S2["Stage 2: 'before' measurements<br/>ALONE, nothing else running"]

  subgraph ST3["Stage 3: in parallel"]
    A3a["Lane A<br/>SRS-23 step 3: index, status, notices"]
    A3b["Lane A<br/>SRS-23 step 4: libraries, screens, comments<br/>SRS-23 step 5: 300-character notes"]
    B3a["Lane B<br/>SRS-34 phase 4: knowledge base"]
    B3b["Lane B<br/>SRS-34 phase 1: greeting, page summary, chat"]
    A3a --> A3b
    B3a --> B3b
    A3a -- "turn code is free" --> B3b
  end

  A4a["Stage 4 starts ALONE<br/>SRS-26 part 1: agents"]

  subgraph ST4["Stage 4: in parallel"]
    A4b["Lane A<br/>SRS-26 part 3: fix buttons, colours"]
    A4c["Lane A<br/>SRS-26 parts 4 and 6: panel, components"]
    B4a["Lane B<br/>SRS-34 phase 2: smaller requests (drawing helpers removed)"]
    B4b["Lane B<br/>SRS-34 phase 3: several screens at once"]
    A4b --> A4c
    B4a --> B4b
  end

  A5a["Stage 5 starts ALONE<br/>SRS-25 part 1: home and names<br/>SRS-25 part 2: rules and audit"]

  subgraph ST5["Stage 5: in parallel"]
    A5b["Lane A<br/>SRS-25 parts 3 and 4: moving components"]
    B5a["Lane B<br/>SRS-34 phase 5: fixes and edits by code"]
    B5b["Lane B<br/>SRS-34 phase 6: fast edits, off by default"]
    B5a --> B5b
  end

  S6["Stage 6: one at a time<br/>SRS-25 part 3: diagnosis only<br/>SRS-36: spike on timing, then the repair<br/>Repair round for SRS-34 phases 2, 3 and 5<br/>'Later' items of SRS-26, then SRS-25<br/>Website: pages of the new rules<br/>SRS-35: changelog page, then its posts"]
  S7["Stage 7: ALONE<br/>Full retest of develop, final fixes, test guide"]

  S0 --> ST1 --> S2 --> ST3 --> A4a --> ST4 --> A5a --> ST5 --> S6 --> S7

  classDef a fill:#dbeafe,stroke:#1d4ed8,color:#111827
  classDef b fill:#dcfce7,stroke:#15803d,color:#111827
  classDef c fill:#fef3c7,stroke:#b45309,color:#111827
  classDef solo fill:#f3f4f6,stroke:#374151,color:#111827,stroke-width:2px
  class A1,A3a,A3b,A4b,A4c,A5b a
  class B1,B3a,B3b,B4a,B4b,B5a,B5b b
  class C1 c
  class S0,S2,A4a,A5a,S6,S7 solo
```

Blue is lane A, green is lane B, yellow is the browser lane, and grey runs alone. The browser lane also tests every part of stages 3 to 6 before it is merged (§4). Parts 2 and 5 of SRS-26 are trials, so they run in stage 1.

## 3. What runs in parallel, and what does not

| Shared thing | Rule | Why |
|---|---|---|
| Code | At most two parts at once, each in its own worktree and branch | More would load this computer; tests in unrelated files already time out under load |
| Agent files (prompts and tool lists) | One part at a time: SRS-26 part 1, SRS-34 phases 2, 3 and 5, SRS-25 part 1 | They edit the same agents |
| Page check and the rule list | One part at a time: SRS-26 parts 3 to 6, SRS-25 part 2, SRS-34 phase 5 | They edit the same list, cards and settings |
| Code that starts a turn | One part at a time: SRS-23 step 3, SRS-34 phases 1 and 6 | They change the same moment in a conversation |
| Browser | One agent at a time | It drives one signed-in Chrome |
| Full test suites | One at a time, with at most 4 workers | Avoids false failures |
| Timings | Nothing else running | Other work would distort the numbers |
| Merges to `develop` | One at a time | The other lane then takes in `develop` and runs its tests again before its own merge |

**Before each part,** its plan lists the files it will change. If the other lane has an open part with any of the same files, the new part waits, even where the diagram shows them side by side.

**Order change allowed (SRS-34 D-10):** if the "before" measurements show that repairs take most of the time, phase 5 goes before phase 2, following the same rules.

## 4. How one part is done

```mermaid
flowchart LR
  T["Trial in Penpot,<br/>if the SRS asks for one"] --> P["Plan<br/>Fable"]
  P --> C["Code and tests<br/>Sonnet"]
  C --> R{"Independent review<br/>Opus"}
  R -- "problems" --> C
  R -- "pass" --> A["All automated and<br/>formal checks"]
  A --> W["Test in Penpot<br/>Chrome DevTools"]
  W -- "fails" --> C
  W -- "pass" --> M["Pull request,<br/>merge to develop,<br/>update the SRS"]
  M --> D["Describe it on<br/>the page Finished"]
  D --> L["Draft post for<br/>the changelog"]
  R -- "still failing after 3 big repairs" --> X["Leave switched off<br/>or out, record why"]
  X --> K["Add a spike and<br/>a repair part"]
  W -- "still failing after 3 big repairs" --> X
```

An Opus orchestrator runs each part, as `CLAUDE.md` requires. The automated checks are `npm run test:all` and the matching `test:formal:*` script. Small repairs are unlimited, and a part gets at most 3 big ones, from review, checks and Penpot together; `CLAUDE.md`, "Repair limit", says which is which. The product owner decided this on 31 December 2026; before that the limit was 2 rounds of any size. It does not reopen parts that were already switched off, and the extra round below keeps its own limit. A part that still fails is merged only if it is switched off and changes nothing for users.

**At the limit, a spike instead of a guess.** Added on 31 December 2026 at the request of the product owner. When a part reaches its limit, the orchestrator adds a spike and a repair part to this plan and to the factory page, without asking (`CLAUDE.md`, "Repair limit"). This happens once per problem; after that the product owner decides. The first case is SRS-36 (parts 6.10 and 6.11). The spike comes before anything new is built.

**Outside the scope or inside it.** Added on 1 January 2027 at the request of the product owner. These are two different things:

- **No SRS says what must happen:** the case gets a new SRS, and then a part here and on the factory page, with a spike first if the cause is not known. The full rule is in `CLAUDE.md`, "A case that no SRS covers gets a new SRS". The cases known on 1 January 2027 go into SRS-37; later ones get their own number.
- **An SRS covers it and the code breaks it:** no new SRS. It is repaired under its own SRS and part.

**Every part that is off or left out starts a spike.** Added on 1 January 2027 at the request of the product owner, for the parts that are off today and for every later one, whatever the reason. The spike finds out why. Parts with the same cause share one. If it proves a solution, one repair part follows.

| Off or left out | Its spike |
|---|---|
| 5.5 and 6.3, fixes by code | 6.12 |
| 4.6 and 6.4, several screens at once | 6.17 |
| 4.5, drawing helpers and scripts for the Modifier | 6.19 |
| 5.6, fast edits | 6.20, then the repair in 6.29 |
| 5.3, 5.4, 6.11 and 6.14, moving components | First step of 6.15: the two known faults are confirmed in Penpot with their cause. A part of its own only if the cause is another one |

A part that is switched on in `develop` with known faults (6.16) keeps its spike until the faults are explained.

### Describe each finished part

Added on 31 December 2026 at the request of the product owner. A part is finished only when it has a card on the "Finished" page of the SRS Factory (`/done`).

- **Who and when:** the orchestrator writes the card right after the merge, before it closes the part.
- **What:** what the part does for the user, the measured results, how to try it, the known limits, and pictures from the test in Penpot if there is something to see. Plain words, and only what was really measured.
- **How:** `update.py PART --text FILE`, see `scripts/srs-factory/README.md`. The scripts name every finished part without a card.
- **A part that is switched off or left out** gets its explanation on the "Off or left out" page (`/off`) in the same way. If it is switched on later, it gets a card on `/done`.
- **Never** show or name which picture is which in the blind comparison of SRS-34 phase 1.

### Write a changelog post for each finished part

Added on 31 December 2026 at the request of the product owner. Every finished part also gets a post in the changelog of the website (SRS-35).

- **When:** right after the card on `/done`, in the same step. The page is built in stage 6 (part 6.5). Parts finished before that get their post in part 6.6.
- **What:** a short text for designers, with known limits and at most one picture. No SRS numbers, no private content, no picture with the "E2E panel" button. The format is in SRS-35 FR-4.
- **Draft first:** the post stays hidden on the live site until the product owner releases the plugin.
- **A part that is switched off or left out** gets no post until it is switched on.
- **Where:** the website repository, through a merge request into its `develop` branch on GitLab, as the product owner agreed on 31 December 2026 (SRS-35 D-6). Never into `main`, which is the live site.

### Pages for the new rules (part 6.7)

Added on 31 December 2026 at the request of the product owner. The website's guardrails page gets the four rules of SRS-26: R-1 Colour not linked, R-3 Copy of a component, R-4 Could be a component and R-5 Detached by the agent, in the new topic Reuse (SRS-20 FR-13). The new rules of SRS-25 get their own pages too.

- **When:** after the "later" items of SRS-26 and SRS-25 (6.1 and 6.2), so that the rule list is final and is copied once.
- **Work:** copy the rules with `npm run sync:guardrails`; add the topic to the page and to `scripts/checkContent.mjs`; write the text and draw the good and the bad picture of each rule.
- **Which rules:** every rule that the plugin exports and the website does not have yet. The number is known when 6.2 is finished.
- **Done when:** `npm run build`, `npm run build:preview` and the website's tests pass with the plugin repository next to it.
- **Limits:** its own worktree, from the website's latest `develop`. A rule page goes into `published.json` only after the product owner has approved it. The product owner agreed on 31 December 2026 to merge this work into the website's `develop` on GitLab, with every new page hidden until it is approved. Never into `main`.

### Diagnosis of SRS-25 part 3, moving components (part 6.9)

Added on 31 December 2026 at the request of the product owner: the next test in Penpot must show the cause of the faults. Parts 3 and 4 of SRS-25 stay switched off. **This part repairs nothing.** The repair is SRS-36, parts 6.10 and 6.11.

- **When:** first in stage 6, after parts 5.3, 5.4 and 5.6 are merged.
- **Log, in the test build only.** Nothing is shown to users and nothing is sent out. For each unit that is moved:
  1. Position, size and cell of the main, the copy, the parent and its other children: before the write, right after it, after each wait, and about 100, 500 and 2,000 ms later. The late reads must not delay or change the move.
  2. Result (`ok`, `timeout` or `missing`) and duration of each wait. `runCheckedWrites` ignores the result today.
  3. For a failed check: which check, which layer, the expected and the measured values.
  4. The open page at each step, what the record held, and which action was chosen after a reload.
- **Test:** the third grid unit first, without the late reads, as a control. Then each fault at least 5 times on a fresh test file: the third grid unit, opening another page during a move, reloading during a move.
- **Result:** a table of the numbers in SRS-25, and for each fault "cause shown" or "cause not shown", with the evidence.
- **Known gap:** the fake Penpot of the unit tests resolves the wait for layout at once and has no real grid positions, so it cannot show a late layout.

### Spike and repair of moving components, SRS-36 (parts 6.10 and 6.11)

Added on 31 December 2026 at the request of the product owner, so that parts 5.3 and 5.4 can be finished.

- **6.10, spike on timing:** right after 6.9, with its log. It tries five ways of waiting for Penpot (SRS-36 §5) in the test build. It switches nothing on. Its result is written in SRS-36 §5.
- **6.11, repair:** right after 6.10. The lock of a move in the file and in the browser, the question **Continue** or **Ignore** after an interruption, and the way of waiting that the spike chose. The open details follow the proposals of SRS-36 §6.
- **Switched on only if** every acceptance criterion of SRS-36 passes, those in Penpot 5 of 5. Then 5.3 and 5.4 are on together. Otherwise they stay off, with the reason on `/off`.
- **Repair limit:** 6.11 is a new part with its own count, as in `CLAUDE.md`.
- **Result, 1 January 2027:** merged switched off. After three big repairs the last review still found two big faults, both only when the user changes the screen by hand between an interruption and Continue (SRS-36 §10). 6.11 was already the repair part of this problem, so no second spike is added: the product owner decides on a further repair.

### Last repair of moving components, SRS-36 (part 6.14)

Added on 1 January 2027: the product owner allowed a fourth big repair for the two faults left in 6.11.

- **Scope:** only these two. (a) Places are kept relative to the screen, so that Continue is right after the user moves the whole screen, and never says done when the copy stands outside it. (b) Continue finishes in a row that closes up by itself when a layer before the component was made wider.
- **One big repair,** not a new set of three. Small repairs as in `CLAUDE.md` are still fine. If it fails, moving components stays off and the product owner decides; no new spike.
- **Formal test:** the model of SRS-36 is updated for both and run.
- **Switched on only if** every acceptance criterion of SRS-36 passes on the final build, those in Penpot 5 of 5, both cases of a change by hand included, and the review and `npm run test:all` pass. Then 5.3 and 5.4 are on together.
- **When:** before stage 7.

### Everything on in develop (part 6.16)

Added on 1 January 2027. The product owner wants to try everything that is built by hand in `develop`, also what missed a check. For `develop` only, this replaces "merged switched off if a check failed" and the decision to leave several screens at once off.

- **On by default in `develop`:** moving components with its ways for other pages (5.3, 5.4), several screens at once (6.4), fast edits (5.6), fixes by code with the smallest possible button (6.3), and the scripts of part 6.8 (the drawing helpers are removed, 1 January). Each is merged as soon as it is ready.
- **Moving components waits (added the same day):** two new faults that lose work without saying so (SRS-37 §3, 36 and 37) switch it off until the product owner decides. Several screens at once and fast edits are on.
- **One list of switches** in the code. Each switch has its known faults next to it and goes off with one line.
- **The protections stay:** locks, the approval before a move, undo, the sandbox and the limits. On does not mean that checks are taken out.
- **Fast edits** use only the company and the key that the user has set up, with the model that did best in our tests.
- **Size:** if not everything fits in the user's plugin file (400 KB, not raised), the order is moving components, fixes by code, fast edits, several screens. The two test bundles that are not made smaller may grow to 760 and 680 KB, as the product owner approved.
- **When a switch stops:** only for a fault that loses or silently damages a design outside the known, listed cases.
- **Gate before `main`:** nothing of this list goes to `main` by itself. Before a release the product owner decides about each switch again. The test guide lists them with their known faults.
- **The check:** `npm run check:release` (`scripts/checkRelease.js`) fails while a switch of `src/utils/switches.js` has no decision "on" or "off" in `release-decisions.json`, or the code differs. It is part of `test:all` on `main`, `release/*` or with `RELEASE=1`. There is no CI workflow, so it runs by hand.

### Spike on several screens at once (part 6.17)

Added on 1 January 2027 at the request of the product owner, right after 6.16. Why do several screens side by side cost more (47% in part 6.4), and why is it not reliably faster?

- **Per screen, for both ways:** when it starts, when its first content shows, and when it is finished and usable. Then the time to the first finished screen, the average wait per screen, and the total. Earlier screens are a gain for the user even if the total stays the same.
- **The puzzle:** one agent draws four screens in 97 to 127 s, about 24 to 32 s each, while side by side the slowest screen alone takes 87 to 111 s. The spike looks for waiting behind each other (Penpot's write queue, limits of the company), repeated look-ups, longer thinking and start-up time, and gives each cause its share.
- **Then it tries** the most promising ways in Penpot, smallest first, with at least three runs per side. The mark is set before the runs and includes the time to the first finished screen and the average wait, not only the total.
- **Limit:** $1.50, inside the budget of the run.
- **Result:** the causes with their share, what was tried, and a recommendation. A proven way becomes a repair part (6.18). If none is proven, the spike says so.
- **Result of 6.17, 1 January 2027:** side by side does not slow a screen down; each Drawer's own long round of checks and polishing does. One review round passed the marks on time and cost, and the owner's blind look (SRS-34 §10).
- **6.18:** one review round for the Drawers of `build-screens` (SRS-34 FR-8.11). Built, into `develop`.
- **6.18, repair (1 January):** 7 of 8 tries passed. With a library, one screen of 8 typed hex values: it drew everything with `ui.*`, which takes only hex, the other seven did not (strong evidence from one screen, no proof). The director is now asked to name the library's items in the style and the Drawers to use them as they create layers (SRS-34 FR-8.12); linking afterwards was taken out at review (big repairs: 2 of 3). The row of a stopped screen says only "Stopped". If typed hex values come back in Penpot, the next repair is big number 3. Not yet tried in Penpot.
- **6.8, drawing helpers:** removed by the owner's decision, 1 January 2027 (no gain seen; SRS-34 §10). The Drawers' library rule no longer names them.
- **6.35:** `replace-color` with a hex into a library colour wrote the library colour's opacity and did not leave copies alone. Since planned and built (table below).

### Spikes on drawing helpers and on fast edits (parts 6.19 and 6.20)

Added on 1 January 2027 by the rule in section 4. Each starts with the data we have and costs at most $1.

- **6.19, drawing helpers and scripts for the Modifier:** why did the helpers make scripts longer and slower, and why are scripts for the Modifier not good enough yet (with scripts it left violet places in 2 of 2 tries, because the agent types the list of colours by hand)? If the measurements of 4.5 and 6.8 already prove a cause, it is written down and the spike is closed. The helpers are removed (1 January); the part about the Modifier stays.
- **6.20, fast edits:** they work, so the questions are: why too slow above about 400 shapes, why does "much bigger" take a text only from size 13 to 14, why did 5 of 12 tries go to the agent, and which model should be the default. The 50 test sentences become a short table that the product owner can check in a few minutes. **Closed on 1 January 2027:** the causes are found and written in SRS-34 §10, "Spike 6.20"; the repair is 6.29, and four questions wait for the product owner.

### Cases that no SRS covered, and older faults (parts 6.21 to 6.30, and 6.34)

Added on 1 January 2027 by the two rules in section 4. The undo and saving spike comes first, because its faults can lose work. The others run beside what else is open.

| Part | What | SRS |
|---|---|---|
| 6.21 | Four tools that delete (page, component, token set, token theme) reach the agents. Each asks first and shows the real name | SRS-10 FR-14.1, SRS-37 row 33 |
| 6.22 | Spike on undo and saving: one undo that removes too much, undo that does nothing after closing the plugin, work that is saved late; then the shortcuts after reopening | SRS-37 U-1, U-3, U-11, U-2 |
| 6.23 | The end of an agent's turn: late answers, the user's page, a silent stop at the step limit | SRS-37 U-4, U-6, U-10, row 31 |
| 6.24 | Small spike: donut chart, page check that misses what was asked, hidden shapes, **Change home** | SRS-37 U-5, U-7, U-8, U-9 |
| 6.25 | An agent reads at most 24,000 characters of a page at a time | SRS-37 U-12 |
| 6.26 | A script of an agent deletes nothing without asking. After 6.21 | SRS-38 |
| 6.27 | Spike: find texts that lost the link to their library style. **Done on 2 January 2027:** they can be repaired, but the plugin cannot find them by itself; only a file that the user downloads shows them. No repair part. The product owner decides (SRS-39 D-1, D-2) | SRS-39 |
| 6.28 | A text that is made bigger keeps its words inside the box. Starts with a short trial in Penpot | SRS-40 |
| 6.29 | Repair of fast edits: large boards, the reason when the agent gets the request, texts of drawn screens. After 6.20 | SRS-34 FR-11 |
| 6.30 | Repair: changing a text no longer resets its line height to 1. Found on 1 January 2027, in the code since February 2026. Built first | SRS-10 FR-1.10 |
| 6.34 | The layout check warns about an icon or a button that a board cuts off. No false alarms on the saved pages | SRS-41 |

What a spike proves gets one repair part.

- **6.28, in one part, no spike:** the trial (SRS-40 AC-5) says what Penpot does with a growing box after `resize`, and how long the measuring takes. Then `modify-text`, the result that names a text that does not fit, the line in the chat and the guide for scripts. Provisional until the product owner decides (SRS-40 D-1): after a script the plugin only reports such a text and does not repair it.
- **6.34, in one part, no spike:** first the layers of a header with a cut-off bell are read in Penpot (SRS-41 AC-6). Then the check, as a warning, the tests on the saved pages and one sentence for the two agents. Waits for the product owner: SRS-41 D-1 to D-4.
- **6.29, a fault inside SRS-34, so no new SRS:**
  1. The limit of 150 ms for reading a board is too short above about 270 to 380 shapes (estimate of spike 6.20). It becomes 350 ms, and a reading is used again where that is possible. There are two readings before the request (the selected shapes, to find their board; then the whole board), with 400 ms together (`READ_MS`), and the engine reads again when it carries out the edit. The repair names which reading is used again, and keeps or changes the 400 ms with a measured reason. The limit of 800 ms for the answer (FR-11.6) stays. The 350 ms come from spike 6.20 (SRS-34 §10).
  2. When a request goes to the agent, the reason is stored, so that the share of each reason can be counted.
  3. On two drawn screens only 6 of 28 texts could be made bigger; 22 ended with `nothing-fits` (check of part 6.16 in Penpot, 1 January 2027, with made-up answers; its notes are kept outside the repository). **The cause is found (spike 6.20, SRS-34 §10):** the safety check and the page check refuse the bigger sizes, and the fixed text box is one of the causes. Proposed repair: the plan counts the same kinds of harm as the check after writing.
  - **Waits for the product owner, not a step of this part:** "much bigger" goes to the agent when less than 25% is possible; the rule for "clearly"; the default model; the limit of 800 ms.

### Part 6.36: "quieter" and "stronger" make nothing disappear (1 January 2027)

A repair under SRS-34 (FR-10.7, AC-29), with its own count of repairs. Found in Penpot: a grey card on a white board turned white. Branch `fix/srs34-quieter-floor`. The floor of 1.05 is provisional until the product owner decides it.

### Spike and repair of fixes by code, SRS-34 phase 5 (parts 6.12 and 6.13)

Added on 1 January 2027 by the repair limit rule in `CLAUDE.md`: part 6.3 had three big repairs and stays switched off. No spike had been made for this problem before. The line "there is no further round" in the next section is older than this rule.

- **Why 6.3 stays off:** the engine is safe on random screens, but on 11 real screens it repairs only 70 of 298 findings (23%), and one screen gets uneven text sizes in a row (SRS-34 §10).
- **6.12, spike:** right after the other plugin parts of stage 6. It builds nothing for users. First it sets the bar: how many of the findings that people notice must be repaired, with no screen judged worse. Then it answers:
  1. Can code recognise what belongs together (label, field and help text; the rows of a list; a card and its content; the layer behind a dialog) and change it as one?
  2. Do people notice the repaired findings? Blind judges compare pictures of real screens that were kept apart.
  3. Is it better if the agent repairs, and the code only checks and undoes what makes the screen worse?
- **6.13, repair:** builds the solution that the spike proved, with its own count of repairs. If the spike finds none, 6.13 is left out, the button stays off, and the product owner decides.

### Extra repair round for SRS-34 phases 2, 3 and 5

Phases 3 and 5 were merged switched off after two rounds, and phase 2 was taken out because it was not faster. On 31 December 2026 the product owner asked to repair all three, in stage 6, before the full retest.

- **Phase 5, fixes by code (part 6.3):** correct the side margin rule, so that it leaves the content of a card alone. Find the cause of the two smaller faults (a label 4 px off centre, a bottom bar that ends too early). Undo a repair that pushes something to the edge of its card or off centre. Compare new pictures of the three old screens and a few new ones. Build the button and the agent tools only if no screen looks worse. **Result, 1 January 2027:** merged switched off; the spike and the next repair are parts 6.12 and 6.13.
- **Phase 3, several screens at once (part 6.4):** repair the wrong "failed" on pages with more than about 5,000 layers at the top level, then run the speed and quality comparison. **Result, 1 January 2027:** the wrong "failed" is repaired (0 of 12 on each of five files), but the runs were not clearly faster and cost 47% more, so it is merged switched off. On the same day the product owner first decided to leave it off, and later to switch it on in `develop` (part 6.16) and to have a spike (part 6.17).
- **Phase 2, drawing helpers and scripts for two more agents (part 6.8):** start again from the code before the commits `d9becd3` and `867b42f`. Each piece is measured and decided by itself, with 3 runs before and 3 after:
  - *Component Builder:* measure script mode again. It was 18% faster and 41% cheaper with one run each, and every checklist passed; the mark is 20% faster.
  - *Modifier:* find why scripts for the Modifier are not good enough yet (violet places are left, because the agent types the list of colours by hand), repair that, and measure again. Every checklist must pass.
  - *Drawing helpers:* removed by the owner's decision, 1 January 2027.
- **Switched on only if** the part passes its review and the test in Penpot, is clearly faster and looks no worse (D-7). Otherwise it stays off, and there is no further round.

### State of parts 6.12, 6.13, 6.15, 6.25, 6.26, 6.32 and 6.34 to 6.47 (2 January 2027)

| Part | What | SRS | State |
|---|---|---|---|
| 6.12 | Spike: fixes by code | SRS-34, phase 5 | Done, not proven. Way 1, code repairs: 28% against 46%. Way 2, the agent repairs and code checks: it saw a lost icon but could not put it back |
| 6.13 | Repair: fixes by code | SRS-34, phase 5 | Left out, as 6.12 proved no solution. The fixes by code stay as they are: on in `develop`, off in `main` until the product owner says yes |
| 6.15 | Moving components, the smaller promise | SRS-36 | Off. The product owner's choice is open: the wizard never deletes a copy by itself (recommended), or it compares the missing things too. Each is one more big repair |
| 6.25 | A page is read in parts, and a screen in one read | SRS-37 FR-13 | Merged (PR 128). Tried with a model: 135 layers in one read, 221 in 3. Left: shadows and gradients have no message for a refused colour |
| 6.26 | A script of an agent deletes nothing without asking | SRS-38 | Merged (PR 128). Scripts tried in Penpot; AC-6 is open |
| 6.32 | A change of colour changes only colour, also shadows | SRS-10 FR-4.4, SRS-37 U-5 | In `develop`, tried in Penpot. 1,980 shapes take 26 to 62 s, once with "Timeout" although all was changed |
| 6.34 | The layout check reports a cut-off icon or button | SRS-41 | In `develop`. AC-6 passes in Penpot, AC-7 in part. D-1 to D-4 are open |
| 6.35 | A link to a library colour keeps see-through layers, and reaches text | SRS-10 FR-4.3, FR-4.4 | In `develop`, tried in Penpot |
| 6.36 | "Quieter" and "stronger" make nothing disappear | SRS-34 FR-10.7 | In `develop`, "quieter" tried on four cards, 2 of 2. The floor of 1.05 stays provisional |
| 6.37 | Spike: why one undo did not take back a long script | SRS-3 FR-5.5 | Done: Penpot closes an undo block by itself after 20 s |
| 6.38 | One undo for a long run, and the line that warns against undo | SRS-3 FR-5.5, FR-5.6 | In `develop`, tried in Penpot. Not tried: a hidden tab, 25 × 200. SRS-3 §11, question 6, waits for the product owner |
| 6.39 | A layer that the agent made lies over a screen but not in it | SRS-42 | Merged (PR 128). In four runs with a model no loose part was left and the advice never came up. A last time measurement follows |
| 6.40 | A script that Penpot takes back says so | SRS-10 FR-12.3 | Merged (PR 128), tried in Penpot. The QuickJS engine does not notice a rollback |
| 6.41 | **Replace** never takes a main component out with a part | SRS-26 FR-5.3, AC-12 | Merged (PR 128), tried in Penpot |
| 6.42 | Spike: an agent that may not delete by script asks for it with a tool | SRS-38 FR-5 | Done |
| 6.43 | The two directors have the delete tools, and a no holds for the whole message | SRS-38 FR-5 | Merged (PR 129, 130), tried in Penpot |
| 6.44 | After a cut run the plugin waits before it writes, and the panel says when work is not saved yet | SRS-37 FR-5.3, FR-5.5 | Merged (PR 131), tried in Penpot |
| 6.45 | A change that moves a part off its screen is said at once | SRS-43 | Merged (PR 131), tried in Penpot. D-1 to D-4 follow the recommendation |
| 6.46 | A new screen never goes over an existing one. After 6.45 | SRS-44 | Merged (PR 131), tried in Penpot. D-1 to D-5 follow the recommendation |
| 6.47 | Closing the plugin shows no error | SRS-45 | Merged (PR 131), tried in Penpot. D-5 is open for the owner |

## 5. Trials

A trial answers a question about Penpot or a provider before code depends on it. If it fails, the fallback written in the SRS applies, usually leaving out that button or feature.

| SRS | Trials | When |
|---|---|---|
| 16, AI judge | S-1 to S-3. S-1 is partly answered: on 30 December the formats and model names worked outside Penpot, for Luna and Jev | Stage 1 |
| 4, 7, 12, 14, 20 | S-2 and S-3 for SRS-4 and 20; S-1 for SRS-7, 12 and 14 | Stage 1 |
| 34, faster wizard | S-1, S-2, S-6, S-7 and S-9 | Stage 1 |
| 34, for later ideas | S-3, S-4, S-5 and S-8 | Stage 7, if budget is left |
| 26, colours | U-3, U-5, U-7, U-8 | Stage 1 |
| 26, components | U-1, U-2, U-6, then U-3, U-5 and U-8 again | Stage 1 |
| 25, moving components | T-1, T-6, T-2, T-3, T-5 | Stage 1. T-5 is timed again in stage 5 |
| 26 and 25, later items | U-4, U-9, T-4, T-7 | Stage 6 |
| 23, project search | Build time, memory and a few hundred comments (AC-2) | Stage 3 |

## 6. Tests in Penpot with Chrome DevTools

1. The agent opens a new test file in the signed-in Penpot and loads the test build from `localhost:5176`. The product owner's plugins, designs and server on port 5175 are not touched.
2. It uses the panel like a person: clicks, types, sends messages, presses Ctrl+Z, reloads and changes page.
3. It checks the design itself, not only the agent's reply, and reads network requests and console errors.
4. New or changed screens are also checked at 320 px wide and with the keyboard only.
5. A check that depends on an AI answer runs three times. It passes only if all three pass; otherwise the count is recorded and it is treated as a failure.
6. The result goes into the SRS as pass, fail or not run, with the numbers.

| SRS | Main thing to see working |
|---|---|
| 23 | An agent finds and reuses components, colours, screens and comments, and notices changes made by hand |
| 34 | Several screens drawn at once, with no worse quality, and times before and after each phase |
| 26 | Each fix button works, one Ctrl+Z undoes it, and nothing is lost |
| 25 | A design system is built, audited and moved, and its copies stay linked |
| Final retest | Every main flow again, on the final `develop` |

## 7. Keys and cost

- The keys are in `.env.e2e.local`, which git ignores and only test builds read. Agents never print them. Stage 0 adds the OpenRouter key to the test build, a check that keys are used only on `localhost`, and a setting for the port, which is fixed to 5175 today.
- The limit is **$25 for both keys together**. OpenAI does not report a cost per request, so its share is estimated from tokens and prices. Requests with no known price count at the highest known price.

| Share (proposal) | Use |
|---|---|
| $5 | Finished SRSs and trials |
| $10 | Measurements before and after (SRS-23, SRS-34) |
| $6 | Tests of new parts |
| $4 | Final retest, kept until stage 7 |

When a share runs out, its paid tests stop, the free ones continue, and what was not tested is listed.

## 8. Decisions made without asking

- **Open decisions:** the recommendation in the SRS. If there is none, the safer option that is easy to undo.
- **Off by default:** the AI judge, and fast edits, which send layer names and texts to the decision model (SRS-34 D-11).
- **SRS-34 D-14:** 4 Drawers at a time.
- **SRS-23 D-12:** answers do not mention the 3 to 4 second gap after a person's own edit.
- **Texts:** drafted by agents and marked for the product owner's review.
- Every decision goes into one list, with what to change if the product owner disagrees.

## 9. What agents cannot finish

- Checks that need a second Penpot account, such as a colleague approving a skill saved in the file.
- SRS-30: Search Console, public posts and monthly runs.
- The product owner's judgement: the quality of the AI judge, and the final texts.

## 10. Time and conditions

**Estimate: 20 to 35 hours of running time.** One after the other it would be about 25 to 45 hours. The saving is limited because browser tests and timings cannot overlap. Both figures are rough, based on 45 to 75 minutes per part.

During the run:

- the Mac stays on, with Chrome open and signed in to Penpot
- nobody else uses that Chrome window during browser tests
- OpenRouter has credit (the account shows as free tier)

If the Penpot sign-in or a key stops working, everything that does not need it continues, and the blocked tests are listed.

## 11. Finished when

- Every part in scope is merged into `develop`, or is recorded as switched off or left out, with the reason.
- Every switch of part 6.16 has its known faults listed, and waits for the product owner's decision before a release to `main`.
- `npm run test:all` and all formal checks pass on the final `develop`.
- The final retest in Penpot has a result for every main flow.
- Every SRS has an up-to-date status.
- Every finished part has a card on `/done`, and every part that is off has an explanation on `/off`.
- Every finished part has a draft post in the changelog, and all drafts were read again in the final retest.
- The product owner has a test guide, the list of decisions, and the list of what was not tested.
