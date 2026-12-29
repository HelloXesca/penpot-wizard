# SRS-27: Design Harness (a headless Penpot for agents, with the design kept in git)

**Document ID:** SRS-27
**Title:** Turn the AI Wizard plugin into a specialised design harness: the same core runs inside Penpot (the plugin, as today) and headless in Node (an MCP server and a CLI), so other agents such as Claude Code can open a design kept as files in a git repo, change it through the Plugin API under the wizard's guardrails, see it rendered, and save it back for a normal git commit
**Version:** 0.2
**Status:** Draft, for review. Decisions D-1 to D-7 given by the product owner on 2026-12-21 and 2026-12-22; open questions in §8.2
**Last updated:** 2026-12-29
**Note on the number:** this document was SRS-22 until 28 December 2026. SRS-22 is now only "Search and AI-assistant visibility for aipenpotwizard.app". Older commits that say "SRS-22 Design Harness" mean this document.

## 1. Purpose

Today the wizard only works inside a Penpot tab. A coding agent that builds an app from an SRS cannot see or change the design that goes with it, and the design does not live next to the specs and the code.

This SRS makes the design part of the specs. The design is a folder of text files in the project's git repo (an unzipped `.penpot` file), next to the SRS by default. A headless **Design Harness** loads that folder into the real Penpot engine running in Node, with no browser and no UI. Agents talk to it over MCP or a CLI: they run Plugin API scripts, read the layer tree, get PNG renders, run the beauty linter and the judge, and save. People review the change as a git diff and commit it with the code.

**Modularity is the main design rule** (D-7): a new Penpot release must not make us rebuild the harness. Penpot is used as a black box, only through its public, versioned contracts (the Plugin API, the `.penpot` file format, its released Docker images). Everything we write reaches Penpot through a few ports, and only small engine adapters know how Penpot runs (FR-9).

**Guardrails come first** (D-5). The harness is driven by agents with no person watching each step, so everything the plugin protects today (sandboxed scripts, caps, approval for destructive actions) must hold headless too. The harness adds protections for files and git: it writes only inside the design folder, never loses someone else's change, never saves an invalid design and never commits.

## 2. Current state (before this SRS)

**penpot-wizard** (this repo):
- The plugin has two halves that talk by `postMessage`: the UI iframe (React, agents, tools, stores) and the plugin realm (`src/plugin/plugin.js`), which calls the Penpot Plugin API 1.7. See `docs/architecture.md`.
- Code mode (SRS-3): agents write scripts that run in the realm against a guarded `penpot` object, with frozen built-ins, a pre-parse deny-list, caps (300 shapes, 500 calls, 60 s) and a QuickJS fallback (`src/codeMode/`, `src/plugin/script/`).
- Guardrails: the beauty linter (SRS-15, SRS-17) and the design judge (SRS-16). Destructive actions go through a regular tool and wait for **Allow**.
- Agents: two directors and seven specialists (SRS-6, `docs/agents.md`), built on the Vercel AI SDK 6.
- Browser-only parts: `penpot.ui` messaging, `localStorage` / IndexedDB storage in the stores, image previews from `shape.export()`.

**Penpot** (upstream, read on the `develop` branch at commit `366d8de`, 2026-12-18, and at the release tags 2.19.0 and 2.20.0):
- `frontend/src/app/plugins/` (about 13,000 lines) implements the Plugin API on top of the frontend store (potok) and the workspace data events. The frontend's test build compiles all of it for Node and runs it without a browser: `frontend/test/frontend_tests/helpers/state.cljs` (`setup-store`) puts a file into an in-memory store, and the plugin tests call the API on it.
- `render-wasm/` is a Rust and Skia renderer compiled to WebAssembly. `exporter/src/app/wasm/render.cljs` runs it in Node worker threads, "with no browser and no WebGL", and returns PNG, JPEG, WebP, PDF or SVG. It covers every shape type except `svg-raw`. It gets shapes from the backend (`get-page`). This is tier 3 (§2.1), so v0.2 does not use it.
- A `.penpot` file (binfile v3, `backend/src/app/binfile/v3.clj`) is a zip of indented JSON: `manifest.json`, `files/<id>.json`, one JSON file per page and **one per shape**, plus components, colours, typographies, tokens and media.
- Penpot's own MCP server (`mcp/`) has an `export_shape` tool that returns a PNG, but it works only with Penpot open in a browser. Its plugin talks to its server over a WebSocket, the same pattern the harness bridge uses (FR-3).
- The Plugin API can export the whole file as a `.penpot` (`file.export('penpot')`, `plugin-types` line 2010) and any shape as PNG or SVG (`shape.export`).
- Importing a `.penpot` into Penpot can give objects new ids (`bfc/lookup-index`, `backend/src/app/binfile/common.clj:284`). FR-9.10 deals with this.

### 2.1 Which parts of Penpot are safe to depend on (analysed 2026-12-22)

Penpot is organised as separate apps (frontend, backend, exporter, render-wasm, plugins, common) with a few boundaries between them. Some boundaries are public contracts that Penpot must keep working for plugins and for files people already have. The rest are internals that change freely. The commit counts are on `develop` from 2026-06-01 to 2026-12-21; they show how often each part is touched, as evidence of which parts are internal.

