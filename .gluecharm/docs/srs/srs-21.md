# SRS-21: Diagnosis, surface view and design insights

**Document ID:** SRS-21
**Title:** The Diagnosis panel (SRS-19, renamed in v0.3) gets a "By surface" view that nests layers inside the shape that visually encloses them, a summary per screen, probable roles (button, card, area), flags for common problems, and a restrained use of colour so the richer tree stays easy to scan
**Version:** 0.3
**Status:** Draft, for review. Decisions D-1 to D-13 confirmed by the product owner on 2026-12-20 (D-8 and D-9 after part 1; D-10 to D-13 answer Q-1 to Q-4 on 2026-12-21)
**Last updated:** 2026-12-20
**Depends on:** SRS-19 v0.3 (Diagnosis panel, `GET_FILE_TREE`), branch `fix/file-tree-header-icon`

## 1. Purpose

The Diagnosis panel shows the file exactly as Penpot stores it. Designs drawn by hand or by the agent are often flat: a card is a rectangle with a title, a text and a button rectangle placed side by side inside the screen board, with no group around them. The tree then goes page → screen → a long list of texts and rectangles, and the user cannot see the cards, buttons and areas that are obvious on the canvas.

This SRS adds a second way to read the same file, organised by surface: a layer whose box lies inside a filled or stroked shape is shown as that shape's child, even when Penpot has them as siblings. On top of that view it adds a short summary per screen, a guess of what each container probably is, and flags for problems worth fixing (generic names, hidden or off-screen layers, repeated shapes that could be a component). The tree also gets a little colour, so the extra information stays easy to scan.

The panel stays read only. It explains the file and does not change it.

## 2. Current state (before this SRS)

- SRS-19 v0.3: the Diagnosis panel (`src/components/FileTreePanel/`) shows pages and layers from `GET_FILE_TREE` (`src/plugin/fileTreeHandlers.js`). Each layer node has `id`, `name`, `type`, `children`, and optionally `component`, `isMainComponent` and `hidden`. Geometry and paint are not read.
- Rows show a grey type icon (`--foreground-secondary`), the name and muted tags. The only accent colour is focus and hover (`--accent-primary`).
- `beautyTree.js` (SRS-15/17) already reads boxes, rotation-aware `bounds` and fills for one board, for the beauty lint. Its reader is not reused by the panel.

## 3. Scope

### 3.1 In scope
- A view switch in the panel toolbar: **Layers** (as now) and **By surface**.
- An opt-in geometry read in `GET_FILE_TREE`.
- The surface parent rule, probable roles, the per-screen summary and the flags. These are pure functions in the panel bundle.
- Colour for type icons, roles, flags and surface nesting, from the Penpot theme tokens.

### 3.2 Out of scope
- Changing the design. Examples: a "Group these" button that turns a surface box into a real group, renaming layers, or making a component. These are candidates for a later SRS (see D-7).
- Live updates. The read is still on open and on Refresh (SRS-19 D-2).
- Reading paint colours, text content or styles beyond what FR-2 lists.
- Overlap that is not containment. Two shapes that only overlap do not nest.
- Showing guardrail warnings (SRS-15, SRS-20) on the rows they concern. The product owner wants this eventually, in a later SRS.

## 4. Definitions

- **Screen.** A board at depth 1 of a page, that is, a top-level board.
- **Real parent.** The page, board or group a layer is in, in Penpot.
- **Siblings.** The layers with the same real parent.
- **Box.** A layer's axis-aligned rectangle `x, y, width, height` in page coordinates. A rotated layer uses its `bounds`, as `beautyTree.js` does.
- **Container (surface).** A sibling that can hold others in the surface view. See FR-3.2.
- **Surface parent.** The sibling chosen by FR-3.3 for a layer. A layer without one stays directly under its real parent.
- **Tolerance `t`.** How far, in px, a layer may poke out of a box and still count as inside. Default 2 px (D-2).

## 5. Functional requirements

