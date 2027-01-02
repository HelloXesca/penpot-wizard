# SRS-43: A change that moves a part off its screen is said at once

**Document ID:** SRS-43
**Title:** What the agent is told when its change leaves a part wholly outside the screen that holds it
**Version:** 0.2
**Status:** For review. Built (part 6.45) and tried in Penpot (§8). The time limit for a script (NFR-3) is not settled. The formal model passes (§6)
**Last updated:** 2027-01-02
**Repository:** plugin `penpot-wizard`
**Depends on:** SRS-3 (scripts), SRS-5 and SRS-41 (`check-layout`), SRS-15 (what the agent made in a turn), SRS-34 (FR-6.2, size of a request), SRS-40 and SRS-42 (the same way of telling the agent)

## 1. The case

**How to trigger it.** Let an agent repair a part that is in a group on a screen, for example with "Ask the agent to fix these". The agent sends `modify-rectangle` with `parentX: 139, parentY: 787`. That is the place on the screen. Penpot counts these numbers from the direct parent, here a group at (135, 780). The part lands at (274, 1567), on a screen that is 844 high.

**Harm.** An icon of the bottom bar is gone, and nobody is told: the tool answers "done", and `check-layout` says 0 errors, 0 warnings. One undo brings it back, if the user notices.

**Evidence, 2 January 2027, Penpot 2.20.2:** 1 of 1 paid run with a model. 1 of 1 without a model: a board of 390 x 844, a group at (135, 780), the same call. A rectangle directly in the board at y 1567 is not reported either.

**Cause.**

- **Proven:** the numbers were counted from the screen, and the tool takes them from the group. The description of the tools says already "if the shape is inside a board, component or group always use parentX and parentY to define the position relative to the parent" (`src/assets/tools/constants.js`). So a sentence there is not enough.
- **Proven, in the code:** no write looks where the part ended, and `check-layout` is quiet on purpose about an icon that is wholly outside (SRS-41 FR-1.3): it cannot know who put it there.
- **Assumed:** why the model took the wrong numbers. The findings it was given count places from the screen, which may have led it there.

**Why a new SRS.** All SRS files were searched:

| Requirement | What it says | What it leaves open |
|---|---|---|
| SRS-41 FR-1.3, D-3 | A mark wholly outside its board is not reported | The one that the agent itself has just moved there |
| SRS-5 FR-3 | Texts and images outside a board that clips are errors | Other shapes, and only when somebody checks |
| SRS-42 | A part that lies **over** a screen and is not in it | A part that is **in** a screen and lies outside it |
| SRS-40 | The words of a text against its own box | Where a shape lies |

**The line to SRS-42.** SRS-42 looks at layers whose parent is the page. This SRS looks at layers that have a screen above them in the layer tree. So no layer is named by both.

## 2. What the user must see

- No part of a screen that disappears in a repair without the agent knowing it.
- No new question and no new line in the chat. Parked shapes stay where they are, and nobody asks about them.

## 3. Requirements

**Screen of a part:** the board directly on the page that holds it, at any depth. A part that lies directly on the page has none.

**Board that hides a part:** the nearest board above the part, at any depth, that clips its content and whose box the part does not meet. It is often the screen, and can be a card or a section in it. The places below are counted from this board.

**Off its screen:** the part has a board that hides it. Wherever this SRS says "off its screen", a board that hides it is meant. The hint of FR-1.3 still counts from the screen.

A box is the outer box that Penpot gives (`bounds`), also for a turned part.

### FR-1: What the agent is told

- **FR-1.1** The answer of a tool of an agent, or of a script (both engines), names each part that this write made or changed, that is off its screen now, and that was not off its screen before the write or is new. New means made by this write, or given another parent: a part that is put into the same parent again is not new. Shapes that a new group carries off (the group tool, or `group()` in a script and then a move) are judged by their own box before. Every kind of write counts: create, modify, move, align, place, clone, icon, image. Only the outermost part that was written is named, not what is in it. Two cases of a new part are quiet, as they are normal work: a group or board that a script made and that holds a layer the script did not make (grouping parked shapes), and a new part whose direct parent was not written and is itself wholly outside (a part put into a parked group).
- **FR-1.2** For each part: id and name, its place counted from the board that hides it, the name and size of that board. Parts of one board are listed together. Then one short clause: move it back unless it is meant.
- **FR-1.3** When one tool call gave `parentX` or `parentY`, the direct parent is not the screen itself, and the same numbers read from the screen put the part wholly inside the screen, the answer also says from where the numbers were counted and which ones give that place. In the case of §1: "counted from the group at (135, 780); for 139, 787 on the screen use parentX 4, parentY 7". In all other cases, also for a script, there is no such hint. After a run that Penpot took back, nothing is said.
- **FR-1.4** `check-layout` of a screen, or of the page, names those parts again, as a warning of type `off-screen`, while they still are exactly where the agent left them in this turn. This holds for every agent's own check, also that of the Drawer in `build-screens`. A part that has a `clipped` issue in the same result is not named twice. This is for the agent that passes over the first answer. The other findings and their order do not change.

