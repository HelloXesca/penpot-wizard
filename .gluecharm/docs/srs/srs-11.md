# SRS-11: Website update for the plugin changes of 2026-12-18 and 2026-12-19

**Document ID:** SRS-11
**Title:** Bring aipenpotwizard.app up to date with SRS-4 to SRS-10 by improving the sections it already has: features, how it works, under the hood, install
**Version:** 0.7 (implemented 2026-12-19)
**Status:** Implemented, not deployed. Website on branch `feat/srs-11-content` of `penpot-ai-wizard` (commit `5110986`); README in this repo. Plugin is live (AC-10 passes), so the website can be deployed. Open: a current permission screenshot to replace the old one (FR-4.2), D-4
**Last updated:** 2026-12-19
**Repositories:** plugin `penpot-wizard` (this repo, source of truth; its `README.md` is updated too, FR-8), website `penpot-ai-wizard` (where most of the change is made)

### Changes from version 0.6 (implementation)
- Website changes made as specified, on branch `feat/srs-11-content` (based on `chore/add-project-skills`, which holds the latest site). README updated (FR-8).
- D-6 answered: `penpot-ai-wizard-plugin-website.vercel.app` serves the same site, so the README links only `aipenpotwizard.app`. The README's `install.html` link returned 404 and is fixed.
- D-4 not decided: the site uses the fallback "20+" and "270+".
- Deviation from FR-3.1: `tech-architecture.svg` shows skills (Plugin UI, bundled box, file) but not downloads; the diagram has no free space for another flow. Downloads are in the text points and the alt text.
- FR-4.2 screenshot: the old permission screenshot was removed, then put back at the product owner's request (website commit after `5110986`). It still shows the old dialog; replacing it with Penpot's current dialog (9 permissions) needs a person.

### Changes from version 0.5
- Release order (FR-9, R-5, AC-10). On 2026-12-19 the hosted manifest (`https://penpot-wizard.vercel.app/manifest.json`) still had the 6 old permissions: SRS-10 and later are on local `main` only (8 commits not pushed). The website must not describe them before they are live.
- Commit `75c8b3e` renamed the "AI Settings" tab to "Models". FR-2.2 a, FR-4.1 and FR-8.2 now say "Settings > Models".

### Changes from version 0.4
- Product owner asked for the gaps found in review to be added:
  - FR-2.5: the privacy card and "Where everything runs" say what is sent to the model provider (board previews, comment text, image prompts) and who can read file skills.
  - FR-2.6: cost. Higher levels and image generation cost more, on the user's own key.
  - FR-2.7 and AC-8: at most 9 feature cards, checked at 375, 768 and 1280 px.
  - FR-8: the plugin's `README.md` is updated to match the site, and its links are fixed (D-6).
- The Lean model adds 2 capabilities (`providerData`, `levelCost`), a `readme` page with 3 sections, and 4 theorems. One of them (`readme_matches_features`) failed on the first build: cost was on the website card but missing from the README list. The table was fixed.

### Changes from version 0.3
- Product owner: anything blocked by a bug is not explained on the website. Not as a feature, not as a limitation and not as a known issue. New FR-6.4 makes this the rule for later changes too; D-2 follows it; FR-7.2 adds "known issue" and "Penpot bug" to the deny list.

### Changes from version 0.2
- D-5 decided by the product owner: no "coming soon" announcements of any kind. FR-6.1 forbids them and FR-7.2 adds "coming soon" and "soon" to the deny list.

### Changes from version 0.1
- D-1 decided by the product owner: no separate page and no "What's new" section. Every change goes into a section the site already has. Old FR-1 ("What's new") is replaced by FR-1 (hero and How it works). The nav does not change.
- The Lean model drops the `homeWhatsNew` section and its two theorems, and adds `review_in_how_it_works` and `hero_names_design_systems`.

---

## 1. Purpose

The website was last changed on 2026-12-18 (commit `4369720`, "richer How we check it section"). Since then the plugin has shipped six specified changes and several fixes (SRS-5, SRS-6, SRS-7, SRS-8, SRS-10, hybrid code mode, the Skills tab). The website mentions none of them, and some of what it says is now wrong:

