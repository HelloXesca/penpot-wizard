# Lucide

Community fork of Feather. Consistent 2px stroke on a 24px grid; a safe default for app and web UI.

- Library id: `lucide`
- Licence: ISC (no credit required)
- Home page: https://lucide.dev/

## Styles

| Style id | Style | Icons | Names |
|---|---|---|---|
| `outline` | Outline | 1668 | `/skills/icon-libraries/names/lucide-outline.txt` |

## Drawing an icon

1. Find the name: `grep` with a word (for example `arrow`) and the path `/skills/icon-libraries/names/lucide-<style>.txt`, or call `get-icon-list` with libraryId `lucide` and the style id.
2. Draw it with `draw-icon` (libraryId `lucide`, styleId, iconName). Use the name exactly as listed.
