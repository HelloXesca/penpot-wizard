# Setup steps and examples

## Contents

- Call plan
- Example color tokens
- Example other tokens
- Documentation board

## Call plan

1. `get-tokens-sets`. If a set with the same names exists, ask before changing it.
2. `create-tokens-set` for primitives: colors (brand ramp, neutral ramp, status), then another set for spacing, radii, font sizes and families.
3. `create-tokens-set` for roles, for `light`, and again for `dark` if asked.
4. `activate-tokens-set` for the sets that should be on.
5. Draw the documentation board with `create-board` (one board per section, in a column), `create-rectangle` for swatches and `create-text` for labels; then `apply-tokens` so swatches use their tokens.
6. Build components; apply tokens to their fills, padding, gaps and radii.
7. `check-layout` and `render-preview` on the documentation board; fix what is wrong.

Pass tokens as an array of plain objects, never as a JSON string.

## Example color tokens

```
{ "type": "color", "name": "color.brand.500", "value": "#2563eb" }
{ "type": "color", "name": "color.neutral.900", "value": "#111827" }
{ "type": "color", "name": "color.success.700", "value": "#15803d" }
```

Roles: `color.surface.default`, `color.surface.raised`, `color.text.primary`, `color.text.secondary`, `color.border.default`, `color.action.primary`, `color.action.primary-hover`, `color.feedback.error`.

## Example other tokens

```
{ "type": "spacing", "name": "space.4", "value": 16 }
{ "type": "dimension", "name": "radius.md", "value": 8 }
{ "type": "fontSizes", "name": "font.size.lg", "value": 18 }
{ "type": "fontFamilies", "name": "font.family.body", "value": "Inter" }
```

Use `get-fonts` to confirm the family exists. Radii are applied with the attribute names `r1` to `r4` in `apply-tokens`. This plugin has no `borderRadius` token type, so radii use `dimension`; if `apply-tokens` rejects it, use `number` and report the error to the user.

## Documentation board

Name it `Design system`. Sections, top to bottom: colors (swatches with token name and hex), typography (each size with a sample line), spacing (bars of each step), radii, elevation, components (a link to or a copy of the `COMPONENTS` board). Add a short line of use next to each group.
