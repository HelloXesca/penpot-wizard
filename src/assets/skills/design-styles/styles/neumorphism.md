name: neumorphism
title: Neumorphism (Soft UI)
tags: neumorphism, soft ui, embossed, monochrome, dual shadow, subtle, plastic
use-when: Give a small interface a calm, physical feel. Ideal for smart home controls, music players, calculators, and concept work.

# Neumorphism (Soft UI)

## Intent

Elements that seem pressed out of the background, made with one light and one dark shadow on a single color.

- Give a small interface a calm, physical feel.
- Ideal for smart home controls, music players, calculators, and concept work.

## Palettes

| Palette | Colors |
|---|---|
| Porcelain | `#E6EAF0` `#2B3440` `#FFFFFF` `#B8C2D0` `#3454D1` |
| Clay Gray | `#E9E5E1` `#38322D` `#FFFFFF` `#C4BCB3` `#A8431F` |

## Rules

- **Shadow**: one light source; light top-left, dark bottom-right.
- **State**: raised for default, inset for pressed.
- **Scope**: controls only; avoid it for dense content.

## Typography

Font families: Nunito Sans, Poppins, Rubik, Inter

## Layout

- **Controls** large, with 24px or more between them.
- **Cards** in the background color, radius 16 to 24px.
- **Primary action** in a solid accent color.

## Accessibility

- The main criticism of this style is low contrast; add a border of at least 3:1 to every control.
- Show state with color or an icon as well as shadow.
- Do not use it for forms, health or public services.

## Icon libraries

iconoir (library ids from the icon-libraries skill and the get-icon-list tool).

## Imagery

- Little imagery; dials, sliders and simple icons.
