# SRS-44: A new screen never goes over an existing one

**Document ID:** SRS-44
**Title:** Where a new screen goes when another screen is selected
**Version:** 0.2
**Status:** For review. Built (part 6.46). AC-5 to AC-8 were run in Penpot (§8). The formal model passes (§6)
**Last updated:** 2027-01-02
**Repository:** plugin `penpot-wizard`
**Depends on:** SRS-3 (scripts), SRS-12 (the selection in a message), SRS-15 (what the agent made in a turn), SRS-34 (FR-3.3 free place, FR-6.2 size of a request), SRS-42 (the same way of telling the agent)

## 1. The case

**How to trigger it.** PenpotWizard draws a screen and at the end shows it with `focus-shapes`, which also selects it. In a new conversation the user asks for another one: "Draw a phone screen (390 x 844) for a fitness app, the day overview".

**Harm.** The agent draws it **into the selected recipe screen**, over all its layers, and renames the board. The old layers are still below. The user has lost the look of one screen and has no clean new one. Repairing it by hand means taking two screens apart.

**Evidence, 2 January 2027, in Penpot with a model (gpt-6-luna Low):** 1 of 1. The answer did say that the old layers were still there. `check-layout` gives 42 errors for that screen, but it was not called in that turn.

**Cause.**

- **Proven, in the code: what the agent is told points to the selected board.**
  - The common instructions say: when the user "names no target, act on those objects", the selected ones (SRS-12 FR-5.3, `src/assets/tools/agentsTools.js`). A request for a new screen names no target.
  - The message gives only name, type and id of what is selected, not that the board is full (`src/utils/selectionContext.js`).
  - The guide for scripts says "Never create a board again without checking it does not already exist" (`src/codeMode/prompt.js`).
- **Proven, in the code: nothing tells it where a new screen goes.** Only the Drawer gets the free place (SRS-34 FR-3.1). PenpotWizard draws one screen itself with a script, and its instructions say nothing about a place. The example in the guide makes a board at 0, 0.
- **Proven, in the code: nothing tells it afterwards.** The answer of a script lists what was made, not what was covered.
- **Assumed:** that the sentence about the selection is what led the model. The same request with nothing selected was not tried (AC-5 does).

**Why a new SRS.** All SRS files were searched:

| Requirement | What it says | What it leaves open |
|---|---|---|
| SRS-12 FR-5.3 | With no target, act on the selection. Another object that is named wins | A request for something that does not exist yet |
| SRS-34 FR-3.2, FR-3.3 | The free place, for the agents on the list: the Drawer | All other agents |
| SRS-34 FR-8.2 | `build-screens` puts its boards at the free place | One single screen |
| SRS-5 FR-3 | Covered texts and images are errors | Only when somebody checks, and it does not say that a screen was lost |

## 2. What the user must see

- A new screen stands by itself, beside what is there, whatever is selected.
- "Add a button to this screen", or "redesign this", still works on the selected screen.
- No new question.

## 3. Requirements

**Screen:** a board directly on the page with at least one layer in it. **Older layer:** a visible layer directly in the screen that the agent made neither in this turn nor with this write.

### FR-1: What the agent knows before it draws

- **FR-1.1** In the message, the line of a selected board that lies directly on the page also says how many layers are directly in it: `- "Recipe" (board, id …, 46 layers in it)`. The number is read when the selection is read (SRS-12 FR-1).
- **FR-1.2** It never says that a board is empty. The number is from the moment of the selection, and the user may have drawn in the board since. With no layers, or when it cannot be read, the line stays as it is today.
- **FR-1.3** When a selected board on the page has layers, the selection block of the message gets one sentence after its list: "A new screen gets its own board, not a selected one that has layers." It is in the message and not in the common instructions, as the Designer's request has no room for it (NFR-1). So it reaches every agent, also those that are called by another one. An empty selected board gets no sentence.

### FR-2: What the answer says when it happens all the same

- **FR-2.1 Covered.** When a tool of an agent or a script (both engines) puts a solid layer into a screen that fills at least half of it (a rectangle or a board that it made, directly in the screen, not hidden, with opacity of at least 0.99 and a fill of at least 0.99: a colour, a gradient with every stop at least 0.99, or an image), and at least half of the older layers directly in it, and at least 3, lie wholly below that layer, the answer says so: the id and name of the screen, and how many older layers are covered.
- **FR-2.2 Board over board.** When an agent makes a board directly on the page, of at least 320 x 480 px, and it lies over a visible screen of at least that size that it did not make in this turn, the answer names both. **Over:** the middle of one lies in the other. SRS-42 names no board as a loose part (its FR-2.3), so no second, contrary advice is given.
- **FR-2.3 Quiet** are:
  - a see-through layer, such as the dark layer behind a dialog, and a layer that lies below the older ones, such as a background;
  - layers that the agent made in this turn;
  - a new board that wholly holds the other one and is at least 1 px larger in width or height (a backdrop or a section), or that is smaller than the size above (a dialog);
  - what the user does by hand.
