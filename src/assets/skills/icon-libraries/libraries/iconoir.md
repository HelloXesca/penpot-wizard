# Iconoir

Rounded, friendly 1.5px stroke; a large regular set and a smaller solid set.

- Library id: `iconoir`
- Licence: MIT (no credit required)
- Home page: https://iconoir.com/

## Styles

| Style id | Style | Icons | Names |
|---|---|---|---|
| `regular` | Regular | 1383 | `/skills/icon-libraries/names/iconoir-regular.txt` |
| `solid` | Solid | 288 | `/skills/icon-libraries/names/iconoir-solid.txt` |

## Drawing an icon

1. Find the name: `grep` with a word (for example `arrow`) and the path `/skills/icon-libraries/names/iconoir-<style>.txt`, or call `get-icon-list` with libraryId `iconoir` and the style id.
2. Draw it with `draw-icon` (libraryId `iconoir`, styleId, iconName). Use the name exactly as listed.
