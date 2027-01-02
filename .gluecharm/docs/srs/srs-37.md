# SRS-37: Known faults, switches and the gate before a release

**Document ID:** SRS-37
**Title:** Rules for features that are on with known faults, and the faults that no other SRS covers
**Version:** 0.6 (part 6.44: FR-5.3 and FR-5.5 are limits with a way out, after the spike on undo and saving; 0.5: FR-13.4: shorter forms for library paints, strokes and the parts of an imported SVG, and a cut result says how much is missing; 0.4: FR-13.4 added: a layer of a page read is given short, so that a screen fits one read; the drawing helpers are removed, so their switch is gone and fault 17 is closed)
**Status:** For review. The switch file and the release check are built (part 6.16). The product owner decided D-0, the order of D-2 and, for `develop`, D-3; D-1 and D-4 to D-8 are provisional. The four formal models pass (§8). The limits of FR-5.3 and FR-5.5 (part 6.44) are built and were tried in Penpot 2.20.2 on 2 January 2027 (AC-6, AC-14)
**Last updated:** 2027-01-02
**Repository:** plugin `penpot-wizard`
**Depends on:** SRS-3 (scripts), SRS-10 (tools, undo), SRS-25 and SRS-36 (moving components), SRS-26 (reuse), SRS-34 (speed), [the execution plan](../plans/plan-srs-execution.md)
**Asked for by:** the product owner, 1 January 2027: one document for everything that is not under control yet

## 1. Purpose

**Problem.** On 1 January 2027 the product owner decided that everything that is built is switched on in `develop`, also with known faults, to try it by hand. No SRS says how that is done safely: which faults are known, when a feature must go off, when a fault counts as repaired, and what goes to users. And some older faults belong to no SRS, so nobody has to repair them.

**Goal.** A feature that is on has its known faults written next to it. Nobody is surprised by a fault that we knew. Nothing with an open fault reaches users unless the product owner said yes to it.

**Two kinds of fault.** The product owner separated them on 1 January 2027:

- **Inside the scope of an SRS:** a requirement says what must happen and the code breaks it. It is repaired under that SRS. §3 only lists it.
- **Outside:** no requirement says what must happen. These cases are the content of this SRS: the common rules (FR-1 to FR-4) and twelve faults (§5, FR-5 to FR-13).

## 2. Scope

**In:** the rules for switches in `develop`; the list of known faults; when a switch stops; what counts as evidence; the decision before a release to `main`; the twelve faults of §5.

**Out:** repairing anything of §3, which belongs to the SRS named there; the code of the switches (part 6.16); behaviour that an approved SRS asks for, such as removing the oldest conversation when the storage is full (SRS-33).

**Blind comparison.** The product owner compared the pictures on 1 January 2027 (SRS-34 §10). Nothing is held back in this document any more.

## 3. Faults that another SRS covers

An overview, not a requirement. The repair, its cause and its acceptance criteria are in the SRS named in the second column. "No part yet" means that the plan has no part for it on 1 January 2027.

| # | Fault | Covered by | Repaired by |
|---|---|---|---|
| | **Moving components** | | |
| 1 | A screen without layout was turned by hand after an interruption; Continue moves a right copy and says done (D-G) | SRS-36 FR-4.7, AC-6 | 6.15, by a smaller promise: such a screen is not repaired, only Go back or Ignore |
| 2 | In a screen without layout, the size of the copy differs after an interruption; Continue never finishes (D-H). Ignore ends it | SRS-36 FR-4.7, AC-6 | 6.15, as number 1 |
| 3 | In a plain screen, "another order" hides that the copy lies outside | SRS-36 FR-3.2, FR-4.3 | 6.15 |
| 4 | The screen was deleted and its original lies outside the board; the question stays | SRS-36 FR-2.3, FR-4.7 (R-5) | 6.15 |
| 5 | A missing copy in a row comes back in another order, if a layer was also added or deleted | SRS-36 FR-3.2, FR-4.7 (R-2) | 6.15 |
| 6 | The repair can miss a copy when the file's lock and the copy's id are lost and the browser storage was full. From reading the code only | SRS-36 FR-1.1, FR-2.2 | 6.15 |
| 7 | Two people who move components at the same time: a lock refuses the second one, but it was never tried with two accounts | SRS-36 FR-2.4 | Needs a second account |
| 8 | After an undo of a finished move, a colleague's browser may ask once about it | SRS-36 FR-1.5 | No part yet (known limit) |
| 9 | A component was cut and never pasted; the report says nothing | SRS-25 H-10 (§5.6) | No part yet |
| 10 | Seen once: components were moved by a script, without asking | SRS-25 FR-5.4 | Tried again in 7.1 |
| 11 | In a group that shrank, a missing copy can land in a wrong place | SRS-36 FR-3.2, §10 limit 3 | No part yet (known limit) |
| 12 | A layer that somebody moves in the 0.1 to 0.2 s before a check is taken for a shift by the plugin; the run stops and asks | SRS-36 FR-4.2 | No part yet (known limit) |
| 13 | The time per component is not measured against its limit. Seen: 164 to 281 ms, with other tests running | SRS-36 NFR-1, AC-7 | 6.15 |
| 36 | After an interruption, **Continue** deletes a copy whose text or colour the user edited, without saying so | SRS-36 FR-4.7 | No part yet |
| 37 | Undo pressed three times or more after **Continue** can leave a component missing without a question | SRS-36 FR-1.5 | Repaired on the branch of 6.15 |
| | **Fixes by code** | | |
| 14 | One of four equal texts in a row gets another size | SRS-34 FR-9.4 | 6.13, after spike 6.12 |
| 15 | Few findings are repaired: 70 of 298 (23%) on 11 real screens. Two limits are missed: 9 warnings where 3 are allowed, 50 where 2 are allowed | SRS-34 AC-20 | 6.13, after spike 6.12 |
| 16 | A fix that is put back leaves an empty undo step; a hand edit in the same 0.1 s joins the step | SRS-34 FR-9.5, FR-9.6, §5 | No part yet (known limit) |
| | **Scripts** | | |
| 17 | Closed: with the drawing helpers, requests were slower and dearer. The helpers are removed by the owner's decision, 1 January 2027 | SRS-34 FR-5 (removed), NFR-4, NFR-6 | Removed, 6.8 |
| 18 | Scripts for the Modifier: a change asked for "everywhere", such as all violet, leaves some places. The agent types the list of colours by hand (2 of 2 tries with scripts, part 6.8) | SRS-34 FR-6.3, AC-11 | Spike 6.19 |
| | **Several screens at once** | | |
| 19 | Four screens cost 47% more. With one review round (test build, spike 6.17, 3 runs): $0.032 against $0.051 for one agent. About 12% more expected once FR-13 limits the big reads of one agent | SRS-34 NFR-4, AC-18 | Repaired in develop by 6.18; the look passes and about 12% more cost is accepted (1 January 2027); this version not yet tried in Penpot |
| 20 | Not reliably faster: 126.0 and 96.8 s without, 86.9 and 110.9 s with it. With one review round (test build, 3 runs): 64.5 to 87.5 s against 138.5 to 201.4 s for one agent (5 runs) | SRS-34 NFR-1, NFR-6, AC-18 | Repaired in develop by 6.18, the look passes; not yet tried in Penpot |
| 21 | A script of a Drawer that failed could leave a loose shape on the page, outside its board, and the screen was reported done. Seen in one run | SRS-34 FR-8.13, AC-31 | Repaired in develop with a test, for the plugin engine only; tried in Penpot on 2 January 2027, 2 of 2 |
| 22 | Stop while the empty boards are removed can say "0 of 4 screens built" although they are there | SRS-34 FR-8.7 | No part yet |
| 23 | A script that already runs when the user opens another page can draw on that page. The guard for scripts that start later was not tried again in Penpot | SRS-34 FR-8.9, §5, SRS-10 FR-2.6 | No part yet (known limit) |
| 24 | After a reload during a build, empty boards stay | SRS-34 FR-8.8 | No part yet (known limit) |
| | **Fast edits** | | |
| 25 | Open task: the product owner has not checked the labels of the 50 test sentences | SRS-34 AC-26 | 6.20 |
| 26 | Open decision: the model and the company. In `develop`, for now, those the user has set up and the model that did best in our tests | SRS-34 D-11, D-13 | 6.20 |
| 27 | On a board of 425 shapes, 2 of 3 messages went to the agent, because reading takes too long | SRS-34 FR-11.6, NFR-1 | 6.20 |
| 28 | "Much bigger" took a text from size 13 to 14, so 1 px | SRS-34 FR-10.4, D-5.5-7 | 6.20 |
| 29 | 5 of 12 real edits went to the agent; 2 of them were meant to | SRS-34 FR-11.4, AC-26 | 6.20 |
| 30 | "All alike" misses a repeated shape that differs a little | SRS-34 FR-10.1, §5 | No part yet (known limit) |
| | **Older** | | |
| 31 | The Component Builder joins variants whose components are on another page, and the user is not taken back | SRS-25 FR-1.6 | Repaired on the branch of 6.23 with U-6, with a test; not tried in Penpot |
| 32 | `create-design-system` cannot add tokens that hold a whole text style | SRS-10 FR-4.1, FR-5.1 | No part yet |
| 33 | Four tools that agents name were not in the tool list, so no agent could use them: `delete-page`, `delete-component`, `remove-tokens-set`, `delete-token-theme`. Found while writing this SRS | SRS-10 FR-14.1, AC-14 | Repaired on the branch of 6.21: they are chat tools that ask for approval, and the card shows the real name read from the file (SRS-38 FR-3.3; `approvalTools.test.js`, `approvalCard.test.js`; not tried in Penpot) |
| 34 | An edit by hand up to 0.1 s before **Replace** shares its undo step; one undo takes back both | SRS-26 FR-3.8 | No part yet (known limit) |
| 35 | Parts with the same layers in other places, such as an icon aligned left and one aligned right, are called copies and get **Replace**. The code does what the rule says; the rule is too wide | SRS-26 FR-1.5 | No part yet; a change of the rule is proposed (D-5) |

