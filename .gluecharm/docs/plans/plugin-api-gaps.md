# What Penpot Wizard cannot do today

Gap analysis of the Penpot Plugin API against the tools our agents can call.

- **Date:** 2026-12-19
- **API version checked:** `@penpot/plugin-types` 1.7.0 (`node_modules/@penpot/plugin-types/index.d.ts`)
- **Compared against:** the tool registry in `src/assets/tools/`, the plugin handlers in `src/plugin/`, the agent tool lists in `src/assets/agents/` and `src/assets/directorAgents.js`, and the plugin manifest `public/manifest.json`.
- **Method:** reading code and types. Nothing here was tested against a live Penpot.

## How to read this

Each row is something the Plugin API offers that no dedicated agent tool does today.

The **Script** column says whether the Drawer agent could still do it by writing code with `run-script`:

- **Yes:** the member is reachable on the raw `penpot` object in scripts. Only Drawer runs scripts (`executionMode: 'code'`), and the model has to know the call; no schema guides it.
- **No (denied):** the script deny list blocks it (`src/plugin/script/guardedPenpot.js`, SRS-3 FR-4.13).
- **No (scope):** the API is not available to our plugin at all (see section 1).
- **No (permission):** our manifest does not request the permission it needs.

All other agents (Designer, ComponentBuilder, Modifier, Prototyper, Illustrator) only have dedicated tools, so for them every row below is a hard "cannot".

## Summary

| Area | Status |
|---|---|
| 1. Teams, projects and files | Not possible: the management API needs a global-scope plugin |
| 2. Pages | Only the current page can be read and edited |
| 3. Libraries and design systems | Only "convert shapes to component" and "list local components" exist |
| 4. Design tokens | Sets only: no themes, three token types missing |
| 5. Shape properties | Several properties cannot be set |
| 6. Prototyping | Overlay interactions disabled; flow editing missing |
| 7. Export and code generation | Nothing (only an internal PNG preview) |
| 8. Versions and file health | Nothing |
| 9. Comments | Nothing |
| 10. Colours, viewport, selection, users | Read-only selection; the rest missing |

## 1. Teams, projects and files

The API exposes these through `penpotMgmt` (`Team`, `Project`, `ProjectFile`). Penpot only gives it to plugins whose manifest scope is `global`. Our manifest is not global; the SRS-3 spike recorded `penpot.management -> undefined (scope not global)` (`.gluecharm/docs/plans/spike-results/optionB-verification-log.md`, line 74). Scripts also deny `management` and `penpotMgmt`.

| We cannot | API | Script |
|---|---|---|
| List the user's teams | `penpotMgmt.listTeams()` | No (scope) |
| Create a team | `penpotMgmt.createTeam()` | No (scope) |
| List the projects in a team | `penpotMgmt.listProjects()`, `team.listProjects()` | No (scope) |
| Create a project | `team.createProject()` | No (scope) |
| Rename or pin a project | `project.name`, `project.pinned` | No (scope) |
| Duplicate, move to another team, delete or restore a project | `project.duplicate()`, `moveTo()`, `remove()`, `restore()` | No (scope) |
| List the files in a project | `project.listFiles()` | No (scope) |
| Create a file in a project | `project.createFile()` | No (scope) |
| Open another file | `penpotMgmt.openFile()`, `file.open()` | No (scope) |
| Look up a file by ID | `penpotMgmt.getFile()` | No (scope) |
| Rename, duplicate, move, delete or restore a file | `file.name`, `duplicate()`, `moveTo()`, `remove()`, `restore()` | No (scope) |
| Publish a file as a shared library | `ProjectFile.shared = true` | No (scope) |
| List deleted projects and files | `listDeletedProjects()`, `listDeletedFiles()` | No (scope) |
| Know which file and team the workspace is in, and whether it is ready | `penpotMgmt.workspace` | No (scope) |
| React to the user switching files | `workspacechange` event | No (scope) |

**To unblock:** decide whether to ship a global-scope plugin, and review what that exposes. This is a manifest and security decision before it is a tooling task.

## 2. Pages

`get-current-page` returns only the page the user has open.

| We cannot | API | Script |
|---|---|---|
| List all pages in the file | `penpot.currentFile.pages` | Yes |
| Create a page | `penpot.createPage()` | No (denied) |
| Switch to another page | `penpot.openPage()` | No (denied) |
| Rename a page | `page.name` | Yes |
| Delete a page | `page.remove()` | Yes |
| Read or edit shapes on a page other than the current one | `page.root`, `page.findShapes()` | Yes |
| Add or remove ruler guides on a page | `page.addRulerGuide()`, `removeRulerGuide()` | Yes |

## 3. Libraries and design systems

Today: `convert-to-component` turns shapes into a local component, and `get-current-page` lists local components. Everything else is missing.

### Colours

| We cannot | API | Script |
|---|---|---|
| List the library colours | `library.local.colors` | Yes |
| Create a library colour (solid, gradient or image) | `library.createColor()` | Yes |
| Rename a colour or put it in a folder | `color.name`, `color.path` | Yes |
| Apply a library colour as a linked fill or stroke | `color.asFill()`, `color.asStroke()` | Yes |