### FR-1: View switch
- **FR-1.1** The panel toolbar has a two-option segmented control: "Layers" and "By surface". It has `role="radiogroup"`, and each option is a `role="radio"` with `aria-checked`.
- **FR-1.2** "Layers" is the SRS-19 tree, unchanged. "By surface" is the tree of FR-3, with the summary (FR-4), roles (FR-5) and flags (FR-6).
- **FR-1.3** The choice is kept while the panel is open and for the rest of the session, in the panel store. It is not saved between sessions (D-5). The panel opens on "Layers" the first time.
- **FR-1.4** Go to (SRS-19 FR-5), expand and collapse, the keyboard keys, Refresh and the states (SRS-19 FR-4 to FR-7) work the same in both views. Expanded ids are kept per view.

### FR-2: Geometry read (plugin)
- **FR-2.1** `GET_FILE_TREE` accepts `geometry: true`. The panel sends it the first time "By surface" is shown, and then on every Refresh while that view is shown. Without the flag the reply is exactly the SRS-19 reply.
- **FR-2.2** With the flag, every layer node also has `box: { x, y, width, height }`. A layer whose `rotation % 180 !== 0` uses its `bounds`. A failed or non-finite read leaves `box` out. A layer without a box is never a container and never has a surface parent.
- **FR-2.3** With the flag, layers of type `rectangle`, `ellipse` and `image` also have `paint: true` when they have at least one fill or stroke whose opacity is above 0, and `paint: false` otherwise. No colour values are read.
- **FR-2.4** The read stays read only and inside the SRS-19 caps and time budget (FR-3.5 to FR-3.7 there). A cut tree is marked as before. The surface view then works on what was read, and the truncated note says so.

### FR-3: Surface parent rule (panel)
- **FR-3.1** Encloses: box `p` encloses box `c` within `t` when `p.x − t ≤ c.x`, `c.x + c.width ≤ p.x + p.width + t`, and the same holds on the y axis.
- **FR-3.2** Container: a sibling that meets all four conditions:
  - its type is `rectangle`, `ellipse` or `image`
  - `paint: true`, or it is an image
  - it is not hidden
  - its box does not enclose the box of its own real parent within `t`, so a full-bleed screen background is not a container (D-3)

  Texts, groups, boards, paths and component instances are never containers. They can still have a surface parent.
- **FR-3.3** A layer's surface parent is the sibling that meets all three conditions:
  - it is a container
  - it encloses the layer
  - it comes after the layer in the order "smaller area first, then lower in the stack first"

  If several siblings qualify, the one that comes first in that order is chosen, which is the smallest enclosing container. Only siblings are considered. A layer never leaves its real parent (D-4).
- **FR-3.4** A layer with no candidate stays directly under its real parent.
- **FR-3.5** The surface view is a forest: no layer is its own surface ancestor, and every layer read appears in it exactly once. Within one surface parent, children keep the SRS-19 layer order (top-most first).
- **FR-3.6** Examples, all with `t` = 2 px:
  - a filled rectangle around a text has that text as its child
  - a button rectangle inside a card rectangle nests as card → button → label
  - a text that pokes out by 1 px is still inside
- **FR-3.7** In the surface view, a container that gained surface children shows a muted "not grouped" tag. Its children are drawn with a dashed indent guide, so the user can tell surface nesting from real nesting, which keeps the solid guide.
- **FR-3.8** Stacked containers (D-8). Two container siblings are stacked when each encloses the other within `t`, that is, their boxes match within `t` on every side. Stacked containers are one object: before FR-3.3 runs, they are merged into one stack. The merging works like this:
  1. Take the container siblings from top-most to bottom-most.
  2. Each one joins the first existing stack whose top layer it is stacked with. If there is none, it starts a new stack and becomes its top layer.
  3. The FR-3.3 rule then runs on the stacks' top layers, and each stack's other members go with it.

  Every container belongs to exactly one stack, and every member is stacked with its stack's top layer.
- **FR-3.9** A stack with more than one member is shown as one row:
  - It is named after its top layer and carries a muted "+N stacked" tag, where N is the number of other members.
  - Layers inside any member nest under that row.
  - Go to on the row sends `FOCUS_SHAPES` with the ids of all members, so they are selected together.
  - The flags of every member are shown on the row.
  - The summary (FR-4) counts the stack once as a shape and adds "N stacked" for the extra members.

