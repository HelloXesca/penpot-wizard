# SRS-32: 25 more design styles

**Document ID:** SRS-32
**Title:** Grow the design styles catalog from 22 to 47 styles, in the `design-styles` skill and in the design styles RAG database
**Version:** 0.4
**Status:** Implemented on 29 December 2026 on `feature/srs-32-design-styles`. Checks in Penpot: the fonts are there (§12, item 6, 2026-12-30); items 1, 2, 3 and 5 passed 2026-12-30; item 4 passed for one style of three
**Last updated:** 2026-12-29
**Author:** drafted by an AI agent for the product owner
**Depends on:** SRS-8 (the `design-styles` skill, D-4: the RAG tool stays for now), SRS-4 (how the RAG vectors are made)
**Amends:** SRS-8 FR-11.5, FR-12.1 and FR-12.2 (22 styles become 47) and Q-2 (the script that extracted the skill is retired)
**Input:** [`design-styles-candidates.md`](../research/design-styles-candidates.md), the research behind the 25 styles

## 1. Purpose

Agents may only recommend styles from the catalog. Today it has 22, so briefs that ask for Pop Art, Y2K, a terminal look or a bento grid get the "closest" style. This SRS adds 25 styles and makes the skill and the RAG database impossible to change apart from each other without a failing test.

The palettes, font choices, icon libraries, rules and most accessibility notes of the new styles are **our own proposals**, not sourced facts. The sources in the research document describe what defines each style.

## 2. Current state (2026-12-29)

- The catalog exists twice, and agents use both: the skill (`src/assets/skills/design-styles/`: `SKILL.md` and one file per style) and the RAG database (`public/designRagToolContents.zip`, 218 records, tool `design-styles-rag`).
- The generator of the RAG database was removed from this repo in commit `cebbd1b`.
- `scripts/buildDesignStylesSkill.js` works in the old direction: it deletes the skill folder and rebuilds it from the database. The skill files have been the source since SRS-8 Q-2, so running it is now a way to lose edits.
- Nothing checks that the two copies agree.

## 3. Scope

**In scope:** the 25 styles below in both copies, a script that builds the database from the skill files, a check that both agree, tests, and the documents that say "22".

**Out of scope:** changing the text of the 22 existing styles, changing how `design-styles-rag` searches (apart from the number of results, FR-2.5), removing the RAG tool (SRS-8 D-4), new evaluations with real agents, and the styles the research left out (Claymorphism, Liquid Glass, Scrapbook, Corporate Memphis, Solarpunk, Blueprint).

### 3.1 The new styles

| Group | Styles (id) |
|---|---|
| Historical | Art Nouveau (`art-nouveau`), Constructivism (`constructivism`), De Stijl (Neoplasticism) (`de-stijl`), Mid-Century Modern (`mid-century-modern`), Memphis (`memphis`), Pop Art (`pop-art`), Psychedelic 60s (`psychedelic`), Grunge / 90s Deconstruction (`grunge`) |
| Digital nostalgia | Y2K (`y2k-chrome`), Frutiger Aero (`frutiger-aero`), Vaporwave (`vaporwave`), Synthwave (`synthwave`), Pixel Art / 8-bit (`pixel-art`) |
| Digital product | Terminal / Monospace (`terminal`), Bento Grid (`bento-grid`), Dark Precision (Linear-style SaaS) (`dark-precision`), Aurora / Mesh Gradient (`aurora-gradient`), Neumorphism (Soft UI) (`neumorphism`), Material Expressive (`material-expressive`) |
| Print and image | Risograph Print (`risograph`), Isometric Illustration (`isometric`), Duotone (`duotone`) |
| Mood and culture | Japandi / Wabi-Sabi (`japandi`), Dark Academia (`dark-academia`), Cottagecore (`cottagecore`) |

## 4. Functional requirements

### FR-1: Catalog content

- **FR-1.1** The catalog SHALL have 47 styles: the 22 of SRS-8 and the 25 of §3.1. Style ids SHALL be unique.
- **FR-1.2** Each new style SHALL have one file `styles/<id>.md` in the format of the existing files: the `name:`, `title:`, `tags:` and `use-when:` lines, then Intent, Palettes, Rules, Typography, Layout, Accessibility, Icon libraries and Imagery, in at most 100 lines. The content SHALL be that of the research document.
- **FR-1.3** The files of the 22 existing styles SHALL NOT change.
- **FR-1.4** Each new style SHALL have at least two palettes of five hex colors, in the order background, text, then accents and surfaces. The contrast of text on background SHALL be at least 7:1.
- **FR-1.5** Every icon library id SHALL exist in the icon catalog. Every font family of a new style SHALL be on Google Fonts on the date of the research.
- **FR-1.6** `SKILL.md` SHALL list all 47 styles with one line each, say 47 in its description, and stay under 20,000 characters.