- The install page lists the permissions the plugin needed before SRS-10. The plugin now also asks for `comment:read`, `comment:write` and `allow:downloads`. Every existing user sees Penpot's "Update this plugin" prompt, and **Cancel** means the plugin does not open at all (SRS-10 FR-15.2). SRS-10 FR-15.2 says "the website says why the plugin asks again". It does not.
- "Under the hood" says the Drawer is the agent that writes scripts. Since `203ff27` every agent can (hybrid mode).
- "How we check it" says 1,599 tests and 3 Quint models. Today there are 2,245 passing tests and 11 Quint models plus Lean 4 models.
- The site does not mention intelligence levels, skills, design review with previews, libraries and design systems, export, versions with automatic checkpoints, or comments, which are now the plugin's main differences from what the site describes.

This SRS specifies the website changes. It changes no plugin code.

## 2. Current state (website at `4369720`)

| Page / section | What it says | Problem |
|---|---|---|
| Home, hero | "draw native Penpot objects ... boards, text, shapes, components and tokens. Bring your own OpenAI or OpenRouter key." | Still true. Does not say the plugin now builds whole design systems and reviews its own work |
| Home, How it works | 4 steps: describe, agents write the code, a design appears, you refine | No review step (SRS-5 FR-5) |
| Home, What you get | 4 cards: agent team, whole screens in one pass, tokens and components, your key | No levels, skills, design review, library, export, versions, comments |
| Home, Under the hood: Where everything runs | UI iframe, plugin realm, provider calls, Orama search over 3 catalogs | No skills, no skill storage in the Penpot file, no downloads |
| Home, Under the hood: A small team | 2 directors, 7 capability agents, Zod tools | No delegation guards (SRS-6) |
| Home, Under the hood: Code mode | "the Drawer writes a short JavaScript program" | Wrong since `203ff27`: every agent has `run-script` (hybrid); the Drawer is code-only. No one-line script intent (SRS-5 FR-7), no checkpoint before `run-script` (SRS-10 FR-9.4) |
| Home, Under the hood: How we check it | 1,599 tests; 16 + 5 runs in Penpot; ~275 security checks; 3 Quint models. Chips: no Lean 4 | Numbers out of date; Lean 4 is used (SRS-5, SRS-11) |
| Install, step 5 | Permissions: "content, user profile, libraries and browser storage" | Missing comments and downloads |
| Install, step 6 | "add your OpenAI or OpenRouter API key in its settings" | Setup is now guided: pick a provider, one key, checked on entry (SRS-4) |
| Install, screenshot | `accept-permisions.png`: the old 4-permission dialog | Out of date |
| Install | Nothing for existing users | No word on the "Update this plugin" prompt |
| `layout.jsx`, JSON-LD | Description from the first version | Does not reflect design systems, review, export |

## 3. Plugin changes to explain

Each row is one **capability** in the formal model (§10). Status comes from the SRS named.