### FR-4: Summary per screen
- **FR-4.1** In the surface view, each screen row has a summary line under its name. It shows counts of texts, shapes (containers), groups, boards, images and other layers in that screen, at every depth that was read. The counts, plus the number of extra stack members shown as "N stacked" (FR-3.9), add up to the number of layers read in that screen (D-11).
- **FR-4.2** The summary also counts loose layers: layers directly under the screen in Penpot that gained a surface parent. They would be grouped if the screen were organised. The line reads, for example, "34 layers · 12 texts · 8 shapes · 2 images · 14 loose".
- **FR-4.3** A count of 0 is left out. A screen with no layers shows no summary line.

### FR-5: Probable roles
- **FR-5.1** In the surface view, a container with surface children gets one probable role, chosen from its size and the kinds of its surface children, in this order:
  - button
  - card
  - area

  Only containers get a role.
- **FR-5.2** **Button:** exactly one surface child, which is a text, and the container's box is at most 64 px high and 400 px wide.
- **FR-5.3** **Card:** at least two surface children, at least one of them a text.
- **FR-5.4** **Area:** any other container with at least one surface child.
- **FR-5.5** A container with no surface children gets no role.
- **FR-5.6** The role is a short muted label after the name, "probably a button". It is a guess, and the wording says so. Real groups and components get no role label: they have their own type icon.

### FR-6: Flags
- **FR-6.1** A row can carry flags, shown as a small dot after the name. The dot's tooltip and accessible name list the flags, for example "Generic name; Off screen". Both views show flags.
- **FR-6.2** **Generic name:** the name is a Penpot default name, that is, a type word with an optional number ("Rectangle", "Rectangle 12", "Ellipse 3", "Text", "Group 2", "Board", "Path", "Image"). The full list is in the implementation.
- **FR-6.3** **Hidden:** the layer is hidden. This is the existing SRS-19 tag, now also counted as a flag.
- **FR-6.4** **Off screen:** the layer's box does not overlap its screen's box at all. This needs geometry, so it is shown only after a geometry read.
- **FR-6.5** **Could be a component** (D-9): only layers that hold other layers are considered, that is, groups, boards and containers with surface children. Three or more such layers in the same screen must share all of the following:
  - the same type
  - the same box size within 1 px
  - the same kinds of surface children

  They must not be component instances. Every member of the set gets the flag. This needs geometry.
- **FR-6.6** A "Flags only" filter in the toolbar shows only flagged rows and their ancestors. It can be combined with either view.

### FR-7: Colour
- **FR-7.1** Colour is used only for orientation and is always paired with an icon, a label or a tooltip. Nothing is told by colour alone.
- **FR-7.2** Type icons get a low-saturation tint per kind, taken from the Penpot theme with a fallback, in both light and dark themes:
  - boards and screens: accent
  - text: neutral
  - shapes and containers: a cool tint
  - images: a warm tint
  - components: the component purple Penpot uses

  Names stay in the default text colour.
- **FR-7.3** Role labels use the muted text colour. Flags use one warning tint for the dot. The dashed surface guide uses the border colour at most.
- **FR-7.4** Icon tints have a contrast of at least 3:1 against the panel background, and text at least 4.5:1, in both themes. Every tint is defined once as a CSS variable in `FileTreePanel.module.css`.

## 6. Non-functional requirements

- **NFR-1 Read cost.** The geometry read adds at most 6 property reads per layer: `x`, `y`, `width`, `height`, `rotation`, and `bounds` only when rotated. It adds `fills` and `strokes` only for rectangles, ellipses and images. The SRS-19 caps and time budget still apply. On a large file the time cap may cut the tree sooner than in the Layers view, and the panel says so (FR-2.4).
- **NFR-2 No writes.** As in SRS-19 NFR-2.
- **NFR-3 Panel cost.** The surface parent rule is at most quadratic in the number of siblings. Roles, summary and flags together run in under 50 ms for 2,000 layers on a laptop.
- **NFR-4 Plugin realm.** Changes to `fileTreeHandlers.js` follow the plugin-realm rules, and `npm run check:plugin` passes. The rule, roles, summary and flags live in the panel bundle (`src/utils/`), not in `plugin.js`.
- **NFR-5 Width.** The panel still works at 320 px. The summary line wraps, and role labels and flags never push the go-to button out of view.

## 7. Constraints and risks