| Tier | Penpot part | Why it is stable or not | Commits | Our use |
|---|---|---|---|---|
| 1, public contract | Plugin API (`@penpot/plugin-types`) | Every third-party plugin depends on it. Still version 1.7.0 after 71 commits; the only removals in that time were bug fixes | 71 | The only way our code changes a design |
| 1, public contract | `.penpot` file format (binfile v3) | Versioned (`manifest.json`, file data version 67 in 2.19.0, 2.20.0 and `develop`). Penpot migrates older files on import (41 named migrations), so old files keep opening | 44 (`v3.clj`) | The design folder in git |
| 1, public contract | Release artefacts | Official Docker images per release tag (frontend, backend, exporter), the same ones self-hosters run | 6 minor releases | How the engine runs |
| 2, shared protocol | Backend RPC commands (`/api/rpc/command/...`) | Shared by Penpot's own frontend and exporter, documented at `/api/doc`, but not promised to third parties | (many files) | Only login and import, in one adapter |
| 3, internal | Frontend store and workspace events, the Plugin API's implementation (`frontend/src/app/plugins/`) | Internal; no promise | 128 | None (E3 would need it) |
| 3, internal | render-wasm (Rust), the headless exporter path (`exporter/src/app/wasm/`) | Internal; the exporter path was added in August 2026 and moved again in December | 236, 16 | None (E3 would need it) |
| 3, internal | Shared types and serialisers (`common/src/app/common/types`, `render_wasm`) | Internal | 160, 31 | None |

SRS-27 v0.1 built the harness on tier 3: Penpot's frontend and renderer compiled for Node, with patches. Every release could break it. v0.2 depends on tier 1, plus a small and isolated piece of tier 2.

## 3. Scope

