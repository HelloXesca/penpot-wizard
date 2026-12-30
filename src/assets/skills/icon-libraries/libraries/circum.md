# Circum Icons

Light, thin outline icons with a minimal look.

- Library id: `circum`
- Licence: MPL-2.0 (no credit required)
- Home page: https://circumicons.com/

## Styles

| Style id | Style | Icons | Names |
|---|---|---|---|
| `outline` | Outline | 288 | `/skills/icon-libraries/names/circum-outline.txt` |

## Drawing an icon

1. Find the name: `grep` with a word (for example `arrow`) and the path `/skills/icon-libraries/names/circum-<style>.txt`, or call `get-icon-list` with libraryId `circum` and the style id.
2. Draw it with `draw-icon` (libraryId `circum`, styleId, iconName). Use the name exactly as listed.