- **R-1 Heuristics.** Roles and "could be a component" are guesses and will sometimes be wrong. The wording says "probably", and nothing acts on a guess.
- **R-2 Floats and units.** Penpot boxes are floats in px. The formal model uses integers in 1/100 px. The implementation must compare with the same `≤` and tolerance as FR-3.1 and must not round before comparing.
- **R-3 Rotated shapes.** Bounding boxes of rotated shapes are larger than the shape, so a rotated container may enclose more than it visually does. This is accepted for now (D-6).
- **R-4 Masks, boolean shapes and clipped boards** are not containers in v1. Their children are real children anyway.

## 8. Decisions

| ID | Decision | Status |
|---|---|---|
| D-1 | Containers are filled or stroked rectangles, ellipses and images, whether they sit behind or in front of the layer, so stroke-only frames count. Texts, groups, boards, paths and instances are never containers | Confirmed |
| D-2 | Tolerance `t` = 2 px | Confirmed |
| D-3 | A shape that covers its whole real parent (full-bleed background) is not a container | Confirmed |
| D-4 | Surface nesting stays inside the real parent. Real groups and boards are kept as they are | Confirmed |
| D-5 | The view choice lasts for the session only | Confirmed |
| D-6 | Rotated shapes use their bounding box | Confirmed |
| D-7 | No design changes in this SRS. A "Group these" action is a later SRS | Confirmed |
| D-8 | Containers whose boxes match within `t` (a card and its same-size copy, for example) are one object: one row with a "+N stacked" tag. They do not nest inside each other (FR-3.8, FR-3.9) | Confirmed |
| D-9 | "Could be a component" considers only layers that hold other layers, so plain same-size texts or rectangles are not flagged | Confirmed |
| D-10 | Q-1: what nests under a stack is decided by the top layer's box only (FR-3.8 step 3, as built and modelled). FR-3.9's "inside any member" means "inside the stack's top" | Confirmed |
| D-11 | Q-2: the summary's kind counts plus "N stacked" add up to the number of layers (FR-4.1 reworded) | Confirmed |
| D-12 | Q-3: for groups and boards, "the same kinds of children" in FR-6.5 uses their real children's kinds, so same-size groups with different content are not flagged | Confirmed |
| D-13 | Q-4: masks and boolean shapes are not "could be a component" candidates for now | Confirmed |

## 9. Acceptance criteria

| ID | Criterion | Covers |
|---|---|---|
| AC-1 | The toolbar has the Layers / By surface switch with radio roles. Switching keeps the choice for the session. Go to, expand and collapse, keyboard and Refresh work in both views | FR-1 |
| AC-2 | `GET_FILE_TREE` without `geometry` returns the SRS-19 reply unchanged. With it, it returns `box` (rotated layers use `bounds`) and `paint` for rectangles, ellipses and images, writes nothing, and respects the caps | FR-2, NFR-1, NFR-2 |
| AC-3 | The surface rule on fixtures: card → button → label, a 1 px poke-out with `t` = 2, a full-bleed background that is not a container, a text that is never a parent, a hidden rectangle that is not a container, no nesting across real parents | FR-3.1 to FR-3.6 |
| AC-4 | A property test of 1,000 random sibling sets: each layer appears exactly once, no cycles, every parent encloses its child, and no enclosing container is smaller than the chosen one | FR-3.3 to FR-3.5 |
| AC-5 | The summary line's counts and loose count on a fixture screen, with zero counts left out | FR-4 |
| AC-6 | Role fixtures: button (one text, 40 × 120 px), not a button when 90 px high, card, area, and no role without children or for a non-container | FR-5 |
| AC-7 | Flags on fixtures: generic names, hidden, off screen, could be a component (three equal cards flagged; three same-size plain rectangles or texts not flagged, D-9), not for instances. "Flags only" shows flagged rows and their ancestors | FR-6, D-9 |
| AC-8 | Colour tokens are defined once, and the contrast checks in both themes pass in a unit test over the token values | FR-7.2 to FR-7.4 |
| AC-9 | The "not grouped" tag and the dashed guide appear only on surface nesting | FR-3.7 |
| AC-10 | `npm run test:formal:srs21` passes | §10 |
| AC-11 | Stacks on fixtures: a card and its same-size copy are one row with "+1 stacked"; a 1 px offset with `t` = 2 is one stack, a 5 px offset is two; layers inside the stack nest under its row; go-to ids are all member ids; the row shows the flags of every member; the summary counts the stack once as a shape plus "N stacked". A property test with stacked duplicates: each layer appears once, as a row or as a stack member, with no cycles, and every member is stacked with its top | FR-3.8, FR-3.9, D-8 |

