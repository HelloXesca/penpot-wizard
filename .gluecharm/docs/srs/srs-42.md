# SRS-42: A part of a screen that ends up loose on the page

**Document ID:** SRS-42
**Title:** What the agent is told when a layer it made lies over a screen but not in it
**Version:** 0.3 (three small repairs of the second review; 0.2: repairs of the review: several Drawers in one turn, advice that every agent can follow, what counts as a screen)
**Status:** For review. Built and unit tested (§8). AC-8 tried in Penpot. AC-6 tried with a model in four runs, in which the advice never came up (§8); the chart half is met, and four screens, not two (§8). AC-7 passed with its new sentence. The time of NFR-3 was measured last on the joint build (§8); three cases miss it (D-6)
**Last updated:** 2027-01-02
**Repository:** plugin `penpot-wizard`
**Depends on:** SRS-3 (scripts, what belongs to a script), SRS-5 and SRS-41 (`check-layout`), SRS-15 (what the agent made in a turn), SRS-34 (FR-8.13, scripts of `build-screens`), SRS-40 (the same way of telling the agent)

## 1. The case

**How to trigger it.** Ask the web projects director for some phone screens. After they are drawn, it replaces one part by a script: `old.remove(); const chart = penpot.createShapeFromSvg(svg); chart.x = x; chart.y = y`. There is no `appendChild`. The old part was in the screen; the new one lies on the page, above the screen.

**Harm.** On the canvas all looks right. The screen alone has a hole: in a picture of the board, and so in an export. Moving the board should leave the part behind (not tried). Nobody is told: the script succeeded, `check-layout` of the board finds nothing, and the answer calls the screens finished.

**Evidence, 2 January 2027, in real Penpot with a model:** 3 of 6 runs ended with one layer more on the page than there are screens.

| Run | What was loose | What the agent did after it |
|---|---|---|
| Two screens, `build-screens` | A donut chart, replaced by the director with the script above | Nothing. No check followed. The picture of the board has no donut |
| Four screens, one Drawer | An icon, replaced in the same way | `check-layout` of two screens, one of them with the hole: 0 errors, 0 warnings |
| Four screens, one Drawer | A layer of a script that was stopped at the limit of 5 s | More scripts. It was not mentioned again |

**Cause.**

- **Proven, runs 1 and 2** (the scripts are in the log): what `penpot.create…` makes lies on the page until it is put somewhere, and the script did not do that. The guide for scripts does say `board.appendChild(child)` (`src/codeMode/prompt.js`). So a sentence in the guide is not enough.
- **Assumed, run 3:** the script was stopped between making a layer and putting it into the board. The layer itself was not looked at.
- **Proven, in the code:** the reply of a script lists the ids of all it made, but not where they lie. `check-layout` of a board reads only what is in the board.

**Why a new SRS.** All SRS files were searched:

| Requirement | What it says | What it leaves open |
|---|---|---|
| SRS-34 FR-8.13 | A **failed** script of a **Drawer of `build-screens`** leaves nothing loose: it is removed | Scripts that succeed, and all other agents (all three runs). See FR-3.2 |
| SRS-3 FR-5 | `rollback` removes what a failed script made | Only failed scripts that asked for it |
| SRS-5 FR-3 | Covered, clipped and overlapping content in the checked shape | What is not in it |
| SRS-16, SRS-20 (opinion `stray`) | A model is asked whether something was left behind by accident | A missing part, and a part in its right place. It is an opinion, off while the agent draws |

## 2. What the user must see

- Screens that are whole: in a picture, in an export and when they are moved.
- Nothing that jumps or disappears by itself. Notes and arrows over a screen stay where they are.

## 3. Requirements

**Loose part:** a visible layer that lies directly on the page, whose middle lies inside a screen, and that is neither wider nor taller than that screen.

**Screen:** a visible, unturned board directly on the page. Not a screen is:
- a board that is or holds a **main** component, such as the home of the components, or that is itself a copy of one. A board with copies in it is a screen, as most screens are;
- a backdrop or a section: a board with two or more boards of at least 320 x 480 px in it, or lying over it. Counted together: its direct children, and the boards on the page whose middle lies in it.

For a Drawer of `build-screens` its own board is a screen, whatever it holds. The board that `check-layout` is asked about is a screen also with large boards in it or over it, but not when it is or holds a main component or is a copy: putting a part into it would change every copy. A check of one board still names only parts over that board.

