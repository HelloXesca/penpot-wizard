# Ionicons

Made by the Ionic team for mobile apps; filled, outline and sharp variants of the same icons.

- Library id: `ionicons`
- Licence: MIT (no credit required)
- Home page: https://ionicons.com/

## Styles

| Style id | Style | Icons | Names |
|---|---|---|---|
| `filled` | Filled (default) | 515 | `/skills/icon-libraries/names/ionicons-filled.txt` |
| `outline` | Outline (suffix -outline) | 421 | `/skills/icon-libraries/names/ionicons-outline.txt` |
| `sharp` | Sharp (suffix -sharp) | 421 | `/skills/icon-libraries/names/ionicons-sharp.txt` |

## Drawing an icon

1. Find the name: `grep` with a word (for example `arrow`) and the path `/skills/icon-libraries/names/ionicons-<style>.txt`, or call `get-icon-list` with libraryId `ionicons` and the style id.
2. Draw it with `draw-icon` (libraryId `ionicons`, styleId, iconName). Use the name exactly as listed.