| Capability | Source | Status | User-facing summary |
|---|---|---|---|
| guidedSetup | SRS-4 | Shipped | Choose OpenAI or OpenRouter, paste one key, it is checked straight away, models are picked for you |
| drawerImages | SRS-5 FR-1, FR-2 | Shipped | The Drawer can generate images or place images from a URL into shapes |
| designReview | SRS-5 FR-3 to FR-5 | Shipped | Building agents check layer order, clipping and overlaps, then look at a rendered preview and fix what they see |
| previewInChat | SRS-5 FR-6 | Shipped | The chat shows the preview image the agent saw |
| scriptIntent | SRS-5 FR-7 | Shipped | Each script in the chat has a one-line description |
| delegationGuards | SRS-6 | Shipped | Agents cannot hand work to themselves or loop between each other |
| hybridCodeMode | SRS-3 §16.9 | Shipped | Every agent can write and run scripts; the Drawer works only in scripts |
| intelligenceLevels | SRS-7 | Shipped | Pick Ultra, High, Medium or Low per message; each level uses a model you can change in Settings |
| clearErrors | `92321a7` | Shipped | A failed request says why, not "could not reach the provider" |
| skills | SRS-8, `c7cae1b` | Shipped | Skills (Agent Skills format) teach agents your rules; 8 built in; a Skills tab in Settings |
| fileSkills | SRS-8 FR-5 | Shipped | Skills can be saved in this browser or in the Penpot file, so the whole team gets them; each person approves file skills |
| pages | SRS-10 FR-2 | Shipped | Agents list, create, rename, delete and open pages, and refuse to write to a page you are not on |
| libraryComponents | SRS-10 FR-3 | Shipped | Library colours, typographies, components and variant sets; place an instance with its variant and text set |
| designSystem | SRS-10 FR-4 | Shipped | Build a design system from a spec in one step, or extract one from an existing page and link the shapes to it |
| tokenThemes | SRS-10 FR-5 | Shipped | Token themes (for example light and dark) |
| prototyping | SRS-10 FR-7 | Shipped | Edit interactions and flows, overlays, open the prototype viewer |
| exportImages | SRS-10 FR-8.1 | Shipped (V-8 passed: PNG, SVG, PDF) | Export PNG, SVG or PDF (JPEG and WebP exist but their download is not checked); a file card with a Download button in the chat |
| generateCode | SRS-10 FR-8.3 | Shipped | Penpot's HTML or SVG and CSS for up to 10 shapes, with Copy and Download |
| versionsCheckpoint | SRS-10 FR-9 | Shipped | Save, list and restore versions; before the first destructive change of a turn the plugin saves a version, and keeps the last 10 |
| comments | SRS-10 FR-10 | Shipped | Read, add, reply to and resolve comments; pin one comment per layout issue; comment text is treated as data |
| newPermissions | SRS-10 FR-15 | Shipped | New permissions: comments and downloads |
| providerData | SRS-5 FR-1, FR-4; SRS-10 FR-10.7; SRS-8 FR-5 | Shipped | The provider now also receives board preview images, comment text from the file and image prompts. Skills saved in a file can be read by everyone who can open the file |
| levelCost | SRS-7, SRS-5 FR-1 | Shipped | Ultra and High use dearer models, and images cost extra. The user pays the provider directly |
| exportWholeFile | SRS-10 FR-8.2 | **Blocked** (Penpot bug, S-7) | Not on the site in any form (FR-6.4) |
| downloadSkills | SRS-9 | **Planned** | Must not be advertised |

Not listed because users do not see them: the turn state and tool gate (SRS-10), NFR-3 prompt size (accepted overrun, SRS-10 D-2), exact font matching (`695f1d2`, `e504910`), test-only changes.

## 4. Scope

### 4.1 In scope
- Home page, existing sections only: hero lead, "How it works", "What you get", "Under the hood", JSON-LD.
- Install page: setup step, permission list, permission screenshot, a notice for existing users.
- Site metadata (`layout.jsx` descriptions).
- New illustrations for new feature cards, in the site's existing style (`svg-creation`, `brand-character` skills).
- A content check script in the website repo (FR-7).
- The plugin's `README.md`: feature list, setup steps, extending section and links (FR-8).

### 4.2 Out of scope
- Plugin code. The plugin's own release notes. The guides under `docs/` in the plugin repo (they can be updated later; FR-8 only links them).
- New gallery designs.
- New pages, new sections and nav changes (D-1). A changelog.
- A redesign: changes reuse existing CSS classes and tokens (`site-structure`, `web-app-design` skills).
- Benchmarks or new measurements beyond re-counting what §2 lists as out of date.

## 5. Functional requirements

All copy follows the `copywriting` and `ux-writing` skills: plain English, short sentences, no claims the plugin does not support.

### FR-1: Hero and "How it works"
- **FR-1.1** The hero lead keeps its length (at most 2 sentences) and also says the wizard builds design systems: library colours, typographies, components and tokens. The title "Prompt in. Editable Penpot design out." stays.
- **FR-1.2** "How it works" keeps 4 steps. Step 3 ("A design appears") or step 4 adds that the agents check the result before they report: a layout check and a look at a preview, which you also see in the chat (SRS-5 FR-5, FR-6). `how-it-works.svg` changes only if the text no longer matches it.

