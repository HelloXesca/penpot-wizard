---
name: design-system-setup
description: How to set up a design system in Penpot with this plugin's tools, from nothing or from existing screens: look first, plan and size (Starter or Full), order of work and which agent does what, the default place, library colors and typographies versus tokens, token naming, scales, light and dark themes. Use when the user asks for a design system, style guide, tokens, a library or a component library, or when starting a project that needs consistent styles.
agents: designer, component-builder, web-projects-director
---

# Design system setup

Look first, show a plan and wait for a yes, then build in this order. Each layer uses the one before.

## Contents

- Look first
- Plan first
- Order of work
- The default place
- Library styles or tokens
- Tools
- Token naming
- Light and dark
- Files

Only the agent that talks to the user asks about a plan and waits. A called agent carries out what its caller sent and uses the design system that exists. If the user approved a plan, send it to the agent you call and say so.

## Look first

Before you create anything, read the file: `get-library` (this file, and each connected library you know by id), `get-tokens-sets` and `get-design-system-home`. If a system exists and no plan is approved, say so ("This file already uses Acme DS.") and end your answer with this question, before any plan: "Do you want to extend it, start a new one, or stop?" An existing file keeps the token names it has.

## Plan first

Show a short plan and wait for a yes: style, colors, text styles, scales, modes, components, and where it all goes (the home that `get-design-system-home` names). Ask for the size. Starter: one brand and one neutral ramp, status colors, 7 text styles, spacing, radii and 5 components (Button, Input, Card, Badge, Avatar). Full: everything in this skill, with the sizes of [steps.md](steps.md). For a system made from existing screens, see [from-existing.md](from-existing.md). Grouping components by atomic design is an offer, never a rule: [atomic-design.md](atomic-design.md).

## Order of work

The Designer makes colors, text styles, tokens and themes in one `create-design-system` call. The Component Builder makes the components, their variants and the documentation board, because it has the board tools. If you do not have a tool named here, leave that step to the agent that has it: delegate it if you can, else say so in your answer.

1. **Style direction.** Pick a style and palette (see the `design-styles` skill if it is available).
2. **Colors.** Brand, neutral and status colors as primitives; then semantic roles (surface, text, border, action).
3. **Typography.** Font families, sizes, weights, line heights.
4. **Spacing scale**, then **radii**, then **elevation** (shadows), then border widths and opacity if needed.
5. **Components.** Inside the home, grouped by family (see "The default place"): button, input, card and the others the product needs, using only the system's styles (see the `ui-components` skill if it is available).
6. **Documentation board.** A board named `Documentation`, on the page of the home, to the right of `COMPONENTS`: [documentation.md](documentation.md).
7. **Report.** Say what was made and where. If a step failed, name it, with what was made and what was not. When asked again, go on from there: styles and components with the same path and name are reused, not made twice.

## The default place

- Page: `Design system`.
- Components: a board named `COMPONENTS` on it, every component inside, grouped by family.
- Documentation: a board named `Documentation` to its right (an older file may call it `Design system`).
- Colors and text styles: the folder `<System name> / <Group>`.
- Component names: `<Family> / <Variant>`, without the system name.
- Tokens: the set `primitives`, plus one role set per mode (`light`, `dark`) or `roles` when there is one mode, theme group `mode`.

A file that already has its own place for components keeps it: build where `get-design-system-home` says. Never move a main component with a script.

## Library styles or tokens

Penpot has two kinds of shared styles, and this plugin can make both:
- **Library colors and typographies** appear in the Assets panel. Shapes linked to them update when the style changes. Use them for colors and text styles people pick by hand.
- **Tokens** (sets and themes) hold every value: colors, spacing, radii, shadows, typography. Use them for values that components apply, and for light and dark modes.

A full system usually has both: library colors and typographies for the palette and text styles, and tokens for the rest. `create-design-system` makes both in one call. Library colors and typographies cannot be deleted by the plugin, so check names before creating them.

## Tools

- `get-design-system-home`: where components belong, and why.
- `open-page`: the Component Builder opens the page of the home; the user is taken back afterwards.
- `get-library` and `get-tokens-sets` (Designer, Component Builder): read what exists.
- `create-design-system` (Designer): colors, typographies, token sets and themes in one call and one undo step. It checks the whole input first and writes nothing if anything is wrong. Give it a `name`: it becomes the folder of the library colors and typographies.
- `extract-design-system` (Designer): read the colors, text styles, spacing and radii a page already uses. Use it before building a system for an existing design.
- `promote-to-library` (Designer): turn colors and text styles already in use into library styles and link the shapes to them.
- `create-library-colors`, `create-library-typographies`, `modify-library-color`, `modify-library-typography` (Designer): single library styles.
- `apply-typography` (Component Builder): link texts to a library typography.
- `replace-color` (Modifier): change one color everywhere in a page or selection.
- `create-tokens-set`, `modify-tokens-set`, `duplicate-tokens-set` (Designer): token sets. `apply-tokens` (Designer, Component Builder): apply a token to shapes (`tokenName` and `attr`, such as `fill`, `p1` to `p4`, `row-gap`, `r1` to `r4`, `font-size`, `shadow`).
- `create-token-theme`, `activate-token-theme`, `modify-token-theme` (Designer): themes group sets; activating a theme turns off the others in its group.
- `get-fonts` (Designer, Component Builder): list the fonts Penpot can use before naming a font family.
- `create-board`, `create-rectangle`, `create-text` (Component Builder): draw the documentation board.
- `create-component` and `create-variant-set` (Component Builder): build components and their states.
- `render-preview` and `check-layout` (Component Builder): check the result.

## Token naming

- Names use dots for groups: `color.brand.500`, `space.4`, `radius.md`. The first part of the name becomes a group in Penpot.
- Two layers: primitives (`color.blue.500`) and roles (`color.action.primary`). Components use roles, not primitives.
- Names describe the job or the step, not the value: `space.4`, not `space.16px`.
- Lowercase, English, no spaces.
- Library colors and typographies use a path with `/` instead: `Brand / Primary 500`, `Heading / H1`.

## Light and dark

- Make the set `primitives`, and one set of role tokens per mode (`light`, `dark`) with the same role names and different values; with one mode, one set `roles`.
- Make a theme group `mode` with the themes `light` and `dark`, each holding `primitives` and its role set. Switch with `activate-token-theme` (Designer).
- Check every role pair in both modes (see the `accessible-contrast` skill if it is available).

## Files

- [steps.md](steps.md): a step-by-step call plan with examples, and the scale sizes.
- [from-existing.md](from-existing.md): a system made from existing screens.
- [documentation.md](documentation.md): the documentation board.
- [atomic-design.md](atomic-design.md): grouping components by atomic design, when the user wants it.
