# SRS-36: A move of components that survives an interruption

**Document ID:** SRS-36
**Title:** Double lock, question after an interruption, and a check that waits for Penpot
**Version:** 0.4
**Status:** Built and **off in develop: waits for the product owner's decision, because of two new faults (SRS-37 §3, numbers 36 and 37).** It was merged switched off: Part 6.14, the last repair approved by the product owner, cures the two faults of part 6.11 as they were reproduced (D-E and D-F), but its review found two more of the same kind (D-G and D-H, §10). So it did not pass, and no further repair is made without a decision of the product owner. Formal model checked (§7). The details marked as proposals (§6) are built as proposed and still open
**Last updated:** 2027-01-01
**Repository:** plugin `penpot-wizard`
**Depends on:** SRS-25 §5.5 (moving components, built and switched off), SRS-25 §7.3 (diagnosis, part 6.9 of [the execution plan](../plans/plan-srs-execution.md))

## 1. Purpose

**What the user wants.** The originals of components often lie in the middle of screens. The user clicks **Plan the move**, approves a list, and the wizard brings the originals together in the board of the design system. Each one leaves a linked copy, so the screens look the same.

**Problem.** This is built (SRS-25 parts 3 and 4) but switched off, because the test in Penpot found three faults:

| Fault | What the user sees | Seen | Answer in this SRS |
|---|---|---|---|
| **D-A** | The run stops at a component of a screen with a grid, because Penpot has moved it to a wrong column | 2 of 2 tries, then 14 of 14 in part 6.9 | FR-4 |
| **D-A2** | The same cause with another order: the run says "done", but one copy stands one column too far right for good. In a full grid, a failed move leaves an extra column behind | 3 of 3 in part 6.9; every full grid in part 6.10 | FR-4.3, FR-4.6 |
| **D-B** | After opening another page during a move, an original lies outside the board and cannot be seen | 1 try | FR-1 to FR-4 |
| **D-C** | After reloading the tab during a move, a screen has lost its button, and nothing says so | 1 try | FR-1 to FR-3 |

**Cause of D-A (parts 6.9 and 6.10).** Not timing. The original leaves the grid and the copy is put in its cell in the same step. Penpot then pushes the other children one cell on. The plugin writes their old cells back, and they read as right, but Penpot draws them somewhere else or adds a column. Waiting does not change it.

**Goal.** An interrupted move is never silent, the user decides what happens next, and a move is called done only when everything is in its place. Then moving components can be switched on.

## 2. State before this SRS

- A version of the file is saved before a run (SRS-25 FR-5.9). This stays.
- The file holds a record of **one** component on its way (`ds.move`, SRS-25 FR-5.16). It is written with the copy and cleared when that component is done.
- When the plugin opens and finds a record, `recordAction` in `src/utils/dsMove.js` clears it without a word if the original is already in the home. It does not look at the copy. In D-C nothing was said.
- In a flex or grid screen the plugin does not set the position of the copy; it leaves that to Penpot's layout (`dressCopy` in `src/plugin/replaceKind.js`).
- `runCheckedWrites` ignores whether the wait for the layout ended well or ran out of time.
- The check after a move looks at the parent and the size of the original, not at whether it lies inside the home board (`unmet` and `shifted` in `src/plugin/moveKind.js`).

## 3. Scope

**In:** the lock of a run in two places; finding it; the question to the user; the check after each component; the spike on timing; the conditions for switching on SRS-25 parts 3 and 4.

**Out:** moving a component to another page, which Penpot does not allow (SRS-25 FR-5.11); locks for other actions of the plugin; keeping two people from moving at the same moment beyond what SRS-25 FR-5.16 does.

## 4. Requirements

### FR-1: The double lock