### FR-2: "What you get" feature cards
- **FR-2.1** The grid keeps "A team of agents, one brief", "Whole screens in one pass" and "Your key, your browser". "Tokens and components, not loose shapes" becomes "A real design system" (FR-2.2 b).
- **FR-2.2** New or rewritten cards, one capability group each:
  - a. **Choose how smart, per message.** Ultra, High, Medium or Low from the message box; pick the model for each level in Settings > Models (SRS-7). Do not name model ids on the site (D-3).
  - b. **A real design system.** Library colours, typographies, components, variant sets and token themes, built from a description in one step or extracted from a page you already have (SRS-10 FR-3 to FR-5).
  - c. **It checks its own work.** After building, agents check layer order and clipping, look at a preview of the board and fix what they see. The chat shows you the preview they saw. They can also pin a comment on each layout issue (SRS-5, SRS-10 FR-10.6).
  - d. **Teach it your rules.** Skills in the open Agent Skills format: eight built in, your own in this browser, or saved in the Penpot file for the whole team (SRS-8).
  - e. **Safe to try.** Each tool call is one undo step. Before the first destructive change in a message, the plugin saves a version you can restore (SRS-10 FR-1.3, FR-9.4).
  - f. **Take it out of Penpot.** Export shapes as PNG, SVG or PDF, or get HTML and CSS, from the chat (SRS-10 FR-8.1, FR-8.3). Only formats whose download has been checked are named (D-2).
- **FR-2.3** The card for b or another card mentions pages, prototyping (interactions, flows, overlays) and images generated into shapes in one line each, so every shipped capability in §3 has a place (§10 `shipped_covered`).
- **FR-2.4** Each new card has an illustration in the existing feature-card style (480×320, `loading="lazy"`, `alt=""` because the heading says it). If an illustration is not ready, the card ships without one and the gap is recorded in §11.

- **FR-2.5** Privacy. "Your key, your browser" keeps its promise about the key and adds what leaves the browser. The text and design data the agents work with go to the provider you chose, and so do preview images of your boards (SRS-5 FR-4), comment text from the file when an agent reads comments (SRS-10 FR-10.2), and image prompts (SRS-5 FR-1). No AI Wizard server sits in between. Skills saved in a Penpot file can be read by everyone who can open that file (SRS-8 FR-5). "Where everything runs" (FR-3.1) says the same in its points, and the architecture alt text matches.
- **FR-2.6** Cost. Card a says that higher levels use more capable, more expensive models and that each message costs what your provider charges for the level you pick. Low is the default. The setup step on the install page (FR-4.1) says that images cost extra and that you pay your provider directly. No prices or model names on the site (D-3), because they change.
- **FR-2.7** The grid has at most 9 cards. It shows 3 columns at 1280 px, 2 at 768 px and 1 at 375 px, using the existing `features-grid` CSS with at most a change to its breakpoints. Card text is at most 2 sentences.

### FR-3: "Under the hood"
- **FR-3.1** *Where everything runs*: add that skills are read through a small read-only file system (`skill-glob`, `skill-read`, `skill-grep`), stored in the browser or in the Penpot file's shared plugin data, and that exports stay in the plugin UI (the model gets names and sizes, not bytes). Update `tech-architecture.svg` and its alt text to show skills and downloads.
- **FR-3.2** *A small team*: add one point on loop guards: an agent cannot send work to itself or to an agent already in its delegation chain, and handoffs cannot bounce between agents (SRS-6). Add that the Designer, ComponentBuilder and Drawer read the built-in skills when a task needs them.
- **FR-3.3** *Code mode*: replace "the Drawer writes a short JavaScript program" with: every agent can write a script and run it with `run-script`; the Drawer works only in scripts; each script shows a one-line summary in the chat; the first script of a message saves a checkpoint version. Keep the benchmark bullet unchanged (no new measurement, §4.2).
- **FR-3.4** *How we check it*: replace the numbers with values measured on the plugin's `main` on the day of the change, and record in the commit message the commands and results:
  - tests: `npx vitest run` ("Tests N passed"); 2,245 on 2026-12-19 at `e504910`;
  - formal models: `ls specs/quint/*.qnt | wc -l` and Lean projects under `specs/lean/`; 11 Quint models and 2 Lean projects (SRS-5, SRS-11) on 2026-12-19;
  - runs in a real Penpot and security checks: recount from the SRS §8 tables, or keep the current numbers and say "at least" (D-4).
  The stat cards, `tech-pipeline.svg`, `tech-quality.svg` and their alt texts use the same numbers. The "Quint" pipeline stage becomes "Quint and Lean 4"; the tech chips add "Lean 4".