### FR-2: What is not named

- **FR-2.1** What was off its screen before the write (parked), what the user moves by hand, and, in `check-layout`, what is from an earlier turn.
- **FR-2.2** What is partly inside. Content that is cut is the matter of SRS-5 and SRS-41. Partly inside means that the part and the board share more than 0.5 px of width and of height, or more than half of the part where it is thinner than 1 px: a straight line of an icon is 0.01 px thick, a divider 0.5. A part of no width or height is inside when it lies in the board or on its edge.
- **FR-2.3** Rows that run out on purpose:
  - a part that a flex or grid board places;
  - a part with a sibling of the same size on the same line, where that sibling is not off the screen: a carousel or a long list.
- **FR-2.4** A screen that does not clip, as the part is still seen there. Hidden parts.

### FR-3: What does not change

- **FR-3.1** The plugin moves nothing, asks nothing and adds no undo step. The switches stay as they are.
- **FR-3.2** A `check-layout` in a turn in which no agent moved a part off a screen gives the same as before. So do `api.checkLayout` in a script, and the finding of SRS-41.

### NFR: Limits

- **NFR-1 Length.** At most 5 parts are listed, names cut at 40 characters, then a count ("3 more"). At most 900 characters in all: with long names fewer than 5 may be listed, and the rest is counted.
- **NFR-2 Instructions.** No instruction and no tool description changes. The Designer's request is at 59,906 of 60,000 characters (measured by the run; SRS-42 §8 says 59,902), and the sentence that would be added is there already (§1).
- **NFR-3 Time.** At most 5 ms more for a tool call and 100 ms for a script that writes 300 parts, measured in Penpot against the build before. No new wait: a script is read after the layout wait it has already. The siblings (FR-2.3) are read only for a part that is off its screen. A script of more than 300 written parts: only the first 300 are judged. No model is called.
- **NFR-4 Size (changed by the run).** `plugin.js` is 408,571 bytes, with 1,029 free; parts 6.45 and 6.46 and their repairs added 4,255 bytes. At least 1 KB stays free. The first target, at most 2 KB for this part, was not met (2,524 bytes, §8). The words of a script's answer and of a tool's answer are made in the panel. The empty descriptions of the tools are left out of the plugin build, and a debug log of the component tool is gone (§8).

## 4. Decisions

| ID | Question | Recommendation | State |
|---|---|---|---|
| D-1 | Move the part back automatically? | No, only say it. The agent may have meant it, and it knows what it wanted | Open |
| D-2 | SRS-41 D-3 again: shall `check-layout` report every mark that is wholly outside? | Still no. In a check alone, a parked icon and a lost one look the same. This SRS knows the difference, because it saw the move | Open |
| D-3 | Guides and helper shapes that people park beside a screen by hand? | Never reported. If an agent moves one that was outside already, it stays quiet too (FR-2.1) | Open |
| D-4 | At the end of the turn, a message to the agent or a line for the user? | Not now. A message to the agent costs one more paid round. `check-layout` says it again for free (FR-1.4), and in the seen run the agent did call it. Count in AC-6 how often a part is still off at the end | Open |

**False alarms that remain:** a part that the agent parks outside on purpose, such as a menu that will slide in, is named once by the write and once by each check in that turn. The words "unless it is meant" are for this case. So are a clone of a parked part, a part that gets another parent and lands outside (it counts as new there), and a copy that holds layers which lie outside an inner board.

**Known misses:**

- A screen that is made smaller, or a layout that changes, so that parts that were not written end outside.
- A part that leaves an inner board that clips but is still on the screen.
- A part that is only partly outside, also when only a thin edge is left.
- A lost part that looks like one of a row (FR-2.3): an icon of a bar that is moved straight to the side, with an equal icon still in its place. In §1 the part was moved in both directions, so it is named.
- A turned part is judged by its outer box, so a corner that is cut is not seen.
- A write that moves the board and the part together.
- A script that writes more than 300 parts: the rest is not judged.
- An agent that never calls `check-layout` and passes over the first answer.

## 5. Acceptance criteria

