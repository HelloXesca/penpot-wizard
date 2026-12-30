# SRS-21: Diagnosis, surface view and design insights

**Document ID:** SRS-21
**Title:** The Diagnosis panel (SRS-19, renamed in v0.3) gets a "By surface" view that nests layers inside the shape that visually encloses them, a summary per screen, probable roles (button, card, area), flags for common problems, and a restrained use of colour so the richer tree stays easy to scan
**Version:** 0.12
**Status:** Built. Checked by hand in Penpot on 2026-12-30 (end of §11.1): passes, except the crops of boards with a shadow or with overflow that is not clipped, and the reduced motion check was not run live. Decisions D-1 to D-22 confirmed by the product owner on 2026-12-20 (D-8 and D-9 after part 1; D-10 to D-13 answer Q-1 to Q-4 on 2026-12-21; D-14 to D-21 on 2026-12-21; D-22 on 2026-12-21)
**Last updated:** 2026-12-21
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
- **FR-2.1** `GET_FILE_TREE` accepts `geometry: true`. Since D-17 the panel always sends it (on open, Refresh and Retry, in both views), because thumbnails are shown in both views and need each layer's box. Without the flag the reply is exactly the SRS-19 reply.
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
  - text: a soft teal (D-14)
  - groups: a soft sand tone (D-14); pages stay neutral
  - shapes and containers: a cool tint
  - images: a warm tint
  - components: the component purple Penpot uses

  Names stay in the default text colour.
- **FR-7.3** (D-14) Small labels get a very light tint, kept subtle ("demure"): low saturation, no strong fills, no bold.
  - Role labels are small rounded chips with a very light tinted background and a matching text tint, one tint per role: button a soft blue, card a soft violet, area a soft green.
  - The "not grouped" tag is a chip with a very light amber tint. The "+N stacked" tag is a chip with a very light blue-grey tint.
  - In the summary line, each count is in the tint of its kind's icon; the separators and the words stay muted.
  - Flags use one warning tint for the dot.
  - The dashed surface guide is slightly stronger than the border colour, but stays lighter than any text.
- **FR-7.5** (D-15) Hierarchy guides, in both views:
  - Every nesting level draws a thin vertical guide line from the parent's icon down along its children, so it is clear which rows are children of which. Real nesting (Penpot's own) uses a solid line; surface nesting (FR-3.7) keeps the dashed line. Both are light: stronger than the panel background, lighter than any text.
  - When the pointer is over a row or the row has focus, the guide of its parent is a little stronger, so the user can follow one branch.
  - Each screen (and each page in the Layers view) starts with a very light separator above it, so screens read as blocks.
  - The indentation stays at most 12 px per level (SRS-19 NFR-3), and the panel still works at 320 px (NFR-5).
- **FR-7.4** Icon tints have a contrast of at least 3:1 against the panel background, and text at least 4.5:1 (chip text against its chip background, counts against the panel background), in both themes. Every tint is defined once as a CSS variable in `FileTreePanel.module.css`.

### FR-8: Thumbnails (D-16)

Purpose: let the user see each object while reading the tree, and check at a glance whether a probable role (FR-5) or a flag (FR-6) is right.