The fill and stroke schemas accept `fillColorRefId` and `strokeColorRefId`, but no tool returns colour IDs, so agents cannot use them.

### Typographies

| We cannot | API | Script |
|---|---|---|
| List the library typographies | `library.local.typographies` | Yes |
| Create a typography style | `library.createTypography()` | Yes |
| Set its font, size, weight, line height, letter spacing or text case | `LibraryTypography` fields, `setFont()` | Yes |
| Apply a typography to a text or to part of it | `text.applyTypography()`, `range.applyTypography()` | Yes |

### Components

| We cannot | API | Script |
|---|---|---|
| Place an instance of a component by its ID | `component.instance()` | Yes |
| Rename a component or put it in a folder | `component.name`, `component.path` | Yes |
| Add a component annotation | `component.annotation` | Yes |
| Duplicate, delete or restore a component | `duplicate()`, `remove()`, `restore()` | Yes |
| List deleted components | `library.deletedComponents` | Yes |
| Go from an instance to its main component | `component.mainInstance()`, `shape.componentRefShape()` | Yes |
| Tell whether a shape is an instance, a main or a copy | `isComponentInstance()`, `isComponentMainInstance()`, `isComponentCopyInstance()`, `isComponentRoot()`, `isComponentHead()` | Yes |
| Detach an instance | `shape.detach()` | Yes |
| Swap an instance for another component | `shape.swapComponent()` | Yes |
| Reset an instance's overrides | `shape.resetOverrides()` | Yes |
| Push an instance's changes to the main component | `shape.updateMain()` | Yes |

Placing an instance works only indirectly: `clone-shape` on a shape that is already an instance calls `component.instance()`.

### Variants

| We cannot | API | Script |
|---|---|---|
| Create a variant set from components | `penpot.createVariantFromComponents()` | Yes |
| Combine shapes as variants | `shape.combineAsVariants()` | Yes |
| Turn a component into a variant | `component.transformInVariant()` | Yes |
| Add a variant | `variants.addVariant()`, `component.addVariant()` | Yes |
| Add, rename or remove a variant property | `addProperty()`, `renameProperty()`, `removeProperty()` | Yes |
| Set a variant's property value | `component.setVariantProperty()` | Yes |
| Switch an instance to another variant | `shape.switchVariant()` | Yes |
| Read variant properties and values | `variants.properties`, `currentValues()`, `variantProps` | Yes |

### Connected libraries

| We cannot | API | Script |
|---|---|---|
| List the shared libraries the file could connect | `library.availableLibraries()` | Yes |
| Connect a shared library to the file | `library.connectLibrary()` | Yes |
| Read or use components, colours, typographies and tokens from connected libraries | `library.connected` | Yes |
| Choose which library supplies the file's tokens | `library.tokensSource` | Yes |

## 4. Design tokens

Today: create, list, activate, modify and remove token sets, and apply tokens to shapes.

| We cannot | API | Script |
|---|---|---|
| List token themes | `tokens.themes` | Yes |
| Create a theme or group themes | `tokens.addTheme({ group, name })` | Yes |
| Add or remove sets in a theme | `theme.addSet()`, `theme.removeSet()` | Yes |
| Activate a theme (for example light and dark modes) | `theme.active`, `theme.toggleActive()` | Yes |
| Duplicate or delete a theme | `theme.duplicate()`, `theme.remove()` | Yes |
| Duplicate a token set | `set.duplicate()` | Yes |
| Add a description to a token | `token.description` | Yes |
| Create `borderRadius`, `shadow` or `typography` tokens | `TokenType` | Yes |
| Check whether tokens can be edited in this file | `tokens.isEditableTokens` | Yes |

**Likely bug:** our token type list (`src/types/tokensTypes.js`) includes `string` and `boolean`. API 1.7 does not define these types, so creating such tokens will probably fail.

## 5. Shape properties

The create and modify tools cannot set these.

| We cannot | API | Script |
|---|---|---|
| Hide or show a layer | `shape.visible`, `shape.hidden` | Yes |
| Lock a layer | `shape.blocked` | Yes |
| Lock proportions | `shape.proportionLock` | Yes |
| Set resize constraints | `constraintsHorizontal`, `constraintsVertical` | Yes |
| Fix a shape when scrolling in prototypes | `fixedWhenScrolling` | Yes |
| Add a background blur | `backgroundBlur` | Yes |
| Add export presets to a shape | `shape.exports` | Yes |
| Add layout guides (columns, rows, square grid) to a board | `board.guides` | Yes |
| Hide a board in view mode | `board.showInViewMode` | Yes |
| Make, remove or detect a mask | `group.makeMask()`, `removeMask()`, `isMask()` | Yes |
| Flatten shapes into paths | `penpot.flatten()` | Yes |
| Pick an exact font variant | `fontId`, `fontVariantId`, `font.applyToText(text, variant)` | Yes |
| Import any SVG as shapes (only catalog icons go through `draw-icon`) | `penpot.createShapeFromSvg()` | Yes |
| Import SVG that contains linked images | `createShapeFromSvgWithImages()` | No (denied) |
| Store our own data on shapes (we only use it internally for `zIndex`, and for file skills since SRS-8) | `setPluginData()`, `setSharedPluginData()` | Yes, on purpose: SRS-8 FR-8.7 denies plugin data to agents, so SRS-10 adds no tool for it |

