# SRS-28: Two card guardrails for the linter

**Document ID:** SRS-28
**Title:** Two card guardrails for the linter: merged surfaces (Q-11) and text on the card's edge (Q-12)
**Version:** 0.1
**Status:** Draft. D-1 and D-11 decided by the product owner; D-2 to D-10 proposed, to confirm by the product owner. Built; formal model checked (§10). Smoke test in Penpot passed on 2026-12-30 (§13)
**Last updated:** 2026-12-29
**Depends on:** SRS-15 (lint, finding format), SRS-17 (Q rules), SRS-20 (rule registry and settings)

## 1. Purpose

The product owner asked for two new warnings:

| What a designer sees | Numbers | Why the linter said nothing |
|---|---|---|
| A card of the same colour as the area above, below or beside it, and touching it. The card effect is lost: two surfaces that are separate things look merged | A white card that ends where its grey band ends, on a white screen: 0 px of the band past the card | No rule compares a card's colour with what is around it |
| Two cards of one colour that touch each other. They look like one card ("warn about two touching cards of the same color too") | Two white cards stacked with 0 px between them on a grey screen | The same |
| Text inside a card that starts exactly at the card's edge. It does not look professional | A text 0 px from the edge of its card | Q-2 reads 0 px as intended full bleed |

## 2. Current state (before this SRS)

- The paint stack is built only for the centre of a text (B-4).
- Shadows are not read.
- Q-2 advises "or make it touch the edge", also for a text.

## 3. Scope

**In:** Q-11 on the four edges of a card; Q-11 on cards of one colour that touch each other (FR-8), with the matching advice of B-3; Q-12; `paint.js` (what is painted at a point); shadows read when one of the two rules runs; Q-2's advice; the rule table and registry.

**Out:** a text nearly on the edge of a sibling rectangle; a text on the screen's edge; rounded corners; a card with three or four edges merged; website pages for the two rules (the info link opens the topic until they exist).

## 4. Definitions

- **Card:** a card or section unit, or a rectangle that holds later siblings (FR-2.1).
- **Band:** the area of another colour that the card stands on. **Covered band:** one that the card hides up to its edge, so nothing of it is seen beside the card.
- **Neighbour:** a shape of the card's colour that touches the card across the seam. **Peer:** a neighbour that is not itself a card and is meant to sit edge to edge with the card (FR-2.9).
- **Touching cards:** two cards of one colour whose facing edges meet with nothing between them (FR-8.2). A **cluster** is a set of cards connected by such pairs.
- **Seam:** the line where the band, or the card, ends. **Hair:** 0.5 px, the distance of a sample from a line.
- **Edge classes:** visible, merged, at the screen's edge, other.
- **Surface:** the box a text sits on. **Flush:** within 0.05 px of an edge. **Visible edge:** the paint just outside differs from the surface.
- **Same colour:** every channel differs by at most 2 of 255.

## 5. Functional requirements

### FR-1: Common

- **FR-1.1** Both rules are registered after Q-10 and before B-10T, level warning, on by default.
- **FR-1.2** The colour seen at a point is the top opaque paint in the card's screen, with clips and opacity.
- **FR-1.3** A sample that is unknown (gradient, image, path, blend, rotated, masked) gives no finding. A shape whose children were not read counts as its own colour when its fill is one opaque colour, else it gives no finding. A screen that was not read in full is skipped. Caps: 200 cards, 300 texts per run.
- **FR-1.4** Shadows are read only when one of the two rules runs, only on boards and rectangles; hidden, invisible (opacity below 0.04) and sizeless shadows are dropped. When one of the two rules runs, the strokes and shadows of context shapes are read too.
- **FR-1.5** Two colours are the same when every channel differs by at most 2 of 255.

### FR-2: Q-11 "Merged surfaces", detection (warning)