- **FR-8.1** In both views ("Layers" and "By surface", D-17), each row with a box shows a 24 × 24 px thumbnail at the start of the row, next to the type icon. The image keeps its aspect ratio inside the square, on a neutral checkerboard-free background. A stack row (FR-3.9) shows the thumbnail of its top layer, or in By surface the crop of FR-8.9.
- **FR-8.2** Hidden layers and rows without a box get no thumbnail (an empty slot keeps the alignment). Page rows get no thumbnail either, because Penpot cannot export a whole page; their slot shows a neutral page icon instead (D-19).
- **FR-8.3** Thumbnails load lazily: only for rows that are visible in the panel (scrolled into view and with every ancestor expanded). The panel asks the plugin's existing `LOOK_AT` export step (`step: 'export'`, SRS-15 FR-24), at most 6 ids per request and one request at a time, with a scale so the longest side is 256 px, raised so the shortest side is at least 48 px and capped so the longest side is at most 1024 px (D-18), and `fromPanel: true`. No new plugin handler is added. While a thumbnail loads, the slot shows a small spinning wheel (a static ring when the user prefers reduced motion) (D-20).
- **FR-8.4** A thumbnail is requested at most once per tree read. Thumbnails are kept until Refresh or until the panel is closed; then they are dropped, and a reply to a request made before the Refresh is ignored. A failed export shows a small "no preview" mark in the slot and is not retried until Refresh.
- **FR-8.5** Penpot exports only layers of the page that is open. A row on another page shows an empty slot whose tooltip says "Open this page to see thumbnails"; nothing is requested for it.
- **FR-8.6** (D-17) Thumbnails are always on. There is no toggle to turn them off.
- **FR-8.7** Hovering a thumbnail, or focusing its row and pressing Space, shows a larger preview (160 px on its longest side; for elongated objects it grows so the shortest side is at least 32 px, up to 320 px on the longest side, keeping the aspect ratio) (D-21) in a tooltip-like popover, from the same image (no new request). The preview closes on pointer leave, Escape or focus change.
- **FR-8.8** The thumbnail has an accessible name ("Preview of <layer name>") and is decorative for screen readers when the row already names the layer; it never replaces the type icon or the text.
- **FR-8.9** (D-22) In By surface, a row with surface content shows a crop of its screen instead of its own export, so the layers on top of it are in the picture. Surface content means a container that gained surface children (FR-3.7) or a stack row (FR-3.9). The screen is the top-level board (§4) that holds the row in Penpot. The crop is the row's box cut to the area the screen image covers; it keeps its aspect ratio and uses the same 24 px slot and FR-8.7 preview sizes, computed from the cropped box. Plain rows, and every row in Layers, keep their own export.
- **FR-8.10** (D-22) The screen image is one more item in the FR-8.3 to FR-8.5 rules. It is requested only while one of its crop rows is visible, counts in the 6 per request, one request at a time, once per tree read however many rows use it, and is dropped on Refresh and close. Its scale is the largest FR-8.3 scale among that screen's crop rows, capped so the screen's longest side is at most 2048 px, clamped to 0.01..16. It is a separate export from the screen row's own thumbnail.
- **FR-8.11** (D-22) A row with surface content uses its own export (FR-8.1 to FR-8.4) in four cases:
  - it has no screen (it sits on the page, or under a top-level layer that is not a board);
  - its screen is hidden or has no box;
  - its box does not overlap the screen's box;
  - the screen export failed in this tree read. Failed here also covers an image whose size cannot be matched to the screen's box.

  The own export is then requested once; if it fails too, the slot shows "No preview". A screen image that is received but cannot be shown in the browser is not a failed export here; the row shows "No preview" (A-64).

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
| D-14 | A little more colour, very subtle: every kind of icon has its own soft tint (texts teal, groups sand), role labels and the "not grouped" / "+N stacked" tags are lightly tinted chips, and summary counts take their kind's tint. Names stay in the default colour. Requested by the product owner on 2026-12-21 after trying part 2 | Confirmed |
| D-15 | The tree gets light vertical hierarchy guides in both views (solid for real nesting, dashed for surface nesting), a stronger guide for the hovered or focused branch, and a light separator above each screen. Answers OQ-1. Requested by the product owner on 2026-12-21 | Confirmed |
| D-16 | Thumbnails in the By surface view: 24 px per row, lazy (visible rows only, 6 per request, one at a time), from the existing LOOK_AT export, kept until Refresh, current page only, with an on/off toggle and a larger preview on hover. Purpose: see each object and check whether a suggestion is right. Requested by the product owner on 2026-12-21 | Confirmed |
| D-17 | Thumbnails are always shown, in both views (Layers and By surface), with no toggle to turn them off. Geometry is therefore read in both views (FR-2.1). Supersedes the By-surface-only and toggle parts of D-16; answers OQ-14 and OQ-15. Requested by the product owner on 2026-12-21 | Confirmed |
| D-18 | Thumbnails are exported larger, 256 px on the longest side, at least 48 px on the shortest and at most 1024 px on the longest, so the 24 px slot and the 160 px preview are both sharp from one export. Answers OQ-11. Requested by the product owner on 2026-12-21 after testing | Confirmed |
| D-19 | The page row's thumbnail slot shows a neutral page icon, so it does not look empty. Requested by the product owner on 2026-12-21 | Confirmed |
| D-20 | While a thumbnail loads, the slot shows a small spinning wheel instead of a pulsing placeholder; static with reduced motion. Requested by the product owner on 2026-12-21 after testing | Confirmed |
| D-21 | The large preview of long, thin objects grows up to 320 px on the longest side so the shortest side reaches 32 px where possible, keeping the aspect ratio; other objects stay at 160 px. Requested by the product owner on 2026-12-21 | Confirmed |
| D-22 | In By surface, rows with surface content (surface children or a stack) show a crop of their screen, exported once per tree read at up to 2048 px, so what sits on top is visible. Plain rows and Layers keep individual thumbnails; no screen or a failed screen export falls back to the individual thumbnail. Requested by the product owner on 2026-12-21 | Confirmed |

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
| AC-12 | Thumbnails: in both views, always on (no toggle); only visible rows are requested, at most 6 ids per LOOK_AT export request and never two requests at once; each id once per tree read; a reply after Refresh is ignored; hidden rows, pages and rows on other pages are never requested; failed exports show the mark; the hover/Space preview uses the same image; stack rows use the top layer; in By surface a card or stack row shows a crop of its screen with the layers on top, from one screen export per tree read at the FR-8.10 scale; plain rows and Layers are unchanged; no screen or a failed screen export falls back to the row's own thumbnail | FR-8, D-16, D-22 |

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

