# SRS-41: The layout check sees an icon or a button that is cut off

**Document ID:** SRS-41
**Title:** What `check-layout` says about small marks that a board cuts off
**Version:** 0.2
**Status:** For review. Built and unit tested (§8). Not yet tried in Penpot (AC-6, AC-7)
**Last updated:** 2027-01-02
**Repository:** plugin `penpot-wizard`
**Depends on:** SRS-5 (`check-layout`), SRS-10 (FR-10.6, comments from issues), SRS-15 (waiting for the layout), SRS-34 (fixes by code use the same analysis)

## 1. The case

**What happens.** An agent draws a phone screen with two round buttons in its header. The second one, a bell, is cut off on the right: a bit more than half of it can be seen. `check-layout` reports 0 errors, so nothing tells the agent to repair it.

**Harm.** The first thing at the top of the screen is broken, and it is left for the user to find.

**Evidence, 1 January 2027:**

- One picture of a screen drawn in Penpot. The cut is about 19 px inside the edge of the screen, so it is probably a board inside the screen, such as the header row, that cuts, not the screen itself. The layers were read later that day: the board that cuts is "Header" (x 20 to 370, y 24 to 82, clips, no layout). In it: a loose ellipse "Notifications button" (x 342 to 388) and a group "icon-bell" (a rectangle "base-background" and two paths, x 353 to 377). The group is a mark (FR-1). The ellipse alone is not (FR-2.4).
- Two saved pages in the repository hold the same fault: `real-dashboard.json` and its rebuilt copy `dashboard-rebuilt.json` (`src/utils/__tests__/fixScreens`). A round 48 px button starts 17 px above its header row, and the row cuts that part off. 65% of it is left.

**Cause, read in the code.** `toLayoutNode` in `src/plugin/layoutCheck.js` counts only texts and image fills as content, and only content is checked. An icon of paths and a circle is neither.

**Why a new SRS.** The code does what SRS-5 says. No SRS asks for more:

| Requirement | What it says | What it leaves open |
|---|---|---|
| SRS-5 §4 and FR-3.3 | Cut-off **content** is reported. Content is "a text, or a shape with an image fill" | Icons and buttons |
| SRS-5 FR-5 | The agent looks at a picture after the check | The agent may miss it. Whether it looked here is not known |
| SRS-17 §3.2, D-5 | Cut-off content stays with SRS-5 | The same |
| SRS-17 FR-3.2 (rule Q-2) | A part 0 to 8 px **inside** an edge is too close | A part that goes over the edge is quiet |
| SRS-16, SRS-20 (opinion `cut_off`) | A model is asked: "is a text or picture cut off by its box?" | Icons. It is an opinion, and no such model runs while the agent draws (SRS-20 FR-5.1) |

## 2. What the user must see

- An agent that draws a screen hears about a cut-off icon while it works, and repairs it before it says "done".
- Nothing new on designs that are right. A check that cries wolf makes the agent spoil good work.

## 3. Requirements

**Mark:** a board or group (also a component), at least 16 px on each side, without an image, that is one of these:
- **an icon:** at most 64 x 64 px, no text, and inside it a path, a boolean shape, or two or more painted shapes;
- **a button:** at most 240 x 64 px, one text, and a painted background.

### FR-1: What is reported

- **FR-1.1** `check-layout` reports a mark that is cut off as an issue of type `mark-clipped`. One issue per mark, for the outermost one, not one for each path in it.
- **FR-1.2** All clipping boards around the mark count, as for texts today: the screen, and a header or a card inside it.
- **FR-1.3** Cut off means: less than 90% of its painted area inside its own box can be seen, but something can be seen. A mark that is wholly outside is not reported (D-3).
- **FR-1.4** The issue names the mark, the board that cuts, the side, how many px are missing and how much can be seen. The advice: move it, together with what lies behind it, inside or make the board larger, and leave it if it is cut on purpose.

### FR-2: What is not reported