## 10. Formal verification

Model: [`specs/lean/srs21/`](../../../specs/lean/srs21/) (Lean 4, toolchain `leanprover/lean4:v4.37.1`), with three files:
- `Srs21/Surface.lean`: the surface parent rule as a pure function over a list of sibling boxes in 1/100 px, with any tolerance.
- `Srs21/Roles.lean`: the role rule and the summary counts.
- `Srs21/Stack.lean`: the D-8 greedy stacking (`topOf`) over the siblings in top-most-first order, with any tolerance.

### 10.1 Requirements covered

| Requirement | Theorem | What it states |
|---|---|---|
| FR-3.1, FR-3.2, FR-3.3 | `Surface.parent_eligible` | A chosen parent is a container sibling that encloses the layer within `t` and comes after it in the order |
| FR-3.3 | `Surface.parent_minimal` | No candidate comes before the chosen parent: it is the smallest enclosing container |
| FR-3.4 | `Surface.parent_none` | A layer has no parent only when it has no candidate |
| FR-3.2 | `Surface.non_container_childless` | A non-container is never a parent |
| FR-3.5 | `Surface.parent_ne_self`, `Surface.ancestor_ne_self` | No layer is its own parent or its own ancestor at any depth, so the surface view is a forest and each layer appears once |
| FR-3.6 | `example`s in `Surface.lean` (checked by `decide`) | card → button → label; 1 px poke-out inside with `t` = 2 px and outside with `t` = 0; a large text is never a parent |
| FR-5.1 | `Roles.role_container` | Only a container gets a role |
| FR-5.2 | `Roles.button_one_text` | A button holds exactly one text and is at most 64 × 400 px |
| FR-5.3 | `Roles.card_two_kids` | A card holds at least two layers, one of them a text |
| FR-5.4, FR-5.5 | `Roles.area_has_kids`, `Roles.role_empty` | An area holds at least one layer. No children means no role |
| FR-4.1 | `Roles.summary_total` | The six per-kind counts add up to the number of layers |
| FR-5 | `example`s in `Roles.lean` | Button, card, area, a non-container, and a 90 px box that is not a button |
| FR-3.8, D-8 | `Stack.topOf_total`, `Stack.topOf_total_all`, `Stack.topOf_none_of_not_container` | Every container is assigned a stack top; a non-container is not stacked |
| FR-3.8, D-8 | `Stack.topOf_top`, `Stack.topOf_container`, `Stack.topOf_lt_length` | A top is its own top, is a container, and is a sibling |
| FR-3.8, D-8 | `Stack.topOf_stacked` (for `t` ≥ 0), `Stack.topOf_stacked_or_self` (any `t`) | Every member is stacked with its top: each encloses the other within `t` |
| FR-3.8, D-8 | `Stack.topOf_le` | The top was processed no later than the member, so with top-most-first input the top is the top-most member |
| FR-3.8, D-8 | `Stack.topOf_first`, `Stack.tops_not_stacked`, `Stack.new_top_not_stacked` | A member joins the first stack it fits; two different tops are not stacked with each other |
| FR-3.8, D-8 | `example`s in `Stack.lean` (checked by `decide`) | A card and its same-size copy are one stack; a 1 px offset with `t` = 2 px is one stack; a 5 px offset is two; a chain A~B, B~C, A≁C gives {A, B} and {C} |

The theorems hold for every list of boxes and every tolerance (`Stack.topOf_stacked` needs `t` ≥ 0, since with a negative tolerance a box does not enclose itself). They are proofs, not bounded checks. The `example`s are concrete cases checked by `decide`.

### 10.2 Not covered (not formalized)