Thumbnail requests (FR-8) are modelled in Quint: [`specs/quint/srs21_thumbnails.qnt`](../../../specs/quint/srs21_thumbnails.qnt) (Quint 0.33.1). State: the visible rows (they change freely), the tree read (epoch, +1 per Refresh), each row's thumbnail state and the requests in flight. Rows 1..10: 1..8 eligible, 9 on another page, 10 hidden. Items 11 and 12 are screen images (D-22). Rows 1 and 2 are crop rows of screen 11, row 3 of screen 12, rows 4..8 are plain. The model is the By surface view.

| Requirement | Invariant (all in `all_inv`) | Guard |
|---|---|---|
| FR-8.3 | `inv_one`: at most one request in flight | `G_ONE` |
| FR-8.3 | `inv_batch`: at most 6 ids per request | `G_BATCH` |
| FR-8.4, FR-8.10 | `inv_once`: each id, screen images included, is requested at most once per tree read | `G_ONCE` |
| FR-8.4 | `inv_fresh`: a ready or failed thumbnail always comes from the current tree read | `G_EPOCH` |
| FR-8.2, FR-8.5 | `inv_gate`: no request for a hidden row or a row on another page (since D-17 there is no view or toggle gate) | `G_ELIG` |
| FR-8.3 | `inv_loading`: a loading row has a current request on its way | (none; structural) |
| FR-8.9 | `inv_crop`: a slot shows a screen image only for a crop row, only its own screen, and only while that image is ready and from the current tree read | `G_CROP` |
| FR-8.9 | `inv_plain`: a plain row shows nothing or its own image, never a screen image | (none; structural) |
| FR-8.11 | `inv_fallback`: a crop row's own export is asked for only after its screen failed | `G_FALLBACK` |

### 10.2 Not covered (not formalized)