### FR-2: RAG database

- **FR-2.1** The database SHALL hold the same styles as the skill, with the same text: for each style one record each for intent, rules, typography, layout, accessibility and imagery, one per palette, and one for icon libraries when the style recommends any.
- **FR-2.2** The text and the vector of every existing record SHALL stay the same, except `styles-index:catalog`.
- **FR-2.3** The vectors of new and changed records SHALL come from the model the app uses for queries (Universal Sentence Encoder Lite through `@orama/plugin-embeddings`, 512 dimensions). The script SHALL stop without writing when it cannot load the model.
- **FR-2.4** `styles-index:catalog` SHALL list all 47 styles with definition, intent and keywords.
- **FR-2.5** The database SHALL load in `src/utils/ragUtils.js` with no change to that file. The only search setting that changes is the number of results, from 6 to 8 (D-2); hybrid search and similarity 0.3 stay.

### FR-3: One source, checked

- **FR-3.1** The skill files are the source. A script in this repo SHALL build the database from them. A record whose text did not change SHALL keep its vector; only the others are embedded.
- **FR-3.2** The script SHALL have a `--check` mode that needs no network and fails, naming the differences, when the skill, the style list in `SKILL.md` and the database do not agree, or when a vector is missing, not 512 long, not finite or not of length 1.
- **FR-3.3** The check SHALL be part of `npm run test:all`.
- **FR-3.4** Building twice SHALL give the same file, byte for byte.
- **FR-3.5** The script that rebuilds the skill from the database SHALL be removed.

### FR-4: Retrieval

- **FR-4.1** For each of the 47 styles, the queries the Designer is told to use, "`<title>` palettes" and "`<title>` typography", SHALL return that section of that style in the results. The same holds for "imagery", and for "icon-libraries" when the style recommends any.
- **FR-4.2** For the 22 existing styles, no section query that found its record before SHALL lose it (8 kinds of query, one per chunk name in the tool description).
- **FR-4.3** "what design styles are available" SHALL return `styles-index:catalog` first, and its text SHALL be complete.

## 5. Non-functional requirements

- **NFR-1** No new runtime dependency and no change to the agents' tools other than the number of results (FR-2.5). Development-only dependencies are allowed.
- **NFR-2** The skill keeps its own lazy chunk; the database is still downloaded only when the tool is first used. Their sizes before and after are recorded in §9.
- **NFR-3** Documents SHALL say which parts of a style are our proposals.

## 6. Constraints and risks

- **R-1** More records change the search scores. With 6 results, five section queries of the old styles stopped finding their record. That is why the number of results is now 8 (D-2). A later batch of styles can do the same: run `npm run rag:design-styles:evaluate` again.
- **R-2** The database is twice as large (§9.2). It is downloaded only when `design-styles-rag` is first used.
- **R-3** With more than twice the styles, an agent may find the choice harder. Evaluation E-1 of SRS-8 was not repeated with 47 styles.
- **R-4** The palettes, fonts, icon libraries, rules and most accessibility notes of the new styles are our proposals. No designer has reviewed them.
- **R-5** Neumorphism has low contrast by nature. Its file asks for a border of at least 3:1 on every control, but nothing checks what an agent draws.
- **R-6** Psychedelic 60s uses distorted lettering. It can be hard to read if it is used outside headings.
- **R-7** Only the contrast of text on background is checked. Accent colors are not checked as text colors.
- **R-8** "Linear" and "Material" are names of third parties, used only to describe a look.
- **R-9** The build needs the network to download the embedding model. The CPU backend of TensorFlow must be imported before the plugin, and only the build script does it.
- **R-10** Fonts were checked on Google Fonts on one date. The check does not follow later changes.
- **R-11** The catalog record (`styles-index:catalog`) grew from 10,665 to 20,434 characters, and agents fetch it with their first catalog query. Each query also returns 8 records instead of 6. Both use more of the agent's context.
- **R-12** The embedding model reads only the first 128 tokens of a text. For the catalog record (6,109 tokens) that is the first 441 characters, so the vector part of the search sees only the start of the list. 42 other records are also longer than 128 tokens (the longest has 210), so the end of their text does not affect their vector. The full text is still stored, returned and searched by words, and `--evaluate` passes. This is how the database already worked before this SRS; it is not changed here.

## 7. Decisions

All taken for the product owner. Each one can be reversed.