- **FR-1.1 Two places.** From before the first change until the end of the run, the move has a lock in the plugin data of the Penpot file and a second one in the browser, stored per file. The one in the file is seen in every browser and by every person with the plugin. The one in the browser is not touched by undo and does not wait for Penpot to save.
- **FR-1.2 First the lock, then the change.** The run starts only when the version is saved, the lock is in the file and Penpot has saved it. If the browser cannot store its lock, the run starts with the one in the file (proposal, D-1).
- **FR-1.3 What it holds.** The id of the run and of the saved version, the session, the time of the last step, the home board, and for each approved component: its id, its screen, its place there (parent, order, the distance from the corner of its parent, size and grid cell), whether it lay inside its parent, the id of its copy, and its state: to do, being moved, or checked. With them the size, rotation and flip of each parent. No names of people, files or components. Names in messages are read from the design.
- **FR-1.4 When it goes.** Both locks are removed together, and only when no component of the run is unchecked: at the end, after **Stop**, or after a failure that was put back.
- **FR-1.5 Undo.** Undo can bring an old lock back into the file. The browser remembers the ids of the last 20 runs that ended. A lock of such a run is removed without a question.

### FR-2: Finding a lock

- **FR-2.1 When.** The plugin looks for both locks when it opens, when another file opens, when a run ends early, and before a new plan.
- **FR-2.2 The design decides.** The locks only say where to look. For each component of the lock the plugin reads the design: is the original in the home and inside the visible board, and is the copy in its screen, in its place (FR-4.7)? If the two locks differ, the newer run counts, and the design decides the state of each component.
- **FR-2.3 No question without a reason (proposal, D-2).** If every component was moved and is in its place, or none was moved, both locks are removed and nothing is shown. A component that the user has deleted or moved since then counts as finished. So does one whose screen was deleted.
- **FR-2.4 A move that is still running.** If the lock belongs to another session and its last step is less than 2 minutes old (a placeholder, as in SRS-25 FR-5.16), the plugin says that someone else is moving components. It does not offer to continue.

### FR-3: The question

- **FR-3.1 Stop and ask.** If a move was interrupted, no new plan and no new move starts until the user answers. The message is in the Diagnosis panel and above the message box; on the start page, which has no message box, it stands in its place, and on a bar on top of Settings and the conversation history, which cover the page. It is on screen once, with one Continue and one way back. The chat can be used. Closing the message keeps the locks, and it returns the next time.
- **FR-3.2 Continue.** The plugin first saves a version. Then it sets the interrupted component right: a missing copy is placed again in the place that the lock holds, and an original outside the visible board is placed inside. Then it moves the rest. The click approves the list in the message. If a component has changed since the first approval, it is left out and named, or, if nothing else is left, a new plan is made. When the only thing wrong is that another layer of the screen is not where it was before the move, or that the copy is in another order or cell of its parent, the message says so and that Continue keeps it: Continue lays out once more, and if that is still so, it is now what to compare with. A wait that timed out, something unreadable, a missing or extra copy, an original or a copy that lies outside, or another number of rows or columns is never taken this way. With nothing changed by hand in between, the second click on Continue ends the question, unless one of these is left, or a copy in a screen without layout was resized by hand. Continue asks again, without writing, only when the words of the message have changed.
- **FR-3.3 Ignore.** Changes nothing in the design and removes both locks. If something is missing, the message has said what before the click.
- **FR-3.4 Go back.** A third, less prominent choice restores the version from before the move. It asks first, with the text of SRS-25: "This also removes every change made since then, by anyone."
- **FR-3.5 Only a click.** A chat message, an agent or a script never answers the question (SRS-25 FR-5.4).
- **FR-3.6 Texts (proposal, D-3).**

| Moment | Text |
|---|---|
| Interrupted, something missing | "A move was interrupted. 4 of 10 components were moved. The button in Login is missing from its screen." **Continue**, **Ignore**, **Go back to the version from before** |
| Interrupted, nothing missing | "A move was interrupted. 4 of 10 components were moved. Nothing is missing." The same buttons |
| Under Ignore, if something is missing | "The button stays missing in Login." |
| Another layer moved (draft) | "title in Login is not where it was before the move. Continue keeps it where it is now." With more: "title and 2 more in Login are not where they were before the move. Continue keeps them where they are now." |
| The copy in another order or cell (draft) | "The button in Login is in another order or cell than before the move. Continue keeps it where it is now." |
| The layout pushed the copy (draft) | "The layout around the button in Login has changed since the move. Continue lays it out again." |
| After Continue | "10 of 10 components moved. The button in Login is back." |
| Running elsewhere | "Someone else is moving components in this file. Wait until they finish." |

