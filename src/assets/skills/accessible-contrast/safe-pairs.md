# Safe color pairs

Ratios computed with the WCAG 2.2 formula. A pair passes AA for body text at 4.5:1 or more, for large text and UI parts at 3:1 or more.

## Contents

- Text on white
- Text on dark
- Colored backgrounds
- Pairs that fail

## Text on white (#ffffff)

| Text color | Ratio | Use |
|---|---|---|
| `#111827` | 17.74 | Headings, body |
| `#374151` | 10.31 | Body |
| `#4b5563` | 7.56 | Secondary text |
| `#6b7280` | 4.83 | Captions, placeholder (lightest gray to use for text) |
| `#1d4ed8` | 6.70 | Links, primary actions |
| `#2563eb` | 5.17 | Links, primary actions |
| `#b91c1c` | 6.47 | Error text |
| `#15803d` | 5.02 | Success text |
| `#b45309` | 5.02 | Warning text |

## Text on dark

| Text color | Background | Ratio |
|---|---|---|
| `#f9fafb` | `#0f172a` | 17.08 |
| `#f3f4f6` | `#111827` | 16.12 |
| `#e5e7eb` | `#111827` | 14.33 |
| `#9ca3af` | `#111827` | 6.99 (secondary text) |
| `#60a5fa` | `#111827` | 6.98 (links) |
| `#f87171` | `#111827` | 6.41 (error) |
| `#4ade80` | `#111827` | 10.18 (success) |

## Colored backgrounds

| Text | Background | Ratio |
|---|---|---|
| `#ffffff` | `#2563eb` | 5.17 |
| `#ffffff` | `#0f172a` | 17.85 |
| `#111827` | `#facc15` | 11.58 (yellow needs dark text) |
| `#4b5563` | `#f3f4f6` | 6.87 |

## Pairs that fail

| Text | Background | Ratio | Problem |
|---|---|---|---|
| `#9ca3af` | `#ffffff` | 2.54 | Too light for any text |
| `#d1d5db` | `#ffffff` | 1.47 | Fails even for borders (3:1 needed) |
| `#3b82f6` | `#ffffff` | 3.68 | Large text only |
| `#ffffff` | `#16a34a` | 3.30 | Large text only; use `#15803d` |
| `#6b7280` | `#f3f4f6` | 4.39 | Just under 4.5; use `#4b5563` |

For a color not listed, compute it (see SKILL.md).
