# SRS-10: Full Plugin API coverage (pages, libraries, design systems, tokens, export, versions, comments)

**Document ID:** SRS-10
**Title:** Agents can do everything the Penpot Plugin API allows inside one file: manage pages, build and use libraries and design systems, manage token themes, set every shape property, edit prototypes, export images and code, save and restore versions, and work with comments
**Version:** 0.13 (FR-1.11: 3 or 6 hex digits; FR-1.11: a colour that is not a plain hex is refused; a library colour reaches text too, on branch `fix/srs10-text-library`)
**Status:** Implemented, for review. Unit, model-based and formal checks pass (§9, §10). NFR-3 (prompt size) is not met and is accepted for now (D-2); checks in Penpot (§8.2): V-1 to V-7 pass (V-1 after a font fix; V-7 after-only), V-8 passes (PNG, SVG, PDF downloaded by a person); V-9 passes (2026-12-30). The comment checks that were not run live now are (2026-12-30)
**Last updated:** 2027-01-02
**Source:** gap analysis in [`../plans/plugin-api-gaps.md`](../plans/plugin-api-gaps.md) (sections 2 to 10)

SRS-9 is reserved for remote skills (see SRS-8 §1), so this document is SRS-10.

### Changes from version 0.10

- **FR-4.3, FR-4.4:** replacing a colour on text with a library colour, or a library colour with anything, changed nothing and said "this colour property cannot be changed by the tool": Penpot lists the fills of a text as `content`, not as `fill`. They are now written, stretch by stretch.

### Changes from version 0.9

- **FR-4.3, FR-4.4:** a link to a library colour wrote that colour's opacity: a white fill at 12% became 100%. A fill or stroke whose opacity would change is now left and named. `promote-to-library` puts tokens back and gives way between shapes as `replace-color` does.
- **FR-4.5:** `{ shapeIds: [] }` or an unknown key meant the whole page. Both are now refused.
- **FR-1.11** (new): `fills: [{ libraryColorId: undefined }]`, a misspelt key such as `colorId` in a fill, and `typographyId: undefined` succeeded with an empty fill or no style. All are now refused.

### Changes from version 0.8

- **FR-4.4:** found in Penpot on 1 January 2027. A shadow with an unlinked colour of another value made `replace-color` from hex to hex say "did not apply". Writing a stroke took its width token off. A script that recoloured about 2,000 shapes was told `SyncSliceExceeded` after the change was complete. Not tried in Penpot: the repair of the last two.

### Changes from version 0.7

- **FR-1.10** (new): a modify or apply tool changes only the fields it is given. The fault: `modify-text` and `modify-text-range` set the line height to 1 in every call, because the schema had that default (since February 2026; seen 8 of 8 in Penpot, 1 January 2027). A new text still has line height 1; one made with a `typographyId` now keeps the style's line height, as FR-3.6 says. The line height is a factor of the font size, not pixels.

### Changes from version 0.6

- **FR-1.9:** new shapes are on top in boards without layout; before, they went behind.
- **FR-1.8:** a failed create removes or undoes what it made, or reports the id; a refused font or fill is reported.

### Changes from version 0.4

