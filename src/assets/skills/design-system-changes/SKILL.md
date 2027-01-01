---
name: design-system-changes
description: How to change a design system that is in use - rename, merge, replace or retire a colour, text style, token or component, and fix audit findings, without breaking copies, linked layers or other files. Use for any change to an existing colour, token or component that layers or files rely on.
agents: designer, component-builder, modifier
---

# Change a design system that is in use

Before a change, read `get-library` and say what it touches. Change only what was asked. If your tools cannot do a step, say which agent or which person does it.

## What a change does

| Change | Copies and layers | Other files |
|---|---|---|
| Rename or move a colour or text style | They keep their link and values. No layer is renamed. | Every file that uses this library gets the change. |
| Change the value of a colour or text style | Linked layers take the new value. | Same. |
| Rename or move a component | The main and the copies that still have its name get the new layer name. Copies renamed by hand keep theirs. One variant moves its whole set. | Same. |
| Delete a component | Its copies stay on the canvas without a component in the library. | Same. |
| Change a token value | Layers that carry the token update. | Same. |
| Rename a token | **Breaking.** A token is applied by name: layers keep the old name, which no longer exists, and other tokens that point to it break. | Same. |

- Write a name without "/". Penpot turns it into folders. Put folders in the path.
- You cannot know which layers use a text style. Do not say how many use it, or that none does.

## Which tool

- Colour name, folder or value: the Designer, `modify-library-color`.
- Text style: the Designer, `modify-library-typography`.
- Tokens and token sets: the Designer, `modify-tokens-set`.
- Apply a token again: the Designer or the Component Builder, `apply-tokens`.
- Component name, folder or note: the Component Builder, `modify-component`.
- Variant names and values: the Component Builder, `modify-variant-set`.
- Delete a component: the Component Builder, after the user approves it. Bring it back: `restore-component`, also the Component Builder.
- Swap one colour for another on layers: the Modifier, `replace-color`.
- Put a component where another was: the Modifier or the Component Builder, `place-component`.
- Another variant on a copy: the Modifier or the Component Builder, `switch-variant`.
- Give a text a text style: the Modifier or the Component Builder, `apply-typography`.

## Merge two into one

1. Ask the user which one stays, and wait for the answer, before you change anything.
2. Move the uses to it: colours with `replace-color` (Modifier), component copies with `place-component` (Modifier, Component Builder), tokens with `apply-tokens` (Designer, Component Builder). `replace-color` works on the open page unless you give another scope.
3. Check that nothing you can read still uses the old one.
4. Retire it.

## Retire before delete

1. If the user named no replacement, ask for it, and wait for the answer, before you change anything. Move it to a folder `Deprecated` and, for a component, write a note that names the replacement.
2. Move the uses.
3. Delete only when the user says so, and remind them that other files may use it. No agent can delete a colour or a text style: the user does that in Assets. No tool removes one token from a file that other files use without breaking them, so say so first.

## Fix audit findings

The Diagnosis panel has two buttons of its own, which the user clicks: **Rename to** for a family written in two ways, and **Move to** for a colour or text style outside the shared folder. Both open a preview first. Do not do by hand what the user can do with one of these buttons unless they ask. After a change, the Designer or the Component Builder can run `audit-design-system` to check again.