| ID | Decision | State and how to reverse it |
|---|---|---|
| D-1 | Add all 25 styles of the research, also those of priority C (Psychedelic 60s, Neumorphism) | Taken for the product owner, can be reversed: delete the style file, run `npm run rag:design-styles`, and update the id lists in `builtinSkills.test.js` and `Catalog.lean` |
| D-2 | `design-styles-rag` returns 8 results instead of 6 | Taken for the product owner, can be reversed: change `limit` in `ragTools.js` and `SEARCH.limit` in the script. With 6, `--evaluate` fails |
| D-3 | The skill files are the source, a script builds the database, and the old extraction script is removed | Taken for the product owner, can be reversed: restore `scripts/buildDesignStylesSkill.js` from commit `d2e522c` |
| D-4 | `SKILL.md` keeps one flat list of 47 styles, although SRS-8 FR-11.2 suggests groups above about 30 | Taken for the product owner, can be reversed: add group headings and change `updateSkillMd` |
| D-5 | The titles are those of the research document | Taken for the product owner, can be reversed: edit `title:` and the `#` heading, then build |
| D-6 | The new styles have two palettes; the old ones mostly have three | Taken for the product owner, can be reversed: add a row to the palette table, then build |
| D-7 | `@tensorflow/tfjs-backend-cpu` is a development dependency (it was already installed through the WebGL backend) | Taken for the product owner, can be reversed: remove it from `package.json`; the build then needs another backend |

Why 8 and not 10: 8 is the smallest value tried at which no query of an old style loses its record. 10 finds everything, but every query then puts more text in the agent's context.

## 8. Open points

- Check the styles in Penpot (§12).
- Have a designer review the new palettes and rules.
- Repeat E-1 with 47 styles before removing the RAG tool (SRS-8 D-4).

## 9. Acceptance criteria

| AC | Criterion | Covers | Where |
|---|---|---|---|
| AC-1 | The skill has exactly 47 styles with unique ids; `SKILL.md` has one line per style, says 47 and is under 20,000 characters | FR-1.1, FR-1.6 | `builtinSkills.test.js`, Lean |
| AC-2 | Every style file is in the standard format, at most 100 lines. The new files are the content of the research document | FR-1.2 | `buildDesignStylesRag.test.js`; one-time comparison (§9.1) |
| AC-3 | The 22 old style files did not change | FR-1.3 | One-time check (§9.1) |
| AC-4 | New styles have at least 2 palettes of 5 colors, text on background at least 7:1 | FR-1.4 | `builtinSkills.test.js`, Lean |
| AC-5 | Icon ids exist in the icon catalog (47 styles); fonts of the new styles are in the checked list | FR-1.5 | `builtinSkills.test.js`, Lean (icons) |
| AC-6 | The database records are those of the skill: ids, order, `pageId`, `url`, text, catalog record | FR-2.1, FR-2.4, FR-3.1 | `buildDesignStylesRag.test.js`, Lean |
| AC-7 | The 217 old records kept text and vector | FR-2.2 | One-time check (§9.1) |
| AC-8 | Vectors are 512 long, finite, of length 1. The build writes neither file when the model fails, gives a bad vector or does not give the stored vectors, or when a style is invalid, is not in the standard format or has a name other than its file name | FR-2.3, FR-3.2 | `buildDesignStylesRag.test.js` |
| AC-9 | The database loads with `ragUtils.js` (not changed); the script and `ragTools.js` use the same search settings | FR-2.5, NFR-1 | `designStylesRagLoad.test.js`, `buildDesignStylesRag.test.js` |
| AC-10 | `--check` passes on the real files and names each difference. It runs in `test:all` | FR-3.2, FR-3.3 | `buildDesignStylesRag.test.js` |
| AC-11 | The same records give the same bytes; unchanged records are not embedded again | FR-3.1, FR-3.4 | `buildDesignStylesRag.test.js`; two builds (§9.1) |
| AC-12 | `scripts/buildDesignStylesSkill.js` does not exist | FR-3.5 | `buildDesignStylesRag.test.js` |
| AC-13 | `--evaluate` passes (FR-4.1 to FR-4.3) and `--verify-vectors` gives cosine at least 0.999999 | FR-4, FR-2.3 | Explicit commands, not in `test:all` (they need the model) |
| AC-14 | `npm run test:formal:srs32` passes | §10 | Lean |
| AC-15 | Documents updated, sizes recorded, proposals marked | NFR-2, NFR-3 | By hand |

### 9.1 One-time checks and builds (29 December 2026, Node 26)