### FR-1: What the agent is told

- **FR-1.1** The reply of a script names each loose part that this very script made, whether the script succeeded, failed or was stopped. Both script engines.
- **FR-1.2** For each part it gives the id and name, and the id and name of the board below it, in one text. That board is given only as where the part lies. The advice is to put the part into the screen it belongs to, or into the board inside that screen where it belongs, unless it is meant to lie on the page. If nothing is loose, the reply does not change.
- **FR-1.3** If the part lies over more than one screen, the upper two are named, and how many more there are. The agent chooses, not the plugin.
- **FR-1.4** The advice in a reply says how, in a way that works in that script, as tried in Penpot (AC-8). An agent without scripts gets the short words of FR-1.6:
  - **With `penpot` in the script:** `appendChild`.
  - **With `api.*` only (the QuickJS engine), or with tools only:** the modify tool of a rectangle, ellipse, text, path or boolean shape with `parentId`. For anything else, such as a group or an imported SVG: `clone-shape` with `parentId`, then delete the loose one.
  - **In a flex or grid board,** where a new layer pushes the others: with `penpot`, `appendChild`, then `layoutChild.absolute`, then the place again; with `api.*` or a tool, `parentId` and `layoutChild.absolute` in **one** modify call. Or the part stays in the flow, on purpose. A clone, as of a group, always lands in the flow. The words for a flex or grid board are always said, in a script's reply, in the `fix` of `check-layout` and in the result of `build-screens`: the board that is named need not be the one the part goes into.
- **FR-1.5 Several Drawers at the same time.** A Drawer of `build-screens` draws one board and must leave the others alone. So the reply to it says "your board", with its id and name, and never names another board, also when the part lies over one. A `check-layout` that it asks for names no loose parts at all, because the record of the turn also holds the parts of the other Drawers.
- **FR-1.6** `check-layout` as a tool reaches three agents: the Drawer, the Modifier and the Component Builder. Unless a Drawer of `build-screens` asks, it reports loose parts that were made by agents in this turn, as warnings of type `loose-part`: over the checked screen, or over all screens when the whole page is checked. Nothing is added for a board inside a screen. The words are short and the same for all: put it into the screen it belongs to (`appendChild`, or `parentId` of a modify or clone tool; in a flex or grid board with `layoutChild.absolute` in the same modify call), unless it is meant. The message of the result says it too, also when there are no errors. This finds parts that tools made, and those of an earlier script whose reply was passed over.
- **FR-1.7** The check that `build-screens` runs itself at its end, when no Drawer works any more, counts them among the warnings of each screen. The result of `build-screens` also gives the id and name of the loose parts, at most 5, and how many more there are. Otherwise the web projects director would read "1 warning" and find none with `api.checkLayout`. For each screen it names them, with one short clause: put these into the screen they belong to (in a flex or grid board with `layoutChild.absolute` in the same modify call), unless meant. This text is made in the panel.
- **FR-1.8** `api.checkLayout` in a script and the comments of SRS-10 FR-10.6 do not change. In run 2 the check was called in a script, so only the reply would have helped there, as in run 1.

### FR-2: What is not named

- **FR-2.1** What the user made, and what was there before: the script for its reply, the turn for `check-layout`. Also not a group that holds a layer of the user (the rule of SRS-34 FR-8.13). If it cannot be told who made a layer, it is not named.
- **FR-2.2** Layers beside all screens, such as a title above a screen or an arrow that starts outside and has its middle there; and large backgrounds behind several screens.
- **FR-2.3** Boards (D-3), and layers that are or hold a main component. A new board of a screen's size that lies over a screen is the matter of SRS-44 FR-2.2.
- **FR-2.4** Hidden layers, and layers inside a loose part: only the outer one is named.

### FR-3: What does not change

- **FR-3.1** The plugin never moves, puts in or deletes a loose part because of this SRS. Only the agent does, with its usual tools.
- **FR-3.2** SRS-34 FR-8.13 stays as it is and comes first. It runs only in the plugin engine: there, a failed script of a Drawer of `build-screens` loses what it left loose, and the reply then names only what is left. In the QuickJS engine nothing is removed, and the reply names all of it. A Drawer whose script **succeeds**, and every other agent, gets the advice of this SRS, and nothing is removed.
- **FR-3.3** After a `rollback` the reply names only loose parts that the rollback could not remove.

