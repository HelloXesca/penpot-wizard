# SRS-36: A move of components that survives an interruption

**Document ID:** SRS-36
**Title:** Double lock, question after an interruption, and a check that waits for Penpot
**Version:** 0.2
**Status:** For review. Formal model written and checked (§7). The product owner asked for the double lock, the question and the spike on 31 December 2026; the details marked as proposals (§6) are open. The spike of §5 is run (part 6.10) and its result is written there; version 0.2 corrects what §1, FR-4 and §5 presumed about D-A. The repair is not built
**Last updated:** 2026-12-31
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
- **FR-1.3 What it holds.** The id of the run and of the saved version, the session, the time of the last step, the home board, and for each approved component: its id, its screen, its place there (parent, order, position, size and grid cell), the id of its copy, and its state: to do, being moved, or checked. No names of people, files or components. Names in messages are read from the design.
- **FR-1.4 When it goes.** Both locks are removed together, and only when no component of the run is unchecked: at the end, after **Stop**, or after a failure that was put back.
- **FR-1.5 Undo.** Undo can bring an old lock back into the file. The browser remembers the ids of the last 20 runs that ended. A lock of such a run is removed without a question.

### FR-2: Finding a lock

- **FR-2.1 When.** The plugin looks for both locks when it opens, when another file opens, when a run ends early, and before a new plan.
- **FR-2.2 The design decides.** The locks only say where to look. For each component of the lock the plugin reads the design: is the original in the home and inside the visible board, and is the copy in its screen, in its place? If the two locks differ, the newer run counts, and the design decides the state of each component.
- **FR-2.3 No question without a reason (proposal, D-2).** If every component was moved and is in its place, or none was moved, both locks are removed and nothing is shown. A component that the user has deleted or moved since then counts as finished.
- **FR-2.4 A move that is still running.** If the lock belongs to another session and its last step is less than 2 minutes old (a placeholder, as in SRS-25 FR-5.16), the plugin says that someone else is moving components. It does not offer to continue.

### FR-3: The question

- **FR-3.1 Stop and ask.** If a move was interrupted, no new plan and no new move starts until the user answers. The message is in the Diagnosis panel and above the message box. The chat can be used. Closing the message keeps the locks, and it returns the next time.
- **FR-3.2 Continue.** The plugin first saves a version. Then it sets the interrupted component right: a missing copy is placed again in the place that the lock holds, and an original outside the visible board is placed inside. Then it moves the rest. The click approves the list in the message. If a component has changed since the first approval, it is left out and named, or, if nothing else is left, a new plan is made.
- **FR-3.3 Ignore.** Changes nothing in the design and removes both locks. If something is missing, the message has said what before the click.
- **FR-3.4 Go back.** A third, less prominent choice restores the version from before the move. It asks first, with the text of SRS-25: "This also removes every change made since then, by anyone."
- **FR-3.5 Only a click.** A chat message, an agent or a script never answers the question (SRS-25 FR-5.4).
- **FR-3.6 Texts (proposal, D-3).**

| Moment | Text |
|---|---|
| Interrupted, something missing | "A move was interrupted. 4 of 10 components were moved. The button in Login is missing from its screen." **Continue**, **Ignore**, **Go back to the version from before** |
| Interrupted, nothing missing | "A move was interrupted. 4 of 10 components were moved. Nothing is missing." The same buttons |
| Under Ignore, if something is missing | "The button stays missing in Login." |
| After Continue | "10 of 10 components moved. The button in Login is back." |
| Running elsewhere | "Someone else is moving components in this file. Wait until they finish." |

### FR-4: Everything in its place

Decided by the spike (§5).

