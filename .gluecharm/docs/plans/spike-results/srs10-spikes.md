# SRS-10 spike log: 2026-12-19, Penpot 2.20.1 (design.penpot.app), draft file "New File 4"

Harness: a throwaway plugin (`srs10-spike-plugin.reference.js`, UI `srs10-spike-ui.reference.html`) served from `localhost:5176` by a static server. Each suite is fixed in the plugin source and starts from a button in the plugin UI. The UI posted each result as JSON to the server. Nothing in the harness accepted code from outside. Each suite worked on its own page. The plugin was uninstalled afterwards; the draft file was kept for inspection.

## S-3 Permissions (run first, with the product's current permission set)

| Step | Result |
|---|---|
| Install with `content:*`, `library:*`, `user:read`, `allow:localstorage` | Consent dialog lists 4 items; Allow |
| `findCommentThreads` | Throws; console: `Plugin doesn't have 'comment:read' permission. Code: :findCommentThreads` (the plugin sees `undefined: undefined` as name and message) |
| Download from the iframe (blob link, `a.download`) | No file. The iframe sandbox is `allow-scripts allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-storage-access-by-user-activation allow-same-origin`, with no `allow-downloads`, so Chrome drops it silently |
| Manifest changed to add `comment:read`, `comment:write`, `allow:downloads`; reopen | "Update this plugin: the plugin has been modified since you last opened it. It now also wants to access:" with the full list (including "Read and modify your comments and reply in your name" and "Start file downloads") |
| Cancel | The plugin does not open |
| Manifest changed back to fewer permissions; reopen | The same "Update this plugin" dialog appears: any manifest change brings it up, not only new permissions |
| Allow (full set) | Sandbox gains `allow-downloads`; the download saves the file (27 bytes); comment reads work |

The first Cancel attempt was a misclick and was discarded; the result above comes from a clean repeat with a screenshot before and after.

## S-1 Overlays

Board A with 8 rectangles, each with one click interaction to board B (or C):

| Case | Read back | After a page reload |
|---|---|---|
| open-overlay, no position | open-overlay, `center` | kept |
| open-overlay, `center` | `center` | kept |
| open-overlay, `manual` + `{x:10,y:20}` | `manual`, location kept | kept |
| open-overlay, `top-left` + `relativeTo`, `closeWhenClickOutside`, `addBackgroundOverlay`, `animation: dissolve` | `top-left` | kept (`addBackgroundOverlay: true`) |
| toggle-overlay, no position | `center` | kept |
| toggle-overlay, `bottom-center` | `bottom-center` | kept |
| close-overlay (control) | ok | kept |
| navigate-to (control) | ok | kept |

`validate()` returned `[]` and `waitForSave` resolved. No console errors.

## S-2 Another page

The user stayed on page "S2 home"; page "S2 other" held 2 rectangles.

| Operation on "S2 other" | Returned | Real effect (read after `openPage`) |
|---|---|---|
| `getShapeById`, `findShapes`, `root.children` | correct | n/a (reads work) |
| `name =`, `x =`, `fills =`, `resize()` | old values, no error | none |
| `remove()` | no error; shape still found | not removed |
| `createRectangle` + `otherPage.root.appendChild` | no error | shape is on the ACTIVE page |
| board + child appended to `otherPage.root` | no error | on the active page |
| `createText` appended to `otherPage.root` | no error | on the active page |

The active page did not change. Events seen: `pagechange` and `selectionchange` on each `openPage`.

## S-4 Variants

| Case | Result |
|---|---|
| `createComponent([board])` | main instance is the board itself; `Button / Primary` gives name `Primary`, path `Button` |
| a: 2 main instances, same path | set `Button`, property `Property 1`, values `Primary`, `Secondary` |
| b: 2 copies (not mains) | `null`, no error |
| c: 1 main | `null`, no error |
| d: mains on 2 different pages | `null`, no error |
| e: one already in a variant set + 1 new | `null`, no error |
| f: `combineAsVariants([id])` on a main | works like a |
| g: names without a path (`Alpha`, `Beta`) | set `Component`, values `Alpha`, `Beta` |
| g2: different paths (`Mixed / One`, `Other / Two`) | set `Component`, 2 properties: `Mixed`/`Other` and `One`/`Two` |
| `addProperty` | adds `Property 2` (values `Value 1`) |
| `renameProperty(1, 'Size')`, `setVariantProperty(1, 'Large')`, `currentValues` | work |
| `variants.addVariant()`, `component.addVariant()` | each adds one component (2 → 3 → 4) |
| `switchVariant(0, 'Secondary')` on an instance | switches; same shape id |
| `switchVariant` to an unknown value, to position 9, on a plain instance, on a main | no-op, no error |
| `removeProperty` making duplicates | values become `Primary (1)`, `Primary (2)` |
| `transformInVariant()` | the component becomes a one-variant set, `Property 1: Value 1` |
| After all cases (S4_verify) | the `null` cases left their components unchanged (no half-done sets). `library.local.components` lists one component per variant set |