- **FR-2.1 Cards.** A card or section, or a rectangle that holds later siblings; wider and higher than 80 px; one opaque colour; standing on another colour. A wrapper on its own colour is not a card: that is one whose own colour is under it at its centre and just inside the middle of all four edges. So a card that sticks out of its band, even by more than half, is still a card, up to the limit in §11 (limitation 6). Controls, icons, screens and shapes drawn straight on the page are not cards.
- **FR-2.2 One edge is merged** when the card's colour runs through the seam: three inner samples (at 1/4, 1/2, 3/4 of the edge) a hair before the seam and a hair past the card's own edge all have the card's colour.
- **FR-2.3 The band** is more than 24 px across the seam (in height for the top and bottom edges, in width for the left and right), whether it is seen or covered: a thinner shape behind a card (the line of a stepper or a timeline, a divider) is not its band. It is seen beside the card (a different colour just before the seam, from a shape drawn before the card and under it). When nothing is seen beside the card, it is a shape the card covers that ends at the seam or before it. A full-width card in a band is found this way. A section that stands on a screen which goes on past it is not.
- **FR-2.4** With a band beside the card, the card's colour must go on past the card's width. So stacked rows of the same width are quiet.
- **FR-2.5** A line at the seam, past the card or in its last pixel, stops the finding.
- **FR-2.6** A stroke or any shadow of the card hides nothing: no finding. A stroke or a drop shadow of the band or the neighbour, at the seam, separates them. A stroke of the card's own colour, or fainter than 10%, does not count.
- **FR-2.7 The card.** The four edges are checked the same way. A finding needs one or two merged edges, and no merged edge with the card's colour beside it on an edge that is not merged. An edge at the screen's edge does not stop it. A side on which a touching card lies is not an edge of the card (FR-8.5).
  - Top and bottom, both merged, are reported. This also holds for a full-width card: its sides are at the screen's edge, so the two merged edges are all it can lose.
  - Three or four merged edges are quiet: that is a split layout, not a card.
- **FR-2.8** One finding per card, listing its merged edges; one finding per seam. The seam between two cards that are a touching pair is reported by FR-8 only.
- **FR-2.9 Peers are quiet.** This is for a neighbour that is not a card (for example 80 px or less on one side); two cards that touch are reported by FR-8. A neighbour is a peer when it is not above or below the card in the tree, its facing edge is at the seam (1 px), it shares one edge with the card across the seam (both starts or both ends, 1 px), and the longer of the two lengths along the seam is at most 2 times the shorter. So a header bar or a list row of 80 px or less beside its like stays quiet.
  - **Page chrome is quiet.** For a neighbour finding, when the card and the neighbour both lie on an edge of the screen (within 1 px), as a sidebar and a top bar do, they are meant to touch. A card that is not on the screen's edge and touches a full-width section is reported.

### FR-3: Q-11 message and fix (the finding for one card)

- **FR-3.1 Messages.** Per edge the kind (flush: the card ends where the band ends; overhang: it sticks out; neighbour: it touches a shape of its colour), the overhang, the gap to leave and the change.
  - `"<card>" merges with the area <above | below | left of | right of> "<band>": they touch and have the same colour`
  - `"<card>" sticks <n> px out of "<band>" onto an area of its own colour`
  - `"<card>" merges with "<neighbour>" <where>: they touch and have the same colour`
  - two edges: `"<card>" merges with what is next to it at the <right and bottom>: they touch and have the same colour`
- **FR-3.2** The gap is 16 px, or the card's inset in the band on the opposite side when that is 8 to 64 px. The change per edge is overhang plus gap. The text gives the options with px: shorter and taller for top and bottom, narrower and wider for left and right. A change that would leave the card 80 px or less is not offered: the text then names only the larger band, or only the gap to leave.
- **FR-3.3 One fix for all the merged edges:** the band's padding (a card placed by its layout, and only when the padding on that side is smaller than the gap: a padding that is already large enough changes nothing, the card overflows, so text only); else a smaller card (when its content keeps 8 px and it loses no more than half of its size on that axis and stays more than 80 px; what a background part holds, such as the cards of an unframed row, counts as content); else a larger band (when nothing is in the way and the grown band would not touch or merge with a shape of its own colour); else text only, when any edge is not safe. Changes are merged per shape.
- **FR-3.4** A fix with moves clears the card's finding and adds no Q-2, Q-5, Q-6, Q-11 (on any shape) or Q-12, with one exception (and the rounding case of limitation 14). A text that already sat on a card edge that could not be seen is reported by Q-12 once the fix makes the edge visible: the merged edge, or any edge of a part of the card that stuck out of its band (for example the left edge of a part that hangs out at the bottom). The text was on that edge before the fix, so it is a true finding that the fix reveals, not one that it creates.

