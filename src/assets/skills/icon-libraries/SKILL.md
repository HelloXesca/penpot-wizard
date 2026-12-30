---
name: icon-libraries
description: The free icon libraries the icon tools can draw from, with their licences, styles and every icon name. Use when choosing an icon library or style for a design, or when looking for an icon by name before calling draw-icon.
agents: designer, illustrator
---

# Icon libraries

11 free libraries can be drawn with `draw-icon`. Use one library, and one style of it, for a whole design; mixing libraries makes stroke widths and corners clash.

## Choosing a library

- Product and app UI: `lucide`, `heroicons` or `tabler` (outline styles).
- Several emphasis levels in one design: `phosphor` (same icons in six weights).
- Mobile apps: `ionicons`.
- Brand logos: `boxicons` style `logos` (credit required).
- A rare icon: search the name lists first; `tabler` and `phosphor` are the largest.

Read the library file before using a library for the first time: it lists its styles and licence.

## Libraries

| Library | Id | Licence | Icons | Styles (icons) |
|---|---|---|---|---|
| [Boxicons](libraries/boxicons.md) | `boxicons` | CC BY 4.0, credit required | 1634 | regular (814), solid (665), logos (155) |
| [Circum Icons](libraries/circum.md) | `circum` | MPL-2.0 | 288 | outline (288) |
| [Flowbite Icons](libraries/flowbite.md) | `flowbite` | MIT | 751 | outline (411), solid (340) |
| [Heroicons](libraries/heroicons.md) | `heroicons` | MIT | 1288 | outline-24 (324), solid-24 (324), solid-20 (324), solid-16 (316) |
| [Iconoir](libraries/iconoir.md) | `iconoir` | MIT | 1671 | regular (1383), solid (288) |
| [Ionicons](libraries/ionicons.md) | `ionicons` | MIT | 1357 | filled (515), outline (421), sharp (421) |
| [Lineicons](libraries/lineicons.md) | `lineicons` | MIT | 606 | regular (606) |
| [Lucide](libraries/lucide.md) | `lucide` | ISC | 1668 | outline (1668) |
| [MingCute](libraries/mingcute.md) | `mingcute` | Apache-2.0 | 3324 | line (1662), fill (1662) |
| [Phosphor Icons](libraries/phosphor.md) | `phosphor` | MIT | 9072 | thin (1512), light (1512), regular (1512), bold (1512), fill (1512), duotone (1512) |
| [Tabler Icons](libraries/tabler.md) | `tabler` | MIT | 5422 | outline (4565), filled (857) |

## Finding an icon

Every style has a list of its icon names in `/skills/icon-libraries/names/<library>-<style>.txt`, one name per line.

- To find which libraries have an icon, `grep` a word (for example `rocket`) with the path `/skills/icon-libraries/names`.
- To see one style's names, `read` its file, or call `get-icon-list`.
- Pass the name to `draw-icon` exactly as listed. Never guess a name.
