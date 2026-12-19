# Inputs and controls

## Contents

- Button
- Input
- Select
- Checkbox and radio
- Toggle

## Button

- Anatomy: container, label, optional leading or trailing icon (16-20 px, 8 px gap to the label).
- Height 32, 40 or 48; padding 12 to 24 horizontally; radius 6 to 12; label 14-16 px, weight 500-600, sentence case.
- Variants: primary (filled), secondary (outline or tonal), tertiary (text only), destructive. One primary button per view area.
- Minimum width: 64 px. Icon-only buttons are square (40 or 48) and need an accessible name.
- States: default, hover (slightly darker or lighter fill), focus (2 px outline, offset 2), pressed (darker than hover), disabled (flat, lighter), loading (label replaced by a spinner, same width).

## Input

- Anatomy: label above (12-14 px, weight 500), field (height 40 or 48, 1 px border, radius 6-8, padding 12-16), optional helper text below (12 px).
- Gap label to field: 4-8. Gap field to helper text: 4.
- Text inside 14-16 px. On mobile use 16 px so the browser does not zoom on focus.
- States: default, hover (darker border), focus (2 px accent border or outline), filled, disabled, error (red border, error icon, message below in the error color).
- Never use the placeholder as the only label.

## Select

- Same box as an input, with a chevron icon (16-20 px) at the right.
- The open menu: radius like the input, 1 px border or shadow, option height 40 (48 on mobile), selected option marked with a check and a tint.
- States as for input, plus open.

## Checkbox and radio

- Box 20 x 20 (checkbox, radius 4) or circle 20 (radio); 16 px minimum on dense desktop UI.
- The whole row (box plus label) is the touch target, 44 or 48 high. Gap box to label: 8-12.
- States: off, on, indeterminate (checkbox only), hover, focus, disabled, error.
- Use radio for one choice from a few visible options, checkbox for zero or more choices.

## Toggle

- Track 40-52 x 24-32, knob 20-24, knob inset 2-4. Use it for settings that apply at once.
- States: off, on, focus, disabled. Do not signal on and off by color alone: move the knob to the other side.
