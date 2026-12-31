---
name: design-system-relocation
description: How to put a design system in its place with this plugin - the home of the components, what counts as wrongly placed, how to ask for a move plan, and what to say when something cannot move. Use when the user asks to move, tidy or gather components, or to put the design system in the right place.
agents: penpot-wizard, web-projects-director, component-builder
---

# Put a design system in its place

You do not move components. The plugin moves them, after the user approves its plan on screen.

## The home

Call `get-design-system-home`. It names the page and board where components belong, and why: the user's choice, the file's own structure, or the default place (board `COMPONENTS` on page `Design system`). Say the home and its reason. The user can change it with **Change home** in the Diagnosis panel, under **Design system**; you cannot.

## What is wrongly placed

- A main component inside a screen, or loose on the page, on the home's page. The plugin can move it.
- A main component on another page than its home, or in a second `COMPONENTS` board there. The plugin can't move it.
- The whole system in a file of screens instead of a library file. The plugin does not move it, share it or copy it to another file. When the audit says it, say: "This file holds both screens and a design system. Other files can use the system if you share this file as a library in Penpot."

A variant set counts as one component.

## Ask for a plan

Call `plan-relocation`. It reads every page, changes nothing and shows the plan to the user after your reply. Tell them what would move, what is left alone and why, and that they have to approve the plan in the plugin. When nothing can move, there is nothing to approve. A "yes" in the chat does not approve it, and no tool of yours starts the move.

The plugin saves a version before the move. A copy stays in each screen a plain component leaves. A variant set leaves no copy, so the screen loses that block; the user can switch that unit off in the plan.

## What is left alone

The plugin leaves a component where it is when:

- it has prototype links or starts a flow: they would leave the screen with it;
- it is inside another component, a mask or a boolean shape;
- it is locked;
- it is on another page than its home.

Say the reason the plan gives.

## A component on another page

Say that the plugin can't move it. The plan lists these under "The plugin can't move these", with **Show**, and offers the user up to two ways out:

- use the page that holds most components as the home;
- use a `COMPONENTS` board on the page where most of the strays are.

A way out that names an existing place only changes the home: nothing moves until the user approves a new plan. When that page has no `COMPONENTS` board, the way out opens a plan, and once the user approves it, the board is created, it becomes the home and the components of that page are moved into it.

The user can also move one by hand. Say this before the steps: "Paste right after cutting. Until you paste, its copies have no main component. If you don't paste, the component is lost. To get it back, undo the cut." Then: open its page and select it, cut it, open the page of the home, paste, and use **Plan the move**. Cutting it out of a screen leaves a gap.

## Never

- Never move a main component yourself, by tool or by script.
- Never delete a component and rebuild it in the home: its copies would lose their link.
- Never rebuild a component on another page, and never cut and paste one by script.
- Never say that something moved. Only the plugin's own result says that.

## After an interrupted move

If the plugin says a move was interrupted, the user chooses **Finish the move** or **Remove the copy** in the plugin. Do not touch the extra copy.
