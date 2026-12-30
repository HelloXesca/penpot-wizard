# Contributing to AI Wizard for Penpot

Thanks for helping. This guide covers how the plugin is built, how to extend it and how to check your change. For what the plugin does and how to install it, see the [README](README.md).

## Set up

You need Node.js 22.12 or later, a Penpot account, and an OpenAI or OpenRouter API key.

```bash
git clone https://github.com/HelloXesca/penpot-wizard.git
cd penpot-wizard
npm install
npm run dev:penpot
```

`npm run dev:penpot` builds the plugin, rebuilds when the UI changes, and serves it at `http://localhost:5174`. In Penpot, open the Plugins dialog and paste `http://localhost:5174/manifest.json`.

`npm run dev` runs the UI on its own in a browser tab, without Penpot.

## Commands

| Command | What it does |
|---|---|
| `npm run dev:penpot` | Build the plugin and rebuild on change |
| `npm run build` | Production build into `dist/` |
| `npm run test` | Unit and integration tests (Vitest, watch mode) |
| `npm run lint` | ESLint |
| `npm run check:readme` | Links, sections and images of the README and this file |
| `npm run test:formal` | Quint and Lean 4 models of the specifications |
| `npm run test:all` | Everything above, as CI would run it |

Run `npm run test:all` before you open a pull request.

## How the code is organised

```
src/
  assets/      agents, tools, built-in skills, illustrations
  codeMode/    the sandbox where agents run scripts (QuickJS)
  components/  React UI of the chat and settings
  plugin/      code that runs inside Penpot and changes the file
  skills/      loading, storing and searching skills
  stores/      app state (nanostores)
  types/       Zod schemas for shapes, tokens and messages
specs/         Quint and Lean 4 models
scripts/       build, check and benchmark scripts
```

## Architecture

The plugin has three layers: the **plugin** code runs inside Penpot and reads and changes the file; the **UI** is a React app in an iframe; **stores** hold the state. The UI and the plugin talk with `postMessage`.

```mermaid
flowchart LR
  You([You]) --> UI[Chat UI<br/>iframe]
  UI --> Dir[Director agent]
  Dir --> Spec[Specialist agents]
  Spec --> Tools[Tools]
  Spec --> Script[Script in a<br/>QuickJS sandbox]
  Tools -- postMessage --> Plugin[Plugin code]
  Script -- postMessage --> Plugin
  Plugin --> Canvas[(Penpot file)]
  Canvas -. preview and layout check .-> Spec
  UI <-. your key .-> AI[OpenAI or<br/>OpenRouter]
```

## Extending the plugin

### Agents

Director agents (for example `DesignStudioDirector` in `src/assets/directorAgents.js`) split the work and hand it to specialist agents. Specialists are in `src/assets/agents/`, one file each, and are listed in `src/assets/agents/agents.js`. An agent picks its tools with `toolIds`.

Every agent can write and run scripts with `run-script` and `describe-api`. The Drawer works only in scripts; the others mix scripts with single tool calls. Delegation is guarded in code: an agent cannot hand work to itself or to an agent already in its chain, and handoffs cannot bounce between two agents.

### Tools

Tools live in `src/assets/tools/`, one file per area (shapes, pages, library, components, design system, tokens and themes, interactions and flows, export, versions, comments, images and more). Every tool has `id`, `name`, `description`, `inputSchema` (Zod) and `function`. The **Tools** tab in the plugin's Settings lists every tool with a one-line summary.

To add a tool: write it in the right file, add its `id` to the `toolIds` of the agents that should use it, and add a test.

### Skills

A skill is a folder with a `SKILL.md` (frontmatter with `name` and `description`, then Markdown instructions) and optional reference files, in the open Agent Skills format. Agents see each skill's name and description and open its files only when a task matches, with the read-only tools `glob`, `read` and `grep` (called `skill-glob`, `skill-read` and `skill-grep` before; the old names still work).