### FR-4: Everything in its place

Decided by the spike (§5).

- **FR-4.1 The wait counts.** The result of the wait for Penpot's layout is used. A wait that ran out of time is not taken for a finished layout. A wait that answers `ok` proves nothing by itself: after a page change it says so although no layout ran. The places decide (FR-4.3).
- **FR-4.2 Settled first.** The places of all components of the run and of the other layers of their screens are read at rest before the first move, and again, with the place of the component itself, just before each component's own move, and kept in the lock. A component that a layout places is not left out because its row moved it. A component that was in progress and is found whole when its run is continued counts as checked, so that places are read again. While a component of the same screen is still in progress, they are not read again. So what the user or a colleague moves between two moves is accepted, and what the plugin's own writes move is not. Known limit: what somebody else moves in the 0.1 to 0.2 s between a write and its check, or beside a component that is still in progress, cannot be told from the plugin's own shift. The run then stops and asks; Continue keeps that layer where it is, after the message has said so (FR-3.2).
- **FR-4.3 What is checked.** After each component: the original lies inside the visible home board; the copy is in its screen, in its place, to 0.5 px, measured inside the parent; all other layers of the screen stand where they stood just before that component's move (FR-4.2), to 0.5 px, also the ones that are moved later in the run; and the grid has as many rows and columns as before. The places are compared, not only the cells. When a variant set (which leaves no copy) has left a flex or grid layout, its neighbours close up by themselves: in that layout only the rows and columns are checked.
- **FR-4.4 Wrong.** If the check fails after the wait and the tries that the spike allows, the component is put back, and the run stops, as in SRS-25 FR-5.7.
- **FR-4.5 Leaving the page.** If the user opens another page during a move, the component in progress is checked when its page is open again. Until then its lock stays. If something is not in its place, the plugin makes Penpot lay out the board and the screen again, by writing a value of their layout that is already there, waits and checks again.
- **FR-4.6 Two steps in a grid.** When a component leaves a grid, Penpot lays the grid out once before the copy is put in the cell. Putting a component back works the same way: the copy goes, one layout, the original returns. The cells of the other layers are not written back. Both steps are one undo step. For about 0.1 s the screen has a hole, and the lock covers it (FR-1.3, FR-3.2). This replaces "with no wait between them" of SRS-25 FR-5.5 for grids.

- **FR-4.7 Changes by hand** (between the interruption and Continue).
  - **R-1 A place is kept inside the parent.** The distance from the top left corner of the parent to the layer, its size, its order and, in a grid, its cell. For a layer loose on the page the corner is the page's. So moving a screen, moving it into another board, or moving a board that holds the screen changes no place.
  - **R-2 Who places the copy decides how it is judged.**

| The copy stands in | In its place when | Continue does |
|---|---|---|
| A parent without a layout, or it is an absolute child of a layout | It is a child of the old parent at the kept distance and size, to 0.5 px | Writes the kept distance, only when it differs |
| A flex or grid parent, not absolute | It is a child of the old parent in its order or cell. Its position and size are Penpot's and are not judged | Lays the parent out once more, waits, and checks the order or cell. Nothing of the copy is written |

  - **R-3 A parent that changed shape by hand** (its width, height, rotation or flip differ from the lock): kept distances say nothing. A copy placed by the plugin is not compared and not written. It must lie inside the box of its parent if the original did. A missing copy is placed at the kept distance from the corner.
  - **R-4 What Continue may write.** Only the copy of a component in progress (place it, remove the extra one, set its kept distance), the original inside its home, and a layout value that is already there. Never the screen, never another layer, never a cell or an order.
  - **R-5 When it asks, finishes or leaves alone.** It finishes without a further question when everything of R-2 holds after its repair. Another layer elsewhere, or a copy in another order or cell, is said and kept on the next click (FR-3.2). A component whose screen is gone counts as finished. The locks go only when no component has a fault, R-2 and R-3 included.

### FR-5: Switching on