`validate()` returned `[]`.

## S-5 Export

Boards of 1200×1200 with 10, 300 and 2,000 rectangles. Building them took 0.07 s, 1.8 s and 21.4 s; `waitForLayoutUpdate` then took 17 s.

| Shapes | png@1 | png@2 | jpeg | svg | pdf |
|---|---|---|---|---|---|
| 10 | 4.7 s, 7 KB (first call) | 2.3 s, 23 KB | 2.3 s, 21 KB | 2.2 s, 4 KB | 4.1 s, 1 KB |
| 300 | 2.2 s, 16 KB | 2.3 s, 33 KB | 2.3 s, 89 KB | 2.2 s, 110 KB | 4.1 s, 5 KB |
| 2,000 | 2.4 s, 64 KB | 2.4 s, 87 KB | 2.4 s, 227 KB | 2.6 s, 727 KB | 4.4 s, 27 KB |

The 87 KB PNG reached the UI as a `Uint8Array` 2 ms after `penpot.ui.sendMessage`.

`currentFile.export(type, mode)`: fails with `Error: No matching clause: ` in about 0.15 s for `penpot` and `zip`, both without a mode and with each of `include-libraries`, `merge-libraries`, `detach-libraries` and `link-later`.

## S-6 replaceColor

Library colour `Spike / S6 Red` `#E5484D` (stored on shapes as `#e5484d`):

| Call | Result |
|---|---|
| `replaceColor(shapes, {#E5484D}, {#123456})` | works on fills; old colour case does not matter |
| old colour taken from `shapesColors()` | works |
| `replaceColor(..., {color, id, fileId, name, path})` to a library colour | nothing changes: no new colour, no link |
| `replaceColor(..., {color, refId, refFile})` | nothing changes |
| `shape.fills = [libColor.asFill()]` | linked (`fillColorRefId`, `fillColorRefFile` set) |
| then `libColor.color = '#FF8800'` | the linked shape shows `#FF8800` |

`shapesColors` reports `property: fill | stroke | content` with the index and shape id, enough to link each match with `asFill()` or `asStroke()`.

## Extra: comments (with `comment:*`)

`addCommentThread` 0.24 s; the thread has `seqNumber`, `board`, `owner`, `position`, `resolved` and no `id`. `reply`, `findComments`, `findCommentThreads({ showResolved })`, `resolved = true` and `remove()` work.

Later finding (2026-12-29, live Penpot, 20 threads on 8 pages): comment threads are per file (every page returns all of them) and `thread.page` is the page of the call. This replaces an earlier note of that day, which was wrong about `thread.board`:

| `thread.board.id`, from the page `findCommentThreads` was called on | Meaning |
|---|---|
| real id | the board is on that page |
| `00000000-0000-0000-0000-000000000000` | bare canvas, page unknown (from any page) |
| `""` (name and type `null`) | pinned on a board that is not on that page: another page, or a deleted board |

`thread.resolved = x` returns before it is saved: an immediate re-read showed the old value 2 times out of 3. `addCommentThread` stores the page it was called on but takes the frame id from the open page (Penpot's source; seen in the backend records of comments added to closed pages), so the tools add comments only to the open page.

## Extra: versions

`saveVersion` 0.2 s; fields `label`, `createdBy`, `createdAt`, `isAutosave` (no id). `findVersions` returned versions unsorted; autosaves are labelled `internal/snapshot/<n>`. Setting `label` works. `pin()` on a named version fails: "Only auto-saved versions can be pinned". `remove()` works.
