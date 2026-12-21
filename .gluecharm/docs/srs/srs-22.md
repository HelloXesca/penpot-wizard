# SRS-22: Design Harness (a headless Penpot for agents, with the design kept in git)

**Document ID:** SRS-22
**Title:** Turn the AI Wizard plugin into a specialised design harness: the same core runs inside Penpot (the plugin, as today) and headless in Node (an MCP server and a CLI), so other agents such as Claude Code can open a design kept as files in a git repo, change it through the Plugin API under the wizard's guardrails, see it rendered, and save it back for a normal git commit
**Version:** 0.1
**Status:** Draft, for review. Decisions D-1 to D-6 given by the product owner on 2026-12-21; open questions Q-1 to Q-5 below
**Last updated:** 2026-12-21

## 1. Purpose

Today the wizard only works inside a Penpot tab. A coding agent that builds an app from an SRS cannot see or change the design that goes with it, and the design does not live next to the specs and the code.

This SRS makes the design part of the specs. The design is a folder of text files in the project's git repo (an unzipped `.penpot` file), next to the SRS by default. A headless **Design Harness** loads that folder into the real Penpot engine running in Node, with no browser and no UI. Agents talk to it over MCP or a CLI: they run Plugin API scripts, read the layer tree, get PNG renders, run the beauty linter and the judge, and save. People review the change as a git diff and commit it with the code.

**Guardrails come first** (D-5). The harness is driven by agents with no person watching each step, so everything the plugin protects today (sandboxed scripts, caps, approval for destructive actions) must hold headless too. The harness adds protections for files and git: it writes only inside the design folder, never loses someone else's change, never saves an invalid design and never commits.

## 2. Current state (before this SRS)

**penpot-wizard** (this repo):
- The plugin has two halves that talk by `postMessage`: the UI iframe (React, agents, tools, stores) and the plugin realm (`src/plugin/plugin.js`), which calls the Penpot Plugin API 1.7. See `docs/architecture.md`.
- Code mode (SRS-3): agents write scripts that run in the realm against a guarded `penpot` object, with frozen built-ins, a pre-parse deny-list, caps (300 shapes, 500 calls, 60 s) and a QuickJS fallback (`src/codeMode/`, `src/plugin/script/`).
- Guardrails: the beauty linter (SRS-15, SRS-17) and the design judge (SRS-16). Destructive actions go through a regular tool and wait for **Allow**.
- Agents: two directors and seven specialists (SRS-6, `docs/agents.md`), built on the Vercel AI SDK 6.
- Browser-only parts: `penpot.ui` messaging, `localStorage` / IndexedDB storage in the stores, image previews from `shape.export()`.

**Penpot** (upstream, read at commit `366d8de`, 2026-12-18):
- `frontend/src/app/plugins/` (about 13,000 lines) implements the Plugin API on top of the frontend store (potok) and the workspace data events. The frontend's test build compiles all of it for Node and runs it without a browser: `frontend/test/frontend_tests/helpers/state.cljs` (`setup-store`) puts a file into an in-memory store, and the plugin tests call the API on it.
- `render-wasm/` is a Rust and Skia renderer compiled to WebAssembly. `exporter/src/app/wasm/render.cljs` runs it in Node worker threads, "with no browser and no WebGL", and returns PNG, JPEG, WebP, PDF or SVG. It covers every shape type except `svg-raw`. It currently gets shapes from the backend (`get-page`).
- A `.penpot` file (binfile v3, `backend/src/app/binfile/v3.clj`) is a zip of indented JSON: `manifest.json`, `files/<id>.json`, one JSON file per page and **one per shape**, plus components, colours, typographies, tokens and media.
- Penpot's own MCP server (`mcp/`) has an `export_shape` tool that returns a PNG, but it works only with Penpot open in a browser.

## 3. Scope