- **FR-5.1** SRS-25 parts 3 and 4 are switched on together, and only if every acceptance criterion of §8 passes. Otherwise they stay off.

### Non-functional

- **NFR-1 Time.** The locks and the wait add at most 150 ms per component on the test file of SRS-25 part 3 (90 to 158 ms per component today). A placeholder until the spike.
- **NFR-2 Privacy.** Both locks stay in the user's file and browser. Nothing is sent anywhere.
- **NFR-3 Accessibility.** The question is announced to screen readers once, does not take the focus, and works with the keyboard alone.

### What this changes in SRS-25

FR-5.16 (record of one component, two buttons) is replaced by FR-1 to FR-3. In FR-5.4 and FR-5.8, the click on **Continue** after an interruption approves the list that the message shows, so a second approval is needed only if the design changed. SRS-25 is updated when this is built.

## 5. Spike on timing (T-9, part 6.10)

Asked by the product owner on 31 December 2026. Part 6.9 records what happens; this spike tries out answers. It runs in the test build, on test files only, and switches nothing on. It starts from the log of part 6.9.

**Questions**

1. How long after a move does Penpot need until nothing changes place any more, in a plain, a flex and a grid screen? Does it depend on a new file, on texts, or on how many components were moved just before?
2. Does `waitForLayoutUpdate()` end before that?
3. Which of these makes D-A go away?

| Try | What it does |
|---|---|
| **A** | As today, for comparison |
| **B** | Uses the result of the wait, and waits again if it ran out of time |
| **C** | Waits until two readings in a row, about 50 ms apart, are the same; at most 2 s |
| **D** | As C, and also before the place of the next component is read |
| **E** | As today, but repeats a failed check up to 3 times with short pauses |
| **F** (added) | Makes Penpot lay the grid out again after the move, in four ways: writes the cells again (`cells`), the tracks again (`track`), puts each child into its cell again (`seat`), changes the gap and back (`gap`) |
| **G** (added) | Another order: the copy first in a free cell (`copy-first`), or the original first moved to a free cell (`park`) |
| **Two steps** (added during the spike) | The original leaves, one layout, then the copy goes into the cell. No cells are written back |

4. If the plugin writes the position of the copy itself, does Penpot keep it in a flex and in a grid screen? Is it still there after a reload?
5. After a reload at each step, which lock is there, and is it enough to put the copy back?

**How.** Each try on 5 new test files with three components in one grid, and on 5 with the third component moved first. D-B and D-C 5 times each with the best try. Times are measured with nothing else running.

**Result.** A table of the numbers here, and the choice for FR-4.

| Outcome | Then |
|---|---|
| A try passes 5 of 5 in both orders | It is built; the fastest one if several pass |
| None passes | FR-1 to FR-3 are still built. A screen with a grid is left out of the plan, with the reason, if plain and flex screens pass. Otherwise moving stays off |

**Result, 31 December 2026: two steps is built (FR-4.6).** About 15 new test files, load 2 to 12.

| Try | 2 by 2 with a free cell, the orders that fail today | Other grids | Median per move |
|---|---|---|---|
| A, as today | 0 of 4 | 1 by 3 and 3 by 3 right; full 2 by 2 and spans fail | 152 ms |
| B0, C, D, E | 0 of 1 each. B was only run in an order that passes today; every wait said `ok`, so it is the same as A | - | 153 to 251 ms |
| F `cells`, `track`, `gap` | 0 of 2 each | a full grid fails | 228 to 241 ms |
| F `seat` | 2 of 2 | full and spans fail | 237 ms |
| G `copy-first`, `park` | 0 of 2 each | 3 by 3 fails too | 139, 153 ms |
| **Two steps** | **all 6 orders, on 5 of 5 new files** | **1 by 3, 3 by 3 with holes, 2 by 3 with spans, full: 5 of 5** | 210 ms, against 104 ms for one step by the same script |

Two steps passed 95 of 95 cases (285 moves): places of every child as before the run, originals inside the board. One undo per component gave the screen back exactly (2 files), and putting back in two steps was right in 8 of 8. It was a script in the test build, not the code of the product; part 6.11 has to prove that.