- FR-1 (view switch, keyboard, keeping the choice): component tests (AC-1).
- FR-2, NFR-1, NFR-2, NFR-4 (plugin geometry read, cost, no writes, plugin realm): unit tests with the fake Penpot (AC-2) and `npm run check:plugin`.
- FR-3.2's inputs (which Penpot types, `paint`, hidden, full-bleed) are reduced in the model to one `container` flag per box. The mapping from Penpot data to that flag is checked by unit tests (AC-3).
- FR-3.5's child order and FR-3.7 (tag, dashed guide): component tests (AC-9).
- FR-4.2, FR-4.3 (loose count, text of the line): unit tests (AC-5).
- FR-6.5 D-12 (a group or board compares its real children's kinds): unit tests (AC-7). Not modelled.
- FR-5.6, FR-6 (role wording, flags, generic-name list, off screen, could be a component, Flags only filter): unit and component tests (AC-6, AC-7). The generic-name list and the duplicate rule are not modelled.
- FR-7, NFR-5 (colour, contrast, width): visual requirements. The token contrast check is in AC-8. The look in Penpot is checked by hand.
- FR-3.8 step 3 (the surface rule runs on stack tops only, and the members go with their stack): the model proves the stacking and the surface rule separately. Their composition in `buildSurfaceView` is checked by unit and property tests (AC-11).
- FR-3.9 (one row, "+N stacked", go-to ids, merged flags, the "N stacked" summary count): presentation and data shape, checked by unit tests (AC-11). With stacks, `Roles.summary_total` still holds for the six kinds; the identity "kind counts + stacked = layers" is checked by tests only.
- D-9 (could be a component only for layers that hold other layers): unit tests (AC-7). The duplicate rule is not modelled.
- FR-8.9 to FR-8.11 geometry (D-22): the crop rectangle, the 2048 px cap and the scale rule, the padding match that gives the image's frame, and "the screen holds the row" (in the model it is the fixed `screenOf`) are not modelled, and neither is the Layers view (it has no crop rows). Those are unit and component tests (AC-12).
- NFR-3 (speed): a benchmark test, not formalized.
- Floats: the model uses integers (R-2). It does not cover rounding.

### 10.3 Checks (run from the repo root, 2026-12-20 and 2026-12-21)

| Check | Command | Bounds | Result |
|---|---|---|---|
| Build and proofs (Surface, Roles) | `cd specs/lean/srs21 && lake build` (also `npm run test:formal:srs21`, part of `npm run test:formal`) | none: the theorems are for all inputs; the `example`s are fixed cases | Build completed, no errors, no warnings, no `sorry` |
| Build and proofs with `Stack.lean` (part 1b, FR-3.8, D-8) | `npm run test:formal:srs21` | none: the theorems are for all inputs; the `example`s are fixed cases | Build completed successfully (11 jobs), no errors, no warnings, no `sorry` |
| Build and proofs, part 2 (model unchanged; run inside `npm run test:all`) | `npm run test:formal:srs21` | none: the theorems are for all inputs; the `example`s are fixed cases | 2026-12-21: Build completed successfully (11 jobs), exit 0 |
| Thumbnails model (FR-8) | `quint typecheck specs/quint/srs21_thumbnails.qnt && quint run specs/quint/srs21_thumbnails.qnt --invariant=all_inv --max-samples=5000 --max-steps=25` (part of `npm run test:formal:srs21`) | 5000 traces of 25 steps, 9 rows, at most 3 Refreshes | 2026-12-21: No violation |
| Thumbnails witnesses | `quint run ... --invariant=<w> --max-samples=5000 --max-steps=25` for `w_ready`, `w_staleDropped`, `w_failed` | as above | Each is violated, so each state is reachable: a ready thumbnail; a stale request still in flight after a Refresh; a failed export |
| Thumbnails model, D-22 (FR-8.9 to FR-8.11) | `npm run test:formal:srs21` (typecheck, `quint run specs/quint/srs21_thumbnails.qnt --invariant=all_inv --max-samples=5000 --max-steps=25`, then `lake build`); Quint 0.33.1 | 5000 traces of 25 steps, 10 rows and 2 screen items, at most 3 Refreshes | 2026-12-21: No violation |
| Thumbnails witnesses, D-22 | `quint run specs/quint/srs21_thumbnails.qnt --invariant=<w> --max-samples=5000 --max-steps=25` for `w_ready`, `w_staleDropped`, `w_failed`, `w_crop`, `w_twoCrops`, `w_fallbackOwn`, `w_fallbackFailed` | as above | 2026-12-21: each is violated, so each state is reachable: a ready thumbnail; a stale request after a Refresh; a failed export; a crop row drawing its screen image; two crop rows sharing one screen request; a crop row drawing its own image; a crop row whose screen and own exports both failed |
| Thumbnails non-vacuity (mutants), D-22 | `sed -E "s/val G_x( *)= true/val G_x\1= false/"` into a scratch copy, then `quint run <copy> --invariant=<inv> --max-samples=5000 --max-steps=25`, for `G_ONE`/`inv_one`, `G_ONCE`/`inv_once`, `G_EPOCH`/`inv_fresh`, `G_ELIG`/`inv_gate`, `G_CROP`/`inv_crop`, `G_FALLBACK`/`inv_fallback`; and `G_BATCH`/`inv_batch` with `--max-samples=50000` | 5000 traces of 25 steps; 50000 for `G_BATCH` (the batch of 7 or more is found in some of the runs at 5000) | 2026-12-21: all 7 guards, when removed, violate their invariant |
| Thumbnails non-vacuity (mutants) | `sed -E "s/val G_x( *)= true/val G_x\1= false/"` into a scratch copy, then `quint run <copy> --invariant=<inv> --max-samples=5000 --max-steps=25` | as above | Every guard, when removed, violates its invariant (6 of 6 before D-17; 5 of 5 after D-17, 2026-12-21) |

Not covered by the thumbnails model: image bytes, sizes and scale (FR-8.1, FR-8.3 scale; FR-8.10 scale and cap), the crop rectangle (FR-8.9), the padding match (FR-8.11), the placeholder, "no preview" mark and tooltip texts (FR-8.4, FR-8.5), the hover/Space preview (FR-8.7) and accessibility (FR-8.8). Those are component tests (AC-12) and the manual check in Penpot. A passing bounded check is evidence, not proof.

## 11. Implementation notes

Part 1 (plugin read and pure panel functions) is built. Part 1b (the data side of FR-3.8, FR-3.9 and D-9, and the `Stack.lean` model) is built. Part 2 (view switch, store, rendering, colour; D-12) is built. Part 2b (D-14 colour, D-15 guides) is built. `npm run test:all` after part 2b on 2026-12-21: exit 0, 209 test files, 3882 tests passed (73 expected fail, 10 skipped), formal check passed (`test:formal:srs21`: Lean build, 11 jobs). Part 3 (FR-8 thumbnails; D-16) is built. `npm run test:all` after part 3 on 2026-12-21: exit 0, 213 test files, 3925 tests passed (73 expected fail, 10 skipped), formal check passed (`test:formal`, including `test:formal:srs21`: Quint no violation, 5000 traces of 25 steps; Lean build OK).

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
| FR-1.1 to FR-1.4 | `$fileTreeView`, `setFileTreeView`, `$fileTreeExpandedByView` in `src/stores/fileTreeStore.js`; the "View" radiogroup in `FileTreePanel.jsx` |
| FR-2.1 (panel side) | `loadFileTree` always sends `geometry: true`: on open, Refresh and Retry, in both views (D-17); switching views reads nothing |
| FR-2.4 | `surfaceTruncatedNote` in `src/utils/surfaceTree.js`, used by the panel |
| FR-3.7 | `data-nesting` on child lists, `.group[data-nesting='surface']::before` (dashed override, part 2b) and the "not grouped" tag in `FileTreePanel` |
| FR-3.9 (presentation) | `stackedLabel`; `goToNode` with `focusIdsOf`; `rowFlags` in `TreeNode` |
| FR-4 (display) | `.summary` line under a screen row |
| FR-7.3 | `.chip` with `data-role` / `data-tag` on the role, "not grouped" and stacked tags; `.count[data-kind]` in the summary, from `summaryParts` in `surfaceTree.js` |
| FR-7.5 | `.group::before` (solid), the dashed override on `[data-nesting='surface']`, the `:has` strong rule, `data-block` and `.item[data-block]` in `FileTreePanel.module.css` and `TreeNode` |
| FR-5.6 | `roleLabel` |
| FR-6.1 | `.flagDot` in `TreeNode` |
| FR-6.5, D-12 | `realKinds` in `buildSurfaceView` (signature of groups and boards) |
| FR-6.6 | `$fileTreeFlagsOnly`, `shownFileTree`, `revealFlagged`; the "Flags only" toggle |
| FR-7 | `--ft-*` tokens in `FileTreePanel.module.css`; `iconKind` |
| NFR-5 | row structure and CSS (`.tags`, `.name`, `.goBtn`); the look at 320 px is checked by hand |
| AC-1, AC-7, AC-9, AC-11 (panel) | `src/components/FileTreePanel/__tests__/FileTreePanel.surface.test.jsx`, `src/stores/__tests__/fileTreeStore.test.js` |
| AC-8 | `src/components/FileTreePanel/__tests__/FileTreePanel.colors.test.js` |
| AC-10 | `npm run test:formal:srs21` |
| FR-8.1 to FR-8.8, both views (D-17) | see the rows below; the slot, requests and preview work the same in Layers and By surface |
| FR-8.3 (D-20) | loading state: `.thumbSpin` (12 px ring, 0.8 s linear `spin`) rendered by `TreeNode`; `thumbPulse` removed; `prefers-reduced-motion` gives a static ring |
| FR-8.7 (D-21) | `previewSize` in `src/utils/thumbnailQueue.js`: 160 / longest, raised to 32 on the shortest (skipped when 0), capped at 320 on the longest; the popover keeps its viewport clamp |
| FR-8.2 (D-19) | page rows: `data-thumb="page"` with a `DocumentIcon` (`.thumbPage`) in `TreeNode`; `thumbSlotKind` still returns `none` for pages, so they are never requested |
| FR-8.3 (D-18) | `thumbScale` in `src/utils/thumbnailQueue.js`: 256 / longest, raised to 48 on the shortest (skipped when it is 0), capped at 1024 on the longest, clamped to 0.01..16 |
| FR-8.1, FR-8.2, FR-8.5 (slot) | `thumbSlotKind` in `src/utils/thumbnailQueue.js`; the `.thumb` slot, `data-thumb` states and `.thumb*` CSS in `TreeNode` and `FileTreePanel.module.css` |
| FR-8.3 | `nextRequest`, `onReply`, `thumbScale` in `src/utils/thumbnailQueue.js`; `pump` in `src/stores/fileTreeThumbsStore.js`; `observeVisibleRows` in `src/utils/rowVisibility.js` |
| FR-8.4 | `refresh`, `dropThumbnails` and the `$fileTree` listener in `fileTreeThumbsStore.js`; close and unmount effects in `FileTreePanel` |
| FR-8.6 (D-17) | No toggle and no switch state: `nextRequest` takes no view or enabled argument, `TreeNode` always renders the slot; asserted by "there is no Thumbnails toggle in either view" in `FileTreePanel.thumbs.test.jsx` |
| FR-8.7 | `previewSize`; the `preview` state, the `#ft-preview` popover, Space and Escape handling in `FileTreePanel.jsx` |
| FR-8.8 | slot `aria-hidden`, `alt`, `role="tooltip"` and `aria-describedby` in `TreeNode` and the popover |
| FR-8.9 (D-22) | `buildCropPlan`, `rowThumb`, `cropBox`, `cropLayout`, `fitSize` in `src/utils/thumbnailCrop.js`; the `.thumbCrop` and `.thumbCropImg` CSS, the crop slot and the cropped popover in `TreeNode` and `FileTreePanel.jsx` |
| FR-8.10 (D-22) | `screenKey`, `thumbKeys`, `screenScale`, `buildCropPlan` in `src/utils/thumbnailCrop.js`; `pump` and `cropPlanOf` in `src/stores/fileTreeThumbsStore.js` (the `screen:<id>` key, replies matched by position) |
| FR-8.11 (D-22) | `thumbKeys`, `screenFrame`, `rowThumb` in `src/utils/thumbnailCrop.js`; the fallback is the `pump` after a failed screen reply |
| AC-11 | `describe('SRS-21 AC-11: stacks')` in `src/utils/__tests__/surfaceTree.test.js`, including a 500-round property test with stacked duplicates; the model is `Srs21/Stack.lean` |
| AC-12 | `thumbnailQueue.test.js` (randomised run against `srs21_thumbnails.qnt`), `thumbnailCrop.test.js` (D-22), `rowVisibility.test.js`, `fileTreeThumbsStore.test.js`, `fileTreeStore.test.js`, `FileTreePanel.thumbs.test.jsx` |

Part 2 left for a hand check in Penpot (jsdom has no layout): at 320 px, both themes, a deep stack row with role, "not grouped", "+N stacked" and a flag dot still shows the go-to button; the summary wraps; the two bars fit; the dashed guide is soft; focus rings are visible. Part 3 left for a hand check in Penpot: thumbnails load while scrolling, the row and the go-to button hold at 320 px in both themes, the preview stays inside the panel, the pulse stops with reduced motion. D-22 left for a hand check in Penpot: crops align with the canvas for a board with and without clip, with a stroke and with a shadow; a 1440-wide screen; small buttons.

Result of these checks, 2026-12-30, build 16:20:07Z of `93ccae0`:

| Check | Result |
|---|---|
| a) Rows at 320 px, both themes | **Pass with a remark.** Go-to stays visible, the summary wraps, both bars fit, guides are dashed and soft, focus rings are visible. In a deep stack row the chips shrink to 22 to 27 px, so their text cannot be read, and the role and "not grouped" chips have no title |
| b) Thumbnails and preview | **Pass.** Thumbnails load while scrolling; the preview opened with Space stays inside the panel (right edge 280 of 320 px, bottom 649 of 655 px) and Escape closes only the preview. **Reduced motion not run live:** the setting did not reach the panel's frame; the CSS rule that stops the pulse is there |
| c) Crops (D-22) | **Pass** for boards that clip (with and without overflow), an outer and a centred stroke, a 1440 px screen, a 1440 x 3000 px screen and buttons of 80 x 32 and 24 px: edges at most about 0.3 px off in the design (1.2 px on the 3000 px screen). **Fail** for a board that does not clip and has overflow, and for a board with a shadow: the size matches no padding, so the fallback applies and the rows keep their own thumbnail (FR-8.11) |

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

