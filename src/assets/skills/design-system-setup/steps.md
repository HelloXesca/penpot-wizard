# Setup steps and examples

## Contents

- Call plan
- Example library styles
- Example tokens
- Documentation board

## Call plan

1. `get-library` and `get-tokens-sets`. If styles or sets with the same names exist, ask before changing them.
2. For an existing design, `extract-design-system` on the page first, and build on what it finds.
3. `create-design-system` with the colors, typographies, token sets and themes. One call, one undo step. If it refuses, it lists every problem: fix them all and call again.
4. For an existing design, `promote-to-library` to link the shapes to the new library styles.
5. Draw the documentation board with `create-board` (one board per section, in a column), `create-rectangle` for swatches and `create-text` for labels. Fill swatches with `libraryColorId` so they stay linked, and use `apply-tokens` for token values.
6. Build components; apply tokens to their fills, padding, gaps and radii.
7. `check-layout` and `render-preview` on the documentation board; fix what is wrong.

Pass lists as arrays of plain objects, never as a JSON string.

## Example library styles

```
colors: [
  { "name": "Primary 500", "path": "Brand", "color": "#2563EB" },
  { "name": "900", "path": "Neutral", "color": "#111827" }
]
typographies: [
  { "name": "H1", "path": "Heading", "fontFamily": "Inter", "fontWeight": "700", "fontSize": 36, "lineHeight": 1.2 },
  { "name": "Body", "path": "Text", "fontFamily": "Inter", "fontWeight": "400", "fontSize": 16, "lineHeight": 1.5 }
]
```

Use `get-fonts` to confirm the family exists.

## Example tokens

```
{ "type": "color", "name": "color.brand.500", "value": "#2563eb" }
{ "type": "color", "name": "color.action.primary", "value": "{color.brand.500}" }
{ "type": "spacing", "name": "space.4", "value": 16 }
{ "type": "borderRadius", "name": "radius.md", "value": 8 }
{ "type": "fontSizes", "name": "font.size.lg", "value": 18 }
{ "type": "fontFamilies", "name": "font.family.body", "value": "Inter" }
{ "type": "shadow", "name": "elevation.md", "value": { "color": "#0000001F", "offsetX": 0, "offsetY": 4, "blur": 12, "spread": 0, "inset": false } }
```

Roles: `color.surface.default`, `color.surface.raised`, `color.text.primary`, `color.text.secondary`, `color.border.default`, `color.action.primary`, `color.action.primary-hover`, `color.feedback.error`. A role refers to a primitive with `{name}`.

Radii are applied with the attribute names `r1` to `r4` in `apply-tokens`; shadows with `shadow`.

## Documentation board

Name it `Design system`. Sections, top to bottom: colors (swatches with name and hex), typography (each text style with a sample line), spacing (bars of each step), radii, elevation, components (a link to or a copy of the `COMPONENTS` board). Add a short line of use next to each group.