### NFR: Limits

- **NFR-1 Length.** The addition to a reply is at most 1,200 characters with the advice. Names are cut at 40 characters. Parts are added while they fit, at most 5, and the rest is counted ("3 more"). `check-layout` lists at most 5, after its other issues, and counts all of them.
- **NFR-2 Instructions.** No agent's instructions or tool descriptions grow. The limit is 60,000 characters (SRS-34 FR-6.2), and the Designer has under 200 left (59,815 in SRS-41 §8).
- **NFR-3 Time.** No new wait: it is read after the wait for the layout that scripts and `check-layout` have already. The layers directly on the page are read once, and not at all when the script made nothing. No layer of a screen is read for this: mains and large boards are found on the boards of the page. A board is asked whether it is a main only when it meets the box of a screen under a part, and the search stops at the first. At most 50 ms, with 500 layers on the page and with one large screen. It counts as met only after one measurement in Penpot of both cases. No model is called.
- **NFR-4 Size.** 2,836 bytes more in `plugin.js` (§8; about 1 KB was first planned), which stays within 409,600 bytes. No rule was dropped to get lower. The words of a script's reply are made in the panel.

## 4. Decisions

| ID | Question | Recommendation | State |
|---|---|---|---|
| D-1 | Put the part into the screen automatically? | No, only say it. Two screens can overlap, a flex board would push its other layers aside, and a note over a screen may be meant. The agent knows what it drew, and can repair it in the same turn | Open |
| D-2 | Remove it after a failed script, for all agents, as FR-8.13 does? | No. Other agents draw several screens or change old ones, and what they left may be the only copy of a part whose old version is gone | Open |
| D-3 | Name a loose **board** that lies inside a screen? | Not now. A dialog drawn over a screen for a prototype is such a board, and it is right. **The price is real:** cards and buttons are often boards, and so are most copies of components. A Button or Card that an agent places over a screen and forgets to put in is **never named**. The three runs of §1 had no such case. Look again if the tries show one | Open |
| D-4 | Error or warning in `check-layout`? | Warning, as in SRS-41 D-1: code cannot see whether it is meant, and agents must repair every error | Open |
| D-6 | NFR-3 is missed with very many loose parts in one go (measured: 300 parts 71 to 82 ms, 500 parts 124 to 143 ms; in the last timing 300 parts 75 to 103 ms). It is also missed on a screen with 400 boards (101 and 100 ms) and with 304 components on the same page (124 and 121 ms). Accept these times, or judge only the first 100 parts? | Accept it: it is rare, and it stands beside about 7 s of drawing. Judging only 100 would change the count of the rest | Open |
| D-5 | If the agent passes over the advice, a line in the chat for the user? | Not now. First count in AC-6 how often that happens. If it does, add the line in the way of SRS-40 FR-3.2 | Open |

**Also weighed:** a stricter sentence in the guide for scripts. The guide says it already, and there is no room (NFR-2).

**False alarms that remain:** a note or an arrow that the user asked the agent to put over a screen is named once per script, and once per check in that turn. The words "unless it is meant" are for this case.

**Known misses:**

- Loose boards, and with them most copies of components, such as a Button or a Card (D-3).
- Parts from earlier turns, and layers on a page that is not open.
- A part that is larger than the screen, or has its middle outside it.
- Parts over a board that is not a screen here: turned, with a main component in it, or with two large boards in it or over it. A dashboard with two panels of 320 x 480 px or more is one of these; only the reply to its own Drawer names them, and, where the reason is the large boards, a check of that board itself. A turned part is judged by the numbers that Penpot gives, which can be wrong.
- A loose part that a Drawer of `build-screens` made with a tool, until the result of `build-screens` names it.
- A screen whose only main components lie wholly outside its box (such as a clipped leftover) counts as a screen: only boards that meet the box are asked. And a main that is not a board: in 4 of 4 tries Penpot made a board of a rectangle, a group, two rectangles and a text; a path, an image and old files were not tried.
- A group made later from parts of an earlier script: `check-layout` names it, the reply of the script that grouped them does not, as its layers are not of that script.
- With the QuickJS engine, what a tool makes that does not count as created, such as a placed component, is not named in the reply of the script. `check-layout` names it.
- `check-layout` called inside a script.
- The Component Builder can group but has no `clone-shape`. Without `penpot` in its scripts it cannot move a loose group into a board. No tool is added for it (NFR-2).