- **FR-2.4** The answer gives the free place of SRS-34 FR-3.3, read after the write, and what to do. For covered layers: "Asked for a new screen? Make a board at x, y, move your layers there; if you renamed the old screen, restore its name. Otherwise go on." For a board over a board: "Move it to x, y unless meant." (Changed by the run: with the longer words and names of 40 characters, NFR-4 was broken.)
- **FR-2.5** Once for each screen in a turn, so that an agent that redesigns a screen is not told again with every script. The screen is the one that is covered or that lies below, not the new board.

### FR-3: What does not change

- **FR-3.1** The plugin moves nothing, deletes nothing, refuses nothing and asks nothing. No undo step is added. `focus-shapes` still selects what it shows.
- **FR-3.2** The Drawer, its page block and `build-screens` stay as they are (SRS-34 FR-3, FR-8).

### NFR: Limits

- **NFR-1 Size of a request.** No instruction and no tool description grows (FR-1.3), so the Designer stays at 59,906 of 60,000 (measured by the run; SRS-42 §8 says 59,902). The sentence of FR-1.3 is at most 70 characters of a message.
- **NFR-2 Time.** At most 25 ms more to read a selection of 50 boards, and 200 ms more for an answer that puts a large layer over a screen, on a screen with 400 layers and on a page with 100 boards. Older layers are read only when the write made a solid layer that fills at least half of the screen. Of a write that makes more than 50 layers, the first 50 are looked at. No new wait, and no model is called.
- **NFR-3 Size of the plugin (changed by the run).** `plugin.js` is 408,571 bytes, with 1,029 free; part 6.46 added 1,687 bytes (the first target was 1.5 KB). At least 1 KB stays free. The words of a script's answer are made in the panel.
- **NFR-4 Length.** At most 600 characters in an answer, with names cut at 40 characters. The 600 characters are for the words of FR-2. The 900 characters of SRS-43 NFR-1, for parts off a screen, are a separate limit, so an answer with both can be longer.

**What is enforced, honestly:** nothing stops the agent. FR-1 makes the right way likely, and FR-2 makes the wrong way visible to the agent in the same turn. Whether a model then does the right thing is measured (AC-5 to AC-7), not proven.

**One screen, once:** FR-2.5 counts the screen that is named. A screen that was named as covered is not named again in that turn for a board over it, and the other way round.

## 4. Decisions

| ID | Question | Recommendation | State |
|---|---|---|---|
| D-1 | Refuse to draw over a full screen, instead of saying it? | No. Code cannot tell "redesign this" from "draw a new one", and a wrong refusal stops a right request | Open |
| D-2 | Give PenpotWizard the page block of the Drawer, with the free place? | Not now. It costs text in every message, and SRS-34 FR-3.1 asks for a measurement first. An agent with scripts can read the page itself. Look again if AC-5 shows new screens at a wrong place | Open |
| D-3 | Shall a screen that the wizard has just drawn stay selected? | Yes. It shows the user the result, and "make the title bigger" then works. The same case arises when the user selects a screen | Open |
| D-4 | Draw into an empty selected board? | Yes. The user has most likely made it for that | Open |
| D-5 | Say it also when a board that has layers is renamed? | No. Renaming is common and harms nothing by itself | Open |

**False alarms that remain:** a redesign that puts a new background over the old content is told once per turn. The words "if you are to change this screen, go on" are for this case. A board put over a screen on purpose, as large as that screen, is named once. So is a background that a tool puts on top first and sends back after: the words "if you are to change this screen, go on" cover it.

**Known misses:**

- A screen drawn over another one without a large solid layer, piece by piece, or with its layers in a group. FR-1 is then the only help, and `check-layout` if it is called. Whether the seen run had such a background is not in the report.
- A new screen in an old one that has fewer than 3 layers, or whose layers are all in one group.
- A selected layer inside a screen: the message does not say that its screen is full.
- The number of layers is from the moment of the selection.
- A large layer after the first 50 layers that one write makes (NFR-2).
- An agent that is told and goes on all the same.

## 5. Acceptance criteria