### FR-4: Install page
- **FR-4.1** Step 6 (setup) follows SRS-4: open the plugin, choose where the AI runs (OpenAI or OpenRouter), paste one API key, it is checked straight away, models for text and images are chosen for you and can be changed in Settings > Models (the tab was "AI Settings" before `75c8b3e`). Add one line: if a request fails, the chat says why (wrong key, no credit, model not available). Add the cost line of FR-2.6.
- **FR-4.2** Step 5 (permissions) has `id="permissions"` and lists, in plain words, every permission in the plugin's `public/manifest.json`, once each (§10 `install_matches_manifest`, `install_no_duplicates`): read and change the file's content; read and change libraries; read your user profile (name, for comments and active users); store settings in the browser; read and write comments; download files you export. The screenshot is replaced with the current Penpot permission dialog (9 permissions), with updated alt text.
- **FR-4.3** A callout for existing users inside step 5 (the existing `callout` style), with `id="update"`: "Already installed? Penpot asks you to update the plugin because it now asks for comments and downloads. Click **Allow**. If you click Cancel, the plugin will not open until you allow." It names exactly the permissions SRS-10 added (§10 `notice_is_the_diff`).
- **FR-4.4** The install page's meta description mentions the guided setup.

### FR-5: Metadata
- **FR-5.1** The JSON-LD `SoftwareApplication.description`, the `WebPage.description` and the site description in `layout.jsx` say the plugin builds editable designs and design systems (libraries, components, tokens) and reviews its own work, with your own OpenAI or OpenRouter key. At most 160 characters for meta descriptions.
- **FR-5.2** JSON-LD adds `featureList` with the FR-2.2 card titles and `softwareVersion` is not added (the plugin has no version number users see).

### FR-6: Honesty
- **FR-6.1** The site does not advertise anything blocked or planned: no "export the whole file" (SRS-10 FR-8.2, blocked by S-7) and no "download skills from the internet" (SRS-9) (§10 `unshipped_not_advertised`). No "coming soon", "soon", roadmap or "planned" lines for anything (D-5). The site also does not explain why something is missing: no "known issues", no "limitations" note, no mention of a Penpot or plugin bug (FR-6.4).
- **FR-6.2** No claim is broader than its SRS: "design review" means the layout check and preview (SRS-5), not accessibility or brand review; "code" means Penpot's generated HTML/SVG and CSS, not a framework export.
- **FR-6.3** Numbers on the site are either measured per FR-3.4 or removed.
- **FR-6.4** A capability blocked by a bug, in Penpot or in the plugin, is not on the website in any form. If a capability the site describes becomes blocked later, its text is removed from every section (not replaced by a note) and comes back when the bug is fixed and the capability's check passes again. Today this applies to `export-file` (SRS-10 FR-8.2, S-7).

### FR-7: Content check in the website repo
- **FR-7.1** `scripts/checkContent.mjs` in `penpot-ai-wizard` runs after `next build` (`npm run check:content`) and reads `out/index.html` and `out/install/index.html` (or `out/install.html`, whichever the export writes).
- **FR-7.2** It fails when: an anchor from §5.8 is missing (`how`, `features`, `tech`, `permissions`, `update`); the install page does not contain one phrase per permission in a table kept in the script that mirrors `public/manifest.json`; the home page contains a phrase from a deny list ("the Drawer writes a short JavaScript program", "1,599", "3 Quint models", "export the whole file", "download skills", "coming soon", "roadmap", "known issue", "Penpot bug"; and the word "soon", case ignored).
- **FR-7.3** The script prints which rule failed and the expected text. It runs in the website's `build` script so Vercel fails the deploy on drift.

### FR-8: Plugin README (`penpot-wizard/README.md`)
- **FR-8.1** "What is Penpot Wizard?" lists the same capabilities as the website's "What you get" cards, one bullet each, in the same order, using the same names (§10 `readme_matches_features`). The "RAG System" bullet becomes knowledge: skills plus the two RAG databases.
- **FR-8.2** "Configure API Keys" follows SRS-4 and FR-4.1: choose OpenAI or OpenRouter, paste one key, it is checked straight away, defaults are picked, levels can be changed in Settings > Models. Remove "Click "Check API Keys" and select a model from the dropdown". It includes the cost line of FR-2.6 (§10 `readme_setup_matches_install`).
- **FR-8.3** "Extending the Plugin" adds a "Skills" subsection (format, the three places a skill can be saved, where built-in skills live: `src/assets/skills/`). "Agents" says every agent can run scripts (hybrid mode) and that delegation is guarded (SRS-6). "Tools" stops listing tool files by name and points to `src/assets/tools/` and the Tools tab in Settings, because the list goes stale.
- **FR-8.4** Links: the website is `https://aipenpotwizard.app/`, and the install guide is `https://aipenpotwizard.app/install` (not `install.html`). The "free hosted version" line gives the manifest URL `https://penpot-wizard.vercel.app/manifest.json` and links the install guide, instead of `penpot-ai-wizard-plugin-website.vercel.app` (D-6).
- **FR-8.5** FR-6 applies to the README too: nothing blocked or planned, no "coming soon", no known issues.

