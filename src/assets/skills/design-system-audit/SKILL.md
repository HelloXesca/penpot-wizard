---
name: design-system-audit
description: How to check a design system with this plugin - run the audit, read its headline and coverage, explain each area, and put the fixes in order. Use when the user asks to check, review or audit a design system, or asks whether it is consistent or healthy.
agents: penpot-wizard, web-projects-director, designer
---

# Check a design system

The plugin checks the open file's design system in code. Your job is to run that check, say what it found and help the user decide what to do first.

## Run it

Call `audit-design-system`. Use its results and do not work them out again: do not count components, compare colours or measure contrast yourself.

It returns the report the plugin already has, or runs a new check. Pass `again: true` only when something in the design changed or the user asks for a new check.

The check covers the open file only. When the report says the file has no design system, or that it uses a connected library, tell the user that and stop there.

## Read the headline

- **Complete**: everything the check looks at was read.
- **Partial**: say what was not read and why, before anything else. With a partial report, never call the system healthy.
- "It may be out of date": say so and offer to check again.

## Explain the areas

Give one sentence per area, in the order of the report: its name, its word (healthy, needs work, nothing to check or partial) and its counts.

- **Place**: components outside the home of the design system, colours and text styles outside the folder that the others of their kind share, and tokens in a set of the other kind.
- **Names**: default names (such as "Rectangle" or "Component 3"), empty parts of a name, variant names that Penpot calls invalid, and one family spelled in two ways. Nothing else about a name is checked: a component named only "Button" is not reported.
- **Duplicates**: colours, text styles or components with the same folder and name, colours with one value in one folder, and equal text styles. Tokens are not compared.
- **Variants and states**: interactive families without a focus or disabled state, and variant sets with a few combinations missing. It goes by the words in names and variant values.
- **Tokens**: tokens that have no value, point to a token that does not exist, or point at each other.
- **Use**: components, colours and tokens that no layer of this file uses. Other files may use them, so advise no deletion.
- **Contrast**: pairs of role colour tokens that are hard to read in a theme.
- **Documentation**: no documentation board, and interactive components without a note.
- **File integrity**: errors that Penpot finds in the file and its libraries.

"Nothing to check" is not the same as healthy. Say which areas had nothing to check.

## Order the fixes

The findings come in the order to fix them. Name the first five, each with what to do and who does it:

- a broken token or a contrast finding: the Designer changes the token values;
- a component name or a duplicate component: the Component Builder;
- a duplicate colour or text style: an agent can link the layers to one of them, and the user deletes the extra one in Assets, which no agent can do;
- a file integrity finding: the user, in Penpot. A component without a main is restored in Assets or deleted there; no agent repairs it.

Say how many findings there are in all, and how many the list left out. Fix nothing until the user asks.

## Components out of place

Tell the user which components are outside the home, and where the home is. Move nothing yourself, by tool or by script, and do not delete and rebuild them. For now the user moves them by hand.

## My opinion

The check measures. What you judge by eye, such as whether the colours make a sensible set, goes under the heading "My opinion", apart from the measured results, and say that it is your opinion.

## The report in the plugin

Two findings have a button there that the user clicks: **Rename to** (a family written in two ways) and **Move to** (a colour or text style outside the shared folder).

The user sees the same report in the Diagnosis panel, under **Design system**, with Ignore on each finding, and Show only on those about components that have a main.
