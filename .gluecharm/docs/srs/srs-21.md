# SRS-21: Diagnosis, surface view and design insights

**Document ID:** SRS-21
**Title:** The Diagnosis panel (SRS-19, renamed in v0.3) gets a "By surface" view that nests layers inside the shape that visually encloses them, a summary per screen, probable roles (button, card, area), flags for common problems, and a restrained use of colour so the richer tree stays easy to scan
**Version:** 0.1
**Status:** Draft, for review. Decisions D-1 to D-7 confirmed by the product owner on 2026-12-20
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

### FR-4: Summary per screen
- **FR-4.1** In the surface view, each screen row has a summary line under its name. It shows counts of texts, shapes (containers), groups, boards, images and other layers in that screen, at every depth that was read. The counts add up to the number of layers read in that screen.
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
- **FR-6.5** **Could be a component:** three or more layers in the same screen share all of the following:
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

## 9. Acceptance criteria

| ID | Criterion | Covers |
|---|---|---|
| AC-1 | The toolbar has the Layers / By surface switch with radio roles. Switching keeps the choice for the session. Go to, expand and collapse, keyboard and Refresh work in both views | FR-1 |
| AC-2 | `GET_FILE_TREE` without `geometry` returns the SRS-19 reply unchanged. With it, it returns `box` (rotated layers use `bounds`) and `paint` for rectangles, ellipses and images, writes nothing, and respects the caps | FR-2, NFR-1, NFR-2 |
| AC-3 | The surface rule on fixtures: card → button → label, a 1 px poke-out with `t` = 2, a full-bleed background that is not a container, a text that is never a parent, a hidden rectangle that is not a container, no nesting across real parents | FR-3.1 to FR-3.6 |
| AC-4 | A property test of 1,000 random sibling sets: each layer appears exactly once, no cycles, every parent encloses its child, and no enclosing container is smaller than the chosen one | FR-3.3 to FR-3.5 |
| AC-5 | The summary line's counts and loose count on a fixture screen, with zero counts left out | FR-4 |
| AC-6 | Role fixtures: button (one text, 40 × 120 px), not a button when 90 px high, card, area, and no role without children or for a non-container | FR-5 |
| AC-7 | Flags on fixtures: generic names, hidden, off screen, could be a component (three equal cards), not for instances. "Flags only" shows flagged rows and their ancestors | FR-6 |
| AC-8 | Colour tokens are defined once, and the contrast checks in both themes pass in a unit test over the token values | FR-7.2 to FR-7.4 |
| AC-9 | The "not grouped" tag and the dashed guide appear only on surface nesting | FR-3.7 |
| AC-10 | `npm run test:formal:srs21` passes | §10 |

## 10. Formal verification

Model: [`specs/lean/srs21/`](../../../specs/lean/srs21/) (Lean 4, toolchain `leanprover/lean4:v4.37.1`), with two files:
- `Srs21/Surface.lean`: the surface parent rule as a pure function over a list of sibling boxes in 1/100 px, with any tolerance.
- `Srs21/Roles.lean`: the role rule and the summary counts.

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

The theorems hold for every list of boxes and every tolerance. They are proofs, not bounded checks. The `example`s are concrete cases checked by `decide`.

### 10.2 Not covered (not formalized)

- FR-1 (view switch, keyboard, keeping the choice): component tests (AC-1).
- FR-2, NFR-1, NFR-2, NFR-4 (plugin geometry read, cost, no writes, plugin realm): unit tests with the fake Penpot (AC-2) and `npm run check:plugin`.
- FR-3.2's inputs (which Penpot types, `paint`, hidden, full-bleed) are reduced in the model to one `container` flag per box. The mapping from Penpot data to that flag is checked by unit tests (AC-3).
- FR-3.5's child order and FR-3.7 (tag, dashed guide): component tests (AC-9).
- FR-4.2, FR-4.3 (loose count, text of the line): unit tests (AC-5).
- FR-5.6, FR-6 (role wording, flags, generic-name list, off screen, could be a component, Flags only filter): unit and component tests (AC-6, AC-7). The generic-name list and the duplicate rule are not modelled.
- FR-7, NFR-5 (colour, contrast, width): visual requirements. The token contrast check is in AC-8. The look in Penpot is checked by hand.
- NFR-3 (speed): a benchmark test, not formalized.
- Floats: the model uses integers (R-2). It does not cover rounding.

### 10.3 Checks (run from the repo root, 2026-12-20)

| Check | Command | Bounds | Result |
|---|---|---|---|
| Build and proofs | `cd specs/lean/srs21 && lake build` (also `npm run test:formal:srs21`, part of `npm run test:formal`) | none: the theorems are for all inputs; the `example`s are fixed cases | Build completed, no errors, no warnings, no `sorry` |
