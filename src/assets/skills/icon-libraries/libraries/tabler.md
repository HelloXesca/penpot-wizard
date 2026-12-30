# Tabler Icons

The largest set here. 2px stroke on a 24px grid, with a filled variant for part of it; good when you need rare icons.

- Library id: `tabler`
- Licence: MIT (no credit required)
- Home page: https://tabler-icons.io/

## Styles

| Style id | Style | Icons | Names |
|---|---|---|---|
| `outline` | Outline | 4565 | `/skills/icon-libraries/names/tabler-outline.txt` |
| `filled` | Filled | 857 | `/skills/icon-libraries/names/tabler-filled.txt` |

## Drawing an icon

1. Find the name: `grep` with a word (for example `arrow`) and the path `/skills/icon-libraries/names/tabler-<style>.txt`, or call `get-icon-list` with libraryId `tabler` and the style id.
2. Draw it with `draw-icon` (libraryId `tabler`, styleId, iconName). Use the name exactly as listed.
