# Flowbite Icons

Made for the Flowbite Tailwind UI kit; outline and solid sets for web UI.

- Library id: `flowbite`
- Licence: MIT (no credit required)
- Home page: https://flowbite.com/icons/

## Styles

| Style id | Style | Icons | Names |
|---|---|---|---|
| `outline` | Outline | 411 | `/skills/icon-libraries/names/flowbite-outline.txt` |
| `solid` | Solid | 340 | `/skills/icon-libraries/names/flowbite-solid.txt` |

## Drawing an icon

1. Find the name: `grep` with a word (for example `arrow`) and the path `/skills/icon-libraries/names/flowbite-<style>.txt`, or call `get-icon-list` with libraryId `flowbite` and the style id.
2. Draw it with `draw-icon` (libraryId `flowbite`, styleId, iconName). Use the name exactly as listed.