- **FR-4.1 The wait counts.** The result of the wait for Penpot's layout is used. A wait that ran out of time is not taken for a finished layout. A wait that answers `ok` proves nothing by itself: after a page change it says so although no layout ran. The places decide (FR-4.3).
- **FR-4.2 Settled first.** The places of all components of the run and of the other layers of their screens are read once, at rest, before the first move, and kept in the lock. A component that no longer stands there before its own move is not taken as it is.
- **FR-4.3 What is checked.** After each component: the original lies inside the visible home board; the copy is in its screen, in its place, to 0.5 px; all other layers of the screen stand where they stood before the run, to 0.5 px, also the ones that are moved later in the run; and the grid has as many rows and columns as before. The places are compared, not only the cells.
- **FR-4.4 Wrong.** If the check fails after the wait and the tries that the spike allows, the component is put back, and the run stops, as in SRS-25 FR-5.7.
- **FR-4.5 Leaving the page.** If the user opens another page during a move, the component in progress is checked when its page is open again. Until then its lock stays. If something is not in its place, the plugin makes Penpot lay out the board and the screen again, by writing a value of their layout that is already there, waits and checks again.
- **FR-4.6 Two steps in a grid.** When a component leaves a grid, Penpot lays the grid out once before the copy is put in the cell. Putting a component back works the same way: the copy goes, one layout, the original returns. The cells of the other layers are not written back. Both steps are one undo step. For about 0.1 s the screen has a hole, and the lock covers it (FR-1.3, FR-3.2). This replaces "with no wait between them" of SRS-25 FR-5.5 for grids.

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

**Result, 1 January 2027, Quint 0.33.0:** no violation found in 20,000 traces of 30 steps (seed `0xbdf9aeb055311cc4`). Mutants: 0 problems; 5 of 5 broke their invariant and 5 of 5 witnesses were reached (seed `0x36`). A bounded random check is evidence, not proof. The model does not show that the code does the same: AC-1 asks for a test that follows it on the real code, `src/stores/__tests__/moveLock.model.test.js` (seeded walks, 300 by default, 3,000 run with `MODEL_RUNS=3000`, no failure).

**Not covered by the model**

- FR-1.3, FR-1.5, FR-2.4: the content of the lock, the list of ended runs and the age of a lock. AC-2, AC-3.
- FR-3.2: that Continue really puts the copy back. The model assumes it. AC-6, in Penpot.
- FR-3.4 to FR-3.6: version, clicks and texts. AC-4, AC-5.
- FR-4 and NFR-1: Penpot's layout and time. T-9 and AC-6. The spike added no formal check: the fake Penpot of the tests has no real places in a grid.
- FR-5, NFR-2, NFR-3. AC-5, AC-7, AC-8.
- The loss of both locks at once: then nothing can be said, and only the saved version helps.

## 8. Acceptance criteria

- **AC-1 (formal)** The commands of §7 pass, and a model test follows the lock, the reload and the question on the real store and handlers with random walks. Covers FR-1.1, FR-1.2, FR-1.4, FR-2.2, FR-2.3, FR-3.1.
- **AC-2** Unit tests: the content of the lock; no names in it; a full browser storage; a lock that cannot be read; two locks that differ; an old lock brought back by undo. Covers FR-1.2, FR-1.3, FR-1.5, FR-2.2.
- **AC-3** Unit tests: a lock of another session, younger and older than 2 minutes. Covers FR-2.4.
- **AC-4** Unit tests: Continue, Ignore and Go back, each with and without something missing; a component changed since the approval; a chat message, an agent and a script cannot answer. Covers FR-3.2 to FR-3.5.
- **AC-5 (in Penpot)** The question with the keyboard alone, its announcement, and its texts in both places. Covers FR-3.1, FR-3.6, NFR-3.
- **AC-6 (in Penpot)** Each on a new test file, 5 of 5: three and more components out of one grid, in every order, also a full grid, a grid with holes and one with spans; another page opened during a move; the tab reloaded during a move, then Continue; the same, then Ignore. After Continue the screens measure the same as before the move, to 0.5 px, and `validate()` finds nothing new. Covers FR-1 to FR-4.
- **AC-7** The time per component, on the test file of SRS-25 part 3, against NFR-1.
- **AC-8** What was open in SRS-25 for moving on one page: AC-12 and AC-13 pass in Penpot. Covers FR-5.1.
- **AC-9** The spike of §5 is run and its result is written there before FR-4 is built. Pass, 31 December 2026.

## 9. Order of work

1. Part 6.9: the diagnosis (SRS-25 §7.3).
2. Part 6.10: the spike (§5).
3. Part 6.11: FR-1 to FR-4, the test in Penpot, and FR-5 if everything passes.
