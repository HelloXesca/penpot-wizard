---
name: screen-types
description: Structure recipes for 12 common screens - landing page, pricing, dashboard, login and sign up, onboarding, settings, profile, checkout, empty state, error and 404, list-detail, mobile tab-bar home - with the sections in order, typical content and frame sizes. Use when planning or drawing a screen of one of these types, or when the user names a type of page and gives no structure.
agents: designer, planner, web-projects-director, penpot-wizard
---

# Screen types

Pick the recipe that matches the request, read its file, and adapt the content to the brief. A recipe gives the order of sections, not the look: take colors and type from the chosen style.

## Contents

- Frame sizes
- Recipes
- Rules

## Frame sizes

| Target | Frame (width x height) | Content width |
|---|---|---|
| Desktop | 1440 x 1024 | 1120-1280 centered |
| Tablet | 768 x 1024 | 704 (32 side margin) |
| Mobile | 390 x 844 | 342 (24 side margin) or 358 (16) |

Use `get-device-size-presets` for other devices. Heights grow with content: web pages are taller than the frame; app screens fit the frame.

## Recipes

Marketing and web pages, in [screens/web-pages.md](screens/web-pages.md):
- Landing page
- Pricing
- Error and 404

Product screens, in [screens/product-screens.md](screens/product-screens.md):
- Dashboard
- List-detail
- Settings
- Profile
- Empty state

Flows, in [screens/flows.md](screens/flows.md):
- Login and sign up
- Onboarding
- Checkout
- Mobile tab-bar app home

## Rules

- Draw the desktop and mobile versions of a page when the user says "responsive" or "web"; draw only mobile for an app.
- One primary action per screen area. Say what it is before drawing.
- Use real, specific content, not "Lorem ipsum" or "Feature 1". Ask for the product details if you have none.
- Name boards by section (`Hero`, `Pricing`, `Footer`). See the `penpot-naming` skill if it is available.
- Use auto layout for sections and stacks. See the `flex-grid-layouts` skill if it is available.
- After drawing, check each recipe's section list: nothing missing, nothing extra.