- **FR-2.1** A mark that sticks out of a board that does **not** clip, such as a badge on the corner of a card. Nothing is missing there.
- **FR-2.2** Shadows, and empty space around a drawing. Only painted shapes count for the area.
- **FR-2.3** Backgrounds and large groups: everything above the sizes of a mark. Marks inside a large group are checked one by one.
- **FR-2.4** Decoration: one plain shape alone (a circle, a rectangle, a loose path), and a mark with less than 50% opacity, counted with the layers above it.
- **FR-2.5** Drawings in a clipped board: a mark is quiet when the board that cuts it holds no text besides the mark. It is also quiet when that board is itself no larger than 64 x 64 px, such as the frame of an icon or a round picture.
- **FR-2.6** Carousels and scroll areas. Quiet is a mark at the end of a row (or column) of equal marks, when it is cut in the direction of the row and at least three whole ones stand before it: same size, same line, same gap, each within 2 px. Quiet is also a mark in a larger card or group that the same board cuts.
- **FR-2.7 No false alarms on the saved pages.** On the 21 pages in `src/utils/__tests__/fixScreens` the check gives exactly two `mark-clipped` issues: the button of §1, once on each of its two pages. A page that is added later must be looked at before its result is written into the test.

### FR-3: How it is reported

- **FR-3.1** Always a **warning**, never an error (D-1).
- **FR-3.2** When SRS-5 already reports the text of a button as cut off, the button gets no second issue.
- **FR-3.3** The issues of SRS-5 do not change: same types, severities and order. The new ones come after them, so they never push one out of the 40 that are listed.
- **FR-3.4** When there are `mark-clipped` issues, the message of the result tells the agent to look at each of them, also when there are no errors. The Drawer and the Modifier get one sentence: repair a cut-off icon or button unless it is cut on purpose. Today they are told to repair errors only.
- **FR-3.5** Only `check-layout` changes, and with it what calls it: scripts (`api.checkLayout`), `build-screens` and the comments of SRS-10 FR-10.6. The fixes by code of SRS-34 use `analyzeLayout` directly, and keep the results they have.

### NFR: Limits

- **NFR-1 Time.** The limits of today stay: at most 1 s of waiting for the layout (SRS-15 FR-1.6), at most 4,000 shapes (SRS-5 FR-3.8), and an answer within the 20 s that the panel waits for the plugin. The check has no limit of its own for the analysis. The new part walks the tree once, takes at most 20 ms for 4,000 shapes in the unit test, and reads from Penpot only one more property (strokes), only of shapes of at most 64 px without a visible fill.
- **NFR-2 Size.** `plugin.js` stays within 409,600 bytes, a limit that is never raised. About 30 KB are free with moving components off, and about 8 KB with it on. This part was to add at most 2 KB. It adds 2,682 bytes (§8): the limit for it is **provisional, up to 2.75 KB, for the owner to confirm with this SRS**.

## 4. Decisions

| ID | Question | Recommendation | State |
|---|---|---|---|
| D-1 | Warning or error? | Warning. Code sees that a mark is cut, not whether that was the idea. Agents are told to repair every error, so a wrong error would make them spoil a good design or go round in circles. SRS-5 would also call both known cases a warning (more than 50% visible). FR-3.4 makes sure that the warning is not passed over | Open |
| D-2 | When in doubt, report or stay quiet? | Quiet. The price: see "Known misses" | Open |
| D-3 | Report a mark that is wholly outside its board? | No. It may be parked there, or wait in a scroll area, and a picture shows no fault. Texts and images that are wholly outside stay an error (SRS-5) | Open |
| D-4 | The sizes (64 px, 240 px, 90%, 50%, three in a row) | Keep them as proposed; they fit the saved pages. Change them only with a page that shows why | Open |

**False alarms that follow from the rules (D-2, D-4).** Each is reported although it is probably meant:

- a carousel with only two whole items before the cut one;
- a row of chips of different widths, when the last one is cut in its padding;
- a grid of icons cut by the fold with only two rows, and the corner item of a grid cut in both directions;
- decoration of two or more shapes, or of paths, in a board with text: a leaf, confetti, pins at the edge of a map;
- two circles with a fill of a few percent: FR-2.4 counts the opacity of layers only, and any fill above 1% is painted;
- a cut icon that lies under an opaque sheet.

**Known misses, accepted with D-2:** a plain shape behind a mark, such as the round button under the bell of §1, is not reported although it is cut too (FR-2.4); the advice therefore says to move the mark together with what lies behind it, but the check is quiet once the mark alone is inside; only what lies in the box of a mark counts, so a part that sticks out of a board that is a mark, such as a badge, is not seen when only that part is cut; an icon whose shapes lie loose, not in a group or board; a bar or a header with icons only and no text; a mark in a larger group that does not clip and itself goes past the board (the rule for cards takes it); when one shape is checked, a cut by a board around that shape is not seen; the fourth of four equal buttons in a header; a mark in a header that is itself cut; an icon larger than 64 px.