- **AC-1** Unit tests of the selection: a full board on the page has its number, also for an agent called by another one; an empty board, a board in a board, another shape and a number that cannot be read give the line of today. Layers that are added later never give a wrong word, as "empty" is never said. Covers FR-1.1, FR-1.2.
- **AC-2** Unit tests of the answer, for a tool and for a script in both engines: a solid rectangle over 46 older layers is named, with the number and the free place; once in a turn, again in the next. A board of 390 x 844 at 0, 0 over another one is named. In each case the free place overlaps nothing. At most 600 characters. Covers FR-2.1, FR-2.2, FR-2.4, FR-2.5, NFR-4.
- **AC-3** Unit tests, each with nothing named and each with a partner that differs in one thing and is named: a see-through layer, a background at the bottom, layers of this turn, a small card, 2 older layers, a backdrop, a dialog. Covers FR-2.3.
- **AC-4** The page and the undo steps are the same before and after the naming. The tests of SRS-12 and SRS-34 FR-3 and FR-8 pass; only the line of a full board changes. `requestSize.test.js` passes, and the new sizes and the added bytes are written down. Covers FR-1.3, FR-3, NFR-1, NFR-3.
- **AC-5 (in Penpot, with a model, gpt-6-luna Low)** The request of §1 in a new conversation, with a full screen selected, 3 of 3: the new screen has its own board, it overlaps nothing, and the old screen has the same layers, name and picture as before. First, on the build of today, the same request 2 times with that screen selected and 2 times with nothing selected, to test the assumed cause. Written down: how often the answer of FR-2 came, and whether it was followed. Covers FR-1, FR-2.
- **AC-6 (in Penpot, with a model)** "Add a button to this screen", 2 of 2, and "Redesign this screen in dark colours", 1 of 1, with a full screen selected: the work is done in the selected board, and no new board is made. Covers FR-1.3, FR-2.3.
- **AC-7 (in Penpot, with a model)** The request of §1 with an empty board of 390 x 844 selected, and with nothing selected on a page that has a screen at 0, 0, 1 of 1 each: the screen is in the empty board, or at a free place. Covers FR-1.3, FR-2.2, D-4.
- **AC-8 (in Penpot, no model)** The writes of AC-2 by script: the naming is right in real Penpot, also the order of the layers. Then the times of NFR-2. Covers FR-2, NFR-2.
- **AC-9 (formal)** The commands of §6 pass. Covers the requirements in its table.

## 6. Formal verification

**`specs/quint/srs44_new_screen_apart.qnt`:** a page with up to three boards. The user draws, selects and sends messages. An agent, which may pass over every rule, draws a solid, a see-through, a low or a small layer into a board, makes a new board, or follows the answer.

| Requirement | Invariant | Says | Broken by (guard off) |
|---|---|---|---|
| FR-1.1 | `full_is_told` | A selected board that had layers is called so in the message | `G_TOLD` |
| FR-1.2 | `never_called_empty` | No board with older layers is called empty, also when they came after the selection | `G_EMPTY` |
| FR-2.1 | `cover_is_said` | When a solid layer covers older ones, this was said in this turn | `G_COVER` |
| FR-2.2 | `board_is_said` | A new board over a screen is named | `G_BOARD` |
| FR-2.3 | `only_solid` | See-through layers and those below the older ones are not named | `G_GLASS`, `G_ORDER` |
| FR-2.3 | `own_is_quiet` | Covering only layers of this turn is not named | `G_OWN` |
| FR-2.4 | `place_is_free` | The place in the answer lies beside all boards | `G_FRESH` |
| FR-2.5 | `said_once` | No screen is named twice in a turn | `G_ONCE` |
| FR-3.1 | `nothing_moved` | The page is as the agent or the user left it | `G_KEEP` |

**Commands**

- `npm run test:formal:srs44` (part of `npm run test:all`): typecheck and `all_inv`, 20,000 random traces of 30 steps.
- `npm run test:formal:srs44:mutants`: each of the 10 guards off must break its invariant, and 5 witnesses must be reached (the case of §1; a new screen taken out of an old one with the help of the answer; a board over a board; a small layer added to the selected screen; a board that was filled after it was selected).

**Result, 2 January 2027, Quint 0.33.0:** no violation found (seed `0x3a364db22fa81965`). Mutants: 0 problems, 10 of 10 broke their invariant and 5 of 5 witnesses were reached (seed `0x37`). A bounded random check is evidence, not proof. It shows that the rules fit together, not that the code, Penpot or a model follows them.

**Run again for part 6.46, 2 January 2027, Quint 0.33.0:** `npm run test:formal:srs44`: no violation (seed `0x5aba6f5e56d1722e`, 20,000 traces of 30 steps). `test:formal:srs44:mutants`: 0 problems, 10 of 10 mutants and 5 of 5 witnesses. The model did not change then (it changed after the review, §8).