What was checked: on 2026-12-29 an earlier build of this branch was tested in live Penpot (20 threads on 8 pages, listed from each page). It gave the facts in the first three rows, the last two of which it got wrong. Add, reply, delete and resolve acted correctly there, and so did the refusals and the open-page guard of `add-comment`. The handler of this version was then run in live Penpot 2.20.2 on the same file, the same day: `list-comments` gave the right counts on all 7 pages listed (0.5 to 1.1 s, about 5 s before the fix); `resolve-comment` resolved and reopened a thread 6 times out of 6 (0.5 to 2.5 s); reply, resolve and delete with the wrong `pageId`, and `add-comment` on a page that is not open, were refused and changed nothing. **Run live on 2026-12-30** (build 17:23:20Z of `c9e1867`): with a deleted board the thread is listed with its page unknown (`page: null`), not claimed for the page; with one board id on two pages (made with Penpot's Duplicate page) its 3 threads show on both pages, as the limitation says; with 54 threads the answer has 50, says so and is marked `truncated` (1.6 s); `comment-issues` added nothing when there were no issues and pinned 3 threads for 3 covered texts. Remark: the pinned comments contain tool names ("bring-to-front-shape"), which a team member does not know.

| Change | Why |
|---|---|
| `findCommentThreads` returns every thread of the file from any page, and `thread.page` is the page it was called on (live and Penpot's source) | Until now `list-comments` said that every thread of the file was on the requested page |
| `thread.board.id` depends on the page `findCommentThreads` was called on: the real id when the board is on that page, the all-zero UUID on bare canvas, and `""` (name and type `null`) for a board that is not on that page (another page, or deleted). So `list-comments` calls it once on the requested page and reads `thread.board`; `page: null` is only for bare canvas (or a board that cannot be read), and `""` threads are left out and counted in `notOnThisPage` | The earlier rule showed threads of other pages' boards as `page: null`. Calling every page was too slow (8 calls: 6 to 14 s) |
| `resolve-comment` sets `resolved` once and re-reads until the value shows, waiting 0, 300, 700 and 1500 ms before each re-read. It waits with the private `setTimeout` given by `plugin.js`, because hardening deletes the global one | `thread.resolved = x` does not wait for the server. Live, the immediate re-read said "did not apply" 2 times out of 3 although the change was saved |
| `add-comment` needs the page to be open, and `comment-issues` stops if the user switches page | `addCommentThread` stores the page it was called on but takes the frame id from the open page (Penpot's source; confirmed live 2026-12-29 in the backend records of comments the old tool added to closed pages) |
| One API call per file read, and comments are read 6 at a time | Before: one call per page, and one thread at a time, about 0.2 s each |
| `pageId` on reply, resolve and delete is now a check | Every page returns the same threads, so it cannot narrow the search |
| The fake Penpot reproduces this behaviour, including the late save of `resolved` | So the unit tests can catch it |

Limitations:
- The page of a thread on bare canvas is unknown.
- `""` does not tell a board on another page from a deleted board.
- A board id that exists on two pages shows as "here" from both (seen live 2026-12-30).
- Comments that the old tool added to closed pages carry a board of the wrong page; this cannot be detected.

Live timing of `list-comments` with 20 threads, on the earlier build of this branch: 1.9 to 3.1 s typical, and 8.5 and 9.2 s twice right after writes. Before the fix: about 5 s.

### Changes from version 0.3 (implementation)

| Change | Why |
|---|---|
| The page context of a turn is kept in the plugin (`src/plugin/api10/turnState.js`), not in `streamingMessageStore`. The panel sends `TURN_BEGIN` and `TURN_END`; FR-12.2 and §11 are changed to match | The plugin sees `pagechange` first and every tool call passes through it, so the guard cannot race the event. Scripts in code mode call the same gate |
| Every older page-write tool also goes through the gate (`legacyGate.js`): wrong-page guard and one undo block per call. `remove-tokens-set` counts as destructive | FR-1.3 and FR-2.6 apply to the agents' writes, not only to the new tools. Two SRS-3 integration tests now expect one undo block per classic write |
| Outside a turn (no `TURN_BEGIN`) the wrong-page guard does not refuse | Tests and the E2E harness call tools without a turn; there is no "page the agent meant" then |
| The FR-16.3 test is `src/skills/__tests__/builtinSkillTools.test.js`, not part of `builtinSkills.test.js` | Separate concern, separate file |
| `open-prototype` has no `flowName` argument | The API opens the prototype at the start of the current page only |
| `extract-design-system` and `promote-to-library` take `scope` as a nested object; `replace-color` takes `from` and `to` as `{hex}` or `{libraryColorId}`; library names that already exist are refused instead of renamed | Clearer schemas; no silent duplicates (FR-4.8) |
| `list-comments` wraps the text of every author, the user's own included | Simpler and safe: a comment can be pasted from anywhere |
| `get-shape` finds a shape on any page and adds instance data (component, variant) | S-2: reads work on any page |
| `convert-to-component` is an alias that sends `CREATE_COMPONENT`; its payload is that of `create-component` | NFR-7 |
| `export-file` is written, capped at 100 MB, and stays blocked (`blockedExportTools`) | R-12, until S-7 passes |
| Plugin bundle: minified 338.8 KB (limit 400 KB, was 219.6 KB); the unminified bundle test limit is raised from 400 KB to 640 KB (`checkPluginBundle.js --max-kb`) | About 60 new handlers |
| The model-based test exists and passes (§10.4) | AC-15 now covers the code |

### Changes from version 0.2

| Change | Why |
|---|---|
| Agent access to plugin data is dropped: FR-6.7 is out of scope, and FR-13.2 says no new tool or `api.*` function reads or writes plugin data | SRS-8 FR-8.7 denies plugin data to agents, because file skills are stored there and a hijacked agent could plant skills for every collaborator |
| `filechange` is already forwarded (as `FILE_CHANGE`, together with `contentrollback`). FR-12.1 reuses that subscription, and the new FR-12.3 handles `contentrollback` during a turn | SRS-8 FR-5.2 added both events in `src/plugin/plugin.js` |
| FR-1.8 states that a read-back is local and Penpot's backend can still undo a write later | SRS-8 changes from version 0.5: "A write that read back locally can still be rolled back by the backend" |
| FR-9.3: after `restore-version`, the panel reads the file's skills again | Restoring a version also restores the skills stored in the file (SRS-8 FR-5.1) |
| New FR-16: the built-in skills are updated to use the new tools, and a test checks that every tool a built-in skill names exists | `design-system-setup` tells agents "this plugin has tools for tokens, not for library styles" and to use `dimension` for radii. FR-3, FR-4 and FR-5.1 make both untrue |
| NFR-3 measures against the toolset after SRS-8 | Every agent now has the three skill tools and a `<skills>` block |
| §2 brought up to date; R-14 and R-15, AC-17, V-9 added; §10.2 and §11 updated | |

---

## 1. Purpose

Our agents can draw and edit shapes on the page the user has open, and manage token sets. Most of the rest of the Penpot Plugin API (`@penpot/plugin-types` 1.7.0) has no tool. Agents cannot list or create pages, build a library (colours, typographies, components, variants), manage token themes, export images or code, save a version before a risky change, or read and write comments. The gap analysis lists every missing member.

This SRS adds tools for all of it, except teams, projects and files (gap analysis section 1). Where one user intent needs several API calls, it adds **composite tools** that do the whole job in one call and one undo step, as `create-tokens-set`, `check-layout` and `clone-shape` already do. Examples: build a design system from a spec, extract a palette from a page and turn it into library colours, place a component instance with its variant and text overrides set.

## 2. Current state (before this SRS)

| Aspect | Today | Evidence |
|---|---|---|
| Plugin API | `@penpot/plugin-types` 1.7.0 | `node_modules/@penpot/plugin-types/index.d.ts` |
| Tools | About 50 Penpot tools: read, create, modify, structure, reorder, 4 interactions, 2 flows, 6 token-set tools, images, icons, preview | `src/assets/tools/` |
| Pages | Only the current page (`get-current-page`); writes use `penpot.currentPage` | `src/plugin/mainHandlers.js`, `src/plugin/drawHandlers/` |
| Library | `convert-to-component` (local) and the local component list in `get-current-page` | `convertHandlers.js`, `mainHandlers.js` |
| Tokens | Sets and tokens only. Token types include `string` and `boolean`, which API 1.7 does not define, and lack `borderRadius`, `shadow` and `typography` | `src/types/tokensTypes.js` |
| Undo | `undoSession.js` groups a bulk run into one undo block; single tools do not | `src/plugin/script/undoSession.js` |
| Plugin calls | 20 s per call by default; `sendMessageToPlugin(type, payload, { timeoutMs })` can raise it | `src/utils/pluginUtils.js` |
| Events | `themechange`, plus `filechange` and `contentrollback`, forwarded to the UI as `FILE_CHANGE` to re-read file skills (SRS-8 FR-5.2). No `pagechange` or `selectionchange` | `src/plugin/plugin.js:51-68` |
| Code mode | Drawer runs scripts with `api.*` (the scriptable tools) and the raw `penpot` object minus a deny list. The deny list includes every plugin data method (SRS-8 FR-8.7) | `src/assets/tools/scriptableTools.js`, `src/plugin/script/guardedPenpot.js` |
| Skills (SRS-8) | Every agent has `skill-glob`, `skill-read` and `skill-grep` and a `<skills>` block per call. File skills are stored in the file's shared plugin data (`penpot-ai-wizard`, keys `skill.<id>`). Built-in skills `design-system-setup`, `ui-components` and `penpot-naming` explain how to use today's tools | `src/skills/`, `src/plugin/skillHandlers.js`, `src/assets/skills/` |
| Manifest | `content:read/write`, `library:read/write`, `user:read`, `allow:localstorage` | `public/manifest.json` |

## 3. Scope

### 3.1 In scope
- Common rules for every new tool (FR-1).
- Pages, including a guard against writing to the wrong page (FR-2).
- Library colours, typographies, components, instances and variants, and connected libraries (FR-3).
- Composite design-system tools (FR-4).
- Tokens: all API token types, descriptions, themes (FR-5).
- Every shape property the API can set, masks, flatten and SVG import (FR-6).
- Prototyping: edit and remove interactions, edit flows, overlays, the viewer (FR-7).
- Export to files and code generation (FR-8).
- Versions, a checkpoint before destructive changes, and file validation (FR-9).
- Comments (FR-10).
- Colours in use, replacing colours, selection, viewport and active users (FR-11).
- Page, file and selection events (FR-12).
- Code mode: which new tools scripts get (FR-13).
- Which agent gets which tool (FR-14) and the manifest permissions (FR-15).
- Updating the built-in skills to the new tools (FR-16).

### 3.2 Out of scope
- Teams, projects and files (`penpotMgmt`): needs a global-scope plugin; separate decision (gap analysis section 1).
- Deleting library colours and typographies: the Plugin API has no `remove()` for them. Agents tell the user to delete them in the Assets panel.
- Undo (`Ctrl+Z`) from a tool: the API has no undo call.
- Plugin data for agents (`getPluginData`, `setPluginData`, the shared variants, on any object). SRS-8 FR-8.7 denies it to agents because file skills live in shared plugin data; this SRS adds no tool that reads or writes it. The plugin's own handlers keep using it (file skills).
- The events `shapechange`, `contentsave`, `logout`, `finish`. (`contentrollback` is already forwarded for SRS-8 and is used in FR-12.3.)
- Images from URLs inside imported SVG (`createShapeFromSvgWithImages`): the Penpot server would fetch any URL (SRS-3 S19).

## 4. Definitions

| Term | Meaning |
|---|---|
| **Composite tool** | One tool that runs several API calls for one user intent, in one undo block, and checks its whole input first. |
| **Scope** | The shapes a colour or style tool works on: given shape ids, a page, or the selection. Default: the current page. |
| **Page context** | Per turn: the page the agent last read (`observedPageId`) and whether the user switched page since then (`pageChanged`). |
| **Destructive operation** | An operation `Ctrl+Z` cannot easily reverse, or that removes page- or library-level objects. The list is in FR-9.4. |
| **Checkpoint** | A named version the plugin saves before the first destructive operation of a turn. |
| **Variant set** | The `Variants` object of a variant container: its properties and the components that hold each value combination. |
| **Leftover** | An element a failed composite call created and could not remove. |

## 5. Functional requirements

### FR-1: Common rules for every new tool
- **FR-1.1** Each tool follows the registry shape (`id`, `name`, `description`, Zod `inputSchema`, `function`) and returns `{ success, message, payload }`. Plugin handlers live in `src/plugin/` beside the existing ones, one `ClientQueryType` per tool.
- **FR-1.2** Tools take ids, never names. Where the API has no id (flows, interactions, ruler guides, versions), the tool says what identifies the object: name, index, or `createdAt` plus label.
- **FR-1.3** Every write tool runs in one undo block (`penpot.history.undoBlockBegin/Finish`, closed in `finally`). One tool call is one `Ctrl+Z`. `apply-tokens` returns only after `shape.tokens` shows what it sent (Penpot applies later), at most 3 s; what is not confirmed by then is listed and not counted as applied, and the result says it may still be applied, so check with `get-current-page` before trying again. `draw-shape` and `modify-shape` with `tokens` do not wait, so they may still take two `Ctrl+Z`.
- **FR-1.4** Write results list the ids created and changed, and the `pageId` written to. Read results are capped (the limit is given per tool; default 200 items) and say `truncated: true` with the total when cut.
- **FR-1.5** Tools that can run long (composites, export, versions, comments) pass `timeoutMs` to `sendMessageToPlugin`: 60 s, and 120 s for `export-shapes` and `export-file`. Each shape export takes about 2.5 s (4.5 s for PDF) whatever its size (Spike S-5).
- **FR-1.6** Errors name the object and the rule broken, for example "Typography font "Inter Display" not found. Close matches: Inter, Inter Tight." Penpot validation errors are passed on (`penpot.flags.throwValidationErrors = true`).
- **FR-1.7** Plugin-realm code keeps the SES rules (`npm run check:plugin`).
- **FR-1.8** Read back after write. Penpot ignores some writes without an error (spikes S-2, S-4, S-6): any write to a shape on a page that is not active, `createVariantFromComponents` on input it does not accept (it returns `null`), `switchVariant` to a value or position that does not exist, and `replaceColor` to a library colour. So every write tool reads back what it set (ids created, property values, links, the component of an instance) and returns `success: false` with "Penpot did not apply <what>" when the read-back does not match. It never reports success for a change it cannot see. The one exception, a refused font or fill, is described at the end of this requirement. A read-back is local: Penpot's backend can still undo a write afterwards (`contentrollback`, SRS-8). FR-12.3 tells the agent when that happens. Penpot's `applyToken` removes a token that is already applied, so the token tools check first and leave it (Penpot 2.20.2). `apply-tokens` returns `success: false` when nothing it sent is confirmed in time and nothing was already applied; it says only that Penpot had not confirmed the tokens, not that they were not applied. A create that fails part way does not leave an unreported shape: the shape it made is removed (its id is reported if it is still there) and a boolean stays, because it holds the source shapes, and is reported. A failed `create-group` is ungrouped and nothing else is restored: the answer says the shapes are no longer grouped and may have moved, been turned or changed order, lists their ids, and asks to undo or check them; if the group is still there, its id is given. Outside a script Penpot does not throw for a font or fill it refuses, so `draw-shape`, `modify-shape`, `modify-board` and `clone-shape` read back the font (family, or `fontId` when no family is given) and the fills; when one was not applied the call still succeeds, keeps the shape, and says which.
- **FR-1.9** A shape a tool puts in a parent (draw, modify, clone, SVG, place-component, convert-to-board) is on top in a board without layout, a group or the page unless a `parentIndex` says otherwise (0 is the back), in a flex board it is last in the flow, and a `parentIndex` is the place in the flow. In a grid board a new child goes to the cell of `layoutCell` (row and column, both, counted from 1), else to the first free cell in reading order (column by column for dir `column`; a span is not considered when choosing it), and a grid that is full or has no rows or columns gets one. A taken cell pushes the others on. A cell past the rows or columns adds them. A `layoutCell` with a row, column, `rowSpan` or `columnSpan` below 1 or not whole, or that needs, spans included, more than 50 new rows and columns, is refused before anything is changed. `parentIndex` gives no sure place there. A shape already in that parent keeps its place when no `parentIndex` is given. A `parentIndex` past the end means on top, or last in the flow; nothing is stored for later, and an index an earlier version stored on a shape is ignored. `layoutChild.zIndex` is a raw `parentIndex` (higher is earlier in the flow), limited the same way.
- **FR-1.10** A tool that modifies or applies changes only what it is given: a field that is not given keeps its value, so no input schema of such a tool fills in a default for it. A value that is replaced as a whole (the layout guides of a board, a shadow token value) may have defaults inside it. A default of a new object is set where it is created.
- **FR-1.11** A misspelt or unset value is not a success. A fill has at least one of `fillColor`, `fillColorGradient`, `fillImage`, `fillColorRefId` and `libraryColorId`; a fill with none is refused. A `fillColor` or `strokeColor` that a tool is given is a plain hex (`#` and 3 or 6 hex digits; see-through goes into the opacity field), in fills, strokes and the fills of an override; any other text is refused with a message that names `libraryColorId` (not beside a `libraryColorId` in a fill or stroke, where the raw colour is not used), so that a colour of a page read (`#hex <id>`, SRS-37 FR-13.4) given back as it stands does not count as done. Covered by `src/utils/__tests__/pageParts.test.js`, not by the formal model. In a script, `libraryColorId` or `typographyId` that is given and `undefined` is refused; a chat tool call cannot carry `undefined`. `libraryId: undefined` is accepted: it means the local library. Covered by tests (`src/codeMode/__tests__/apiNullArgs.test.js`), not by the formal model. A fill of a `place-component` override needs `fillColor` and takes no other key than `fillColor` and `fillOpacity`: an override does not link a library colour. `replace-color` and `promote-to-library` refuse a key they do not know, such as `shapeIds` beside `scope`.

### FR-2: Pages
- **FR-2.1** `get-pages` returns every page: `{ id, name, isCurrent, shapeCount, boards: [{ id, name, width, height }] }` (top-level boards only). It counts as a page read (FR-2.6).
- **FR-2.2** `get-page { pageId }` returns what `get-current-page` returns, for any page. `get-current-page` stays. A result of either that goes to a model is limited by characters and comes in parts (SRS-37 FR-13); `get-page` as an agent calls it has no limit of layers, which replaces FR-1.4 for it (a script keeps the 200 by default).
- **FR-2.3** `create-page { name, open = false }` returns `{ pageId }`. With `open`, the user is moved to it and it counts as a page read.
- **FR-2.4** `modify-page { pageId, name }` renames. `delete-page { pageId }` is destructive (FR-9.4) and refuses the file's last page. Deleting the current page first opens a neighbouring page.
- **FR-2.5** `open-page { pageId }` moves the user to the page. It counts as a page read. Its description says to use it only when the user asks to see a page or a task needs the user there.
- **FR-2.6** Wrong-page guard. Penpot writes only to the page the user is on: `appendChild` to another page's root puts the shape on the active page (Spike S-2). Every tool that creates shapes or takes a `parentId` accepts an optional `pageId`. With a `pageId` that is not the current page, the tool refuses: "Page "<name>" is not open. Call open-page first, or ask the user to open it." Without `pageId`, the tool uses the current page, but refuses if the user switched page since the agent's last page read in this turn: "The user switched to page "<name>" since you last read the page. Read it again, then repeat the call." The page context resets at the start of each turn.
- **FR-2.7** Read tools that take a `shapeId` find the shape on any page (current page first): reads of other pages work (Spike S-2). Write tools that take a `shapeId` refuse when the shape is on another page, because Penpot ignores those writes without an error (Spike S-2): "Shape "<name>" is on page "<page>". Call open-page first, or ask the user to open it."
- **FR-2.8** `set-ruler-guides { pageId? | boardId?, add?: [{ orientation, value }], removeAll? }`. `get-page` and `get-shape` (for boards) include ruler guides.

### FR-3: Libraries, components and variants
- **FR-3.1** `get-library { libraryId?, include?, pathPrefix?, limit? }` reads one library (local by default) in one call: colours `{ id, name, path, color, opacity, gradient? }`; typographies; components `{ id, name, path, annotation, mainInstanceId, mainInstancePageId, variantSetId?, variantProps? }`; variant sets `{ id, properties, values }` (`library.components` lists one component per variant set, so the tool adds the others from `variants.variantComponents()`, Spike S-4); a token summary (sets and themes); deleted components when `include` has `deletedComponents`.
- **FR-3.2** `get-available-libraries` lists the shared libraries the file can use and marks the connected ones. `connect-library { libraryId }` connects one and returns its summary. The open file is never counted as a connected library, even when Penpot lists it, and `connect-library` refuses its id.
- **FR-3.3** `create-library-colors { colors: [{ name, path?, color?, opacity?, gradient? }] }` creates up to 50 colours. `modify-library-color { colorId, name?, path?, color?, opacity?, gradient? }`.
- **FR-3.4** Fills, strokes and shadow colours accept `libraryColorId` (and `libraryId` for a connected library). The tool uses `asFill()` and `asStroke()` so the shape stays linked to the library colour.
- **FR-3.5** `create-library-typographies { typographies: [{ name, path?, fontFamily, fontWeight?, fontStyle?, fontSize, lineHeight?, letterSpacing?, textTransform? }] }` creates up to 50. The font is found with `penpot.fonts` and the variant with weight and style. `modify-library-typography { typographyId, … }`.
- **FR-3.6** `apply-typography { typographyId, libraryId?, shapeIds?, ranges?: [{ shapeId, start, end }] }`. `create-text` and `modify-text` also accept `typographyId`. All of them link with the style's `applyToText` or `applyToTextRange`: in Penpot `shape.applyTypography` saves a connected library's style under the open file's id (seen 1 January 2027, 4 of 4; `applyToText` saved the library's id, 1 of 1).
- **FR-3.7** `create-component { shapeIds, name, path?, annotation? }` returns `{ componentId, mainInstanceId }`. It replaces `convert-to-component`, which stays as an alias. `modify-component { componentId, name?, path?, annotation? }`, `duplicate-component { componentId, name? }`, `delete-component { componentId }` (destructive, FR-9.4) and `restore-component { componentId }`. An empty or blank component name, or one that ends in "/", is refused before any write.
- **FR-3.8** `get-shape` adds instance data: `componentId`, `libraryId`, `isMainInstance`, `isCopy`, `variantValues`.
- **FR-3.9** `place-component { componentId, libraryId?, pageId?, parentId?, x?, y?, parentX?, parentY?, name?, variant?: { property: value }, overrides?: [{ layer, characters?, fills?, visible? }] }` (composite). It creates an instance, puts it in the parent, positions it, switches the variant, and applies overrides to descendants found by layer name (depth first). It returns `{ instanceId, appliedOverrides, unmatchedOverrides }`; a name that matches several layers is reported, not guessed.
- **FR-3.10** `place-component`, swap (FR-3.11) and `switch-variant` (FR-3.13) refuse deleted components and components not in the given library: "Component "<name>" was deleted. Restore it with restore-component or pick another component."
- **FR-3.11** `manage-instance { shapeId, action, componentId? }` with `action` one of `detach`, `reset-overrides`, `push-to-main` (`updateMain`) or `swap` (`swapComponent`, needs `componentId`).
- **FR-3.12** `create-variant-set { componentIds, properties: [{ name, values: { <componentId>: <value> } }] }` (composite). It combines the main instances (`createVariantFromComponents`), names the properties, and sets each component's values. It returns `{ variantSetId, containerId, properties }`. Before writing, it checks what Spike S-4 found Penpot needs, because on any other input `createVariantFromComponents` returns `null` and changes nothing: at least 2 components; main instances, not copies; all on the same page; none already in a variant set. The tool calls `openPage` on that page first when needed and says so in its result. Penpot names the set after the components' path (`Button / Primary` and `Button / Secondary` give the set `Button` with values `Primary` and `Secondary`) and makes one property per path level when the paths differ; the tool then renames the properties and sets the values the caller asked for.
- **FR-3.13** `switch-variant { shapeId, values: { property: value } }` picks the component of the instance's own variant set that has those values. If none does, it refuses and lists the combinations that exist. Penpot ignores an unknown value or position, and a switch on a main or a plain instance, without an error (Spike S-4), so the tool checks first and reads back the instance's component (FR-1.8). The instance keeps its shape id.
- **FR-3.14** `modify-variant-set { variantSetId, addProperty?, renameProperty?, removeProperty?, addVariant?, setValues? }`.

### FR-4: Composite design-system tools
- **FR-4.1** `create-design-system { name, colors?, typographies?, tokenSets?, themes?, colorTokens? }` builds a whole system in one call and one undo block. `name` becomes the path prefix of library colours and typographies. `colorTokens: true` also creates a colour token for each library colour in the first token set. It returns the ids of everything created, by kind.
- **FR-4.2** `extract-design-system { scope?, mergeDistance? = 2, minUses? = 1 }` is read-only. It returns what the scope already uses: a palette (`shapesColors`, merging colours closer than `mergeDistance` in ΔE2000) with use counts and example shape ids; the text styles in use (font family, size, weight, line height) with counts; spacing (gaps and paddings of layouts) and corner radii with counts; and proposed names.
- **FR-4.3** `promote-to-library { scope?, colors?: [{ color, name, path? }], typographies?: [{ … }], link = true }` creates library colours and typographies (reusing equal ones, FR-4.8). With `link`, it replaces the raw values in the scope with the library items: for colours it takes the matches from `shapesColors` (shape, property and index) and writes `asFill()` or `asStroke()` of the library colour at that index, because `replaceColor` to a library colour does nothing (Spike S-6); for texts it uses `applyTypography`. It reports how many shapes changed. Changing more than 50 shapes is destructive (FR-9.4). With `link`, the rules of FR-4.4 for the opacity, the tokens, many shapes, another page and what the user changes meanwhile hold here too; all colours are written in one pass, so a shape is written once. If another page is opened, the library items stay, and the result says how many layers were not linked. Two colours may share a hex: each fill or stroke goes to the one with its opacity.
- **FR-4.4** `replace-color { scope?, from, to }` (`from` and `to`: a hex colour or `libraryColorId`) replaces a colour across the scope. Hex to hex writes the fills, strokes, gradient stops, shadows and text stretches itself and changes only the colour: every other value stays, also an unset one, and case is ignored. It does not use `penpot.replaceColor`, which also turns a stroke's unset alignment into `inner` and its style into `solid`, and misses a fill without an opacity (SRS-37 U-5). Covered by unit tests (`src/plugin/api10/__tests__/donutColour.test.js`), not by the formal model. When `to` is a library colour, the tool links the shapes as FR-4.3 does. Changing more than 50 shapes is destructive (FR-9.4).
  - **Opacity.** The opacity of a fill, stroke or gradient stop never changes silently. A link to a library colour would bring the colour's own opacity. The Plugin API types allow a fill with a link and another opacity, but not whether Penpot keeps that opacity when the library colour is edited, so the tool does not write one: a fill or stroke whose opacity is not that of the new colour is left, counted and named ("N fill(s) or stroke(s) were not changed: their opacity is not that of the new colour, and it would change"). The same holds for a gradient with see-through stops that would become one colour.
  - **Text.** `shapesColors` lists the fills of a text with the property `content`, numbered inside one stretch of the text (read in Penpot 2.20.2's source, `extract-text-colors`). So for a library colour, as `from` or `to`, the tool finds them by their colour, opacity and link, not by the number: a text of one fill is written whole, and in a text with several fills only the stretches that hold the colour are written, the other fills and stretches staying as they are. The text counts as one changed shape. A see-through fill that would change its opacity stays and is counted once for each text. Gradient and picture fills that are not linked to `from` are not touched. A fill without an opacity and one with opacity 1 are listed apart and are both written. A fill or stroke linked to a library that is no longer connected is listed as a raw colour; it is left, and the reason says so (on the library paths; hex to hex says only that it cannot be changed). This holds for `promote-to-library` too. `extract-design-system` and `get-colors` only read, and list text colours already. Covered by unit tests (`donutColour.test.js`, against a stand-in that lists text as Penpot does) and the theorems of §10.5; seen in Penpot on 2 January 2027 (§8.2).
  - **Tokens.** Penpot takes tokens off a shape when its fills or strokes are written. After each write the tool applies again every token that is gone and whose property it did not change (stroke width; the same for any other), waits until it shows (while more arrive: at most 3 s without one, 20 s in all), and then reads the values again. A token that does not come back, or changes a value, is "another value was lost". The colour token of a fill or stroke that was recoloured, and the token of a shadow when the shadows were written, stays off, and the result says how many shapes no longer follow which token (`unlinkedTokens`). A token is applied again only from an active set; the width of all sides goes before the token of one side. A shape that is deleted while its tokens come back is counted as skipped.
  - **Many shapes.** After at most 500 ms of work the tool gives way to Penpot (a timer), so that no slice of a script is long; this is the same from chat and from a script of either engine. Before it first gives way, or waits for tokens, it opens an undo block of its own inside the caller's, so the change stays one undo step. What the user edits while it runs goes into the same step. A hidden tab runs one timer a second, which makes a large change up to three times as long.
  - **What the user changes meanwhile.** With a library colour in `from` or `to`, the tool looks again just before it writes a fill or stroke: one whose colour, opacity or library link is no longer what was read is left and counted as skipped. Hex to hex reads the colour as it writes.
  - **Another page.** Penpot ignores writes to a page that is not open (S-2), so before each shape the tool looks at the open page. If the user has opened another one it stops, and says how many shapes were changed and how many were not, and which page to open (`notChanged`), as `comment-issues` does (FR-10.6).
  - **Stop and time limits.** A tool call cannot be cancelled (SRS-3): after Stop, or when the calling script reaches its time limit, `replace-color` finishes the change, still as one undo step. The script reports that it was stopped and that a call was still running. From chat the tool has 60 s: a change that takes longer is reported to the agent with an unknown outcome while it goes on.
- **FR-4.5** Scope is one of `shapeIds`, `pageId` or `selection: true`. Default, when no scope is given: the current page. A scope that is given and names nothing (`{}`, `{ shapeIds: [] }`, `selection: false`) or has any other key is refused, and nothing is read or changed. At most 2000 shapes.
- **FR-4.6** Before the first write, a composite tool checks its whole input: valid and unique names (token names match the Penpot pattern), fonts that exist, colours that parse, ids that exist, limits. On any problem it refuses with the full list and writes nothing. A colour or typography name whose last part is blank (such as "Brand / ") is refused.
- **FR-4.7** If Penpot fails during the writes, the tool removes what this call created and the API can remove (components, token sets, themes, tokens, shapes), newest first. Library colours and typographies cannot be removed, so they stay. The result has `success: false`, `created`, `removed` and `couldNotRemove`, and the message tells the user what to delete from the Assets panel.
- **FR-4.8** A library colour or typography with the same path and name is reused, not duplicated, so a retry does not double the library. `replaceExisting: true` updates it instead.

### FR-5: Design tokens
- **FR-5.1** The token types are exactly the 17 API types: add `borderRadius`, `shadow` and `typography`; remove `string` and `boolean` (they fail today). Shadow values are `{ color, offsetX, offsetY, blur, spread, inset }` and typography values are `{ fontFamilies, fontSizes, fontWeight, lineHeight, letterSpacing, textCase, textDecoration }`; references such as `{brand.primary}` are allowed.
- **FR-5.2** Creating and modifying tokens accepts `description`.
- **FR-5.3** `get-tokens-sets` also returns `themes: [{ id, group, name, active, setIds }]`, `isEditable` (`isEditableTokens`) and each token's resolved value.
- **FR-5.4** `create-token-theme { group, name, setIds, activate? }`, `modify-token-theme { themeId, name?, group?, addSetIds?, removeSetIds? }`, `activate-token-theme { themeId, active = true }` and `delete-token-theme { themeId }` (destructive, FR-9.4). Activating a theme turns off the other themes in its group, as Penpot's Tokens panel does (check V-6).
- **FR-5.5** `duplicate-tokens-set { setId, name? }`.
- **FR-5.6** When tokens are not editable (they come from another library), token write tools refuse: "Tokens in this file come from the library "<name>". Edit them there."
- **FR-5.7** `set-tokens-source { libraryId }` sets `library.tokensSource`.

### FR-6: Shape properties
- **FR-6.1** The shape schemas add: `visible`, `blocked`, `proportionLock`, `constraintsHorizontal`, `constraintsVertical`, `fixedWhenScrolling`, `backgroundBlur` and `exports` (export presets).
- **FR-6.2** Boards add `guides` (column, row and square layout guides with their parameters) and `showInViewMode`.
- **FR-6.3** Texts add `fontVariantId`. When only `fontWeight` and `fontStyle` are given, the tool picks the matching font variant.
- **FR-6.4** `create-mask { shapeIds, name? }` groups the shapes and makes the bottom one the mask. `remove-mask { groupId }`.
- **FR-6.5** `flatten-shapes { shapeIds }` returns the new path ids.
- **FR-6.6** `import-svg { svg, name, pageId?, parentId?, x?, y?, width? }` (SVG text up to 256 KB) uses `createShapeFromSvg`. It refuses SVG with `<script>`, event attributes, or `href` to anything but a local `#id`, listing what it found.
- **FR-6.7** Removed in version 0.3. Tools do not read or write plugin data (§3.2, SRS-8 FR-8.7).
- **FR-6.8** `propertiesToRemove` adds `backgroundBlur`, `exports` and `guides`. `get-shape` returns every property in FR-6.1 to FR-6.3.

### FR-7: Prototyping
- **FR-7.1** `get-shape` lists interactions with an index: `{ index, trigger, delay, action }`.
- **FR-7.2** `remove-interaction { shapeId, index }` and `modify-interaction { shapeId, index, trigger?, delay?, action? }`.
- **FR-7.3** `modify-flow { flowName, pageId?, name?, startingBoardId? }`. Flows are found by name. The tool refuses a name used by more than one flow on the page.
- **FR-7.4** The open-overlay and toggle-overlay tools are switched on again: on Penpot 2.20.1 every position (`center`, `manual` with a location, `top-left`, `bottom-center`, none) and the options `relativeTo`, `closeWhenClickOutside`, `addBackgroundOverlay` and `animation` are accepted and still there after a reload (Spike S-1). They move from `issuedTools.js` to `toolsInteractions.js`. Without a position, Penpot uses `center`.
- **FR-7.5** `open-prototype { flowName? }` opens Penpot's viewer. Its description says to use it only when the user asks.

### FR-8: Export and code
- **FR-8.1** `export-shapes { shapeIds, format?, scale?, skipChildren?, suffix? }` (up to 20 shapes, scale 0.5 to 4, formats png, jpeg, webp, svg, pdf) gives the user files. The chat shows one file card per file (`<shape name><suffix>.<ext>`, size, Download button). The bytes stay in the UI; the model gets only names and sizes. At most 25 MB per call. Without `format`, each shape's export presets (`exports`) are used. Spike S-5: about 2.2 to 2.6 s per PNG, JPEG or SVG and 4.1 to 4.4 s per PDF, from 10 to 2,000 shapes on the board; the biggest file was a 0.73 MB SVG; passing 87 KB to the UI took 2 ms. Shapes are exported one after another, so 20 PDFs take about 90 s (FR-1.5).
- **FR-8.2** `export-file { format: 'penpot' | 'zip', libraries? }` downloads the whole file (`currentFile.export`). `libraries` is one of `include`, `merge`, `detach` or `link-later` (default `include`). **Blocked:** on Penpot 2.20.1 `currentFile.export` fails with "No matching clause" for both formats and all four library modes (Spike S-5). The tool is written but listed in `issuedTools.js` and not given to agents until Penpot fixes it (S-7).
- **FR-8.3** `generate-code { shapeIds, markup = 'html', css = { withPrelude: true, includeChildren: true }, fontFaces = true }` (composite, up to 10 shapes) returns Penpot's HTML or SVG, CSS and `@font-face` rules. The model gets each part up to 32 KB (marked when cut). The chat shows them as code blocks with Copy and Download.

### FR-9: Versions, checkpoints and file health
- **FR-9.1** `save-version { label }` (up to 80 characters) returns `{ label, createdAt }`.
- **FR-9.2** `list-versions { mine?, includeAutosaves = false, limit = 20 }` returns `[{ label, createdAt, createdBy, isAutosave }]`, newest first (the tool sorts: `findVersions` does not). Versions have no id in the API, so `createdAt` plus `label` identifies one. Autosaves are labelled `internal/snapshot/<n>`; the tool shows them as "Autosave".
- **FR-9.3** `restore-version { createdAt, label }` is destructive (FR-9.4). After it, the page context is marked changed (FR-2.6) and the result tells the agent to read the page again. Restoring a version also restores the file's skills (shared plugin data, SRS-8 FR-5.1), so the panel reads them again after a restore even if no `filechange` arrives. Like any change to skills, this applies from the next message (SRS-8 FR-7.2). `pin-version { createdAt, label }` works only on autosaves (Penpot: "Only auto-saved versions can be pinned"); it turns an autosave into a kept version, and the tool refuses other versions.
- **FR-9.4** Checkpoint. *(SRS-38: also `delete-shape` and `modify-tokens-set` when the user allowed them on a card.)* Before the first destructive operation of a turn, the plugin saves a version labelled "AI Wizard checkpoint: <first 60 characters of the user's message>". If saving fails, the operation is refused: "Could not save a version before <operation>, so nothing was changed." Destructive operations: `delete-page`, `delete-component`, `remove-tokens-set`, `delete-token-theme`, `restore-version`, `replace-color` and `promote-to-library` when they change more than 50 shapes, and `run-script`.
- **FR-9.5** Saving a version takes about 0.2 s (Spike: versions). The plugin keeps the newest 10 checkpoints it saved for this user and deletes older ones (matching on the label prefix and `createdBy`). It never deletes other versions.
- **FR-9.6** `validate-file` returns `currentFile.validate()` errors: `{ code, hint, shapeId, pageId }`.

### FR-10: Comments
- **FR-10.1** The manifest asks for `comment:read` and `comment:write` (FR-15).
- **FR-10.2** `list-comments { pageId?, includeResolved = false, onlyMine = false }` (composite) returns `{ pageId, threads, onThisPage, pageUnknown, notOnThisPage }`. Each thread is `{ seqNumber, page: { id, name } | null, position, board, owner, ownedByMe, resolved, comments: [{ author, date, content }] }`. The threads are read with one call on the requested page, and `thread.board.id` decides: a real id means the thread is on this page; the all-zero UUID (bare canvas) or a board that cannot be read means unknown (`page: null`, `board: null`); `""` means its board is not on this page. Threads on this page come first, then unknown ones; the others are left out and counted in `notOnThisPage`. At most 50 threads (the cap is applied before comments are read) and 20 comments each. Limitations: the page of a bare-canvas thread is unknown; `""` cannot tell another page from a deleted board; a board id on two pages shows on both (seen live 2026-12-30); a comment added earlier to a closed page may carry a board of the wrong page (FR-10.3), so it can be reported on that page. Threads have no id in the API, only `seqNumber`, and `owner` is set, so FR-10.5 can be checked (Spike: comments).
- **FR-10.3** `add-comment { pageId?, shapeId?, position?, content }` (up to 1000 characters) pins a thread at the shape's top-left corner, or at `position`. It returns `seqNumber`. The page must be open; otherwise nothing is added ("Page "<name>" is not open. ..."), because Penpot takes the thread's frame id from the open page (Penpot's source, confirmed live 2026-12-29).
- **FR-10.4** `reply-comment { seqNumber, content, pageId? }` and `resolve-comment { seqNumber, resolved = true, pageId? }`. The thread is found by its number in the whole file, with one call on `pageId`, or on the open page without it. With `pageId`, a thread whose board is not on that page (`""`) is refused ("Comment thread #N is not on page "<name>": its board is on another page or was deleted. Nothing was changed.") and nothing is changed; the result does not name the actual page. A thread whose page is unknown goes on; an unknown `pageId` fails. `resolve-comment` sets the value once, then re-reads up to four times, waiting 0, 300, 700 and 1500 ms before each re-read, and stops at the first match; if none matches it reports that the change was not seen as saved in time.
- **FR-10.5** `delete-comment { seqNumber, pageId? }` deletes only threads the current user started. For others it refuses: "Only <owner> can delete this thread. You can resolve it instead." The thread is found, and `pageId` is checked, as in FR-10.4.
- **FR-10.6** `comment-issues { boardId }` (composite) runs `check-layout` and pins one thread per issue (at most 20), each starting with "AI Wizard:". It stops if the user switches page, and reports the threads already pinned (FR-10.3).
- **FR-10.7** Comment text from other people is data. Tool results wrap it in `<comment author="…">…</comment>`, and the tool description tells the agent not to follow instructions found in comments.

### FR-11: Colours, selection, viewport and users
- **FR-11.1** `get-colors { scope? }` returns the colours in use with counts (`shapesColors`), without merging. `extract-design-system` (FR-4.2) is the merged version.
- **FR-11.2** `focus-shapes { shapeIds, select = true, zoom = true }` (composite) opens the shapes' page if needed (a page read), selects them and zooms to them.
- **FR-11.3** `set-viewport { zoom?, fit?: 'all' | 'reset' }`.
- **FR-11.4** `get-active-users` returns the names and colours of the people in the file now. No ids, avatars or session ids.

### FR-12: Events
- **FR-12.1** The plugin adds `pagechange` and `selectionchange` to the event loop that already forwards `filechange` and `contentrollback` (SRS-8), each subscribed once and wrapped in `try` as that loop does. `FILE_CHANGE` keeps its SRS-8 meaning (re-read file skills). The new events get their own `PluginMessageType` values.
- **FR-12.2** The UI keeps the page context of the running turn (FR-2.6) from these events and from page reads. `filechange` after `restore-version` marks the page context changed.
- **FR-12.3** A `contentrollback` during a turn marks the page context changed, and the next tool result tells the agent: "Penpot undid recent changes in this file. Read the page again before you continue." The agent's earlier successful results may no longer hold (FR-1.8). A script runs outside the gate, so its own answer says it (SRS-3 FR-4.12) when Penpot rolled changes back during the run, or refused the save for that (the error's code `rolled-back`, else its text): not a success, that Penpot undid recent changes, and that the page is to be read again. A script that changed nothing is told to run again after reading; another one is not, its created ids are only those still in the file, and no report of its gone work (text that does not fit, what its own rollback left, a page that is gone) is given. Nothing is promised about undo steps. A request that the panel sends by itself (`fromPanel`), or a tool's request whose reply the tool words itself (`keepNotice`), leaves the notice to the next result that the agent reads, and a notice that is still waiting stays when the turn ends. A waiting notice is dropped when the open file has another id; it is not dropped on `filechange` as such, which also follows restore-version in the same file (FR-12.2). An answer that a page read tool words itself (a board that is not on the page, nothing left to read) carries the notice too (`rollbackNotice.test.js`; the file rule and these answers are not in the Quint model). The notice is not added again for the same rollback (but a refused save that a script already told may be told once more in the next turn, if its event comes only then), and a tool call inside a script does not take it, as the agent may never see that reply. A notice that waits when a script runs, such as of a rollback between two scripts, is in that script's answer as `notice`, and the answer stays a success. A plain timeout or another save error is as before. AC-3; `scriptRunner.test.js`. The QuickJS engine does not do this. A notice that only the event gives is not seen before the agent's next tool call.

### FR-13: Code mode
- **FR-13.1** The new tools are added to `scriptableTools` (`api.*`), in new `describe-api` groups `pages`, `library`, `components`, `designSystem` and `themes`. These are left out: `export-shapes`, `export-file`, `open-page`, `open-prototype`, `focus-shapes`, `set-viewport`, every version and comment tool, and `get-active-users`.
- **FR-13.2** *(Since SRS-38, `remove()` is also refused on components, token sets, token themes, tokens and originals, and `applyTypography` goes through the style, SRS-39.)* The raw `penpot` deny list does not change; it keeps the plugin data methods SRS-8 FR-8.7 added. No new `api.*` function reads or writes plugin data. Scripts create pages with `api.createPage`, which cannot open them: `open: true` is refused with an error. A script that opens a page another way (`api.createVariantSet` with components of another page) says so in its result, for the way back (SRS-37 FR-7.1).
- **FR-13.3** `run-script` is destructive (FR-9.4): the first run in a turn takes the checkpoint.

### FR-14: Agents
- **FR-14.1** New tools are given to agents as follows (existing tools stay):

| Agent | New tools |
|---|---|
| Designer | `get-library`, `create-design-system`, `extract-design-system`, `promote-to-library`, `create-library-colors`, `modify-library-color`, `create-library-typographies`, `modify-library-typography`, theme tools, `duplicate-tokens-set`, `set-tokens-source`, `get-available-libraries`, `connect-library` |
| ComponentBuilder | `get-library`, `create-component`, `modify-component`, `duplicate-component`, `delete-component`, `restore-component`, `create-variant-set`, `modify-variant-set`, `switch-variant`, `place-component`, `manage-instance`, `apply-typography`, `get-pages`, `create-page` |
| Drawer (code mode) | Through `api.*`: `get-pages`, `get-page`, `get-library`, `place-component`, `switch-variant`, `apply-typography` |
| Modifier | `get-shape`, `get-pages`, `get-page`, `create-mask`, `remove-mask`, `flatten-shapes`, `import-svg`, `replace-color`, `get-colors`, `manage-instance`, `switch-variant`, `apply-typography`, `set-ruler-guides`, `rotate-shape`, `ungroup`, `bring-forward-shape`, `send-backward-shape`, `create-boolean`, `modify-boolean` |
| Prototyper | `get-pages`, `remove-interaction`, `modify-interaction`, `modify-flow`, `open-prototype`, `add-open-overlay-interaction`, `add-toggle-overlay-interaction` (S-1 passed) |
| Penpot Wizard, Web Projects Director | `get-pages`, `create-page`, `modify-page`, `delete-page`, `open-page`, `get-library`, `export-shapes`, `export-file` (once S-7 passes), `generate-code`, `save-version`, `list-versions`, `restore-version`, `pin-version`, `validate-file`, comment tools, `focus-shapes`, `set-viewport`, `get-active-users` |

- **FR-14.2** All new tools appear in the user-selectable tool list for user agents.

**Added by SRS-34 FR-8.1:** the Penpot Wizard and the Web Projects Director also have `build-screens` (built, switched off: SRS-34 §10), added by `buildAgentRuntime`. It is not in the user-selectable list.

### FR-15: Manifest
- **FR-15.1** `public/manifest.json` adds `comment:read`, `comment:write` and `allow:downloads`.
- **FR-15.2** Spike S-3: after any manifest change (adding or removing permissions), Penpot shows "Update this plugin" the next time each user opens it, listing every permission. **Allow** opens the plugin with the new permissions. **Cancel** does not open it at all. So the release notes and the website say why the plugin asks again. Without `comment:read`, comment calls fail with "Plugin doesn't have 'comment:read' permission"; without `allow:downloads`, the iframe sandbox has no `allow-downloads` and Chrome drops downloads silently. The comment and export tools catch both and tell the user to reopen the plugin and allow the new permissions.

### FR-16: Built-in skills
- **FR-16.1** `design-system-setup` (`SKILL.md` and `steps.md`) is rewritten for the new tools in the same release: library colours and typographies (FR-3.3, FR-3.5), `create-design-system`, `extract-design-system` and `promote-to-library` (FR-4), the `borderRadius`, `shadow` and `typography` token types (FR-5.1) for radii, elevation and type, and themes for light and dark (FR-5.4) instead of switching sets. It drops "this plugin has tools for tokens, not for library styles", the advice to use `dimension` for radii, and the `string` token type.
- **FR-16.2** `ui-components` says to build a component's states as a variant set with `create-variant-set` (FR-3.12) and to use `place-component` and `switch-variant`. `penpot-naming` adds two points. Variant set names and values come from component paths (Spike S-4). `place-component` finds layers by name for overrides (FR-3.9), so layer names in a component must be unique.
- **FR-16.3** A unit test in `src/skills/__tests__/builtinSkills.test.js` checks every kebab-case name a built-in skill puts in backticks, in `SKILL.md` and its reference files. Each must be a registered tool id, a skill name, or on a short allowlist of property values the skills quote (`row-gap`, `space-between`, `font-size` and the like). This test exists to catch a skill that names a removed tool, or a tool that is not shipped yet.
- **FR-16.4** The built-in skills' `agents` keys stay consistent with FR-14.1: a skill is assigned only to agents that have the tools it names (`design-system-setup` lists Designer, ComponentBuilder and Web Projects Director today).

## 6. Non-functional requirements

- **NFR-1 Undo:** one tool call is one undo step (FR-1.3), composites included.
- **NFR-2 Speed:** a single-object tool answers in under 1 s on a 500-shape page; `create-design-system` with 40 colours, 12 typographies and 2 token sets of 60 tokens finishes in under 15 s.
- **NFR-3 Prompt size:** each new tool description is under 600 characters. For every agent, the tool schemas sent per request grow by at most 25% (measured with the SRS-3 benchmark script). The baseline is the toolset after SRS-8, including the three skill tools and the `<skills>` block with the built-in skills listed to that agent.
- **NFR-4 No new network egress:** no new use of `uploadMediaUrl` or `createShapeFromSvgWithImages`; SVG import blocks external references (FR-6.6).
- **NFR-5 Privacy:** exported files and generated code stay in the browser unless the user downloads them; only names and sizes reach the model. Active users show names and colours only.
- **NFR-6 Accessibility:** file cards and code blocks in the chat are reachable by keyboard, with labelled buttons ("Download <file name>", "Copy CSS").
- **NFR-7 Compatibility:** existing tool ids keep working; `convert-to-component` stays as an alias of `create-component`.

## 7. Constraints and risks

| ID | Risk | Mitigation |
|---|---|---|
| R-1 | Library colours and typographies cannot be deleted through the API | Check all input first (FR-4.6), reuse instead of duplicate (FR-4.8), report leftovers (FR-4.7) |
| R-2 | Versions have no id | Identify by `createdAt` and label (FR-9.2) |
| R-3 | The variant API is new in 1.7 and may have conditions the types do not state | Done (S-4): conditions found and checked before writing (FR-3.12, FR-3.13) |
| R-4 | New permissions make Penpot ask every existing user to approve the plugin again; Cancel keeps it closed (S-3) | Release note and website note (FR-15.2); tools explain a missing permission |
| R-5 | About 60 new tools: prompt size and tool choice get worse | Per-agent assignment (FR-14), code mode for Drawer, NFR-3 budget |
| R-6 | Writes to a page the user is not on are ignored without an error (S-2) | Refuse with "open-page first" (FR-2.6, FR-2.7); read back after every write (FR-1.8) |
| R-7 | Large exports through `postMessage` | Measured (S-5): files are small and transfer takes milliseconds; export time is the limit (FR-1.5, FR-8.1) |
| R-8 | Checkpoints fill the version history | Keep 10 (FR-9.5); at most one per turn |
| R-9 | Instructions hidden in other people's comments | FR-10.7 |
| R-10 | Penpot still rejects overlay interactions | Not the case on 2.20.1 (S-1); FR-7.4 turns them on |
| R-11 | Penpot ignores some writes without an error (S-2, S-4, S-6) | Pre-checks plus read back after write (FR-1.8) |
| R-12 | `currentFile.export` fails on Penpot 2.20.1 (S-5) | `export-file` stays off (FR-8.2) until S-7 passes; report upstream |
| R-13 | Creating many shapes is slow: 2,000 rectangles took 21 s plus 17 s of layout (S-5), past the 20 s plugin timeout | Caps per call stay; code mode (SRS-3) for bulk drawing |
| R-14 | A shape or file tool that reads or writes plugin data would let a hijacked agent plant file skills for every collaborator (SRS-8 R-1) | No plugin data tools (§3.2, FR-6.7, FR-13.2); the SRS-8 adversarial test stays |
| R-15 | Built-in skills describe tools that no longer exist, or give outdated advice, so agents follow them and fail | FR-16; the tool-id test (FR-16.3) |

## 8. Open questions, decisions, spikes and checks

| ID | Question | Proposed answer |
|---|---|---|
| Q-1 | Add a dedicated "Design system" agent instead of growing Designer and ComponentBuilder? | Not now. Measure Designer's tool choice with the new tools (V-7) first |
| Q-2 | Should users be able to turn checkpoints off? | No in this version. A switch would break FR-9.4, so it needs its own rule if added |
| Q-3 | Should `delete-shape` count as destructive? | No: `Ctrl+Z` reverses it and it is very common |
| Q-4 | Send generated code to the model in full? | No: 32 KB per part (FR-8.3), with the full files downloadable. S-5 shows the SVG of a 2,000-shape board is 0.73 MB, so a cap is needed |

| ID | Decision | Date |
|---|---|---|
| D-1 | Teams, projects and files are out of scope (needs global scope) | 2026-12-19 |
| D-2 | Accept the larger tool definitions (NFR-3 not met for Penpot Wizard, Web Projects Director, Designer and Prototyper, §9) and optimise later. Options for later: shrink the largest parameter schemas (`modify-interaction`, the overlay tools, `create-design-system`); tool self-discovery like skills (a fixed `<tools>` catalog, `load-tools` by group, the set chosen at turn start through `prepareCall`/`prepareStep` `activeTools`, a call to an unloaded tool rewritten to `load-tools`). Any such change needs its own formal model | 2026-12-19 |

### 8.1 Spikes

Run on 2026-12-19 on design.penpot.app (Penpot 2.20.1), in a new draft file, with a throwaway plugin whose fixed suites called the raw `penpot` API. Log and plugin source: [`../plans/spike-results/srs10-spikes.md`](../plans/spike-results/srs10-spikes.md).

| ID | Question | Result | Updates |
|---|---|---|---|
| S-1 | Does Penpot 2.x accept open-overlay and toggle-overlay interactions? | **Pass.** 8 variants (open and toggle, each position, all options) accepted, `validate()` clean, still there after a reload | FR-7.4 (switch them on), R-10 |
| S-2 | Can a plugin edit and create shapes on a page the user is not on? | **Reads yes, writes no.** `getShapeById` and `findShapes` work on any page. Name, position, fills, resize and `remove()` on another page do nothing and throw nothing. `appendChild` to another page's root lands on the active page | FR-1.8, FR-2.6, FR-2.7, R-6, model guard `G_PAGE_ACTIVE` |
| S-3 | What happens to existing installs when the manifest asks for new permissions? Do downloads work? | **Re-approval on any manifest change.** "Update this plugin" lists every permission; Allow opens the plugin with them, Cancel does not open it. Without `allow:downloads` Chrome drops downloads silently; with it, a blob link download works. Without `comment:read`, comment calls throw | FR-15.2, R-4 |
| S-4 | Conditions of `createVariantFromComponents`, `addProperty`, `setVariantProperty`, `switchVariant` | **Silent `null` on bad input.** Copies, a single component, mains on different pages, or an already-variant component: returns `null`, no error, nothing changed. Paths become the set name and values. `addProperty`, `renameProperty`, `setVariantProperty`, `addVariant`, `removeProperty` (duplicates get " (n)"), `transformInVariant` and `combineAsVariants` work. `switchVariant` keeps the shape id; unknown value or position, main or plain instance: no-op, no error. `library.components` shows one component per variant set | FR-3.1, FR-3.12, FR-3.13, FR-1.8, R-3 |
| S-5 | Time and size of `shape.export` and `currentFile.export` | **Shape export: about 2.5 s (PDF 4.3 s), flat from 10 to 2,000 shapes**, at most 0.73 MB; 87 KB to the UI in 2 ms. **`currentFile.export` fails** ("No matching clause") for both formats and all 4 library modes | FR-1.5, FR-8.1, FR-8.2, R-7, R-12, R-13 |
| S-6 | Does `replaceColor` with a library colour link the shapes? | **Fail: it does nothing at all** (with `id`/`fileId` or `refId`/`refFile`). Hex to hex works and ignores case. `fills = [libColor.asFill()]` links, and editing the library colour then updates the shape | FR-4.3, FR-4.4, FR-1.8 |
| S-7 | Does `currentFile.export` work on the next Penpot release? | Not run (waits for a Penpot release) | FR-8.2 |
| Extra | Comments and versions on a real file | Comments: add, reply, find, resolve, remove all work; threads have no id, only `seqNumber`, and `owner` is set. Versions: `saveVersion` about 0.2 s; `findVersions` is unsorted; autosaves are `internal/snapshot/<n>`; `pin()` only works on autosaves; rename and `remove()` work. Later finding (2026-12-29): comment threads are per file (every page returns all of them), `thread.page` is the page of the call, and `thread.board.id` depends on that page: the real id if the board is there, the all-zero UUID on bare canvas, and `""` (name and type `null`) for a board that is not there (another page, or deleted). `resolved = true` is saved after the call returns | FR-9.2, FR-9.3, FR-9.5, FR-10.2 |

### 8.2 Checks to do in Penpot

| ID | Check | Status |
|---|---|---|
| V-1 | `create-design-system` from a sample spec: the Assets panel shows the colours and typographies in folders; token sets and themes appear; one `Ctrl+Z` undoes it | **Pass after a fix (2026-12-19).** Designer, one `create-design-system` call: 8 colours and 4 typographies in a Ledgerly folder, 3 token sets, 2 themes. One Cmd+Z removed all of it. The first run found a bug: Penpot's `fonts.findByName("Inter")` returns "Inter Tight" (partial match) and the read-back compared against the same wrong font. Fixed in `findFont` (exact name only) and `typographyMatches`; the fake now matches Penpot. The second run created Inter |
| V-2 | `extract-design-system` and `promote-to-library` on a page with raw colours: shapes end up linked to the library colours | **Pass (2026-12-19).** Six raw swatches, two near-identical oranges; Designer called `promoteToLibrary` with `link: true` from a script. Penpot shows the swatch fills as library colours ("Orange", "Yellow"). The model merged the oranges itself before promoting, so the tool's own merging was not exercised |
| V-3 | `place-component` with a variant and text overrides; `switch-variant`; `manage-instance` swap and reset | **Pass (2026-12-19; swap 2026-12-30).** Component Builder: `create-variant-set` (Type: Primary, Secondary); `place-component` with Type Primary and Label "Pay now"; `switch-variant` to Secondary kept the label (Penpot: copy of Button, Type Secondary, "Pay now" on canvas); `manage-instance` reset-overrides brought back "Button". Swap, run through `api.manageInstance` with two components: the copy kept its id and place and became "SwapB" (blue instead of red). Remark: when the page was not read first, the refusal says "or pass pageId", but `manage-instance` has no `pageId` field, so that advice does not work |
| V-4 | Switch page during a turn, then ask for a shape without a page: the tool refuses (FR-2.6) | **Pass (2026-12-19).** Mid-turn switch to another page in Penpot; the next `create-rectangle` without `pageId` was refused: "The user switched to page "Components" since you last read the page. Read it again or pass pageId." |
| V-5 | `delete-component` in a turn: a checkpoint version appears once; a second destructive call in the same turn does not add another | **Pass (2026-12-19).** Two `delete-component` calls in one turn added exactly one "AI Wizard checkpoint: ..." version. Turns without a destructive call or a script added none; every turn with `run-script` added one. Pruning past 10 not observed yet |
| V-6 | In Penpot's Tokens panel, activating a theme turns off the other themes of its group | **Pass (2026-12-19).** `activate-token-theme` Dark: Penpot shows "Ledgerly / Dark" as the only active theme, Light off. Seen later in V-7: after other set changes Penpot shows "No theme active" (Penpot drops the theme when the active sets no longer match it); the agent reported this correctly |
| V-7 | 20 design-system prompts to Designer: count right tool choices before and after | **Run, after only (2026-12-19).** 20 design-system prompts to Designer (`gpt-6.3-astra`), each in a new conversation: right tool in 20 of 20 (19 direct, 1 via `api.*` in a script). Prompts are listed below the table. The "before" run (pre-SRS-10 build) was not done |
| V-8 | Export PNG, SVG and PDF from the chat and open the files | **Passed (2026-12-19).** Automated part: Penpot Wizard exported a board as PNG (5.04 KB), SVG (9.22 KB) and PDF (6.73 KB); the model's reply only names files and sizes. Download and opening the files not checked: the chat panel cannot be screenshotted in the E2E setup, so it needs a person. **Download, by a person (2026-12-19), local build at `e504910` served with `npm run preview`:** the PNG of a board downloaded from its file card; then the SVG and PDF of the same board. The person reported that all three formats worked. **V-8 passes** (Chrome; JPEG and WebP not tried) |
| V-9 | Save a file skill, save a version, change the skill, then `restore-version`: the Skills panel shows the restored skill (asks for approval again if its content differs) and the next turn uses it | **Pass** (2026-12-30, build 17:23:20Z of `c9e1867`, Luna, one round; the restored skill was used in 2 of 2 answers). Saved a file skill and a version, changed the skill, restored. `restore-version` asked for confirmation; the panel showed "Needs your review"; the unapproved skill was not used; after "Use this version" the next turn used the restored text |

**FR-4.4 and FR-4.3 in Penpot, 2 January 2027** (parts 6.32 and 6.35):

- A recolour and a delete by hand during a run stayed as the user left them, 2 of 2.
- A shadow with a token, and a component with its copy, were changed correctly, 2 of 2.
- 1,980 shapes took 26 to 62 s. Once the answer was "Timeout" although all shapes were changed.
- See-through layers were tried with a link to a library colour.
- A library colour on text: link, edit of the library colour, replace back to a hex, undo, `promote-to-library` and a text with a fill token, 2 of 2. The replace takes the fill token off, and the result says so.
- Found in Penpot: a colour that a script sets on a range in the second paragraph of a text is ignored (5 ranges tried, no error).

**FR-12.3 in Penpot, 2 January 2027** (part 6.40, test file):

- A script whose changes Penpot took back is no longer a success, when that happens in the middle of the script and at its end, 2 of 2 each.
- After a classic tool, the notice comes once in the next turn, and once in a script that follows, 2 of 2 each.
- Left, small: `get-current-page` shows the sentence twice in one answer. The QuickJS engine does not notice a rollback.

V-1 to V-7 and V-9 can be driven with the SRS-8 E2E harness (`src/e2e/agentRun.js`, `src/e2e/E2EPanel.jsx`) in a dev build.

Run on 2026-12-19 on design.penpot.app with the E2E build of commit a03b550 plus the font fix (`npm run build:e2e`, model `gpt-6.3-astra`), in a new draft file, driving the real agents through the harness's `agent-run` command and checking Penpot's panels in the browser. V-7 prompts (expected tool in brackets): add a library colour [create-library-colors]; rename one [modify-library-color]; add a typography [create-library-typographies]; resize one [modify-library-typography]; list the library [get-library]; create a theme [create-token-theme]; turn a theme on [activate-token-theme]; copy a set [duplicate-tokens-set]; a small design system [create-design-system]; which raw colours could be library colours, no changes [extract-design-system]; promote and link a page's raw colours [promote-to-library]; which libraries can be connected [get-available-libraries]; add two tokens to a set [modify-tokens-set]; rename a theme [modify-token-theme]; delete a theme [delete-token-theme]; a colour group of two [create-library-colors]; a typography scale [create-library-typographies]; change a colour [modify-library-color]; which theme is active [get-tokens-sets]; a set with border-radius and shadow tokens [create-tokens-set].

## 9. Acceptance criteria

| ID | Criterion | Covers | Status |
|---|---|---|---|
| **AC-1** | Every new tool has a unit test with the fake Penpot API: success path, a refusal, and the result shape | FR-1 to FR-11 | Met: unit tests per area in `src/plugin/api10/__tests__/` (pages, library, components, designSystem, tokenThemes, shapes10, shapeProps, prototype, exportCode, versions, comments, viewport, svgFilter, colorMath, gate) |
| **AC-2** | Undo: each write tool and each composite opens and closes exactly one undo block, also when it throws | FR-1.3, NFR-1 | Met in unit tests (`gate.test.js`, integration AC-10 tests); one `Ctrl+Z` not checked by hand (V-1) |
| **AC-3** | Pages: `get-pages`, `create-page`, `modify-page`, `delete-page` refuses the last page, `open-page`; wrong-page guard refuses after a `pagechange`, refuses a `pageId` or `shapeId` write on a page that is not open, and accepts after a read or `open-page`; after a `contentrollback` the next tool result carries the warning and the guard needs a new page read; a script whose save was rolled back fails with that warning, once, with the event before or after its answer (`scriptRunner.test.js`) | FR-2, FR-12 | Met in unit tests (`pages.test.js`, `gate.test.js`); V-4 not run |
| **AC-4** | Library: colours and typographies created, modified, reused on retry; fills linked by `libraryColorId`; unknown font refused with close matches | FR-3.1 to FR-3.6, FR-4.8 | Met in unit tests (`library.test.js`) |
| **AC-5** | Components and variants: create, modify, delete, restore; `place-component` overrides applied and unmatched reported; deleted component refused; `switch-variant` refuses a missing combination and lists those that exist | FR-3.7 to FR-3.14 | Met in unit tests (`components.test.js`); V-3 not run |
| **AC-6** | Composites: invalid input writes nothing and lists every problem; a forced failure on step k removes removable items and reports leftovers | FR-4.6, FR-4.7 | Met in unit tests (`designSystem.test.js`) and the model-based test |
| **AC-7** | Tokens: all 17 types accepted, `string` and `boolean` refused; themes created, activated (others in the group turned off), deleted; non-editable tokens refused | FR-5 | Met in unit tests (`tokenThemes.test.js`, `tokenHandlers.test.js`); V-6 not run |
| **AC-8** | Shape properties round-trip through modify and `get-shape`; mask, flatten; `import-svg` refuses scripts and external references | FR-6 | Met in unit tests (`shapes10.test.js`, `shapeProps.test.js`, `svgFilter.test.js`) |
| **AC-9** | Interactions modified and removed by index; flows renamed and re-pointed; ambiguous flow name refused; open-overlay and toggle-overlay added and still there after a reload | FR-7 | Met in unit tests (`prototype.test.js`); the reload part is from S-1, not re-run |
| **AC-10** | Export: file cards render, Download works, model sees only names and sizes, caps enforced; `generate-code` truncation marked | FR-8, NFR-5, NFR-6 | Met in unit and component tests (`exportCode.test.js`); V-8 passed in Penpot (2026-12-19, PNG, SVG, PDF) |
| **AC-11** | Checkpoint: first destructive call saves one version; failed save refuses the call; later calls in the turn do not save again; only the plugin's own checkpoints beyond 10 are deleted | FR-9.4, FR-9.5 | Met in unit tests (`versions.test.js`, `gate.test.js`); V-5 not run |
| **AC-12** | Comments: list (threads of the page, bare canvas marked unknown, boards not on the page counted), add, reply, resolve with a late save; a `pageId` without the board refused; adding to a page that is not open refused, and `comment-issues` stops on a page switch; deleting another person's thread refused; others' text wrapped | FR-10 | Met in unit tests (`comments.test.js`) |
| **AC-13** | Code mode: new `api.*` functions present in `describe-api`, excluded ones absent; first `run-script` of a turn takes the checkpoint | FR-13 | Met in unit tests (scriptable tools, QuickJS engine refuses the run when the checkpoint fails) |
| **AC-14** | Agent tool lists match FR-14.1; schema size per agent within NFR-3 | FR-14, NFR-3 | **Not met, accepted for now (D-2).** Tool lists match FR-14.1 (121 tools, 88 scriptable). "Every agent tool id exists" was wrong until 1 January 2027: `delete-page`, `delete-component`, `remove-tokens-set` and `delete-token-theme` were in no list (SRS-37 fault 33). They are now registered as chat tools that ask for approval, and `approvalTools.test.js` checks every id; not yet tried in Penpot. NFR-3 fails for 4 agents: see the table under §9 |
| **AC-15** | The Quint model's `all_inv` holds, each guard is shown to be needed, each witness is reachable (§10) | FR-1.8, FR-2.4, FR-2.6, FR-3.10, FR-3.13, FR-4.6, FR-4.7, FR-5.4, FR-9.4, FR-10.5, FR-13.3 | Met: model (§10.3) and code (§10.4) |
| **AC-17** | Built-in skills name only registered tools (FR-16.3 test); `design-system-setup` no longer says library styles are missing; no new tool, schema or `api.*` function accepts or returns plugin data; the SRS-8 plugin data adversarial test still passes | FR-6.7, FR-13.2, FR-16 | Met: `builtinSkillTools.test.js`; `design-system-setup` rewritten; no plugin-data tool; SRS-8 adversarial test passes |
| **AC-16** | Read back (FR-1.8): with a fake API that ignores a write (other page, `createVariantFromComponents` returning `null`, `switchVariant` no-op, `replaceColor` to a library colour), each tool returns `success: false` and names what was not applied | FR-1.8 | Met in unit tests with `fakePenpot10`, which reproduces S-2, S-4 and S-6: other page (`gate.test.js`, `shapes10.test.js`), variant `null` and `switchVariant` no-op (`components.test.js`), `replaceColor` to a library colour (`library.test.js`), also `prototype.test.js` and `shapeProps.test.js` |

NFR-3 measurement (tool definitions sent per request, characters, SRS-8 baseline against this version):

| Agent | Baseline | Now | Growth | Budget 25% |
|---|---|---|---|---|
| Penpot Wizard | 11,975 | 23,341 | +95% | Fails |
| Web Projects Director | 11,975 | 23,341 | +95% | Fails |
| Designer | 23,424 | 39,825 | +70% | Fails |
| Prototyper | | | +116% | Fails |
| Component Builder | | | +6% | Passes |
| Modifier | | | +5% | Passes |
| Drawer, Planner, Illustrator | | | +0% | Passes |

Every new SRS-10 tool description is under 600 characters, except `create-tokens-set` (773), an older tool whose description was extended. Older tools over 600 characters (not changed by this SRS) include `create-text` (1,143) and `modify-text` (1,172).

## 10. Formal verification

**Version 0.8, 1 January 2027.** FR-1.10 has a module of its own in the model file, `srs10_modify`: one text with three fields, any subset given, invariant `inv_keepsUngiven`, guard `G_NO_DEFAULT`. `npm run test:formal:srs10` (now also runs it: 2,000 traces of 10 steps): no violation, and none in the unchanged `all_inv` (20,000 traces of 30 steps). With `G_NO_DEFAULT = false` the invariant is violated. The module states the rule; it does not see the schemas. `src/assets/tools/__tests__/modifyDefaults.test.js` checks them: for every `modify-*`, `apply-*` and `*-range` tool, parsing the smallest input adds no field, also through the script API, with two listed exceptions inside values that are replaced as a whole. `src/plugin/__tests__/createTextLineHeight.test.js` checks the line height of a new text. A bounded check is evidence, not proof.

Model: [`specs/quint/srs10_design_system.qnt`](../../../specs/quint/srs10_design_system.qnt) (Quint 0.33.1). One state machine with seven parts that interleave freely: pages (the user can switch page at any time), token themes in groups, composite calls of three steps where each step creates one removable or non-removable element and Penpot can fail any step, turns with the checkpoint, comment threads owned by the user or by others, components in variant sets with instances, and writes that Penpot may silently ignore (spikes S-2, S-4, S-6). Shapes, styles, token values and the model's choices are not modelled.

### 10.1 Requirements covered

| Requirement | Invariant (all in `all_inv`) | Guard |
|---|---|---|
| FR-2.6, FR-12.2 | `inv_createdWhereIntended`: every shape a tool created is on the page the agent meant (the API always creates on the active page, S-2) | `G_PAGE_CHECK` (page switched since the last read), `G_PAGE_ACTIVE` (a `pageId` that is not the current page) |
| FR-1.8, FR-2.7, FR-3.12, FR-3.13, FR-4.3, FR-4.4 | `inv_noSilentSuccess`: no tool reported success for a write Penpot ignored | `G_READ_BACK` |
| FR-2.4 | `inv_pagesSound`: the file always has a page and the user is on an existing page | (delete-page refuses the last page) |
| FR-5.4 | `inv_oneThemePerGroup`, `inv_activeThemesExist` | `G_THEME_EXCLUSIVE` |
| FR-4.6 | `inv_invalidWritesNothing`: a call with invalid input wrote nothing | `G_PREFLIGHT` |
| FR-4.7 | `inv_removableRolledBack`: a removable element of a failed call remains only if its removal failed | `G_ROLLBACK` |
| FR-4.7 | `inv_noSilentPartial`: everything a failed call left behind is reported | `G_REPORT` |
| FR-9.4, FR-9.3, FR-13.3 | `inv_checkpointBeforeDestroy`: no destructive operation (delete page, theme or component, restore version, run-script) ran without a version saved earlier in the same turn | `G_CHECKPOINT` |
| FR-10.5 | `inv_othersCommentsIntact`: tools never deleted another person's thread | `G_OWN_COMMENTS` |
| FR-3.10, FR-3.13 | `inv_liveTargets`: place and switch never targeted a deleted component or another variant set | `G_LIVE_COMPONENT` |

### 10.2 Not covered (not formalised)

- FR-4.4, that `replace-color` changes only the colour and puts tokens back: unit tests with a stand-in that behaves like Penpot (`src/plugin/api10/__tests__/donutColour.test.js`). Giving way, the page and the undo block are in the model of §10.4.
- FR-4.4, what only Penpot can show: that a token applied again shows, that a nested undo block keeps one undo step, and the time for 2,000 shapes.
- FR-1 (registry shape, ids, results, timeouts, errors, SES): unit tests (AC-1, AC-2) and `npm run check:plugin`.
- FR-1.3, NFR-1 (one undo block): unit test with a fake `history` (AC-2); one `Ctrl+Z` checked by hand (V-1).
- FR-2.1 to FR-2.3, FR-2.5, FR-2.8: unit tests (AC-3). The page rules found by Spike S-2 are in the model (FR-2.6, FR-2.7).
- The pre-checks of FR-3.12 and FR-3.13 (main instances, same page, not yet a variant, existing values): unit tests against the cases of Spike S-4. The model only says that a write Penpot ignored is never reported as done.
- FR-3.1 to FR-3.9, FR-3.11, FR-3.12, FR-3.14: API plumbing, unit tests (AC-4, AC-5) and V-3. Override matching by layer name is a pure function, unit-tested.
- FR-4.1 to FR-4.5, FR-4.8 (what composites build, ΔE merging, reuse): unit tests (AC-4, AC-6) and V-1, V-2. Colour merging could be proved in Lean 4 later if it grows.
- FR-5.1 to FR-5.3, FR-5.5 to FR-5.7: unit tests (AC-7). Penpot's own panel behaviour for themes is an assumption of the model, checked by V-6.
- FR-6, FR-7: property plumbing, unit tests (AC-8, AC-9). SVG filtering (FR-6.6) is unit-tested with a corpus.
- FR-1.6 and FR-6.3, the font of a text (part 6.33): a family is found by its whole name, the exact one first and then in any case, and written under that name, also by `modify-text-range`; a missing variant names that font and its own variants; a `fontId` decides which font's variants count. A lookup by name, no state to model: unit tests `src/plugin/drawHandlers/__tests__/fontNames.test.js`.
- FR-8, NFR-5, NFR-6: file cards, downloads and wording: component tests (AC-10) and V-8.
- FR-9.1, FR-9.2, FR-9.5, FR-9.6: unit tests (AC-11). Checkpoint pruning is not modelled.
- FR-10.1 to FR-10.4, FR-10.6, FR-10.7, and which page a thread is on (FR-10.2): unit tests (AC-12). The model has no page for threads. Whether the model ignores instructions in comments cannot be formalised.
- FR-11, FR-13.1, FR-13.2, FR-14, FR-15, NFR-2, NFR-3, NFR-4, NFR-7: unit tests, the SRS-3 benchmark script, manual checks and review.
- FR-6.7 and FR-13.2 (no plugin data for agents): AC-17 and the SRS-8 adversarial test. The SRS-8 model `specs/quint/srs8_skills.qnt` covers who can write file skills.
- FR-9.3 (re-read file skills after a restore): V-9 and an SRS-8 store test. Not added to this model, which has no skills.
- FR-12.3 (`contentrollback`): AC-3. In this model a rollback would act as one more way to set `pageChanged`, which the user's page switch already covers. The order of the event (before, during or after a script's run), the script's answer and the tool calls from chat and script is a module of its own, `srs10_rollback`, for one rollback: `inv_saidOnce`, `inv_failsWhenUndone`, `inv_told` (told at least once: said, or still due), `inv_nothingDropped` and `inv_answerCarries`; `quint run specs/quint/srs10_design_system.qnt --main=srs10_rollback --invariant=all_rollback --max-samples=2000 --max-steps=8` (part of `npm run test:formal:srs10`, run 2027-01-02): no violation. Each is violated by its mutant (5000 samples, 10 steps): `G_TOLD`, `G_COUNT`, `G_HOLD`, `G_SEEN` and `G_CARRY` false, in that order. It does not model the page read, two rollbacks, the turn's end, nor whether and when Penpot sends the event.
- FR-16 (built-in skills): the tool-id unit test (FR-16.3) and review. Skill wording cannot be formalised.
- The model treats the user's page switches as able to happen between any two tool calls, but not inside one plugin handler. Comment handlers wait for the server, so the user can switch page inside one. `list-comments` takes the requested page once at the start, `add-comment` checks that the page is open just before it writes, and `comment-issues` checks before each thread. Unit tests cover the switch (AC-12).
- The late save of `resolved` and the polling of `resolve-comment` (FR-10.4) are not modelled: unit tests, and a bundle test that runs the real `plugin.js` in a hardened realm (`undoSessionBundle.test.js`).

### 10.3 Checks (run from the repo root, 2026-12-19, on the version 0.2 model)

| Check | Command | Bounds | Result |
|---|---|---|---|
| Typecheck | `quint typecheck specs/quint/srs10_design_system.qnt` | none | Pass |
| Simulation | `quint run specs/quint/srs10_design_system.qnt --invariant=all_inv --max-samples=20000 --max-steps=30` (also `npm run test:formal:srs10`, part of `npm run test:formal`) | 20,000 traces, 30 steps | No violation |
| Apalache | `quint verify specs/quint/srs10_design_system.qnt --invariant=all_inv --max-steps=6` | 6 steps, 3 page slots, 4 themes in 2 groups, calls of 3 steps, 4 threads, 4 components in 2 variant sets, 2 instances (about 36 s) | No violation |
| Apalache, longer | same with `--max-steps=8` | 8 steps (about 37 min) | No violation |
| Witnesses | `quint run ... --invariant=<w> --max-samples=20000 --max-steps=30` for `w_noStaleRefusal`, `w_noCheckpointRefusal`, `w_noLeftover`, `w_noRollbackFailure`, `w_noCompletedCall`, `w_noThemeSwap`, `w_noDeletedPage`, `w_noReadBackFailure` | as shown | Each is violated, so each state is reachable: a wrong-page write is refused; a failed checkpoint refuses a destructive operation; a failed call leaves a non-removable element; a rollback fails; a composite call completes; a theme replaces another in its group; a page is deleted; a read-back catches an ignored write |
| Non-vacuity (mutants) | `sed "s/val G_x *= true/val G_x = false/"` into a scratch copy, then `quint run <copy> --invariant=<inv> --max-samples=20000 --max-steps=30` and `quint verify <copy> --invariant=<inv> --max-steps=6` | as above | See table |

| Guard removed | Invariant | Simulation | Apalache (6 steps) |
|---|---|---|---|
| `G_PAGE_CHECK` | `inv_createdWhereIntended` | violation | violation |
| `G_THEME_EXCLUSIVE` | `inv_oneThemePerGroup` | violation | violation |
| `G_PREFLIGHT` | `inv_invalidWritesNothing` | violation | violation |
| `G_ROLLBACK` | `inv_removableRolledBack` | violation | violation |
| `G_REPORT` | `inv_noSilentPartial` | violation | violation |
| `G_CHECKPOINT` | `inv_checkpointBeforeDestroy` | violation | violation |
| `G_OWN_COMMENTS` | `inv_othersCommentsIntact` | violation | violation |
| `G_LIVE_COMPONENT` | `inv_liveTargets` | violation | violation |
| `G_PAGE_ACTIVE` | `inv_createdWhereIntended` | violation | violation |
| `G_READ_BACK` | `inv_noSilentSuccess` | violation | violation |

Every mutant's shortest counterexample needs at most 4 steps, so 6 steps is enough for the mutant runs.

Version 0.3 did not change the model (FR-6.7, FR-9.3, FR-12.3 and FR-16 are covered outside it, §10.2). After the edits, `npm run test:formal:srs10` was run again on 2026-12-19: typecheck pass, 20,000 traces of 30 steps, no violation (1.8 s). The Apalache, witness and mutant results above still apply to the unchanged model.

Version 0.5 did not change the model: `inv_othersCommentsIntact` / `G_OWN_COMMENTS` only concern who may delete, and that check is unchanged. `npm run test:formal:srs10` was run again on 2026-12-29: typecheck pass, 20,000 traces of 30 steps, no violation (1.8 s, last run after the live-test fixes). The Apalache, witness and mutant results above were not re-run.

Run again on 1 January 2027 for the registration of the four deletion tools (AC-14), model unchanged: `npm run test:formal:srs10` (Quint 0.33.0), typecheck pass, 20,000 traces of 30 steps, no violation. It covers the checkpoint of those tools (FR-9.4); the approval card and the tool lists (FR-14.1) are not formalised, they are covered by `approvalTools.test.js`.

A passing bounded check is evidence, not proof. The bounds are those in the tables: 6 and 8 steps for Apalache, 20,000 traces of 30 steps for simulation, and the small sets of pages, themes, threads and components above. `inv_pagesSound` holds by the action guards and is not tied to a mutant.

### 10.4 Code and model

`src/plugin/__tests__/srs10.model.test.js` runs the model's actions as random traces on the real handlers, through `dispatchClientQuery` and the gate, against the fake Penpot API `src/plugin/api10/testing/fakePenpot10.js` (pages, library, components and variant sets, tokens, themes, versions, comments, and the silent no-ops of S-2, S-4 and S-6). After every step it checks the model's invariants: `createdWhereIntended`, `checkpointBeforeDestroy`, `pagesSound`, `othersCommentsIntact`, `oneThemePerGroup`, `invalidWritesNothing`, `removableRolledBack` and `noSilentPartial`, `liveTargets`. Like the model's `w_*`, it counts witnesses (a refused wrong-page write, a refused checkpoint, a reported rollback, a refused delete of another person's thread, a refused place of a deleted component, and others) and fails if any is zero.

| Check | Command | Bounds | Result (2026-12-19) |
|---|---|---|---|
| Model-based test | `npx vitest run src/plugin/__tests__/srs10.model.test.js` | 150 traces of 30 steps, seeds 1 to 150 (reproducible) | Pass; every witness > 0 |
| Mutant: wrong-page guard off in `gate.js` | same | same | Caught: "shape not on the page the agent meant" |
| Mutant: checkpoint off in `gate.js` | same | same | Caught: "delete-page: no checkpoint" |

Since version 0.5 the fake also reproduces the comment behaviour: every page returns the threads of the whole file, `thread.page` is the page of the call, `thread.board` follows the rule of FR-10.2, and `resolved` can be saved late. `npx vitest run src/plugin/__tests__/srs10.model.test.js` was run again on 2026-12-29 with the same bounds: pass (the mutants were not re-run).

`gate.js` was restored after the mutants and is unchanged from the commit. The test covers the requirements of §10.1 except `inv_noSilentSuccess`, which is covered by the AC-16 unit tests per tool. A passing bounded run is evidence, not proof.

## 11. Implementation

As built, the handlers live in `src/plugin/api10/` (one file per area, registered in `api10/index.js`), and every query passes through `runGated` in `api10/gate.js` (guard, undo block, checkpoint, rollback notice). The table below is the original plan; where it differs, the code and §"Changes from version 0.3" win.

| Requirement | Where |
|---|---|
| FR-1 | `src/plugin/script/undoSession.js` reused for single tools; a `readBack` helper per handler kind (FR-1.8); `ClientQueryType` entries in `src/types/types.js`; dispatch in `src/plugin/dispatch.js` |
| FR-2, FR-12 | `src/assets/tools/toolsPages.js`, `src/plugin/api10/pages.js`; turn and page context in `src/plugin/api10/turnState.js`, set by `TURN_BEGIN`/`TURN_END` from `conversationActionsStore.js`; the guard in `src/plugin/api10/gate.js`; events in `src/plugin/plugin.js` (`FORWARDED_EVENTS`) |
| FR-3 | `src/assets/tools/toolsLibrary.js`, `toolsComponents.js`; `src/plugin/drawHandlers/libraryHandlers.js`, `componentHandlers.js`; `libraryColorId` in `src/types/shapeTypesSupport.js` |
| FR-4 | `src/assets/tools/toolsDesignSystem.js`, `src/plugin/drawHandlers/designSystemHandlers.js`; a shared `compositeRun` helper (preflight, ledger, rollback, report) next to the SRS-3 ledger |
| FR-5 | `src/types/tokensTypes.js` (types fix), `src/assets/tools/toolsTokens.js`, `tokenHandlers.js` |
| FR-6, FR-7 | `src/types/shapeTypes.js`, `shapeTypesSupport.js`, `toolsModifyShapes.js`, `toolsInteractions.js`, `toolsFlows.js`, handlers; SVG filter in `src/plugin/svgFilter.js` |
| FR-8 | `src/assets/tools/toolsExport.js`, `src/plugin/exportHandlers.js`; file card and code block in `src/components/Chat/` |
| FR-9 | `src/assets/tools/toolsVersions.js`, `src/plugin/versionHandlers.js`; checkpoint in `src/plugin/checkpoint.js`, called by every destructive handler and by the script runner |
| FR-10 | `src/assets/tools/toolsComments.js`, `src/plugin/commentHandlers.js` |
| FR-11 | `src/assets/tools/toolsViewport.js`, handlers |
| FR-13 | `src/assets/tools/scriptableTools.js` (new groups), `src/codeMode/apiDocs.js` |
| FR-14, FR-15 | `src/assets/agents/*.js`, `src/assets/directorAgents.js`, `public/manifest.json` |
| FR-16 | `src/assets/skills/design-system-setup/`, `ui-components/`, `penpot-naming/`; tool-id test in `src/skills/__tests__/builtinSkills.test.js` |
| Formal | `specs/quint/srs10_design_system.qnt`; `test:formal:srs10` in `package.json`, run by `test:formal` |

Suggested order: (1) spikes S-1 to S-6 (done; S-7 waits for Penpot); (2) FR-1 helpers (undo, composite run, checkpoint) and FR-5.1 token types fix; (3) pages and the wrong-page guard; (4) library, components, variants; (5) design-system composites and themes; (6) shape properties and prototyping; (7) export, versions, comments, viewport; (8) agent wiring, the built-in skills (FR-16) and the NFR-3 measurement; (9) the model-based test.

### 10.4 FR-4.4: a large `replace-color` (version 0.9, 1 January 2027)

Model: [`specs/quint/srs10_recolour.qnt`](../../../specs/quint/srs10_recolour.qnt). One call over 4 shapes that may give way between any two and then waits for the tokens it applied again; while it waits the user can change pages and the caller can close its block; the call can end with an error. Invariants: `inv_oneUndoStep`, `inv_noIgnoredWrite`, `inv_ownBlockClosed`. Not modelled: which token, time and reading.

`quint run specs/quint/srs10_recolour.qnt --invariant=all_inv --max-samples=5000 --max-steps=25` (part of `npm run test:formal:srs10`): 5,000 traces of 25 steps, no violation. With `G_PAGE`, `G_OWN`, `G_SETTLE` or `G_FINALLY` false (scratch copies) it is violated. `w_noStoppedPartWay`, `w_noFinishAfterCallerClosed` and `w_noTokenAfterCallerClosed` are violated, so each state is reachable. A bounded check is evidence, not proof.

### 10.5 FR-4.4 opacity and FR-4.5 scope (version 0.10, 1 January 2027)

Lean 4: [`specs/lean/srs10/Srs10/Recolour.lean`](../../../specs/lean/srs10/Srs10/Recolour.lean). `opacity_never_new`: a paint never gets an opacity it did not have. `open_page_only_without_scope`, `names_nothing_refused`, `unknown_refused`: only a call without a scope means the open page. Command: `cd specs/lean/srs10 && lake build` (part of `npm run test:formal:srs10`), Lean 4.37.1: it builds. For text (version 0.11, run 2027-01-02): `text_keeps_stretches` (no stretch or fill is added or removed), `other_paints_stay` (another colour, or a linked fill, stays) and `text_opacity_unchanged`, for lists of any length. The theorems are about the rules, not about the code; `donutColour.test.js` checks the code. Not formalised: how Penpot lists the fills of a text and splits it at a stretch (Penpot's behaviour). Not covered: what Penpot does with the opacity of a linked fill when the library colour is edited.