### FR-4: Q-12 "Text on the card's edge", detection (warning)

- **FR-4.1 Surface:** an earlier sibling rectangle that holds the text, else the nearest ancestor with a fill or a stroke, looking through unframed wrappers; never a screen.
- **FR-4.2** A side is flush within 0.05 px. Free ends of a line and unknown sides are not checked. The three ranges are disjoint: Q-12 within 0.05 px of the edge, Q-2 above that and below 8 px, Q-6 outside.
- **FR-4.3** The edge must be seen: a stroke or a shadow, or another colour just outside. An edge at the screen's edge is not seen.
- **FR-4.4** A text that touches both top and bottom of a surface up to 80 px high is not reported on those two sides. The text's own box counts, measured or not, at any vertical align.
- **FR-4.5** One finding per surface, listing every flush text.

### FR-5: Q-12 message and fix

- **FR-5.1** `"<text>" touches the <left> edge of "<surface>"`, or `<n> texts touch the <left and top> edges of "<surface>": <names>`.
- **FR-5.2** The margin is the surface's own margin when it is 8 to 32 px (4 px in a control), else 16 px (8 px in a control).
- **FR-5.3** With a layout that places every flush text (the text, or its wrapper in the surface): its padding. Padding does not move a text placed absolutely. Else moves: the texts (or their wrappers) move in; a one-line measured text with no room gets narrower; top and bottom move the content and make the surface taller, never up to the end of its parent; and a shape drawn before the surface that overlaps it, wholly or in part, must go on at least 8 px past the new edge. No moves when they could cause another finding.
- **FR-5.4** A fix with moves leaves no Q-12 on the surface and adds no Q-2, Q-5, Q-6 or Q-11 (rare exception: limitation 14): when the card would have to grow past or near the end of what it stands on, the advice is text only.

### FR-6: Q-2's advice

Q-2 no longer says "or make it touch the edge" or ", or to 0" when the part is a text, or an unframed wrapper with a text on that side.

### FR-7: Rule table and settings

- **FR-7.1** Table entries, topics (Q-11 Finish, Q-12 Spacing); `stale` like the other geometry rules while the layout is pending.
- **FR-7.2** No migration of saved settings. The new rules read their defaults (Warning: Show me on, Send to agent on, End of turn off).
- **FR-7.3** The info link opens the topic on the index until the rule pages are published.
- **FR-7.4** The export lists 37 rules (43 with the six rules of SRS-24).

### FR-8: Q-11, touching cards (warning)

- **FR-8.1 Which shapes.** The cards of FR-2.1 (wider and higher than 80 px, one opaque colour, standing on another colour) with no stroke and no shadow of their own, checked or not. A finding needs at least one checked card in the cluster.
- **FR-8.2 Two cards touch** when their facing edges are within 1 px, they overlap along the seam by more than 1 px, their colours are the same (FR-1.5), and at 1/4, 1/2 and 3/4 of the overlap the card colour is seen a hair inside each card (and in the middle of a gap wider than a hair). A separator line, unknown paint, a contrasting stroke or a drop shadow of another shape at the seam stops it. Sizes may differ, and the two may have different parents.
- **FR-8.3 Quiet.** A card and its own ancestor or descendant; a shape inside another. Two cards that both lie on an edge of the screen (within 1 px): app chrome, and also page sections and lists that span the screen from edge to edge. A cluster whose outside is not another colour on at least two of its four sides (beside any of its cards, so the notch beside a shorter card counts; outside the screen does not): it does not look like cards.
- **FR-8.4 One finding per cluster** of connected touching cards, so a stack of 6 or a 3 x 3 grid gives one warning. It lists every card, with their deepest common parent as container. Message: `"<a>" and "<b>" touch and have the same colour, so they look like one card`, or `<n> cards touch and have the same colour, so they look like one: <names>` (the first three, then "and n more"). The key does not depend on the order of the cards.
- **FR-8.5 With the finding for one card.** A card that touches another is checked as if that card were part of it. No edge is reported between them, and that side does not count in the verdict of FR-2.7. Beside an edge, the band and the colour past the card are looked for past the whole run of touching cards on that side (only shapes that reach the card itself count there). So a row or a stack that also ends on its band's edge gives both findings at once: one for each card, and the touching one. A neighbour that is not a touching card keeps FR-2.
- **FR-8.6 Fix.** The gap is the most common gap the children of the common parent already use on that axis when it is 8 to 64 px, else 16 px.
  - All cards placed by one flex or grid parent: set its row gap, column gap or both (no moves to make; text only when the gap is already that large).
  - Placed freely, touching along one axis: move the later cards by the cumulative amount when there is room; else make the cards before each seam shorter (or narrower) when their content keeps 8 px and each stays larger than 80 px; else text only.
  - Text only also when the cards touch on both axes, or when a card hangs partly off a surface drawn under it.
  - A fix with moves clears the finding and adds no Q-2, Q-5, Q-6, Q-11 touching or Q-12; exceptions in limitation 18.