### 11.4 Resolved during implementation (part 2)

- **A-23** (D-12) The signature of a group or board is the sorted list, duplicates kept, of the A-4 kinds of its direct real children that were read (stack members included). A group or board whose children were cut off uses what was read, so three same-size truncated boards with no child read still match.
- **A-24** The view and Flags only live in `fileTreeStore.js` atoms, start at Layers and off, and are reset only by a page reload. Expanded ids are one set per view; a reset load empties both, a load fills each with the current page.
- **A-25** Turning Flags only on (or switching view, or finishing a load, while it is on) adds every expandable id of the filtered tree to the current view's expanded set, so flagged rows are visible. Turning it off keeps that set.
- **A-26** Superseded by D-17: every read asks for geometry, so there is no view-dependent geometry read, no re-read on a view switch and no safety-net re-read.
- **A-27** `buildSurfaceView` runs once per tree object (WeakMap) and also gives the Layers view its flags; the filtered tree is cached per base tree.
- **A-28** Icon kinds: shape = rectangle, ellipse, path; image; other types keep the SRS-19 icon. Pages, groups, texts and other layers use the neutral tint (superseded in part 2b by D-14 and A-35: texts teal, groups sand; pages and other layers stay neutral). The screen-reader kind for shapes and images is now "Shape" / "Image" in both views.
- **A-29** The cool, warm and purple tints are literals per theme, because the brand palette overrides `--accent-secondary` and the Penpot pastel palette fails 3:1 on white. The purples are Penpot's own values (`--la-primary`, `--da-secondary` of plugin-styles). Accent, neutral, text, muted, warning and guide come from theme tokens with fallbacks. From part 2b the guide is a literal per theme (A-35) and the separator uses `--background-quaternary`.
- **A-30** The treeitem's accessible name is kind, name, role label, "+N stacked", flags. The summary is its description. A stack's go-to button is named "Go to <name> and N stacked".
- **A-31** In By surface the truncated note ends with "By surface uses only the layers that were read."
- **A-33** The view switch and Flags only sit in a new bar (`.viewBar`) above the existing toolbar, not in it, so everything fits at 320 px (see OQ-8).
- **A-34** The 4.5:1 colour test covers `--ft-text` and `--ft-muted` on `--ft-bg`, the checked segmented option (`--foreground-primary` on `--background-tertiary`) and the pressed Flags only text, in both themes.
- **A-32** Test-only: in the `AC-9` panel test, the "only one dashed rule" check strips CSS comments first; the `.row` width check matches rules that start their own selector, not `.item:focus-visible > .row`.

