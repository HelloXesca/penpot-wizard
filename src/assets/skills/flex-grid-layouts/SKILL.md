---
name: flex-grid-layouts
description: Penpot flex layout and grid layout as this plugin sets them - when to use which, the properties (direction, wrap, gap, padding, alignment, sizing fill, hug or fixed, child alignment), responsive patterns (card grid, nav bar, sidebar with content, centered column) and common mistakes. Use whenever you create or change a board whose children should be arranged automatically, or fix spacing and alignment problems.
agents: drawer, modifier, component-builder
---

# Flex and grid layouts

A board can have a `flex` layout or a `grid` layout. The board's children are then placed by the layout, not by their x and y. Use a layout for every row, column, stack, list and card grid; place by x and y only for free-form art.

## Contents

- Which layout to use
- Properties
- Child properties
- Files

## Which layout to use

- **Flex** for one direction: a nav bar, a button with icon and label, a form (column), a list, a stack of sections, a row of cards that wraps.
- **Grid** for two directions with aligned columns and rows: a dashboard, a page with sidebar and content, a gallery, a pricing table.
- A grid of equal cards that must wrap by width is flex with `wrap`; a grid with fixed column tracks is grid.
- Nest them: a page is a flex column of sections; each section is a flex or grid.

## Properties

Set on a board with `create-board` or `modify-board`, in `flex` or `grid`. To remove a layout, `modify-board` with `propertiesToRemove: ["flex"]` or `["grid"]`.

Flex:
- `dir`: `row`, `row-reverse`, `column`, `column-reverse`.
- `wrap`: `wrap` or `nowrap`.

Grid:
- `dir`: `row` or `column`.
- `columns` and `rows`: arrays of tracks `{ type, value }`, with `type` `flex`, `fixed`, `percent` or `auto` (`value` is a number, or null for `auto`).

Both:
- `rowGap`, `columnGap`: space between children.
- `topPadding`, `rightPadding`, `bottomPadding`, `leftPadding`, or the shorthands `verticalPadding` and `horizontalPadding`.
- `alignItems`: `start`, `end`, `center`, `stretch` (across the main direction).
- `justifyContent`: `start`, `center`, `end`, `space-between`, `space-around`, `space-evenly`, `stretch` (along the main direction).
- `alignContent`, `justifyItems`: for wrapped lines and grid cells.
- `layoutHorizontalSizing`, `layoutVerticalSizing`: `fix`, `fill`, `auto`, `fit-content`.
- On the board itself, `boardHorizontalSizing` and `boardVerticalSizing`: `fix` or `auto` (auto = hug content).

## Child properties

Set on a child shape in `layoutChild`:
- `horizontalSizing`, `verticalSizing`: `fix` (keep the size), `fill` (share the free space), `auto` (hug the content).
- `alignSelf`: `auto`, `start`, `center`, `end`, `stretch`.
- Margins: `topMargin`, `rightMargin`, `bottomMargin`, `leftMargin`, `horizontalMargin`, `verticalMargin`.
- `minWidth`, `maxWidth`, `minHeight`, `maxHeight`: limits for `fill` children; `maxWidth` keeps text lines readable.
- `absolute`: true takes the child out of the flow (badges, floating buttons).
- `zIndex`: in a flex layout it sets the order. In a row, the higher `zIndex` appears on the left; in a column, on the top.

Create children in order (by `layoutChild.zIndex` or `parentIndex`) as the `create-board` description says.

## Files

- [patterns.md](patterns.md): card grid, nav bar, sidebar with content, centered column, stacks, and the common mistakes.
