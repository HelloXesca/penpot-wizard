# Boxicons

Regular and solid UI icons, plus a set of brand logos. Licence CC BY 4.0: credit is required.

- Library id: `boxicons`
- Licence: CC BY 4.0 (credit required: add "Icons by Boxicons" where the design is published)
- Home page: https://boxicons.com/

## Styles

| Style id | Style | Icons | Names |
|---|---|---|---|
| `regular` | Regular | 814 | `/skills/icon-libraries/names/boxicons-regular.txt` |
| `solid` | Solid | 665 | `/skills/icon-libraries/names/boxicons-solid.txt` |
| `logos` | Logos | 155 | `/skills/icon-libraries/names/boxicons-logos.txt` |

## Drawing an icon

1. Find the name: `grep` with a word (for example `arrow`) and the path `/skills/icon-libraries/names/boxicons-<style>.txt`, or call `get-icon-list` with libraryId `boxicons` and the style id.
2. Draw it with `draw-icon` (libraryId `boxicons`, styleId, iconName). Use the name exactly as listed.