### 11.4b Resolved during implementation (part 2b)

- **A-35** Chip pairs, the guides, the teal (`--ft-icon-text`) and the sand (`--ft-icon-group`) are literals per theme, as in A-29. The separator is `--background-quaternary` with a fallback and is not redefined in dark.
- **A-36** Counts reuse the icon tokens (text, shape, group, board, image); other and the words stay neutral or muted. All are at least 4.5:1 on the panel background.
- **A-37** The guide sits under the parent's chevron column (`(level - 1) * 12px + 12px`), not under its icon, because with a 12 px indent a line under the icon would cross the chevrons of grandchildren. The surface guide moved with it.
- **A-38** The strong guide on hover and focus uses `:has`. Where `:has` is not supported the guide stays light; the focus ring is unchanged. Focus is on the treeitem (`:focus`).
- **A-39** A screen row is a board at level 2 (child of a page row). In By surface, a top-level board that gained a surface parent sits deeper and gets no separator. Pages get the separator in both views, not only in Layers. The first row in a list has no separator above it.
- **A-40** Test-only: the one-dashed-rule check still strips comments first; the guide checks read the CSS text.

### 11.4c Resolved during implementation (part 3)

- **A-41** (FR-8.4) A tree read is one `loadFileTree`. The epoch follows `$fileTree.requestId`: Refresh, Retry and reopen drop the thumbnails. Go-to to another page is not a tree read.
- **A-42** (FR-8.3) A request sent before a Refresh stays in flight until its reply; no new request goes out before. The reply always comes (the transport times out after 20 s).
- **A-43** (FR-8.3) Nothing is requested while a tree read is loading.
- **A-44** Superseded by D-17 (no toggle). Switching views keeps the loaded thumbnails and does not request again (statuses are keyed by layer id). They are dropped (and their URLs revoked) on a new read, on close and on unmount.
- **A-45** (FR-8.3, D-18) Scale as in D-18, clamped to 0.01..16. A box with no positive side counts as without a box.
- **A-46** (FR-8.4) Failed = the whole request failed or timed out, the image has an `error`, the bytes are empty, or the URL could not be made. An `<img>` that fires `error` shows the "No preview" mark on that row only. The plugin rejects a whole batch when one id is gone or off the page, so one such id fails its batch until Refresh.
- **A-47** (FR-8.5) The current page is the panel's `currentPageId`. A row on another page always shows the empty slot, even if a thumbnail is cached.
- **A-48** (FR-8.2) Hidden is the layer's own flag: a visible child of a hidden parent is still requested.
- **A-49** (FR-8.3) Visible = the row line intersects the scroll area (24 px margin), through IntersectionObserver. Without it, every rendered row counts.
- **A-50** Superseded by D-17: there is no toggle.
- **A-51** (FR-8.7) One panel-level fixed popover, same object URL (the one D-18 export, shown at `previewSize`). It closes on pointer leave, Escape, focus change, blur, scroll and drop. Space toggles it; with no ready thumbnail on the row Space is not handled and keeps its default.
- **A-52** (FR-8.8) The slot is `aria-hidden`; the preview image has alt "Preview of <name>"; while the popover is open it describes the treeitem. "No preview" and the other-page slot are `role="img"` with label and title.
- **A-53** (FR-8.1, FR-7) No new colour token and no hex literal.
- **A-54** Test-only: the panel tests use a transport that answers `LOOK_AT` apart (not in `calls`) with a promise that stays pending, so rows stay loading; the thumbnail test file stubs the object URL functions.
- **A-55** (D-17) `fileTreeThumbsStore` indexes the raw tree, not the surface tree, so stack members (which have a row only in Layers) are requested in Layers; a By surface stack row keeps its top layer's id and box.
- **A-56** (D-17) A plugin build that ignores `geometry` returns a tree without boxes: the slots stay empty, no request is sent and there is no re-read loop.
- **A-57** (D-17) The geometry read now happens on every open, Refresh and Retry, so the per-layer cost of NFR-1 applies in Layers too. This cost is not formalised.