1. *How long?* Places are final after the first wait (median 55 to 58 ms in part 6.9), also with texts and flex rows that fill.
2. *Does the wait end too early?* Not in a normal move. After a page change it says `ok` although no layout ran.
3. *What cures D-A?* None of A to E. Two steps does. Today's code goes wrong in 4 of the 6 orders of a 2 by 2 grid.
4. *A position written by the plugin* is kept in plain, flex and grid, after a page change and a reload. It is not used: it hides that no layout ran, and the original stays outside.
5. *Is a lock enough?* Yes, with the ids of original, copy, board and screen, and the old box, parent, order and cell. After D-B (a grid, a flex and a plain screen, two files) and after D-C (once per kind) writing a value of the layout again brought the original and the copy back. In a grid moved by today's code the pushed neighbour stayed wrong; with two steps there is none.

The save of a lock took 86 to 167 ms in 10 of 10 rounds, so it is waited for once per run and not per component.

Limits: not tried are tracks with a fixed size or percent, gaps, grids inside grids, a page change exactly between the two steps, and a board without a layout. The first presets of the driver moved the components in an order that passes today, so the tries were compared on the orders that fail.

## 6. Decisions

| ID | Question | Proposal | State |
|---|---|---|---|
| D-0 | Lock in two places; stop and ask to continue or ignore; a spike on timing | As written | Decided by the product owner, 31 December 2026 |
| D-1 | The browser cannot store its lock | Start with the lock in the file | Open |
| D-2 | A lock is there, but the move was finished or never began | Remove it without a question | Open |
| D-3 | Texts of FR-3.6 | As written | Open |
| D-4 | A third choice, go back to the saved version | Yes, less prominent | Open |

Until the product owner decides otherwise, the build follows the proposals.

## 7. Formal verification

A Quint model, because this is a protocol with interruptions: `specs/quint/srs36_interrupted_moves.qnt`. One run over three components, with a reload at any step, a run that pauses with a component half moved (`pause`), a file that comes back as Penpot last saved it, a Continue that is refused or stopped before its repair, another layer moved beside a half moved component, the user moving its whole screen or changing a layer before it in a row, and the loss of either lock.

| Requirement | Invariant | Says | Broken by (guard off) |
|---|---|---|---|
| FR-1.1, FR-2.2, FR-3.1 | `never_silent` | With at most one lock lost, damage is on screen as a question, or the user chose Ignore | `G_BROWSER`, `G_FILE`, `G_LOOK` |
| FR-1.2 | `lock_first` | A change in a run has a lock behind it | none of its own |
| FR-1.4 | `cleared_when_checked` | The locks do not go while a component is unchecked | `G_CHECKED`, `G_REPAIR` |
| FR-2.3 | `no_false_alarm` | A move that finished or never began asks nothing | none of its own |
| FR-3.2 | `no_silent_accept` | Another layer is taken as it is only after the question has said that it moved | `G_SAID` |
| FR-3.1 | `no_second_move`, `question_keeps_lock` | No new move while the question waits, and the question comes back | `G_BLOCK` for the first; none of its own for the second |
| FR-4.7 (R-1) | `inside_when_done` | The move is not called done while a copy stands outside its screen | `G_REL` |
| FR-3.2, FR-4.7 (R-2) | `continue_ends` | With nothing changed by hand in between, the second click on Continue ends the question | `G_ROW` |
| FR-4.7 (R-4) | `hands_off` | Continue moves nothing back that the user moved | `G_HANDS` |

**Commands**

- `npm run test:formal:srs36` (part of `npm run test:all`): typecheck and `all_inv`, 20,000 random traces of 30 steps.
- `npm run test:formal:srs36:mutants`: each guard off must break its invariant (10 mutants), and 10 witnesses must be reached (a question about damage, Continue, Ignore, a lock removed without a question, a paused run, a Continue stopped before its repair, a moved layer accepted, Continue finished after the screen moved, after the row changed, and with a second click).