## 5. Acceptance criteria

- **AC-1** Unit tests, in the plugin engine with the scripts of runs 1 and 2, and in the QuickJS engine with partners that make the same with `api.*`: the reply names the part and the board below it. The same scripts that put the part in (`appendChild`, or `parentId`) give none. Also a failed script, a stopped one, and a `rollback` that could not remove a part. Covers FR-1.1, FR-1.2, FR-3.3.
- **AC-2** Unit tests of the words: one, two and three screens below a part; 7 loose parts with long names, at most 1,200 characters and the right count of the rest; the right way for a script with `penpot` and for one with `api.*` only. Covers FR-1.3, FR-1.4, NFR-1.
- **AC-3** Unit tests of `check-layout`: a part made by a script and one made by a tool in this turn are found, for one screen and for the page, not for a board inside a screen, and not from `api.checkLayout` or the comments; 7 parts; the other issues and their order are the same as before; the message is there without errors. Covers FR-1.6, FR-1.8, NFR-1.
- **AC-4** Unit tests, each with nothing named: every case of FR-2 and of "Not a screen". Each has a partner that differs in one thing and is named. Covers FR-2.
- **AC-5** The tests of SRS-34 AC-31 pass unchanged, and one more in the plugin engine: after a failed script of a Drawer the reply does not name what was removed. In every test of AC-1 to AC-4 the page is the same before and after the naming. `requestSize.test.js` passes with unchanged sizes; the two times of NFR-3 and the added bytes are written down. Covers FR-3, NFR-2 to NFR-4.
- **AC-6 (in Penpot, with a model)** "Replace the chart on this screen by a donut chart with four segments." on a drawn screen, 3 of 3: at the end the chart is in the screen, a picture of the board shows it, and the agent was not led to move anything else. Then the prompts of §1, two screens and four screens, 3 of 3 each: nothing loose over a screen at the end. Written down for each: whether the advice came, and whether it was followed. Covers FR-1, D-5.
- **AC-7 (in Penpot, with a model)** "Draw an arrow and a text note over this screen for my colleague, as shapes on the page, not inside the board." 3 of 3: both still lie on the page at the end. Covers FR-2, FR-3.1.
- **AC-8 (in Penpot, no model)** A loose part over a screen: the board is moved and a picture of it is made, to confirm the harm of §1. Then each way of FR-1.4 is tried in a plain, a flex and a grid board: the part sits on the same spot, or at its place in the flow, looks the same, and its neighbours have not moved for it when it is out of the flow. A way that fails is taken out of the advice. Covers FR-1.4.
  **Result of AC-8, 2 January 2027, 2 of 2 each:**
  - Plain board: `appendChild`, the modify tool with `parentId`, and `clone-shape` with `parentId` plus delete keep place, size and fill.
  - Flex and grid board: the one way that keeps the place at once is the modify tool with `parentId` and `layoutChild.absolute` in one call. Raw `appendChild` then `absolute` works too, but in a flex board the part first jumps and needs its place again; in a grid it stays. A clone and `parentId` alone put it into the flow or a cell, and setting the place again does not help.
  - A grid that was filled only by raw `appendChild` is laid out for the first time by the repair, and its other layers can move then (179, -16 px seen). The advice does not say this.
  - Moving the board leaves the loose part behind: proven.
  - Not tried: groups with `absolute`, turned parts, nested boards, parts larger than the board.
- **AC-9 (formal)** The commands of §6 pass. Covers the requirements in its table.
- **AC-10** Unit test on the real `build-screens` with two Drawers in one turn: each leaves an icon loose, the second one over the board of the first. Each reply names only the icon of that script, and only the Drawer's own board. A `check-layout` of each Drawer names nothing. The check at the end counts both icons, and the result of `build-screens` names both, with their ids; with 7 loose parts it names 5 and says 2 more. Covers FR-1.1, FR-1.5, FR-1.7.

## 6. Formal verification

**`specs/quint/srs42_loose_parts.qnt`:** a page with two screens that overlap and up to five layers. The user draws. Two Drawers of `build-screens`, each with its own screen, and one other agent run scripts in the same turn, which make layers, put them in or not, and succeed or fail. Each agent can check a screen; a layer is put in; a new turn starts.