Skills are saved in three places: **built in** (`src/assets/skills/`, eight today), **personal** (the user's browser) or **in the file** (inside the Penpot file, for everyone who opens it). Users manage them in the **Skills** tab of Settings.

### Knowledge search (RAG)

Two databases are searched in the browser with [Orama](https://docs.oramasearch.com/): the Penpot user guide and design styles. Both are stored as `.zip` files in `public/`. The user guide is built with [orama-persistence-generator](https://github.com/axelseis/orama-persistence-generator). The design styles are built from the skill files in `src/assets/skills/design-styles/`: edit a style there, then run `npm run rag:design-styles` (needs network). The tests fail while the two differ. Both use Orama's in-browser embeddings, so they need no API key. Icons are not a RAG: `src/assets/tools/iconsTool.js` searches `iconsToolCatalog.json` and the lists in `public/icon-lists/`.

### Messages between the UI and the plugin

The UI sends a query with a `ClientQueryType` (`src/types/types.js`). Handlers live in `src/plugin/mainHandlers.js` and `src/plugin/drawHandlers/`. To add an operation: add a `ClientQueryType`, write the handler, and write a tool that calls `sendMessageToPlugin`.

### Shapes and paths

Shape schemas are in `src/types/shapeTypes.js`: fills (colour, gradient, image), strokes, shadows, blur, flex and grid layouts. Create foreground elements first and backgrounds last. Path shapes take a `content` array of SVG path commands (M, L, H, V, C, S, Q, T, A, Z); `Z` takes no parameters.

## Troubleshooting for developers

| Problem | Fix |
|---|---|
| **Plugin does not load after a build** | Run `npm run build`, check `dist/`, then remove and add the plugin again in Penpot |
| **Tool not available to an agent** | Check that the tool's `id` is in the agent's `toolIds`, then reload the plugin |
| **Knowledge search returns nothing** | Check that the `.zip` is in `public/`; search with specific English terms |
| **Path drawing error** | Use valid path commands; `Z` has no parameters |

## Branches and deployments

| Branch | What it is | Deployed to |
|---|---|---|
| `main` | Released code | Production: `https://penpot-wizard.vercel.app` |
| `develop` | Next release; all work is merged here first | Preview: `https://penpot-wizard-develop.vercel.app` |
| Your branch | One change, for example `feat/srs-21-…` or `fix/…` | Its own preview URL, posted by Vercel on the pull request |

How a change gets to production:

1. Branch from `develop`.
2. Open a pull request into `develop`. When it is merged, the `develop` preview updates.
3. To release, open a pull request from `develop` into `main`. When it is merged, production updates.

To try the `develop` build in Penpot, load `https://penpot-wizard-develop.vercel.app/manifest.json`.

`main` and `develop` are protected by the GitHub ruleset "Protect main and develop":

- Changes go in only through a pull request. Nobody can push directly, admins included.
- No approval is needed, so you can merge your own pull request. Ask for a review when the change is risky.
- Force pushes and deleting the branch are blocked.

Every preview deployment is public: anyone with the URL can open it without a Vercel login. Do not put secrets in a preview build, and do not add Vercel environment variables to the Preview environment without turning protection back on in Vercel (Project Settings, Deployment Protection).

Delete your branch after it is merged. [DELETED-BRANCHES.md](DELETED-BRANCHES.md) lists the branches removed in the December 2026 cleanup and how to restore one.

## How we work

Every change starts with a requirements document in `.gluecharm/docs/srs/` and a formal model in `specs/` (Quint for state machines and protocols, Lean 4 for data rules), checked by `npm run test:formal`. Each document lists which requirements its model covers and the exact command that checks it. See [CLAUDE.md](CLAUDE.md) for the rule.

Pull requests: keep them small, say what changed and why, and include the test or model that shows it works.

## License

By contributing, you agree that your contribution is licensed under the [MIT License](LICENSE).
