---
name: design-system-setup
description: How to set up a design system in Penpot with this plugin's tools - order of work (colors, typography, spacing, radii, elevation, components, documentation board), library colors and typographies versus tokens, token naming, ramp and type scale sizes, light and dark themes. Use when the user asks for a design system, style guide, tokens, a library or a component library, or when starting a project that needs consistent styles.
agents: designer, component-builder, web-projects-director
---

# Design system setup

Do the layers in this order. Each one uses the one before. Tell the user the plan first, then build.

## Contents

- Order of work
- Library styles or tokens
- Tools
- Token naming
- Scale sizes
- Light and dark
- Files

## Order of work

1. **Style direction.** Pick a style and palette (see the `design-styles` skill if it is available).
2. **Colors.** Brand, neutral and status colors as primitives; then semantic roles (surface, text, border, action).
3. **Typography.** Font families, sizes, weights, line heights.
4. **Spacing scale**, then **radii**, then **elevation** (shadows), then border widths and opacity if needed.
5. **Components.** Button, input, card and the others the product needs, using only the system's styles (see the `ui-components` skill if it is available).
6. **Documentation board.** One board that shows colors, type, spacing and components, so people can see the system.

## Library styles or tokens

Penpot has two kinds of shared styles, and this plugin can make both:
- **Library colors and typographies** appear in the Assets panel. Shapes linked to them update when the style changes. Use them for colors and text styles people pick by hand.
- **Tokens** (sets and themes) hold every value: colors, spacing, radii, shadows, typography. Use them for values that components apply, and for light and dark modes.

A full system usually has both: library colors and typographies for the palette and text styles, and tokens for the rest. `create-design-system` makes both in one call. Library colors and typographies cannot be deleted by the plugin, so check names before creating them; a retry reuses the ones with the same path and name.

## Tools

- `get-library` and `get-tokens-sets`: read what exists first; do not duplicate.
- `create-design-system`: colors, typographies, token sets and themes in one call and one undo step. It checks the whole input first and writes nothing if anything is wrong. Give it a `name`: it becomes the folder of the library colors and typographies.
- `extract-design-system`: read the colors, text styles, spacing and radii a page already uses. Use it before building a system for an existing design.
- `promote-to-library`: turn colors and text styles already in use into library styles and link the shapes to them.
- `create-library-colors`, `create-library-typographies`, `modify-library-color`, `modify-library-typography`: single library styles.
- `apply-typography`: link texts to a library typography.
- `replace-color`: change one color everywhere in a page or selection.
- `create-tokens-set`, `modify-tokens-set`, `duplicate-tokens-set`: token sets. `apply-tokens`: apply a token to shapes (`tokenName` and `attr`, such as `fill`, `p1` to `p4`, `row-gap`, `r1` to `r4`, `font-size`, `shadow`).
- `create-token-theme`, `activate-token-theme`, `modify-token-theme`: themes group sets; activating a theme turns off the others in its group.
- `get-fonts`: list the fonts Penpot can use before naming a font family.
- `create-board`, `create-rectangle`, `create-text`: draw the documentation board.
- `create-component` and `create-variant-set`: build components and their states (the `component-builder` agent owns this).
- `render-preview` and `check-layout`: check the result.

## Token naming

- Names use dots for groups: `color.brand.500`, `space.4`, `radius.md`. The first part of the name becomes a group in Penpot.
- Two layers: primitives (`color.blue.500`) and roles (`color.action.primary`). Components use roles, not primitives.
- Names describe the job or the step, not the value: `space.4`, not `space.16px`.
- Lowercase, English, no spaces.
- Library colors and typographies use a path with `/` instead: `Brand / Primary 500`, `Heading / H1`.

## Scale sizes

- Color ramp: 10 steps (50, 100, 200 to 900) for the brand color and for the neutral; 5 to 7 for status colors (success, warning, error, info), at least 100, 500, 700.
- Type scale: 7 to 9 sizes, for example 12, 14, 16, 18, 20, 24, 30, 36, 48, with a ratio of about 1.2 to 1.25. Two font families at most. Weights 400, 500, 600, 700. Line height 1.4-1.6 for body, 1.1-1.3 for headings.
- Spacing: base 4, steps 4, 8, 12, 16, 20, 24, 32, 40, 48, 64.
- Radii (`borderRadius` tokens): none, sm 4, md 8, lg 12, xl 16, full 9999.
- Elevation (`shadow` tokens): 3 to 5 levels (none, sm, md, lg, xl), each with a y-offset and blur growing together.

## Light and dark

- Make one set of primitives, and one set of role tokens per mode (`light`, `dark`) with the same role names and different values.
- Make a theme group `mode` with two themes, `light` and `dark`, each holding the primitives set and its role set. Switch with `activate-token-theme`.
- Check every role pair in both modes (see the `accessible-contrast` skill if it is available).

## Files

- [steps.md](steps.md): a step-by-step call plan with examples, and what the documentation board contains.