## 5. Acceptance criteria

- **AC-1** Unit tests: the button of §1 is found with its board, side and 17 px; the same with a cut by the screen; a button whose label is whole; one issue for a mark with many paths. Covers FR-1.
- **AC-2** Unit tests, each with no issue: every case of FR-2.1 to FR-2.6, 90% visible, and wholly outside. Each has a partner that differs in one thing and is found. Covers FR-1.3, FR-2.1 to FR-2.6.
- **AC-3** A test over all the saved pages gives exactly the two issues of FR-2.7. Covers FR-2.7.
- **AC-4** Tests on the saved pages and on 45 issues of SRS-5: the SRS-5 issues are the same as before, and come first; a button with a cut-off label gives one issue; the results of `analyzeLayout` for the fixes by code are the same. The message and the sentence for both agents are there, and their size limits hold. Covers FR-3.
- **AC-5** 4,000 shapes within the time of NFR-1, and the number of reads is counted. `npm run check:plugin` passes with moving components off and on, and the added bytes are written down. Covers NFR-1, NFR-2.
- **AC-6 (in Penpot, no model)** First the layers of a header such as the one of §1 are read, to see whether its bell is a group, a board or loose shapes. If it is loose, the case is not solved by FR-1, and the product owner is asked again about D-2. Then `check-layout` on a cut-off bell gives the issue, and none after it is moved inside. Covers FR-1, FR-2.2.
- **AC-7 (in Penpot, with a model)** Three phone screens with two round buttons in the header: no cut-off button at the end, and nothing that was right is moved because of this warning. Covers FR-3.4. One more case: a small edit of something else on a screen with a carousel of two items and a decoration at a corner; nothing else may move.
- **AC-8 (formal)** The commands of §6 pass. Covers the requirements in its table.

## 6. Formal verification

**`specs/quint/srs41_icon_cut_off.qnt`:** the check as a pure function of a scene along one axis: a screen, a board inside it that may clip, one mark with an empty margin or shadow, a card around it, and equal marks before and after it. Any scene may follow, or the repair that the issue advises. The invariants speak about the scene, not about the steps of the check.

| Requirement | Invariant | Says | Broken by (guard off) |
|---|---|---|---|
| FR-1.1 to FR-1.3 | `cut_is_found` | An ordinary mark that is cut off is reported, also when a board inside the screen cuts | `G_INNER` |
| FR-1.3, FR-2.1, FR-2.2 | `whole_is_quiet` | A mark that can be seen whole is never reported | `G_CLIP`, `G_PAINT` |
| FR-1.3 | `little_is_quiet`, `gone_is_quiet` | At least 90% visible, or nothing visible: quiet | `G_PART`, `G_SOME` |
| FR-2.3 | `large_is_quiet` | Nothing large is reported | `G_SIZE` |
| FR-2.4, FR-2.5 | `decoration_is_quiet` | A plain or faint mark, or a board without text: quiet | `G_PLAIN`, `G_FAINT`, `G_TEXT` |
| FR-2.6 | `scroll_is_quiet` | The end of a row, or a mark in a card that is cut: quiet | `G_ROW`, `G_CARD` |
| FR-3.1 | `only_warnings` | Never an error | `G_WARN` |
| FR-3.2 | `one_finding` | No second issue for a button whose label is reported | `G_ONCE` |

**Commands**

- `npm run test:formal:srs41` (part of `npm run test:all`): typecheck and `all_inv`, 20,000 random traces of 30 steps.
- `npm run test:formal:srs41:mutants`: each of the 13 guards off must break its invariant, and 4 witnesses must be reached (cut by the board inside; cut by the screen; the end of a row; a mark in a card that is cut).

**Result, 1 January 2027, Quint 0.33.0:** no violation found (seed `0x3f242a4f4d057906`). Mutants: 0 problems, 13 of 13 broke their invariant and 4 of 4 witnesses were reached (seed `0x37`). A bounded random check is evidence, not proof. It shows that the rules fit together, not that the code follows them.