- FR-1 (view switch, keyboard, keeping the choice): component tests (AC-1).
- FR-2, NFR-1, NFR-2, NFR-4 (plugin geometry read, cost, no writes, plugin realm): unit tests with the fake Penpot (AC-2) and `npm run check:plugin`.
- FR-3.2's inputs (which Penpot types, `paint`, hidden, full-bleed) are reduced in the model to one `container` flag per box. The mapping from Penpot data to that flag is checked by unit tests (AC-3).
- FR-3.5's child order and FR-3.7 (tag, dashed guide): component tests (AC-9).
- FR-4.2, FR-4.3 (loose count, text of the line): unit tests (AC-5).
- FR-5.6, FR-6 (role wording, flags, generic-name list, off screen, could be a component, Flags only filter): unit and component tests (AC-6, AC-7). The generic-name list and the duplicate rule are not modelled.
- FR-7, NFR-5 (colour, contrast, width): visual requirements. The token contrast check is in AC-8. The look in Penpot is checked by hand.
- FR-3.8 step 3 (the surface rule runs on stack tops only, and the members go with their stack): the model proves the stacking and the surface rule separately. Their composition in `buildSurfaceView` is checked by unit and property tests (AC-11).
- FR-3.9 (one row, "+N stacked", go-to ids, merged flags, the "N stacked" summary count): presentation and data shape, checked by unit tests (AC-11). With stacks, `Roles.summary_total` still holds for the six kinds; the identity "kind counts + stacked = layers" is checked by tests only.
- D-9 (could be a component only for layers that hold other layers): unit tests (AC-7). The duplicate rule is not modelled.
- NFR-3 (speed): a benchmark test, not formalized.
- Floats: the model uses integers (R-2). It does not cover rounding.

### 10.3 Checks (run from the repo root, 2026-12-20)

| Check | Command | Bounds | Result |
|---|---|---|---|
| Build and proofs (Surface, Roles) | `cd specs/lean/srs21 && lake build` (also `npm run test:formal:srs21`, part of `npm run test:formal`) | none: the theorems are for all inputs; the `example`s are fixed cases | Build completed, no errors, no warnings, no `sorry` |
| Build and proofs with `Stack.lean` (part 1b, FR-3.8, D-8) | `npm run test:formal:srs21` | none: the theorems are for all inputs; the `example`s are fixed cases | Build completed successfully (11 jobs), no errors, no warnings, no `sorry` |

## 11. Implementation notes

Part 1 (plugin read and pure panel functions) is built. Part 1b (the data side of FR-3.8, FR-3.9 and D-9, and the `Stack.lean` model) is built. Part 2 (view switch, store, rendering, colour) is not.

### 11.1 Where each requirement is implemented

| Requirement | Where |
|---|---|
| FR-2.1 (plugin side), FR-2.4 | `handleGetFileTree` and `readFileTree(pp, caps, now, { geometry })` in `src/plugin/fileTreeHandlers.js`. The reply has `geometry: true` when geometry was read |
| FR-2.2, FR-2.3, NFR-1 | `readBox`, `readPaint` and `readLayerNode(shape, { geometry })` in `src/plugin/fileTreeHandlers.js` |
| NFR-2 | no write in `fileTreeHandlers.js` |
| NFR-4 | `npm run check:plugin` (part of `npm run build`); the token test in `src/plugin/__tests__/fileTreeHandlers.test.js`; the rule, roles, summary and flags are in `src/utils/surfaceTree.js` |
| FR-3.1 | `encloses` in `src/utils/surfaceTree.js` |
| FR-3.2 | `isContainer`, `CONTAINER_TYPES` |
| FR-3.3, FR-3.4 | `keyLt`, `siblingItems`, `pickSurfaceParents` (same fold as `parent` in `Surface.lean`) |
| FR-3.5, FR-3.6 | `buildSurfaceView` (new tree; `surfaceNested`, `notGrouped` on nodes) |
| FR-4.1 to FR-4.3 | `kindOf`, `summaryText`, and the `summary` of screen nodes set by `buildSurfaceView` |
| FR-5.1 to FR-5.5 | `roleOf` (same order as `role` in `Roles.lean`); `role` on nodes set by `buildSurfaceView` |
| FR-6.2 | `isGenericName`, `GENERIC_NAME_WORDS` |
| FR-6.3, FR-6.4 | `buildSurfaceView` (flags Map), `overlaps` |
| FR-6.5, D-9 | `componentCandidatesFlagged`; the `holds` gate on candidates in `buildSurfaceView` |
| FR-3.8, D-8 | `stacked`, `pickStacks` (same greedy as `topOf` in `Stack.lean`); in `buildSurfaceView`, stacks are picked first and `pickSurfaceParents` runs with non-top members taken out |
| FR-3.9 (data side) | `stackMembers`, `stackedCount`, `focusIds` on the stack row set by `buildSurfaceView`; `focusIdsOf`, `rowFlags`; `stacked` in the screen `summary` and in `summaryText`; `filterFlagged` uses `rowFlags` |
| FR-6.6 (function only) | `filterFlagged`; labels in `FLAG_IDS`, `FLAG_LABELS`, `flagsLabel` |
| NFR-3 | timing test in `src/utils/__tests__/surfaceTree.test.js` (2,000 layers; CI bound 250 ms, target 50 ms) |
| AC-2 | `src/plugin/__tests__/fileTreeHandlers.test.js` |
| AC-3 to AC-7 | `src/utils/__tests__/surfaceTree.test.js` (AC-7: the filter function, not the toolbar control) |
| AC-10 | `npm run test:formal:srs21` |
| AC-11 | `describe('SRS-21 AC-11: stacks')` in `src/utils/__tests__/surfaceTree.test.js`, including a 500-round property test with stacked duplicates; the model is `Srs21/Stack.lean` |