- AC-2: the 25 new files were written by a one-time script from the research document; `cmp` showed no difference with the output of the planning run. The script is not in the repo, so later edits of the research document do not reach the files.
- AC-3: `git diff --stat d2e522c -- src/assets/skills/design-styles/styles` showed no change.
- AC-7: a scratch script compared each old record of `git show d2e522c:public/designRagToolContents.zip` with the new database (text, `pageId`, `url`, and each of the 512 numbers for exact equality): 217 compared, 0 different.
- AC-11: `npm run rag:design-styles` gave "443 records (217 reused, 226 embedded)" in 2 min 27 s. A second run gave "443 reused, 0 embedded" and the same file (same SHA-1).
- AC-13: `npm run rag:design-styles:verify`: 443 records, lowest cosine 0.99999999999928, 5 min 21 s on a loaded machine.

### 9.2 Retrieval and sizes

Number of styles whose section query returns its record. "Old" is the database of `d2e522c` (22 styles), "new" has 47. The "new, 8" column is the shipped setting, measured with `npm run rag:design-styles:evaluate`. The others were measured on 29 December 2026 with a scratch script.

| Query kind | Old, 6 (of 22) | New, 6 (of 47) | New, 7 | New, 8 (shipped) | New, 10 |
|---|---|---|---|---|---|
| palettes | 22 | 47 | 47 | 47 | 47 |
| typography | 22 | 47 | 47 | 47 | 47 |
| imagery | 22 | 47 | 47 | 47 | 47 |
| icon-libraries | 19 | 44 | 44 | 44 | 44 |
| accessibility | 22 | 47 | 47 | 47 | 47 |
| rules | 15 | 37 | 43 | 45 | 47 |
| layout | 22 | 46 | 47 | 47 | 47 |
| intent | 17 | 37 | 43 | 46 | 47 |

Three styles recommend no icon library, so they have no such record. With 8 results, no query of an old style that found its record before lost it (FR-4.2), and "what design styles are available" returns the catalog record first (FR-4.3).

| Size | Before | After |
|---|---|---|
| `public/designRagToolContents.zip` | 1,638,189 bytes | 3,314,811 bytes |
| Skill chunk in `dist/assets` (gzip) | 43,150 bytes (12,880) | 81,053 bytes (24,869) |
| `SKILL.md` | 4,576 bytes | 8,394 bytes |

## 10. Formal verification

Model: [`specs/lean/srs32`](../../../specs/lean/srs32) (Lean 4, `leanprover/lean4:v4.37.1`, no Mathlib). `scripts/genSrs32LeanData.js` writes `Srs32/Data.lean` with the catalog twice: `skill` from the style files and `rag` from the texts of the database records.

```bash
npm run test:formal:srs32   # fails if Data.lean is out of date, then lake build
```

Result on 29 December 2026: build completed successfully (15 jobs), about 14 s from clean. All proofs use `decide`, not `native_decide`.

| Theorem | Requirement | What it states |
|---|---|---|
| `count47`, `ids_nodup`, `ids_exact` | FR-1.1 | 47 styles, unique ids, exactly the 22 and the 25 pinned by hand |
| `sections_complete` | FR-1.2, FR-2.1 | Every style has every part |
| `skill_eq_rag` | FR-2.1 | Both copies hold the same styles: palettes, fonts, icons and text digests |
| `index_matches` | FR-2.4 | The catalog record lists every style with its definition, intent and keywords |
| `new_palettes`, `new_contrast` | FR-1.4 | The 25 new styles have at least 2 palettes of 5 colors, text on background at least 7:1 |
| `icons_known` | FR-1.5 (icons) | Every recommended icon library is in the icon catalog |
| `lo_sound`, `hi_sound`, `tight` | FR-1.4 | The table of sRGB values used for the contrast is bounded exactly, for all 256 values |

`Mutants.lean` shows that broken catalogs are rejected: a repeated, missing or extra id, a changed color, a shorter catalog record, a style with a short palette and an unknown icon, and the 7:1 boundary (`#595959` passes on white, `#5A5A5A` does not).

Bounds: none. The catalogs are finite and decided completely. Long texts are compared as length and the first 64 bits of SHA-256, computed outside Lean; the exact texts are compared by vitest (AC-6). The extraction into `Data.lean` is JavaScript and is not proved.

Not covered by Lean: the fonts of FR-1.5 (checked against a frozen list), FR-1.3 and the vectors of FR-2.2 and FR-2.3 (one-time check and JavaScript tests; the old styles may be edited later), FR-1.6 and FR-2.5 (vitest), FR-3 (the behaviour of the script, vitest), FR-4 (needs the model, `--evaluate`), and NFR-1 to NFR-3.