### FR-9: Release order
- **FR-9.1** The website changes go live only after the hosted plugin has every capability they describe. Before the website deploy, `curl -s https://penpot-wizard.vercel.app/manifest.json` lists the 9 permissions of FR-4.2, and the hosted plugin shows the level picker, the Skills tab and the Models tab.
- **FR-9.2** If only some plugin changes are live, the site describes only those (FR-6.4 applies: no note about the rest).
- **FR-9.3** The README (FR-8) is committed with or after the plugin push, so it never describes code that is not on GitHub.

### 5.8 Traceability: capability → section

| Capability | Sections |
|---|---|
| guidedSetup, clearErrors | Install setup (FR-4.1) |
| drawerImages, previewInChat, pages, tokenThemes, prototyping, generateCode | What you get (FR-2.2, FR-2.3) |
| scriptIntent, hybridCodeMode | Under the hood: Code mode (FR-3.3) |
| versionsCheckpoint | What you get, Code mode (checkpoint before `run-script`) |
| delegationGuards | Under the hood: A small team (FR-3.2) |
| designReview | How it works (FR-1.2), What you get, A small team |
| libraryComponents, designSystem | Hero (FR-1.1), What you get |
| intelligenceLevels, comments | What you get |
| skills | What you get, Where everything runs |
| fileSkills | What you get, Where everything runs |
| exportImages | What you get, Where everything runs |
| newPermissions | Install permissions step, update callout in that step |
| providerData | What you get (privacy card), Where everything runs, README feature list |
| levelCost | What you get (levels card), Install setup, README feature list, README setup |
| Every capability in "What you get" | Also in the README feature list (FR-8.1) |
| exportWholeFile, downloadSkills | None (FR-6.1) |

## 6. Non-functional requirements
- **NFR-1** The site stays a Next.js static export; no new runtime dependency.
- **NFR-2** Each new SVG is at most 60 KB and has `width` and `height`. Total home page transfer grows by at most 300 KB.
- **NFR-3** Accessibility: new images have alt text or `alt=""` when decorative; headings stay in order (h2 per section, h3 per card); new nav link is reachable by keyboard; text contrast meets WCAG AA with the existing tokens.
- **NFR-4** Copy passes the `copy-editing` skill's AI-tell check.

## 7. Constraints and risks
- **R-1** Users who update the plugin before the site is fixed meet the permission prompt with no explanation. Ship FR-4.2 and FR-4.3 first if the work is split.
- **R-2** Closed 2026-12-19: the export download check V-8 (SRS-10 §8.2) passed for PNG, SVG and PDF (D-2).
- **R-3** OpenAI model names (GPT-6 tiers) may change; naming them on the site would go stale (D-3).
- **R-5** On 2026-12-19 the hosted plugin is behind local `main` by 8 commits (SRS-10, the Skills tab fix, exact font matching, the Models tab). Publishing the site first would advertise features users cannot get, and the install page would list permissions Penpot does not ask for. FR-9 prevents this.
- **R-4** The Lean model is a transcription of the plan and of the manifest. The real manifest can change without the model changing. FR-7.2 is the guard on the built site.

## 8. Open questions and decisions
| ID | Question | Proposal |
|---|---|---|
| D-1 | "What's new" section or a separate `/changelog` page? | **Decided 2026-12-19 (product owner):** neither. Improve the existing sections only |
| D-2 | Advertise export before V-8 passes? | Run V-8 first (one download in Chrome). If downloads fail because of a bug, card f and every export mention are left out until it is fixed (FR-6.4), with no note about it. **Decided 2026-12-19:** SRS-10 V-8 passed (PNG, SVG and PDF downloaded from the chat by a person, in Chrome). Card f goes on the site and names PNG, SVG and PDF. JPEG and WebP are not named until someone downloads them |
| D-3 | Show model names for levels? | No: levels only |
| D-4 | Recount the "16 + 5 runs in a real Penpot" and "~275 security checks" | Recount from SRS-3, SRS-5 to SRS-10 §8 tables; if not done, show "20+" and "270+". **The site uses the fallback for now** |
| D-6 | Is `penpot-ai-wizard-plugin-website.vercel.app` (in the README) still used? | **Answered 2026-12-19:** it serves the same site (HTTP 200, same title). The README links only `aipenpotwizard.app` and the manifest URL (FR-8.4) |
| D-5 | Mention skill downloads (SRS-9) or other planned work as coming soon? | **Decided 2026-12-19 (product owner):** no "coming soon" announcements at all (FR-6.1) |