Not done in parts 1 and 1b: FR-1, FR-2.1 panel side (the store sending the flag), FR-3.7, FR-3.9 presentation (the "+N stacked" tag, go-to calling `focusIdsOf`, the row's flag dot calling `rowFlags`), FR-5.6, FR-6.1, the FR-6.6 control, FR-7, NFR-5; AC-1, AC-8, AC-9.

### 11.2 Resolved during implementation

- **A-1** A rotated layer (`rotation % 180 !== 0`) whose `bounds` read fails or is not finite gets no `box`. There is no fallback to the unrotated `x`/`y`. A non-finite `rotation` counts as 0. A rotated layer reads `rotation` and `bounds` only.
- **A-2** `paint` is true when some fill has `fillOpacity` above 0 or some stroke has `strokeOpacity` above 0. A missing or non-finite opacity counts as 1. A `fills` or `strokes` value that is not an array, or whose read throws, counts as none. No colour is put in the reply.
- **A-3** The full-bleed exclusion (FR-3.2) needs the real parent's box. When the real parent has none (a page, or a failed read) it does not apply.
- **A-4** Summary kinds: text (type `text`), shape (a container of type `rectangle` or `ellipse`), group, board, image (type `image`, container or not), other (everything else, including hidden or unpainted rectangles and full-bleed backgrounds). They are counted over every layer read under the screen at any depth, not the screen itself. Loose layers are direct children of the screen that gained a surface parent. The line is "<n> layers · <n> texts · <n> shapes · <n> groups · <n> boards · <n> images · <n> other · <n> loose" in that order, with zero counts left out and singular forms for 1. A screen with no layers read has `summary: null`. A screen is a board whose real parent is a page.
- **A-5** Roles use the same kinds for the surface children. Only `text` matters to the rule.
- **A-6** A generic name is an exact, case-sensitive match of one of these words with an optional space and number: Rectangle, Ellipse, Text, Group, Board, Path, Image, Bool, Union, Difference, Intersection, Exclude, Flatten, Mask, Svg, Frame, Curve.
- **A-7** Off screen applies to layers that have a screen ancestor, when both boxes exist and the tree was read with geometry. The overlap test is strict, so a zero-width line inside the screen overlaps it, and a layer that only touches the edge from outside is off screen.
- **A-8** Could be a component: the candidates are layers with a box inside one screen at any depth, that are not instance heads or main components and have no real ancestor that is one. Two candidates match when they have the same type, widths and heights within 1 px, and the same kinds of surface children (as a sorted list). A layer is flagged when it is in a set of three or more candidates that all match each other. Candidates are bucketed by type and kinds, then sorted by width.
- **A-9** Flag ids and order: `generic-name`, `hidden`, `off-screen`, `could-be-component`. Labels: "Generic name", "Hidden", "Off screen", "Could be a component", joined with "; ". Flags are computed once per layer id and serve both views. Off screen and could be a component need a tree with `geometry: true`.
- **A-10** `buildSurfaceView` returns a new tree with the shape of the `GET_FILE_TREE` reply and does not change its input, so `visibleRows` and `indexTree` work on it. A node shown under its surface parent has `surfaceNested: true`. A container that gained surface children has `notGrouped: true`, a `role` and a `children` array. Screen nodes have `summary` (`{ layers, counts, stacked, loose, text }` or `null`; `stacked` since part 1b, A-19) when the tree has geometry. Flags come back as a separate `Map` of layer id to flag ids, not on the nodes, because the Layers view keeps showing the unchanged SRS-19 tree and needs the same flags.
- **A-11** The hidden flag is `hidden === true` on the layer itself. A hidden ancestor does not flag its children.
- **A-12** `filterFlagged` drops pages with no flagged layer, and removes `childrenTruncated` and `childCount` from the nodes it keeps, so the "more layers not shown" row does not count filtered rows.
- **A-13** When two containers have the same area, the one lower in the stack nests in the one above it (the `z` tie-break of `keyLt`), and a layer enclosed by both goes to the lower one.
- **A-14** `isContainer` also rejects a layer marked `component` or `isMainComponent`, so a painted rectangle that is an instance head (if Penpot ever reports one) is never a container and gets no role (FR-3.2, D-1, FR-5.6).
- **A-15** (part 1b, FR-3.8) Stacking runs per set of siblings, on the layers `isContainer` accepts, in SRS-19 order (top-most first). `stacked` uses `encloses` both ways with the same `t`, unrounded. Stacking is not transitive: with A~B, B~C and A≁C the stacks are {A, B} and {C}, and C then nests or not by FR-3.3 like any container.
- **A-16** (FR-3.8 step 3) Only the top's box, area and stack position count for the surface rule. A layer inside a lower member but more than `t` outside the top does not nest under the stack row (see open question Q-1).
- **A-17** (FR-3.9) A stack row is the top's node plus `stackMembers` (`{ id, name, type }` of the other members, top-most first), `stackedCount` (N) and `focusIds` (`[top, ...members]`). Rows that are not stacks have none of these fields; `focusIdsOf(node)` falls back to `[node.id]`. Non-top members are not rows anywhere in the surface tree. Its `role` and `notGrouped` come from the top's box and the stack's surface children.
- **A-18** (FR-3.9, A-9) The flags `Map` stays keyed per layer id, so the Layers view shows each member's own flags on its own row. In the surface view, `rowFlags(node, flags)` merges the flags of the top and the members in `FLAG_IDS` order, and `filterFlagged` keeps a stack row when any member is flagged.
- **A-19** (FR-3.9, FR-4) `layers` still counts every layer read. A stack is counted once, under its top's kind (shape, or image when the top is an image), and the other members go into `stacked`, so the kind counts plus `stacked` equal `layers`. The line order is "… · <n> other · <n> stacked · <n> loose". Loose counts rows: a stack directly under the screen whose top gained a surface parent counts once.
- **A-20** (D-9, FR-6.5) Could-be-component candidates are groups and boards with at least one child (`children` not empty or `childCount` above 0) and containers with at least one surface child. Non-top members are never candidates. The other A-8 rules are unchanged; for a stack the kinds are those of the stack's surface children.
- **A-21** A container with real children (rectangles, ellipses and images have none in the `GET_FILE_TREE` reply) is kept out of stacking in `buildSurfaceView`, so no layer could be hidden inside a non-top member. `pickStacks` itself is the model's rule unchanged.
- **A-22** A-13 still applies to equal-area containers that are not stacked. Two identical boxes are now one stack (D-8), not nested.

### 11.3 Open questions (part 1b), answered by D-10 to D-13 on 2026-12-21

- **Q-1** FR-3.9 says "layers inside any member nest under that row", while FR-3.8 step 3 says the surface rule runs on the tops. The build follows FR-3.8 and the model (A-16). The two differ only for a layer that is inside a member and pokes more than `t` out of the top.
- **Q-2** FR-4.1 says the kind counts add up to the number of layers. With stacks, the kind counts plus "stacked" do (A-19). The wording of FR-4.1 may need that line.
- **Q-3** For groups and boards, "the same kinds of surface children" (FR-6.5) is an empty list, as in part 1, because they are never containers. So three same-size groups with different content are flagged. Using their real children's kinds would be stricter; not changed here.
- **Q-4** D-9 counts only groups and boards as layers that hold other layers. Boolean shapes and masks with children are not candidates.