**Result, 1 January 2027 (part 6.14), Quint 0.33.0:** no violation found in 20,000 traces of 30 steps (seed `0xa7e85e4b5858138a`). Mutants: 0 problems; 10 of 10 broke their invariant and 10 of 10 witnesses were reached (seed `0x36`). A bounded random check is evidence, not proof. The model does not show that the code does the same: AC-1 asks for a test that follows it on the real code, `src/stores/__tests__/moveLock.model.test.js` (seeded walks on flex, grid and plain screens and rows that close up, with a screen moved or a layer before widened or deleted; 300 by default, 3,000 run with `MODEL_RUNS=3000`). `src/stores/__tests__/moveLock.endings.test.js` (FR-1.1, FR-1.4, FR-1.5, FR-2.3, FR-3.2, FR-4.7) tries the ways a run or a repair can end against each unit state, each lost lock and each fault: a missing or extra copy, a shifted layer, another number of tracks, a misplaced copy, a copy in another cell or pushed by its layout, two faults at once, an original outside its board, or a screen that cannot be read. It also checks where the copy stands after Continue. A moved layer is tried there too (FR-3.2), and what one undo takes back is tried in `moveLock.undo.test.js` (FR-1.5); these tests run on the fake Penpot.

**Run again on the final code of part 6.14, with part 6.1 merged:** the two commands above as stated; the walks of `moveLock.model.test.js` 9 of 9 with 300 seeds and 9 of 9 with `MODEL_RUNS=3000`; `dsMove.model.test.js` 12 of 12; `relocationSwitch.test.js` and `seedNotInBundle.test.js` 12 passed, 1 skipped. The walks do not find D-G and D-H (§10).

**Not covered by the model**

- FR-1.3, FR-1.5, FR-2.4: the content of the lock, the list of ended runs and the age of a lock. AC-2, AC-3.
- FR-3.2: that Continue really puts the copy back. The model assumes it. AC-6, in Penpot.
- FR-3.4 to FR-3.6: version, clicks and texts. AC-4, AC-5.
- FR-4.7: the geometry (0.5 px, size and rotation of a parent, R-3), and that a layout value written again makes Penpot lay out. Unit tests on the fake Penpot; Penpot itself in the rows of AC-6.
- FR-4 and NFR-1: Penpot's layout and time. T-9 and AC-6. The spike added no formal check: the fake Penpot of the tests has no real places in a grid.
- FR-5, NFR-2, NFR-3. AC-5, AC-7, AC-8.
- The loss of both locks at once: then nothing can be said, and only the saved version helps.

## 8. Acceptance criteria

- **AC-1 (formal)** The commands of §7 pass, and a model test follows the lock, the reload and the question on the real store and handlers with random walks. Covers FR-1.1, FR-1.2, FR-1.4, FR-2.2, FR-2.3, FR-3.1.
- **AC-2** Unit tests: the content of the lock; no names in it; a full browser storage; a lock that cannot be read; two locks that differ; an old lock brought back by undo. Covers FR-1.2, FR-1.3, FR-1.5, FR-2.2.
- **AC-3** Unit tests: a lock of another session, younger and older than 2 minutes. Covers FR-2.4.
- **AC-4** Unit tests: Continue, Ignore and Go back, each with and without something missing; a component changed since the approval; a chat message, an agent and a script cannot answer; each change by hand of FR-4.7. Covers FR-3.2 to FR-3.5, FR-4.7.
- **AC-5 (in Penpot)** The question with the keyboard alone, its announcement, and its texts in both places. Covers FR-3.1, FR-3.6, NFR-3.
- **AC-6 (in Penpot)** Each on a new test file, 5 of 5: three and more components out of one grid, in every order, also a full grid, a grid with holes and one with spans; another page opened during a move; the tab reloaded during a move, then Continue; the same, then Ignore. After Continue the screens measure the same as before the move, to 0.5 px, and `validate()` finds nothing new. And with each change by hand of FR-4.7 made between the interruption and Continue: the copy measures the same inside its screen as the original did, and nothing the user changed has moved. Covers FR-1 to FR-4.
- **AC-7** The time per component, on the test file of SRS-25 part 3, against NFR-1.
- **AC-8** What was open in SRS-25 for moving on one page: AC-12 and AC-13 pass in Penpot. Covers FR-5.1.
- **AC-9** The spike of §5 is run and its result is written there before FR-4 is built. Pass, 31 December 2026.

