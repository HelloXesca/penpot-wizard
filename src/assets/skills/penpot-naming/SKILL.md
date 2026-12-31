---
name: penpot-naming
description: Naming rules for Penpot boards, layers, groups and components, so the layers panel and the assets panel stay readable. Use whenever you create, rename or convert shapes, boards or components.
agents: drawer, component-builder, modifier
---

# Naming in Penpot

Every shape you create gets a name. Penpot's default names ("Rectangle", "Board", "Group 12") tell a designer nothing, so never leave them.

## Contents

- Boards
- Layers inside a board
- Components
- Renaming

## Boards

- A screen board is named after the screen, in title case: `Home`, `Checkout`, `Settings / Notifications`.
- Add the breakpoint when there are several: `Home - Desktop`, `Home - Mobile`.
- A section inside a screen is named after its job: `Header`, `Hero`, `Pricing`, `Footer`.
- Components live in the home of the design system: by default a board named `COMPONENTS` on a page named `Design system`, but a file can have its own place. If you were not told where it is and cannot look it up, say so in your answer. Keep the name `COMPONENTS` exactly. The documentation board is named `Documentation`.

## Layers inside a board

- Name a layer after what it is for, not what it is: `Primary button`, `Product photo`, `Price`, not `Rectangle 3` or `Text`.
- Background shapes: `Background`, or `<thing> background` (`Card background`).
- Text layers: the role of the text (`Title`, `Subtitle`, `Body`, `Label`, `Caption`), not the text itself. A text layer named after its content goes stale when the copy changes.
- Icons: `Icon / <icon name>` (`Icon / arrow-right`).
- Groups and layout boards: the content they hold (`Nav links`, `Feature list`, `Card grid`).
- Use sentence case, one language (English), and no numbering unless the items are really ordered (`Step 1`, `Step 2`).

## Components

- Use `/` to group components in the assets panel, from general to specific: `Button / Primary`, `Button / Secondary`, `Form / Input / Text`, `Card / Product`.
- The last part names the variant or the specific case; the first part names the family. Keep families short and plural-free (`Button`, not `Buttons`).
- Layers inside a component follow the layer rules above, so overrides keep their meaning in every copy: `Label`, `Icon`, `Background`.
- A copy of a component keeps the component's name unless it has a different job on the page (`Button / Primary` used as `Sign up button`).
- Variant sets take their name and values from the component paths: `Button / Primary` and `Button / Secondary` make the set `Button` with the values `Primary` and `Secondary`. Name the components that way before combining them.
- Give every layer a component's copies may override a unique name inside the component (`Label`, `Icon`), because `place-component` finds the layers to override by name.

## Renaming

- When you change what a shape does, rename it in the same step.
- When you rename a component family, rename every component in it so the `/` groups stay together.
- Before reporting back, check the layer tree: no layer should still have a default name.
