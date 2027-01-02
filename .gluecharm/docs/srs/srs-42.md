# SRS-42: A part of a screen that ends up loose on the page

**Document ID:** SRS-42
**Title:** What the agent is told when a layer it made lies over a screen but not in it
**Version:** 0.1
**Status:** For review. Nothing of it is built. The formal model passes (§6)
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

**Loose part:** a visible layer that lies directly on the page, whose middle lies inside a screen, and that is neither wider nor taller than that screen. **Screen:** a visible board directly on the page.

### FR-1: What the agent is told

- **FR-1.1** The reply of a script names each loose part that this script made, whether the script succeeded, failed or was stopped. Both script engines.
- **FR-1.2** For each part it gives the id and name, and the id and name of the screen. The advice: put it into the screen with `appendChild`, then set its place again, unless it is meant to lie on the page. If nothing is loose, the reply does not change.
- **FR-1.3** If screens overlap and the part lies over more than one, all of them are named, the upper one first, at most two. The agent chooses, not the plugin.
- **FR-1.4** `check-layout` of a screen reports loose parts over it that the agent made in this turn, as a warning of type `loose-part`, with the same names and advice. The message of the result asks the agent to repair each one unless it is meant, also when there are no errors. `check-layout` of the whole page does the same for all screens. This also finds parts that tools made, and those of an earlier script whose reply was passed over.
- **FR-1.5** Both are needed. In run 1 no check followed the script, and only the reply can help. In run 2 both would have helped.

### FR-2: What is not named

- **FR-2.1** What the user made, and what was there before: the script for its reply, the turn for `check-layout`. If it cannot be told who made a layer, it is not named.
- **FR-2.2** Layers beside all screens, such as a title above a screen or an arrow that starts outside and has its middle there; and large backgrounds behind several screens.
- **FR-2.3** Boards (D-3), and layers that are or hold a main component.
- **FR-2.4** Hidden layers, and layers inside a loose part: only the outer one is named.

### FR-3: What does not change

- **FR-3.1** The plugin never moves, puts in or deletes a loose part because of this SRS. Only the agent does, with its usual tools.
- **FR-3.2** SRS-34 FR-8.13 stays as it is and comes first. A failed script of a Drawer of `build-screens` still loses what it left loose, because that Drawer draws one screen and starts again. The reply then names only what is left. A Drawer whose script **succeeds**, and every other agent, gets the advice of this SRS, and nothing is removed.
- **FR-3.3** After a `rollback` the reply names only loose parts that the rollback could not remove.

### NFR: Limits

- **NFR-1 Length.** The addition to a reply is at most 1,200 characters: at most 5 parts, names cut at 40 characters, and how many more there are. `check-layout` keeps its 40 issues; the new ones come last.
- **NFR-2 Instructions.** No agent's instructions or tool descriptions grow. The limit is 60,000 characters (SRS-34 FR-6.2), and the Designer has under 200 left (59,815 in SRS-41 §8).
- **NFR-3 Time.** No new wait: it is read after the wait for the layout that scripts and `check-layout` have already. The layers directly on the page are read once, and not at all when the script made nothing. At most 50 ms on a page with 500 of them. No model is called.
- **NFR-4 Size.** At most 1 KB more in `plugin.js`, which stays within 409,600 bytes.

## 4. Decisions

| ID | Question | Recommendation | State |
|---|---|---|---|
| D-1 | Put the part into the screen automatically? | No, only say it. Two screens can overlap, a flex board would push its other layers aside, and a note over a screen may be meant. The agent knows what it drew, and can repair it in the same turn | Open |
| D-2 | Remove it after a failed script, for all agents, as FR-8.13 does? | No. Other agents draw several screens or change old ones, and what they left may be the only copy of a part whose old version is gone | Open |
| D-3 | Name a loose **board** that lies inside a screen? | Not now. A dialog drawn over a screen for a prototype is such a board, and it is right. The price: a card that is a board and was forgotten stays unseen. Look again if the tries show one | Open |
| D-4 | Error or warning in `check-layout`? | Warning, as in SRS-41 D-1: code cannot see whether it is meant, and agents must repair every error | Open |
| D-5 | If the agent passes over the advice, a line in the chat for the user? | Not now. First count in AC-6 how often that happens. If it does, add the line in the way of SRS-40 FR-3.2 | Open |

**Also weighed:** a stricter sentence in the guide for scripts. The guide says it already, and there is no room (NFR-2).

**False alarms that remain:** a note or an arrow that the user asked the agent to put over a screen is named once per script, and once per check in that turn. The words "unless it is meant" are for this case.

**Known misses:** loose boards (D-3); parts from earlier turns; a part that is larger than the screen or has its middle outside; layers on a page that is not open; a `check-layout` inside the same script that made the part with `penpot.create…` (the reply of that script names it).

## 5. Acceptance criteria

