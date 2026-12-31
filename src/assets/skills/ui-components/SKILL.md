---
name: ui-components
description: Sizes, spacing, anatomy and states of common UI components - button, input, select, checkbox, radio, toggle, card, nav bar, tab bar, modal, toast, table, list item, avatar, badge - plus touch target minimums (44 px iOS, 48 dp Android). Use when drawing or building a component or a screen that contains one, and when deciding which states a component needs.
agents: component-builder, drawer
---

# UI components

Use these sizes unless the chosen design style or the user's design system says otherwise. All sizes are in px on a 1x frame. Spacing is a multiple of 4.

## Contents

- Touch targets
- Standard heights and radii
- States to draw
- Files

## Touch targets

- iOS: at least 44 x 44 pt.
- Android (Material): at least 48 x 48 dp.
- Web on touch screens: aim for 44 x 44 px. WCAG 2.2 requires at least 24 x 24 px (AA) with spacing.
- The visible shape can be smaller than the target; keep 8 px or more between targets.
- Desktop-only dense UI may use 32 px controls.

## Standard heights and radii

| Component | Height (px) | Horizontal padding | Radius |
|---|---|---|---|
| Button, small | 32 | 12 | 6-8 |
| Button, medium | 40 | 16 | 6-8 |
| Button, large (mobile default) | 48 | 20-24 | 8-12 |
| Input, select | 40 (desktop), 48 (mobile) | 12-16 | 6-8 |
| List item | 48-56 (one line), 64-72 (two lines) | 16 | 0 |
| Nav bar, desktop | 64-72 | 24-32 | 0 |
| Tab bar, mobile | 49-56 plus the home indicator area (34 at the bottom on iPhone) | 8 | 0 |
| Avatar | 24, 32, 40, 48, 64 | none | full circle |
| Badge | 20-24 | 8 | full pill |

Use one radius scale for the whole design (for example 4, 8, 12, 16, full).

## States to draw

- Every interactive component (button, input, select, checkbox, radio, toggle, tab, link): default, hover (desktop), focus, pressed, disabled. The design system check looks for focus and disabled in these families, by the words in variant names and values.
- Inputs and selects also: filled, error (with message), and optionally success.
- Toggle, checkbox and radio: off, on, and for checkbox also indeterminate.
- Lists and tables: loading, empty and error states exist even if the user did not ask; say which you drew.
- Build the states as variants of one component: make one component per state with `create-component`, named with `/` (`Button / Primary / Hover`), then combine them with `create-variant-set`. See the `penpot-naming` skill if it is available.
- To use a component in a screen, call `place-component` with the variant values and text overrides; to change the state of a copy, call `switch-variant`.
- Contrast for every state: see the `accessible-contrast` skill if it is available.

## Files

- [components/inputs.md](components/inputs.md): button, input, select, checkbox, radio, toggle.
- [components/containers.md](components/containers.md): card, modal, toast, table, list item.
- [components/navigation.md](components/navigation.md): nav bar, tab bar, tabs.
- [components/indicators.md](components/indicators.md): avatar, badge.
