# Documentation board

## Contents

- Name and place
- Sections
- Checks

## Name and place

- The board is named `Documentation`, on the page of the home (`get-design-system-home`).
- It goes to the right of `COMPONENTS`: x = the right edge of `COMPONENTS` + 200, same y.
- The Component Builder draws it, with `create-board`, `create-rectangle` and `create-text`, after opening that page with `open-page`.
- In an older file a board named `Design system` on that page is the documentation board: use it, do not make a second one.

## Sections

Top to bottom, one board per section, in a column:

1. Colors: swatches with name and hex.
2. Typography: each text style with a sample line.
3. Spacing: a bar for each step.
4. Radii.
5. Elevation.
6. Components: the names of the families and what each is for. Do not copy the main components here.

Add a short line of use next to each group. Fill swatches with `libraryColorId`, so they stay linked, and use `apply-tokens` for token values.

## Checks

Run `check-layout` and `render-preview` on the board, and fix what is wrong.