## 9. Order of work

1. Part 6.9: the diagnosis (SRS-25 §7.3).
2. Part 6.10: the spike (§5).
3. Part 6.11: FR-1 to FR-4, the test in Penpot, and FR-5 if everything passes.

## 10. Results

**In develop (1 January 2027).** Moving components is off in develop: waits for the product owner's decision, because of two new faults (SRS-37 §3, numbers 36 and 37): after an interruption, Continue deletes a copy whose text or colour the user edited, without saying so (FR-4.7; not repaired), and undo pressed three times or more after Continue can leave a component missing without a question (FR-1.5; repaired on the branch of part 6.15). Faults D-G and D-H below are not repaired: after an interrupted move and a change by hand on a screen without layout, Continue can put a copy in a wrong place (screen turned) or ask without end (copy resized; Ignore ends it). Part 6.15 narrows it.

### Part 6.14 (1 January 2027): repair of D-E and D-F

**Cause of both.** The lock kept places on the page, and the question and the repair each had their own rule for "in its place". Now places are kept inside the parent (lock version 3) and one rule, `verdictsOf` in `src/utils/moveLock.js`, makes the question and checks the repair (FR-4.7). A lock of version 2 is no lock: it is cleared without a question. Moving was never switched on, so no user has one; a half-moved test file of part 6.10 or 6.11 loses its question.

**Result: not passed, moving stays off.** Checked on the fake Penpot only. The cases of D-E and D-F that were reproduced before are repaired, and about 150 cases of changes by hand were tried. Two big faults are left. Both need an interrupted move, a screen without a layout, and a change by hand before Continue.

| Fault | What happens | Where |
|---|---|---|
| **D-G** | The user turns the screen (for example a phone screen by 90 degrees), then clicks Continue. The copy turned with its screen and is right, but Continue writes it to its unturned place, and after the second click says done. Seen in Penpot (1 January 2027, a board of 390 x 844 turned 90 and 15 degrees): `width` and `height` stay unturned, but `x, y` of the board and its layers become the top left of the turned bounds, so a layer's distance from the corner changes with every turn. Only the centre, turned back around the centre of the board, gives the place in the board. Continue itself was not run on a turned screen in Penpot | `copyFault` (`u.in && !copy.in`) in `src/utils/moveLock.js` |
| **D-H** | The size of the copy differs: the user resized it, edited the original and the copy followed, or the copy is missing and the original was resized. Continue says "is not in its place" and never finishes. Ignore gets out and nothing is damaged | `copyFault` compares the size, `settleByHand` in `src/plugin/moveHandlers.js` writes only the place |

Smaller, also open: in a plain screen "another order" hides that the copy lies outside (two changes by hand); a deleted screen whose original lies outside its board asks until the original is dragged into the board; a missing copy in a row can come back in another order when a layer was added or deleted too; `mend` can miss a copy when the file's lock and the copy's id are lost and the browser storage was full (from reading). The random walk checks only that a copy is inside its screen and never turns or resizes anything, so it does not find D-G and D-H.

**For a decision:** leave moving off; or promise less, so that a screen changed by hand after the interruption is not repaired, and the plugin names the unfinished component and offers Go back or Ignore; or one more repair. Not run in Penpot: AC-5 to AC-8 on the build of this part.

**Limits that stay**

1. A copy placed by Penpot is trusted after one layout on its open page with a wait that did not time out: no position is compared.
2. After the user resized or rotated a screen without a layout, a missing copy is placed at the kept distance from the top left corner. For a rotated screen that is inside but not where the original stood.
3. In a group whose top left layer was the component and whose copy is missing, the copy can land off by the amount the group shrank. Moving the top left layer of a group by hand makes all its layers read as moved. A missing copy outside a grid was never seen.
4. The user moves every layer inside a screen by hand: the copy of a component in progress is set back to its kept distance; the other layers are said and kept.
5. An extra copy that no lock names, another number of rows or columns, a copy resized by hand in a screen without layout, and a screen deleted after its original came to lie outside its board still keep the question until the user acts or chooses Ignore.
6. What somebody moves in the 0.1 to 0.2 s between a write and its check (FR-4.2) is unchanged: the engine still compares places of that moment.
7. The browser's lock keeps the place read at the start of the run. It counts only when the file's lock is lost and the component was moved by hand between the start and its own move.
8. A component itself that was moved by hand inside its screen before its own move is said as a moved layer; after the click that keeps it, the run leaves it out as changed since the plan (a layout screen moves it).