**D-17 to D-21 test:all result (2026-12-21, after the last change, run by the orchestrator):** `npm run test:all` exit 0. Vitest: 213 files passed; 3930 tests passed, 73 expected fail, 10 skipped (4013). ESLint `--quiet`, build, `check:traceability`, `check:readme` and `test:formal` (including `test:formal:srs21`: `quint run specs/quint/srs21_thumbnails.qnt --invariant=all_inv --max-samples=5000 --max-steps=25`, no violation, plus the Lean build) all passed. A bounded run is evidence, not proof.

### 11.4d Resolved during implementation (D-22)

- **A-58** (FR-8.9) The screen comes from the raw tree (`indexTree`), so A-39 does not matter: a top-level board is a screen even when the surface tree nests it. The screen row itself is never a crop row (a board is never a surface container).
- **A-59** (FR-8.10) The screen image has its own queue key, `screen:<id>`, separate from the board's own row thumbnail (the same board, two scales). The same id can therefore appear twice in a batch, so replies are matched to requests by position, not by id.
- **A-60** (FR-8.9, FR-8.11) The image's frame (the page rectangle it covers) comes from the PNG header size and `exportOrigin` (padding for strokes and shadows), never from "box times scale". A size that matches no padding counts as a failed screen export.
- **A-61** (FR-8.9) The crop is the row's box only, so an outer shadow or stroke of the card is cut. Everything in that area of the screen is in the picture, including overlapping layers that are not its surface children.
- **A-62** (FR-8.10) The scale rule uses all crop rows of the screen, not only the visible ones, because the export happens once per tree read.
- **A-63** (FR-8.4) A crop row's own thumbnail loaded in Layers is not used in By surface. A-44 is amended: switching to By surface may request screen images.
- **A-64** (FR-8.4) An `<img>` error on a crop shows "No preview" on that row, with no fallback request.
- **A-65** (FR-6.6) With Flags only on, a row keeps its crop even when its surface children are filtered out.