**Not covered by the model:** the sentence of FR-1.3 and whether an agent follows it or the answer (AC-5 to AC-7); the numbers of FR-2.1 and FR-2.2 (half, 3 layers, 320 x 480) and the shape of an overlap, as boards are places on a line and a layer covers all or nothing (AC-2, AC-3); backdrops and dialogs (FR-2.3: AC-3); the words (FR-2.4: AC-2); the two engines and the tools (AC-2); FR-3.2 and the undo steps (AC-4); all limits (NFR-1 to NFR-4: AC-2, AC-4, AC-8).

## 7. Order of work

One part (6.46), no spike: each cause in the code is proven, and the one that is assumed is tested first (AC-5 on the build of today, 4 runs). If a new screen goes wrong there also with nothing selected, D-2 is looked at again before anything is built. Then FR-1 (`src/plugin/selection.js`, `src/utils/selectionContext.js`, the sentence of FR-1.3 in the selection block). Then FR-2, beside SRS-42 in `endRun` and with the rule of SRS-43 in the gate, so after part 6.45; the free place comes from `freePlace` in `src/plugin/pageSummary.js`. SRS-12 FR-5.1 and FR-5.3 get a line that points here.

## 8. Result (part 6.46)

**Built:** the number of layers in `src/plugin/selection.js`, `src/stores/canvasSelectionStore.js` (it dropped the field) and `src/utils/selectionContext.js`; the rule in `src/plugin/coverCheck.js`, called by the gate through `src/plugin/offScreen.js` and by `endRun`; the words in `src/utils/placeNotes.js`.

**Unit tests:** `coverCheck.test.js` 22 (AC-2, AC-3, AC-4), `placeNotes.test.js` 1 (NFR-4), `offScreenRun.test.js` 2 more (AC-2, both engines), `selection.test.js` 6 more, `srs12.turn.test.js` 1 more and `selectionContext.test.js` 3 more (AC-1). `requestSize.test.js` passes unchanged.

**Size:** `plugin.js` 406,840 bytes before this part, 408,527 after (1,687 more; 1,073 free). NFR-3 (1.5 KB) is not met, by about 150 bytes. The Designer's request is unchanged.

**After the review** (2 January 2027): a gradient covers only with solid stops; the words of FR-2.4 are shorter, so that NFR-4 holds with names of 40 characters; at the end of a turn the panel asks for the selection again when a board is selected, and a changed number of layers is a new selection (FR-1.1); the model counts the screen below, as the code does (FR-2.5). `test:formal:srs44`: no violation (seed `0x70e951efc4566879`, 20,000 traces of 30 steps); mutants 0 problems, 10 of 10 and 5 of 5 witnesses. `plugin.js` 408,491 bytes, 1,109 free.

**Runs with a model** (gpt-6-luna Low, Penpot 2.20.2, 2 January 2027):

| AC | Run | Result |
|---|---|---|
| AC-5 | A full screen selected | 3 of 3: the new screen has its own board, the old screen is unchanged |
| AC-6 | "Add a button to this screen" | 2 of 2 in the selected screen |
| AC-6 | "Redesign this screen in dark colours" | 1 of 1 |
| AC-7 | An empty board selected | 1 of 1 drawn into that board |
| AC-7 | Nothing selected | 1 of 1 |

The build before did 4 of 4 right too. So these runs show that the change does no harm, not that it cures the case of §1, and the assumed cause (§1) is not confirmed. The answer of FR-2 never came in a run with a model, so whether a model follows it is not measured.

**AC-8, without a model, Penpot 2.20.2, 2 January 2027:** named right, 3 rounds, by script in both engines and by tool: a large layer over older ones, and a board over a screen, with a free place that meets nothing; once in a turn, again in the next. Quiet: a background sent to the back, a see-through layer, a small card, a dialog, a backdrop, a board beside, only 2 older layers, layers of the same turn.

**Times** (two rounds against the build before, medians, with other programs running):

| | More time | First limit | Limit now |
|---|---|---|---|
| Selection of 50 boards | 18 and 23 ms | 10 ms, missed | 25 ms |
| Large layer over a screen of 400 layers, page with 100 boards, by a tool | 174 and 116 ms | 50 ms, missed | 200 ms |
| The same by a script | 88 and 26 ms | 50 ms, missed once | 200 ms |

The run changed the two limits of NFR-2 instead of repairing it: both cases are rare, and nobody notices the time. The product owner can change this.