- **FR-8.7 B-3** (uneven spacing): when the gap it would advise is 0 (within 1 px) and two neighbours of the row that now touch are a touching pair of FR-8.2 to FR-8.4, it advises 16 px instead. Every other row keeps B-3's advice (full-width sections, white on white, cards with a stroke or shadow of their own, separators, rectangles that hold nothing), and so does every row when Q-11 does not run.

### Scope of a check

Both rules work at the scope of the check: the page at the end of a turn, or the shapes the agent asks about. The shapes around a target are read in less detail. A finding has the same key at every scope that reports it (see D-6 and limitation 2).

## 6. Non-functional requirements

- **NFR-1 Pure.** The rules do not use `penpot`.
- **NFR-2 Cost.** SRS-17's 15 ms budget for all Q rules on 2,000 shapes still holds.
- **NFR-3 Deterministic.** The same tree gives the same findings and keys.
- **NFR-4** Moving a design keeps the keys.
- **NFR-5** No finding on SRS-15's clean designs or SRS-17's clean Search Results screen.
- **NFR-6** One implementation for the four edges: a design turned a quarter gives the same findings with the sides turned.

## 7. Constraints and risks

The rules judge paint from samples on boxes. They prefer a miss to a false alarm, except where §11 says otherwise.

## 8. Decisions

- **D-1 (decided by the product owner, 2026-12-29: "also check left and right for merged surfaces")** Q-11 checks the four edges of a card.
- **D-2 (proposed, to confirm by the product owner)** Q-12 checks cards, sections and controls. It does not check the screen itself, icons, or a surface edge that is also the screen's edge.
- **D-3 (proposed, to confirm by the product owner)** A control (a surface up to 80 px high) may have a text that touches its top and bottom; its left and right are checked.
- **D-4 (proposed, to confirm by the product owner)** Thresholds: same colour within 2 of 255 per channel; samples 0.5 px from the line; a card is wider and higher than 80 px; a band is more than 24 px across the seam (so a 72 px header is a band, and a stepper line, a divider or an 8 to 24 px progress bar is not); "on the edge" means within 0.05 px; a shadow counts from 4% opacity, a stroke from 10%.
- **D-5 (proposed, to confirm by the product owner)** Default gap of the Q-11 fix: 16 px, or the card's opposite inset when it is 8 to 64 px. Default margin of the Q-12 fix: the box's own margin when it is 8 to 32 px, else 16 px (8 px in a control).
- **D-6 (proposed, to confirm by the product owner)** A shape whose children were not read counts as its own colour when its fill is one opaque colour. So the check on one shape can report a card that the page check does not, when a child of that shape covers the seam.
- **D-7 (proposed, to confirm by the product owner)** A stroke or any shadow of the card hides nothing. For the band and the neighbour only a stroke or a drop shadow at the seam counts.
- **D-8 (proposed, to confirm by the product owner)** Both rules are Warnings with Show me on, Send to agent on, End of turn off. Topics: Q-11 Finish, Q-12 Spacing.
- **D-9 (proposed, to confirm by the product owner)** The pages `q-11` and `q-12` do not exist on the website yet; the info link opens the topic on the index.
- **D-10 (proposed, to confirm by the product owner)** Limits of the verdict for one card: FR-2.9 (ratio 2, for neighbours that are not cards); three or four merged edges are not reported; a full-width card is reported when it covers a band of another colour that ends where the card ends, a plain full-width section is not.
- **D-11 (decided by the product owner, 2026-12-29: "warn about two touching cards of the same color too")** Two cards of the same colour that touch are reported (FR-8). This replaces the earlier proposal that touching peers are quiet. The details of FR-8 (what is quiet, one finding per cluster, the fix) are proposed, to confirm.

