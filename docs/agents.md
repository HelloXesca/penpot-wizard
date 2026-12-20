# A small team, not one giant prompt

[← Back to the README](../README.md#how-it-works)

The wizard is not one model with one long prompt. It is a team: you talk to a director, and the director hands parts of the job to specialists. Each one has a short brief and only the tools it needs.

<img src="../.github/assets/readme/tech-agents.svg" alt="Agent team: you talk to one of two director agents, PenpotWizard or WebProjectsDirector. They hand work to seven capability agents: Designer, Planner, Drawer, ComponentBuilder, Modifier, Prototyper and Illustrator. The agents use Zod-typed tools that act on the Penpot canvas." width="100%">

## The directors

You talk to one director at a time.

- **PenpotWizard** handles general Penpot tasks: change this board, explain this file, build a component.
- **WebProjectsDirector** runs web projects from start to finish: plan the screens, set up the design system, build them, link them.

## The specialists

| Agent | What it does |
|---|---|
| **Designer** | Builds the design system: token sets, colours, type and styles, picked from the bundled design-styles catalog. On a complex project it goes first. |
| **Planner** | Lists the screens and the reusable components the project needs. Each screen becomes one job for the Drawer. |
| **ComponentBuilder** | Turns the Planner's list into real Penpot components, styled with the tokens. |
| **Drawer** | Builds the screens, placing component copies and filling shapes with generated or downloaded images. It works only in [code mode](code-mode.md). |
| **Modifier** | Changes shapes that are already on the canvas, from plain instructions. |
| **Prototyper** | Wires the screens together: flows, interactions and overlays. |
| **Illustrator** | Places images and icons into shapes: generated images, images from a web address, or vector icons from the icon catalog. |

A typical web project runs Designer, then Planner, then ComponentBuilder, then Drawer, then Prototyper.

## How they work together

- Agents are tool-loop agents built with the Vercel AI SDK 6. Every tool has one Zod schema, which checks the input and also feeds the typed API the model sees in code mode.
- An agent cannot send work to itself or to an agent already in the chain, and a conversation cannot bounce between two agents. The code enforces this, not only the prompts.
- Skills are opened only when a task matches them, so a large catalog costs nothing until it is needed.
- After building, agents run a layout check and look at a preview of the board before they report. The [guardrails](guardrails.md) add a second look.
- **Stop** and **Cancel Message** end all the work, including the specialists and any script that is running.

## Choose how smart, per message

Next to the send button you pick **Ultra**, **High**, **Medium** or **Low**. Each level uses the model you set for it in **Settings > Models**. Higher levels handle harder jobs and cost more per message; Low is the default.

---

Next: [code mode](code-mode.md) · [guardrails](guardrails.md) · [how we test it](testing.md) · [where everything runs](architecture.md)
