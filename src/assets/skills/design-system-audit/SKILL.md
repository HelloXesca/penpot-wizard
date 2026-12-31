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

- **Place**: whether the components are in the home of the design system.
- **Names**: component names that do not follow `Family / Variant`, or that are written in two ways.
- **Duplicates**: colours, text styles, tokens or components that are in the system twice.
- **Tokens**: tokens that have no value, point to a token that does not exist, or point at each other.
- **Contrast**: pairs of role colour tokens that are hard to read in a theme.
- **File integrity**: errors that Penpot finds in the file and its libraries.

"Nothing to check" is not the same as healthy. Say which areas had nothing to check.

## Order the fixes

The findings come in the order to fix them. Name the first five, each with what to do and who does it:

- a broken token, a duplicate colour or a duplicate text style: the Designer;
- a component name or a duplicate component: the Component Builder.

Say how many findings there are in all, and how many the list left out. Fix nothing until the user asks.

## Components out of place

Tell the user which components are outside the home, and where the home is. Move nothing yourself, by tool or by script, and do not delete and rebuild them. For now the user moves them by hand.

## My opinion

The check measures. What you judge by eye, such as whether the colours make a sensible set or whether a variant is missing, goes under the heading "My opinion", apart from the measured results, and say that it is your opinion.

## The report in the plugin

The user sees the same report in the Diagnosis panel, under **Design system**, with Show and Ignore on each finding.