## 9. Acceptance criteria

| AC | Criterion | Test |
|---|---|---|
| AC-1 | Q-11 reports the merged card on each edge: flush, overhang, neighbour, corner, opposite edges, full width | `beautyQ11.test.js` |
| AC-2 | Q-11 is quiet: split layouts, plain sections, wrappers, peers that are not cards, lines, strokes and shadows, unknown paint | `beautyQ11.test.js` |
| AC-3 | The Q-11 fix (gap, smaller card, larger band, padding, none) clears the finding and adds no other; 2,000 random designs | `beautyQ11.test.js` |
| AC-4 | Q-12 reports texts on each edge of a surface; the three ranges with Q-2 and Q-6 | `beautyQ12.test.js` |
| AC-5 | Q-12 is quiet: free ends, unseen edges, screens, controls' top and bottom | `beautyQ12.test.js` |
| AC-6 | The Q-12 fix clears the finding and adds no other; 1,000 random designs | `beautyQ12.test.js` |
| AC-7 | Q-2 does not advise putting a text on the edge | `beautyQ2.test.js` |
| AC-8 | Paint, shadows, registration, settings and the scope of a check | `beautyPaint`, `beautyTree`, `beautyLintHandlers`, `beautyQuality`, `guardrailSettings`, `guardrailRules`, `guardrailExport` tests; scope in `beautyQ11.test.js` |
| AC-9 | Clean designs stay quiet; cost | `srs17Clean`, `srs17SearchResults`, `beautyQ11.test.js` |
| AC-10 | The code agrees with the formal model | `srs28.model.test.js` |
| AC-11 | Touching cards (FR-8): stacks, rows, grids, different sizes and parents, one finding per cluster; quiet cases; the fix by layout gap, move, shortening or text only, on random clusters; scope; B-3 | `beautyQ11Touching.test.js`, `beautyQ11.test.js` |

## 10. Formal verification

### Lean 4 model (`specs/lean/srs28/`)

Lengths are integers in 1/100 px.

| Definitions and theorems | Statement | Requirements |
|---|---|---|
| `Seam.same`, `same_refl`, `same_symm`, `same_monotone` | colours within a tolerance per channel | FR-1.5 |
| `merged`, `merged_sound`, `stacked_quiet`, `no_band_quiet`, `covered_band_merged`, `line_quiet` | one edge, from its samples | FR-2.2 to FR-2.5 |
| `report`, `report_sound`, `split_quiet`, `none_quiet`, `other_quiet`, `corner_reported`, `single_reported`, `full_width_reported`, `report_turn` | the card, from the class of its four edges | FR-2.7, NFR-6 |
| `lost`, `inside_quiet`, `fix_positive`, `shorten_gap`, `grow_gap`, `shorten_clears`, `grow_clears`, `fix_not_crowded`, `shorten_keeps_content` | the plain case and its two fixes | FR-2.2, FR-3.2 to FR-3.4 |
| `Touching.meets`, `touches`, `separator_quiet`, `shifts`, `seamsAfter`, `every_seam_gap`, `none_touches`, `seams_not_crowded`, `cut_gap` | touching cards on one axis: when two touch, and that after the move or the shortening every seam is exactly the gap, no pair of a run meets and the gap is not one Q-2 or Q-5 reports | FR-8.2, FR-8.6 |
| `Flush.flush_not_crowded`, `flush_not_out`, `crowded_not_out`, `one_below_lo`, `clear_quiet`, `fix_quiet`, `touch_is_flush`, `flush_sound` | Q-12, Q-2 and Q-6 on one axis | FR-4.2, FR-5.4, FR-6 |

40 witnesses (`example : ... := by decide`): 23 in `Seam`, 8 in `Flush`, 9 in `Touching`.