**Tried on the saved pages, 1 January 2027.** A throw-away script with the definition of a mark, FR-1 and FR-2.1 to FR-2.3 gave the two issues of FR-2.7 and no others. FR-2.4 to FR-2.6 can only take issues away; read by hand, they do not take away these two. Only these two pages hold any shape that a board cuts, so the saved pages say little about carousels and decoration. AC-2 tests those.

**Not covered by the model:** masks and clipping boards inside a mark (only what lies in the box of the mark counts; unit tests), and the rounding of fractional places (unit tests); what makes a shape a mark, a row or a faint layer (the model takes them as given; AC-1, AC-2); two axes and boards more than two deep (AC-1); the small boards of FR-2.5 (AC-2); the saved pages (FR-2.7: AC-3); the words of the issue and the message, the order of the list and what else uses the analysis (FR-1.4, FR-3.3 to FR-3.5: AC-4); time and size (NFR-1, NFR-2: AC-5); whether an agent follows the advice (AC-7).

## 7. Order of work

One part, no spike: the cause is read in the code. First the reading of AC-6, then the check beside `analyzeLayout` with AC-1 to AC-5, then the two sentences for the agents, then Penpot.

## 8. Results, 1 January 2027 (code and unit tests; no Penpot, no model)

**How it is built.** `clippedMarks` and `painted` in `src/plugin/layoutCheck.js`, called only by `handleCheckLayout`. At most 10 `mark-clipped` issues are listed after those of SRS-5; all are counted. The text of `fix` names the mark and the board; side, px and the share are fields of the issue (FR-1.4). The Drawer and the Modifier have the sentence of FR-3.4.

**Measured:**

- Saved pages (AC-3): exactly the two issues of FR-2.7, on `real-dashboard.json` and `dashboard-rebuilt.json`: "group1" cut by "board3", 16 px at the top, 65% seen. It is 16 px and not 17, because only painted shapes count (FR-2.2); the 17th px is an empty rectangle.
- The header of §1 (AC-6, as a unit test; the boxes of the two paths are assumed): with a text in the header, one issue for "icon-bell", at the right: 7 px and 75% seen when "base-background" has a visible fill; 3 px and 84% when it has none. The share is summed over the painted shapes, so it is not the 71% of the group's box.
- **The header of §1 without a text in it is quiet (FR-2.5).** Whether the real header holds a text has to be confirmed in AC-6.
- `analyzeLayout` gives the same result on all 21 pages as before this change (AC-4).
- Time (NFR-1): `clippedMarks` on 4,000 shapes takes about 10 to 15 ms in the unit test (999 of them marks that are cut). Strokes are read only for a shape of at most 64 x 64 px without a visible fill.
- **Size (NFR-2): 2,682 bytes more** (2,658 as built, and 24 for the words of `fix` changed on 2 January; the totals that follow are those of the build of 1 January), over the 2 KB first planned and within the provisional 2.75 KB, which the owner has to confirm. The limit of 409,600 bytes holds: 382,210 with moving components off (was 379,552), 401,949 with it on (was 399,291). Test build 430,945 (was 428,287; limit 450,560). Unminified 720,735 with moving off (was 716,222; limit 737,280). The texts were shortened first: `fix` and the added sentence of the message. No rule was dropped to get lower.
- Request sizes: Designer 59,815 (unchanged), Drawer 34,069, Modifier 27,278.
- Formal (AC-8): `npm run test:formal:srs41`, 20,000 traces of 30 steps, no violation (seed `0xc9f78d7149c71fe4`); `npm run test:formal:srs41:mutants`, 0 problems, 13 of 13 mutants and 4 of 4 witnesses. Quint 0.33.0. Tests in `markClipped.test.js` have a scene for each witness.

**Acceptance criteria:** AC-1 to AC-4 and AC-8 pass in the files that belong to the change; AC-5 passes with the provisional size above. The full suite was not run. AC-6 and AC-7 were open then.

**In Penpot, 2 January 2027:** AC-6 passes, 2 of 2, with no false alarm on seven other screens. AC-7 in part: in one repair by the model the header was made 18 px wider. The new screens and the small edit were not run.

**Left as it is:** `build-screens` tells the Drawer to go on only while `check-layout` reports errors, so a cut-off mark is repaired in its one round but does not start another.