**D-22 test:all result (2026-12-21, run by the orchestrator):** `npm run test:all` exit 0: Vitest 232 files passed, 4178 tests passed, 73 expected fail, 10 skipped (4261); ESLint `--quiet` clean; build, `check:traceability`, `check:readme` and every `test:formal:*` passed (SRS-21: Quint no violation at 5000 samples × 25 steps, `lake build` OK). Witnesses and mutants as in §10.3.

### 11.5 Open questions (part 2), with the reading that was built

- **OQ-1** Answered by D-15 (part 2b). Built: a solid guide on real nesting and a dashed guide on surface nesting, in both views, under the parent's chevron (A-37).
- **OQ-2** Answered by D-17 (geometry is read on every read). Was: A-26: a Refresh in Layers drops the geometry flags. Alternative: keep asking for geometry once By surface was shown in this session (contradicts FR-2.1's "while that view is shown").
- **OQ-3** A-25: Flags only auto-expands to the flagged rows. Alternative: leave expansion alone (flagged rows may stay hidden under collapsed pages).
- **OQ-4** Answered by D-14. Built: groups sand (`--ft-icon-group`), texts teal (`--ft-icon-text`), pages neutral.
- **OQ-5** A-28: the kind label "Layer" becomes "Shape" or "Image" and two icons are new, also in Layers (FR-1.2 says Layers is unchanged; FR-7 applies to type icons in general).
- **OQ-6** The SRS-19 style for hidden names (50% opacity) is below 4.5:1. Not changed and not in the contrast test; hidden is also told by the "hidden" tag and the flag.
- **OQ-7** A-23: truncated groups and boards compare only the children that were read.
- **OQ-8** FR-1.1 and FR-6.6 say the controls are "in the panel toolbar". Built: a second bar above the toolbar (A-33). Alternative: one toolbar, which wraps or overflows at 320 px.
- **OQ-9** (part 2b) FR-7.5 says the guide runs "from the parent's icon". Built: under the parent's chevron (A-37), so it does not cross the grandchildren's chevrons. Alternative: under the icon.
- **OQ-10** (part 2b) A-39: a top-level board that gains a surface parent in By surface gets no screen separator. Alternative: mark screens by their real parent being a page, in both views.
- **OQ-11** Answered by D-18 (one larger export serves slot and preview). Was: (part 3, FR-8.7) The preview enlarges the 48 px image to 160 px, so it is soft. Alternative: export a second, larger image on demand.
- **OQ-12** (A-46) One deleted or moved layer fails its whole batch of up to 6. Alternative: retry one by one, which breaks once-per-read.
- **OQ-13** (A-47) Changing page inside Penpot (not through the panel) leaves the panel's current page stale; requests fail until Refresh.
- **OQ-14** Answered by D-17 (no toggle). Was: (A-50) The toggle is hidden in Layers. Alternative: show it disabled.
- **OQ-15** Answered by D-17 (no toggle). Was: (A-44) Thumbnails stay in memory while the toggle is off. Alternative: drop them on off.
- **OQ-16** (D-22, A-60) What Penpot returns when a board is exported (whether a non-clipping board's PNG includes overflow, how sizes are rounded) is not known. When the size matches no padding the screen counts as failed and its rows keep their own thumbnails. **Answered on 2026-12-30:** the PNG of a non-clipping board includes the overflow (a 400 x 600 px board with 70 px of overflow gave 470 x 600 px). A shadow or a layer blur makes the picture larger than `paddingCandidates` expects (numbers in SRS-15 §8.8, L-6).
- **OQ-17** (D-22, FR-8.10) A screen PNG of up to 2048 px travels through the plugin message channel in a batch with up to 5 other ids. A slow export could hit the 20 s transport timeout and fail the whole batch until Refresh (A-46). Alternative: send screen images in a batch of their own.
- **OQ-18** (D-22, FR-8.10) On a tall screen the 2048 px cap lowers the scale (1440 × 3000 gives 0.68), so a 120 × 40 button crop is about 82 × 27 px shown in a 160 px preview. Alternative: a higher cap, or tiling.