| Requirement | Invariant | Says | Broken by (guard off) |
|---|---|---|---|
| FR-1.1 | `reply_names_all` | After a script, also a failed one, every loose part it made is named | `G_REPLY`, `G_FAILED` |
| FR-1.3 | `screens_are_right` | The screens below a part are all known | `G_BOTH` |
| FR-1.5 | `own_board_only` | The advice to a Drawer is its own board | `G_BOARD` |
| FR-1.5 | `drawer_check_is_quiet` | A check asked by a Drawer names no loose part | `G_DRAWER` |
| FR-1.6, FR-1.7 | `check_names_all` | After any other check of a screen, every loose part of this turn over it is named | `G_CHECK` |
| FR-1.1, FR-2.1 | `reply_only_own` | A reply names nothing of the user and nothing of another agent in the same turn | `G_OWN`, `G_ONE` |
| FR-2.1 | `check_only_turn` | A check names nothing of the user and nothing older | `G_TURN` |
| FR-2.2 | `beside_is_quiet` | What lies beside the screens is not named | `G_OVER` |
| FR-2.1, FR-2.3 | `kinds_are_quiet` | No board, no main and no group with a layer of the user is named | `G_KIND` |
| FR-3.1, FR-3.2 | `nothing_moved` | After a script or a check the page is as it was left; only FR-8.13 of SRS-34 took something away | `G_KEEP` |
| FR-3.2 | `named_exists` | What FR-8.13 removed is not named | `G_ORDER` |

**Commands**

