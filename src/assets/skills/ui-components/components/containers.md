# Containers

## Contents

- Card
- Modal
- Toast
- Table
- List item

## Card

- Padding 16 or 24; radius 8-16; 1 px border or a soft shadow (not both heavy).
- Anatomy: optional media on top (16:9 or 4:3), title (16-20 px, weight 600), body (14-16 px), optional footer with actions.
- Gap between elements 8-16. Gap between cards in a grid 16-24.
- A clickable card has hover and focus states for the whole card and one main action.

## Modal

- Desktop width 400-560 (small to large), max height 80 percent of the viewport; mobile: full width with 16 px side margin, or a bottom sheet.
- Padding 24. Radius 12-16. Backdrop: black at 40-60 percent opacity.
- Anatomy: title, close button (44 px target) at the top right, content, footer with actions right-aligned (secondary left of primary). On mobile stack full-width buttons.
- One purpose per modal. A destructive confirm names the action ("Delete project"), not "OK".

## Toast

- Width 320-400 (desktop), full width minus 16 margin (mobile). Padding 12-16, radius 8, shadow.
- Anatomy: status icon, message (one or two lines), optional action, optional close.
- Placed at the bottom center or top right, 16-24 from the edge. Auto-dismisses after about 5 s unless it has an action.

## Table

- Row height 48 (comfortable) or 40 (dense); header row 40-48, weight 600, bottom border 1 px.
- Cell padding 12-16 horizontally. Align text left, numbers right.
- Zebra stripes or row dividers, not both. Draw the hover row and the selected row.
- Also draw: empty, loading and sort indicator on the header.

## List item

- Height 48-56 (one line), 64-72 (two lines). Padding 16 horizontally.
- Anatomy: leading (icon 24 or avatar 40), title 16 px, optional subtitle 14 px in a secondary color, trailing (value, switch or chevron).
- Divider 1 px, inset to the text start when there is a leading element.
- States: default, hover, pressed, selected, disabled.
