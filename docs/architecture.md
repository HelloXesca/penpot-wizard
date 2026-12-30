# Where everything runs

[← Back to the README](../README.md#how-it-works)

AI Wizard for Penpot runs in your browser, inside Penpot. There is no AI Wizard server: the plugin talks to Penpot on one side and to the AI provider you chose on the other.

<img src="../.github/assets/readme/tech-architecture.svg" alt="Architecture: Penpot in your browser contains the plugin UI iframe and the sandboxed plugin realm, linked by postMessage. The plugin UI searches skills and the bundled guides in the browser, and skills can also be saved in the Penpot file. The plugin UI calls your model provider, OpenAI or OpenRouter, over HTTPS with your own API key. There is no AI Wizard server in between. Bundled with the plugin: the Penpot guide, design styles, the icon catalog and the built-in skills." width="100%">

## Two halves of one plugin

A Penpot plugin has two parts, and they cannot see each other directly. They talk by passing messages (`postMessage`).

| Part | What runs there | What it can reach |
|---|---|---|
| **Plugin UI** (an iframe) | The chat, built with React 19 and Vite 7. The agents, their tools and the settings live here, with state kept in nanostores. | Your AI provider, the bundled guides and skills, and this browser's storage |
| **Plugin realm** (Penpot's sandbox) | The code that reads and changes your file, through the Penpot Plugin API 1.7. Agent scripts run here too, in a hardened engine. | Your canvas, and nothing else |

Only the realm can touch your canvas. When an agent wants to draw a board, the UI sends a message to the realm, the realm does the work and sends back the result.

## Your key goes straight to your provider

Model calls go from your browser to OpenAI or OpenRouter over HTTPS, with your own key. That includes your messages, the design data the agents read, preview images of your boards, comment text the agents read and image prompts. Nothing passes through an AI Wizard server.

The production build only lets the plugin reach those providers, its own host and GitHub (where icons are downloaded). The hosted plugin also sends anonymous page views to Vercel Web Analytics, with no messages, designs or keys.

## What ships inside the plugin

- **The Penpot guide** and a **design-styles catalog**, searched in the browser with [Orama](https://docs.oramasearch.com/). The search model is downloaded once and kept in the browser.
- **An icon catalog**, so agents can find icons by name.
- **Eight built-in skills**: accessible contrast, design styles, design-system setup, flex and grid layouts, icon libraries, Penpot naming, screen types and UI components.

Agents read skills through a small read-only file system with three tools: `glob`, `read` and `grep`. For now these tools cover skills only. A skill is opened only when a task needs it, so a large catalog costs nothing until it is used.

## Where your own things are kept

- **Your skills** are saved in this browser, or in the Penpot file's shared plugin data. Everyone who can open the file can read a file skill, and each person approves it before it is used.
- **Your settings and key** stay in this browser.
- **Exports** stay in the plugin UI. The model gets only file names and sizes, and you download the files from the chat.

## The stack

React 19 · Vite 7 · Vercel AI SDK 6 · Zod 4 · nanostores · Orama · QuickJS-WASM · Penpot Plugin API 1.7 · Vitest 4 · Quint · Lean 4

---

Next: [the agent team](agents.md) · [code mode](code-mode.md) · [guardrails](guardrails.md) · [how we test it](testing.md)