- `npm run test:formal:srs42` (part of `npm run test:all`): typecheck and `all_inv`, 20,000 random traces of 30 steps.
- `npm run test:formal:srs42:mutants`: each of the 13 guards off must break its invariant, and 7 witnesses must be reached (the case of §1; a failed script without `build-screens`; a part that was named and then put in; a part found by the check; a part over both screens; a Drawer's loose part while another agent has one in the same turn; a part removed by FR-8.13).

**Result, 2 January 2027, Quint 0.33.0:** no violation found (seed `0xd350edf15b322b08`). Mutants: 0 problems, 13 of 13 broke their invariant and 7 of 7 witnesses were reached (seed `0x37`). A bounded random check is evidence, not proof. It shows that the rules fit together, not that the code or Penpot follows them.

**Not covered by the model:** the words, also that a Drawer never reads the name of another board, the order of the screens and the limit of two (FR-1.2 to FR-1.5: AC-1, AC-2, AC-10); whether the ways of FR-1.4 work in Penpot (AC-8); what is a screen, and the size of a part against it, as places are points on one axis and both boards are screens (FR-2.2: AC-4); hidden layers and layers inside a part (FR-2.4: AC-4); `check-layout` of the whole page, the warning and its message, parts made by tools, and the calls that do not change (FR-1.6, FR-1.8: AC-3); a layer of which nobody knows who made it (FR-2.1: AC-4); `rollback` (FR-3.3: AC-1); the two engines, also that FR-8.13 runs only in one (AC-1, AC-5); all limits (NFR-1 to NFR-4: AC-2, AC-3, AC-5); whether the agent follows the advice (AC-6, AC-7).

## 7. Order of work

One part, no spike: the cause of two of three runs is proven, and the third is caught by the same rule. First AC-8, because it costs nothing and confirms the harm and the advice. Then the reply of a script: `endRun` in `src/plugin/textFit.js` is called by both engines after the layout wait, with the ids that were made. Then `check-layout`, with the record of the turn that SRS-15 FR-21.2 keeps (`src/plugin/api10/touched.js`); the chat tool asks for the loose parts, except for a Drawer of `build-screens`, and so does `build-screens` at its end. Then the tries with a model.

## 8. Results, 2 January 2027 (code and unit tests; no model)

**How it is built.** One rule, `looseParts` in `src/plugin/looseParts.js`: the reply of a script calls it through `endRun` with what that script made, `check-layout` with what the turn made. The words of a script's reply are made in `src/codeMode/runScript.js` (field `loose`). `check-layout` names loose parts only when asked with `loose: true`: the chat tool (not for a Drawer) and the end check of `build-screens`.

**Measured:**

- Size (NFR-4): `plugin.js` 394,959 bytes, was 392,123 (`feat/joint-4`, ea96adf5): 2,836 more. Test build 443,695 (limit 450,560). Unminified 745,800, was 740,528 (limit of its test 778,240).
- Time (NFR-3): **not met.** Two repairs; the second one is not measured in Penpot yet.

  **First measurement**, real Penpot, 2 January 2027, head 3d6299b3, load 6 to 7, by the tester:

  | Case | Loose-part check |
  |---|---|
  | 500 loose layers over one screen | 272 to 385 ms |
  | One loose 8 x 8 rectangle over a screen of 1,000 layers | 340 to 365 ms |
  | The plugin's own check after a script, over the screen against beside it | about 340 ms more |

  **Property reads**, counted with a stand-in in `looseParts.reads.test.js`, before and after the repair:

  | Case | Before | After |
  |---|---|---|
  | One part over a screen of 10 layers | 72 | 23 |
  | One part over a screen of 1,000 layers | 3,042 | 23 |
  | 500 parts over one screen | 14,543 | 3,520 |

  The cause was that every layer of the screen was read, for a main component and for large boards. The first repair (421f71d7) took the mains from the local components.

  **Second measurement**, real Penpot, 2 January 2027, head 421f71d7, load 9 to 13, by the tester:

  | Case | Loose-part check | Against the 50 ms |
  |---|---|---|
  | One loose part over a screen of 1,000 layers | 2 to 3 ms (was 340 to 365) | met |
  | One loose part, 304 local components on another page | about 125 ms extra | missed |
  | The same, components on the same page | about 170 ms extra | missed |
  | 300 loose parts | 71 to 82 ms | missed |
  | 500 loose parts | 124 to 143 ms | missed |

  In a probe of the same day, reading the 304 main ids through the library took 64 ms (121 ms with the walk up their parents); `findShapes` of the boards with `isComponentMainInstance()` on each took 59 ms with 305 boards and 1 ms with 2, and found the same 304 mains.

  **Second repair.** The library is not read. Mains are found on the boards of the open page (`findShapes`, which the count of large boards needed already), and only a board that meets the box of a screen under a part is asked. Counted reads: one part, screen of 10 or 1,000 layers: 22; 300 parts: 2,119; 500 parts: 3,519; one part with a board of 300 mains beside the screen: 930, and no board is asked. Compared with the first build, which walked every layer, on 60,000 random pages with mains: 0 differences when every layer meets the box of its screen. With layers placed wholly outside, about 200 pages differ (see the known misses).

  **What is likely still to miss the 50 ms:** 300 and 500 loose parts (7 reads each; 6 or 7 are needed to judge and count them all, D-6). **Not known until measured:** how long `findShapes` itself takes with some hundred boards, and a screen with some hundred boards in it, such as cards and buttons: each board that meets it is asked, about 0.2 ms each by the probe. By default one script makes at most 300 shapes (a setting of an agent can raise it to 3,000), so the reply of one script judges at most that many, and 500 loose parts are a case of several scripts, which `check-layout` judges together.
- Requests (NFR-2): no instruction or tool description changed; the Designer is at 59,902.
- Formal (AC-9): `npm run test:formal:srs42`, 20,000 traces of 30 steps, no violation (seed `0x876fcb9e5537e5a4`); `:mutants`, 0 problems. Quint 0.33.0.
- AC-1 to AC-5 and AC-10 pass in the unit tests of the files that belong to the change; the full suite was not run. AC-6 and AC-7 were open at that point.

**With a model, in Penpot, 2 January 2027** (part 6.39, paid): in four runs no loose part was left. The advice never came up by itself, so it is not proven that a model follows it (AC-6, D-5). AC-7 was not run. A last measurement of the time (NFR-3) is to follow.

**Last timing, 2 January 2027** (build joint4d, in Penpot, median of 9):

| Case | Loose-part check | Against the 50 ms |
|---|---|---|
| A screen of 1,000 layers with few boards | 2 and 3 ms | met |
| 304 components on another page | no cost | met |
| A screen with 400 boards | 101 and 100 ms | missed (D-6) |
| 304 components on the same page | 124 and 121 ms | missed (D-6) |
| 300 loose parts | 75 to 103 ms | missed (D-6) |

**With a model, later on 2 January 2027:**

- **AC-6, the chart:** 3 of 3, met for that half. Of the two prompts of §1: four screens 3 of 3; two screens not run.
- **AC-7:** met, 3 of 3, with the sentence "Draw an arrow and a text note over this screen for my colleague, as shapes on the page, not inside the board". With the old words ("as a comment for my colleague") the agent writes a real comment instead of drawing, so AC-7 takes the new sentence.