**Command:** `npm run test:formal:srs28` (= `cd specs/lean/srs28 && lake build`).
**Result (2026-12-29):** `Build completed successfully (11 jobs)`, no `sorry`, no warning. These are proofs, with no bounds: over all integers for the lengths, over every value of the samples and of the four edge classes for `merged` and `report`, and over runs of any length for the touching fix.

### Model-based test (`src/plugin/__tests__/srs28.model.test.js`)

The 40 witnesses run on the functions of the code (the `lost` and `report` ones also on `lintDesign`, with real trees), and the theorems on all 64 samples, all 256 cards and on random cases.
**Command:** `npx vitest run srs28.model`. **Bounds:** seed `0x5E280`, 300 cases per random property, lengths on a 0.25 px grid. **Result (2026-12-29):** 15 tests pass. Evidence, not proof.

### Not covered by the model

Which shapes are cards, surfaces and painters; rule registration and settings; purity, cost, determinism and stable keys; clean designs; paint stacking (opacity, clips, order); how the code classes an edge from the paint (the walk that finds the band's end, the covered band, the card's colour beside an edge); peers and page chrome; the wrapper test; strokes and shadows; which text sides are known; the choice between smaller card, larger band, padding and none, the merge of two edges into one fix, and the collision checks; messages; whether a design "looks merged" to a person.

**No formal check:** FR-8.1, FR-8.3, FR-8.4, FR-8.5, FR-8.7, FR-1.1, FR-1.2, FR-1.3, FR-1.4, FR-2.1, FR-2.6, FR-2.8, FR-2.9, FR-3.1, FR-4.1, FR-4.3, FR-4.4, FR-4.5, FR-5.1, FR-5.2, FR-5.3, FR-7.1, FR-7.2, FR-7.3, FR-7.4, NFR-1, NFR-2, NFR-3, NFR-4 and NFR-5. Unit tests cover them, except NFR-1, which is by construction and review.

**Only in part:** FR-8.2 (the meeting of the edges and that one bad sample stops it, not where the samples are taken), FR-8.6 (the arithmetic of the move and the shortening, not the choice of fix nor the collisions), FR-2.3 (not the walk that finds the band, nor the covered band beyond `covered_band_merged`), FR-3.3 and FR-3.4 (the plain case of one edge, not the choice of fix or the other rules), FR-4.2 and FR-5.4 (one axis, not which sides are known nor the moves), FR-6 (the ranges, not the message), NFR-6 (the verdict of the card only).

## 11. Limitations

