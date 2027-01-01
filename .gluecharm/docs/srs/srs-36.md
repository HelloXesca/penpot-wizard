# SRS-36: A move of components that survives an interruption

**Document ID:** SRS-36
**Title:** Double lock, question after an interruption, and a check that waits for Penpot
**Version:** 0.5
**Status:** Built with the smaller promise of part 6.15 and the repair of fault B1 (part 6.15b), and **off in develop** (SRS-37 §3, numbers 36 and 37, until reviewed and tried in Penpot). A screen or a copy that was changed by hand after an interruption is not repaired (FR-4.7). Formal model checked (§7), unit tests and the seeded walk pass; 6.15b is not yet reviewed and not tried in Penpot (§10)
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
- **FR-1.3 What it holds** (lock version 5). The id of the run and of the saved version, the session, the time of the last step, the home board, and for each approved component: its id, its screen, its place there (parent, order, the distance from the corner of its parent, size, rotation and grid cell), the id of its copy, its state (to do, being moved, or checked) and, if a repair did not pass its check, that mark. With them, for each parent, read at rest just before each component's own move: its place on the page, size, rotation and flip; its layout (direction, wrap, alignment, gaps, paddings, sizing and grid tracks); and every layer in it, in order, with distances from its corner, size and rotation. No names of people, files or components. Names in messages are read from the design. For each component also one number made of everything inside it, read before the first change; no name and no word (NFR-2). A lock of an older version is not read: the plugin says once that a move was interrupted by an older version, and clears it.
- **FR-1.4 When it goes.** Both locks are removed together, and only when no component of the run is unchecked: at the end, after **Stop**, or after a failure that was put back.
- **FR-1.5 Undo.** Undo can bring an old lock back into the file. The browser remembers the ids of the last 20 runs that ended. The design is judged first: a lock of such a run is removed without a question only when no component of it is changed or has something left to do. So an undo that brings a half state back asks.

### FR-2: Finding a lock

- **FR-2.1 When.** The plugin looks for both locks when it opens, when another file opens, when a run ends early, and before a new plan.
- **FR-2.2 The design decides.** The locks only say where to look. For each component of the lock the plugin reads the design and gives one of four verdicts. **gone**: the original or its screen is gone, it is no longer that component, or somebody moved it elsewhere. **finished**: it is moved and all is in its place. **untouched**: its screen is as the plugin left it, with at most these things left to do: a missing copy, a copy beside the original, an original outside its board, or a copy that its layout has not placed yet. **changed**: the screen is not as the plugin left it (to 0.5 px and 0.5 degrees), or the plugin cannot tell. If the two locks differ, the newer run counts, and the design decides. Before a screen is first called changed after opening, it is read again after 1 s. A copy of the run of an unfinished component whose content is not the original's (FR-4.7) is **changed**.
- **FR-2.3 No question without a reason (proposal, D-2).** If every component was moved and is in its place, or none was moved, both locks are removed and nothing is shown. A component that the user has deleted or moved since then is gone and counts as finished. So does one whose screen was deleted.
- **FR-2.4 A move that is still running.** If the lock belongs to another session and its last step is less than 2 minutes old (a placeholder, as in SRS-25 FR-5.16), the plugin says that someone else is moving components. It does not offer to continue.

### FR-3: The question