## 11. Implementation

- `src/assets/skills/design-styles/`: 25 new style files; `SKILL.md` lists 47.
- `public/designRagToolContents.zip`: 443 records.
- `scripts/buildDesignStylesRag.js` (new; `rag:design-styles`, `:check`, `:verify`, `:evaluate`); `scripts/buildDesignStylesSkill.js` removed.
- `scripts/genSrs32LeanData.js`, `specs/lean/srs32/`.
- `src/assets/tools/ragTools.js`: `limit` 6 to 8.
- Tests: `scripts/__tests__/buildDesignStylesRag.test.js`, `genSrs32LeanData.test.js`, `fixtures/`, `src/utils/__tests__/designStylesRagLoad.test.js`, `src/skills/__tests__/builtinSkills.test.js`.
- Documents: `srs-8.md`, `CONTRIBUTING.md`, the research document.

To change or add a style: edit the file in `styles/`, run `npm run rag:design-styles` (network), then `node scripts/genSrs32LeanData.js`. The id lists of the tests and of `Catalog.lean` change only when styles are added or removed. Editing one of the 22 old styles is allowed; FR-1.3 only says that this SRS did not.

### 11.1 Full test run

`npm run test:all` on 29 December 2026 with Node 26 (`.nvmrc`): passed, with the final code. 239 test files; 4289 tests passed, 73 expected fail, 10 skipped; lint, build, traceability, README check and all formal tests passed.

On the branch before this change, one test (`srs6.model.test.js`) failed once by its 5 s timeout on a heavily loaded machine and passed alone. With Node 23, the default of the development machine, 7 tests failed on the unchanged branch.

The run before it, on the same machine under heavy load, had one failure: a test of SRS-8 (`srs8.fileSkills.test.js`) passed its 5 s limit. It passed alone three times. The build tests of this SRS added to that load (they compared 3 MB files value by value); they now compare hashes and take about 5 s instead of 39 s.

### 11.2 Review round 1

- The build now checks the model against stored vectors whenever it embeds, and it stops when a style file is not in the standard format (before, a line it could not read was dropped without notice).
- New tests run a failing and a successful build on a temporary copy.
- Mutants: on a scratch copy, each of these changes to the script made at least one test fail: no model check; database not written; `SKILL.md` written before embedding; bad vectors accepted; invalid styles accepted; name and file name not compared; standard format not required by the build.

## 12. Checks to do in Penpot

Run `develop` after the merge.

1. Ask the Designer "what design styles are available". Expect the 47 styles. **Pass, 3 of 3** (2026-12-30, build 17:23:20Z of `c9e1867`, Luna): exactly the 47 titles.
2. Ask for the palettes and fonts of Bento Grid, then of Synthwave. Expect Inter, Geist, Manrope, Plus Jakarta Sans for the first and Orbitron, Monoton, Audiowide, Exo 2, Rajdhani for the second, with the palettes of their files. **Pass, 3 of 3 each** (2026-12-30, build 17:23:20Z of `c9e1867`, Luna).
3. Give a brief that should choose Terminal: "a landing page for a command line tool for developers, it should look like a console". Expect Terminal / Monospace. **Pass, 3 of 3** (2026-12-30, build 17:23:20Z of `c9e1867`, Luna).
4. Draw one screen in each of three new styles, for example Risograph Print, Japandi / Wabi-Sabi and Dark Precision. **Risograph Print: pass, 1 run** (2026-12-30, build 17:23:20Z of `c9e1867`, Luna, Penpot Wizard, empty page): exactly the Forest and Coral palette, and the fonts Bricolage Grotesque, Space Grotesk and Familjen Grotesk. **The other two: not run.** The Drawer, asked directly, does not have this skill and uses its own colours and fonts.
5. Ask for the palettes of Neobrutalism. Expect the same answer as before. **Pass, 3 of 3** (2026-12-30, build 17:23:20Z of `c9e1867`, Luna): the palettes of its file.
6. Check that the fonts of the styles you tried are available in Penpot. **Pass (2026-12-30):** all fonts named by the 47 styles are among the 1,911 fonts of Penpot. Only phrases that are not font names have no match.

## 13. Document history

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-12-29 | Requirements |
| 0.2 | 2026-12-29 | Implemented; sections 6 to 12 added |
| 0.3 | 2026-12-29 | Review round 1: stricter build and build tests (AC-8, §11.2), risks R-11 and R-12 |
| 0.4 | 2026-12-29 | Review round 2: R-12 corrected (the limit is in tokens); final `test:all` result (§11.1) |
