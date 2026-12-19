---
name: design-system-setup
description: How to set up a design system in Penpot with this plugin's tools - order of work (colors, typography, spacing, radii, elevation, components, documentation board), token naming, ramp and type scale sizes, light and dark. Use when the user asks for a design system, style guide, tokens or a component library, or when starting a project that needs consistent styles.
agents: designer, component-builder, web-projects-director
---

# Design system setup

Do the layers in this order. Each one uses the one before. Tell the user the plan first, then build.

## Contents

- Order of work
- Tools
- Token naming
- Scale sizes
- Light and dark
- Files

## Order of work

1. **Style direction.** Pick a style and palette (see the `design-styles` skill if it is available).
2. **Color tokens.** Brand, neutral, and status colors, as primitives; then semantic roles (surface, text, border, action).
3. **Typography.** Font families, sizes, weights, line heights.
4. **Spacing scale**, then **radii**, then **elevation** (shadows), then border widths and opacity if needed.
5. **Components.** Button, input, card and the others the product needs, using only tokens (see the `ui-components` skill if it is available).
6. **Documentation board.** One board that shows colors, type, spacing and components, so people can see the system.

## Tools

Verified names in this plugin:
- `get-tokens-sets`: read the existing sets and tokens first; do not duplicate.
- `create-tokens-set`: create a set with tokens (`type`, `name`, `value`). Types include color, spacing, dimension, fontSizes, fontFamilies, fontWeights, letterSpacing, opacity, number, string, borderWidth, sizing.
- `modify-tokens-set`, `activate-tokens-set`, `remove-tokens-set`: change, switch on or delete a set.
- `apply-tokens`: apply a token to shapes (`tokenName` and `attr`, such as `fill`, `p1` to `p4`, `row-gap`, `r1` to `r4`, `font-size`).
- `get-fonts`: list the fonts Penpot can use before naming a font family.
- `create-board`, `create-rectangle`, `create-text`: draw the documentation board.
- `convert-to-component` and the `COMPONENTS` board: build components (the `component-builder` agent owns this).
- `render-preview` and `check-layout`: check the result.

Tokens are not the same as Penpot's shared library colors and typographies; this plugin has tools for tokens, not for library styles. Say so if the user asks for library styles.

## Token naming

- Names use dots for groups: `color.brand.500`, `space.4`, `radius.md`. The first part of the name becomes a group in Penpot.
- Two layers: primitives (`color.blue.500`) and roles (`color.action.primary`). Components use roles, not primitives.
- Names describe the job or the step, not the value: `space.4`, not `space.16px`.
- Lowercase, English, no spaces.

## Scale sizes

- Color ramp: 10 steps (50, 100, 200 to 900) for the brand color and for the neutral; 5 to 7 for status colors (success, warning, error, info), at least 100, 500, 700.
- Type scale: 7 to 9 sizes, for example 12, 14, 16, 18, 20, 24, 30, 36, 48, with a ratio of about 1.2 to 1.25. Two font families at most. Weights 400, 500, 600, 700. Line height 1.4-1.6 for body, 1.1-1.3 for headings.
- Spacing: base 4, steps 4, 8, 12, 16, 20, 24, 32, 40, 48, 64.
- Radii: none, sm 4, md 8, lg 12, xl 16, full 9999.
- Elevation: 3 to 5 levels (none, sm, md, lg, xl), each a shadow with a y-offset and blur growing together.

## Light and dark

- Make one set of primitives and one set of role tokens per mode (`light`, `dark`) with the same role names and different values. Use `activate-tokens-set` to switch.
- Check every role pair in both modes (see the `accessible-contrast` skill if it is available).

## Files

- [steps.md](steps.md): a step-by-step call plan with example token sets, and what the documentation board contains.