- **AC-1** Unit tests of the tools: the case of §1 gives id, name, place (274, 1567), the size of the screen and the hint 4, 7. With these numbers the part is where the agent wanted it, and nothing is said. Also create, clone, place, align, an icon and an image, each with a partner that stays inside and is not named. A parent that is the screen itself, and numbers that are outside the screen too, give no hint. Covers FR-1.1 to FR-1.3.
- **AC-2** Unit tests of a script in both engines, one that succeeds and one that fails after the move: the part is named. A group that is moved off is named once, without its parts. 7 parts: 5 are listed, "2 more". With long names: at most 900 characters. Covers FR-1.1, FR-1.2, NFR-1.
- **AC-3** Unit tests of `check-layout`: the part is named again after a tool and after a script, for the screen and for the page; not after it was moved by hand, not in the next turn, not from `api.checkLayout`, not for a text that is `clipped`. All else is the same as before. Covers FR-1.4, FR-2.1, FR-3.2.
- **AC-4** Unit tests, each with nothing named, and each with a partner that differs in one thing and is named: parked before, partly inside, a carousel, a long list, a flex and a grid board, a screen that does not clip, a hidden part. Covers FR-2.
- **AC-5** In all tests of AC-1 to AC-4 the page is the same before and after the naming, and the undo steps are the same. `requestSize.test.js` passes with unchanged sizes. The added bytes are written down. Covers FR-3.1, NFR-2, NFR-4.
- **AC-6 (in Penpot, with a model, gpt-6-luna Low)** The run of §1, 3 of 3: whenever a part was named, it is back on its screen at the end. If the model makes no such mistake, the part is first moved off by the call of §1, in the same turn, and the agent goes on from that answer. Written down: how often the answer came, and whether it was followed. Covers FR-1, D-4.
- **AC-7 (in Penpot, no model)** The call of §1; the same in a script; a new rectangle at y 1567; a shape that was parked before and is moved further; a card added to a carousel. The first three are named, the last two are not. Then the times of NFR-3. Covers FR-1, FR-2, NFR-3.
- **AC-8 (formal)** The commands of §6 pass. Covers the requirements in its table.

**Assumed, to try in AC-7:** real Penpot draws a group around its children, so the box of a group of one goes with its child; and the group tool with a place carries its shapes with it.

## 6. Formal verification

**`specs/quint/srs43_moved_off_screen.qnt`:** one screen along one axis, and up to three parts in it, directly or in a group. An agent writes one part with a tool or two with a script, follows the hint or not, and checks the screen. The user moves parts by hand. New turns start.

| Requirement | Invariant | Says | Broken by (guard off) |
|---|---|---|---|
| FR-1.1 | `left_is_said` | After a write, every part that it made or moved off the screen is named | `G_SAY`, `G_NEW` |
| FR-1.3 | `hint_is_right` | The numbers of the hint give the place that was asked for, counted from the screen | `G_HINT` |
| FR-1.4 | `check_says_again` | A check names every part that was named in this turn and not touched since | `G_CHECK` |
| FR-1.4, FR-2.1 | `check_is_ours` | and nothing else | `G_STILL` |
| FR-2.1 | `parked_is_quiet` | What was outside before the write is not named | `G_BEFORE` |
| FR-2.2 | `partly_is_quiet` | What is partly inside is not named | `G_WHOLE` |
| FR-2.3 | `row_is_quiet` | What belongs to a row is not named | `G_ROW` |
| FR-2.4 | `open_is_quiet` | On a screen that does not clip, nothing is named | `G_CLIP` |
| FR-3.1 | `nothing_moved` | The page is as the agent or the user left it | `G_KEEP` |

**Commands**

- `npm run test:formal:srs43` (part of `npm run test:all`): typecheck and `all_inv`, 20,000 random traces of 30 steps.
- `npm run test:formal:srs43:mutants`: each of the 10 guards off must break its invariant, and 5 witnesses must be reached (the case of §1; a new part outside; a part put back with the hint; a part named again by a check; a parked part that stays quiet).

**Result, 2 January 2027, Quint 0.33.0:** no violation found (seed `0x4a441d7a2f3bfe61`). Mutants: 0 problems, 10 of 10 broke their invariant and 5 of 5 witnesses were reached (seed `0x37`). A bounded random check is evidence, not proof. It shows that the rules fit together, not that the code or Penpot follows them.

**Run again for part 6.45, 2 January 2027, Quint 0.33.0:** `npm run test:formal:srs43`: no violation (seed `0x168a00c7480247c6`, 20,000 traces of 30 steps). `test:formal:srs43:mutants`: 0 problems, 10 of 10 mutants and 5 of 5 witnesses.

The model did not change. Its "screen" is "the board that hides the part".