- **FR-3.1 Stop and ask.** If a move was interrupted, no new plan and no new move starts until the user answers. The message is in the Diagnosis panel and above the message box; on the start page, which has no message box, it stands in its place, and on a bar on top of Settings and the conversation history, which cover the page. It is on screen once, with one Continue and one way back. The chat can be used. Closing the message keeps the locks, and it returns the next time.
- **FR-3.2 Continue.** Offered only when no unfinished component's screen is changed. The plugin first saves a version. Then it sets each unfinished component right: it removes the copy it left beside the original, places a missing copy in the kept place, brings the original inside its home, or writes a layout value that is already there. It never writes the place of a copy that exists, another layer, the screen, a cell or an order. Then it checks by the same verdict and moves the rest. The check is tried once: a component that does not pass it is marked in the lock, counts as changed from then on, and Continue is not offered again for it. The click approves the list in the message. If a component has changed since the first approval, it is left out and named, or, if nothing else is left, a new plan is made. Continue asks again, without writing, when the words or the buttons of the message have changed. It is not offered while the copy of an unfinished component was edited, also when that copy would stay. A finished component that was edited later does not hold the others. Every copy is compared with its original again in the statement before it is removed.
- **FR-3.3 Ignore.** Always offered. Changes nothing in the design and removes both locks. What stays is said before the click, and a missing copy is said once more afterwards. After that the plugin does not remember it.
- **FR-3.4 Go back.** Two kinds, never both.
  - While no screen of the run differs from what the plugin left, no component of the run was deleted, no moved one was moved on or resized, no copy of the run was edited and every original holds what it held, **Go back to the version from before** restores the saved version. It asks first, with the text of SRS-25, and then **once more**, because the plugin cannot see what was changed elsewhere in the file since the move stopped.
  - When a screen of the run differs, the version is not offered: it would take the user's change back. **Go back** then puts only the unfinished components back into their screens and removes their copies, one undo step each. It is offered only where the place is certain for every one of them: not marked; no copy but the one the lock names; the original has the kept size and rotation; the screen has the kept size, rotation, flip and layout (it may have moved); the other layers are the same, in the same order (they may have moved or changed size, not in a grid); a copy that is there has the kept order or cell and, without a layout, the kept place. After writing, the plugin checks the original's order, cell and size (without a layout also its place and that no other layer moved) and `validate()`. A check that fails says so and marks the component; it never says done.
  - When the version is not offered and nothing is unfinished, the message says that something was changed since the move stopped, and points to Penpot's history.
  - Go back is not offered where the copy it would remove was edited, and `MOVE_BACK` after a rollback keeps such a copy and says so. A restore that is offered after a run is judged again at the click while a lock is open.
  - Where neither is offered, the message says why and points to Penpot's history.
- **FR-3.5 Only a click.** A chat message, an agent or a script never answers the question (SRS-25 FR-5.4).
- **FR-3.6 Texts (proposal, D-3).** Each button is described by its line. When Continue goes away while it has the focus, the focus goes to the first button left.

| Moment | Text |
|---|---|
| Head | "A move was interrupted. 4 of 10 components were moved." with "Nothing is missing." or one line for each component, three at most |
| Unchanged screen | "The button in Login is missing from its screen." "Login has an extra copy of the button." "The button lies outside its board." |
| Changed, copy missing | "The button is missing from Login. Login is not as the plugin left it, so the plugin does not repair it." |
| Changed, copy there | "The button was moved, but Login is not as the plugin left it, so the plugin could not check it." |
| Changed, extra copy | "Login has an extra copy of the button, and is not as the plugin left it." |
| Continue did not pass its check | "Continue could not finish the button in Login." and then the line of its state |
| Under Go back | "Go back puts the button back into Login and removes its copy. Nothing else changes." |
| Go back did not pass its check | "The button is in Login again, but the plugin can't confirm its place. Check it. Undo takes this step back." |
| No Go back | "The plugin can't put it back safely. The version from before the move is in Penpot's history. Restoring it there also removes every change made since then." |
| Under Ignore | "Ignore changes nothing: the button stays missing in Login. Its original is in Components." / "... the extra copy of the button stays in Login." / "... the button stays moved and unchecked." |
| Second question of the version | "The plugin can't see text or colour changes on these screens, or changes elsewhere in the file, since the move stopped. Those changes are removed too." |
| After Continue | "10 of 10 components moved. The button in Login is back." |
| After Go back | "The button in Login is back. 4 of 10 components stay moved." |
| Running elsewhere | "Someone else is moving components in this file. Wait until they finish." |

### FR-4: Everything in its place

Decided by the spike (§5).

