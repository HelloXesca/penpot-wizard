# SRS-19: Diagnosis panel (was File hierarchy)

**Document ID:** SRS-19
**Title:** A panel, opened from the chat header, that shows the pages and layers of the open Penpot file as a tree, with expand and collapse, and a button per node that takes the user to that part of the design
**Version:** 0.3
**Status:** Implemented, merged to `main` (PR #21, `760c4b9`). Decisions D-1 to D-4 confirmed by the product owner. v0.3 (branch `fix/file-tree-header-icon`, not yet merged): the panel is renamed "Diagnosis" and the header button uses a stethoscope icon (D-5). Checks V-1 to V-4 passed in Penpot on 2026-12-30 (§8.1)
**Last updated:** 2026-12-20

## 1. Purpose

Users and agents talk about "the header of the pricing board" or "the card component". Today the plugin panel gives no view of how the file is built: the user has to leave the chat and use Penpot's layers panel, which shows one page at a time. This SRS adds a hierarchy panel to the chat: every page of the file, and under each page its boards, groups, component instances and other layers, in layer order. Each node can be expanded or collapsed, and a "go to" button opens the page, selects the layer and zooms to it.

## 2. Current state (before this SRS)

- The chat header (`src/components/Chat/Header/Header.jsx`) has three buttons: Settings, Conversation history, New conversation. Settings and History open panels (`src/components/SettingsPanel`, `src/components/ConversationHistoryPanel`), each with a nanostore (`settingsPanelStore.js`, `conversationHistoryPanelStore.js`). Exclusivity between the two is done in the header's click handlers only; `Chat.jsx` (auto-open when not connected) and `SettingsToggleButton` open Settings without closing History.
- The plugin can focus shapes: `FOCUS_SHAPES` (`src/plugin/api10/viewport.js`, SRS-10 FR-11.2) opens the shapes' page if needed, selects and zooms. The beauty panel uses it with `fromPanel: true` (SRS-15 FR-5.3). `OPEN_PAGE` opens a page.
- Reads of layers on pages other than the current one work (SRS-10 Spike S-2). `penpot.flags.naturalChildOrdering` controls child order (`withNaturalOrder` in `src/plugin/beautyTree.js`). Every property read is a round trip to Penpot (SRS-15 S-3).
- There is no query that returns the file's layer tree.

## 3. Scope

### 3.1 In scope
- A header button and a panel, exclusive with Settings and History.
- A read-only plugin query `GET_FILE_TREE` that returns all pages and their layer trees, capped.
- Expand and collapse, keyboard access, go-to per node, refresh, and loading, empty, error and truncated states.

### 3.2 Out of scope
- Live updates while the panel is open (D-2: the tree is read when the panel opens and on Refresh).
- Editing from the tree (rename, reorder, hide, lock, delete). The panel never writes to the design.
- Search or filter in the tree.
- Library components that are not placed on a page (the tree shows what is on the pages).
- Giving the tree to the agents as a tool (a later SRS may reuse `GET_FILE_TREE` for that).

## 4. Definitions

| Term | Meaning |
|---|---|
| Node | A page or a layer in the tree |
| Layer | A Penpot shape: board, group, component instance, text, rectangle, path, etc. |
| Layer order | The order of Penpot's layers panel: the top-most layer first |
| Go to | Open the node's page if it is not the current one; for a layer also select it and zoom to it |
| Truncated | The read left out some layers because of a cap (§5 FR-3.5) |

## 5. Functional requirements

### FR-1: Header button
- **FR-1.1** The chat header shows a "Diagnosis" button immediately left of the Settings button, with an outline stethoscope icon of the same size and style as the others' heroicons (`StethoscopeIcon` in `src/components/Chat/Header/StethoscopeIcon.jsx`, drawn on the Heroicons 24/outline grid because Heroicons has no stethoscope; D-5).
- **FR-1.2** Its hover title (shown in the header title area like the other buttons) and accessible name are "Diagnosis" / "Open diagnosis". When the panel is open the button becomes a close button (`XMarkIcon`, "Close diagnosis"), as Settings and History do.
- **FR-1.3** While the panel is open the header title reads "Diagnosis" and the session cost is hidden, as for Settings and History.

### FR-2: Panel open and close
- **FR-2.1** A store `src/stores/fileTreePanelStore.js` with the same API as the other panel stores: `$isFileTreePanelOpen`, `$isFileTreePanelClosing`, `openFileTreePanel`, `closeFileTreePanel`, `requestCloseFileTreePanel`, `toggleFileTreePanel`.
- **FR-2.2** The panel (`src/components/FileTreePanel/FileTreePanel.jsx`) is mounted in `Chat.jsx` next to the other two, rendered through a portal with the Penpot theme, `role="dialog"` and `aria-label="Diagnosis"`, and uses the same open and closing animation.
- **FR-2.3** At most one of Settings, History and Diagnosis is open. Opening any of the three closes the other two. This is enforced in the stores' `open*` functions, so it also holds for the auto-open in `Chat.jsx` and for `SettingsToggleButton`.

### FR-3: Reading the tree (plugin)
- **FR-3.1** A new query type `ClientQueryType.GET_FILE_TREE`, answered by `handleGetFileTree` in `src/plugin/fileTreeHandlers.js`. It is read only: it never writes a shape, page or flag (except that `naturalChildOrdering` is set and restored, as `withNaturalOrder` does), opens no page, changes no selection and is not an undo block.
- **FR-3.2** The result lists every page of the file, in file order: `{ id, name, isCurrent, children }`. `currentPageId` is returned too.
- **FR-3.3** Each layer node is `{ id, name, type, children? }` plus, when cheap to read: `component: { name }` for a component instance root (`isComponentInstance()` and `component()`), `isMainComponent: true` for a main component (`isComponentMainInstance()`), and `hidden: true` for a hidden layer. A failed read of an optional field leaves it out and never fails the query.
- **FR-3.4** Children are in layer order (top-most first), at every level, for every page.
- **FR-3.5** Caps: at most `maxNodes` layers in total (default 2000; pages do not count), no layer deeper than `maxDepth` (default 12; a page's top-level layers are depth 1), and a time budget `readBudgetMs` (default 4000 ms, measured with `Date.now()`). Payload values override the defaults within sane bounds.
- **FR-3.6** The read is breadth first over the whole file (all pages' depth-1 layers, then depth 2, and so on), so that when a cap is hit the tree keeps the top levels of every page and every layer in the result has its parent in the result.
- **FR-3.7** The result has `truncated: true` exactly when at least one layer was left out, with `truncatedReason` (`'maxNodes'`, `'maxDepth'` or `'time'`) and `nodeCount`. A node whose children were left out has `childrenTruncated: true` and, when known, `childCount`.
- **FR-3.8** The query passes the SRS-10 gate with no write metadata (`LEGACY_GATE` entry `{}`), and the panel sends it with `fromPanel: true` so it does not take the agent's rollback notice (SRS-15 R-1).

### FR-4: Tree view, expand and collapse
- **FR-4.1** The tree is rendered as `role="tree"`; each node is a `role="treeitem"` with `aria-level`, and nodes with children have `aria-expanded`. Children are in a `role="group"`.
- **FR-4.2** Each node with children has a chevron toggle (right when collapsed, down when expanded). Clicking it, or the node's name, expands or collapses the node. A node without children has no toggle.
- **FR-4.3** After a load the current page is expanded and every other node is collapsed. On Refresh, nodes that were expanded and are still in the new tree stay expanded; the current page is expanded.
- **FR-4.4** Each node shows a small type icon or label (page, board, group, component, text, other), its name (ellipsis when too long, full name in the `title`), and the component name for an instance when it differs from the layer name.
- **FR-4.5** Keyboard: the tree has one tab stop (roving `tabIndex`). Up and Down move between visible nodes, Right expands (or moves to the first child), Left collapses (or moves to the parent), Enter goes to the focused node.
- **FR-4.6** "Expand all" and "Collapse all" buttons in the panel toolbar act on the loaded tree.

### FR-5: Go to
- **FR-5.1** Every node shown has a go-to button (`ViewfinderCircleIcon`, accessible name "Go to <node name>"). Go-to is only possible on nodes of the loaded tree.
- **FR-5.2** For a layer, go-to sends `FOCUS_SHAPES` with `{ shapeIds: [id], select: true, zoom: true, fromPanel: true }`, as the beauty panel's Show does.
- **FR-5.3** For a page, go-to sends `OPEN_PAGE` with `{ pageId, fromPanel: true }`.
- **FR-5.4** When go-to fails (the layer or page was deleted, Penpot did not apply it, timeout), the panel shows a notice: "Couldn't go to "<name>". It may have been deleted or moved. Refresh to update the tree." The tree is not changed.
- **FR-5.5** The panel stays open after go-to, so the user can go to several nodes in a row.

### FR-6: Loading and refresh
- **FR-6.1** Opening the panel loads the tree.
- **FR-6.2** A Refresh button (`ArrowPathIcon`, "Refresh") in the panel toolbar loads it again. While loading, the old tree (if any) stays visible and the button shows it is busy.
- **FR-6.3** Every load has a request id; only the reply to the latest request is applied, so a slow earlier reply can never replace a newer tree.
- **FR-6.4** The tree is not updated while the panel is open (no live updates, D-2). The toolbar shows when the tree was read ("Read just now", "Read 3 min ago").

### FR-7: States
- **FR-7.1** Loading (first load): "Reading the file…" with a busy indicator.
- **FR-7.2** Empty page: an expanded page with no layers shows "No layers on this page."
- **FR-7.3** Error (plugin did not answer, standalone mode with no Penpot, the query failed): "Couldn't read the file." with the reason and a Retry button.
- **FR-7.4** Truncated: a note above the tree, "Showing the first N layers. The file has more; open a board in Penpot's layers panel to see the rest." (for `maxNodes`), with matching texts for `maxDepth` and `time`.

## 6. Non-functional requirements

- **NFR-1 Read cost.** The plugin reads only the properties it needs (id, name, type, children, and the optional fields of FR-3.3 for each layer), stops at the caps, and the default caps keep a read under the 20 s transport timeout on a large file. The panel has a store-level timeout of the transport's default.
- **NFR-2 No writes.** Neither the read nor the panel changes the design. Go-to changes only the current page, selection and viewport, as the existing Show does.
- **NFR-3 Width.** The panel works at the plugin's minimum width (320 px): long names are cut with an ellipsis and indentation is at most 12 px per level, capped so deep nodes stay readable.
- **NFR-4 Plugin realm.** `fileTreeHandlers.js` follows the plugin-realm rules (no direct-eval token, no `performance`, `Date.now()` only); `npm run check:plugin` passes.

## 7. Constraints and risks

- **R-1** Reading every layer of a large file is many round trips. Breadth-first with caps (FR-3.5, FR-3.6) bounds it; the time budget stops the read early on slow machines.
- **R-2** The tree can be out of date (no live updates). Go-to on a deleted node fails with a notice (FR-5.4) and Refresh fixes it.
- **R-3** `FOCUS_SHAPES` and `OPEN_PAGE` count as page reads for the SRS-10 wrong-page guard (they did already for Show). Going to another page during an agent turn changes the page the agent is on; this is the user's choice, as with Show.
- **R-4** `component()` may be slow or throw for instances of a library that is not loaded; it is wrapped and optional (FR-3.3).

## 8. Decisions

| ID | Decision | Status |
|---|---|---|
| D-1 | All pages are shown; the current page is expanded by default | Confirmed |
| D-2 | Load when the panel opens and on Refresh; no live updates | Confirmed |
| D-3 | Go-to reuses `FOCUS_SHAPES` (layers) and `OPEN_PAGE` (pages), with `fromPanel: true` | Confirmed |
| D-4 | The three header panels are exclusive, enforced in the stores | Confirmed |
| D-5 | The panel is renamed "Diagnosis" (it is to become the diagnostics tab) and its header button uses a stethoscope ("doctor") icon. User-facing texts only; code names (`fileTree*`, `FileTreePanel`, `GET_FILE_TREE`) and the Quint model are unchanged. Requested by the product owner on 2026-12-20 | Confirmed |

### 8.1 Checks to do in Penpot (manual)
- **V-1** Open the panel on a file with several pages: all pages listed, current page expanded, order matches Penpot's layers panel. **Pass (2026-12-30).**
- **V-2** Go to a layer on another page: Penpot opens the page, selects and zooms to it. **Pass (2026-12-30).** With Enter on the go-to button: page opened, layer selected, centred, zoom 309%.
- **V-3** Delete a layer in Penpot, then go to it from the (stale) tree: the notice appears; Refresh removes it. **Pass (2026-12-30).** "Couldn't go to "To delete". It may have been deleted or moved. Refresh to update the tree."
- **V-4** A file with more than 2000 layers shows the truncated note and the top levels of every page. **Pass (2026-12-30).** 5,200 layers: "Showing the first 2000 layers", with the top levels of all 5 pages. Remark: with one layer left out the text says "1 more layers".

## 9. Acceptance criteria

| ID | Criterion | Covers |
|---|---|---|
| AC-1 | The header shows the Diagnosis button left of Settings; clicking it opens the panel and the button becomes "Close diagnosis" | FR-1.1 to FR-1.3, FR-2.2 |
| AC-2 | Opening any of Settings, History or Diagnosis (from the header, the store, `Chat.jsx` or `SettingsToggleButton`) closes the other two | FR-2.1, FR-2.3 |
| AC-3 | `GET_FILE_TREE` on the fake Penpot returns all pages in file order, `isCurrent` and `currentPageId`, and layer nodes with id, name, type, children in layer order (top-most first), component name for an instance and `isMainComponent` for a main | FR-3.1 to FR-3.4 |
| AC-4 | With `maxNodes`, `maxDepth` and an expired time budget, the result has at most `maxNodes` layers, none deeper than `maxDepth`, each layer's parent is present, and `truncated`/`truncatedReason`/`childrenTruncated` are set exactly when something was left out | FR-3.5 to FR-3.7 |
| AC-5 | `GET_FILE_TREE` writes nothing: no shape, page, selection or undo change, and the order flag is restored; it is dispatched through the gate | FR-3.1, FR-3.8, NFR-2 |
| AC-6 | The tree renders with tree roles and `aria-expanded`; the current page is expanded and others collapsed; the chevron expands and collapses; Refresh keeps expanded nodes that still exist | FR-4.1 to FR-4.4 |
| AC-7 | Keyboard: Up/Down/Right/Left/Enter behave as in FR-4.5; Expand all / Collapse all work | FR-4.5, FR-4.6 |
| AC-8 | Go-to on a layer sends `FOCUS_SHAPES` with `{ shapeIds: [id], select: true, zoom: true, fromPanel: true }`; on a page `OPEN_PAGE` with `{ pageId, fromPanel: true }`; a failed go-to shows the notice and leaves the tree as it was | FR-5.1 to FR-5.5 |
| AC-9 | Opening the panel loads the tree; Refresh loads it again; a reply to an older request is ignored | FR-6.1 to FR-6.3 |
| AC-10 | Loading, empty page, error with Retry, and truncated note are shown as in FR-7 | FR-7.1 to FR-7.4, FR-6.4 |
| AC-11 | `npm run test:formal:srs19` passes | §10 |

## 10. Formal verification

Model: [`specs/quint/srs19_file_hierarchy.qnt`](../../../specs/quint/srs19_file_hierarchy.qnt) (Quint 0.33.1).

State: the three header panels' open flags; the design (six layers in a fixed tree under one page: two at depth 1, three at depth 2, one at depth 3, with node cap 3 and depth cap 2 so both caps bite); the store's latest request id; the replies in flight (any order), each carrying the plugin's capped read of the design at request time; the tree shown, its truncated flag and the request it came from; the last go-to and its notice. Actions: open Settings, open History, open the tree (loads), close, Refresh, a reply arrives, the latest read fails, go-to, and the user deletes or adds layers while the panel is open.

### 10.1 Requirements covered

| Requirement | Invariant (all in `all_inv`) | Guard |
|---|---|---|
| FR-2.3 | `inv_exclusive`: at most one of the three panels is open | `G_EXCLUSIVE` |
| FR-6.3 | `inv_latest`: a ready tree comes from the latest request | `G_LATEST` |
| FR-6.1, FR-6.2 | `inv_loadingPending`: while loading, the latest request has a reply on its way | (none; structural) |
| FR-3.5 | `inv_capped`: at most MAX layers shown | `G_CAP` |
| FR-3.5 | `inv_depth`: no layer deeper than MAXDEPTH | `G_DEPTH` |
| FR-3.6 | `inv_parentClosed`: every layer shown has its parent shown (or is top level) | `G_BFS` |
| FR-3.7 | `inv_truncFlag`: `truncated` is true exactly when a layer of the design read was left out | `G_FLAG` |
| FR-5.1 | `inv_gotoShown`: go-to only targets nodes of the tree shown | `G_GOTO_SHOWN` |
| FR-5.4 | `inv_gotoNotice`: a go-to on a layer that no longer exists shows the notice | `G_NOTICE` |
| FR-3.1, NFR-2 | `inv_shownWasReal`: the tree shows only layers that existed when it was read (the panel's actions never change `alive`) | (none; structural) |

### 10.2 Not covered (not formalized)

- FR-1, FR-2.2, FR-4.4, NFR-3 (button placement, icons, texts, animation, layout at 320 px): visual requirements, checked by component tests (AC-1, AC-6) and by hand (V-1).
- FR-3.2 to FR-3.4 (page order, node fields, layer order): unit tests with the fake Penpot (AC-3). Sibling order is not in the model.
- FR-3.5 time budget: unit test with a mocked clock (AC-4); the model has no time.
- FR-3.8, NFR-2 (no writes, gate, `fromPanel`): unit tests (AC-5). In the model the panel's actions do not change the design by construction, so `inv_shownWasReal` is weak evidence only.
- FR-4.1 to FR-4.6 (expand/collapse, keyboard): component tests (AC-6, AC-7).
- FR-5.2, FR-5.3 (exact payloads): unit tests (AC-8). Whether Penpot opens, selects and zooms: V-2.
- FR-6.4, FR-7 (texts and states): component tests (AC-10).
- NFR-1, NFR-4: `npm run check:plugin` and V-4.
- Multiple pages are abstracted to one page; names and types are not modelled.

### 10.3 Checks (run from the repo root, 2026-12-20)

| Check | Command | Bounds | Result |
|---|---|---|---|
| Typecheck | `quint typecheck specs/quint/srs19_file_hierarchy.qnt` | none | Pass |
| Simulation | `quint run specs/quint/srs19_file_hierarchy.qnt --invariant=all_inv --max-samples=5000 --max-steps=25` (also `npm run test:formal:srs19`, part of `npm run test:formal`) | 5000 traces, 25 steps, 6 layers, at most 4 requests | No violation |
| Apalache | `quint verify specs/quint/srs19_file_hierarchy.qnt --invariant=all_inv --max-steps=4` | 4 steps (about 3 min); an 8-step run did not finish in 35 min and was stopped | No violation |
| Witnesses | `quint run ... --invariant=<w> --max-samples=20000 --max-steps=25` for `w_staleIgnored`, `w_truncated`, `w_gotoDeleted`, `w_depthOnlyCut` | as shown | Each is violated, so each state is reachable: a ready tree with an older reply still in flight; a truncated tree; a go-to on a deleted layer; a tree cut by depth only |
| Non-vacuity (mutants) | `sed -E "s/val G_x( *)= true/val G_x\1= false/"` into a scratch copy, then `quint run <copy> --invariant=<inv> --max-samples=5000 --max-steps=25` | as above | Every guard in §10.1, when removed, violates its invariant (8 of 8) |

A passing bounded check is evidence, not proof. The bounds are those in the table: 5000 random traces of 25 steps, 6 layers in one fixed tree, node cap 3, depth cap 2, at most 4 requests per trace, and 4 steps for Apalache.

## 11. Implementation notes

### 11.1 Where each requirement is implemented

| Requirement | Where |
|---|---|
| FR-1.1 to FR-1.3 | `src/components/Chat/Header/Header.jsx` (button, `StethoscopeIcon.jsx`, hover titles, section title, session cost hidden); `.newBtn` in `Header.module.css` |
| FR-2.1 | `src/stores/fileTreePanelStore.js` |
| FR-2.2 | `src/components/FileTreePanel/FileTreePanel.jsx` and `.module.css`; mounted in `src/components/Chat/Chat.jsx` |
| FR-2.3, D-4 | `src/stores/headerPanels.js` (`registerHeaderPanel`, `closeOtherHeaderPanels`), called by `open*` in the three panel stores |
| FR-3.1, FR-3.8 | `ClientQueryType.GET_FILE_TREE` (`src/types/types.js`); `handleGetFileTree` in `src/plugin/fileTreeHandlers.js`; the case in `src/plugin/dispatch.js`; the `LEGACY_GATE` entry in `src/plugin/api10/legacyGate.js` |
| FR-3.2 to FR-3.4 | `readFileTree` and `readLayerNode` in `src/plugin/fileTreeHandlers.js` (inside `withNaturalOrder`, children reversed) |
| FR-3.5 to FR-3.7, NFR-1 | `clampCaps`, `FILE_TREE_DEFAULTS` and the level loop in `readFileTree` |
| FR-4.1, FR-4.2, FR-4.4, FR-4.5, NFR-3 | `FileTreePanel.jsx` (`TreeNode`, keydown handler) and `.module.css`; `visibleRows` and `typeKind` in `src/utils/fileTree.js` |
| FR-4.3, FR-4.6 | `nextExpanded` (`src/utils/fileTree.js`); `$fileTreeExpanded`, `toggleNode`, `expandAll`, `collapseAll` in `src/stores/fileTreeStore.js` |
| FR-5.1 to FR-5.5 | `goToNode` in `src/stores/fileTreeStore.js`; go-to button in `FileTreePanel.jsx`; `goToFailedNotice` in `src/utils/fileTree.js` |
| FR-6.1 to FR-6.3 | `loadFileTree` and `refreshFileTree` (request id) in `src/stores/fileTreeStore.js`; open effect and Refresh button in `FileTreePanel.jsx` |
| FR-6.4, FR-7.1 to FR-7.4 | `FileTreePanel.jsx`; `readAgoLabel` and `truncatedNote` in `src/utils/fileTree.js` |
| NFR-2 | no write in `fileTreeHandlers.js`; go-to reuses `FOCUS_SHAPES` and `OPEN_PAGE` |
| NFR-4 | `npm run check:plugin` (part of `npm run build`); the token test in `src/plugin/__tests__/fileTreeHandlers.test.js` |
| AC-1 | `Header.fileTree.test.jsx`, `FileTreePanel.test.jsx` |
| AC-2 | `src/stores/__tests__/headerPanels.test.js`, `Header.fileTree.test.jsx` |
| AC-3 to AC-5 | `src/plugin/__tests__/fileTreeHandlers.test.js` |
| AC-6, AC-7, AC-10 | `FileTreePanel.test.jsx`, `src/stores/__tests__/fileTreeStore.test.js`, `src/utils/__tests__/fileTree.test.js` |
| AC-8, AC-9 | `src/stores/__tests__/fileTreeStore.test.js`, `FileTreePanel.test.jsx` |
| AC-11 | `npm run test:formal:srs19` |

Not covered by automated tests: the manual checks in section 8.1 (V-1 to V-4), including that the layer order matches Penpot's layers panel (flex boards included).

### 11.2 Resolved during implementation

- **A-1** `isComponentInstance()` is true for every descendant of an instance, so FR-3.3 reads it only as a cheap filter. Only when it is true does the handler read `isComponentHead()` (falling back to `isComponentRoot()`); only a head gets `component: { name }`, and `isMainComponent: true` when `isComponentMainInstance()`. Each read has its own try/catch.
- **A-2** When several caps apply, `truncatedReason` is `'time'`, then `'maxNodes'`, then `'maxDepth'`.
- **A-3** FR-3.7 is exact for `maxNodes` and `maxDepth` (the parent's `children` was read, so `childCount` is known). When the time budget runs out, an unread page or container gets `childrenTruncated: true` without `childCount`.
- **A-4** Bounds (FR-3.5): `maxNodes` 1 to 5000 (default 2000), `maxDepth` 1 to 30 (default 12), `readBudgetMs` 50 to 15000 (default 4000). A non-finite value takes the default.
- **A-5** A page node can also carry `childrenTruncated` and `childCount`.
- **A-6** Pages always have a toggle. A layer has one only with children or `childrenTruncated`. An expanded node with `childrenTruncated` shows a muted last row ("N more layers not shown" or "More layers not shown").
- **A-7** Opening the panel is a load with reset (tree cleared, "Reading the file…", only the current page expanded). Refresh keeps the old tree visible and prunes the expanded set.
- **A-8** No second timer: the store calls the transport without `timeoutMs`, so the transport's 20 s default resolves as a failure and the store shows the error.
- **A-9** After a successful go-to that opened another page, the store sets `currentPageId` and the `isCurrent` flags (no re-read). This is the only change to the tree that a go-to makes.
- **A-10** Layers of type `text`, `rectangle`, `ellipse`, `path`, `image` and `svg-raw` never get a `children` read.
- **A-11** `hidden` is one read (`shape.hidden === true`); `visible` is not read.
- **A-12** The tree's keydown handler acts only when the event target has `role="treeitem"`; the go-to buttons inside rows have `tabIndex={-1}` and keep their own keys.