**Not covered by the model:** the two quiet cases of a new part (FR-1.1: AC-4); inner boards (AC-1); the words and the count (FR-1.2, NFR-1: AC-1, AC-2); two directions, groups in groups, and only the outermost part (FR-1.1: AC-1, AC-2); how a row is recognised, as the model is told what belongs to one (FR-2.3: AC-4); hidden parts (FR-2.4: AC-4); the two engines and the kinds of tools (AC-1, AC-2); undo steps and the calls that do not change (FR-3: AC-3, AC-5); all limits (NFR-1 to NFR-4: AC-2, AC-5, AC-7); whether the agent follows the answer (AC-6).

## 7. Order of work

One part (6.45), no spike: the cause is proven. First the rule as one function, which gets a part and its box before the write. A tool call reads that box in the gate (`src/plugin/api10/gate.js`), where SRS-40 notes the texts. A script notes it before each raw write, where SRS-40 does the same (`noteRunWrite`, `endRun` in `src/plugin/textFit.js`). Then `check-layout`. Then AC-7, which costs nothing, and last AC-6.

## 8. Result (part 6.45)

**Built:** the rule in `src/plugin/offScreen.js`, called by the gate (tools) and by `beginRun`, `noteRunWrite` and `endRun` in `src/plugin/textFit.js` (scripts); the words in `src/utils/placeNotes.js`; `off-screen` in `check-layout`. The `check-layout` record holds every part found, also those past the 5 that an answer lists.

**Unit tests:** `offScreen.test.js` 44 (AC-1 to AC-5), `offScreenRun.test.js` 5 (AC-2, both engines), `offScreenSend.test.js` 4 (AC-2, FR-1.2 and FR-1.4 through the real way to the plugin), `placeNotes.test.js` 4 (AC-1, AC-2), `placeNoteTools.test.js` 10 (FR-1.2, one per family of tools; the image tools add no layer, so they have nothing to say). `requestSize.test.js` passes unchanged (AC-5).

**Size:** `plugin.js` 404,316 bytes before, 406,840 after (2,524 more; 2,760 free). The code of this part takes more than the 2 KB of NFR-4. About 1,600 bytes more are paid by leaving the empty tool descriptions out of the plugin build (`scripts/stripToolTexts.js`; the tool factories take a missing description). So NFR-4 is not met. The hint of FR-1.3 and the advice of `off-screen` are made in the panel to save space.

**After the review** (repairs of both parts): `plugin.js` 408,491 bytes, 1,109 free; e2e plugin 448,531 of 450,560. `test:formal:srs43` no violation (seed `0x4fdd791be3f022d0`, 20,000 traces of 30 steps), mutants 0 problems. The model did not change.

**Known misses:** the group tool that is given another board as parent together with a place outside it says nothing. A script that makes a board off the screen and moves a visible old layer into it with `appendChild` says nothing either.

**After the second review:** whether a new group holds an old layer is asked only for a layer that is off its screen, so the contents of new groups are not walked otherwise, and a layer that cannot be read breaks no run.

**With part 6.46** (same files): the SRS-43 model was run again, no violation (seed `0x622ef53653cc9187`), mutants 0 problems.

**Found in Penpot and repaired (2 January 2027):** a thin line that was plainly on the screen was named as wholly outside, and the agent drew the icon again. The rule asked for more than 0.5 px of shared width and height, and the line is thinner than that. Now no more than half of the part is asked for (FR-2.2). 13 unit tests in `offScreen.test.js`, 57 in all: 7 of them fail without the repair. `plugin.js` 408,571 bytes, 1,029 free. The model has no thickness, so it does not cover this.

**In Penpot 2.20.2, 2 January 2027:**

- **AC-7, no model, 3 rounds:** all named that should be: the call of §1 by tool and by script in both engines, a group with one child, a new rectangle at y 1567, a script that fails after the move and one that runs out of time, the group tool with a place off the screen, a card that cuts its text, a turned part. The hint gave the right place each time. Quiet: parked parts, a carousel, a turned part partly inside, a whole screen drawn by one script. Thin lines: quiet when they are on the screen, named when they are really outside.
- **AC-6, `gpt-6-luna` Low, 6 runs:** in 3 the agent moved the part off the screen, was told, and put it back at the exact place, 3 of 3. In the other 3 it did not make the mistake.
- **The group tool** with a place off the screen names the shapes in the group, not the group.

**Times of NFR-3** (two rounds against the build before, medians): a tool call costs no more that could be measured. A script that moves 299 parts: 14 and 94 ms more in the second round, 362 and 645 ms more in the first, when other programs loaded the computer more; **so the 100 ms are not settled.** 2,030 parts in one script: 14.4 s against 16.0 s in the second round; in the first it ran once into the limit of 20 s.
