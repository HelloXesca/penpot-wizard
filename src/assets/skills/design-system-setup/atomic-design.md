# Atomic design

## Contents

- When to use it
- How it groups components

## When to use it

Offer it as a way to group components. Use it only when the user says yes, or the file already does. Never impose it, and never rename the components of an existing system to fit it without asking.

## How it groups components

- Atoms: the smallest parts, such as a button, an input, a badge or an icon.
- Molecules: a few atoms that work as one, such as a field with its label and message, or a search bar.
- Organisms: larger blocks made of molecules and atoms, such as a header, a form or a product card list.

The level is an optional first part of the path: `Atoms / Button / Primary`. The family is still the part that names the component for people (`Button`), and every component of the system follows the same scheme: all with a level, or none.
