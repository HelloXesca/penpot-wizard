# Setup steps and examples

## Contents

- Call plan
- Example library styles
- Example tokens
- Scale sizes
- Light and dark
- Documentation board

## Call plan

0. `get-design-system-home`: where the components and the documentation board go.
1. `get-library` and `get-tokens-sets`. If styles or sets with the same names exist, ask before changing them.
2. For an existing design, `extract-design-system` (Designer) on the page first, and build on what it finds (from-existing.md).
3. `create-design-system` (Designer) with the colors, typographies, token sets and themes. One call, one undo step. If it refuses, it lists every problem: fix them all and call again.
4. For an existing design, `promote-to-library` (Designer) to link the shapes to the new library styles.
5. The Component Builder draws the documentation board (documentation.md) on the page of the home.
6. Build components inside the home board; apply tokens to their fills, padding, gaps and radii.
7. `check-layout` and `render-preview` (Component Builder) on the documentation board; fix what is wrong.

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

Sets: `primitives` for plain values, `light` and `dark` for roles (`roles` with one mode).

Roles: `color.surface.default`, `color.surface.raised`, `color.text.primary`, `color.text.secondary`, `color.border.default`, `color.action.primary`, `color.action.primary-hover`, `color.feedback.error`. A role refers to a primitive with `{name}`.

Radii are applied with the attribute names `r1` to `r4` in `apply-tokens`; shadows with `shadow`.

## Scale sizes

- Color ramp: 10 steps (50, 100, 200 to 900) for the brand color and for the neutral; 5 to 7 for status colors (success, warning, error, info), at least 100, 500, 700.
- Type scale: 7 to 9 sizes, for example 12, 14, 16, 18, 20, 24, 30, 36, 48, with a ratio of about 1.2 to 1.25. Two font families at most. Weights 400, 500, 600, 700. Line height 1.4-1.6 for body, 1.1-1.3 for headings.
- Spacing: base 4, steps 4, 8, 12, 16, 20, 24, 32, 40, 48, 64.
- Radii (`borderRadius` tokens): none, sm 4, md 8, lg 12, xl 16, full 9999.
- Elevation (`shadow` tokens): 3 to 5 levels (none, sm, md, lg, xl), each with a y-offset and blur growing together.

## Light and dark

- Make the set `primitives`, and one set of role tokens per mode (`light`, `dark`) with the same role names and different values; with one mode, one set `roles`.
- Make a theme group `mode` with the themes `light` and `dark`, each holding `primitives` and its role set. Switch with `activate-token-theme` (Designer).
- Check every role pair in both modes (see the `accessible-contrast` skill if it is available).

## Documentation board

See documentation.md: its name, place, sections and checks.
