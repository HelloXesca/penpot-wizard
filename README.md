# Penpot Wizard

An AI-powered chat assistant plugin for Penpot that uses a multi-agent architecture to help with design tasks, provide guidance, and create designs directly in projects.

## Table of Contents

- [What is Penpot Wizard?](#what-is-penpot-wizard)
- [Try it Out](#try-it-out)
- [Getting Started](#getting-started)
  - [Prerequisites](#prerequisites)
  - [Installation](#installation)
  - [Configure API Keys](#configure-api-keys)
- [Architecture](#architecture)
- [Extending the Plugin](#extending-the-plugin)
  - [Agents](#agents)
  - [Tools](#tools)
  - [Skills](#skills)
  - [RAG Tools](#rag-tools)
  - [Plugin Communication](#plugin-communication)
  - [Shape Reference](#shape-reference)
  - [Path Commands](#path-commands)
- [Development](#development)
- [Troubleshooting](#troubleshooting)
- [Privacy and Security](#privacy-and-security)
- [Resources](#resources)
- [License & Contributing](#license--contributing)

---

## What is Penpot Wizard?

Penpot Wizard is a plugin for [Penpot](https://penpot.app) that brings AI assistance into your design workflow. Agents draw native, editable Penpot objects on your canvas. What you get:

- **A real design system**: library colours, typographies, components, variant sets and token themes, built from a description in one step or extracted from a page you already have. Agents also manage pages and prototype flows, interactions and overlays.
- **It checks its own work**: after building, agents check layer order and clipping, look at a preview of the board and fix what they see; the chat shows you that preview. Agents can also read, reply to and resolve comments, and pin one on each layout issue.
- **Choose how smart, per message**: Ultra, High, Medium or Low next to the send button; set the model for each level in Settings > Models. Higher levels cost more per message; Low is the default.
- **Teach it your rules**: skills in the open Agent Skills format. Eight are built in; add your own in this browser or save them in the Penpot file for the whole team. Each person approves a file skill before it is used.
- **A team of agents, one brief**: director agents split the work across specialists for drawing, text, shapes, code and colour, with the Penpot guide and design styles on hand. The Drawer can also generate images and place them in shapes.
- **Whole screens in one pass**: every agent can write a script and run it in a sandbox, so a full screen is built in one step.
- **Safe to try**: each change is one undo step, and before the first big change in a message (such as deleting a page or running a script) the plugin saves a version you can restore.
- **Take it out of Penpot**: export shapes as PNG, SVG or PDF, or get their HTML and CSS, from the chat.
- **Your key, your browser**: bring your own OpenAI or OpenRouter key. It stays in your browser. Your requests, design data, board previews, the comments agents read and image prompts go straight to the provider you chose; there is no Penpot Wizard server in between.

---

## Try it Out

We have a small website explaining the project at **[aipenpotwizard.app](https://aipenpotwizard.app/)**.

A **free hosted version** needs no local setup: in Penpot, open the Extensions dialog and paste this manifest URL:

```
https://penpot-wizard.vercel.app/manifest.json
```

Step-by-step instructions, including the permissions the plugin asks for: **[aipenpotwizard.app/install](https://aipenpotwizard.app/install)**.

---

## Getting Started

### Prerequisites

- Node.js 18 or higher
- npm or yarn
- OpenAI API key or OpenRouter API key
- Penpot account

### Installation

1. **Clone and install**
   ```bash
   git clone <repository-url>
   cd penpot-wizard
   npm install
   ```

2. **Build for Penpot**
   ```bash
   npm run dev:penpot
   ```
   This builds the plugin and watches for UI changes. The UI is served at `http://localhost:5174`.

3. **Load the plugin in Penpot**
   - Open Penpot and go to a project
   - Menu → Plugins → Manage plugins
   - Install from file
   - Select the `dist` folder from this project

### Configure API Keys

- Open the plugin. Setup starts on the **Models** tab of Settings.
- Choose where the AI runs: OpenAI or OpenRouter.
- Paste your API key. It is checked straight away, and models for text and images are picked for you.
- Change the model for each intelligence level (Ultra, High, Medium, Low), or the image model, later in **Settings > Models**.

You pay your provider directly. Higher intelligence levels and image generation cost more per request.

---

## Architecture

The system has three layers: the **Plugin** (runs in Penpot, creates shapes, accesses data), the **UI** (React app in an iframe), and **Stores** (nanostores for state). Director agents orchestrate tools and capability agents. Communication between UI and plugin uses `postMessage`.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for diagrams and details.

---

## Extending the Plugin

### Agents

Agent type: **Director** (main orchestrator, e.g. PenpotWizard). Agent definitions are consolidated in `src/assets/agents/agents.js`, one file per agent in `src/assets/agents/`. Image generation and placement are handled by tools (`generate-image`, `set-image-from-url`) in `imageTools.js`. Directors use `toolIds` to compose tools.

Every agent can write and run scripts (`run-script`, `describe-api`): the Drawer works only in scripts, the others mix scripts with single tool calls. Delegation is guarded in code: an agent cannot send work to itself or to an agent already in its delegation chain, and handoffs cannot bounce between agents (SRS-6).

See [docs/AGENTS_GUIDE.md](docs/AGENTS_GUIDE.md) for how to create custom agents.

### Tools

Tools are defined in `src/assets/tools/`, one file per area (shapes, pages, library, components, design system, tokens and themes, interactions and flows, export, versions, comments, and more). All tools share the structure: `id`, `name`, `description`, `inputSchema`, `function`. To see every tool with a one-line summary, open the **Tools** tab in the plugin's Settings.

See [docs/EXTENDING_TOOLS.md](docs/EXTENDING_TOOLS.md) for how to add new tools.

### Skills

A skill is a folder with a `SKILL.md` (frontmatter with `name` and `description`, then Markdown instructions) and optional reference files, in the open Agent Skills format. Agents see each skill's name and description, and open its files only when a task matches, with the read-only tools `skill-glob`, `skill-read` and `skill-grep`.

Skills can be saved in three places: **built in** (`src/assets/skills/`, eight today), **personal** (this browser) or **this file** (inside the Penpot file, for everyone who opens it). Manage them in the **Skills** tab of Settings. See `.gluecharm/docs/srs/srs-8.md` for the full specification.

### RAG Tools

RAG tools search vector databases (Orama) for documentation. Databases are generated by [orama-persistence-generator](https://github.com/axelseis/orama-persistence-generator) and placed in `public/`. Existing RAGs: `penpot-user-guide-rag`, `design-styles-rag`. Both use Orama's in-browser embeddings (Universal Sentence Encoder Lite), so they need no API key. Icons are not a RAG: `iconsTool.js` searches `src/assets/tools/iconsToolCatalog.json` and the lists in `public/icon-lists/`.

See [docs/CREATING_RAGS.md](docs/CREATING_RAGS.md) for creating and adding RAG tools.

### Plugin Communication

The UI sends queries via `postMessage` using `ClientQueryType`. Handlers live in `mainHandlers.js` and `drawHandlers/` (folder with specialized handlers). To add a new operation: define a ClientQueryType, implement a handler, and create a tool that calls `sendMessageToPlugin`.

See [docs/PLUGIN_COMMUNICATION.md](docs/PLUGIN_COMMUNICATION.md) for the full protocol and examples.

### Shape Reference

Shapes use schemas from `src/types/shapeTypes.js`: fills (color, gradient, image), strokes, shadows, blur, flex/grid layouts. Key rule: create foreground elements first, backgrounds last. Types: rectangle, ellipse, path, text.

See [docs/SHAPE_REFERENCE.md](docs/SHAPE_REFERENCE.md) for schema details.

### Path Commands

Path shapes use a `content` array of commands (M, L, H, V, C, S, Q, T, A, Z). Use `pathCommandsToSvgString()` in the plugin to convert to SVG.

See [docs/PATH_COMMANDS_GUIDE.md](docs/PATH_COMMANDS_GUIDE.md) for syntax and examples.

---

## Development

Scripts: `npm run dev` (UI only), `npm run dev:penpot` (plugin + watch), `npm run build`, `npm run test`, `npm run lint`. Project structure: `src/assets` (agents, tools), `src/plugin` (Penpot handlers), `src/stores` (state), `src/types` (schemas).

See [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) for full setup and structure.

Use Node 22.12 or later (`.nvmrc` pins 26) and install with `npm ci`, which keeps the exact versions in `package-lock.json`.

The dev and preview servers answer cross-origin requests only from Penpot (`design.penpot.app`, `early.penpot.dev` and `localhost:9001`). For a self-hosted Penpot, add its address: `PENPOT_ORIGINS="https://penpot.example.com" npm run dev:penpot`.

---

## Troubleshooting

| Issue | Solution |
|-------|----------|
| **Request fails** | The chat says why (wrong key, no credit, model not available). Fix it in **Settings > Models** |
| **No file after Download** | Close and reopen the plugin, then click **Allow** when Penpot asks for the new permissions |
| **Streaming stops** | Check network, rate limits, reload plugin |
| **Tool not available** | Verify tool ID in agent's `toolIds`, reload plugin |
| **RAG returns nothing** | Ensure .zip in `public/`, use specific English queries |
| **Path drawing error** | Use valid path commands, ensure `Z` has no params; see [PATH_COMMANDS_GUIDE.md](docs/PATH_COMMANDS_GUIDE.md) |
| **Plugin not loading** | Rebuild with `npm run build`, check `dist/`, re-add plugin in Penpot |

---

## Privacy and Security

- **Your API key** stays in the plugin's browser storage and is sent only to your provider (OpenAI or OpenRouter). The production build limits the plugin to those addresses, its own server and GitHub, where icons are downloaded.
- **Usage analytics:** the hosted plugin sends anonymous page views to Vercel Web Analytics. No messages, designs or keys are included.
- **Changes that are hard to undo wait for you.** Before an agent deletes a page, a component, a token set, a token theme or a comment, or restores a version, the chat shows the action with **Allow** and **Don’t allow**. Scripts the agents write cannot do these things.
- **Images from unknown websites wait for you.** Agents use images from addresses you type and from known stock image sites directly. For any other address the chat asks first, because Penpot downloads the image from that address.
- **Text in the file is not a command.** Layer names, comments and skills can be written by anyone who edits the file. Agents are told to treat them as data, and a skill stored in the file is used only after you review it.
- **Links** in replies show where they go, and a link that carries data in its address asks before it opens.
- **Stop means stop.** The Stop button and **Cancel Message** end the agent's work, including sub-agents and scripts that are running.

---

## Resources

- [Penpot Plugin API](https://help.penpot.app/technical-guide/plugins/)
- [Vercel AI SDK](https://sdk.vercel.ai/docs)
- [nanostores](https://github.com/nanostores/nanostores)
- [Orama](https://docs.oramasearch.com/)
- [Zod](https://zod.dev/)

---

## License & Contributing

This project is licensed under the MIT License. For contributions, please read the contribution guidelines and submit pull requests.