## 6. Prototyping

| We cannot | API | Script |
|---|---|---|
| Add an open-overlay interaction | `addInteraction` with `open-overlay` | Yes |
| Add a toggle-overlay interaction | `addInteraction` with `toggle-overlay` | Yes |
| Remove one interaction (today we can only remove all) | `interaction.remove()`, `shape.removeInteraction()` | Yes |
| Edit an interaction's trigger, delay or action | `interaction.trigger`, `delay`, `action` | Yes |
| Rename a flow | `flow.name` | Yes |
| Change a flow's starting board | `flow.startingBoard` | Yes |
| Open the prototype viewer | `penpot.openViewer()` | No (denied) |

Both overlay tools are written but disabled until Penpot fixes a validation bug (`src/assets/issuedTools.js`). Spike S-1 (2026-12-19, Penpot 2.20.1) found Penpot now accepts and saves them, so SRS-10 FR-7.4 turns them back on.

## 7. Export and code generation

| We cannot | API | Script |
|---|---|---|
| Export a shape as PNG, JPEG, WebP, SVG or PDF for the user | `shape.export()` | No (denied) |
| Export the whole file | `currentFile.export()` | No (denied). Also broken in Penpot 2.20.1: it fails with "No matching clause" (spike S-5) |
| Generate HTML or SVG markup from shapes | `penpot.generateMarkup()` | Yes |
| Generate CSS from shapes | `penpot.generateStyle()` | Yes |
| Generate `@font-face` rules | `penpot.generateFontFaces()` | Yes |

`render-preview` uses `shape.export()` internally to show the agent a PNG, but it does not give the user a file.

## 8. Versions and file health

| We cannot | API | Script |
|---|---|---|
| Save a named version before a big change | `currentFile.saveVersion()` | No (denied) |
| List versions | `currentFile.findVersions()` | No (denied) |
| Restore, pin or delete a version | `version.restore()`, `pin()`, `remove()` | No (denied) |
| Check the file for validation errors | `currentFile.validate()` | Yes |

## 9. Comments

Our manifest does not request `comment:read` or `comment:write`, and scripts deny the comment APIs.

| We cannot | API | Script |
|---|---|---|
| Add a comment thread on the canvas | `page.addCommentThread()` | No (permission, denied) |
| List comment threads | `page.findCommentThreads()` | No (permission, denied) |
| Read or reply to comments | `thread.findComments()`, `thread.reply()` | No (permission, denied) |
| Resolve or delete threads and comments | `thread.resolved`, `remove()` | No (permission, denied) |

## 10. Colours, viewport, selection and users

| We cannot | API | Script |
|---|---|---|
| List the colours used in a set of shapes (extract a palette) | `penpot.shapesColors()` | Yes |
| Replace one colour with another across shapes | `penpot.replaceColor()` | Yes |
| Select shapes for the user (we can only read the selection) | `penpot.selection = [...]` | Yes |
| Zoom, centre or zoom to fit | `viewport.zoom`, `center`, `zoomIntoView()`, `zoomToFitAll()`, `zoomReset()` | Yes |
| See who else is in the file | `penpot.activeUsers` | No (denied) |
| React to selection, page or file changes | `selectionchange`, `pagechange`, `filechange` events | Partly: the plugin forwards `filechange` and `contentrollback` for SRS-8; scripts still cannot subscribe (denied) |

## Tools we have but agents do not use

These exist but are listed under no agent, or only under the agents in `src/assets/directorAgents.js`:

- `get-shape`: no agent
- `create-boolean`, `modify-boolean`, `ungroup`, `rotate-shape`, `bring-forward-shape`, `send-backward-shape`: only in `directorAgents.js`

## Suggested order

1. **Libraries and design systems** (section 3) and **token themes** (section 4). No new permissions needed; this is what "create a design system" needs.
2. **Pages** (section 2): list, create, switch, rename.
3. **Export and code generation** (section 7).
4. **Teams, projects and files** (section 1): decide first whether to ship a global-scope plugin.
5. **Comments** (section 9): needs new manifest permissions.

## Spike results (2026-12-19)

SRS-10 spikes S-1 to S-6 ran on Penpot 2.20.1. Log: [`spike-results/srs10-spikes.md`](spike-results/srs10-spikes.md). In short: overlays work now; writes to a page the user is not on are ignored without an error; `createVariantFromComponents` returns `null` on bad input; `replaceColor` cannot link to a library colour (use `asFill()`); `currentFile.export` is broken; any manifest change makes every user approve the plugin again.