**Before switching on:** with the switch on and part 6.1 merged, the unminified test bundles are over their limits: 752,753 of 737,280 characters (15,473 over) and 672,370 of 655,360 (17,010 over). This part added 2,316 to each. The product owner approved those limits, so a higher one is the product owner's decision. The shipped `plugin.js` is 398,724 of 409,600 bytes with the switch on, and 378,976 with it off, as built now.

### Part 6.11 (1 January 2027)

Code: `src/utils/moveLock.js`, `src/utils/moveLockStorage.js`, `src/plugin/moveLockFile.js`, `src/plugin/moveLayout.js`, `src/plugin/moveKind.js`, `src/plugin/moveHandlers.js`, `src/stores/dsMoveStore.js`, `src/components/Chat/Footer/MoveNotice.jsx`. While `src/utils/relocationSwitch.js` is off, the plugin for users holds none of it (`src/plugin/moveOff.js` takes its place).

**Why it was switched off.** Both faults need an interrupted move *and* a change by hand in the same screen before Continue. Both were found in review and then seen in Penpot.

| Fault | What happens | Direction for a repair |
|---|---|---|
| **D-E** | The user moves the whole screen, then clicks Continue. The copy is put back at its old place on the page, outside the screen. A second click accepts that as the user's wish, removes both locks and says nothing more | Keep places relative to the parent. Never move a copy that stands right in its parent |
| **D-F** | In a flex screen, the user changes a layer before the component, and the row pushes the copy along, as it should. Continue then always says "is not in its place" and never finishes. Ignore gets out and nothing is damaged | Judge the copy in a flex or grid layout by its order or cell, not by its place on the page |

Smaller, also open: the question names one layer, but Continue accepts all that stand elsewhere; `moveLock.endings.test.js` does not try `misplaced`, `outside` and two faults at once; the count in the last message can be one too low when the user changed a layer; the check that the bundle for users holds no move code misses a part of it.

**Before switching on:** with the switch on, the unminified test bundles are over their limits (738,346 of 737,280 characters, and 657,965 of 655,360). The product owner approved that limit, so a higher one is the product owner's decision. The shipped `plugin.js` would be about 391,000 of 409,600 bytes.

**Results.** Penpot 2.20 in Chrome, test build of 8e10013, screens of the laptop off (the page drew at 96 to 101 pictures per second). Half-saved states were made with a pause of 8 s between the steps and a reload after 5 s; at normal speed a reload left nothing half saved in 6 tries.

| AC | Result |
|---|---|
| AC-1 | Pass: §7 |
| AC-2, AC-3, AC-4 | Pass in unit tests |
| AC-5 | Pass: by keyboard alone at 320 px; the question is shown once in the chat, on the start page, over Settings, over the history and in the Design system view |
| AC-6 | **Fail.** Every order out of a grid, full, with holes and with spans, and flex and plain screens: 120 of 120 cases in 4 files (a fifth file was not finished). Page change 5 of 5, reload then Continue 5 of 5, reload then Ignore 5 of 5, each with nothing changed by hand. With a layer moved by hand before Continue: grid 2 of 2 and plain 1 of 1 finish, flex 0 of 3 (D-F). With the whole screen moved: 0 of 1 (D-E) |
| AC-7 | Not measured against the file of SRS-25 part 3. Median per component, with other tests running: 164 to 281 ms |
| AC-8 | Not run again: the part stays off |
| AC-9 | Pass (part 6.10) |

One undo takes back one component (3 of 3 runs); one step before the run and one after it change nothing that can be seen.

Not tested: a second tab, a full browser storage during a whole run, a second account, real mouse clicks on the buttons of the question.