1. A covered band cannot be told from a leftover. A plain section with a forgotten shape of another colour under it, of the same size, is reported. A full-width card drawn straight on the screen, with no band shape under it, is a plain section for the rule.
2. The check on one shape can report more than the page check (D-6): a child of an unread neighbour that covers the seam is not seen. With more than 300 context shapes in one parent the screen is skipped.
3. Peers use a ratio of 2, for neighbours that are not cards. A card that touches such a shape of its colour with no shared edge is reported. Touching cards are reported whatever their sizes, so a list and a detail panel that touch in one colour are reported.
4. A filled shape of the card that crosses the seam at 1/4, 1/2 or 3/4 of the edge hides the finding (a miss).
5. Rounded corners are ignored: samples use boxes.
6. Three or four merged edges are quiet, by design; so is a white card on a white screen, and a card about three quarters or more out of its band: its side samples then read as merged too, so three edges are merged (a 200 px high card on a dark hero is reported 148 px out and quiet 152 px out). Two shapes of one colour that both lie on the screen's edge and only touch are taken for page chrome and are quiet, also when they are meant to be separate cards; so are full-width sections or lists that touch each other.
7. Many fixes are text only: in the random runs about a third for Q-11 and half for Q-12.
8. Q-12 is exact. A text 1 to 7 px inside a sibling rectangle is reported by no rule.
9. The website repository has no pages for `q-11` and `q-12`; do not copy a new `guardrail-rules.json` there before its content check allows unpublished rules.
10. A card less than a hair past its band's end may be reported as "flush" with overhang 0; the fix still leaves exactly the gap.
11. A Q-11 fix can be followed by a Q-12 finding on the same card: a text that sat on an edge nobody could see (FR-3.4).
12. A card that hangs out of a band of 24 px or less is not reported (a miss). This is the price of not taking lines for bands (FR-2.3, D-4).
13. A tab higher than 80 px that joins its panel is reported, as touching cards.
14. Rare exceptions to FR-3.4 and FR-5.4, seen by the reviewer in random designs: positions rounded to 0.1 px can leave 7.97 px between two cards, which Q-5 reports (6 of 1,877 fixes); and a text that already lay below its card can be reached by the card when it gets taller, which Q-6 reports (1 of about 4,600 fixes).
15. Rows higher than 80 px drawn as cards of one colour with no separator are reported, by design. So are a header and a body drawn as two touching boxes of one colour.
16. A check of a few shapes sees only the cards it reads: a touching card in another parent can be missed, or the cluster can be smaller than in the page check, with another key.
17. The touching fix is text only when the cards touch on both axes (most grids), when a card hangs off a surface, or when the cards can neither move nor get shorter. Applying the fixes one by one then ends with text-only findings.
18. A fix can be followed by a finding for one card that was not reported before, in random layouts with cards partly off their bands: 9 of 3,785 touching fixes with moves (about 0.2%), and 10 of 1,454 when cards also overlap. None in rows and stacks inside their band (9,532 and 5,563 fixes, margins 0, 16 and 40 px, even and uneven sizes); the reviewer found 1 in 2,532 there, a row over a shape of its colour that is narrower than the row. A Q-12 finding can be revealed in the same way (limitation 11).
19. Two cards of one colour that overlap by more than 1 px are not touching cards, and often no rule reports them.
20. In a layout whose parent has a fixed height or width, the gap set by the touching fix can push the last card onto the parent's edge, which Q-11 then reports. FR-8.6 promises no new finding only for a fix with moves.
21. False alarms that follow from "over 80 px": a highlighted column in a comparison table with cells over 80 px, white cells in a zebra row of that height, and centred page sections on grey.
22. A separator 2 px off the seam does not count as one, so those rows are reported.

## 12. Implementation notes (as built)

| Requirements | Files |
|---|---|
| FR-1.2, FR-1.3, FR-1.5 | `src/plugin/beautyRules/paint.js` |
| FR-1.4 | `src/plugin/beautyTree.js`, `src/plugin/lintHandlers.js` |
| FR-2, FR-3 | `src/plugin/beautyRules/q11MergedSurfaces.js` |
| FR-8.1 to FR-8.6 | `src/plugin/beautyRules/q11Touching.js`, `q11MergedSurfaces.js` |
| FR-8.7 | `src/plugin/beautyRules/b3UnevenSpacing.js` |
| FR-4, FR-5 | `src/plugin/beautyRules/q12TextOnEdge.js`, `quality.js` (`wraps`) |
| FR-6 | `src/plugin/beautyRules/q2EdgeCrowding.js` |
| FR-1.1, FR-7 | `beautyRules/index.js`, `shared.js`, `beautyLint.js`, `src/utils/beautyRulesInfo.js`, `guardrailRules.js`, `guardrailExportFixtures.js` |

Results on 2026-12-29, Node 26: `npx vitest run` passes. Random fix runs: Q-11 for one card, 2,000 designs, 379 fixes with moves and 265 text only, all of the 4 one-edge and 6 two-edge cases; Q-12, 1,000 designs (some with a band under a part of the card), 267 with moves and 334 text only; no failure other than the revealed Q-12 findings that FR-3.4 allows; touching cards, 2,000 designs, fixes: 389 layout gap, 695 move, 274 shorten, 642 text only; rows and stacks in a band, 1,000 designs, 2,384 fixes applied one after another with no new finding. Q-11 and Q-12 on 250 cards in about 3,750 shapes: about 10 ms; Q-11 on 200 touching cards: about 6 ms.

## 13. Smoke test in Penpot

2026-12-30, build 16:20:07Z of `93ccae0`. **Pass.** On a page made for the test:

- Q-11 was given for two cards that touch ("Card A" and "Card B") and for a card in a band ("Card in band" in "Band").
- Q-12 was given for "Text on the edge", which touches the left edge of "Card C".

Only the finding texts were read. No agent was asked to repair them.
