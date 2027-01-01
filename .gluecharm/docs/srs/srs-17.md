# SRS-17: Visual quality rules for the linter

**Document ID:** SRS-17
**Title:** Ten visual quality rules (side margins, edge crowding, empty space, spacing rhythm, crowded neighbours, text that does not fit, incomplete repeats, card paddings, small targets and text, nested corner radii) added to the SRS-15 linter, with the same findings, suggestions and switches
**Version:** 0.4 (2027-01-01: FR-7.1 measures a text against its own box by its lines)
**Status:** Implemented, merged to `main` (PR #20, `841eb08`). D-1 to D-8 implemented as proposed, still to confirm (product owner). Formal model checked (§10); model-based tests AC-9 pass. Spec corrections and choices in §12
**Last updated:** 2027-01-01
**Changes:** v0.4: FR-7.1, after the re-review: the lines are counted from what the bounds have beyond the letters (1.3 x size), and with sizes or line heights mixed the bounds are used.
v0.3: FR-7.1. `textBounds` are as tall as the letters, taller than a line when the line height is small, so one line of 20 px in a box of 24 px (bounds 26 px) was reported. The own box is now judged by lines x line height, with the same function as SRS-40 (`linesBox`). On the saved real pages this drops 54 of 57 findings, each a text whose lines fit its box (§12.5).
**Depends on:** SRS-15 v0.8 (lint engine, design units, finding format, suggestions, Guardrails tab; committed as `e87b7c8` and `635bce1`), SRS-5 (layout check)

---

## 1. Purpose

SRS-15's linter finds near-misses: a label 2 px off centre, edges 1 px apart, gaps of 16, 16 and 19 px. It treats anything further apart as intended. That leaves out a family of problems that are not near-misses but still make a design look unfinished. They are about **margins and space**, not beauty, and they add to the overall quality.

The case that started this SRS is a mobile screen, "Search Results" (390 px wide), drawn by an agent. The linter reported nothing, but a designer sees six problems at once (sizes measured from the picture, ±2 px):

| What a designer sees | Numbers | Why SRS-15 says nothing |
|---|---|---|
| The parts use three different side margins | title, subtitle, "12 doctors found" and the Sort chip at 22 px; search field and "View map" at 35 px; the two cards at 2 and 3 px | B-2 reports edges at most 2 px apart; 22 and 35 px are "intended". B-10 scores the line family with the fewest lines (the centres line up). B-2, B-3 and B-10 skip parts placed by a flex layout |
| The cards almost touch the screen's edges | 2 px | No rule measures the distance to the parent's edge |
| Card 2 is half empty | 15 px above its content, 60 px below | B-1 checks only centred boxes, and treats a gap more than 3 × the other as intended (SRS-15 FR-2.4). B-11 does not compare the cards: their parts differ |
| The vertical spacing has no rhythm | gaps of 20, 12, 4, 16, 42 and 27 px | B-3 reports only gaps that are almost equal; B-9 counts only flex gaps |
| The Sort chip nearly touches Card 1 | 4 px | Nothing measures crowding |
| The time pill's text is garbled | "Today," and "2:30 PM" drawn over each other | Text overlap is SRS-5's `check-layout`, which only the agent sees (SRS-15 D-5) |

This SRS adds ten rules, **Q-1 to Q-10**, for this family. They run in the same engine as B-1 to B-11 and give the same findings, which go to the same list under the message box, the same suggestions to the agent and the same Guardrails switches. Nothing else in SRS-15's flow changes.

### 1.1 Where the rules come from

| Source | Rule |
|---|---|
| Layout grids and the "content column" (Material Design 3 layout: margins 16 px on compact screens, 24 px on medium; Apple HIG layout margins) | Q-1 side margins, Q-2 edge crowding |
| Gestalt proximity and the "inner padding ≤ outer margin" rule of thumb | Q-3 empty space, Q-5 crowded neighbours, Q-8 card paddings |
| Spacing scales (4 / 8 px grids, Material and IBM Carbon) | Q-4 spacing rhythm |
| WCAG 2.2 SC 2.5.8 (target size, minimum 24 × 24 px); Apple HIG (44 pt), Material (48 dp) | Q-9 targets |
| Concentric corners (Apple HIG, "inner radius = outer radius − padding") | Q-10 nested radii |
| SRS-5's layout check (text overlap) and the case above | Q-6 text fit, Q-7 incomplete repeats |

## 2. Current state (before this SRS)

| Aspect | Today | Evidence |
|---|---|---|
| Lint engine | `lintDesign(root, options)` runs every rule of `RULES` on the plain tree; a rule is `{ id, name, levels, need, siblings, run(ctx), summarizer?, unitScores? }` and reports drafts through `ctx.report` | `src/plugin/beautyLint.js`, `src/plugin/beautyRules/index.js` |
| Units and roles | page, screen, section, card, control, icon; `managed` marks parts placed by a flex or grid layout | `src/plugin/designUnits.js`, SRS-15 FR-19 |
| Tree fields | box, fills (solid, gradient, image), strokes, `borderRadius`, `clip`, `opaque`, text fields with `textBounds`, flex `layout`, `dir`, `alignItems`, `justifyContent`, gaps and paddings, `absolute`, component flags; each read only when a rule's `need` asks for it | `src/plugin/beautyTree.js` |
| Helpers | `findRows` (rows and columns, FR-4.1), `mode`, `union`, `containsBox`, `overlap1d`, `outlined` (a card with a fill, stroke or background child, in B-6), `scopeParents`, `siblingGroups`, `TOLERANCES` | `beautyRules/b3UnevenSpacing.js`, `b6Proximity.js`, `parts.js`, `shared.js` |
| Rule table | `BEAUTY_RULES` (id, name, levels, description, default Show and Suggest) feeds the list and the Guardrails tab | `src/utils/beautyRulesInfo.js` |
| Layout check | `analyzeLayout` finds covered, clipped, outside-parent content and text overlap, for the agent's `check-layout` | `src/plugin/layoutCheck.js` (SRS-5) |
| What is not measured | Distance from a part to its unit's edge; the set of margins of a unit; empty space in a box; the number of different gaps; crowding between framed boxes; touch target size; nested radii | — |

## 3. Scope

### 3.1 In scope
- Ten rules, Q-1 to Q-10 (FR-2 to FR-11), as modules of `src/plugin/beautyRules/`, registered in `RULES`.
- Their entries in the rule table, under a heading "Quality" in the Guardrails tab (FR-12).
- Their tolerances in `TOLERANCES` (D-3).
- The tree fields they need, read only when they run (FR-1.3).

### 3.2 Out of scope
- Changes to the findings list, the suggestion flow, the log, ignoring, `look-at`: Q findings use SRS-15's as they are.
- Responsive behaviour (constraints, how margins change with the screen width).
- Safe areas, status bars and fixed bottom bars of a device.
- Covered, clipped and outside-parent content: still SRS-5 only. Only text collisions and overflow come in (Q-6, D-5).
- Fixing findings automatically.
- Rotated shapes, paths and booleans as units (as in SRS-15).

## 4. Definitions

SRS-15's definitions apply (unit, part, role, owner, finding, warning, hint). New terms:

| Term | Meaning |
|---|---|
| **Framed** | A shape whose edges are visible: a visible solid, gradient or image fill, or a visible stroke, or a board or group whose bottom child is opaque and contains all the others (the `outlined` test of B-6). A top-level board (a screen) is always framed: its edge is the screen's edge. |
| **Inset** | The distance from a part's box to one edge of its unit's box, inside: left `x0 − U.x0`, right `U.x1 − x1`, top, bottom. |
| **Margin** | The inset of a part on a side where the part is anchored (FR-2.1). |
| **Full bleed** | An inset of at most `eps` (0.05 px): the part touches the edge on purpose. |
| **Content box** | As SRS-15 FR-2.2: for a text, the box of its glyphs (`textBounds`) when known. |
| **Padding** | The inset of a framed box's content (the union of its parts that are not its background) from the box's edges. |
| **Visible boxes of a part** | The part's own box when it is framed, a text or an image; otherwise (an unframed board or group used as a wrapper) the visible boxes of its children, down to 3 levels. |
| **Mobile screen** | A screen (top-level board) at most 480 px wide (D-6). |

## 5. Functional requirements

### FR-1: Common to all Q rules
- **FR-1.1 Engine.** Each rule is a module `beautyRules/q<n><Name>.js` exporting a rule object with the SRS-15 shape and `id: 'Q-<n>'`, appended to `RULES` after B-11 and before B-10T. Findings use the SRS-15 FR-9 format, owners (FR-19.4), copy merging (FR-2.6), keys (FR-7.2) and sorting unchanged.
- **FR-1.2 Units and roles.** Rules run on design units in scope (SRS-15 FR-19.8). None runs inside an icon. Q-1, Q-3 and Q-4 skip units with fewer than 2 parts.
- **FR-1.3 Fields.** A rule's `need` lists the field groups it reads (`fills`, `strokes`, `radius`, `text`, `textBounds`, `layout`). No new Penpot reads are added except as listed in FR-12.3.
- **FR-1.4 Layout-managed parts.** Unlike B-2, B-3 and B-10, the Q rules measure layout-managed parts too: they judge the result, not how it was placed. The fix text then names the layout setting (padding, gap, sizing), not a move (FR-2.4, FR-4.4, FR-5.4, FR-6.4).
- **FR-1.5 Tolerance.** Lengths within `eps` (0.05 px) are equal, as in SRS-15 FR-1.4. All limits are in `TOLERANCES.q1` to `TOLERANCES.q10` (D-3).
- **FR-1.6 Not twice.** A pair already reported by B-2 (edges at most 2 px apart) is not reported again by Q-1 as a separate margin: Q-1 groups values within 2 px (FR-2.2). A box that B-1 checks as a centring container (SRS-15 FR-2.1) is not checked by Q-3.

### FR-2: Rule Q-1, mixed side margins (warning and hint)
- **FR-2.1 Margins.** For each unit of role screen, section or card, with its box `U`, each visible part that is not the unit's background (a part containing all the others, or covering at least 90% of `U`) gives:
  - a **left margin** when its left inset is at most 25% of `U.w` and at most its right inset (it is anchored left);
  - a **right margin** when its right inset is at most 25% of `U.w` and at most its left inset;
  - both when both insets are at most 25% of `U.w` (a wide part).
  For a text, the content box is used; the free edge of a text (its right edge when left-aligned and not wrapping in a fixed box, and so on, as SRS-15 FR-3.1) gives no margin. Full-bleed insets give no margin. *(v0.2, N-3)* A part gives a left (right) margin only when no other non-background part of the unit lies between it and that edge on the same rows (an avatar in front of a text column: only the avatar gives the left margin).
  *(2027-01-01, SRS-34 part 6.3)* **What lies on a card gives no margin**, on either side: a part that lies on an earlier framed part of the unit, no text (it is not larger, and its centre or most of its area is on it: also a badge over a corner and letters wider than their tile), when that part does not span the unit (it is more than `eps` from its left or right edge). Its place is the card's matter; the card itself gives its margins as before, as do parts on a bar from side to side (at most 120 px high) or on the unit's background. The off-centre case (FR-2.5) follows. The key of a changed finding changes, so a user's "ignore" of it is lost once. A part that covers at least 90% of `U` is the background and no card, also when it stops short of the edges. A floating button (round, 40 to 96 px, in the lower right corner of a part ten times its size) is not taken to lie on it. **Items spread over a band give no margin either:** three or more of one size side by side with equal steps, lying on a framed part from side to side that is at most 120 px high (a tab bar; a background over the whole screen is no bar). Their places come from each other, not from the edges. **Known limit:** real differences between parts on one card are not reported any more, for example three blocks at 24, 40 and 56 px on a flat sheet with 16 px margins (under 90% of `U`), or texts at different left edges on a flat card.
- **FR-2.2 Groups.** All margins of the unit (left and right together) are sorted and grouped: neighbours that differ by at most `near` (D-3: 2 px) are one group. `k` is the number of groups.
- **FR-2.3 The rule.** `k = 1`: nothing. `k = 2`: a **hint** (an inset call to action is sometimes meant). `k ≥ 3`: a **warning**. The finding is owned by the unit.
- **FR-2.4 Message and fix.** `"<unit>" uses <k> side margins: <a>, <b> and <c> px`, listing each group's value (its most common member) and its parts. The target margin `m` is the group used by the most part sides; a tie goes to the group of the topmost part, then the larger value. *(v0.2, N-23)* Groups whose value Q-2 would report as crowded (`eps < m < lo`) are ranked after all others, so Q-1's fix never creates a Q-2 finding. Fix: `Use <m> px on both sides`, with `fix.moves` giving each other part's `dx` (and `width` for a wide part). For a flex unit: `Set the side padding of "<unit>" to <m> px and let these parts fill the width`.
- **FR-2.5 Off-centre wide part (warning).** A wide part (both margins) whose left and right margins differ by more than `max(1 px, 2% of U.w)` and less than half of the larger, in a unit that is not a flex board B-1 already checks: `"<part>" is <d> px off centre in "<unit>": margins <l> and <r> px`. Fix: move it `d = |l − r| / 2`.
- **FR-2.6** The verdict does not depend on where the unit is (translation), on mirroring it, or on the order of its parts.

### FR-3: Rule Q-2, too close to the edge (warning)
- **FR-3.1 Pairs.** For each framed unit (any role but icon) and each of its visible parts that is not its background: each of the four insets.
- **FR-3.2 The rule.** A warning when an inset `d` has `eps < d < lo` (D-3: `lo` = 8 px; 4 px when the unit is a control). Full bleed (`d ≤ eps`) and clear margins are quiet. Free edges of texts are not checked (FR-2.1).
- **FR-3.3** One finding per part, naming every crowded side.
- **FR-3.4 Message and fix.** `"<part>" is <d> px from the <side> edge of "<unit>"`. Fix: `Move it to <m> px from the edge, or make it touch the edge`, where `m` is the unit's most used margin (Q-1) when it is at least `lo`, else `lo` (see SRS-28 FR-6).

### FR-4: Rule Q-3, empty space in a box (warning)
- **FR-4.1 Boxes.** Framed units of role card or section with at least one part besides the background. Not: B-1 containers; flex boards whose `justifyContent` (column) or `alignItems` (row) centres the content on the vertical axis; boxes with an image part covering at least 50% of the box (a hero or a photo card); boxes in a row of siblings of the same height (within 2 px), where equal heights are the point of a row.
- **FR-4.2 The rule.** With the top padding `t` and the bottom padding `b` of the content (both ≥ 0), a warning when `b > 2t + slack` or `t > 2b + slack` (D-3: `slack` = 8 px).
- **FR-4.3** Horizontal empty space is not checked here: inside a card, the side margins are Q-1's job (the card is a unit).
- **FR-4.4 Message and fix.** `"<box>" has <b> px of empty space below its content and <t> px above` (or the other way). Fix when the space is below: `Set its height to <h> px`, where `h` makes the bottom padding equal to the top one (`fix.height`). When the space is above: `Move the content <t − b> px up and set the height to <h> px`. For a flex board: `Set its height to fit the content`.

### FR-5: Rule Q-4, spacing rhythm (hint)
- **FR-5.1 Gaps.** For each unit of role screen, section or card: the largest column of its parts (SRS-15 FR-4.1, axis y), at least 3 parts, and its positive gaps (overlaps are left out). For a flex column, its `rowGap` counts once.
- **FR-5.2 Too many gaps.** The gaps are grouped as in FR-2.2 with `near` = 1 px. A hint when there are more groups than the role's limit (D-3: screen 4, section 4, card 3).
- **FR-5.3 Off the grid.** A hint when a gap is not a multiple of 4 px while most gaps of the unit are (as SRS-15 FR-16.4, which covers flex gaps only).
- **FR-5.4 Message and fix.** *(v0.2, N-25: one Q-4 hint per unit; with only off-grid gaps the message is `"<unit>" has a vertical gap off the 4 px grid: <g> px`, fix `Use multiples of 4 px`.)* `"<unit>" uses <k> vertical gaps: <list> px`. Fix: `Use a spacing scale such as 8, 16, 24 and 32 px` with, per gap, its nearest value on the 8 px scale (at least 8 px), in `fix.moves`.
- **FR-5.5** Gaps that B-3 reports (almost equal) are still counted here: B-3's fix makes them one value, which lowers `k`.

### FR-6: Rule Q-5, crowded neighbours (warning)
- **FR-6.1 Pairs.** For each parent in scope (as SRS-15 `siblingGroups`, but layout-managed parts included and at most 200 children): pairs of sibling parts that are neighbours on one axis (they overlap on the other by more than `eps`, and no other sibling lies between them). Each part is taken as its visible boxes (Definitions), so a chip inside a header wrapper is compared with the card below the header.
- **FR-6.2 The rule.** A warning when the gap `g` between two visible boxes of the pair has `eps < g < lo` (D-3: 8 px; 4 px when both are inside one control) and at least one of the two boxes is framed. Two plain texts close together are line spacing, not crowding.
- **FR-6.3** One finding per pair of parts, for its smallest gap.
- **FR-6.4 Message and fix.** `"<a>" is <g> px from "<b>"`. Fix: `Leave at least <lo> px between them (move "<b>" <lo − g> px <direction>)`, moving the later one in reading order; for a flex parent: `Set the gap of "<parent>" to at least <lo> px`. *(v0.2, N-32)* In a flex or grid parent, all crowded layout-managed pairs give one finding (the fix is one setting).

### FR-7: Rule Q-6, text that does not fit (warning)
- **FR-7.1 Overflow.** *(v0.2, N-37: only texts with `textBounds`; against its own box, the width when not auto-width, the height only when fixed.)* A text whose content box (`textBounds`) is wider than its own box or, when fixed, whose lines are taller than it, or whose lines stick out of its nearest framed ancestor inside the same unit (a label wider than its pill), by more than `eps`. *(v0.3, v0.4)* The height of the lines is the number of lines x line, where line = font size x line height, and never more than the bounds; they are centred on the bounds. The number of lines is 1 + (bounds height − 1.3 x font size) / line, rounded, at least 1. Without a font size or line height, and when either is mixed in the text, the bounds are used. Against the own box only the height counts, not where the bounds start, which depends on the letters. Collisions (FR-7.2) keep the bounds.
- **FR-7.2 Collision.** Two visible texts in the same unit (direct parts, or inside the same control) whose content boxes overlap by more than `eps` on both axes. The order of the two does not matter. At most 300 texts per lint (as B-4).
- **FR-7.3** Texts whose content box is unknown (SRS-15 FR-2.2) use their own box, and only for collisions.
- **FR-7.4 Message and fix.** Overflow: `"<text>" is <d> px wider than "<frame>"`, fix `Make "<frame>" <d + 2·padding> px wider, or shorten the text`. *(v0.2, N-38)* `padding` is the frame's layout padding; when the content sticks out on one side only, the frame grows by `d + padding`, the inset the text keeps on its anchored side. Collision: `"<a>" and "<b>" are drawn over each other`, fix `Move "<b>" below or beside "<a>", or merge them into one text`.

### FR-8: Rule Q-7, incomplete repeats (hint)
- **FR-8.1 Repeats.** Sibling framed units whose sizes are within 2 px of each other, and whose part type sequences are not equal but one is a subsequence of the other, with at least 2 parts missing.
- **FR-8.2 The rule.** A hint on the unit with fewer parts: `"<b>" has <n> parts where "<a>" has <m>; the space for the rest is empty`. Fix: none (it is a content decision), text: `Add the missing parts, or fit "<b>" to its content`.
- **FR-8.3** Owned by the repeats' parent. Component copies with the same main are not compared (their missing parts are hidden layers, SRS-15 FR-2.6).

### FR-9: Rule Q-8, card paddings (hint)
- **FR-9.1 Values.** In each screen: the framed units of role card that it holds, at any depth, with their left and top paddings (FR-4 definitions). *(v0.2, N-33, N-34)* Cards of control size (at most 80 px high and 480 px wide, such as a pill with two texts) are left out; a padding counts when it is above `eps`, at most 25% of the card's side, and the card does not centre its content on that axis.
- **FR-9.2 The rule.** The left paddings, then the top paddings, are grouped with `near` = 2 px. A hint when either has 2 or more groups: `Cards in "<screen>" use <left|top> paddings <a> and <b> px` (v0.2, N-35: one hint per screen and side). Near-misses within 2 px are B-11's.
- **FR-9.3 Fix.** `Use <the most used> px inside every card`.

### FR-10: Rule Q-9, small targets and small text (warning and hint)
- **FR-10.1 Targets.** On mobile screens (D-6): every unit of role control, and every framed shape whose name contains button, btn, tab, chip, link or toggle (any case). *(v0.2, N-45)* Texts are not targets; a named shape inside a control is not a second target; "table" does not match `tab`; the target must lie inside a screen at most 480 px wide (a control drawn as a top-level board is not judged). The size is `min(width, height)`.
- **FR-10.2 The rule.** Size below 24 px: **warning** (WCAG 2.2 SC 2.5.8). Below 44 px: **hint** (Apple HIG and Material). Otherwise nothing. Text links are not targets here (their tap area is unknown).
- **FR-10.3 Text.** On any screen: a text of font size below 10 px gives a warning, below 12 px a hint.
- **FR-10.4 Message and fix.** `"<control>" is <h> px high; tap targets need at least 44 px` / `(24 px at the very least)`. Fix: `Make it <44> px high` (`fix.height`). Text: `"<text>" is <s> px; use at least 12 px`.

### FR-11: Rule Q-10, nested corner radii (hint)
- **FR-11.1 Pairs.** *(v0.2, N-48: the inner shape is not a text, has a uniform radius above 0 and is not a pill or circle; `rout` counts at most half the outer box's smaller side.)* A framed shape with radius `rin` inside a framed shape with radius `rout > 0` (its parent, or its unit's background), in a corner: its insets to the two sides of that corner are both at most `2 × rout`. `p` is the smaller of the two insets.
- **FR-11.2 Ideal.** `ideal = max(0, rout − p)`: the inner corner is concentric with the outer one.
- **FR-11.3 The rule.** A hint when `rin > ideal + slack` (D-3: `slack = max(2 px, rout ÷ 4)`). A smaller inner radius is never reported (square corners inside round ones are a style).
- **FR-11.4 Message and fix.** `"<inner>" has radius <rin> px in "<outer>" (radius <rout> px, <p> px away); concentric corners need <ideal> px`. Fix: `Set its radius to <ideal> px`.

### FR-12: Rule table and Guardrails tab
- **FR-12.1** `BEAUTY_RULES` gets ten entries, Q-1 to Q-10, with a `group: 'quality'` field (B rules: `group: 'beauty'`). Defaults: Show and Suggest on for all.
- **FR-12.2** The Guardrails rule table shows the Q rules under their own heading "Quality", after the B rules. Per-rule switches, defaults, reset and log work as SRS-15 FR-23 for them.
- **FR-12.3** Fields: Q-10 needs `radius` and Q-6 needs `textBounds`, which exist. No new Penpot read is needed.
- **FR-12.4** `GEOMETRY` in `beautyLint.js` (stale findings while text layout is pending) includes Q-1 to Q-8.

## 6. Non-functional requirements

- **NFR-1 Pure.** The rules are pure functions of the tree, with no `penpot`, as SRS-15 NFR-5.
- **NFR-2 Fast.** With the Q rules, a lint of 2,000 shapes stays under SRS-15 NFR-2's budget: at most 15 ms more in the panel test of 2,000 shapes. Q-5 is quadratic per parent and capped at 200 children; Q-6 at 300 texts; visible boxes at 3 levels.
- **NFR-3 Deterministic.** The same tree gives the same findings and keys, whatever the order of siblings with equal positions.
- **NFR-4 Invariant.** Moving a whole unit changes no Q finding; mirroring it left to right gives the mirrored findings (Q-1, Q-2, Q-3, Q-5, Q-6, Q-10).
- **NFR-5 No noise on clean designs.** The clean fixtures of SRS-15 (its AC fixtures without problems) give no Q warning.

## 7. Constraints and risks

| ID | Risk | Mitigation |
|---|---|---|
| R-1 | Q-1 is wrong on purpose-made layouts: an inset call to action, a sidebar, a full-bleed image among inset text | Full bleed is not a margin; two margins are only a hint; the log (SRS-15 FR-8) measures agreement per rule |
| R-2 | Q-3 flags cards that are tall on purpose (equal heights in a grid, a picture area) | Rows of equal height and image cards are skipped (FR-4.1); hints from the log can move it to a hint |
| R-3 | Q-5's visible boxes miss a crowding deeper than 3 levels | Bounded on purpose (NFR-2); deeper cases are left to the picture (`look-at`, SRS-16) |
| R-4 | Q-6 relies on `textBounds`, which can be stale right after an edit | SRS-15's `stale` flag covers it (FR-12.4) |
| R-5 | Q-9 cannot know what is tappable | Only controls and shapes named like controls; hints, not warnings, above 24 px |
| R-6 | Too many findings on one screen | SRS-15's cap (300) and sorting; the Q rules can be switched off per rule |

## 8. Decisions

| ID | Question | Proposal | Status |
|---|---|---|---|
| D-1 | New ids or more B rules? | New ids Q-1 to Q-10, grouped as "Quality", in the same engine and list | To confirm |
| D-2 | Defaults | All on, Show and Suggest | To confirm |
| D-3 | Tolerances | Q-1: near 2 px, anchor 25% of the width, background 90%. Q-2: 8 px (4 px in a control). Q-3: twice plus 8 px, image 50%, equal heights 2 px. Q-4: near 1 px, limits screen 4, section 4, card 3, grid 4 px, scale 8 px. Q-5: 8 px (4 px in a control). Q-7: size 2 px, 2 parts missing. Q-8: near 2 px. Q-9: 24 and 44 px; text 10 and 12 px. Q-10: corner zone 2 × r, slack max(2 px, r ÷ 4) | To tune with the log |
| D-4 | Should Q rules measure layout-managed parts? | Yes (FR-1.4): they judge the result. Fixes name the layout setting | To confirm |
| D-5 | Bring SRS-5's text overlap into the list? | Yes for texts only (Q-6), partly reversing SRS-15 D-5; covered and clipped content stay in `check-layout` | To confirm |
| D-6 | What is a mobile screen? | A top-level board at most 480 px wide | To confirm |
| D-7 | Q-1 with two margins: warning or hint? | Hint (R-1) | To confirm |
| D-8 | Should Q-2 and Q-1 both report the cards at 2 px? | Yes: Q-1 says the margins are mixed, Q-2 says which part is crowded and its fix | To confirm |

## 9. Acceptance criteria

| ID | Criterion | Requirements |
|---|---|---|
| AC-1 | A fixture of the "Search Results" screen of §1 gives: Q-1 warning (3 margins), Q-2 warning on both cards, Q-3 warning on Card 2, Q-4 hint (6 gaps), Q-5 warning (Sort chip and Card 1, 4 px), Q-6 warning (time pill), Q-7 hint (Card 2), Q-9 hint (Sort chip, 32 px) | FR-2 to FR-10 |
| AC-2 | The same screen with 16 px margins, fitted cards, gaps of 8, 16 and 24 px and a 44 px chip gives no Q finding | NFR-5, FR-2.4, FR-3.4, FR-4.4, FR-5.4 |
| AC-3 | Each rule has unit tests for: a reported case, a quiet near case on each side of each limit, the fix (applying `fix` makes the finding go away), translation and mirroring where NFR-4 says so | FR-2 to FR-11, NFR-4 |
| AC-4 | Q-1 and Q-3 report on a flex board whose children are placed by the layout, with a fix that names the layout setting | FR-1.4, D-4 |
| AC-5 | Q-3 is quiet on a row of three pricing cards of the same height with different content, and on a photo card | FR-4.1 |
| AC-6 | Q-5 compares a chip inside an unframed header group with the card below the group | FR-6.1 |
| AC-7 | The Guardrails tab lists the ten Q rules under "Quality", with working Show and Suggest switches | FR-12.1, FR-12.2 |
| AC-8 | SRS-15's clean fixtures give no Q warning; the 2,000-shape lint test stays within NFR-2 | NFR-2, NFR-5 |
| AC-9 | Model-based tests run the code's Q-1, Q-2, Q-3, Q-4, Q-6, Q-9 and Q-10 functions on the witness values of the Lean model and get the model's verdicts | §10 |
| AC-10 | `npm run test:all` and `npm run test:formal:srs17` pass | all |

## 10. Formal verification

The rules are pure functions of a few numbers, so they are modelled in **Lean 4** (CLAUDE.md: pure functions and data invariants). No new state machine is added: the suggestion flow is SRS-15's, covered by its Quint model.

Lean model: [`specs/lean/srs17`](../../../specs/lean/srs17) (Lean 4.37.1, core library only, no Mathlib). Numbers are integers in 1/100 px; the code uses floats with `eps` = 0.05 px (5 in the model).

**Command:** `npm run test:formal:srs17` (runs `cd specs/lean/srs17 && lake build`).
**Result (2026-12-20):** `Build completed successfully (19 jobs)`: 7 modules, 37 theorems, 28 `example`s checked by `decide`, no `sorry`, no warnings.

| Module | Rule | What it models |
|---|---|---|
| `Margins.lean` | Q-1, Q-8 | `clusters near xs` (groups of a sorted list), `verdict k` |
| `Edge.lean` | Q-2, Q-5 | `crowded eps lo d` |
| `Padding.lean` | Q-3 | `pads` of content in a box, `dead slack t b`, the height fix |
| `Rhythm.lean` | Q-4 | `tooMany near limit gaps` (with `clusters`), `offGrid` |
| `Overlap.lean` | Q-6 | `ov` (interval overlap), `collide`, `overflows`, `letters`, `lines`, `linesHeight`, `tooTall` |
| `Radius.lean` | Q-10 | `ideal rout p`, `pinched slack rin rout p` |
| `Target.lean` | Q-9 | `level w h size` |

**v0.4, not yet run:** `npm run test:formal:srs17` is still to be run (quiet window). `Overlap.lean` has 3 theorems and 10 `example`s with real sizes for the height of the lines (38 examples in all, each run on the code by `srs17.model.test.js`). Not modelled: the rounding of the code's floats, that lines are centred on the bounds and that mixed sizes use the bounds (unit tests in `beautyQ6.test.js`, which also run letters of 1.2 to 1.5 x size, line heights 0.8 to 3 and 1 to 12 lines).

### 10.1 Requirements covered

| Requirement | Theorems |
|---|---|
| FR-2.2, FR-2.3; NFR-4 | `Margins.clusters_pos`, `Margins.clusters_translate` (moving the unit changes nothing), `Margins.clusters_antitone` (a larger `near` never adds a group, so tuning D-3 is safe), `Margins.near_chain_one` (values within `near` steps are one margin: no double report with B-2, FR-1.6), `Margins.verdict_monotone` |
| FR-2.4 fix | `Margins.clusters_const`, `Margins.fix_quiet` (every part at `m` → quiet) |
| FR-3.2, FR-6.2 | `Edge.touching_quiet` (full bleed and touching are quiet), `Edge.clear_quiet`, `Edge.flagged_sound`, `Edge.lo_monotone` |
| FR-3.4, FR-6.4 fix | `Edge.fix_margin_quiet`, `Edge.fix_bleed_quiet` |
| FR-4.2; NFR-4 | `Padding.symmetric` (flipping the box gives the same verdict), `Padding.equal_quiet`, `Padding.flagged_sound`, `Padding.slack_monotone`, `Padding.pads_translate` |
| FR-4.4 fix | `Padding.fix_height`, `Padding.fix_quiet` |
| FR-5.2, FR-5.3 | `Rhythm.limit_monotone`, `Rhythm.even_quiet`, `Rhythm.grid8_on_grid4` |
| FR-7.1, FR-7.2; NFR-4 | `Overlap.ov_symm`, `Overlap.ov_translate`, `Overlap.ov_apart`, `Overlap.collide_symm` (order of the two texts does not matter), `Overlap.side_by_side_quiet`, `Overlap.inside_quiet`, `Overlap.linesHeight_le_bounds`, `Overlap.lines_counted`, `Overlap.one_line_quiet` |
| FR-9.2 | uses `Margins.clusters` with its theorems |
| FR-10.2, FR-10.3 | `Target.monotone` (larger is never worse), `Target.large_quiet`, `Target.warning_sound` |
| FR-11.2 to FR-11.4 | `Radius.ideal_nonneg`, `Radius.ideal_le_outer`, `Radius.concentric_quiet` (the fix is quiet), `Radius.square_quiet`, `Radius.smaller_monotone` |

The 28 examples include the §1 case: margins 2, 3, 22 and 35 px → 3 groups, a warning (`Margins`); cards 2 px from the edge and the chip 4 px from Card 1 → crowded (`Edge`); Card 2 at 15 / 60 px → empty space, Card 1 at 16 / 15 px → quiet (`Padding`); gaps 4, 12, 16, 20, 27, 42 px → too many for a screen (`Rhythm`); the time pill's two texts → collide (`Overlap`); the 32 px chip → a hint (`Target`); a 24 px card with an 8 px button 16 px in → quiet (`Radius`).

### 10.2 Not covered (not formalized)

- **Which shapes are compared:** FR-2.1 (anchoring, background, free edges), FR-3.1, FR-4.1 (framed boxes, skips for rows of equal height and image cards), FR-5.1 (columns), FR-6.1 (neighbours, visible boxes), FR-7.2 (texts in the same unit), FR-9.1, FR-10.1, FR-11.1 (corner zone). These depend on the tree the code builds; unit tests AC-1 to AC-6. The selection of parts in FR-2.1, also what lies on a card, is not formalized: unit tests in `beautyQ1.test.js`.
- **FR-2.6 and NFR-4 mirroring:** the code merges and sorts left and right margins before grouping; mirroring swaps the two lists, which gives the same sorted list. Unit test, not proven (the model takes the sorted list).
- **FR-2.5** off-centre wide part: same formula as SRS-15 B-1 (`Srs15.Centre`), not repeated here.
- **FR-8 (Q-7)** incomplete repeats: a subsequence test on part types; unit tests.
- **Messages, fix texts, `fix.moves`** (FR-2.4 to FR-11.4 wording) and the target margin's tie-break: unit tests.
- **FR-12** (rule table, Guardrails heading): visual layout, not formalizable; unit and component tests (AC-7).
- **NFR-2** (speed): measured by a test, not proven (AC-8).

A passing build is a proof of the listed theorems for all integers, not a bounded check. The link between the model and the code is tested, not proven: AC-9 runs the code on the model's witnesses. As built (v0.2): `src/plugin/__tests__/srs17.model.test.js` runs all 28 witnesses on the code and passes (§12.4). The Lean model needed no change for the corrections of §12.2: they are about which shapes are compared, not about the formulas.

## 11. Implementation plan

Four-role pattern (CLAUDE.md). Branch `feat/srs-17-visual-quality`. Each part stops for the user to check (as built: the user asked for all three parts in one go; see §12).

| Part | Contents | Files |
|---|---|---|
| P1 | Shared helpers (framed, insets, margins, paddings, visible boxes), tolerances `q1` to `q10`, Q-1, Q-2, Q-3; rule table entries and "Quality" heading; `test:formal:srs17` | `beautyRules/quality.js` (new), `q1SideMargins.js`, `q2EdgeCrowding.js`, `q3EmptySpace.js`, `shared.js`, `index.js`, `beautyLint.js` (`GEOMETRY`), `src/utils/beautyRulesInfo.js`, `Guardrails/RuleTable.jsx`, tests, the §1 fixture |
| P2 | Q-4, Q-5, Q-8 | `q4Rhythm.js`, `q5Crowding.js`, `q8CardPaddings.js`, tests |
| P3 | Q-6, Q-7, Q-9, Q-10; AC-1 complete; model-based tests (AC-9) | `q6TextFit.js`, `q7IncompleteRepeats.js`, `q9Targets.js`, `q10Radii.js`, tests |

Files changed by other work in progress (`beautySuggestions.js`, `beautyTools.js`, `functionTools.js`, `agentsTools.js`, `Guardrails.jsx`, `srs15_guardrails.qnt`) are not touched by these parts.

## 12. Implementation notes (as built, v0.2)

Built with the four-role pattern (CLAUDE.md) in three parts, P1 to P3, on branch `feat/srs-17-visual-quality` (worktree; not committed). Each part was reviewed by an independent reviewer and passed (P1 after one fix round, P2 at once, P3 after one fix round).

### 12.1 Files per requirement

| Requirement | Where |
|---|---|
| FR-1.1 engine, registration | `src/plugin/beautyRules/index.js`: `RULES` = B-1 … B-11, Q-1 … Q-10, B-10T |
| FR-1.2, FR-1.5, §4 definitions (framed, background, insets, margins with anchoring, paddings, visible boxes, `clusters`, `crowded`, `pads`, `dead`) | `src/plugin/beautyRules/quality.js` (`qualityUnits`, `underIcon`, `framed`, `ownFrame`, `partBox`, `unitParts`, `insets`, `sideMargins`, `marginGroups`, `paddings`, `visibleBoxes`, `unitAbove`) |
| D-3 tolerances | `TOLERANCES.q1` … `q10` in `src/plugin/beautyRules/shared.js` |
| FR-2 Q-1 | `beautyRules/q1SideMargins.js` |
| FR-3 Q-2 | `beautyRules/q2EdgeCrowding.js` |
| FR-4 Q-3 | `beautyRules/q3EmptySpace.js` |
| FR-5 Q-4 | `beautyRules/q4Rhythm.js` (exports `tooMany`, `rhythmTargets`; off-grid uses B-9's `offGrid`) |
| FR-6 Q-5 | `beautyRules/q5Crowding.js` |
| FR-7 Q-6 | `beautyRules/q6TextFit.js` (exports `ov`, `collide`, `overflows`) |
| FR-8 Q-7 | `beautyRules/q7IncompleteRepeats.js` (exports `isSubsequence`) |
| FR-9 Q-8 | `beautyRules/q8CardPaddings.js` |
| FR-10 Q-9 | `beautyRules/q9Targets.js` (exports `level`) |
| FR-11 Q-10 | `beautyRules/q10Radii.js` (exports `ideal`, `pinched`, `radiusSlack`) |
| FR-12.1 | `src/utils/beautyRulesInfo.js`: `group: 'beauty'` on B entries, ten Q entries with `group: 'quality'`, Show and Suggest on |
| FR-12.2 | `src/components/SettingsPanel/Guardrails/RuleTable.jsx`: a second table under an `<h4>Quality</h4>` heading (rows `quality-rule-row`) |
| FR-12.4 | `GEOMETRY` in `src/plugin/beautyLint.js` includes Q-1 … Q-8 |
| Tests | `src/plugin/__tests__/`: `beautyQuality.test.js` (helpers, registry, format), `beautyQ1` … `beautyQ10.test.js` (AC-3, AC-4, AC-5, AC-6), `srs17Fixtures.js` (Search Results and clean variant, `applyQFix`, mirror and shift helpers), `srs17SearchResults.test.js` (AC-1, AC-2), `srs17Clean.test.js` (AC-8, NFR-2, NFR-5), `srs17.model.test.js` (AC-9); `src/components/SettingsPanel/Guardrails/__tests__/Guardrails.test.jsx` (AC-7). Changed: `beautyCopies.test.js` (rule counts 22 and 21), `beautyP4Fixtures.js` (exports `cleanDesign`, moved from `beautyLintP4.model.test.js`) |

### 12.2 Spec corrections and choices

The FR text above carries the corrections marked *(v0.2)*. All choices made where the SRS was silent or ambiguous:

| # | Choice |
|---|---|
| N-1 | A part is a direct child of the unit node. Q-1 to Q-3 do not look through unframed wrappers; visible boxes are used by Q-5 only |
| N-2 | Q-1 judges every screen, section or card, framed or not; Q-2 and Q-3 need a framed unit |
| N-3 | **FR-2.1 addition:** a part behind another part on the same rows gives no side margin |
| N-4 | Free text edges follow `align`; a text that is not auto-width and at least 1.5 lines high wraps (no free edge) |
| N-5 | Target margin tie-break: most sides, topmost part, larger value |
| N-6 | Q-1 message lists values; parts per group are in `measured.groups[].parts` |
| N-7 | `unitLevel: false` for all Q findings |
| N-8 | Fixes the SRS does not write: Q-2 on a managed part names the padding; Q-2 shrinks a part with no room to move; wide parts get `dx` and `width`; Q-3 also resizes background rectangles; FR-2.5 on a managed part names the side paddings |
| N-9 | Q-3 skips a B-1 container only when B-1 checks the vertical axis |
| N-10 | "Row of the same height": a non-text sibling with top and height within 2 px and no x overlap |
| N-11 | Q-3's image skip counts a direct image part or the box's own image fill |
| N-12 | Texts are never a background; paint order is ignored by the background test |
| N-13 | A visible fill is any fill above 0.01 opacity (a white card on white counts as framed; to watch in the log) |
| N-14 | An off-centre wide part gives FR-2.5 and also counts as two margins |
| N-15 | Q-2's `m` is the unit's Q-1 target, or `lo` when smaller or missing |
| N-16 | Limits use the Lean formulas with a 1e-9 guard (8.0 px is quiet); `eps` only for full bleed and equal lengths |
| N-17 | Rule table entries were added with their rules, part by part |
| N-18, N-19, N-50 | No 2,000-shape test existed: SRS-17 adds two (a 2,010-shape design and one board of 2,000 children), timing the Q rules alone (minimum of 9 runs after warm-ups, minus a run with no rule); the difference of two full runs was flaky under load. "SRS-15's clean fixtures" = `cleanDesign` (300 seeded designs) plus the quiet cases of the B-1, B-3, B-6 and B-11 tests |
| N-20, N-33 | The time pill (two texts) has the role card; **FR-9.1 correction:** Q-8 leaves out control-sized cards (≤ 80 px high, ≤ 480 px wide), so AC-1 has no Q-8 finding |
| N-21, N-28, N-42 | Q rules add no skip reason. Caps: 200 parts (Q-1, Q-4), 200 children or visible boxes (Q-5), 300 texts (Q-6), visible boxes 3 levels |
| N-22 | §1 fixture order of gaps, top to bottom: 12, 20, 16, 4, 42, 27; the chip is in the 22 px column |
| N-23 | **FR-2.4 correction:** groups crowded under Q-2 are ranked last for Q-1's target |
| N-24 | In a flex column the gaps between managed neighbours count as one, with the measured value |
| N-25 | **FR-5.4:** one Q-4 hint per unit; off-grid-only message added |
| N-26 | An icon unit is one visible box, framed only by its own fill or stroke |
| N-27 | Q-4's column comes from the greedy `findRows`; mirroring can change it (NFR-4 does not list Q-4) |
| N-29 | Q-4 fix: targets on the 8 px scale (ties up, closest merged when over the limit), parts beside the column move with it, the unit grows (`fix.height`); a layout unit gets `Set the gap of …`. Q-8 fix moves the content of off-target cards |
| N-30 | The page is not a Q-5 parent; "inside one control" = the pair's parent is or is inside a control |
| N-31 | Q-5 measures only known text edges |
| N-32 | **FR-6.3:** one Q-5 finding per flex or grid parent for its managed pairs. Fixes of a chain of pairs add up (a later pair includes the move an earlier pair gives its first part) |
| N-34 | **FR-9.1:** a card padding counts when above `eps`, ≤ 25% of the side, and not centred on that axis |
| N-35 | **FR-9.2:** one Q-8 hint per screen and side, side named in the message |
| N-36 | Risk: a label 4 to 6 px above its input is a Q-5 warning per field (to watch in the log) |
| N-37 | **FR-7.1:** overflow only for texts with `textBounds` |
| N-38 | **FR-7.4:** the overflow fix padding on one side is `d + padding` |
| N-39 | Q-6's frame is the nearest framed ancestor up to the text's unit; a group framed only by a background rectangle is not detected (known gap) |
| N-40 | Q-6 collisions: texts of the same nearest unit or inside the same control; without `textBounds` the own boxes |
| N-41 | Q-6 collision: `a` is first in reading order, `b` moves beside or below it |
| N-43, N-44 | Q-7: part types in paint order (as B-11), width and height each within 2 px; one hint per short box against the sibling with the most parts (ties by position); `fix.action: 'none'`; skipped only when both are copies of the same component. Known limit: repeats with the same name give a message with the same name twice |
| N-45 | **FR-10.1:** Q-9 targets exclude texts, shapes inside a control, "table"; must be inside a screen ≤ 480 px wide |
| N-46 | Q-9 lists each side below 44 px; the fix sets `width` and/or `height` |
| N-47 | Q-9 text: every text with a known size, one finding per text; never `stale` |
| N-48 | **FR-11.1:** Q-10 skips pills and circles; `rout` capped at half the outer box's smaller side; one finding per inner shape |
| N-49 | Q-10 literal consequence: inside the zone but further than `rout`, the ideal is 0 px (to watch) |
| N-51 | AC-9: the model test lists the 28 Lean examples, checks the list against the `.lean` files, runs them on the code, and checks the Overlap, Target and Radius theorems on 300 seeded cases each (seed `0x5E170`) |
| N-52 | AC-1 and AC-2 hold with the §1 fixture as built (no fixture change for P3) |
| N-53 | **FR-7.1 correction:** a text whose content box lies entirely outside its frame is not overflow (that is SRS-5's outside-parent content, §3.2) |

### 12.3 What the §1 fixture gives (AC-1)

| Rule | Level | Message | Fix |
|---|---|---|---|
| Q-1 | warning | "Search Results" uses 3 side margins: 2, 22 and 35 px | Use 22 px on both sides |
| Q-2 | warning | "Card 1" is 2 px from the left edge and 3 px from the right edge of "Search Results" | Move it to 22 px from the edge, or make it touch the edge |
| Q-2 | warning | "Card 2" is 2 px from the left edge and 3 px from the right edge of "Search Results" | same |
| Q-3 | warning | "Card 2" has 60 px of empty space below its content and 15 px above | Set its height to 78 px |
| Q-4 | hint | "Search Results" uses 6 vertical gaps: 4, 12, 16, 20, 27 and 42 px | Use a spacing scale such as 8, 16, 24 and 32 px |
| Q-5 | warning | "Sort chip" is 4 px from "Card 1" | Leave at least 8 px between them (move "Card 1" 4 px down) |
| Q-6 | warning | "Today," and "2:30 PM" are drawn over each other | Move "2:30 PM" below or beside "Today,", or merge them into one text |
| Q-7 | hint | "Card 2" has 3 parts where "Card 1" has 5; the space for the rest is empty | Add the missing parts, or fit "Card 2" to its content |
| Q-9 | hint | "Sort chip" is 32 px high; tap targets need at least 44 px | Make it 44 px high |

Q-8 and Q-10 are quiet on it. The clean variant (AC-2) gives no Q finding.

### 12.4 Test commands and results

Run on 2026-12-20 in the worktree (baseline before SRS-17: 156 files, 2915 passed, 73 expected fail, 10 skipped).

| Command | Result |
|---|---|
| `npx vitest run` | 170 files passed; 3107 passed, 73 expected fail, 10 skipped |
| `npx eslint . --quiet` | clean |
| `npm run build` | passes (`dist/plugin.js` 360.9 KB, under 400 KB) |
| `npm run check:traceability` | `Traceability OK: 18 ACs, 17 covered, 1 allowlisted` |
| `npm run check:readme` | `README check passed.` |
| `npm run test:formal:srs17` | `Build completed successfully (19 jobs)`; the Lean model was not changed |
| `npm run test:all` | exit 0. One earlier run on a heavily loaded machine (load average about 23) failed two unrelated timing tests (`quickjsEngine.test.js` memory bomb, `srs6.model.test.js`); the next run passed in full |
| AC-8 / NFR-2 | the Q rules alone take about 3.5 to 3.8 ms on the 2,010-shape design and 0.5 ms on one board of 2,000 children (budget 15 ms) |
| AC-8 / NFR-5 | 300 seeded clean designs give no Q finding |
| AC-9 | `srs17.model.test.js`: the 28 Lean examples give the model's verdicts; the Overlap, Target and Radius properties hold on 300 seeded cases each (bounded: 300 cases, seed `0x5E170`) |

### 12.5 v0.3: the saved real pages (2027-01-01)

Q-6 before and after over `src/utils/__tests__/fixScreens/*.json` and one saved page of a real run: 57 findings before, 3 after. Each of the 54 that disappear is a text whose lines (at most 0.26 x font size shorter than its bounds) fit its box: 6 on the hotel page, 19 on the stay page, 29 on the zine page. The 3 that stay, all on the zine page, are a text 31 px taller than its box, the overlap it causes, and a sign whose one line is 1.2 px taller than its box.
