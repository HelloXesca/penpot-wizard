# SRS-13: A README that sells the plugin and works

**Document ID:** SRS-13
**Title:** Rewrite the plugin's `README.md` so it shows the plugin before it explains it, every link and command in it works, and developer material moves to `CONTRIBUTING.md`
**Version:** 0.2 (implemented 2026-12-19)
**Status:** Implemented, not committed or pushed. D-1 to D-5 decided (product owner, 2026-12-19: take the proposals). FR-18.1 to FR-18.3 applied on GitHub. Open: FR-18.4 (social preview, by hand), V-1 (half done), V-2 (V-3 passed on 2026-12-30), the demo GIF (D-4)
**Last updated:** 2026-12-19
**Repositories:** plugin `penpot-wizard` (this repo: `README.md`, new `CONTRIBUTING.md`, `.github/assets/readme/`, `scripts/checkReadme.js`, GitHub repo settings). Images are copied from the website repo `penpot-ai-wizard` (read only).

### Changes from version 0.1 (implementation)
- D-1 to D-5 decided as proposed (§8).
- FR-3.1, FR-10: the section is "Privacy and security", not "Privacy". It keeps the seven security points the old README had (approvals, analytics, links, stop), which are about security as much as privacy.
- FR-17.4 added: the README copies of the nine feature SVGs get a rounded `#f3f5f1` background (the website's `--bg-alt`). The originals are transparent with dark green strokes, which almost disappear on GitHub's dark theme.
- §10: `CONTRIBUTING.md` also links `README.md` and `CLAUDE.md`; the model lists them.
- FR-4.2 (after review of PR #15): the first version showed only "AI Wizard for", because the website's header adds the Penpot logo as a separate image. The README now adds it too, with a light copy for the dark theme; the model lists both (21 paths, was 17).

## 1. Purpose

The README is the first thing people see on GitHub. Its feature list is current (SRS-11 FR-8, commit `ca80e91`), but the rest of the page is out of date, partly wrong, and has no images:

- **All 8 links to guides are dead.** The README links `docs/ARCHITECTURE.md`, `AGENTS_GUIDE.md`, `EXTENDING_TOOLS.md`, `CREATING_RAGS.md`, `PLUGIN_COMMUNICATION.md`, `SHAPE_REFERENCE.md`, `PATH_COMMANDS_GUIDE.md` and `DEVELOPMENT.md`. `docs/` only holds a `README.md` that says "Work in progress".
- **Setup instructions are wrong.** "Node.js 18 or higher" (Vite 7 needs `^20.19.0 || >=22.12.0`; the uncommitted `package.json` declares `engines.node >=22.12.0`). `git clone <repository-url>` is a placeholder. "Install from file, select the `dist` folder" does not match how Penpot loads plugins: the Plugins dialog takes a manifest URL (the website's install page, `penpot-ai-wizard/app/install/page.jsx`, says "paste this manifest URL").
- **It points to files that do not exist.** "Please read the contribution guidelines": there is no `CONTRIBUTING.md`.
- **It uses internal language.** "(SRS-6)", `.gluecharm/docs/srs/srs-8.md`: outside readers cannot open or understand these.
- **It uses three names.** README "Penpot Wizard"; manifest and website "AI Wizard for Penpot" (20 uses on the site); GitHub description "AI-powered browser agent for Penpot design automation".
- **It has no image.** No logo, no screenshot, no demo. The website has a wordmark, nine feature illustrations, four gallery designs and an OG card that the README could use.
- **Users and developers are mixed together.** Five of the seven troubleshooting rows are for developers ("Verify tool ID in agent's `toolIds`").
- **The repo settings don't match.** The homepage URL is `penpot-wizard.vercel.app` (the plugin host, not the website); there are no topics, no social preview image and no release, and `version` is `0.0.0`.

This SRS specifies a new README, a `CONTRIBUTING.md`, a check script, and the GitHub repo settings. It changes no plugin code.

## 2. Current state (2026-12-19, `main` at `ca80e91` plus uncommitted work)

| Item | Today |
|---|---|
| `README.md` | 190 lines, 0 images, 8 dead relative links, 13 top-level sections, install steps after the architecture section's position in the table of contents |
| `docs/` | `README.md` only ("Work in progress") |
| `CONTRIBUTING.md`, `.github/` | Do not exist |
| `LICENSE` | MIT, exists |
| Website assets (`penpot-ai-wizard/public/img/`) | `wordmark/wordmark-aiwizard-for.svg` (dark ink, for light backgrounds) and `-light.svg` (for dark backgrounds), outlined paths, no fonts; 9 `illustrations/feature-*.svg` (2.3 to 3.2 KB; `export`, `levels`, `skills` contain `<text>` with DM Sans / JetBrains Mono and system fallbacks); `designs/` 4 JPEGs (68 to 92 KB) with captions in `components/Gallery.jsx`; `og-card.png` 1200 × 630, 108 KB |
| Screenshot of the plugin's chat in Penpot | None. `penpot-image*.jpeg` are wireframes, not the plugin UI |
| GitHub repo | Description "AI-powered browser agent for Penpot design automation", homepage `https://penpot-wizard.vercel.app`, no topics, no release, 8 stars |

## 3. Scope

### 3.1 In scope
- `README.md`: full rewrite to the structure of FR-3.
- `CONTRIBUTING.md`: new; the developer material from the README, the developer troubleshooting rows, and (D-1) either links to the guides or their essentials inline.
- `.github/assets/readme/`: images copied from the website repo (FR-17).
- `scripts/checkReadme.js` and `npm run check:readme` (FR-16), added to `test:all`.
- GitHub repo settings: description, homepage, topics, social preview (FR-18).
- `docs/README.md`: replaced or removed (D-1).

### 3.2 Out of scope
- Plugin code, the website, the plugin's `manifest.json`.
- A GitHub Actions workflow and a release. Both are worth doing but are separate changes. This SRS only says what the README does while they don't exist (FR-4.3) and when they do.
- Recording the demo GIF: needs a person with Penpot (D-4). This SRS specifies the GIF and a fallback.
- Translations, a changelog, a roadmap.
- The website's install page repeats the "load from your local `dist` folder" wording (§1); fixing it is a follow-up in the website repo.

## 4. Audience and voice

- **Primary reader:** a designer or design-tool enthusiast who found the repo on GitHub and wants to know in 10 seconds what it does and in 60 seconds how to try it.
- **Secondary reader:** a developer who wants to run, change or extend it. They read below the fold or go to `CONTRIBUTING.md`.
- Copy follows the `copywriting`, `copy-editing` and `ux-writing` skills: plain English, short sentences, every claim supported by shipped code. Reuse website copy that is already approved (SRS-11) instead of writing new marketing lines.

## 5. Functional requirements

### FR-1: Correctness
- **FR-1.1** Every relative link and image in `README.md` and `CONTRIBUTING.md` resolves to a file in the repo (§10 `readme_links_resolve`, `contributing_links_resolve`; FR-16 checks the real files).
- **FR-1.2** The Node requirement equals `engines.node` in `package.json` (today `>=22.12.0`, so "Node.js 22.12 or later"). If `engines` is removed before implementation, use Vite's range `^20.19.0 || >=22.12.0`.
- **FR-1.3** The clone command uses `https://github.com/HelloXesca/penpot-wizard.git`.
- **FR-1.4** Local install: run `npm run dev:penpot`, then in Penpot open the Plugins dialog and paste `http://localhost:5174/manifest.json`. Confirm by V-1 before publishing; if V-1 shows another URL or flow, use what V-1 shows.
- **FR-1.5** Every `npm run` script named in the README or `CONTRIBUTING.md` exists in `package.json`.
- **FR-1.6** No SRS IDs, no `.gluecharm` paths, no references to internal tooling in `README.md`. `CONTRIBUTING.md` may say that requirements live in `.gluecharm/docs/srs/` once, in its "How we work" part.
- **FR-1.7** FR-6 of SRS-11 (honesty) applies: nothing blocked or planned, no "coming soon".

### FR-2: One name
- **FR-2.1** The product is called **AI Wizard for Penpot** in the README title, `CONTRIBUTING.md`, and the GitHub description, as in the manifest and on the website (§10 `name_consistent`). The repo and package keep the name `penpot-wizard`.
- **FR-2.2** After first use, "the wizard" or "the plugin" are fine as short forms.

### FR-3: Structure
- **FR-3.1** Top-level sections, in this order: Hero, Demo, Install, Features, Gallery, How it works, Privacy and security, How we test it, FAQ, Troubleshooting, Run it locally, Contributing, Credits, License (§10 `readmeOrder`, `all_sections_present`, `no_duplicate_sections`).
- **FR-3.2** Sections for users come first, then sections for contributors, then credits and license (§10 `audience_blocks`).
- **FR-3.3** At most 14 top-level (`##`) sections. No manual table of contents: GitHub generates one from the headings (the "Outline" button). Hero and Demo have no `##` heading.
- **FR-3.4** Install is within the first three sections, before Features (§10 `install_early`, `install_before_features`).

### FR-4: Hero
- **FR-4.1** First on the page, centered: the wordmark, the tagline, the badges, a link row.
- **FR-4.2** The logo is the wordmark "AI Wizard for" followed by the Penpot logo, as in the website header (`SiteChrome.jsx`). The wordmark uses `<picture>` with `<source media="(prefers-color-scheme: dark)" srcset="…/wordmark-aiwizard-for-light.svg">` and `<img src="…/wordmark-aiwizard-for.svg" alt="AI Wizard for Penpot" width="360">`, so it is readable in GitHub's light and dark themes. The Penpot logo (`penpot-logo.svg`, navy `#151035`) does the same with `penpot-logo-light.svg`, a copy recoloured `#fff6e8` like the light wordmark. Heights 48 and 74 px keep the website's 22 : 34 ratio (§10 `both_themes`).
- **FR-4.3** Badges are static shields.io badges: License MIT, Penpot plugin, Bring your own key, OpenAI · OpenRouter. A "tests" badge only when a GitHub Actions workflow exists; a version badge only when a release exists. No badge may show "unknown" or "failing" because its source is missing (§10 `badges_honest`, `badges_today`).
- **FR-4.4** Tagline: the website hero title, "Prompt in. Editable Penpot design out.", plus one sentence of at most 25 words saying it is an AI chat plugin for Penpot that builds screens and design systems with your own OpenAI or OpenRouter key.
- **FR-4.5** Link row: **Install** (anchor to FR-6), **Website** (`https://aipenpotwizard.app/`), **Report a bug** (the repo's new-issue URL).

### FR-5: Demo
- **FR-5.1** When D-4 delivers a GIF: `demo.gif` at most 20 s, at most 5 MB, at least 1200 px wide, showing a prompt typed in the chat, the design appearing on the Penpot canvas, and the preview in the chat. Alt text describes those three steps.
- **FR-5.2** Until then: `og-card.png`, linked to the website. The README never shows an empty slot or a "demo coming soon" line (§10 `demo_slot_filled`; FR-1.7).

### FR-6: Install (hosted)
- **FR-6.1** Three numbered steps: open Penpot's Plugins dialog; paste `https://penpot-wizard.vercel.app/manifest.json` (in a code block, so GitHub shows a copy button) and allow the permissions; open the plugin and paste your OpenAI or OpenRouter key.
- **FR-6.2** One line on cost: you pay your provider; higher levels and images cost more; Low is the default (keeps SRS-11 FR-8.2).
- **FR-6.3** Link to `https://aipenpotwizard.app/install` for screenshots and the permission list. The permission list is not repeated in the README, so it cannot drift from the manifest.

### FR-7: Features
- **FR-7.1** The nine website cards, same names and order as `penpot-ai-wizard/app/page.jsx` (keeps SRS-11 FR-8.1; §10 `features_match_website`, `grid_complete`).
- **FR-7.2** An HTML table with 2 columns (5 rows; the last row has one card) (§10 `grid_two_columns`). Each cell: the card's illustration at `width="240"`, a bold heading of at most 5 words, and one sentence of at most 25 words.
- **FR-7.3** Each illustration is the card's file from `.github/assets/readme/` (§10 `every_card_has_art`), with `alt=""` because the heading says the same.

### FR-8: Gallery
- **FR-8.1** The four website designs (`nova-bank`, `wanderly`, `pulse`, `orbit`), in a 2 × 2 table, each with its caption and alt text from `Gallery.jsx`.
- **FR-8.2** Heading "Made with AI Wizard for Penpot". The website already states these were designed by the wizard; the README uses the same claim, no stronger.

### FR-9: How it works
- **FR-9.1** A Mermaid `flowchart` (GitHub renders it natively): You → chat UI (iframe) → director agent → specialist agents (Designer, Drawer, Illustrator, Modifier, Component Builder, Prototyper, Planner) → tools or a sandboxed script → plugin (`postMessage`) → Penpot canvas; a review arrow (preview and layout check) back to the agent; the model provider (OpenAI or OpenRouter) called from your browser with your key.
- **FR-9.2** At most 4 sentences under the diagram. The agent names come from `src/assets/agents/` at implementation time.

### FR-10: Privacy
- **FR-10.1** A GitHub `> [!NOTE]` callout: your key stays in your browser; requests, design data, previews, comments the agents read and image prompts go straight to the provider you chose; there is no AI Wizard server in between. Same facts as the website privacy card (SRS-11 FR-2.5).

### FR-11: How we test it
- **FR-11.1** At most 5 bullets: unit and integration tests (count), formal models (Quint and Lean 4, count, the command `npm run test:formal`), the QuickJS sandbox for agent scripts and its security tests, each change is one undo step plus an automatic version before big changes.
- **FR-11.2** Counts are measured at implementation and written rounded down with "+" (for example "2,200+ tests"), so they stay true as they grow. The measuring commands go in the commit message (as SRS-11 FR-3.4): `npx vitest run`, `ls specs/quint/*.qnt | wc -l`, `ls -d specs/lean/*/ | wc -l`.

### FR-12: FAQ
- **FR-12.1** Collapsible `<details>` items, each answer at most 3 sentences: What does it cost? Which models can I use? Where does my design data go? Can I undo what it does? Can I teach it my team's rules (skills)?
- **FR-12.2** "Does it work with self-hosted Penpot?" is included only if V-2 answers it; otherwise left out, not guessed.

### FR-13: Developer material
- **FR-13.1** "Run it locally" in the README: prerequisites (FR-1.2), clone (FR-1.3), `npm install`, `npm run dev:penpot`, load (FR-1.4). At most 10 lines plus code blocks.
- **FR-13.2** "Contributing" in the README: two sentences and a link to `CONTRIBUTING.md`.
- **FR-13.3** `CONTRIBUTING.md` holds: project structure, the architecture (the FR-9 diagram may be repeated), extending agents, tools, skills, RAG databases and plugin messages (today's README text, without SRS IDs in running text), the developer troubleshooting rows (FR-14.2), the commands (`test`, `lint`, `test:all`, `test:formal`), and how requirements are written (SRS plus formal model, per `CLAUDE.md`). Guides under `docs/` are linked only from here, and only if they exist (D-1; §10 `guides_not_in_readme`).
- **FR-13.4** `docs/README.md` ("Work in progress") is deleted, or becomes an index of written guides (D-1).

### FR-14: Troubleshooting
- **FR-14.1** README rows are the ones a user can fix: request fails, no file after download, streaming stops, and a new row for Penpot asking to update the plugin's permissions (choose Allow; Cancel means the plugin does not open; SRS-10 FR-15.2) (§10 `readme_rows_for_users`).
- **FR-14.2** The other rows (tool not available, RAG returns nothing, path drawing error, plugin not loading after a build) move to `CONTRIBUTING.md` (§10 `contributing_rows_for_devs`).
- **FR-14.3** No row is lost, and none appears in both places (§10 `rows_partitioned`).

### FR-15: Credits and license
- **FR-15.1** Credits: a link to the team page `https://aipenpotwizard.app/authors`; credit to `orama-persistence-generator` (by axelseis) for the RAG databases, and to Penpot. No names or photos copied into the README (the website page is where the team chose to show them).
- **FR-15.2** License last: "MIT", linking `LICENSE` (§10 `license_last`).

### FR-16: Check script
- **FR-16.1** `scripts/checkReadme.js`, run by `npm run check:readme` and added to `test:all`, fails if:
  - a relative link or image in `README.md` or `CONTRIBUTING.md` does not resolve (FR-1.1);
  - an `npm run X` names a script missing from `package.json` (FR-1.5);
  - the `##` headings are not the FR-3.1 list, in order;
  - a deny-list phrase appears in `README.md`: `<repository-url>`, `Node.js 18`, `Install from file`, `contribution guidelines`, `SRS-`, `.gluecharm`, `coming soon`, `Penpot Wizard` (the old name);
  - a badge URL contains `/actions/` or `/workflows/` while `.github/workflows/` has no file, or `/release` while there is no tag (FR-4.3);
  - an image under `.github/assets/readme/` is over its budget (FR-17.2);
  - the stated Node version differs from `engines.node` (FR-1.2).
- **FR-16.2** The script runs with Node only (no new dependency) and finishes in under 1 s.
- **FR-16.3** It has a test that shows each failure above on a broken fixture.

### FR-17: Images
- **FR-17.1** Copy into `.github/assets/readme/`: the two `wordmark-aiwizard-for*.svg`, `penpot-logo.svg` and its light copy (FR-4.2), the 9 `feature-*.svg`, the 4 `designs/*.jpg`, `og-card.png`, and later `demo.gif`. Copies, not links to the website, so the README does not break when the site changes (D-3).
- **FR-17.2** Budgets: each SVG ≤ 20 KB, each JPEG/PNG ≤ 200 KB, `demo.gif` ≤ 5 MB; all static images together ≤ 600 KB.
- **FR-17.3** The three SVGs with `<text>` (`export`, `levels`, `skills`) are checked in GitHub light and dark themes (V-3). If the fallback font breaks the layout, convert the text to paths in the copy.
- **FR-17.4** The README copies of the feature SVGs have a background card (`<rect width="480" height="320" rx="16" fill="#f3f5f1"/>`), so the dark strokes stay visible in GitHub's dark theme.

### FR-18: GitHub repo settings
- **FR-18.1** Description: "AI chat plugin for Penpot: builds editable screens, components and design systems with your own OpenAI or OpenRouter key." (≤ 120 characters; final wording by the `copywriting` skill).
- **FR-18.2** Homepage: `https://aipenpotwizard.app/`.
- **FR-18.3** Topics: `penpot`, `penpot-plugin`, `ai`, `design-tools`, `design-systems`, `llm`, `ai-agents`, `openai`, `openrouter`, `figma-alternative`.
- **FR-18.4** Social preview: `og-card.png` (uploaded by hand in Settings > General; there is no API for it).
- **FR-18.5** FR-18.1 to FR-18.3 by `gh repo edit` after the product owner approves the text. They are public, so they are not changed before approval.

## 6. Non-functional requirements
- **NFR-1** Renders correctly on github.com in light and dark themes, at desktop width and in GitHub's mobile view (V-3).
- **NFR-2** Accessibility: every informative image has alt text; decorative images `alt=""`; headings do not skip levels; no information only in color.
- **NFR-3** The README is at most 220 lines of Markdown (today 190) with the developer material moved out.
- **NFR-4** Copy passes the `copy-editing` skill's AI-tell check.
- **NFR-5** No new runtime or dev dependency.

## 7. Constraints and risks
- **R-1** Numbers go stale. FR-11.2 rounds down with "+".
- **R-2** The feature list must stay equal to the website cards (SRS-11 FR-8.1). A website card change needs a README change; §10 states the rule, FR-16 does not check it across repos.
- **R-3** The Lean model is a transcription of the plan (sections, links, rows, cards). The real files are checked by FR-16, not by the model.
- **R-4** The repo is public. Settings changes (FR-18) and the README push are visible right away; they wait for approval (FR-18.5).
- **R-5** If V-1 fails (the local manifest URL does not work), FR-1.4 needs a different flow, and the website's install page needs the same fix.

## 8. Open questions and decisions

| ID | Question | Proposal |
|---|---|---|
| D-1 | The 8 missing guides: write them, or drop the links? | **Decided 2026-12-19:** drop the links now and put the essentials in `CONTRIBUTING.md` (today's README text is enough). Delete `docs/README.md`. Write guides later, one at a time, when someone needs them. The model holds either way |
| D-2 | Product name in the README | **Decided:** "AI Wizard for Penpot", as manifest and website (FR-2) |
| D-3 | Copy images into this repo, or hot-link the website? | **Decided:** copy (FR-17.1): about 600 KB, and the README stays correct if the site changes |
| D-4 | Who records the demo GIF, and when? | **Decided:** a person, on the hosted plugin, with a short brief (for example "a login screen for a bakery app"). Until then, FR-5.2 fallback |
| D-5 | Add CI and a v1.0 release now? | **Decided:** separate change. Then add the tests and version badges (FR-4.3 allows them automatically) |

## 8.1 Verifications (need a person or the live service)

| ID | What | How |
|---|---|---|
| V-1 | Local install flow of FR-1.4 | `npm run dev:penpot`, then paste `http://localhost:5174/manifest.json` in Penpot's Plugins dialog; the plugin opens |
| V-2 | Does the hosted plugin work on a self-hosted Penpot? | Try on a self-hosted instance, or ask the Penpot team. Only then add the FAQ item (FR-12.2) |
| V-3 | Rendering | Push to a branch, open the README on github.com in light and dark themes and on a phone; check the wordmark, the 3 text SVGs, the tables, the Mermaid diagram, the NOTE callout |

## 9. Acceptance criteria

| ID | Criterion | Check |
|---|---|---|
| AC-1 | No dead relative link or image; all `npm run` scripts exist | `npm run check:readme` |
| AC-2 | Sections in FR-3.1 order; no deny-list phrase | `npm run check:readme` |
| AC-3 | Badges honest; image budgets met; Node version matches `engines` | `npm run check:readme` |
| AC-4 | `check:readme` fails on each broken fixture | its test (FR-16.3) |
| AC-5 | Feature grid has the 9 website cards in website order | Review against `penpot-ai-wizard/app/page.jsx` |
| AC-6 | Renders in light and dark themes and on mobile | V-3, screenshots in the PR |
| AC-7 | Local install steps work | V-1 |
| AC-8 | Copy passes `copy-editing`; claims match shipped features | Review |
| AC-9 | Repo description, homepage, topics and social preview set | `gh repo view HelloXesca/penpot-wizard --json description,homepageUrl,repositoryTopics`; social preview by eye |
| AC-10 | `npm run test:formal:srs13` passes | §10.3 |

## 10. Formal verification

Model: [`specs/lean/srs13`](../../../specs/lean/srs13) (Lean 4 v4.37.1, no Mathlib). A finite model of the plan: the README's sections and their audience (`Srs13/Layout.lean`); every relative link and image of the README and `CONTRIBUTING.md`, the repo files that exist before and after, and the badges with their sources (`Srs13/Links.lean`); the website cards and the README grid, the troubleshooting rows, and the product name in each place (`Srs13/Content.lean`). The open decisions D-1 (guides written or not), D-4 (GIF recorded or not) and D-5 (CI and release or not) are Boolean parameters, and the theorems are proved for every value, so they hold however those decisions go. All theorems are proved by `decide` or `rfl` over finite types: each one checks every case, not a sample.

### 10.1 Requirements covered

| Requirement | Theorem |
|---|---|
| §1 (the bug: today's README links files that do not exist) | `old_readme_had_dead_links`, `old_readme_all_links_dead` |
| FR-1.1, AC-1 (links and images resolve, for every D-1 and D-4 outcome) | `readme_links_resolve`, `contributing_links_resolve` |
| FR-1.6 (no internal SRS link) | `no_internal_links` |
| FR-2.1 (one name) | `name_consistent`; `name_was_inconsistent` shows the old state |
| FR-3.1 (all sections, once, in order) | `all_sections_present`, `required_complete`, `no_duplicate_sections` |
| FR-3.2 (users, then contributors, then credits and license) | `audience_blocks` |
| FR-3.3 (at most 14 sections) | `short_toc` |
| FR-3.4, FR-6 (install early, before features) | `install_early`, `install_before_features` |
| FR-4.1 (hero first) | `hero_first` |
| FR-4.2 (light and dark wordmarks) | `both_themes` |
| FR-4.3 (no badge without a source, for every D-5 outcome) | `badges_honest`, `badges_today` |
| FR-5.2 (always a picture, never a placeholder) | `demo_slot_filled` |
| FR-7.1 (same cards, same order as the website) | `features_match_website`, `grid_complete` |
| FR-7.2 (2 columns) | `grid_two_columns` |
| FR-7.3, FR-17.1 (each card's picture is a copied file) | `every_card_has_art` |
| FR-13.3 (guides linked only from CONTRIBUTING) | `guides_not_in_readme` |
| FR-14.1 to FR-14.3 (troubleshooting split, nothing lost) | `readme_rows_for_users`, `contributing_rows_for_devs`, `rows_partitioned`, `allRows_complete` |
| FR-15.2 (license last) | `license_last` |

### 10.2 Not covered (not formalised)
- Copy, tone and visual layout: FR-4.4, FR-5.1, FR-6.1 to FR-6.3 wording, FR-7.2 wording limits, FR-8, FR-9, FR-10, FR-11, FR-12, FR-15.1, NFR-1, NFR-2, NFR-4. Checked by review, the `copy-editing` skill and V-3.
- That the real files match the model: FR-16 (`check:readme`) checks links, headings, deny-list, badges, budgets and the Node version in the real files (AC-1 to AC-4). The model's card order and file list are transcribed by hand on 2026-12-19 (R-2, R-3).
- FR-1.2 to FR-1.5 (Node version, clone URL, local flow, script names): facts about files and Penpot; FR-16 and V-1.
- FR-17.2 (byte budgets), NFR-3, NFR-5: measured by FR-16 and review.
- FR-18 (GitHub settings): AC-9.
- Whether Penpot loads the plugin from the local URL, and self-hosted support: V-1, V-2.

### 10.3 Checks (run from the repo root, 2026-12-19, on the version 0.1 model)

```
npm run test:formal:srs13      # = cd specs/lean/srs13 && lake build
```

Result: `Build completed successfully (11 jobs).` Bounds: none needed; every type is finite (14 sections, 21 paths, 6 badges, 9 cards, 8 rows, 5 places, and the Boolean decision parameters), and every theorem is decided over all values. This proves properties of the plan as modelled, not of the README file.

Mutation check (to show the theorems can fail), each on a scratch copy of the model; every mutant made the build fail:

| Mutant | Theorem(s) that failed |
|---|---|
| M1: Troubleshooting moved after Run it locally | `install_before_features` (list shape), `audience_blocks` |
| M2: README links `docs/ARCHITECTURE.md` | `readme_links_resolve`, `guides_not_in_readme` |
| M3: "path drawing error" row added to the README | `readme_rows_for_users`, `rows_partitioned` |
| M4: tests badge always shown | `badges_honest`, `badges_today` |
| M5: README always shows `demo.gif` | `readme_links_resolve` |
| M6: first two cards swapped | `features_match_website` |
| M7: Install moved after Gallery | `install_early`, `install_before_features` |

`test:formal` in `package.json` now ends with `npm run test:formal:srs13`.

## 11. Implementation

Done on 2026-12-19, in the working tree (not committed).

| Where | What |
|---|---|
| `README.md` | Rewritten: 183 lines (was 190), 12 `##` sections in FR-3.1 order, hero with `<picture>` wordmark, 4 static badges, OG card as the demo fallback, 9-card grid, gallery, Mermaid diagram, NOTE callout, FAQ in `<details>`, 4 user troubleshooting rows |
| `CONTRIBUTING.md` | New, 116 lines: setup, commands, code layout, architecture (Mermaid), extending agents, tools, skills, RAG, messages, shapes and paths, 4 developer troubleshooting rows, how we work |
| `.github/assets/readme/` | 16 files copied from `penpot-ai-wizard/public/img/` (2 wordmarks, 9 feature SVGs with the FR-17.4 background, 4 gallery JPEGs, `og-card.png`); 462 KB before the backgrounds |
| `scripts/checkReadme.js`, `scripts/__tests__/checkReadme.test.js` | FR-16; `npm run check:readme`, added to `test:all` before `test:formal` |
| `docs/README.md` | Deleted (D-1); `docs/` no longer exists |
| `package.json` | `check:readme`, `test:formal:srs13`, both in their chains |

Numbers in "How we test it" (FR-11.2), measured on the working tree: `npx vitest run` gave "Tests 2276 passed | 73 expected fail | 10 skipped (2359)" before the new test file, so "2,200+"; `ls specs/quint/*.qnt | wc -l` gave 12 and `ls -d specs/lean/*/ | wc -l` gave 3, so "15 formal models".

### 11.1 Acceptance results

| AC | Result |
|---|---|
| AC-1, AC-2, AC-3 | Pass: `npm run check:readme` prints "README check passed." On today's old README it reported 20 problems (8 dead links, wrong sections, 7 deny-list phrases, Node version, missing CONTRIBUTING.md) |
| AC-4 | Pass: `npx vitest run scripts/__tests__/checkReadme.test.js`, 23 tests; each check fails on its broken fixture, and the badge test also passes when a workflow and a tag exist |
| AC-5 | Pass: the grid has the 9 cards of `penpot-ai-wizard/app/page.jsx`, same order; headings are the card titles, sentences shortened to at most 25 words |
| AC-6 | **Met (V-3, 2026-12-30,** `develop` on github.com): light and dark at 1280 px, and 390 px wide. The wordmark changes with the theme, the 3 SVGs with text are readable, 3 tables fit (324 px, nothing sticks out), the NOTE box is drawn. The Mermaid diagram is now in `CONTRIBUTING.md`: it is drawn in both themes, but it is wider than its frame (861 x 180 px), so only two of its boxes show until the reader moves it |
| AC-7 | Partly (V-1, 2026-12-30): `npm run dev:penpot` built and served `manifest.json`, `plugin.js`, `index.html` and the icon on port 5174 with status 200, open to design.penpot.app. Not run: installing it in Penpot, because the trial was only allowed to install the test build |
| AC-8 | Review: copy reused from the website where it exists; no claim beyond the old README and the website |
| AC-9 | Partly (2026-12-19, approved by the product owner): `gh repo edit` set the description (FR-18.1, shortened to 116 characters: "with your OpenAI or OpenRouter key"), the homepage and the 10 topics; `gh repo view` confirms all three. Social preview (FR-18.4): not done, needs a person in Settings > General |
| AC-10 | Pass: `npm run test:formal:srs13`, "Build completed successfully (11 jobs)", after the model update |

Also: `npx eslint . --quiet` passes.
