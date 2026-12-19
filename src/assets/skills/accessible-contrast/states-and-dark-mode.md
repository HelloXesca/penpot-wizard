# States, dark mode, do and don't

## Contents

- Text states
- Control states
- Dark mode
- Do and don't

## Text states

- **Placeholder:** treat it as text. Use at least 4.5:1 (`#6b7280` on white). Never use a placeholder instead of a label.
- **Disabled:** WCAG does not require a ratio, but keep the label readable. Lower emphasis with a lighter fill and keep the text near 3:1 or better; show the state also by shape (no shadow, flat fill).
- **Links in body text:** 3:1 against the surrounding text and an underline, or 4.5:1 against the background and a second cue. The safest choice is to underline links.
- **Error text:** 4.5:1, and add an icon or the word "Error"; do not rely on red alone.

## Control states

- Input border, checkbox and radio outline, toggle track: 3:1 against the background.
- Focus indicator: a 2 px outline or more, 3:1 against the control and the background, with a 2 px offset when the control has a fill.
- Hover and pressed states may change fill, but the label must keep 4.5:1 in every state. Check each state, not only the default.
- Selected tab or item: do not signal it with color only; add an underline, a bar or a bold weight.

## Dark mode

- Do not invert colors. Re-pick each text and surface and check the pairs again.
- Use an off-black surface (`#111827`, `#0f172a`) and off-white text (`#f3f4f6`) rather than pure `#000000` on `#ffffff`, which can glare.
- Brand colors that pass on white often fail on dark. Use a lighter step (for example `#60a5fa` instead of `#2563eb`) for text and icons on dark.
- Raise surfaces with lighter fills, not with shadows, which are hard to see on dark.

## Do and don't

- Do check every text color against the fill directly under it.
- Do keep text at 4.5:1 or more, even when it is secondary.
- Do keep a visible focus style on every interactive element.
- Don't put light gray text on white, or white text on a pastel fill.
- Don't put text on a photo without a solid or dimmed layer.
- Don't say "it looks fine": give the ratio.
