# Layout patterns and mistakes

Property names are those of the `flex` and `grid` objects in `create-board` and `modify-board`, and of `layoutChild` on children.

## Contents

- Card grid
- Nav bar
- Sidebar with content
- Centered column
- Button and form
- Common mistakes

## Card grid

Option A, wrapping flex: parent board `flex: { dir: "row", wrap: "wrap", rowGap: 24, columnGap: 24 }`, `boardVerticalSizing: "auto"`. Each card has a fixed width (for example 360) and `layoutChild.verticalSizing: "auto"`.
Option B, grid: `grid: { dir: "row", columns: [{ type: "flex", value: 1 }, { type: "flex", value: 1 }, { type: "flex", value: 1 }], rowGap: 24, columnGap: 24 }`; cards fill their cell. Use one column on mobile.

## Nav bar

Board `flex: { dir: "row", alignItems: "center", justifyContent: "space-between", horizontalPadding: 32, verticalPadding: 16 }`, width fixed at the page width, height `auto`. Children: logo, a nested row of links (`columnGap: 24`), actions. For a nav bar with links in the middle, keep three children and use `space-between`.

## Sidebar with content

Board with `flex: { dir: "row" }` on the page frame. Sidebar child: fixed width (240-280), `layoutChild.verticalSizing: "fill"`. Content child: `layoutChild.horizontalSizing: "fill"` and `verticalSizing: "fill"` or `auto`. Or a grid with `columns: [{ type: "fixed", value: 280 }, { type: "flex", value: 1 }]`.

## Centered column

Outer board `flex: { dir: "column", alignItems: "center" }`, full page width. Inner board: `layoutChild.horizontalSizing: "fix"` with width 1120-1280 (or `fill` with `maxWidth`), `flex: { dir: "column", rowGap: 24 }`.

## Button and form

- Button: `flex: { dir: "row", alignItems: "center", justifyContent: "center", columnGap: 8, horizontalPadding: 16, verticalPadding: 10 }`, both board sizings `auto`, so the button hugs its label.
- Form: `flex: { dir: "column", rowGap: 16 }`; inputs have `layoutChild.horizontalSizing: "fill"`.

## Common mistakes

- Placing children by x and y inside a layout board: the layout overrides them. Change `layoutChild` or the board's layout instead.
- Leaving the parent `fix` in height when children should push it: set `boardVerticalSizing: "auto"` (or `layoutVerticalSizing: "auto"`).
- Setting `fill` on a child inside a parent that hugs (`auto`) on the same axis: there is no free space to fill, so the child collapses. Give the parent a fixed size on that axis.
- Text that does not wrap: the text needs a fixed width (or `fill`) with `growType` `auto-height`.
- Using margins for every gap. Use `rowGap` and `columnGap` for even spacing, margins for one-off exceptions.
- Adding padding to children instead of the board.
- A background shape inside a layout board: it becomes a layout child. Give the board its own fill, or set the background `absolute: true`.
- Wrong order after creating children: set `zIndex` or `parentIndex`; in a row, a higher `zIndex` goes to the left.
- Forgetting to check: run `check-layout` and `render-preview` after building.