- **FR-4.1 The wait counts.** The result of the wait for Penpot's layout is used. A wait that ran out of time is not taken for a finished layout. A wait that answers `ok` proves nothing by itself: after a page change it says so although no layout ran. The places decide (FR-4.3).
- **FR-4.2 Settled first.** The places of all components of the run and of the other layers of their screens are read at rest before the first move, and again, with the place of the component itself, just before each component's own move, and kept in the lock. A component that a layout places is not left out because its row moved it. A component that was in progress and is found whole when its run is continued counts as checked, and one that has not left its screen as to do, so that places are read again. While a component of the same screen is still in progress, they are not read again. So what the user or a colleague moves between two moves is accepted, and what the plugin's own writes move is not. Known limit: what somebody else moves in the 0.1 to 0.2 s between a write and its check, or beside a component that is still in progress, cannot be told from the plugin's own shift. The run then stops and asks, without Continue (FR-4.7).
- **FR-4.3 What is checked.** After each component: the original lies inside the visible home board; the copy is in its screen, in its place, to 0.5 px, measured inside the parent; all other layers of the screen stand where they stood just before that component's move (FR-4.2), to 0.5 px, also the ones that are moved later in the run; and the grid has as many rows and columns as before. The places are compared, not only the cells. When a variant set (which leaves no copy) has left a flex or grid layout, its neighbours close up by themselves: in that layout only the rows and columns are checked.
- **FR-4.4 Wrong.** If the check fails after the wait and the tries that the spike allows, the component is put back, and the run stops, as in SRS-25 FR-5.7.
- **FR-4.5 Leaving the page.** If the user opens another page during a move, the component in progress is checked when its page is open again. Until then its lock stays. If something is not in its place, the plugin makes Penpot lay out the board and the screen again, by writing a value of their layout that is already there, waits and checks again.
- **FR-4.6 Two steps in a grid.** When a component leaves a grid, Penpot lays the grid out once before the copy is put in the cell. Putting a component back works the same way: the copy goes, one layout, the original returns. The cells of the other layers are not written back. Both steps are one undo step. For about 0.1 s the screen has a hole, and the lock covers it (FR-1.3, FR-3.2). This replaces "with no wait between them" of SRS-25 FR-5.5 for grids.

- **FR-4.7 Changes by hand** (between the interruption and the answer). A screen changed by hand is not repaired.
  - **One rule.** The verdict of FR-2.2 makes the question, decides whether Continue may write and checks what was written. A changed component is written by nothing but Go back (FR-3.4).
  - **Content counts.** The plugin compares what is inside a copy with what is inside its original, layer by layer: type, name, words, text style, fills and their library links, strokes, shadows, blur, exports, hidden, flips, rotation, radius, clip, tokens, opacity, blend mode, constraints, the place and size inside, how it sits in a layout or a cell, the layout of a board inside and interactions, each by named values. Which component a nested layer is, and whether it is a copy, are not compared: an original and its copy answer differently. Of the top layer its name, place, rotation, constraints and cell belong to where it stands and are not compared. Not sure counts as edited: a text with two styles, an original that cannot be read, or an error. The plugin never removes or overwrites what it cannot prove equal.
  - **Strict.** Not sure counts as changed. It does not matter who changed it: the user, a colleague, an undo or Penpot. So a screen that moved, turned, resized or flipped, a changed layout, a layer moved, resized, turned, added, deleted or put in another order, and a copy or original that was resized all count.
  - **Not the user's doing.** Only two places can be stale after a reload or a page change: the original's place in its home, and the copy's place in a flex or grid layout. They are not held against the user before a layout has run; after it everything is compared.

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
| D-5 | After an interruption, a screen changed by hand is not repaired; the plugin names the component and offers Go back or Ignore; Continue stays without changes by hand; not sure counts as changed; Go back never undoes the user's changes and never says done when it isn't | As written | Decided by the product owner, 1 January 2027 |
| D-6 | Go back after a change | Put only the unfinished component back, only where its place is certain. One line (`PUT_BACK` in `src/utils/moveLock.js`) leaves it out: then only Ignore, with the reason | Decided, 1 January 2027 |
| D-7 | Restore the version on an unchanged screen | Only while no screen of the run differs; asked twice, with a warning about changes elsewhere | Decided, 1 January 2027 |
| D-8 | Texts of part 6.15, limits L-1 to L-4, and a lock of an ended run that undo brings back asks when the design is half done | As proposed | Decided, 1 January 2027 |