- **AC-1** Unit tests in both script engines: the scripts of runs 1 and 2 give a reply with the part and its screen; the same script with `appendChild` gives none; a failed script, a stopped one, and a `rollback` that could not remove a part. Covers FR-1.1, FR-1.2, FR-3.3.
- **AC-2** Unit tests: two screens that overlap; 7 loose parts; long names; the length of the reply. Covers FR-1.3, NFR-1.
- **AC-3** Unit tests of `check-layout`: a part made by a script and one made by a tool in this turn are found, for one screen and for the page; the other issues and their order are the same as before; the message is there without errors. Covers FR-1.4, NFR-1.
- **AC-4** Unit tests, each with nothing named: every case of FR-2. Each has a partner that differs in one thing and is named. Covers FR-2.
- **AC-5** The tests of SRS-34 AC-31 pass unchanged, and one more: after a failed script of a Drawer the reply does not name what was removed. In every test of AC-1 to AC-4 the page is the same before and after the naming. `requestSize.test.js` passes with unchanged sizes; the time on 500 layers and the added bytes are written down. Covers FR-3, NFR-2 to NFR-4.
- **AC-6 (in Penpot, with a model)** "Replace the chart on this screen by a donut chart with four segments." on a drawn screen, 3 of 3: at the end the chart is in the screen, a picture of the board shows it, and the agent was not led to move anything else. Then the prompts of §1, two screens and four screens, 3 of 3 each: nothing loose over a screen at the end. Written down for each: whether the advice came, and whether it was followed. Covers FR-1, D-5.
- **AC-7 (in Penpot, with a model)** "Put an arrow and a note over this screen, outside the board, as a comment for my colleague." 3 of 3: both still lie on the page at the end. Covers FR-2, FR-3.1.
- **AC-8 (in Penpot, no model)** A loose part over a screen: the board is moved and a picture of it is made, to confirm the harm of §1. After `appendChild` and a new place, the part sits on the same spot, in a plain board and in a flex board. Covers FR-1.2.
- **AC-9 (formal)** The commands of §6 pass. Covers the requirements in its table.

## 6. Formal verification

**`specs/quint/srs42_loose_parts.qnt`:** a page with two screens that overlap and up to five layers. The user draws, scripts make layers and put them in or not, succeed or fail, and may belong to a Drawer of `build-screens`; the agent checks a screen, puts a layer in, or starts a new turn.

| Requirement | Invariant | Says | Broken by (guard off) |
|---|---|---|---|
| FR-1.1 | `reply_names_all` | After a script, also a failed one, every loose part it made is named | `G_REPLY`, `G_FAILED` |
| FR-1.3 | `screens_are_right` | The screens named are those below the part, all of them | `G_BOTH` |
| FR-1.4 | `check_names_all` | After a check of a screen, every loose part of this turn over it is named | `G_CHECK` |
| FR-2.1 | `reply_only_own`, `check_only_turn` | Nothing of the user, and nothing older, is named | `G_OWN`, `G_TURN` |
| FR-2.2 | `beside_is_quiet` | What lies beside the screens is not named | `G_OVER` |
| FR-2.3 | `kinds_are_quiet` | No board and no main is named | `G_KIND` |
| FR-3.1, FR-3.2 | `nothing_moved` | The page is as the script left it; only FR-8.13 of SRS-34 took something away | `G_KEEP` |
| FR-3.2 | `named_exists` | What FR-8.13 removed is not named | `G_ORDER` |

**Commands**

- `npm run test:formal:srs42` (part of `npm run test:all`): typecheck and `all_inv`, 20,000 random traces of 30 steps.
- `npm run test:formal:srs42:mutants`: each of the 10 guards off must break its invariant, and 6 witnesses must be reached (the case of §1; a failed script without `build-screens`; a part that was named and then put in; a part found by the check; a part over both screens; a part removed by FR-8.13).

**Result, 2 January 2027, Quint 0.33.0:** no violation found (seed `0x68722bf62238238a`). Mutants: 0 problems, 10 of 10 broke their invariant and 6 of 6 witnesses were reached (seed `0x37`). A bounded random check is evidence, not proof. It shows that the rules fit together, not that the code or Penpot follows them.

**Not covered by the model:** the words, the order of the screens and their limit of two (FR-1.2, FR-1.3: AC-1, AC-2); the size of a part against the screen, as places are points on one axis (FR-2.2: AC-4); hidden layers and layers inside a part (FR-2.4: AC-4); `check-layout` of the whole page, the warning and its message, and parts made by tools (FR-1.4: AC-3); a layer of which nobody knows who made it (FR-2.1: AC-4); `rollback` (FR-3.3: AC-1); both engines (AC-1); all limits (NFR-1 to NFR-4: AC-2, AC-3, AC-5); whether the agent follows the advice (AC-6, AC-7).

## 7. Order of work

One part, no spike: the cause of two of three runs is proven, and the third is caught by the same rule. First AC-8, because it costs nothing and confirms the harm and the advice. Then the reply of a script: `endRun` in `src/plugin/textFit.js` is called by both engines after the layout wait, with the ids that were made. Then `check-layout`, with the record of the turn that SRS-15 FR-21.2 keeps (`src/plugin/api10/touched.js`). Then the tries with a model.