## 9. Acceptance criteria
| ID | Criterion | Check |
|---|---|---|
| AC-1 | Every capability in §3 with status Shipped appears in the section(s) §5.8 gives it | FR-7 script plus a read-through against §5.8 |
| AC-2 | Install page lists 9 permissions matching `public/manifest.json` and has the update notice | FR-7 script |
| AC-3 | No deny-list phrase in the built site | FR-7 script |
| AC-4 | Stats match measured values, commands in the commit message | Review |
| AC-5 | `npm run build` in the website passes, including `check:content` | CI / Vercel |
| AC-6 | New images meet NFR-2 and NFR-3 | `ls -l public/img/illustrations`, axe or Lighthouse accessibility on `/` and `/install` |
| AC-7 | `npm run test:formal:srs11` in this repo passes | §10.3 |
| AC-8 | The home page at 375, 768 and 1280 px: feature grid has 1, 2 and 3 columns, no text overflow or horizontal scroll | Screenshots in the PR |
| AC-10 | Before the website deploy, the live manifest has 9 permissions and the hosted plugin has the level picker, Skills tab and Models tab | `curl -s https://penpot-wizard.vercel.app/manifest.json`; open the hosted plugin |
| AC-9 | README: same capabilities as the cards, no "Check API Keys", no `install.html`, no stale website URL | Review; `grep -nE "Check API Keys\|install\.html\|plugin-website" README.md` returns nothing |

## 10. Formal verification

Model: [`specs/lean/srs11`](../../../specs/lean/srs11) (Lean 4 v4.37.1, no Mathlib). It is a finite model of the content plan: `Capability` (§3, 25 values), `Status`, `Page` (home, install, README), `Section` (13 values: 10 website sections, all of which the site already has (D-1), and 3 README sections) and the capability → section table (§5.8) in `Srs11/Coverage.lean`; `Permission` (9 values), the manifest before and after SRS-10, the install list and the update-notice list in `Srs11/Permissions.lean`. Every theorem is over finite types and is proved by `decide` or `simp`, so each one checks every case, not a sample.

### 10.1 Requirements covered