Until the product owner decides otherwise, the build follows the proposals.

## 7. Formal verification

A Quint model, because this is a protocol with interruptions: `specs/quint/srs36_interrupted_moves.qnt`. One run over three components, with a reload at any step, a run that pauses with a component half moved, a file that comes back as Penpot last saved it, a change by hand of the half moved component's screen (which may leave its place certain or not) or of another screen of the run, a Continue or a Go back that is refused, stopped or does not pass its check, and the loss of either lock.

| Requirement | Invariant | Says | Broken by (guard off) |
|---|---|---|---|
| FR-1.1, FR-2.2, FR-3.1 | `never_silent` | With at most one lock lost, damage is on screen as a question, or the user chose Ignore | `G_BROWSER`, `G_FILE`, `G_LOOK` |
| FR-1.2 | `lock_first` | A change in a run has a lock behind it | none of its own |
| FR-1.4 | `cleared_when_checked` | The locks do not go while a component is unchecked | `G_CHECKED`, `G_REPAIR` |
| FR-2.3 | `no_false_alarm` | A move that finished or never began asks nothing | none of its own |
| FR-3.1 | `no_second_move`, `question_keeps_lock` | No new move while the question waits, and the question comes back | `G_BLOCK` for the first; none of its own for the second |
| FR-4.7 | `hands_off_changed` | Continue never writes on a screen that is not as the plugin left it | `G_STRICT` |
| FR-3.2, FR-3.4 | `never_done_wrong` | Never done while a component is unfinished | `G_VERIFY` |
| FR-3.2, FR-3.4, FR-4.7 | `no_work_lost` | Nothing changed by hand is removed or overwritten, on a screen of the run or inside a copy or an original | `G_SAFEBACK`, `G_ELSEWHERE`, `G_INSIDE` |
| FR-3.3 | `way_out` | A question always has an answer on offer | `G_WAYOUT` |
| FR-3.2 | `continue_ends` | Continue is not offered twice for a repair that failed | `G_ONCE` |

**Commands**

- `npm run test:formal:srs36` (part of `npm run test:all`): typecheck and `all_inv`, 20,000 random traces of 30 steps.
- `npm run test:formal:srs36:mutants`: each guard off must break its invariant (13 mutants), and 12 witnesses must be reached (a question about damage, Continue, Ignore, a lock removed without a question, a paused run, a Continue stopped before its repair, a question without Continue, Go back after a change, a question with only Ignore, the version restored, a Continue that failed, a question because a copy was edited).

**Result, 1 January 2027 (parts 6.15 and 6.15b), Quint 0.33.0:** typecheck passes; no violation found in 20,000 traces of 30 steps (seed `0x4276646ea4522a42`). Mutants: 0 problems; 13 of 13 broke their invariant and 12 of 12 witnesses were reached (seed `0x36`). A bounded random check is evidence, not proof.

The model does not show that the code does the same: AC-1 asks for a test that follows it on the real code, `src/stores/__tests__/moveLock.model.test.js` (seeded walks on flex, grid and plain screens and rows that close up, with screens moved, turned and resized, layers widened, deleted and added, and copies and originals resized; Go back where it is offered). 300 seeds by default: 10 of 10 pass; once with `MODEL_RUNS=3000` (the invariants walk): pass. `moveLock.endings.test.js` tries the ways a run or a repair can end against each unit state, each lost lock and each fault, and what the question then offers; `moveLock.undo.test.js` what undo takes back. These run on the fake Penpot.

**Not covered by the model**

