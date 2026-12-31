# A system from existing screens

## Contents

- Read
- Propose
- Create and link
- Report

## Read

- Ask which pages to use.
- Read each chosen page with `extract-design-system` (Designer). Pass `pageId`; the page does not need to be open.
- One read covers 2,000 layers. A larger page is done board by board, with `shapeIds`, and you say what is left.
- Note the colors, text styles, spacing and radii, and how often each is used.

## Propose

Propose a smaller set, and say for each part:

- which near-equal values become one (for example three greys that differ by one step), and which value stays;
- the names: library colors and typographies as `<System name> / <Group>`, tokens as `color.neutral.500`, `space.4`, `font.size.lg`;
- what stays as it is, because it is used once or looks intended.

Wait for a yes. Nothing changes before it. A file that already has tokens keeps its own names.

## Create and link

1. `create-design-system` (Designer) with what was agreed, in one call.
2. Then page by page: the agent that has `open-page` (Web Projects Director, Penpot Wizard, Component Builder) opens the page, because Penpot writes only to the open page.
3. The Designer links the colors and text styles in use with `promote-to-library`. The Component Builder links the texts that are left with `apply-typography`.
4. Where a near-equal value was merged, the Modifier replaces it with `replace-color`.

## Report

At the end, the agent that opened pages opens the page the user was on when you began.

After each page, say what was linked. At the end, name the pages and boards that are left, and any step that failed. When asked again, go on from there: styles with the same path and name are reused.
