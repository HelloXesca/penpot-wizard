---
name: accessible-contrast
description: WCAG 2.2 contrast rules for colors in a design - minimum ratios for text, large text, UI components and focus indicators, how to compute the ratio from hex colors, tested text-on-background pairs, and how to handle disabled, placeholder, link and dark mode states. Use whenever you choose or change text, icon, border or background colors, or check a design for readability.
agents: designer, drawer, modifier
---

# Accessible contrast

Check contrast every time you pick a text color, an icon color or a border color. Do it while drawing, not afterwards.

## Contents

- Minimum ratios
- How to check a pair
- Working rules
- Files

## Minimum ratios

WCAG 2.2, level AA:

| What | Minimum ratio |
|---|---|
| Body text and small text | 4.5:1 |
| Large text (24 px or more, or 18.5 px or more in bold) | 3:1 |
| UI component boundaries and states (input border, checkbox, toggle) | 3:1 against the background next to them |
| Icons and graphics needed to understand the screen | 3:1 |
| Focus indicator | 3:1 against the colors next to it |

Not required: disabled controls, purely decorative shapes, logos. Do not rely on this to make text faint: a disabled label is still read by many people.

## How to check a pair

1. Convert each channel to 0-1 (value / 255).
2. Linearize it: if c <= 0.04045 then c / 12.92, else ((c + 0.055) / 1.055) ^ 2.4.
3. L = 0.2126 R + 0.7152 G + 0.0722 B.
4. Ratio = (L_lighter + 0.05) / (L_darker + 0.05).

In a script, run these four lines for the two hex colors and compare with the table. Do not estimate by eye. Rough anchors: white on black is 21:1; white on `#767676` is 4.5:1, the lightest gray that works as text on white.

## Working rules

- Text on a solid fill: check the text color against that fill, not against the page background.
- Text on an image or gradient: put a solid or semi-opaque layer under the text, and check against the worst part of the image under the text.
- Never use color alone to carry meaning (error, success, selected). Add an icon, a label or a shape change.
- Semi-transparent text or fills change the real color: compute the blended color first, then the ratio.
- When a brand color fails, keep it for large shapes and use a darker or lighter step of it for text and borders.
- Name role colors so the pair can be read from the names: `text.*` goes on `surface.*` (`color.text.primary` on `color.surface.default`), and `on-X` goes on `X` (`color.on-primary` on `color.primary`). The design system check measures these pairs in every theme; names with `disabled` or `inverse` are left out.
- Disabled, placeholder, link and dark-mode rules: [states-and-dark-mode.md](states-and-dark-mode.md).
- Tested pairs you can copy: [safe-pairs.md](safe-pairs.md).

## Files

- [safe-pairs.md](safe-pairs.md): text and background pairs with their ratios, light and dark.
- [states-and-dark-mode.md](states-and-dark-mode.md): disabled, placeholder, link, focus, error and dark mode, plus do and don't.