- FR-1.3, FR-1.5, FR-2.4: the content of the lock, the list of ended runs and the age of a lock. AC-2, AC-3.
- FR-2.2, FR-4.7: that the fingerprint sees every change, and the geometry. Unit tests, the walk, and Penpot in the rows of AC-6.
- FR-3.2, FR-3.4: that Continue and Go back land where the check expects. Unit tests on the fake Penpot; Penpot in AC-6.
- FR-4.7: which values of a layer are compared, and what Penpot reports of them for an untouched copy. Unit tests on the fake Penpot; Penpot in the step before the switch.
- FR-3.4: a change elsewhere in the file, outside the screens of the run, before the version is restored. It is warned of.
- FR-3.5, FR-3.6: clicks and texts. AC-4, AC-5.
- FR-4 and NFR-1: Penpot's layout and time. T-9 and AC-6. The fake Penpot of the tests has no real places in a grid, and it does not turn a board as Penpot does.
- FR-5, NFR-2, NFR-3. AC-5, AC-7, AC-8.
- The loss of both locks at once: then nothing can be said, and only the saved version helps.

## 8. Acceptance criteria

- **AC-1 (formal)** The commands of §7 pass, and a model test follows the lock, the reload and the question on the real store and handlers with random walks. Covers FR-1.1, FR-1.2, FR-1.4, FR-2.2, FR-2.3, FR-3.1.
- **AC-2** Unit tests: the content of the lock; no names in it; a full browser storage; a lock that cannot be read; two locks that differ; an old lock brought back by undo. Covers FR-1.2, FR-1.3, FR-1.5, FR-2.2.
- **AC-3** Unit tests: a lock of another session, younger and older than 2 minutes. Covers FR-2.4.
- **AC-4** Unit tests: Continue, Ignore and Go back, each with and without something missing; a component changed since the approval; a chat message, an agent and a script cannot answer; each change by hand of FR-4.7, which gives no Continue, then Go back and Ignore each. Covers FR-3.2 to FR-3.5, FR-4.7.
- **AC-5 (in Penpot)** The question with the keyboard alone, its announcement, and its texts in both places. Covers FR-3.1, FR-3.6, NFR-3.
- **AC-6 (in Penpot)** Each on a new test file, 5 of 5: three and more components out of one grid, in every order, also a full grid, a grid with holes and one with spans; another page opened during a move; the tab reloaded during a move, then Continue; the same, then Ignore. After Continue the screens measure the same as before the move, to 0.5 px, and `validate()` finds nothing new. And with one change by hand between the interruption and the answer (the screen moved, turned, resized, flipped or moved into a board; a neighbour moved, widened, deleted or added; the copy moved or resized; the original resized; a gap changed; the change made by a second session): no Continue, the right line, and every layer reads the same before the question, after it and after three more opens. Go back where offered puts the original at its order, cell and distance and leaves the change; Ignore writes nothing; undo after either never leaves a half state without a question. An untouched half saved file, opened in several ways, offers Continue every time. Covers FR-1 to FR-4.
- **AC-7** The time per component, on the test file of SRS-25 part 3, against NFR-1.
- **AC-8** What was open in SRS-25 for moving on one page: AC-12 and AC-13 pass in Penpot. Covers FR-5.1.
- **AC-9** The spike of §5 is run and its result is written there before FR-4 is built. Pass, 31 December 2026.

## 9. Order of work

1. Part 6.9: the diagnosis (SRS-25 §7.3).
2. Part 6.10: the spike (§5).
3. Part 6.11: FR-1 to FR-4, the test in Penpot, and FR-5 if everything passes.
4. Part 6.14: the repair of D-E and D-F.
5. Part 6.15: the smaller promise (FR-4.7), then the test in Penpot and FR-5.

## 10. Results

### Part 6.15 (1 January 2027): the smaller promise

**Built, not switched on, not tried in Penpot, not yet reviewed.** D-G and D-H of part 6.14 are closed by not repairing: a turned screen and a resized copy or original count as changed, and nothing is written. Tried on the fake Penpot only.

**Differences from the plan of the part**