### 3.1 In scope
- **Ports and adapters** (FR-9): our code reaches Penpot only through four ports; engine adapters are the only code that knows how Penpot runs.
- **Engine adapter E1**: the official Penpot release, unchanged, run locally from its Docker images, with the workspace open in headless Chromium and the AI Wizard plugin loaded in it (FR-2).
- **One plugin, two ways to drive it** (D-3): the same plugin build runs in a person's Penpot (as today) and in the engine, where a bridge sends it tool calls (FR-3).
- The **design folder**: an unzipped `.penpot` file in git, with deterministic writes, `pack` / `unpack` for round trips with real Penpot, and `validate`.
- Two kinds of tool for calling agents (D-1): **low-level** (open, tree, read, run-script, render, lint, judge, save, …) and **high-level** (`design-task`, which hands a brief to the wizard's own directors).
- An **MCP server** (stdio) and a **CLI** over the same core (D-2).
- The **guardrails** of §5 FR-6.

### 3.2 Out of scope
- A UI for the harness. People see the design in Penpot (after `pack` and import), in the renders, or in the git diff.
- Git operations. The harness never runs `git add`, `commit`, `push`, `checkout` or `merge` (D-4).
- Real-time multi-user editing, comments, and shared team libraries kept on a Penpot server. A design folder may use only its own components, colours, typographies and tokens.
- A merge tool that understands designs. Git merges the per-shape files; `validate` reports a merge that broke the design, and a person or agent fixes it.

### 3.3 Parts (each stops for review, as CLAUDE.md requires)

| Part | Content | Done when |
|---|---|---|
| P0 Spikes | S-1 to S-5 (§8.1) | Each spike has a written result; the open questions answered |
| P1 Ports and engine | FR-9.1 to FR-9.5, FR-2: the ports, the lock file, engine adapter E1 | AC-1, AC-2, AC-20, AC-21 |
| P2 Design folder | FR-1, FR-9.10: load, save, pack, unpack, validate, stable ids | AC-3 to AC-6 |
| P3 Bridge | FR-3: the plugin driven by the bridge; the plugin unchanged for users | AC-7, AC-8 |
| P4 Tools and guardrails | FR-4, FR-6, FR-7: low-level tools on MCP and the CLI | AC-9 to AC-17 |
| P5 Design task | FR-5: the wizard's agents in the engine | AC-18, AC-19 |
| P6 Upgrade pipeline | FR-9.6 to FR-9.9: contract tests, upgrade job, rollback | AC-22 to AC-25 |

## 4. Definitions

| Term | Meaning |
|---|---|
| Core | Our code that does not know how Penpot runs: the plugin (code mode, tools, guardrails, linter, judge, skills, agents), the design-folder code, the MCP server and CLI |
| Port | An interface the core uses to reach Penpot (FR-9.1) |
| Adapter | Code that implements a port. Only engine adapters know Penpot's images, URLs, RPC names or internals |
| Engine | A running Penpot the harness drives. E1 is the official release run locally; E2 and E3 are possible later adapters (FR-2.6) |
| Bridge | The Node side of the harness: MCP server and CLI, engine adapter, design-folder code, and the channel to the plugin running in the engine |
| Lock file | `engine/penpot.lock.json`: the pinned Penpot release and everything needed to run it (FR-9.4) |
| Design folder | A folder in a git repo that holds one Penpot file unzipped, in binfile v3 layout |
| Session | One open design folder in the harness: a base (what was loaded), a working design and a lock |
| Caller | The agent using the harness (Claude Code, another coding agent, a CI job) |
| User | The person who owns the repo and the harness config. Only the user can approve destructive actions |
| Destructive action | Removing a page, component, token set or theme, or restoring a version. Same list as the plugin (SRS-3, SRS-10) |
| Render | A PNG of a shape, board or page made by render-wasm |

## 5. Functional requirements

### FR-1: Design folder in git

- **FR-1.1** The design folder holds one Penpot file in binfile v3 layout, unzipped: `manifest.json`, `files/<file-id>.json`, `files/<file-id>/pages/<page-id>.json`, `files/<file-id>/pages/<page-id>/<shape-id>.json`, `components/`, `colors/`, `typographies/`, `tokens.json`, `tokens-status.json`, `plugin-data.json`, and media under `objects/`.
- **FR-1.2** The user chooses the location in `penpot-wizard.json` at the repo root (`designs: [{ "name": …, "path": … }]`). The default is next to the SRS: `.gluecharm/docs/design/<name>/` (D-6). A repo may hold more than one design folder.
- **FR-1.3** Round trip: open then save with no change writes nothing. A save followed by an open gives back the same design (same shapes, same properties).
- **FR-1.4** Minimal writes: a save writes only the files whose content changed, adds files for new objects and deletes files for removed ones. Nothing else changes.
- **FR-1.5** Deterministic output: the same design always gives the same bytes. Keys in a fixed order, two-space indent, numbers in one canonical form, LF line endings, a final newline, file names from ids only.
- **FR-1.6** `pack` makes a `.penpot` file that Penpot (at the pinned version) can import. `unpack` turns a `.penpot` exported from Penpot into a design folder, in the deterministic form of FR-1.5.
- **FR-1.7** `validate` checks a design folder without opening a session: the JSON parses, every file the manifest or a parent refers to exists, every shape's parent and frame exist, no shape is its own ancestor, every component, colour, typography and token referenced exists, media files exist. It lists each problem with the file path. Exit code 0 only when there are none.
- **FR-1.8** Media (images, fonts) are kept as plain files in git (D-4). Git LFS is not required; a repo may still track `objects/` with LFS, and the harness reads either.
- **FR-1.9** The folder records the Penpot version it was written for in `manifest.json` (as Penpot does) and the harness version in `.harness.json`. Opening a folder written for a different Penpot version is a warning, and a folder newer than the engine is refused.
- **FR-1.10** Renders, logs and the lock live in `<design folder>/.harness/`, which the harness adds to a `.gitignore` inside the design folder.

### FR-2: Engine (Penpot as a black box)

- **FR-2.1** Engine adapter E1 runs the official Penpot release named in the lock file, unchanged: Penpot's own Docker images (frontend, backend, exporter) and the database and cache its own compose file uses, started and stopped by the bridge (`penpot-wizard engine up|down|status`). No Penpot source is patched, forked or rebuilt.
- **FR-2.2** The engine listens on 127.0.0.1 only, on free ports, with a throwaway local profile and team created at first start. It needs no network after the images are pulled, except for the model calls of FR-6.10.
- **FR-2.3** The bridge opens the workspace in headless Chromium (Playwright) and loads the AI Wizard plugin into it from its manifest, the same plugin build that people install (FR-3.1).
- **FR-2.4** `open` packs the design folder (FR-1.6) and imports it through the adapter's import call. `save` gets the file back with the Plugin API's `file.export('penpot')` and unpacks it (FR-1.6, FR-9.10). Renders use the Plugin API's `shape.export` (FR-4.5).
- **FR-2.5** Fonts and images are inside the `.penpot` file, so the engine renders with the real ones. A font that is missing from the file is reported with the render, as Penpot reports it.
- **FR-2.6** Other engine adapters can be added behind the same ports without changing the core (FR-9.3): **E2**, Penpot's released frontend with a small local backend that speaks the RPC subset (lighter, more coupling); **E3**, Penpot's internals built for Node (lightest, couples to tier 3 internals; not planned). Only one adapter is active at a time.

### FR-3: One plugin, two ways to drive it

- **FR-3.1** The plugin that runs in the engine is the same build that people install. There is no second copy of code mode, the guardrails, the linter, the judge or the agents.
- **FR-3.2** The plugin has a bridge mode, switched on only by a one-time token in the URL the bridge opens. In bridge mode the plugin connects to the bridge over a local WebSocket (as Penpot's own MCP plugin does) and accepts tool calls from it; without the token it behaves exactly as today.
- **FR-3.3** A tool call from the bridge goes through the same tool and code-mode path as a call from the plugin's own agents, with the same Zod schemas and guardrails.
- **FR-3.4** People using the plugin in their own Penpot see no change: same features, same settings, same storage keys.

### FR-4: Low-level tools

Each tool exists on MCP and as a CLI command (FR-7), with one Zod schema for both.

- **FR-4.1** `open(design)`: start a session on a design folder (by name from `penpot-wizard.json` or by path inside the repo). Returns the session id, the file and page ids and names, the shape count and any FR-1.9 warnings.
- **FR-4.2** `reload(session)`: load the folder again. Refused when the session has unsaved changes.
- **FR-4.3** `tree(session, page?, depth?)`: the layer tree as JSON (id, name, type, bounds, visibility, component link, text content cut to 200 characters), capped like SRS-19 FR-3.5 with a `truncated` flag.
- **FR-4.4** `run-script(session, code)`: run an agent-written script against the guarded `penpot` object, exactly as code mode does in the plugin (SRS-3), with the same caps. Returns the result, the console output, the ids of shapes created, changed and removed, and the linter findings for those shapes (FR-6.8).
- **FR-4.5** `render(session, target, scale?, format?)`: target is a shape id, `page:<id>` or `board:<name>`. Returns the PNG as MCP image content (so the caller sees it) and writes it to `.harness/renders/`. Scale 0.25 to 4, default 1; the longest side is capped at 4096 px.
- **FR-4.6** `lint(session, scope?)`: the beauty linter (SRS-15, SRS-17) over a page, board or the shapes changed in this session.
- **FR-4.7** `judge(session, board)`: the design judge (SRS-16) on a render of the board. Needs a model key (FR-6.10).
- **FR-4.8** `save(session)`: validate the working design, then write it to the folder (FR-1.4, FR-6.5, FR-6.7). Returns the files written, added and deleted.
- **FR-4.9** `close(session)`: end the session and release the lock. Unsaved changes are dropped, and the reply says how many.
- **FR-4.10** `diff(session)`: the shapes added, changed and removed since open or the last save, by id and name.
- **FR-4.11** `describe-api()`: the typed API a script can use, as in code mode (SRS-3 FR-2).
- **FR-4.12** `checkpoint(session)` and `rollback(session, checkpoint)`: in-memory undo points inside a session. A failed script is rolled back on its own (SRS-3 behaviour).

### FR-5: High-level tool

- **FR-5.1** `design-task(session, brief, level?)`: hand a brief to the wizard's directors (PenpotWizard or WebProjectsDirector, SRS-6), which plan and delegate to the specialists as in the plugin. `level` is an intelligence level (SRS-7).
- **FR-5.2** The agents use the same core tools as in the plugin, inside the engine's plugin, and are bound by every guardrail of FR-6.
- **FR-5.3** Progress is streamed (MCP progress notifications; CLI lines on stderr): agent hand-offs, script summaries, renders.
- **FR-5.4** The result: a summary, the shapes created, changed and removed, the renders of the boards changed, the linter findings left and their dismissal reasons, the judge's answers if it ran, and the cost (SRS-14).
- **FR-5.5** A `design-task` can be cancelled (MCP cancellation, Ctrl-C). Cancelling stops the agents and any running script, and leaves the working design at the last completed script.
- **FR-5.6** A `design-task` never saves. The caller decides when to save.

### FR-6: Guardrails (the priority of this SRS)

- **FR-6.1 Sandbox.** Every script runs through the code-mode pipeline of SRS-3: parse check and deny-list, guarded `penpot` object, frozen built-ins, caps on shapes, calls and time, loop and pause limits. A script that breaks a rule or a cap is rejected or stopped and leaves the working design exactly as before it ran. The bridge offers no way to reach the raw `penpot` object, the engine's browser page or its RPC.
- **FR-6.2 Path scope.** The harness writes only inside the open design folder and its `.harness/` folder. Every path from a caller (render outputs, `pack` targets, `unpack` sources) is resolved, symlinks followed, and refused if it ends outside the repo's allowed folders. It never writes inside `.git/`, outside the repo, or to `penpot-wizard.json`.
- **FR-6.3 Destructive actions.** A destructive action (§4) needs the user's approval, given outside the caller's control: an MCP elicitation answered by the person, or a CLI prompt on a TTY. A tool argument, a script, or a design-task's agent cannot approve it. Without a way to ask (no elicitation support, no TTY), it is refused with a message that says how to allow it. `penpot-wizard.json` can list kinds of action the user allows ahead of time. An approval covers one action.
- **FR-6.4 No git.** The harness runs no git command that changes anything and never commits (D-4). It may read `git status` for the design folder, to warn that the folder has uncommitted changes when a session opens.
- **FR-6.5 Valid saves only.** A save runs `validate` (FR-1.7) on the working design first and writes nothing if it fails. A save writes to a temporary folder and moves the files in so that, if it fails or the process dies, the folder holds either the old design or the new one, never a mix.
- **FR-6.6 One writer.** A session takes a lock file in `.harness/` when it opens. A second session on the same folder is refused while the lock is held, with the holder's process id and start time. A lock whose process is gone is taken over with a warning.
- **FR-6.7 No lost updates.** At open and reload the harness records a hash of every file in the folder. Save is refused if any of them changed on disk since then (a `git checkout`, a merge, a person's edit). The error lists the changed files. The caller can reload, which drops the session's changes, or close.
- **FR-6.8 Linter in the loop.** After every `run-script` and at the end of a `design-task`, the linter runs on the shapes that changed, and its warnings are part of the reply, as in the plugin (SRS-15 FR-6). `penpot-wizard.json` can make save refuse while warnings are open (`saveGate: "warnings"`); the default is `"off"`.
- **FR-6.9 Budgets.** Per session: at most 200 scripts, 5,000 shapes created, 300 renders and a model cost limit for `design-task` and `judge` (default $2.00, set in `penpot-wizard.json`). When a budget runs out the tool refuses with the budget and how to raise it.
- **FR-6.10 Keys and network.** Model keys come only from environment variables (`OPENAI_API_KEY`, `OPENROUTER_API_KEY`). The bridge hands them to the plugin in memory only. They are never written to the design folder, the engine's browser profile, renders, logs or tool replies. Headless Chromium may reach only the local engine and the provider the user configured; the bridge blocks every other request. The low-level tools other than `judge` make no network request beyond the local engine. `design-task` and `judge` send design data and renders only to the provider the user configured.
- **FR-6.11 Untrusted design content.** Layer names, text content and plugin data from the folder are data. Replies that carry them mark them as content from the design, so a caller does not take an instruction written in a text layer as one from the user. File skills from the folder's plugin data are not loaded headless unless the user approved them (SRS-8 rule).
- **FR-6.12 Audit log.** Each session appends one JSON line per tool call to `.harness/log/<session>.jsonl`: time, tool, arguments without script source above 2 KB, result status, shapes touched, guardrail refusals. Keys and image bytes are never logged.

### FR-7: MCP server and CLI

- **FR-7.1** `penpot-wizard mcp` starts a stdio MCP server with the tools of FR-4 and FR-5. Images are returned as MCP image content; errors as tool errors with a code and a hint.
- **FR-7.2** The CLI has the same tools as commands (`penpot-wizard open|tree|run|render|lint|judge|save|close|diff|design-task`) plus `validate`, `pack` and `unpack`, which need no session. A CLI session lasts for one command unless `--session` names a running harness (`penpot-wizard serve`).
- **FR-7.3** The CLI prints JSON with `--json` and readable text otherwise. Exit codes: 0 done, 1 refused by a guardrail, 2 invalid input, 3 engine error.
- **FR-7.4** `npx penpot-wizard` works from any repo with Node 22 or later and Docker. The engine is Penpot's published images, pulled by digest from the lock file; nothing of Penpot is built on the user's machine.

### FR-8: The plugin keeps working

- **FR-8.1** Every plugin feature works as before. `npm run test:all` passes after each part.
- **FR-8.2** The plugin bundle stays within the limits checked by `npm run check:plugin`. Bridge-side code is not bundled into the plugin.

### FR-9: Modularity, so a new Penpot release needs no rebuild

- **FR-9.1 Ports.** The core reaches Penpot only through four ports: **DesignPort** (run a script, read the tree, render: the Plugin API surface the plugin already uses), **FormatPort** (read and write `.penpot` and the design folder), **EnginePort** (start, stop, import a file, export a file, health) and **ViewPort** (renders for people, SRS-27 §FR-4.5). The core imports no engine adapter and no Penpot internal.
- **FR-9.2 Dependency rule, enforced.** Code is laid out as `core/`, `ports/` and `adapters/<name>/`. A lint rule fails the build when `core/` imports from `adapters/`, or when any file outside `adapters/engine-*/` names a Penpot image, URL path, RPC command or internal namespace. Each tier-2 dependency (§2.1) lives in one file of one adapter, with a contract test.
- **FR-9.3 Swappable engines.** Every engine adapter implements the same EnginePort and passes the same contract tests. Adding or switching an adapter (E1, E2, E3) changes no file in `core/` or `ports/`.
- **FR-9.4 One pin.** The lock file holds the Penpot release tag, the image digests, the Plugin API version and the file-format version it reads and writes. Moving to another Penpot release is a change to the lock file. Nothing else in the repo names a Penpot version.
- **FR-9.5 Contract tests per port.** Each port has a contract suite that runs against a real engine: DesignPort (the plugin's used surface, see FR-9.11, plus behaviour tests), FormatPort (round-trip corpus, migrations, id stability), EnginePort (up, import, export, down), ViewPort (golden renders with a tolerance). The suites are the only definition of "this Penpot release works".
- **FR-9.6 Upgrade gate.** A Penpot release becomes the pin only when every contract suite of the active adapters passes on it, plus `npm run test:all`. The suites run fresh on each candidate; a pass on an earlier candidate does not count.
- **FR-9.7 Local fixes only.** When a suite fails on a candidate, the fix changes only the adapter (or port) whose suite failed. A CI check on the upgrade pull request fails if it changes a file outside those adapters, the lock file and the golden files. A change that would need the core is a new SRS, not an upgrade.
- **FR-9.8 Newer designs refused.** The harness refuses a design folder, or a `.penpot` to unpack, whose file-format version is newer than the pinned engine's (FR-1.9), and says which harness version supports it. Saves write the engine's format; an older folder is migrated forward by Penpot itself on import, and the user commits that change.
- **FR-9.9 Rollback.** The previous pin stays usable (`npx penpot-wizard@<previous version>`). Rolling back is refused while a design folder is at a newer format than the previous pin reads, until the user reverts the migration commit.
- **FR-9.10 Stable ids across import.** Penpot may give objects new ids on import (§2). Before import, `pack` records each object's id in the object's own plugin data (part of the public format); after export, `unpack` restores the original ids from it and removes the record. Ids in git never change because of a round trip through the engine.
- **FR-9.11 Used surface.** A generated manifest lists every Plugin API member the plugin and code mode use. The DesignPort suite checks each one against the candidate's `@penpot/plugin-types` and against the running engine. The plugin checks the same list when it starts in a person's Penpot and names what is missing.
- **FR-9.12 Upstream first.** We change no Penpot code. If we ever need a change in Penpot, we propose it upstream as an issue or pull request and wait for a release; until then the need is met in an adapter or not at all.
- **FR-9.13 Upgrade job.** A scheduled job finds Penpot releases newer than the pin, runs FR-9.6 on each, and opens a pull request with the lock-file change and a report: suites passed and failed, Plugin API differences, new file migrations, render differences as images, and Penpot's changelog for the range. A person merges it; if fixes are needed, they follow the four-role pattern of CLAUDE.md.

## 6. Non-functional requirements

- **NFR-1 Performance:** not a goal of this SRS (D-7). Measured and reported, not gated: engine start, open, script overhead, render and save times, on a design of 2,000 shapes.
- **NFR-2 Resources:** the engine runs on a machine with 8 GB of memory and Docker.
- **NFR-3 Determinism:** FR-1.5 holds across Linux, macOS and Windows.
- **NFR-4 Licence:** Penpot is MPL-2.0. We run its published images unchanged and change none of its files (FR-9.12), so no Penpot file is in our package; our code stays under this repo's MIT licence.
- **NFR-5 Upgrades:** moving to a new Penpot release is a lock-file change plus green contract suites (FR-9.4 to FR-9.6). When a suite fails, only the matching adapter changes (FR-9.7).

## 7. Constraints and risks

| Risk | Effect | Mitigation |
|---|---|---|
| Penpot changes a public contract (Plugin API or file format) | DesignPort or FormatPort suite fails | Both are versioned, and Penpot keeps old files and plugins working; the failing port's adapter is fixed (FR-9.7); FR-9.11 names the exact member |
| Penpot changes the tier-2 RPC calls E1 uses (login, import) | EnginePort suite fails | One file per call in the E1 adapter (FR-9.2); the fix stays there |
| Import gives objects new ids | Every save rewrites every file in git | FR-9.10; spike S-2 checks it on real files |
| E1 runs a full Penpot (database, backend, frontend, exporter, browser) | Heavier than a library; needs Docker | Accepted (D-7: modularity over speed). E2 or E3 can be added later behind the same port |
| Headless Chromium and Penpot's WebGL renderer | Renders may differ from a GPU browser | Golden renders made with the same engine (ViewPort suite); spike S-3 |
| A caller with shell access can edit the design folder or `penpot-wizard.json` directly | Guardrails apply only to changes made through the harness | Documented. FR-6.7 catches outside edits before a save. Recommend Claude Code permission rules that deny direct writes to design folders and `penpot-wizard.json` |
| Git merges of per-shape files can make a design that parses but is broken | Invalid design after a merge | `validate` (FR-1.7) on open and save, as a pre-commit hook and in CI |
| Large media in plain git | Repo growth | D-4 accepts it; LFS stays possible (FR-1.8) |

## 8. Decisions

| ID | Decision | By, date |
|---|---|---|
| D-1 | Both kinds of tool: low-level tools and a high-level `design-task` | Product owner, 2026-12-21 |
| D-2 | Exposed as an MCP server and a CLI, over the same core | Product owner, 2026-12-21 |
| D-3 | One core, two hosts: the plugin and the harness share code mode, guardrails, linter, skills and agents. Since v0.2 (D-7) this is met by running the same plugin build in the engine (FR-3) | Product owner, 2026-12-21 |
| D-4 | Media in plain git; the harness only writes files and never commits; the user or the calling agent commits | Product owner, 2026-12-21 |
| D-5 | Guardrails are the most important part of this SRS | Product owner, 2026-12-21 |
| D-6 | The design folder sits where the user says; by default next to the SRS. The harness code lives in this repo | Product owner, 2026-12-21 |
| D-7 | Modularity over speed: a new Penpot release must not make us rebuild the harness. Penpot is used as a black box through its public contracts (§2.1, FR-9) | Product owner, 2026-12-22 |

### 8.1 Spikes (P0)

| ID | Question | How |
|---|---|---|
| S-1 | Does E1 work end to end with no Penpot change? | Start Penpot 2.20.x from its images, create a local profile, import a `.penpot`, open the workspace in headless Chromium, load the AI Wizard plugin from its manifest, run one script, `file.export('penpot')`, `shape.export` a board |
| S-2 | Does import keep ids? If not, does FR-9.10 (ids in plugin data) restore them exactly? | Round-trip three real files; compare ids and bytes |
| S-3 | Do renders in headless Chromium match a normal browser closely enough? | Render ten boards both ways; pixel difference |
| S-4 | How does the bridge talk to the plugin in the engine? | WebSocket from the plugin UI to the bridge, as Penpot's MCP plugin does; check the plugin's allowed origins |
| S-5 | Can the used surface (FR-9.11) be extracted automatically? | Static scan of `src/plugin/` and the code-mode facade for `penpot.*` members; compare with `plugin-types` |

### 8.2 Open questions

- **Q-1** Package layout: a `packages/harness` workspace in this repo, or a separate npm package built from it?
- **Q-2** Config file name and place: `penpot-wizard.json` at the repo root, or under `.gluecharm/`?
- **Q-3** Allow-ahead list for destructive actions (FR-6.3): keep it, or require a prompt every time?
- **Q-4** `saveGate` default (FR-6.8): `"off"` or `"warnings"`?
- **Q-5** First pin: Penpot 2.20.0 (latest stable, 2026-12-09), or the latest 2.20.x patch when P1 starts?

## 9. Acceptance criteria

| ID | Criterion | Covers |
|---|---|---|
| AC-1 | In CI, the E1 engine starts from the lock file's image digests, opens a sample design folder and runs a script that creates a board with flex layout and text; Chromium's requests to any host other than the local engine are blocked | FR-2.1 to FR-2.4, FR-6.10 |
| AC-2 | A render of a reference board matches its golden PNG within 0.5 % of pixels | FR-2.4, FR-2.5, FR-4.5 |
| AC-3 | For three real files exported from Penpot: unpack, open, save with no change writes no file; pack, import into Penpot, export, unpack gives the same bytes and the same ids | FR-1.3, FR-1.5, FR-1.6, FR-9.10 |
| AC-4 | A script that changes one shape's fill makes a save that writes exactly that shape's file | FR-1.4 |
| AC-5 | `validate` reports each of: missing parent, cycle, missing component, missing media, bad JSON, with the file path | FR-1.7 |
| AC-6 | Running the same save on Linux, macOS and Windows gives identical files | FR-1.5, NFR-3 |
| AC-7 | `npm run test:all` passes and `check:plugin` limits hold with bridge mode added; without the token the plugin makes no WebSocket connection | FR-3.2, FR-3.4, FR-8 |
| AC-8 | 30 scripts from the code-mode tests, sent through the bridge, give the same changes and results as when the plugin's own agents run them | FR-3.1, FR-3.3 |
| AC-9 | Every SRS-3 sandbox escape and limit test also passes when the script is sent through the bridge | FR-6.1 |
| AC-10 | Render, pack and unpack refuse paths outside the allowed folders, including through `..` and symlinks; nothing is written under `.git` | FR-6.2 |
| AC-11 | A script that removes a component is refused without approval; with an elicitation answered "allow" it is applied once; a second removal asks again | FR-6.3 |
| AC-12 | A save that fails validation, or is killed halfway, leaves the folder byte-identical to before | FR-6.5 |
| AC-13 | A second `open` on a locked folder is refused; a stale lock is taken over | FR-6.6 |
| AC-14 | After a file in the folder changes on disk, save is refused and names the file; after reload, save works | FR-6.7 |
| AC-15 | Each budget of FR-6.9 refuses the next call when used up | FR-6.9 |
| AC-16 | With a fake key in the environment, the key's value appears in no file under the design folder and no tool reply | FR-6.10, FR-6.12 |
| AC-17 | Claude Code, connected by MCP, opens a design, runs a script, sees a render and saves; the git diff shows only the changed shapes | FR-4, FR-7 |
| AC-18 | `design-task` with a fake model runs a director hand-off and two scripts, streams progress, returns renders and findings, and does not save | FR-5.1 to FR-5.4, FR-5.6 |
| AC-19 | Cancelling a `design-task` mid-script leaves the working design at the last completed script | FR-5.5 |
| AC-20 | The dependency lint fails on a fixture where `core/` imports an adapter, and on one where a file outside `adapters/engine-*/` names a Penpot RPC command | FR-9.1, FR-9.2 |
| AC-21 | A stub engine adapter that passes the EnginePort suite can replace E1 with no change outside `adapters/` (checked by `git diff --stat` in the test) | FR-9.3 |
| AC-22 | Upgrade dry run: with the pin at 2.19.x, the upgrade job takes 2.20.0, runs every suite, and opens a report; if all pass, the pull request changes only the lock file and goldens | FR-9.4 to FR-9.6, FR-9.13 |
| AC-23 | With a fixture `plugin-types` that drops one member the plugin uses, the DesignPort suite fails and names the member | FR-9.11 |
| AC-24 | The upgrade pull request check fails when the pull request changes a file in `core/` or in an adapter whose suite passed | FR-9.7 |
| AC-25 | A folder at a newer format is refused; rollback is refused after a migration commit and allowed after it is reverted | FR-9.8, FR-9.9 |

## 10. Formal verification

Two models, both Quint 0.33.1:

1. [`specs/quint/srs27_design_harness.qnt`](../../../specs/quint/srs27_design_harness.qnt): the guardrails of a session (§10.1).
2. [`specs/quint/srs27_upstream.qnt`](../../../specs/quint/srs27_upstream.qnt): modularity against Penpot upgrades (§10.4).

Model 1:

State: the design folder on disk (three shapes, values 0 to 2, 0 meaning no file; shapes 2 and 3 are children of shape 1, which stands for anything destructive to remove), a revision counter bumped on every write, the last writer; two harness sessions A and B, each with an open flag, base, base revision, working design and approvals; the folder lock. Actions: open, close, reload, a script (any of the 27 designs), the user's approval, save, a write of a file to a path the agent chose, and an outside write by the user or git (any design, valid or not).

### 10.1 Requirements covered

| Requirement | Invariant (all in `all_inv`) | Guard |
|---|---|---|
| FR-6.6 | `inv_singleWriter`: at most one session is open on the folder | `G_LOCK` |
| FR-6.7 | `inv_noLostUpdate`: no save overwrites a change it had not loaded | `G_CONFLICT` |
| FR-6.5 | `inv_savedValid`, `inv_savedDiskValid`: the harness never puts an invalid design on disk | `G_VALIDATE` |
| FR-1.4 | `inv_minimal`: a save writes exactly the shape files that differ from disk | `G_MINIMAL` |
| FR-6.1 | `inv_caps`: no accepted script created more shapes than the cap | `G_CAPS` |
| FR-6.3 | `inv_approval`: no accepted script removed a destructive object without the user's approval | `G_APPROVAL` |
| FR-6.2 | `inv_scope`: the harness wrote only to the design and renders folders | `G_SCOPE` |
| FR-6.2, FR-6.4 | `inv_noGit`: the harness never wrote under `.git` | `G_SCOPE` |
| FR-1.3 | `inv_inStep`: a session at the disk's revision sees exactly what is on disk | (none; structural) |

### 10.2 Not covered (not formalised)

- FR-1.1, FR-1.5, FR-1.6, FR-1.9 (layout, byte format, pack and unpack, version pins): unit tests and golden files (AC-3, AC-6). The model has no bytes.
- FR-1.7 beyond parent integrity (cycles, missing components, media, JSON): unit tests (AC-5). In the model, "valid" is "every present child has its parent".
- FR-2 (engine), FR-3 (bridge), FR-4.3, FR-4.5, FR-4.6, FR-4.7, FR-4.10 to FR-4.12, FR-5 (agents), FR-7 (MCP and CLI): integration tests (AC-1, AC-2, AC-7, AC-8, AC-17 to AC-19).
- FR-6.1 sandbox internals (deny-list, frozen built-ins, call and time caps): covered by the SRS-3 models and tests, re-run through the bridge (AC-9). This model has only the shape cap, at CAP = 1.
- FR-6.5 atomicity under a crash: a save is one step in the model. Fault-injection test (AC-12).
- FR-6.6 stale-lock takeover, FR-6.8 linter, FR-6.9 budgets, FR-6.10 keys, FR-6.11 untrusted content, FR-6.12 audit log: unit tests (AC-13, AC-15, AC-16).
- FR-6.3 one-time approval: in the model an approval is used up by the script that uses it, but approvals from a TTY or an MCP elicitation are not modelled (the user's `approve` action stands for both).
- NFR-1 to NFR-4: not formalised (performance, resources, platforms, licence). NFR-5 is covered by model 2.

### 10.3 Checks (run from the repo root, 2026-12-21)

The Rust evaluator could not be downloaded in the session that ran these checks (GitHub release fetch forbidden), so all runs use `--backend=typescript`; the script `npm run test:formal:srs27` does too.

| Check | Command | Bounds | Result |
|---|---|---|---|
| Typecheck | `quint typecheck specs/quint/srs27_design_harness.qnt` | none | Pass |
| Simulation | `quint run specs/quint/srs27_design_harness.qnt --backend=typescript --invariant=all_inv --max-samples=5000 --max-steps=25` (also `npm run test:formal:srs27`) | 5000 traces, 25 steps, 3 shapes, 27 designs, 2 sessions, at most 4 writes to disk per trace | No violation (37 s) |
| Witnesses | `quint run ... --backend=typescript --invariant=<w> --max-samples=20000 --max-steps=25` for `w_conflictRefused`, `w_invalidRefused`, `w_capRefused`, `w_approvalRefused`, `w_pathRefused`, `w_savedAfterExt`, `w_approvedRemoval` | as shown | Each is violated, so each state is reachable: a save refused for a conflict, for an invalid design; a script refused over the cap, for a missing approval; a path refused; a save after an outside change; an approved removal applied |
| Non-vacuity (mutants) | `sed -E "s/val G_x( *)= true/val G_x\1= false/"` into a scratch copy, then `quint run <copy> --backend=typescript --invariant=<inv> --max-samples=5000 --max-steps=25` | as above | Every guard in §10.1, when removed, violates its invariant (8 of 8) |
| Apalache (run 2026-12-29, Quint 0.33.0, Apalache 0.62.1) | `quint verify specs/quint/srs27_design_harness.qnt --invariant=all_inv --max-steps=10` | every trace of up to 10 steps, same model limits | No violation (15 s). With `G_LOCK` off in a scratch copy, a violation is found within 5 steps |

A passing bounded check is evidence, not proof. The bounds are those in the table: 5000 random traces of 25 steps, 3 shapes with 3 values each, 2 sessions, a cap of 1 created shape per script, at most 4 writes to disk per trace. Apalache checks every trace within those model limits, but only up to 10 steps.

### 10.4 Model 2: modularity against Penpot upgrades

State: the Penpot releases published, the pin, the previous pin, a candidate release and the Penpot parts it broke; which of our modules' contract suites fail; the design folder's file-format version. Penpot is five parts: the Plugin API and the file format (tier 1), the RPC protocol (tier 2), the store and the renderer internals (tier 3). Our code is five modules with their dependencies: the core (none), DesignPort (Plugin API), FormatPort (format), engine adapter E1 (Plugin API, format, RPC; active) and E3 (store, renderer internals, format; not active). Actions: a release that breaks any set of parts, a fix to one module, promote, roll back, the harness opens and saves the folder, the user unpacks a file from any Penpot release, the user reverts a migration commit.

| Requirement | Invariant (all in `all_inv`) | Guard |
|---|---|---|
| FR-9.1, FR-9.7 | `inv_coreUntouched`: no upgrade ever edits the core | `G_PORTS` |
| FR-9.7 | `inv_editsLocal`: an upgrade edits only modules whose suite failed | `G_LOCAL` |
| FR-9.6 | `inv_promotedChecked`: the pin never moves while an active module's suite fails | `G_GATES` |
| FR-9.8 | `inv_neverReadNewer`: the harness never reads a folder newer than its engine | `G_NEWER` |
| FR-9.9 | `inv_notStranded`: a rollback never leaves the folder newer than the engine | `G_ROLLBACK` |
| FR-9.2, FR-9.5 | `inv_blastRadius`: a suite fails only for a module that depends on a part the release broke | (none; structural) |

Witnesses (each violated, so reachable): `w_internalsFree` (a release that broke only Penpot internals is adopted with no edit at all), `w_adapterFixed` (an upgrade fixed in the E1 adapter), `w_refusedNewer`, `w_rolledBack`.

Not covered by model 2: FR-9.2 lint (AC-20), FR-9.3 swapping adapters (AC-21), FR-9.4 lock file, FR-9.10 ids (AC-3), FR-9.11 used surface (AC-23), FR-9.12 upstream policy, FR-9.13 the job and report (AC-22). Which parts a real release breaks is not predicted; the model allows any set.

| Check | Command | Bounds | Result (2026-12-22) |
|---|---|---|---|
| Typecheck | `quint typecheck specs/quint/srs27_upstream.qnt` | none | Pass |
| Simulation | `quint run specs/quint/srs27_upstream.qnt --backend=typescript --invariant=all_inv --max-samples=5000 --max-steps=30` (part of `npm run test:formal:srs27`) | 5000 traces, 30 steps, 3 releases, 5 Penpot parts, 5 modules | No violation (15 s) |
| Witnesses | `quint run ... --invariant=<w> --max-samples=20000 --max-steps=30` | as shown | Each of the 4 is violated (reachable) |
| Non-vacuity (mutants) | `sed -E "s/val G_x( *)= true/val G_x\1= false/"` into a scratch copy, then `quint run <copy> --backend=typescript --invariant=<inv> --max-samples=20000 --max-steps=30` | as above | Every guard, when removed, violates its invariant (5 of 5) |
| Apalache (run 2026-12-29, Quint 0.33.0, Apalache 0.62.1) | `quint verify specs/quint/srs27_upstream.qnt --invariant=all_inv --max-steps=10` | every trace of up to 10 steps, same model limits | No violation (5 s). With `G_GATES` off in a scratch copy, a violation is found within 5 steps |

A passing bounded check is evidence, not proof: 5000 random traces of 30 steps, at most 3 Penpot releases, each release breaking any subset of the five parts. Apalache checks every trace within those model limits, but only up to 10 steps.

## 11. Implementation notes

To be filled in as the parts are built, with the four-role pattern of CLAUDE.md (orchestrator, planner, coder, reviewer), one part at a time, on a feature branch.