Not in the table: Font weight 500 with "Source Sans Pro" is refused with the list of the weights it has, as SRS-10 asks. "Push to main" said that it worked when Penpot took the change back; this is repaired, with a test. The focus ring of the `build-screens` row was cut off; SRS-34 FR-8 says that it now stays inside the row. And fixes by code leave a layer inside a group alone; SRS-34 FR-9.3 says so.

## 4. The switches

All switches are in one file, `src/utils/switches.js` ("the switch file"), each with the numbers of its faults in §3 (part 6.16). The table of [the test guide](../../../docs/testing.md#before-a-release-to-main) says which are on.

| Feature | Line of the switch file | Faults of §3 | Its SRS |
|---|---|---|---|
| Moving components | `relocation` | 1 to 13, 36, 37 | SRS-25, SRS-36 |
| Fixes by code (the button **Fix now**) | `fixNow` | 14 to 16 | SRS-34 phase 5 |
| Scripts | `scriptsComponentBuilder`, `scriptsModifier` | 31, 18 | SRS-34 phase 2 |
| Several screens at once | `buildScreens` | 19 to 24 | SRS-34 phase 3 |
| Fast edits | `fastEdits` | 25 to 30 | SRS-34 phase 6 |

The two lines for scripts are read since part 6.16 PR-4.

## 5. Faults that no SRS covers

| ID | Fault | How to trigger it | Harm | Way out | Cause |
|---|---|---|---|---|---|
| **U-1** | One undo removes far more than the last step | Seen once (30 December 2026), after U-2: one undo removed the whole test page, and Penpot stopped saving. The steps are not known. Later that day 4 of 4 undos were right | Loses work | Reopen the file: then Penpot saved again. Whether the page came back is not recorded | Not known |
| **U-2** | Penpot ignores its keyboard shortcuts | Close the plugin and open it again. 2 of 5 closings, not seen again. Seen with test tools; whether a person sees it is not known | Undo by keyboard does not work | Not known. The undo in Penpot's menu was not tried | Not known |
| **U-3** | An undo right after the plugin is closed in the middle of a write takes the wrong step | Close or reload the plugin while it writes, open it again, and undo or write within 25 s. An undo takes the user's own older step (3 of 3); a write joins the cut one as one step (2 of 2) | An undo in those seconds takes the user's own older step, and the cut write can then not be undone; a write in that time joins the cut one | Wait until the panel's line goes, at most 25 s, then undo; or reload the tab | Proven: a stopped plugin cannot close its block (8 of 8). Penpot frees it 21 to 24 s after the last block begun. A limit, built; tried in Penpot 2.20.2 on 2 January 2027 (25 of 25 cuts at 0 to 160 ms, AC-6), see FR-5.3 |
| **U-4** | An agent's answer is saved in the wrong conversation | Stop an answer, open another conversation, and let the answer arrive more than 5 s later | The answer is missing where it belongs and stands in another chat. It can also end a newer answer | None | Seen in the code and in an automated test: a late answer goes to the conversation that is open. Not seen in Penpot. Repaired on the branch of 6.23, with tests on the turn code; not tried in Penpot |
| **U-5** | A segment of a donut chart ends up out of place | Ask an agent to change the accent colour of a screen with such a chart. 8 of 12 runs, in every version | The chart is wrong, and nobody says so | Undo | Proven (36 runs in Penpot): `replace-color` from hex to hex also changed the stroke's alignment and style. Repaired, with tests; the repair is not tried in Penpot |
| **U-6** | The user stays on another page | A drawing agent opens a page during its turn | The user must find the way back | Open the page by hand | Read in the code: the step back exists only for the Component Builder (SRS-25 FR-1.6). Repaired on the branch of 6.23, with tests; not tried in Penpot |
| **U-7** | The page check finds nothing although something asked for is missing | Ask for a screen with charts, icons or buttons. If one is not drawn, the check reports 0 errors | The user may think the screen is complete | Look at the screen | Proven: the check gets no request. Repaired on the branch trial/srs37-older-faults (D-4, provisional), with tests; tried in Penpot: not yet |
| **U-8** | Shapes are hidden behind the others | An agent's script calls a function without `await` and then draws raw shapes | Parts of the design cannot be seen | Move them forward in the layer list | Proven in the stand-in: an `api.*` call that is still running changes the layer order of raw calls. Repaired on the branch trial/srs37-older-faults, with a test; tried in Penpot: pass |
| **U-9** | **Change home** offers copies of components as a place for the design system | Open the Design system view and click **Change home** in a file with a copy, for example of a button | The originals could be collected inside a copy. What happens then was not tried | Choose another place | Proven: copies were offered. Repaired on the branch trial/srs37-older-faults, with a test; tried in Penpot: pass |
| **U-10** | An agent stops without a word when it reaches its limit of steps | Give one agent a large task. 3 of 18 runs in one trial | The work is half done and nobody says so | Ask it to go on | Read in the code: an agent that called it is told since part 5.1, but a user who talks to the agent directly is not. Repaired on the branch of 6.23, with tests; not tried in Penpot |
| **U-11** | Drawn work is not saved for a while | One plugin run that draws without a pause: 10,000 layers were sent 20 s later, in one request, when the drawing had stopped. Later builds of 8 screens did not show it; the longest time without a save was 1.5 s, or 8.5 s with scripts of 8 s | A reload in that time loses the work | Wait until the panel's line goes | Proven: Penpot saves only after 2.5 to 3 s without changes. A limit, built; tried in Penpot 2.20.2 on 2 January 2027 (10,166 layers 3 of 3, AC-14), see FR-5.5 |
| **U-12** | `get-current-page` gives an agent the whole page, however large it is | Ask for four screens without building them at once. Near the end the agent reads the page again. 2 of 2 such runs (part 6.4) | Cost, no harm to the design. The two reads had 374,000 and 474,000 characters (109,000 and 135,000 tokens) and cost about $0.016 and $0.022, of $0.043 and $0.037 for the whole runs: about 37% and 60%. On a larger page the model's own limit could be reached; not tried | None | Read in the code: `getCurrentPage` in `src/plugin/mainHandlers.js` cuts only the list of colours. Layers, and the layers of every component, have no limit |

**Sources:** SRS-34 §10 (U-3, U-4, U-5, U-7, U-8, U-11), SRS-26 "Results of part 6.1" (U-3), SRS-25 §9.4 (U-9), and the notes of the run of 30 December 2026 to 1 January 2027, which are kept outside the repository (U-1, U-2, U-5, U-6, U-10 to U-12). For U-12 the sizes and the cost of the reads are as the test run reported them; the cost of the whole runs is from its log.

**Why U-12 is here.** SRS-10 FR-1.4 limits what a tool reads, but it is a rule for the new tools of SRS-10, and `get-current-page` is older. It also counts items, not characters. SRS-3 C-9 names large reads only as a risk, and SRS-3 FR-1.3 limits only what a script returns.

## 6. Requirements

### FR-1: Switches

- **FR-1.1 One file.** Each feature of §4 has its switch in the switch file, `src/utils/switches.js`; scripts have one per agent. "On" means that the user and the agents can reach the feature. A setting of the user, such as the one of fast edits (SRS-34 FR-11.9), is another thing and stays as it is.
- **FR-1.2 Faults beside the switch.** Each switch names its known faults: the numbers of §3. Every fault that somebody meets in a feature goes on its list, also a small one.
- **FR-1.3 One line, one feature.** Each switch goes off by changing one line. The other features work as before. When a feature is off, no text, button or tool speaks of it.
- **FR-1.4 Protections stay.** Switching on never removes or weakens a lock, an approval by the user, undo, the sandbox of scripts or a limit. It does not raise a limit of the product. The two test bundles that are not made smaller may grow to 760 and 680 KB, as the product owner approved.
- **FR-1.5 Size.** The plugin file for users stays within 400 KB (409,600 bytes) with all switches as they are. If not everything fits, features are switched on in this order as long as they fit: moving components, fixes by code, fast edits, several screens (D-2). The product owner is told what stays off. With moving components on it was 398,724 bytes, without 378,976 (part 6.14). Since part 6.16 the plugin builds also leave out the tool names, zod's object code generator and the string formats that no schema uses (`scripts/trimZod.js`): with the switches as they were, 384,746 bytes became 368,560.
- **FR-1.6 All together.** The automated tests also pass with every switch on at once. One of them tries a fast edit while a move of components runs; SRS-25 §5.5 says that a move and a fix never run at the same time.

### FR-2: When a switch stops

- **FR-2.1 New damage.** If a fault loses a design, or damages it without saying so, and it is not on the list, its switch goes off at once and the product owner is told. This counts for tests, agents and the product owner's own tries. "New" means that the trigger or the harm is not on the list. If in doubt, it is new.
- **FR-2.2 Known faults.** A fault on the list does not stop its switch. The product owner decided this on 1 January 2027.
- **FR-2.3 On again.** Only the product owner switches a stopped feature on again. The fault is on the list by then.

### FR-3: When a fault is repaired

- **FR-3.1 Evidence.** A fault leaves the list only when both are there: automated tests that fail without the repair and pass with it, and tries in real Penpot that follow its trigger and do not show it. The record says the number of tries, the version of the code and the date.
- **FR-3.2 Tries.** 5 of 5 for a check without a model and 3 of 3 for one that depends on a model (D-1). A failed try, or meeting the fault in any other way, starts the count again.
- **FR-3.3 Same code.** Evidence counts only for the code it was made with. If the code of the feature changes before the fault leaves the list, the tests and the tries are made again.
- **FR-3.4 Off is not repaired.** Switching a feature off removes no fault from its list. A fault that was not seen again stays, with the number of tries.

### FR-4: Before a release to `main`

- **FR-4.1 One answer per feature.** Before each release the product owner says yes or no for each switch. Before the answer, the list of its known faults is shown. Without an answer for every switch there is no release. This comes before the release steps of SRS-35 FR-5.2. What has no yes is off in `main`. The answers stand in `release-decisions.json`, and `npm run check:release` checks them (part 6.16). `npm run test:all` runs it only on `main`, on `release/*` or with `RELEASE=1`, and there is no automatic check on the server, so it is run by hand before each release. Each answer has its date and the commit it was given for; the check fails when `src` or the list of §3 changed since that commit (FR-4.2).
- **FR-4.2 A fresh answer.** An answer counts for the code and the list that were shown. If either changes, the question is asked again.
- **FR-4.3 Apart.** A yes for one feature says nothing about another. `develop` keeps its own switches.
- **FR-4.4 Faults without a switch.** The faults of §5, and numbers 32 to 35 of §3, belong to no switch, also when a feature that has one can meet them. They are shown at the same moment and do not block the release by themselves. Whether the version in `main` has them was not checked.

### FR-5: Undo and saving (U-1, U-2, U-3, U-11)

- **FR-5.1** One undo never removes a page or a design that was there before the last step, and Penpot goes on saving after it. What one step is stands in SRS-3 FR-5.1 and SRS-10 FR-1.3. An edit by hand that joins a step within about 0.1 s stays an accepted limit (numbers 16 and 34 of §3).
- **FR-5.2** After the plugin is closed, and after it is opened again, Penpot's keyboard shortcuts work as without the plugin.
- **FR-5.3** **A limit, not met as first written. Built. Tried in Penpot 2.20.2 on 2 January 2027 (AC-6).** Measured in Penpot 2.20.2: a plugin that is closed or reloaded in the middle of a write cannot close its undo block. Its code is stopped, and its `finish` listener does not run (8 of 8). Penpot frees the block 21 to 24 s after the last block begun. An undo before that takes the user's own older step, and the half-drawn layers can then not be undone in that session (3 of 3). A write before that joins the cut one as one step (2 of 2). With no write and no undo until 25 s after the block was begun, undo is exact (3 of 3). **What the plugin does:** (a) while one of its blocks is open it keeps a mark with the time of the last block begun, in the plugin's browser storage, for this tab and file. The mark is not a change to the file. (b) A plugin that starts and finds its mark younger than 25 s sends no write until 25 s after the mark. Reads and moving the view (opening a page, showing layers) go on. Stop drops what waits, and also a write that the stopped turn asks for later, during the wait (an image that arrives late); a write that the user starts in the panel still waits and is sent. The wait uses none of the time limit of a script or tool. A script waits also when it only reads. (c) Meanwhile the panel says in one line, announced politely: "The last run was cut off. Please wait about N seconds, until this line goes, before you undo or draw in Penpot. The wizard waits too." **The way out:** wait until the line goes, at most 25 s. Then one undo takes back what the cut run wrote. Or reload the tab: the cut write then stays and cannot be undone. **Not met:** the user's own undo or drawing in those seconds cannot be prevented. If the user sends a new message during the wait, a late write of the stopped turn is no longer told apart: it waits and is sent. The line is not seen while Settings, history or the file panel covers the chat. If the plugin is not opened again, nothing tells the user (wait half a minute before an undo). There is no wait and no line without the plugin's browser storage, if Penpot gives the tab a new session id when the plugin is reloaded, if Penpot does not pass `&cut=` to the panel, or with a clock set forward in those seconds. In Penpot the mark had the same key after a plugin reload and a new key after a reload of the tab, and the line showed. Without any session id, the tabs of one file share the mark, and a second tab can wait without need. A block that Penpot or another plugin begins in those seconds can make Penpot free ours later than 25 s.
- **FR-5.4** A spike comes first, because the causes of U-1 and U-2 are not known, and a plugin may not be able to close its block once it is stopped. It says what Penpot allows. What cannot be met is written here as a limit, with a way out for the user.
- **FR-5.5** **A limit. Built. Tried in Penpot 2.20.2 on 2 January 2027 (AC-14).** Penpot saves only after about 2.5 to 3 s without changes: during one write of up to 111 s nothing was saved, and Penpot's label said "Saved". An open undo block alone does not prevent saving. The plugin adds no pauses (450 components took 143 s with them and 52 s without). When our writes have gone on for more than 10 s without a gap of 3 s, the panel's line says: "This work is not saved yet. Please don't close or reload Penpot until this line goes." It goes 4 s after the last write, and also at once when a write starts after a gap of 3 s or more, because Penpot has saved in the gap. Writes that ended before the 10 s show nothing; if the next write follows within 3 s, the line shows at its start. While the wizard still works, it is joined with the line of SRS-3 FR-5.6 into one; there are never two lines. Once the joined text shows, it stays until there has been no write for 3 s, also between two scripts; then the "not saved" text stands alone until the 4 s are over. **The way out:** wait until the line goes. **"Writes go on" means** that a script or long tool that the panel asked for is in flight, or the plugin holds an undo block (every tool with an undo step). **A limit:** the line goes by time; if Penpot loses its connection, it can go before the work is saved. **What it cannot see:** (1) whether Penpot really saved (a slow network or a failed save; Penpot's own label says "Saved" meanwhile); (2) a script that only reads or sleeps counts as writing; (3) writes after the panel gave up waiting and after the block's own time; (4) writes without an undo block (comments, file skills); (5) changes by the user or another person that keep Penpot from saving; (6) the timers of a hidden tab run late; (7) the line is not seen while Settings, history or the file panel covers the chat.

### FR-6: Late answers (U-4)

- **FR-6.1** An answer is stored in the conversation its message was sent in, however late it comes and whatever is open.
- **FR-6.2** A late answer does not end, close or change a newer turn, and does not open another page.
- **FR-6.3** If that conversation was deleted, the answer is dropped.

### FR-7: Back on the user's page (U-6)

- **FR-7.1** When an agent's turn ends, also by Stop or with an error, the user is back on the page where the turn began. This holds for every built-in agent; for the Component Builder SRS-25 FR-1.6 asks for it already. If the plugin is closed during the turn, the user stays where they are. A turn that ends while a call or a build still runs is remembered: the user goes back when the last of them ends. A script cannot open a page with `api.createPage` (SRS-10 FR-13.2); a page that a script opens by another function, such as `api.createVariantSet`, is told in its result, and the user goes back from it too.
- **FR-7.2** Not if the user opened another page during the turn, or asked to be taken to one (`open-page` and `create-page` say so with `forUser`). Then they stay there.

### FR-8: A change of colour changes only colour (U-5)

- **FR-8.1** When the user asks an agent for other colours only, no layer changes its place, size, rotation or outline. This includes the segments of charts.
- **FR-8.2** A spike comes first and says why the segment moves.

### FR-9: What the page check does not see (U-7)

- **FR-9.1** A page check without findings never says or suggests that everything asked for is there (D-4). Where it says that nothing was found, to an agent or to the user, it also says that missing parts are not checked.
- **FR-9.2** Before an agent says that a screen is done, it compares the screen with the parts that the user named, and names what is missing.

### FR-10: Scripts without `await` (U-8)

- **FR-10.1** Shapes that a script draws after a call without `await` are in the same order as with it. If that is not possible, the result of the script names the call, so that the agent can repair it in the same turn.
- **FR-10.2** A spike comes first, because the cause is not known.

### FR-11: The list of Change home (U-9)

- **FR-11.1** **Change home** offers only pages and boards that are not a component, not a copy of one and not inside one. When this is built, SRS-25 FR-1.3 says so too.

### FR-12: An agent that is cut off (U-10)

- **FR-12.1** When an agent ends at its limit of steps, or ends without text, the chat says so: that it stopped before it was finished, and that part of the work may be there. This holds for a user who talks to the agent directly and for an agent that was called.

### FR-13: Reading a page (U-12)

- **FR-13.1** One result of `get-current-page` that goes to a model has at most 24,000 characters (D-9), with layers, components and colours together. The same holds for `get-page`. SRS-10 FR-1.4 limits that tool already, but by number: 200 layers if nothing is asked, up to 1,000 on request, and its list of components has no limit. A script may read the whole page; what it returns has its own limit (SRS-3 FR-1.3).
- **FR-13.2** A result that was cut says so, gives the total number of layers, and says how to read the next part, or only the content of one board. On a page that does not change, every layer, component and colour stands in exactly one part, in full or short. Each layer of a component counts by itself; if the component's original is on the page, its layers are not given a second time. A page that fits comes in one result.
- **FR-13.3** The boards at the top of the page come first, so that an agent finds the screens in the first part. An entry that is too large for one result by itself, such as a text of 30,000 characters, is given short: id, name (cut if needed), type, place and size. It says that it is short and how to read it in full (`get-shape`, or `api.getShape` in a script, which returns a long text in slices).
- **FR-13.4** In what these two tools give a model, a layer has no value that one note in the result says: empty and default values, path data, `parentX` and `parentY`. A layer stands under its parent (`children`, back to front) in place of `parentId` where both are in the part. `box` is x, y, width and height; `fill`, `stroke` and `font` are short forms of the plain cases; numbers have two decimals. Every value that differs from its default stays, with ids, names, texts, fonts, paints, layout, library links and tokens. Four things are said shorter, each by a rule of the note: a library colour stands after its colour as its whole id, which the writing tools take as `libraryColorId` without the library's id; a layer of an imported SVG that has the default name of its type has no name; the hidden layer `base-background` at the back of an imported SVG group (index 0) is its id only (`svgBackground`); a text with `characters` and a group with `children` have no `type`. No id is replaced by a shorter key. The writing tools refuse a colour text of a read given back as it stands (SRS-10 FR-1.11). A screen of 130 layers comes in one read. A cut result says so at its start and at its end, says how many layers are still to come (components and colours are counted apart), names the boards they are on, and gives the call for the next part. What scripts and code read does not change.

### What this changes in other documents

For `develop` only, the decision of 1 January 2027 goes before the conditions for switching on in SRS-36 FR-5.1, in SRS-34 (D-7, AC-26 and "Built, switched off"), and in `CLAUDE.md`, "Repair limit". For `main` these conditions stay as information for the product owner's answer (FR-4.1). No text in those documents is changed here. When FR-13 is built, SRS-10 FR-1.4 and FR-2.2 say that the reads of a page are also limited by characters.

## 7. Decisions

| ID | Question | Recommendation | State |
|---|---|---|---|
| D-0 | Everything that is built is on in `develop`. Only a fault that loses or silently damages a design, outside the known ones, stops a switch. The product owner decides about each feature again before `main` | As in FR-1.1, FR-2.1, FR-2.2, FR-4.1 | Decided by the product owner, 1 January 2027 |
| D-1 | How many tries in Penpot are enough? | 5 of 5 without a model, 3 of 3 with one, as SRS-36 AC-6 and the plan (§6) already ask | Provisional: the recommendation |
| D-2 | What goes first if the plugin file gets too big? | The order of FR-1.5. Note: moving components takes about 20 KB, fast edits nothing and several screens 0.9 KB (SRS-34 §10 and FR-8, when they were built), so leaving out the last ones frees little | Order decided by the product owner, 1 January 2027. Provisional: the order means that the first one is kept longest, and several screens goes first |
| D-3 | Fast edits send names and texts of layers to a company. Is the user's own setting also on from the start in `develop`? | No. The feature is there to try, and the setting stays off until the user turns it on and has read what is sent (SRS-34 FR-11.9) | Decided for `develop`, 1 January 2027: on from the start, a stored "off" stays. Open for `main` |
| D-4 | U-7: is a sentence in the page check enough, or should it look for the missing parts itself? | The sentence and FR-9.2 first. A check that knows the request is a feature of its own | Provisional: the recommendation |
| D-5 | Number 35 of §3: should SRS-26 FR-1.5 also compare the places inside a part? | Yes, as a small part under SRS-26. How far is "clearly other" is measured first on the test pages of SRS-26 | Provisional: the recommendation |
| D-6 | The spike cannot make U-1 or U-2 happen again | They stay on the list as "seen on one day, not again", with the number of tries. No repair on a guess | Provisional: the recommendation |
| D-7 | Rules that the product owner has not decided: if in doubt a fault is new (FR-2.1); only the product owner switches on again after a stop (FR-2.3); what evidence is (FR-3.1, FR-3.3, FR-3.4); no release without an answer for every switch, and a fresh one (FR-4.1, FR-4.2); faults without a switch do not block (FR-4.4) | As written | Provisional: the recommendation |
| D-8 | FR-5.5: after how long is the user told? | 10 s is the time after which the user is told, not a time within which Penpot saves | Decided with part 6.44 |
| D-9 | FR-13.1: how large may one read of a page be? | 24,000 characters, about 7,000 tokens, as SRS-8 FR-6.3 has for the skill tools. The two pages that were measured would then need at least 16 and 20 parts. An agent that reads them all can reach its limit of steps (20 for most agents; U-10), so it should read one board, not every part. AC-15 measures that | Open |

## 8. Formal verification

Four Quint models, because the rules are about the order of events. They cover only what is new in this SRS, not the faults of §3.

**`specs/quint/srs37_known_faults.qnt`:** three switches and four faults that can be new, listed or gone, cure or come back with each change of the code, and be met at any time.

| Requirement | Invariant | Says | Broken by (guard off) |
|---|---|---|---|
| FR-1.2 | `seen_is_listed` | Every fault that was met is on the list | `G_LIST` |
| FR-1.3 | `off_alone` | One switch off leaves the others on | `G_ALONE` |
| FR-1.4 | `protections_stay` | Locks, approval, undo, sandbox and limits stay | `G_SAFE` |
| FR-2.1 | `new_damage_stops` | A feature with new damage is off until the product owner answers | `G_STOP` |
| FR-2.2 | `known_does_not_stop` | A listed fault stops nothing | `G_KNOWN` |
| FR-2.3 | `only_user_restarts` | Only the product owner starts a stopped feature again | `G_USER` |
| FR-3.1 to FR-3.4 | `gone_with_evidence` | What left the list had passed tests and all tries, on the code of that moment | `G_TESTS`, `G_TRIES`, `G_VOID`, `G_OFFKEEPS` |
| FR-3.2 | `failed_try_resets` | A failed try, or meeting the fault, starts the count again | `G_RESET` |
| FR-4.1 | `release_needs_all` | A release has an answer for every switch | `G_ALL` |
| FR-4.3 | `develop_apart` | A release changes nothing in `develop` | `G_APART` |
| FR-4.1, FR-4.3 | `main_needs_yes` | Nothing is on in `main` without its own yes | `G_GATE` |
| FR-4.2 | `yes_is_fresh` | The yes was for this code and this list | `G_FRESH` |

**`specs/quint/srs37_turn_end.qnt`:** two conversations, three turns, two pages, Stop, a late answer, a deleted conversation, a call or build that ends after its turn, and a plugin that is closed at any moment. It no longer says anything about the undo block of a closed plugin: "a closed plugin leaves no block open" is false in Penpot (FR-5.3).

| Requirement | Invariant | Says | Broken by (guard off) |
|---|---|---|---|
| FR-6.1 | `own_conversation` | An answer is in the conversation of its message | `G_OWN` |
| FR-6.1 | `answer_is_kept` | An answer is stored, also a late one, while its conversation exists | `G_KEEP` |
| FR-6.2 | `newer_turn_goes_on` | A late answer does not end a newer turn or change its page | `G_NEWER` |
| FR-6.3 | `no_ghost_answer` | No answer is stored for a deleted conversation | `G_GONE` |
| FR-7.1 | `back_on_page` | With no turn, call or build running and the plugin open, the user is on their own page | `G_BACK` |
| FR-7.1 | `back_after_last_call` | After the last call of an ended turn the user is on their own page, or on one they chose | `G_LAST` |
| FR-7.2 | `own_move_counts` | A page that the user opened is respected | `G_MOVED` |

**`specs/quint/srs37_page_read.qnt`:** a page of five entries of any size from 1 to 8, read in parts of at most 6.

| Requirement | Invariant | Says | Broken by (guard off) |
|---|---|---|---|
| FR-13.1 | `within_limit` | No result is larger than the limit | `G_CAP` |
| FR-13.2 | `cut_is_said` | A result says that it was cut exactly when something is left | `G_FLAG` |
| FR-13.2 | `never_twice` | No entry is given twice | `G_NEXT` |
| FR-13.2, FR-13.3 | `nothing_lost` | After the last part every entry was given, also one that is larger than a result | `G_SHORT` |

**`specs/quint/srs37_cut_run.qnt`:** one step is one second. The plugin of one tab with its block, a beat every 5 s, Penpot freeing a left block 24 s after the last begin, the plugin closed and started again at times drawn at the start, a second tab with a young mark, a wall clock that is set back once, one write asked after the start, Stop, and the writes of the panel in three runs with pauses. It covers FR-5.3 and FR-5.5 as rules of the plugin and the panel, not as behaviour of Penpot.

| Requirement | Invariant | Says | Broken by (guard off) |
|---|---|---|---|
| FR-5.3 | `no_stale_write` | No write of ours goes into a block left by a stopped plugin | `G_MARK`, `G_WAIT`, `G_BEAT_TIME` |
| FR-5.3 | `wait_ends` | A wait never lasts longer than 25 s from the start | `G_CLAMP` |
| FR-5.3 | `waits_only_after_cut` | Unless the clock was set back, a start waits only after a cut of an open block less than 25 s ago | `G_OWN`, `G_UNMARK` |
| FR-5.3 | `stop_holds` | A write of a stopped turn that waits, or is asked during the wait, is never sent | `G_STOP`, `G_LATE` |
| FR-5.5 | `told_when_unsaved` | Work that we have kept unsaved for more than 10 s while we write is told | `G_TELL` |
| FR-5.5 | `line_is_current` | The line of writes that a save is behind does not stay on the next writes | `G_FRESH` |
| FR-5.5 | `line_goes` | 4 s after the last write the line is off | `G_GOES` |

**Commands**

- `npm run test:formal:srs37` (part of `npm run test:all`): typecheck and `all_inv` of the four models, 20,000 random traces of 30 steps each (80 steps for `srs37_cut_run`).
- `npm run test:formal:srs37:mutants`: each guard off must break its invariant (15, 7, 4 and 11 mutants), and the witnesses must be reached (7, 6, 3 and 8).

**Result, 1 January 2027, Quint 0.33.0**, on `trial/srs37-older-faults`, with the turn-end model that has `G_LAST` and `back_after_last_call`: no violation found in 20,000 traces of 30 steps in any of the three models (seeds `0x8f7a524a67a1877f`, `0xdc950f04d2696568` and `0xb60d3f4b3feec5a9`). Mutants: 0 problems; 27 of 27 broke their invariant and 16 of 16 witnesses were reached (seed `0x37`).

A bounded random check is evidence, not proof. It shows that the rules fit together, not that the code or the people follow them. The model needs 2 tries where FR-3.2 asks for 5 or 3, so that the runs get there.

The same day `npm run test:formal:srs10`, for the four deletion tools that this branch gives to the agents: no violation in 20,000 traces of 30 steps, and none in 2,000 traces of 10 steps of `srs10_modify` (seeds `0x2635474b45fa30d2` and `0x8763a6d3cff5ac07`). It does not cover the requirements of this SRS.

**Result, 2 January 2027, Quint 0.33.0**, part 6.44: `npm run test:formal:srs37` found no violation in 20,000 traces of any of the four models (30 steps; 80 for `srs37_cut_run`; random seeds). `npm run test:formal:srs37:mutants`: 0 problems; 37 of 37 mutants broke their invariant (15, 7, 4, 11) and 24 of 24 witnesses were reached (7, 6, 3, 8), seed `0x37`. The result of 1 January above was made with the turn-end model that still had the rule on the undo block.

**Not covered by the models**

- FR-1.1, FR-1.5, FR-1.6: the file, its size and the tests with everything on. AC-1, AC-3.
- FR-1.2, FR-1.3: that the names stand beside the switch, and that no text, button or tool of a feature is left when it is off. AC-1, AC-2.
- FR-2.1, FR-4.1: what counts as damage or as new, that the product owner is told, and that the list is shown. People do that. AC-5.
- FR-3.1: whether a test or a try is a good one. In the model both can pass while the fault is still there, and the fault is then met again as a new one.
- FR-4.4: showing the faults without a switch. AC-5.
- FR-5.1, FR-5.2: what Penpot does with undo, saving and shortcuts. AC-6, in Penpot.
- FR-5.3, FR-5.5, what `srs37_cut_run` leaves out: a clock set forward between the cut and the start; storage that refuses; the user's own undo or drawing during the wait; whether Penpot really frees at 24 s and really saves after 3 s (AC-6, AC-14); blocks that Penpot begins by itself; more than one block and a second reload (unit tests); timers that run late; which requests are held (a unit test compares the list with the gates of the plugin); the texts (unit tests). That a write of the panel still waits after a Stop is not in it (unit tests).
- FR-5.4, FR-8.2, FR-10.2: spikes. AC-14.
- FR-7.2: "asked to be taken to a page" is not in the model; it has only a page that the user opens. A plugin that is closed during a turn leaves the user where they are.
- FR-7.1: the model has one call or build at a time, and each opens one page. Several calls at once and a script that opens more than one page are covered by unit tests only.
- FR-13: the real sizes, a page that changes between two parts, the total, which boards come first, the reading of one board, and whether agents still work well with parts and stay within their steps. The model does not tell layers, components and colours apart, assumes that the short form always fits, and counts a short entry as given; that its rest can be read is not in it. AC-15, also for `get-page`. FR-13.4 is not in the model: it is text and size, checked by unit tests. Whether a model reads on after a cut, and reads and writes the short forms right, is seen only in Penpot (AC-15).
- FR-8.1, FR-9, FR-10.1, FR-11, FR-12: the work of a model, texts, the order of layers and a list of places. AC-9 to AC-13.

## 9. Acceptance criteria

- **AC-1** A test reads the switch file: every feature of §4 has its switch or switches (FR-1.1), each with a list of faults, and every fault on it exists in §3 or §5. Covers FR-1.1, FR-1.2.
- **AC-2** For each switch, a test with only that one off: its tools, buttons and texts are gone and those of the others are the same. Covers FR-1.3.
- **AC-3** With all switches on: `npm run test:all`, the size check and the test of a fast edit during a move pass, and the tests of locks, approval, undo, sandbox and limits are the same ones as with all off. Covers FR-1.4 to FR-1.6.
- **AC-4 (formal)** The commands of §8 pass. Covers FR-1.2 to FR-1.4, FR-2, FR-3.1 to FR-3.4, FR-4.1 to FR-4.3, FR-5.3, FR-5.5, FR-6, FR-7, FR-13.1 to FR-13.3. FR-5.3 and FR-5.5 are covered as rules of the plugin and the panel, not as behaviour of Penpot.
- **AC-5** The notes of a release hold, per switch, the list that was shown, the version of the code and the answer, and also the faults without a switch. The notes of a stopped switch hold the fault and when the product owner was told. For each fault that left a list they hold its tests, the number of tries, the version of the code and the date. Covers FR-2, FR-3, FR-4.
- **AC-6 (in Penpot)** The measurements of the spike stand here. For U-1 and U-2: the number of tries. Then the plugin is closed by a program at 0, 12, 50, 100 and 160 ms after a click that writes, 5 times each, and opened again within 10 s. Each time: the line of FR-5.3 shows and names the seconds; a write asked for during the wait reaches Penpot only after the line has gone; then one undo takes back exactly what the cut run wrote and a second one the new write; the page is still there, shortcuts work and Penpot saves. It is not asked that undo works at once: Penpot does not allow it. Covers FR-5.1 to FR-5.4. **Result, 2 January 2027, Penpot 2.20.2:** the key of the mark is the same after a plugin reload and new after a reload of the tab; cuts at 0 to 160 ms 25 of 25, and the line goes 25.1 to 25.6 s after the cut; a write or an undo exactly when the line goes 15 of 15; 20 normal starts without a line. Not recorded: shortcuts after the cuts, and the number of tries for U-1 and U-2. Not tried: VoiceOver, the dark theme, a real second tab. The repairs made after this run were tried afterwards: the joined text fits at 300 x 400, and in a run of 233 s with 10,000 layers the line changed 3 times, not every 4 s. The text of a stopped fix is covered by unit tests only.
- **AC-7** Unit tests on the real turn code: an answer after Stop arrives with another conversation open, with a newer turn running, and with its conversation deleted. Once in Penpot, 3 of 3. Covers FR-6.
- **AC-8** Unit tests: a turn that opens a page ends well, by Stop and with an error; the user opens a page meanwhile; the user asked for a page. In Penpot 3 of 3 with a drawing agent. Covers FR-7.
- **AC-9** The spike of FR-8.2 is written here. Then, in Penpot with a model, a change of the accent colour on a screen with a donut chart: no layer changes its box or outline, 3 of 3. Covers FR-8.
- **AC-10** The text of a page check without findings is tested. In Penpot with a model, a screen with one asked part removed before the last answer: the answer names it, 3 of 3. Covers FR-9.
- **AC-11** The spike of FR-10.2 is written here. Then a test in the script engine that runs in the plugin: a call without `await`, then raw shapes. Their order is right, or the result names the call. It does not apply to QuickJS: a script has no raw `penpot` there. Covers FR-10.
- **AC-12** A test of the list of **Change home** with a component, a copy, a board inside a copy, a plain board and a page: only the last two are offered. Covers FR-11.
- **AC-13** Unit tests on the real turn code: an agent in the chat ends at its limit of steps, and one ends without text; the chat says so. The same for a called agent. Covers FR-12.
- **AC-14 (in Penpot)** One plugin run that draws 10,000 layers, 3 times: the line of FR-5.5 shows from 10 s (at most 11 s) after the first write until 4 s (at most 5 s) after the last; the longest time without a save is written down. A reload of the tab after the line has gone loses nothing, 3 of 3. A reload while the line shows may lose work: that is the limit. Covers FR-5.5. **Result, 2 January 2027, Penpot 2.20.2:** 10,166 layers 3 of 3; the line was gone 4.0 to 4.2 s after the end, and all layers were there after the reload, 3 of 3. The line showed 10.1 to 10.2 s after the first write. Not recorded: the longest time without a save. Not tried: VoiceOver, the dark theme, a real second tab.
- **AC-15** Unit tests: a small page comes in one result. A page of 2,000 layers, one with a component of 2,000 layers, one with 500 colours and one with a text of 30,000 characters come in parts within the limit; every layer, component and colour stands in exactly one part, in full or short; what is short can be read in full; the boards at the top come first. A screen of 130 layers comes in one result. The same for `get-page`, for what it returns. Then in Penpot with a model, four screens without building them at once, 3 runs: no read is over the limit, no agent ends at its limit of steps, no screen is missing or drawn twice, and the steps, the time and the cost are written here beside those of part 6.4. Also one run of the Prototyper on a large page (its instructions ask for a map of every shape name). Covers FR-13.

## Results of part 6.25: a page read in parts (U-12)

Built (FR-13): `src/utils/pageParts.js`, in the panel, for `get-current-page` and `get-page` as an agent calls them; scripts read the whole page as before. The limit of D-9, 24,000 characters, is provisional: one constant, `PAGE_READ_LIMIT`. The two tools take `from` and `boardId`. A short entry is read with `get-shape` or `api.getShape`; reading one very long text in parts is not built, and FR-13.3 now says so. A component or colour with a very long name has no such way. Flows that are left out are read in a script. `get-page` for an agent has no layer limit any more. Flows and ruler guides that would fill half a result are counted and left out. A page that changes between two parts can show an entry twice or miss one. The plugin still builds the whole page for every part. The plugin bundle is not changed.

**AC-15 in Penpot, 2 January 2027:** no read was over 24,000 characters. The first reads of four large boards held 123 of 130, 107 of 145, 105 of 133 and 103 of 141 layers; the repair followed the same day (second repair, below). Also seen: the flows "Flow 1" to "Flow 6" are made by Penpot itself when a link starts on a board that no flow reaches.

**A screen in one read (1 January 2027, repair of 6.25).** Tried in Penpot, a read held about 24 layers of an ordinary screen, about 1,000 characters for each: agents read only the first part, or used up their steps reading parts. A layer is now given short (FR-13.4); the limit stays. Measured in Node on 7 reads of test files that were taken in Penpot:

| Page read (layers) | Before: characters for a layer | Before: layers in one result | After: characters for a layer | After: layers in one result |
|---|---|---|---|---|
| 412 | 1,099 | 21 | 190 | 121 |
| 439 | 943 | 25 | 170 | 134 |
| 379 | 1,039 | 23 | 190 | 118 |
| 407 | 1,051 | 22 | 179 | 123 |
| 378 | 1,002 | 23 | 177 | 126 |
| 332 | 999 | 24 | 192 | 117 |
| 75 | 975 | 24 | 190 | all 75 |

All 26 screens of these pages (36 to 132 layers) come whole with `boardId`; the largest takes 23,524 characters. The three real screens of 122, 124 and 132 layers, each read as a page of its own, take 23,524, 23,449 and 23,496 characters: one result (123,000 to 133,000 before). A page of four screens takes 4 parts in place of about 17 to 19. A screen with gradients, shadows, layouts or long texts takes more for a layer, so it can still need two parts.

**Second repair (2 January 2027).** AC-15 in Penpot: no read over the limit and 10 ordinary boards whole, but the first read of four large boards held 123 of 130 and 107 of 145 layers without a library, and 105 of 133 and 103 of 141 with library links; in one run the agent did not read the last 7. Measured on those reads: an id takes 44 characters of a layer, a name 23 to 28, the box 23, the strokes of icon paths 17 to 23, tokens 33 where a screen has them, and a fill or stroke with a library link about 150, of which the library's file id and the field names were most. With the shorter forms of FR-13.4 the same layers, put back into the plugin's fields and read again in Node:

| Board | Layers in the first read, before | Layers in the first read, after | Characters for the whole board |
|---|---|---|---|
| 130 layers, no library (123 measured) | 123 | all | 19,218 for 123 |
| 133 layers, library links | 105 | all 133 | 20,365 |
| 141 layers, library links | 103 | all 141 | 23,459 |
| 145 layers, tokens on 67 | 107 | 124 | 26,197 |

A board of 145 layers with tokens does not fit: about 125 do, and it takes two reads. A board of 145 layers with library links is at the edge: at the size of the 141 board it would take about 24,100 characters. The cause why an agent stopped is assumed: the note asked to read on "before you rely on it". It now says how many layers are still to come and to call now; not tried with a model.

Measured in Penpot (2 January 2027): a fill and a stroke keep a colour of 3 or 6 hex digits and refuse 4, 5, 7 and 8 ("Value not valid"), so the writing tools take 3 or 6 only, and see-through goes into the opacity field (SRS-10 FR-1.11).

`src/utils/__tests__/pageParts.test.js` (29 tests, among them the pages of AC-15, a screen of 130 layers, 200 random pages and `get-page` on 1,505 layers with the plugin's handler) passes. Run on 2027-01-02: `npm run test:formal:srs37` (20,000 traces of 30 steps) and `npm run test:formal:srs37:mutants` (the model did not change). **Not run at that point:** the part of AC-15 in Penpot with a model, and whether agents read and write the short forms right.

**With a model, in Penpot, 2 January 2027** (part 6.25, test file, `gpt-6-luna`, level low, about $0.22):

- A screen of 135 layers came in one read, 3 of 3 (21,136 to 21,874 characters).
- A board of 221 layers took 3 reads, 3 of 3.
- A library colour was copied to a fill and a stroke, 3 of 3, with `api.modifyRectangle` in a script. The direct tool `modify-rectangle` was not tested.
- Colours of 3 and 6 hex digits were kept; others were refused by our message (SRS-10 FR-1.11).
- Left, small: shadows and gradients have no such message.

## 10. Order of work

The parts get their numbers from the orchestrator, in the execution plan. Proposal:

1. **Switches and rules** (FR-1 to FR-4): part 6.16, and the release notes in 7.1.
2. **A spike on undo and saving** (U-1, U-2, U-3, U-11; FR-5), then its repair. First, because U-1 and U-11 lose work.
3. **A repair of the end of a turn** (U-4, U-6, U-10; FR-6, FR-7, FR-12), with number 31 of §3. No spike: the cause was read in the code.
4. **A spike on the donut chart** (U-5), then its repair.
5. **A small spike on scripts** (U-8), then its repair.
6. **Page check and Change home** (U-7, U-9), after D-4.
7. **Reading a page in parts** (U-12; FR-13), after D-9. No spike: the cause was read in the code. It should make work on large pages cheaper (not measured), so it can go earlier.

## Results of part 6.24: spikes on U-5, U-7, U-8 and U-9

First done in Node and from the records of the runs, with no browser and no model: the stand-in for Penpot shows what our code writes, never what Penpot does. Then tried in Penpot with no model: U-8 and U-9 pass, and U-5 is proven there.

| Fault | Result | Shown by | Repair |
|---|---|---|---|
| U-9 | **Proven.** The list offered every board at the top of a page, so also a copy of a component. The originals themselves were already left out | `src/plugin/__tests__/dsReads.test.js`, "SRS-37 AC-12" | Built: a copy is marked and not offered |
| U-7 | **Proven.** The page check gets the layers and never the request. A screen with an asked part missing gets "No layout issues found" | `src/plugin/__tests__/reviewHandlers.test.js`, "SRS-37 FR-9" | Built on D-4 as provisional: the results of `check-layout` and `beauty-check` say that missing parts are not checked, and every agent compares a screen with the asked parts before it calls it done. The Page check row with no findings says it too: "Missing parts are not checked." |
| U-8 | **Proven in the stand-in.** An `api.*` call sets `penpot.flags.naturalChildOrdering` to false until it ends. Without `await`, the raw `appendChild` calls that run meanwhile put their shapes behind the others. Calls that overlap, also awaited together with `Promise.all`, left the flag false for the rest of the script, or set it back while a call still ran | `src/plugin/script/__tests__/awaitOrder.test.js` | Built: raw calls, reads and writes set the flag to true while they run, and the `api.*` facade counts the open calls: the flag goes back after the last one. Penpot reads `board.children` in one order and writes it in the other, so a script that assigns it turns the layers around; the script guide does not say it, for the room in the requests |
| U-5 | **Proven in Penpot**, 36 runs. `replace-color` from hex to hex, through `penpot.replaceColor`, also changed the stroke | See below | Built: the tool writes the colours itself |

**U-7, the texts that an agent or the user gets with no findings** (for FR-9.1): the result of `check-layout` ("No layout issues found in ..."), of `beauty-check` ("No findings.", "No beauty findings on the current page."), of `build-screens` (`layout: { errors: 0 }`, status `done`), the Page check row ("Page check: no findings on ..."), and step 4a of the Drawer ("until it reports no errors"). None of them said "complete"; the two tool results and the Page check row now also say what is not checked. The brief of `build-screens` already asks the Drawer to say what is missing. No such end step was found for the Designer (FR-9.2).

**U-5, what the records show.** The pictures of the 12 runs give the same count: a segment is out of place in 8 of them. It is always the segment that got the new colour. The four starting screens that were looked at have the chart in place, which suggests that the colour change moves it, not the drawing.

- In 3 of the bad runs the colour was changed by scripts only (no `replace-color` call succeeded and `modify-path` was not used).
- In 2 of the bad runs `replace-color` and `modify-path` were both used.
- In 1 good run `modify-path` was used and `replace-color` was not.
- The other 3 bad runs are in the second and third of the first pairs, and their records cannot be told. Of the four records of those two pairs, one has `replace-color` and `modify-path`, two have a script, and one has neither: its changes were made with `modify-board` and `modify-ellipse`.
- The records keep the names of the tools and not their arguments or the code of the scripts. Which run belongs to which picture is not certain for the first three pairs of runs.
- In Node, `replace-color` to a hex colour and to a library colour changed the colour of the stroke and no other key: the stand-in only imitated Penpot's `replaceColor`, so it could not show the fault.

**U-5, the cause, in Penpot (1 January 2027, no model).** Three donut charts made with `import-svg` (dashed circles, filled wedges, stroked arcs), one segment of each changed in four ways, 3 times each: 36 runs. Box, rotation and path did not change in any run, and after a reload 0 of 36 were different.

| Chart | `replace-color` hex to hex | `replace-color` to a library colour, `modify-path`, a script |
|---|---|---|
| Dashed circles | 3 of 3: `strokeAlignment` from unset to `inner` and `strokeStyle` from unset to `solid`; 12,656 of 34,613 outline pixels changed: the segment is drawn half a stroke width further in, and nothing says so | 9 of 9 only the colour; 4 outline pixels |
| Stroked arcs | 3 of 3 the same two values; 16 of 32,213 pixels, as in the other ways | 9 of 9 only the colour; 16 pixels |
| Filled wedges | 3 of 3 refused: "Penpot did not apply replacing #8A68FF on 1 shape(s)"; nothing changed | 9 of 9 only the colour; 14 of 48,965 pixels |

The likely reason for the wedges, not checked: Penpot matches the opacity too, and an imported fill may have none.

Limits: one segment, one colour pair and one size for each kind of chart; an older build was not run.

**Repair (FR-8.1, SRS-10 FR-4.4).** `replace-color` from hex to hex no longer calls `penpot.replaceColor`. It writes the fills, strokes, gradient stops and shadows itself, and of a text with several fills each stretch, and changes only the colour: every other value stays, also an unset one. Gradient stops of the colour now change too, also on a shape that has the colour only there. The result names how many shapes were changed in a gradient; a library colour leaves gradient stops alone. A write that changes the colour but loses another value of a fill or stroke (an image, the width of a side) or a token has its own sentence, "The colour changed on N shape(s), but another value was lost (...). Undo, or set it again.", apart from "Penpot did not apply replacing ...". Either failure also names the shapes that were changed. Tests: `src/plugin/api10/__tests__/donutColour.test.js`, with a stand-in whose `replaceColor` does what Penpot does. Tried in Penpot on 1 January 2027: the donut charts, 9 of 9 only the colour. It showed three further faults, repaired after it (SRS-10 FR-4.4, version 0.9): a shadow of another colour made the call fail; writing a stroke took its width token off, so the tool now puts tokens back and says which colour tokens are no longer followed; and a script over about 2,000 shapes was told it ran too long, so the tool now gives way to Penpot between shapes. Not tried in Penpot: these three repairs, gradient stops and texts with several fills.

**To try in Penpot, with no model.**

1. **U-5.** The same three charts and `replace-color` from hex to hex, 3 times each: only the colour changes, also on the wedges. Then the same on a board with a gradient and a shadow of the colour, and on a text with two colours.
2. **U-8.** In a script, on a new board: one raw ellipse; `api.createRectangle` without `await`; two raw ellipses; `await`; one raw ellipse. Read the order of the layers. Without the repair the two ellipses are behind the others; with it the order is that of the code. 5 runs each. Try the same on a board with a flex layout. Also 5 runs each: `await Promise.all` of three calls, then two raw ellipses; and `board.children = board.children.reverse()` while a call is not awaited, which changes nothing, as with no call running: Penpot reads `children` in one order and writes it in the other (3 of 3), so `board.children = board.children` reverses the layers. Time a script with 1,000 reads of raw shapes before and after the repair.
3. **U-9.** In a file with a copy of a component at the top of a page, click **Change home**: the copy is not in the list. In a throwaway file without the repair, choose the copy and write down what happens.
4. **U-7** (optional, with a model). A screen with a chart asked for, the chart removed before the last answer, 3 runs: does the answer call the screen done? This is the base number for AC-10.