- A component that cannot be read at all keeps today's behaviour ("The plugin couldn't check for an interrupted move, so it starts nothing"), not the verdict changed.
- A layer that a run has not begun and that has left its screen counts as a change of that screen.
- Continue that could not be checked because another page was opened is not marked; the next look judges it anew.
- After Go back, in a screen with a layout the original's distance is not compared: its order or cell is its place.
- `plugin.js`, after the merge of `feat/joint-2` (ea54f9b: smaller zod, the SRS-23 probe gone): 379,768 bytes with the switch off, as built now, and 401,288 of 409,600 with it on. The e2e test build is 430,285 of 450,560 either way. The plan expected this part to shrink the file; it grew.
- The two unminified bundles keep their limits of 760 and 680 KB: with the switch on they are over 720 and 640 KB (758,350 characters in `pluginBundle.test.js`). With it off they fit the old limits.

**Limits that stay**

1. **L-1** A reload in the 0.1 to 0.3 s after a write and before its check is saved, in a grid whose tracks follow their content, in a screen that sizes itself to its content, or beside a set that left a row, reads as changed: no Continue, though nobody changed anything. So does a copy missing from a flex row, which has closed up.
   A component in a board inside its screen: of the screen only the size, rotation and flip are kept, so a layer added or changed in the screen outside that board is not seen.
   A board between the inner board and the screen that is resized is not seen either.
2. **L-2** A copy of the run that is not in its screen reads as changed. One that no lock names and that lies loose on the page is not seen.
3. **L-3** What is not among the values of FR-4.7 is not seen. Penpot names no text style of a text (SRS-34 FR-9.3), so a text style detached in a copy, with the same look, is not seen and the copy can be removed; nor is a nested component swapped for another that looks the same. A copy with a text of two styles, and a copy of a component whose original cannot be read, always count as edited: after an interruption they are not removed. The user's own edit of an original is not held against Continue, only the difference it makes to its copy.
4. **L-4** What somebody changes in the 0.1 to 0.2 s between a write and its check in a running move (FR-4.2) ends in a question without Continue.
5. The version is offered by what the plugin can compare: the screens of the run. A change in the home board or elsewhere is covered only by the two warnings.
6. After Ignore nothing remembers a missing copy.
7. A lock left open by the 6.14 version (version 3) is not read by 6.15: it is cleared without a question. `develop` never had moving switched on, and it must stay off there until this part is merged.

**After the merge of `feat/joint-2` (33f80a7):** move tests 586 passed, 1 failed, 1 skipped; ESLint clean on the changed files; `test:formal:srs36` no violation (seed `0xd6b23a0fed4c82e2`), mutants 12 of 12 and witnesses 11 of 11. The failure is the SRS-25 AC-11 snapshot (`relocationOff.develop.json`), which fails the same on `feat/joint-2` alone.

**Part 6.15b (the third and last big repair, approved by the product owner, 1 January 2027):** fault B1 (number 36) is repaired in code: content counts (FR-4.7), lock version 5. Tried on the fake Penpot only. Move tests and the two bundle tests: 709 passed, 1 skipped; the bundle tests pass with the switch on too; ESLint clean. `plugin.js`: 383,423 bytes with the switch off and 407,117 of 409,600 with it on (402,233 on `feat/joint-3` with it on, so 4,884 more; the plan of the part allowed 1,500). The e2e build is 436,114 of 450,560.

Step 0 of the part, in Penpot (two files): untouched copies read the same as their originals in every kind tried, with the points now built in (named values, no component id).

**Open:** AC-5 to AC-8 in Penpot (first the false alarms on untouched files); `npm run test:all`; the switch and the two bundle limits.


**In develop (1 January 2027).** Moving components is off in develop: waits for the product owner's decision, because of two new faults (SRS-37 §3, numbers 36 and 37): after an interruption, Continue deletes a copy whose text or colour the user edited, without saying so (FR-4.7; not repaired), and undo pressed three times or more after Continue can leave a component missing without a question (FR-1.5; repaired on the branch of part 6.15). Faults D-G and D-H below are not repaired: after an interrupted move and a change by hand on a screen without layout, Continue can put a copy in a wrong place (screen turned) or ask without end (copy resized; Ignore ends it). Part 6.15 narrows it.

### Part 6.14 (1 January 2027): repair of D-E and D-F (lock version 3, replaced by part 6.15)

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