### 3.1 In scope
- A host-independent **core** taken out of the plugin, and two hosts: the Penpot plugin (as today) and the headless harness (D-3).
- A **headless engine**: Penpot's frontend store and Plugin API built for Node, and render-wasm for rendering, both pinned to one Penpot commit.
- The **design folder**: an unzipped `.penpot` file in git, with deterministic writes, `pack` / `unpack` for round trips with real Penpot, and `validate`.
- Two kinds of tool for calling agents (D-1): **low-level** (open, tree, read, run-script, render, lint, judge, save, …) and **high-level** (`design-task`, which hands a brief to the wizard's own directors).
- An **MCP server** (stdio) and a **CLI** over the same core (D-2).
- The **guardrails** of §5 FR-6.

### 3.2 Out of scope
- A UI for the harness. People see the design in Penpot (after `pack` and import), in the renders, or in the git diff.
- Git operations. The harness never runs `git add`, `commit`, `push`, `checkout` or `merge` (D-4).
- Real-time multi-user editing, comments, and shared team libraries kept on a Penpot server. A design folder may use only its own components, colours, typographies and tokens.
- `svg-raw` shapes in renders (not supported by render-wasm headless). They load, save and appear in the tree, and their renders are marked incomplete (FR-2.5).
- A merge tool that understands designs. Git merges the per-shape files; `validate` reports a merge that broke the design, and a person or agent fixes it.

### 3.3 Parts (each stops for review, as CLAUDE.md requires)

| Part | Content | Done when |
|---|---|---|
| P0 Spikes | S-1 to S-4 (§8.1) | Each spike has a written result; Q-1 to Q-5 answered |
| P1 Engine | FR-2: Penpot frontend and render-wasm built for Node, pinned | AC-1, AC-2 |
| P2 Design folder | FR-1: load, save, pack, unpack, validate | AC-3 to AC-6 |
| P3 Core split | FR-3: core and two hosts; the plugin unchanged for users | AC-7, AC-8 |
| P4 Tools and guardrails | FR-4, FR-6, FR-7: low-level tools on MCP and the CLI | AC-9 to AC-17 |
| P5 Design task | FR-5: the wizard's agents headless | AC-18, AC-19 |

## 4. Definitions

| Term | Meaning |
|---|---|
| Core | The plugin code that does not depend on where it runs: code mode, tools, guardrails, linter, judge, skills, agents |
| Host | What the core runs in. The **plugin host** is the Penpot iframe and realm. The **headless host** is a Node process |
| Engine | Penpot's own code built for Node: the frontend store, the Plugin API and render-wasm |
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

### FR-2: Headless engine

- **FR-2.1** The engine is Penpot's frontend (store, data events, Plugin API) built for Node, plus render-wasm, both from one pinned Penpot commit recorded in this repo.
- **FR-2.2** The engine needs no Penpot backend, database, Redis, browser or network for any low-level tool. The backend calls the frontend makes are replaced by local ones (file data from the design folder, persistence to the session's working design, fonts and media from the folder or a local cache).
- **FR-2.3** Plugin API calls in the engine behave as in the browser at the pinned version for everything in scope (§3). Where the engine cannot do something (comments, shared libraries, version history, the viewport), the call fails with an error that names the call and says it is not available headless.
- **FR-2.4** Text layout uses the real fonts. A font the folder uses but does not contain is fetched once from Google Fonts into a cache outside the repo if the user allows network for fonts in `penpot-wizard.json`; otherwise the text is laid out with a fallback font and the render is marked approximate.
- **FR-2.5** A render of a shape tree with `svg-raw` shapes, missing fonts or missing images still returns a PNG, with a list of what was left out or approximated.

### FR-3: One core, two hosts

- **FR-3.1** Core code does not use `window`, `document`, `penpot.ui`, `localStorage`, IndexedDB or `fetch` directly. It reaches them through a host interface: message transport, key-value storage, file storage, clock and timers, image export, model provider access.
- **FR-3.2** The plugin host implements the interface with what the plugin uses today. Users of the plugin see no change: same features, same settings, same storage keys.
- **FR-3.3** The headless host runs the realm code (`src/plugin/`) in a Node `vm` context with the engine's `penpot` object, and the UI-side core (agents, tools, stores) in the main context, linked by an in-process transport with the same message types as `penpot.ui`.
- **FR-3.4** The same script, run on the same design in both hosts, makes the same changes and gives the same result or the same error (parity).

### FR-4: Low-level tools

Each tool exists on MCP and as a CLI command (FR-7), with one Zod schema for both.

- **FR-4.1** `open(design)`: start a session on a design folder (by name from `penpot-wizard.json` or by path inside the repo). Returns the session id, the file and page ids and names, the shape count and any FR-1.9 or FR-2.3 warnings.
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
- **FR-5.2** The agents use the same core tools as in the plugin, through the headless host, and are bound by every guardrail of FR-6.
- **FR-5.3** Progress is streamed (MCP progress notifications; CLI lines on stderr): agent hand-offs, script summaries, renders.
- **FR-5.4** The result: a summary, the shapes created, changed and removed, the renders of the boards changed, the linter findings left and their dismissal reasons, the judge's answers if it ran, and the cost (SRS-14).
- **FR-5.5** A `design-task` can be cancelled (MCP cancellation, Ctrl-C). Cancelling stops the agents and any running script, and leaves the working design at the last completed script.
- **FR-5.6** A `design-task` never saves. The caller decides when to save.

### FR-6: Guardrails (the priority of this SRS)

- **FR-6.1 Sandbox.** Every script runs through the code-mode pipeline of SRS-3: parse check and deny-list, guarded `penpot` object, frozen built-ins, caps on shapes, calls and time, loop and pause limits. A script that breaks a rule or a cap is rejected or stopped and leaves the working design exactly as before it ran. The harness offers no way to reach the raw `penpot` object or the engine's store.
- **FR-6.2 Path scope.** The harness writes only inside the open design folder and its `.harness/` folder. Every path from a caller (render outputs, `pack` targets, `unpack` sources) is resolved, symlinks followed, and refused if it ends outside the repo's allowed folders. It never writes inside `.git/`, outside the repo, or to `penpot-wizard.json`.
- **FR-6.3 Destructive actions.** A destructive action (§4) needs the user's approval, given outside the caller's control: an MCP elicitation answered by the person, or a CLI prompt on a TTY. A tool argument, a script, or a design-task's agent cannot approve it. Without a way to ask (no elicitation support, no TTY), it is refused with a message that says how to allow it. `penpot-wizard.json` can list kinds of action the user allows ahead of time. An approval covers one action.
- **FR-6.4 No git.** The harness runs no git command that changes anything and never commits (D-4). It may read `git status` for the design folder, to warn that the folder has uncommitted changes when a session opens.
- **FR-6.5 Valid saves only.** A save runs `validate` (FR-1.7) on the working design first and writes nothing if it fails. A save writes to a temporary folder and moves the files in so that, if it fails or the process dies, the folder holds either the old design or the new one, never a mix.
- **FR-6.6 One writer.** A session takes a lock file in `.harness/` when it opens. A second session on the same folder is refused while the lock is held, with the holder's process id and start time. A lock whose process is gone is taken over with a warning.
- **FR-6.7 No lost updates.** At open and reload the harness records a hash of every file in the folder. Save is refused if any of them changed on disk since then (a `git checkout`, a merge, a person's edit). The error lists the changed files. The caller can reload, which drops the session's changes, or close.
- **FR-6.8 Linter in the loop.** After every `run-script` and at the end of a `design-task`, the linter runs on the shapes that changed, and its warnings are part of the reply, as in the plugin (SRS-15 FR-6). `penpot-wizard.json` can make save refuse while warnings are open (`saveGate: "warnings"`); the default is `"off"`.
- **FR-6.9 Budgets.** Per session: at most 200 scripts, 5,000 shapes created, 300 renders and a model cost limit for `design-task` and `judge` (default $2.00, set in `penpot-wizard.json`). When a budget runs out the tool refuses with the budget and how to raise it.
- **FR-6.10 Keys and network.** Model keys come only from environment variables (`OPENAI_API_KEY`, `OPENROUTER_API_KEY`). They are never written to the design folder, renders, logs or tool replies. The low-level tools other than `judge` make no network request (FR-2.2). `design-task` and `judge` send design data and renders only to the provider the user configured.
- **FR-6.11 Untrusted design content.** Layer names, text content and plugin data from the folder are data. Replies that carry them mark them as content from the design, so a caller does not take an instruction written in a text layer as one from the user. File skills from the folder's plugin data are not loaded headless unless the user approved them (SRS-8 rule).
- **FR-6.12 Audit log.** Each session appends one JSON line per tool call to `.harness/log/<session>.jsonl`: time, tool, arguments without script source above 2 KB, result status, shapes touched, guardrail refusals. Keys and image bytes are never logged.

### FR-7: MCP server and CLI

- **FR-7.1** `penpot-wizard mcp` starts a stdio MCP server with the tools of FR-4 and FR-5. Images are returned as MCP image content; errors as tool errors with a code and a hint.
- **FR-7.2** The CLI has the same tools as commands (`penpot-wizard open|tree|run|render|lint|judge|save|close|diff|design-task`) plus `validate`, `pack` and `unpack`, which need no session. A CLI session lasts for one command unless `--session` names a running harness (`penpot-wizard serve`).
- **FR-7.3** The CLI prints JSON with `--json` and readable text otherwise. Exit codes: 0 done, 1 refused by a guardrail, 2 invalid input, 3 engine error.
- **FR-7.4** `npx penpot-wizard` works from any repo with Node 22 or later. The engine's WebAssembly and JavaScript ship inside the package; no build tools are needed to use it.

### FR-8: The plugin keeps working

- **FR-8.1** Every plugin feature works as before P3. `npm run test:all` passes after each part.
- **FR-8.2** The plugin bundle stays within the limits checked by `npm run check:plugin`. Headless-only code is not bundled into the plugin.

## 6. Non-functional requirements

- **NFR-1 Performance** (on a 4-core CI machine, a design of 2,000 shapes): open under 5 s, `run-script` overhead under 200 ms on top of the script, render of a 1440 × 900 board under 2 s, save of a 10-shape change under 500 ms.
- **NFR-2 Memory:** one session under 1.5 GB resident.
- **NFR-3 Determinism:** FR-1.5 holds across Linux, macOS and Windows.
- **NFR-4 Licence:** Penpot code is MPL-2.0. Penpot files we change keep the MPL and are published with the package; our own files stay under this repo's MIT licence. The package says so in its README and `LICENSE` notice.
- **NFR-5 Upgrades:** moving to a new Penpot commit is one change to the pin plus the parity suite (AC-8) and the round-trip suite (AC-3) passing.

## 7. Constraints and risks

| Risk | Effect | Mitigation |
|---|---|---|
| The Penpot frontend was not designed to run headless; its test build stubs some browser globals | Hidden browser use breaks calls at run time | S-1 measures it; a stub list kept with the pin; the parity suite (AC-8) |
| Penpot changes fast (the exporter's WASM path was moved days before this SRS) | Breakage on upgrade | Pin one commit (FR-2.1); upgrades are deliberate (NFR-5) |
| Plugin API version: the plugin targets `@penpot/plugin-types` 1.7; the engine is whatever the pin is | Scripts that work in the plugin fail headless or the other way round | S-1 checks the API version at the pin; FR-3.4 parity tests |
| Build tools: Emscripten, Rust, the Clojure CLI and the JVM are needed to build the engine | Slow, fragile builds | Build in CI only; ship built artefacts (FR-7.4) |
| A caller with shell access can edit the design folder or `penpot-wizard.json` directly | Guardrails apply only to changes made through the harness | Documented. FR-6.7 catches outside edits before a save. Recommend Claude Code permission rules that deny direct writes to design folders and `penpot-wizard.json` |
| Git merges of per-shape files can make a design that parses but is broken | Invalid design after a merge | `validate` (FR-1.7), run by the harness on open and save, usable as a pre-commit hook and in CI |
| Large media in plain git | Repo growth | D-4 accepts it; LFS stays possible (FR-1.8) |
| Fonts | Wrong text layout in renders | FR-2.4, FR-2.5 |

## 8. Decisions

| ID | Decision | By, date |
|---|---|---|
| D-1 | Both kinds of tool: low-level tools and a high-level `design-task` | Product owner, 2026-12-21 |
| D-2 | Exposed as an MCP server and a CLI, over the same core | Product owner, 2026-12-21 |
| D-3 | One core, two hosts: the plugin and the headless harness share code mode, guardrails, linter, skills and agents | Product owner, 2026-12-21 |
| D-4 | Media in plain git; the harness only writes files and never commits; the user or the calling agent commits | Product owner, 2026-12-21 |
| D-5 | Guardrails are the most important part of this SRS | Product owner, 2026-12-21 |
| D-6 | The design folder sits where the user says; by default next to the SRS. The harness code lives in this repo | Product owner, 2026-12-21 |

### 8.1 Spikes (P0)

| ID | Question | How |
|---|---|---|
| S-1 | Does Penpot's Plugin API run in Node on a file loaded from JSON, and which browser globals does it need? | Build `frontend` target `test` at the pin; load a sample file with `setup-store`; run five representative plugin scripts (create board, flex layout, text, component instance, tokens) |
| S-2 | Can render-wasm render shapes from an in-memory objects map with no backend? | Replace `fetch-objects` in `exporter/src/app/wasm/render.cljs` with a local map; render a board with text and an image |
| S-3 | Is binfile v3 output deterministic, and does unzip, load, save, zip import into Penpot unchanged? | Export three real files from Penpot; round-trip; compare bytes and import |
| S-4 | Can `src/plugin/plugin.js` run in a Node `vm` context with the engine's `penpot` and a fake `penpot.ui`? | Run the existing code-mode test scripts against it |

### 8.2 Open questions

- **Q-1** Package layout: a `packages/harness` workspace in this repo, or a separate npm package built from it?
- **Q-2** Default config file name and place: `penpot-wizard.json` at the repo root, or under `.gluecharm/`?
- **Q-3** Allow-ahead list for destructive actions (FR-6.3): keep it, or require a prompt every time?
- **Q-4** `saveGate` default (FR-6.8): `"off"` or `"warnings"`?
- **Q-5** Which Penpot commit or release to pin first.

## 9. Acceptance criteria

| ID | Criterion | Covers |
|---|---|---|
| AC-1 | In CI, with no network after install, the engine opens a sample design folder and runs a script that creates a board with flex layout and text | FR-2.1 to FR-2.3 |
| AC-2 | A render of a reference board matches its golden PNG within 0.5 % of pixels; a board with an `svg-raw` shape renders with the shape listed as left out | FR-2.5, FR-4.5 |
| AC-3 | For three real files exported from Penpot: unpack, open, save with no change writes no file; pack, import into Penpot, export, unpack gives the same bytes | FR-1.3, FR-1.5, FR-1.6 |
| AC-4 | A script that changes one shape's fill makes a save that writes exactly that shape's file | FR-1.4 |
| AC-5 | `validate` reports each of: missing parent, cycle, missing component, missing media, bad JSON, with the file path | FR-1.7 |
| AC-6 | Running the same save on Linux, macOS and Windows gives identical files | FR-1.5, NFR-3 |
| AC-7 | `npm run test:all` passes and `check:plugin` limits hold after the core split | FR-3.1, FR-3.2, FR-8 |
| AC-8 | Parity suite: 30 scripts from the code-mode tests give the same changes and results in the plugin host (fake Penpot) and the headless host | FR-3.4 |
| AC-9 | Every SRS-3 sandbox escape and limit test also passes against the headless host | FR-6.1 |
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

## 10. Formal verification

Model: [`specs/quint/srs22_design_harness.qnt`](../../../specs/quint/srs22_design_harness.qnt) (Quint 0.33.1).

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
- FR-2 (engine), FR-3 (core split, parity), FR-4.3, FR-4.5, FR-4.6, FR-4.7, FR-4.10 to FR-4.12, FR-5 (agents), FR-7 (MCP and CLI): integration tests (AC-1, AC-2, AC-7, AC-8, AC-17 to AC-19).
- FR-6.1 sandbox internals (deny-list, frozen built-ins, call and time caps): covered by the SRS-3 models and tests, re-run against the headless host (AC-9). This model has only the shape cap, at CAP = 1.
- FR-6.5 atomicity under a crash: a save is one step in the model. Fault-injection test (AC-12).
- FR-6.6 stale-lock takeover, FR-6.8 linter, FR-6.9 budgets, FR-6.10 keys, FR-6.11 untrusted content, FR-6.12 audit log: unit tests (AC-13, AC-15, AC-16).
- FR-6.3 one-time approval: in the model an approval is used up by the script that uses it, but approvals from a TTY or an MCP elicitation are not modelled (the user's `approve` action stands for both).
- NFR-1 to NFR-5: not formalised (performance, memory, platforms, licence, upgrades).

### 10.3 Checks (run from the repo root, 2026-12-21)

The Rust evaluator could not be downloaded in the session that ran these checks (GitHub release fetch forbidden), so all runs use `--backend=typescript`; the script `npm run test:formal:srs22` does too.

| Check | Command | Bounds | Result |
|---|---|---|---|
| Typecheck | `quint typecheck specs/quint/srs22_design_harness.qnt` | none | Pass |
| Simulation | `quint run specs/quint/srs22_design_harness.qnt --backend=typescript --invariant=all_inv --max-samples=5000 --max-steps=25` (also `npm run test:formal:srs22`) | 5000 traces, 25 steps, 3 shapes, 27 designs, 2 sessions, at most 4 writes to disk per trace | No violation (37 s) |
| Witnesses | `quint run ... --backend=typescript --invariant=<w> --max-samples=20000 --max-steps=25` for `w_conflictRefused`, `w_invalidRefused`, `w_capRefused`, `w_approvalRefused`, `w_pathRefused`, `w_savedAfterExt`, `w_approvedRemoval` | as shown | Each is violated, so each state is reachable: a save refused for a conflict, for an invalid design; a script refused over the cap, for a missing approval; a path refused; a save after an outside change; an approved removal applied |
| Non-vacuity (mutants) | `sed -E "s/val G_x( *)= true/val G_x\1= false/"` into a scratch copy, then `quint run <copy> --backend=typescript --invariant=<inv> --max-samples=5000 --max-steps=25` | as above | Every guard in §10.1, when removed, violates its invariant (8 of 8) |
| Apalache | `quint verify ...` | not run | Not run: Apalache could not be downloaded in this session. To do before "For review" is lifted |

A passing bounded check is evidence, not proof. The bounds are those in the table: 5000 random traces of 25 steps, 3 shapes with 3 values each, 2 sessions, a cap of 1 created shape per script, at most 4 writes to disk per trace.

## 11. Implementation notes

To be filled in as the parts are built, with the four-role pattern of CLAUDE.md (orchestrator, planner, coder, reviewer), one part at a time, on a feature branch.
