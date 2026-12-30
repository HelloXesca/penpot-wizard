# Heroicons

Made by the Tailwind CSS team. Small, clean set for product UI; outline on a 24px grid, solid in 24, 20 and 16px.

- Library id: `heroicons`
- Licence: MIT (no credit required)
- Home page: https://heroicons.com/

## Styles

| Style id | Style | Icons | Names |
|---|---|---|---|
| `outline-24` | Outline 24px | 324 | `/skills/icon-libraries/names/heroicons-outline-24.txt` |
| `solid-24` | Solid 24px | 324 | `/skills/icon-libraries/names/heroicons-solid-24.txt` |
| `solid-20` | Solid 20px (mini) | 324 | `/skills/icon-libraries/names/heroicons-solid-20.txt` |
| `solid-16` | Solid 16px (micro) | 316 | `/skills/icon-libraries/names/heroicons-solid-16.txt` |

## Drawing an icon

1. Find the name: `grep` with a word (for example `arrow`) and the path `/skills/icon-libraries/names/heroicons-<style>.txt`, or call `get-icon-list` with libraryId `heroicons` and the style id.
2. Draw it with `draw-icon` (libraryId `heroicons`, styleId, iconName). Use the name exactly as listed.