| Requirement | Theorem |
|---|---|
| FR-2, FR-3, FR-4 (every shipped capability is explained), AC-1 | `shipped_covered` |
| FR-6.1, FR-6.4, D-5 (nothing blocked or planned is on the site, not as a feature, a coming-soon line or a known issue), AC-3 | `unshipped_not_advertised`: a blocked or planned capability maps to no section, so no section may mention it |
| FR-1.1 (hero names library and design systems) | `hero_names_design_systems` |
| FR-2.5 (privacy on the card and in the architecture block) | `privacy_explained` |
| FR-2.6, FR-4.1 (cost on the levels card and in setup) | `cost_explained` |
| FR-8.1 (README feature list = website cards) | `readme_matches_features` |
| FR-8.2 (README setup covers what install setup covers) | `readme_setup_matches_install` |
| FR-1.2 (review step in How it works) | `review_in_how_it_works` |
| D-1 (no new website section) | By construction: the website values of `Section` are only existing sections, so no mapping can name a new one |
| FR-4.3 (the permission change is explained on the install page) | `permissions_on_install_page` |
| FR-4.2 (install list = manifest, no duplicates), AC-2 | `install_matches_manifest`, `install_no_duplicates`, `Permission.all_complete` |
| FR-4.3 (notice names exactly what SRS-10 added) | `notice_is_the_diff` |
| §1 (the bug: today's page misses permissions) | `old_page_was_incomplete` |

### 10.2 Not covered (not formalised)
- Copy, tone, layout, illustrations (FR-1.1 and FR-1.2 wording, FR-2.1, FR-2.2 wording, FR-2.4, FR-3.1 to FR-3.3 wording, FR-4.1, FR-4.4, FR-5, FR-6.2, NFR-1 to NFR-4): visual and editorial; checked by review and AC-5, AC-6.
- FR-3.4 and FR-6.3 (numbers): measured by command, not modelled.
- That the built site matches the model: FR-7 script (AC-1 to AC-3). That the model's manifest matches `public/manifest.json`: transcribed by hand from commit `e504910` (R-4).
- FR-7 itself (the script): tested when it is written, in the website repo.
- FR-9 (release order): checked by AC-10 before the deploy.
- FR-2.7 and AC-8 (grid and breakpoints), FR-8.3 wording and FR-8.4 links: checked by screenshots, review and the AC-9 grep.

### 10.3 Checks (run from the repo root, 2026-12-19, on the version 0.5 model)

```
npm run test:formal:srs11      # = cd specs/lean/srs11 && lake build
```

Result: `Build completed successfully (9 jobs)`. Bounds: none needed; all types are finite (25 capabilities, 13 sections, 9 permissions) and every theorem is decided over all of them. This proves properties of the plan as written in the model, not of the website.

Mutation check (to show the theorems can fail): mapping `pages` to no section made `shipped_covered` fail; dropping `allowDownloads` from the update notice made `notice_is_the_diff` fail. Both files were restored and the build passes. In version 0.5 the first build failed for a real reason: `readme_matches_features` found `levelCost` on the website card but not in the README list. The table was fixed, not the theorem.

`test:formal` in `package.json` now ends with `npm run test:formal:srs11`.

## 11. Implementation

Done on 2026-12-19.

| Where | What |
|---|---|
| `penpot-ai-wizard`, branch `feat/srs-11-content`, commit `5110986` | `app/page.jsx` (hero, How it works, 9 cards, Under the hood, JSON-LD), `app/install/page.jsx` (steps 5 and 6, update callout, meta), `app/layout.jsx` (descriptions), `app/globals.css` (grid breakpoints, permission list), 5 new feature SVGs, updated `tech-architecture.svg`, `tech-pipeline.svg`, `tech-quality.svg`, `scripts/checkContent.mjs` run by `npm run build` |
| This repo | `README.md` (FR-8) |

Numbers on the site (FR-3.4), measured on plugin `main` at `8a7d879`: `npx vitest run` gave "Tests 2245 passed | 73 expected fail | 10 skipped (2328)"; `ls specs/quint/*.qnt | wc -l` gave 11; `specs/lean/` has 2 projects (srs5, srs11).

### 11.1 Acceptance results
| AC | Result |
|---|---|
| AC-1 | Pass: every row of §5.8 checked against the built pages by reading; anchors checked by the script |
| AC-2 | Pass: `checkContent.mjs` finds all 9 permission phrases inside the permission list, and its table matches `public/manifest.json` (read from the sibling repo) |
| AC-3 | Pass: no deny-list phrase. The script was shown to fail on: "coming soon", the word "soon", "1,599", a missing `id="update"`, and a missing permission line (it first passed that case because the update callout repeats the words; the check now reads only the list) |
| AC-4 | Pass for tests and models (above); D-4 fallback for Penpot runs and security checks |
| AC-5 | Pass: `npm run build` in `penpot-ai-wizard` ends with "Content check passed: 2 pages, 9 permissions, table matches the plugin manifest" |
| AC-6 | Partly: new SVGs are 2.2 to 3.2 KB, with `width` and `height`; decorative images have `alt=""`, diagrams have alt text. No axe or Lighthouse run |
| AC-7 | Pass: `npm run test:formal:srs11` |
| AC-8 | Pass: measured in Chrome at 375, 768 and 1280 px inside iframes (headless Chrome will not lay out below 500 px): 1, 2 and 3 columns, no horizontal scroll. Screenshots looked at for 375 and 1280 |
| AC-9 | Pass: `grep -nE "Check API Keys\|install\.html\|plugin-website" README.md` returns nothing; the feature list has the same 9 items as the cards, in the same order |
| AC-10 | **Pass (2026-12-19, after the push of `8a7d879`)**: the live manifest lists `comment:read`, `comment:write` and `allow:downloads`; the live bundle contains "Set up Models", the Skills tab and the level hint "Hardest tasks". Checked from the files, not by opening the hosted plugin in Penpot |
