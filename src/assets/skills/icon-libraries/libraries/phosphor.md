# Phosphor Icons

Six weights of the same icons (thin to bold, fill, duotone); good when one design needs several emphasis levels.

- Library id: `phosphor`
- Licence: MIT (no credit required)
- Home page: https://phosphoricons.com/

## Styles

| Style id | Style | Icons | Names |
|---|---|---|---|
| `thin` | Thin | 1512 | `/skills/icon-libraries/names/phosphor-thin.txt` |
| `light` | Light | 1512 | `/skills/icon-libraries/names/phosphor-light.txt` |
| `regular` | Regular | 1512 | `/skills/icon-libraries/names/phosphor-regular.txt` |
| `bold` | Bold | 1512 | `/skills/icon-libraries/names/phosphor-bold.txt` |
| `fill` | Fill | 1512 | `/skills/icon-libraries/names/phosphor-fill.txt` |
| `duotone` | Duotone | 1512 | `/skills/icon-libraries/names/phosphor-duotone.txt` |

## Drawing an icon

1. Find the name: `grep` with a word (for example `arrow`) and the path `/skills/icon-libraries/names/phosphor-<style>.txt`, or call `get-icon-list` with libraryId `phosphor` and the style id.
2. Draw it with `draw-icon` (libraryId `phosphor`, styleId, iconName). Use the name exactly as listed.
