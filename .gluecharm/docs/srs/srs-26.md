# SRS-26: Reuse guardrails

**Document ID:** SRS-26
**Title:** Find designs that do not reuse what the project already has, warn the user and the agent, and fix them from the finding
**Version:** 0.4
**Status:** Draft. Decisions D-1 to D-8 were made by the product owner on 25 December 2026, and D-9 and the points of §8.1 on 29 December 2026 (§8). Part 1 of §11 (agents, FR-6.1 to FR-6.5, and the existing route of FR-6.6) is built (pull request into `develop`, 31 December 2026), part 3 (the fix action contract, R-1 and `link-colour`) on `feat/srs26-part3-contract`, part 4 (the Diagnosis panel and the line under a reply) on `feat/srs26-part4-panel`, and part 6 (the component rules and `replace-with-component`) on `feat/srs26-part6-components`; Parts 3, 4 and 6 were tried in Penpot on 31 December 2026 (§9). Part 6.1 (R-2, weak R-3 matches, R-6 and the button on B-9 findings, with `use-text-style` and `use-token`) is built on `feat/srs26-later`; only the R-4 button of the Later items is not. The trials TR-1 and TR-2 (§7) and the checks of the four items in Penpot were done on 1 January 2027 (§9). Formal models written and checked (§10). Version 0.4 records the trials in Penpot of 30 December 2026 (§7.1): colour links and replacements can have a button, with the conditions listed there. What the trials showed to be wrong is corrected in FR-3.6, FR-3.8, FR-3.9 and FR-5.1 (see below). These corrections follow the trial and were made in the unattended run of 31 December 2026; the product owner has not read the new wording yet.
**Last updated:** 2027-01-02
**Author:** drafted by an AI agent for the product owner
**Repositories:** plugin `penpot-wizard` (rules, finding fields, fix actions, agent instructions); website (rule pages, SRS-20 FR-13)
**Depends on:** SRS-10 (library and component handlers, the gate), SRS-15 (lint, findings, ignore), SRS-20 (topics, levels, switches), SRS-24 v1.2 (Page check, its groups, "Why it matters", "Ask the agent to fix these"), SRS-19 and SRS-21 (Diagnosis panel). SRS-23 (project search) improves FR-6 and is not required (FR-6.5)
**Amends** (those documents are not edited yet):
- SRS-19 NFR-2 and SRS-21 NFR-2, "the panel does not change the design". Reading still writes nothing, but the Diagnosis panel can now change the design through a fix button (D-1).
- SRS-20 FR-5.2: "Show me" also governs the Diagnosis panel (FR-4.9). SRS-20 D-12, six topics: there are now eight (D-6).
- SRS-15 FR-7.2: a whole group can be ignored with one entry (FR-4.5). SRS-15 NFR-1, "the lint never changes the file", still holds: a fix is not part of the lint.
- SRS-24 FR-11.4: ignoring a group of Reuse findings also hides later ones on that page (FR-4.5, D-9), and a group also shares its asset (FR-4.2). SRS-24 FR-6.5 and FR-11.7: Reuse findings come last in their level, and their lines name the asset (FR-4.1, FR-5.6). SRS-24 Appendix A: six more effects (FR-2.5).
- SRS-21 FR-6.5: a part that has an R-3 finding gets another flag (FR-1.7).
- SRS-23 FR-2.4: a fix by the user also marks its source dirty (FR-3.14).

**Note on the number:** this document was SRS-24 until 28 December 2026. SRS-24 is now only "Clear findings". Older commits that say "SRS-24 reuse guardrails" mean this document.
**Used by:** SRS-25 (building and caring for the design system) uses the fix action contract, §5.1, as "SRS-26 FR-3"
**Source:** [`docs/penpot-research/researchdesigner.md`](../../../docs/penpot-research/researchdesigner.md), Proposal 2

### Changes after the trials of 30 December 2026

The trials in Penpot (§7.1) showed that some of the text was not true. The requirements were corrected where they stand, marked (corrected after the trials of 30 December); their intent is the same. What they said before:

- **FR-3.6** did not say which fixes wait. A colour link does not; a token link does, because it cannot be read back in the same step.
- **FR-3.8** said a click that changes nothing adds no undo step. A kind that waits leaves one empty step.
- **FR-3.9** did not except a grid parent with no free cell, where the order "place first, remove last" cannot be kept.
- **FR-5.1** said a token is applied to the whole fill and that the fix is lossy only for a layer with several fills or a theme. A token is written to the first fill only, sets it to 100% opacity, is removed when applied again and cannot be read back at once, so it has no button yet.

### Changes from version 0.2

SRS-24 (clear findings), SRS-28 (card guardrails) and SRS-31 (colour swatches) are now in the code. SRS-28 and SRS-31 change nothing here apart from the rule count. For SRS-24:

- **FR-4.5, D-9** Ignoring a Reuse group stays an exception to SRS-24: it hides later findings too. The button says so: "Ignore on this page".
- **FR-4.2** Groups follow SRS-24 and are split by asset as well.
- **FR-1.6, FR-4.1, FR-5.6** Reuse findings come after the other rules of their level, so they never push them out of the list or of the request to the agent. A line of that request names the asset.
- **FR-2.5** Each rule has a "Why it matters" text and is never asked for its impact.
- **FR-4.1, FR-4.3, FR-4.6** The list is now called Page check. The button under a reply is "Open Page check", because "Review" now means an AI review. Page check also says which libraries were not compared.
- **FR-7.4** What the rule registry and its tests need.
- **§2** Read again in the code of 29 December 2026.
- **§10** One more invariant, and a Lean model of the request.

## 1. Purpose

**Problem.** A team has a library, and the design does not use it. A red is typed by hand instead of linked. A button is drawn again instead of placed. When the library changes, those layers stay behind. Today nothing tells the user, and nothing helps them put it right.

**Who is affected.** The designer, who finds the mismatch late and repairs it layer by layer. The agent, which draws a new part because it was not told that one exists.

**What the designer will notice**

- A new group of findings, **Reuse**: "12 layers use #D92D20 but are not linked to Danger / Red (Acme DS)."
- A button on the finding that fixes it: **Link 12 layers**, **Replace with Button**.
- Before anything can be lost, a preview that says what changes and what is lost.
- One undo in Penpot takes the whole fix back.
- After an agent's reply, a line that says how many parts it left that do not use the library.

**Principles.** Guardrails never block the agent or undo its work. The user can ignore and restore any finding. Checks are done in code, are free and give the same answer every time. Nothing in the file changes without a click.

## 2. Current state

Read in the code on 25 December 2026, and again on 29 December 2026 (`develop` at 0d8e210). The plugin API table was not read again: the package is still version 1.7.0. Runtime behaviour was not tested for this SRS.

**Rules**

- **An exact match is accepted silently.** B-9 finds colours that are *almost* the same. A layer whose colour equals a library colour counts as "from the library", linked or not (`src/plugin/beautyRules/parts.js:114`, `:119`, `:125`). So the most common reuse mistake is not reported.
- **B-11 finds repeats that differ**, not repeats that should be a component (`src/plugin/beautyRules/b11RepeatedParts.js:82`).
- **Lint knows only this file's library.** It reads the first 500 local colours and 200 local typography sizes (`src/plugin/beautyTree.js:348-359`). It reads the library link of a fill (`:42`) but not that of a stroke (`:95-105`).
- **Fixes are text.** A finding has `fix: { action, shapeId, value, text }`. No code applies it: the card shows its text as "Try". The user can only press **Show**, **Ignore** or, for the first 20 warnings together, **Ask the agent to fix these** (`src/components/Chat/Footer/BeautyFinding.jsx:81-82`, `BeautyList.jsx:130-140`).
- **Findings are grouped** by rule, level and variant (`src/utils/findingGroups.js`). A group has one Ignore, which hides the places it has now and not later ones (SRS-24 FR-11.4). It stores one entry per place.
- **The request to the agent names layers only** (`buildFixRequest` in `src/utils/beautySuggestions.js`). It has no place for the id of a library asset.

**The two places the word "diagnostics" can mean.** SRS-24 added a third place with findings, the AI review card in the chat. It holds opinions only, so no finding of this SRS is there.

| Place | Shows today | Actions today |
|---|---|---|
| **Page check** under the message box (SRS-15, SRS-20, SRS-24 FR-11) | Lint findings of the open page or the selection, in groups | Show, Ignore, Restore, Check again, Ask the agent |
| **Diagnosis panel** (SRS-19, SRS-21) | The layer tree of the whole file, with four flags. One is "Could be a component": three or more alike in one screen (`src/utils/surfaceTree.js:16-22`, `:223`) | Go to the layer. No findings and no fix |

**Agents**

- **Drawer** is told to clone components (`src/assets/agents/drawerAgent.js:69`). This is less harmful than the research document says: `clone-shape` places a fresh linked instance when the source belongs to a component (`src/plugin/drawHandlers/shapeHandlers.js:254-258`). It still drops the source's text changes, gives a plain copy of anything that is not a component, and cannot reach a component that lives only in a connected library.
- **Modifier** has `clone-shape` but not `get-library` or `place-component` (`src/assets/agents/modifierAgent.js:48-98`).
- **Component Builder** has both, but its steps never say to look first (`src/assets/agents/componentBuilderAgent.js:42-47`).
- Any agent with `manage-instance` can detach a component, and nothing reports it (`src/plugin/api10/components.js`, `handleManageInstance`).

**What the plugin API allows** (`node_modules/@penpot/plugin-types/index.d.ts`, version 1.7.0)

| Claim | Checked in the types |
|---|---|
| The library link of a colour can be read | Yes, for fills (`:2139-2143`) and strokes (`:4634-4638`) |
| The library style of a text cannot be read | Confirmed. A text has font values and `applyTypography()` (`:4840`), and no field that names the style |
| The uses of a component cannot be listed | Confirmed. A component gives its main and new instances only (`:3114-3184`). An instance does name its component (`:4401`) |
| An earlier detach cannot be recognised | Confirmed. `detach()` leaves a "basic shape" (`:4404-4407`) |
| Tokens on a layer can be read | Yes, property to token name (`:4352`), and the value of an active token (`resolvedValue`) |
| `swapComponent` can turn a drawn part into an instance | No. It needs a component copy (`:4409-4415`), so a replacement means place, then remove |
| Undo can be called by the plugin | No. It can only group writes into one step (`:2734`, `:2745`). One Ctrl+Z was verified for created shapes (SRS-3 S15), not for replacements |

## 3. Scope

**In scope**
- The fix action contract (§5.1) and the finding fields it needs (§5.3).
- Six Reuse rules (§5.2), and fixes for them. Items marked **[Later]** are specified here but are not in the first version (§11).
- Findings with fix buttons in Page check and in the Diagnosis panel.
- Instructions and tools that make Drawer, Modifier and Component Builder look, read and place before they draw.

**Out of scope**
- The health of the design system itself: placement, naming, duplicates inside the library, missing states, contrast of role pairs. SRS-25.
- Whether the right component was used for the purpose. That is judgement, for a later Opinion rule.
- Fixing without a click (D-3), and connecting libraries for the user.
- Finding uses of a component across the file.
- Reuse findings for pages that are not open (D-7).

## 4. Definitions

- **Library asset:** a component, colour, typography or token of this file or of a connected library.
- **Linked:** the layer names the asset, so it follows the asset when it changes. For a colour: a library reference on that fill or stroke, or a token on that property. For a component: the layer is part of an instance.
- **Look-alike:** a drawn part with the structure and look of a component (FR-1.5).
- **Copy, main:** an instance of a component, and the component's own original.
- **Page check:** the line and the list of measured findings under the message box (SRS-24 FR-11). Version 0.2 called it the findings list.
- **Reuse group:** findings of one Reuse rule and level about one asset (FR-4.2).
- **Fix action:** a change offered on a finding, run by the user's click, under the contract in §5.1.
- **Target:** one layer that a fix action changes.
- **Lossless fix:** the design looks the same and nothing is lost. Any other fix is **lossy**.
- **State of a library.** The words are those of SRS-23, in every place this SRS shows them:

| Words | Meaning |
|---|---|
| "still being indexed" | Connected, and its first reading is not finished |
| "may be out of date" | Read, but it may have changed since, or the last reading failed |
| unconnected library, shown as "not connected" | Shared with the team but not connected to this file, so not read |

- **Complete comparison:** the whole page was checked, every connected library was read and none may be out of date, and there is no unconnected library. Any other comparison is **partial**.

## 5. Functional requirements

FR numbers are stable ids. The contract comes first because SRS-25 builds on it.

### 5.1 Fix action contract (FR-3)

- **FR-3.1 One contract.** Every fix button in the plugin follows FR-3.1 to FR-3.14. A rule adds a **kind** (FR-5 lists those of this SRS). SRS-25 adds its own kinds and does not change the contract. A job that needs several pages, several undo steps or minutes of work is not a fix action and needs its own flow. A target is a layer, or an asset of the library.
- **FR-3.2 Fields.** A finding that can be fixed carries plain data:

| Field | Meaning |
|---|---|
| `kind` | What to run, for example `link-colour` |
| `label` | The button text: verb, count when over one, and the asset name (FR-3.13) |
| `targets` | What it may change: a list of `{ type: 'layer' or 'asset', id, libraryId? }`. One fix never mixes the two types |
| `pageId` | The page of the layer targets, or null when all targets are assets |
| `asset` | Type, id, library id and name of the asset used, or null. `choices` lists other assets of the same type that match equally well |
| `lossless` | True or false, decided for each finding (FR-5). Decides FR-3.3 |
| `expects` | For each target, the values read that the fix relies on or overwrites (the fingerprint) |
| `unavailable` | Null, or the reason there is no button for this finding |

- **FR-3.3 One click or two (D-2).** A lossless fix runs on the first click. The finding itself is its preview: it already says what will change. A lossy fix, or one with several `choices`, opens the preview first and runs from the button in it. A library colour and a token with the same value are not `choices`: FR-1.4 picks one, the fix runs on the first click, and the result offers the other ("Use token color.danger instead").
- **FR-3.4 Preview.** The preview is read fresh from Penpot when it opens. It shows, in this order: what changes ("Text style: Inter 15 to Body / Regular, Inter 16"), what stays, **what will be lost** (or "Nothing is lost"), how many layers or assets, and other effects such as "This is a main component, so its copies change too." Its buttons are the fix label and **Cancel**. It changes nothing.
- **FR-3.5 Only what it says.** A fix writes only to the targets named in the finding or preview, and creates only what it names. Penpot may move neighbours in a flex or grid layout, or update copies of a main. The preview says so when it applies. A fix on an asset changes it for every file that uses this library, and its preview always says so.
- **FR-3.6 Check again before writing.** On the click, the plugin reads every target again and compares it with `expects`, and checks that the asset still exists with the same value. This and the write run in one go, with no waiting in between, so no other edit can slip in. A target that changed or is gone is skipped, never forced.
  - **If a kind must wait,** for example until Penpot has laid out a new instance (U-8), it checks every target, the asset and FR-3.7 again after the wait and before it removes or overwrites anything. On a mismatch it removes what it placed.
  - **For a lossless fix,** `expects` holds only the property it writes: its value, its library reference and its token. An unrelated text edit does not stop a colour link, and a link the user made in the meantime is never overwritten.
  - Colour links need no wait (U-8). A token cannot be read back in the same step (U-7), so a token link counts as a kind that must wait. While an old part and its replacement are both in a flex parent, Penpot changes the old part's size and position (U-8), so after the wait these two are not compared with `expects`. (corrected after the trials of 30 December)
- **FR-3.7 When a fix cannot run.** The button is unavailable, with the reason as its description, while an agent works ("Wait for the agent to finish"), another fix runs ("Another fix is running") or a design system move runs ("Wait for the move to finish", SRS-25). The plugin checks all three again itself and refuses. It also refuses when `pageId` is not the open page ("Open page Checkout to fix this"), and it never opens a page. The page check applies only when `pageId` is not null. An asset can be fixed only in the open file's own library. For others the reason is "This belongs to Acme DS. Open that file to change it."
- **FR-3.8 One undo.** One click is one undo step in Penpot, bulk fixes included. A click that changes nothing adds none, when the kind does not wait. A kind that waits keeps its undo block open until Penpot has laid out the page: closed earlier, Penpot adds the layout as a second step (U-3). Such a kind leaves one empty undo step when it changes nothing after the wait (U-8). (corrected after the trials of 30 December) A kind for which this is not shown to hold in Penpot (U-3 for layers, U-9 for assets) is not offered as a button.
- **FR-3.9 A failure loses nothing.** Each target is fixed completely or left as it was. A fix that replaces a layer places and checks the new one first, and removes the original last. If any step fails, it removes the new one. Every write is read back (SRS-10 FR-1.8). In a grid parent with no free cell this order cannot be kept: the new instance pushes other layers to other cells and Penpot adds a column (U-2). Such a part has no button (FR-5.3). (corrected after the trials of 30 December)
- **FR-3.10 Result.** The result counts each target once: fixed, skipped (changed since) or failed. Counts use the noun of the kind: "Linked 12 layers", "Renamed 3 components". It is announced and stays on the finding until the next check:

| Result | Text |
|---|---|
| All fixed | "Linked 12 layers. To undo, click the canvas and press Ctrl+Z (Cmd+Z on Mac)." |
| Some skipped | "Linked 11 of 12 layers. 1 changed since the check, so it was left alone." |
| None, design changed | "Nothing was changed. The design is different now. Check again." For a lossy fix, a new preview opens instead |
| Asset gone | "Nothing was changed. Danger / Red is no longer in Acme DS." |
| Failed | "Penpot did not apply the change to 2 layers. They are as they were. You may not have edit access." |

- **FR-3.11 Fix several.** One button may fix all findings of one rule with the same asset, for example **Link all 12**. It never mixes rules or assets. The preview of a lossy one gives the total and lists the layers that lose something. Layers the user ignored are not included. If any of the fixes in it is lossy, the whole click is. One click handles at most 100 links or 20 replacements (placeholders, U-5). Above that the button says so: "Link the first 100 of 240".
- **FR-3.12 Only the user.** A fix action runs from a click or key press in the plugin. It is not a tool, and no agent or script can call it. The plugin does not count it as an agent change, so it is not judged as the agent's work (`fromPanel`, as Show does today).
- **FR-3.13 Labels.** A label starts with a verb, says what happens, and names the asset: "Link to Danger / Red". Never "Fix", "OK" or "Apply". Each button has an accessible name that includes the layer, asset or count.
- **FR-3.14 Tell the search index.** A fix is a write by the plugin. When SRS-23 is present, its source is marked dirty at once, without waiting for the save event.

### 5.2 Detection (FR-1)

- **FR-1.1 Lint rules.** The rules below are Lint rules in Settings > Guardrails, in their own topic, **Reuse**, or under Consistency (D-6). They run with the other lint rules, on the open page or the selection. Levels follow SRS-20: Lint reports Warnings and Hints, never Issues.
- **FR-1.2 Rules.**

| ID and name | Exact detection | Level | Likely false positives | Buttons |
|---|---|---|---|---|
| **R-1 Colour not linked** | A solid fill or stroke equals a library colour or an active colour token (same hex, opacity within 0.01) and is not linked | Warning | White and black used on purpose | **Link to <name>**, Show, Ignore |
| **R-2 Text close to a library style** | Font family, weight and style equal those of a typography, but the size differs by 2 px or less, or only line height or letter spacing differ. No typography fits exactly, and no text token is applied | Hint | An intended in-between size | **Use <style>** (lossy), Show, Ignore |
| **R-3 Copy of a component** | A drawn part is a look-alike of a component (FR-1.5) | Warning for a strong match. Hint for a weak one | A one-off, or a sketch that became the component | **Replace with <component>** (lossy), Show, Ignore |
| **R-4 Could be a component** | The SRS-21 FR-6.5 check: three or more alike in one screen, none an instance. No look-alike of an existing component | Hint | Rows of content that will never be reused | **Ask the agent**, Show, Ignore. **Create a component from these <n>** (lossy) [Later] (D-4) |
| **R-5 Detached by the agent** | The agent detached an instance in this session (FR-1.9), and the layer still exists and is not an instance | Hint, but sent to the agent (FR-7.1) | The user asked for it | **Link back to <component>** (lossy), Show, Ignore |
| **R-6 Value has a token** | A corner radius, gap, padding, font size or stroke width equals an active token of that type, no token is applied to that property, and the page already uses at least one token of that type | Hint | A value that is equal by chance | **Use token <name>**, Show, Ignore |

  - **R-6 with a selection.** "The page already uses at least one token of that type" means the whole page, also when only a selection is checked. The read then looks for the missing types in the rest of the page, with the same layers left out as in a check of the page (hidden, transparent, tiny, and what is under them; layers inside copies count). It stops when every type with an active token was seen, and at the reading time of the check. A search cut by the time finds no more: a type not seen gives no finding.
- **FR-1.3 Never reported.** Linked layers. A main, and any layer inside a main, is never compared with its own component or with a component of its own variant set. Layers inside a copy: their values come from the main, and a fix there would add an override. Hidden layers. Gradients, images, and texts with mixed styles (counted as "not checked"). R-6 does not look at width and height, where equal numbers are usually chance.
- **FR-1.4 What it compares with.** This file's library, connected libraries, and active tokens. When several assets of the same type fit, the order is: this file first, then libraries by name (as SRS-23 D-4), and the others are `choices`. When both a colour token and a library colour fit, R-1 picks the token if the page already uses more colour tokens than library links, and the library colour if not. The two are not `choices` (FR-3.3), because `create-design-system` can make a token for every library colour with the same value (`src/plugin/api10/designSystem.js:445`), and then every fix would take two clicks.
- **FR-1.5 Look-alikes.** Parts are groups and boards with at least one child and at most 60 layers. "Same structure" means the same layer types, nested and ordered the same way. Variants are compared one by one, and the finding names the variant.
  - **Strong:** same structure; same height within 1 px; same width within 1 px, unless the text differs; and the same colours, strokes, corner radii, font sizes and weights. Vector drawings must be equal once moved to the same origin, so two icon buttons with different icons are not a strong match.
  - **Weak:** same structure, size within 10%, a different look, and either all layer names equal or at least four layers. Equal names catch many clones and detached copies. A weak match is reported only when there is no strong one, never for a main component, with at most five other choices. A drawing (no text, image, copy or painted board inside) also needs at least one path and equal paths, and a drawing with an `svg-raw` layer has no weak match.
  - Text and image content are ignored: they are what an instance changes.
- **FR-1.6 One finding per layer and property.** Findings with the same rule and asset are shown as one group (FR-4.2), and each keeps its own identity, so ignoring one does not depend on the others. Reuse findings have their own limit of 300 per check, and come after the other rules of their level (FR-4.1), so they never push out other rules. The scope line of Page check counts how many were left out ("Covers this page: 40 more findings are not listed", as today). When the limit was reached, a group shows "300+" in place of an exact count.
- **FR-1.7 No double reports.**

| Existing | Relation |
|---|---|
| B-9 near-duplicate colours | B-9 keeps *almost equal*, R-1 takes *exactly equal but not linked*. When B-9 advises a colour of this file's library, its finding gains the R-1 button (lossy, since the colour changes). B-9 reports a unit, so it must first collect the ids of all layers with that colour |
| B-11 repeated parts | B-11 keeps *the repeats differ*. R-4 is held back while a B-11 finding is open on the same parts, because a component made from them would hide the differences |
| B-5 type sizes too close | When R-2 names a text of the pair, B-5 is not shown for it: R-2 has the exact fix |
| SRS-21 "Could be a component" flag | R-4 uses the same function (`componentCandidatesFlagged`), also in the panel, but on the layers the lint read. The flag uses the panel's own file read. The two reads have different limits (4,000 layers of the page, 2,000 of the file), so on a large file one can report a set that the other did not read. A part with an R-3 finding gets "Copy of a component" instead |

- **FR-1.8 What is not claimed.** These cannot be detected and are not offered as rules:
  - *A text that looks exactly like a library style but is not linked.* The API does not show the link, so the rule would also accuse every correct text. R-2 reports only values that differ.
  - *A component detached earlier, or by the user.* R-3 may still find it as a look-alike. The finding says "looks like", never "was detached".
- **FR-1.9 Detach record.** Before an agent's `detach` runs, by tool or script, the plugin notes the layer, component and library. The note lives in the plugin session, so R-5 ends on reload. R-3 may take over. Detaches by the user are never recorded.
- **FR-1.10 Reading.** Library colours, styles and tokens are read with each check. Components need the layers of their main, so they are read in the background, in short steps, and kept in the session.
  - **With SRS-23,** its index is the source for library content and for whether a library is dirty. The index does not hold the layers of a main, so the Reuse reader reads only those, and reads them again when the index says their library changed.
  - **Without SRS-23,** the Reuse reader reads everything itself. It cannot see that a library changed, so the section gives the age of the reading ("Components of Acme DS read 12 minutes ago"), and **Check again** reads them again.
  - An old reading can give a wrong match, never a wrong fix, because of FR-3.6.

### 5.3 Finding fields (FR-2)

- **FR-2.1** A Reuse finding is an SRS-15 FR-9.1 finding. It adds `asset` and `action` (FR-3.2) and keeps `fix.text`, so today's list, picture and agent text go on working.
- **FR-2.2** Its key is made from the rule, layer, property and measured value. If the value changes, it is a new finding (SRS-15 FR-7.2). For R-3 and R-4 the value is the structure and rounded size.
- **FR-2.3** Messages state what was measured and name the asset with its library. Text from Penpot is cleaned as today and never treated as an instruction. Proposed wording:

| Rule | Message |
|---|---|
| R-1 | "#D92D20 is the same as Danger / Red (Acme DS) but is not linked to it." |
| R-2 | "This text is Inter 15. The closest library style is Body / Regular, Inter 16." |
| R-3 | "Card 3 looks like the component Card / Product (Acme DS)." Weak: "Card 3 is built like Card / Product, but looks different." |
| R-4 | "These 4 parts are alike and could be one component." |
| R-5 | "The agent detached this from Button / Primary. It no longer follows the component." |
| R-6 | "Corner radius 8 has a token: radius.md." |

- **FR-2.4 Findings about an asset.** A finding may be about a library asset instead of layers. Then `shapes` is empty, and `subject` is `{ assetType, id, libraryId, name }`.
  - Its key is rule + asset id + measured value. Ignore, Restore and dismiss use that key, as for any finding.
  - In place of the layer path, the list shows the library and the asset's folder.
  - **Show** appears only for a component whose main is in this file, and selects the main. When the main is on another page, the button is unavailable: "Open page Components to show this."
  - SRS-15 FR-21.2 sends the agent only findings on layers it touched, so it never sends an asset finding. A rule that needs this must define its own "new in this turn". SRS-25 does.
  - The rules of this SRS make no asset findings. SRS-25's health rules do.

- **FR-2.5 Why it matters.** Each rule has one fixed sentence of at most 90 characters, as every lint rule (SRS-24 FR-6.1, Appendix A). They are on the card, on the group and in the agent's text:

| Rule | Why it matters |
|---|---|
| R-1 | "When the library colour changes, this layer keeps the old one." |
| R-2 | "It is close to a library style but not equal, so texts look uneven." |
| R-3 | "When the component changes, this copy stays as it is." |
| R-4 | "Each change has to be made in every copy by hand, so the copies drift apart." |
| R-5 | "Later changes to the component do not reach it." |
| R-6 | "When the token changes, this value stays behind." |

  The decision model is never asked how noticeable a Reuse finding is, because a missing link cannot be seen in a picture. All R rules are in the "never" list of `src/assets/judgeQuestions.js`, with B-4, Q-9 and B-10T, and their cards have no Impact line.

### 5.4 What the user sees (FR-4)

- **FR-4.1 Both places (D-1).** Reuse findings show in Page check and in the Diagnosis panel, from one result and with the same interface component. Ignoring or fixing in one updates the other.
  - **Page check:** under Warnings and Hints, after the findings of the other rules. The counts include them. A finding has the parts of an SRS-24 card (What, Why it matters, Try, "Measured") and, first among its buttons, the fix.
  - **Diagnosis panel:** a section above the tree with the heading "Reuse on page Checkout (the open page)", open when it has Warnings. Rows of the open page gain the flags "Not linked" and "Copy of a component", which also work with **Flags only**. Rows of other pages carry no Reuse flags, and the section says so: "Reuse is checked on the open page only." (D-7)
- **FR-4.2 Groups.** Groups work as in SRS-24 FR-11.4: two or more findings are one row, a single one is a card, and counts are of places. A Reuse group shares rule, level **and asset**, so one fix fits all of it. Its text names the asset in place of the general text of the rule: "12 layers use #D92D20 but are not linked to Danger / Red (Acme DS)." Its buttons are **Link all 12**, **Show all 12 places**, **Ignore on this page** (FR-4.5) and **List the 12 places**, which opens the single findings. R-4 has no asset, so its findings are grouped and ignored exactly as SRS-24 says. In the Diagnosis panel the rows are the same.
- **FR-4.3 After an agent's reply (D-8).** When a reply leaves new findings of R-1, R-3 (strong) or R-5 on layers the agent touched, the plugin adds a line under it: "This reply left 3 parts that do not use your library. **Open Page check**". The button opens the list and moves the focus to the first of them. It does not say "Review", because that now means an AI review, which costs money (SRS-24 FR-10). The plugin writes it, so it does not depend on the model. The user can close it. It does not appear when "Show me" is off for those rules.
  - **Built (part 4):** the line is kept in memory only, so it is gone after a reload; its count comes from one check of the page made after the reply; it counts places, and reads "This reply left 1 part that does not use your library." for one.
- **FR-4.4 After a fix.** The plugin checks again at once. A fixed finding is gone because the layer is now linked, not because it was hidden. If the user undoes the fix, the finding returns with the next check.
- **FR-4.5 Ignore (D-9).** Ignore, Restore and the agent's dismissal of a single finding work as in SRS-15. An ignored finding stays hidden until its measured value changes or the user restores it. A Reuse group has **Ignore on this page** instead of Ignore:
  - It hides the findings the group has now **and later ones** of the same rule, level and asset on that page, until the user restores it. This is an exception to SRS-24 FR-11.4, where a later place is listed again. The reason: a colour used on purpose, such as plain white, comes back with every new layer. The other groups of Page check keep SRS-24's rule.
  - It asks for the reason as today. The question says what it does: "Why ignore these on this page? New ones will be hidden too."
  - It stores one entry (rule, level, asset, page and reason), not one per place. Another page, another asset and the other level are not affected: ignoring weak matches never hides a strong one.
  - The Ignored section shows it as one row, with the number it hides now, also when that is 0: "Danger / Red (Acme DS) on this page, 12 places", and **Restore on this page**. It is listed on its own page. Restoring it does not restore findings that were ignored one by one.
  - What it hides is not counted, is not in the fix of FR-3.11, and is not given to the agent: not by Send to agent, not at the end of a turn and not by "Ask the agent to fix these". `beauty-check` lists it as ignored by the user, as today.
  - At most 500 entries are kept per file, oldest dropped first (`src/stores/beautyStorage.js`), so in a very large file an old one can return.
- **FR-4.6 Say what was compared.** The Reuse section states it: "Compared with this file and Acme DS. Not compared: Marketing Kit (not connected)." Page check has the second sentence too, under its scope line, when the comparison was partial: "Covers everything on this page" is about the layers and would otherwise promise too much. When there are no Reuse findings, the section says:

| Situation | Text |
|---|---|
| Complete comparison | "No missed reuse found on this page." |
| An unconnected library | "No reuse findings in what was checked. Not compared: Marketing Kit (not connected). Connect it in Assets > Libraries to include it." |
| Only part of the page was checked | "No reuse findings in what was checked. The page is too large to check completely." |
| A library is still being indexed | "Acme DS is still being indexed. Findings may be added." |
| A library may be out of date | "No reuse findings in what was checked. Acme DS may be out of date. **Try again**" |
| No library assets at all | "This file has no library yet, so there is nothing to compare with." R-4 still runs |

- **FR-4.7 Old findings.** A finding from an outdated check keeps its button, because FR-3.6 protects it. It carries the existing "Old result" or "May be out of date" tag.
- **FR-4.8 Keyboard and screen readers.** Everything works by keyboard. Opening a preview moves focus to its heading. Escape closes the preview and returns to the button, without closing the list. After a fix, focus goes to the next finding, or to the section heading. Results are announced through a status region. In the tree, a flagged row's name includes its flags. Levels never rely on colour alone.
- **FR-4.9 "Show me".** It means: shown to the user, in Page check and in the Diagnosis panel. When it is off for a rule, neither place shows its findings, and the tree does not show its flag. SRS-25 states how its report differs.

### 5.5 The fixes (FR-5)

- **FR-5.1 `link-colour` (R-1).** Sets the library reference, or the token, on that one fill or stroke. The colour, opacity and other fills stay. SRS-10 S-6 showed that this links, and that the layer then follows the library. That test was for a library colour. A library colour is linked with `asFill()` and the old opacity: that one fill is linked, read back in the same step, and the other fills stay (U-7). It is **lossless**. Up to 100 layers are one undo step (U-3). A token is different (U-7): it is written to the first fill, whichever fill was meant; it sets that fill's opacity to 100%; applied to a layer that already has it, it removes it; and it cannot be read back in the same step. So a token link has **no button** until a fix can wait and check again (FR-3.6): the finding gives the reason and offers Ask the agent. When it gets a button it is lossy if the fill is not the first or is not opaque, or a theme can switch the token's set. When both a token and a library colour fit, the result offers the other one (FR-3.3). Strokes: the trial in Penpot (e2e step `link-stroke`) has not been run, so a stroke has no button yet; R-1 reports it, gives the reason and offers Ask the agent. (corrected after the trials of 30 December)
- **FR-5.2 `use-text-style` (R-2, lossy).** Applies the typography to the whole text. The preview lists each value that changes and says the text may wrap differently. Content, colour, alignment and position stay. The values can be read at once and one undo takes them all back, so no wait is needed but the layout wait, for the size of the text (TR-2). The text transform is part of the style; a failed write puts "none" back where none was set, because Penpot refuses an empty value. A text with a token on a value of the style has no finding, and a token put on meanwhile keeps the text as it is. Up to 100 texts.
- **FR-5.3 `replace-with-component` (R-3, R-5, lossy).** Places an instance of the matched component or variant, carries over what the table says, checks it, then removes the drawn part. If it has to wait for the layout, FR-3.6 applies again after the wait.

| Kept | Taken from the component | Lost, and named in the preview |
|---|---|---|
| Text content, matched layer by layer; image fills | Colours, text styles, radii, strokes, spacing | Colours or styles that differ from the component |
| Position (top left), parent, layer order, layer name | Size. The preview gives it when it differs: "Size: 120 x 40 to 124 x 40" | Mixed styles inside one text; extra effects and export settings |
| The part's own interactions, copied to the instance | Layer names inside | The layer's id, so notes or tools that point at it no longer do |
| Its place and sizing in a flex layout | | Interactions on layers inside it |

  There is no button, and `unavailable` gives the reason, when: the part is locked, rotated or flipped; it holds, at any depth, the main of a component, which removing the part would delete; it sits in a grid layout (until U-2 passes); or an interaction or flow elsewhere on the page points at it, since repairing that would change other layers. **Show** and **Ask the agent** remain. For R-5, when the structure has changed since the detach, texts are matched by unique layer name, and the preview lists those that find no match.
- **FR-5.4 `create-component` (R-4, lossy, D-4) [Later].** The preview asks for a name, with a suggestion from the layer names, and refuses one already in the file's library. The first part becomes the main and stays where it is, and the preview says so: "The main stays in Checkout." The others are replaced as in FR-5.3. SRS-25 defines the home of the design system and would report such a main as wrongly placed, so until the button can place the main there, R-4 offers **Ask the agent**, which builds in that home once SRS-25 exists.
- **FR-5.5 `use-token` (R-6).** Applies the token to that property. Several tokens with the same value are `choices`. It is lossless, except when a theme can switch the token's set. Then it is lossy, and the preview says the value can change with the theme. Up to 100 layers. (Corrected after the trials of 1 January 2027, §7.) Penpot writes a token some ms after the call, also after its layout wait has ended, and the tokens of one call arrive together. So the fix keeps the undo block open until every layer shows its token, reading every few ms and giving the tab its turn each time, for at most 3 s (a token that has to be taken off again is waited for in the same way); all layers of one click are then one undo step. Then each layer is read again (FR-3.6) and judged alone: with the token it is fixed; without it while other layers of the click show theirs, failed, because Penpot gives no error when a layer cannot take a property (a font size on a rectangle, a gap on a board without a layout). When no layer of the click shows its token at the limit, they may only be late, and the answer is that it is not known, also when a turn started meanwhile. A token that arrives after the limit is an undo step of its own. A layer edited, given another token or on another page during the wait is not counted as fixed. A token is never put on a property that has one, because applying it again takes it off. A stroke width token also shows on the four sides, and a font size token takes a typography token off, so a text with a typography token is no finding. A change the user makes while the block is open is part of the same undo step, so the block is as short as possible.
- **FR-5.6 Ask the agent.** A finding without a button offers **Ask the agent**, which puts a request for that finding in the message box, as **Ask the agent to fix these** does today. It is never sent by itself. In both, the line of a Reuse finding names the asset with its id and library id, besides the layers, because the agent needs them to link or place it. **Ask the agent to fix these** keeps its limit of 20 places and takes them in the order of the list, so Reuse findings fill only the room that the other rules leave. Those with a fix button are included too: the button is free and exact, but the user may want one request for everything.

### 5.6 Agents (FR-6)

- **FR-6.1 Order of work.** Drawer, Modifier and Component Builder get the same rule: **search, read, place, and only then draw**. Search for the part. Read the best match. Place it with `place-component`, its variant and texts. Draw or create only when nothing fits, and say so in the reply with what was searched.
- **FR-6.2 Tools and text.**

| Agent | Change |
|---|---|
| Drawer | Replace "clone components with clone-shape" (three places in `drawerAgent.js`) by `place-component`. Keep `clone-shape` for parts that are not components. Add `replace-color`, to link colours |
| Modifier | Add `get-library`, `place-component`. Before drawing a new part, follow FR-6.1 |
| Component Builder | Before creating, look for the component in the file and its libraries. Extend a variant set rather than make a near copy. Correct "for clone-shape" in its description |

- **FR-6.3 Detach.** Agents detach only when the user asks, or when nothing else can do the task, and say so in the reply.
- **FR-6.4 Same name.** When an agent creates or duplicates a component whose name equals an existing one in the file or a connected library, the tool still does it, and its result adds: "A component with this name exists: Button (Acme DS). Use place-component if it fits." It never blocks.
- **FR-6.5 With and without SRS-23.** With project search, the search step uses it, and SRS-23 FR-2.7 applies after a partial answer. Without it, agents use `get-library`, which matches only the start of a name and returns 200 items per list. The instructions say to read the main groups and to report "not found in what I could search", never "does not exist".
- **FR-6.6 Findings for the agent.** They follow the existing routes: only new findings, on layers the agent touched in this turn. Each names the asset, its id and library id, and the tool to use. The agent fixes with its own tools or dismisses with a reason. It never fixes older findings unless asked.

### 5.7 Settings (FR-7)

- **FR-7.1** Each rule has the SRS-20 switches. Defaults:

| Rule, level | Show me | Send to agent | End of turn |
|---|---|---|---|
| R-1, R-3 Warning | On | On | Off |
| R-5 Hint | On | On | Off |
| R-2, R-3, R-4, R-6 Hint | On | Off | Off |

R-5 needs a default of its own, because today a Hint is not sent to the agent by default. End of turn is off for all: some findings are left for the user, FR-4.3 says so, and no message costs an extra AI reply. The user can switch it on.

- **FR-7.2** Saved settings do not change. New rules start with their defaults (SRS-20 stores only differences). With Lint off, no Reuse rule runs and FR-4.3 shows nothing.
- **FR-7.3** `docs/guardrails.md` and the rule pages gain the rules as they ship, and the new topics (D-6). Until a page is published, its link goes to the topic (SRS-20 FR-13.7).

- **FR-7.4 What the registry needs.** Today it has 43 rules, 24 of them Lint, in six topics (`src/utils/guardrailRules.js:21`). The first version adds four (R-1, R-3, R-4, R-5), and R-2 and R-6 follow when they are built. Each new rule needs, in the same change: its row in `beautyRulesInfo.js`, its topic, its effect (FR-2.5) in `findingTexts.js` and in Appendix A of SRS-24, and its place in the "never" list. Tests in three files fail until then: the counts and topics in `guardrailRules.test.js`, the effects in `findingTexts.test.js`, whose pattern for Appendix A reads only B and Q ids, and the "never" list in `judgeQuestions.test.js`. R-5 also needs a default per level, because the registry gives no Hint a Send switch that is on.

## 6. Non-functional requirements

- **NFR-1 (speed of checks).** The Reuse rules keep the lint within its present limits: 4,000 layers, the plugin's read budget and the 2 s timeout (`src/stores/beautyLintStore.js:39`). Reading components never holds Penpot for more than 50 ms at a time (target, U-1).
- **NFR-2 (speed of fixes).** A fix freezes Penpot for under 1 s at the FR-3.11 limits (target, U-5). Past 300 ms the button shows progress.
- **NFR-3 (privacy).** Checks and fixes run on the user's computer and send nothing. Findings sent to the agent contain layer and asset names, including those of connected libraries, and go to the user's AI provider as today's findings do.
- **NFR-4 (cost).** No AI call is made by a check, a preview or a fix.

## 7. Constraints, risks and spikes

- **Noise.** A file that never used its library can show hundreds of findings. Groups (FR-4.2), a separate limit (FR-1.6), hints that start closed and per-rule switches reduce this. AC-13 measures it on a real file before release.
- **Wrong matches.** A one-off can look like a component. The wording says "looks like", a replacement always shows a preview, and Ignore is one click.
- **Large libraries.** Reading the main shape's id for 2,600 generated components took 423 ms (SRS-23 §7.1). Reading the layers inside each will take longer, and was not measured.
- **Edits by others.** FR-3.6 covers edits that have reached this copy of the file. One still on its way is merged by Penpot, as with any manual edit.
- **Agents may ignore instructions.** FR-4.3 and the rules do not depend on the model.

**Spikes.** All run in Penpot. All but U-9 and U-4 were run on 30 December 2026 (details in §7.1). They are listed in the order they are needed (§11).

| ID | Question, and what counts as a pass | If it fails | Result, 30 December 2026 |
|---|---|---|---|
| **U-3** | Is each fix kind on layers one Ctrl+Z, and does it bring back the original with its id, texts and interactions? Include 100 links, and later 20 replacements at once | That kind has no button. **Ask the agent** remains (FR-3.8) | **Pass** for 1, 3 and 100 colour links, and for 1, 2 and 20 replacements, if the undo block stays open until Penpot has laid out the page. No fallback |
| **U-7** | Can a colour of a connected library, and a token, be applied and read back in the same step? After applying a colour token to a layer with two fills, are both fills as before? | That fix has no button until it can. If the second fill changes, FR-5.1 stays lossy there and the preview says what is lost | **Library colour: pass. Token: fail.** The fallback applies: a token link has no button until it can wait, and it is lossy with more than one fill |
| **U-8** | For each kind, can re-check, write and read-back run without waiting? If a replacement must wait, is every target read again after the wait, and the new instance removed on a mismatch? | That kind has no button | **Library colour: pass**, no wait. **Replacement: pass with a wait**. **Token: must wait** |
| **U-5** | How long do 100 links and 20 replacements freeze Penpot? Pass: under 1 s each | Lower the limits in FR-3.11 | **Pass:** 100 links 0.26 and 0.31 s, 20 replacements 0.69 and 0.76 s. The limits of FR-3.11 can stay |
| **U-1** | Can the plugin read the layers, fills and paths inside a main of a *connected* library, for 2,000 components in steps of 50 ms or less? Pass: all readable, done within 30 s | R-3 compares with this file's components only, and FR-4.6 says that components of connected libraries were not compared | **Pass with one exception:** 2,000 of 2,000 readable in 1.6 to 2.7 s; one step of 60 ms in one of four runs, above the 50 ms (§7.1). No fallback |
| **U-2** | Placed at the old index, does an instance keep the position, order and sizing in a plain board, group, flex and grid parent? Pass per parent type | No replace button in the parent types that fail | **Plain board, group and flex: pass. Grid: fail** when no cell is free. The fallback applies to grid |
| **U-6** | What happens to comments, copied interactions and image fills after a replacement? Pass: all kept | The preview lists what is lost | **Pass, with one exception:** a comment on a part that is itself a top-level board. The fallback applies to that case |
| **U-9** | For the asset kinds of SRS-25: is a rename, and a change of folder, of a component, a colour and a typography one Ctrl+Z, and does the asset keep its id? | That asset kind has no button | **Pass, 1 January 2027,** for all three: same id, one Cmd+Z, up to 20 in one block (28 to 46 ms). Details in SRS-25 §9.5 |
| **U-4** [Later] | Does `createComponent` on one group or board keep its place, and is it one undo together with the replacements? | R-4 stays without a button | Not run (Later) |
| **TR-1** | Is `use-token` one undo step for corner radius, gap, padding, font size and stroke width, on 1, 3 and 100 layers, and does a second apply take the token off? | That token type has no button | **Pass, only with the undo block held until the token can be read.** With the layout wait alone it fails (§7.2) |
| **TR-2** | Is `use-text-style` one undo step on 1, 3, 20 and 100 texts, with a style of this file and of a connected library, and are the values readable at once? | No button for a text style | **Pass** (§7.2) |

### 7.1 Results of the spikes, 30 December 2026

Build: e2e build of `e04ae24` plus the trial steps in `src/plugin/e2eTrialsProbe.js`, Penpot 2.20.2, Chrome on a Mac. Test files made for this: "E2E components A" (shared library), "E2E components B" (uses it), "E2E components 2000" (2,000 generated components of 4 layers each, shared). Undo was a real Cmd+Z on the Penpot canvas, first proved on a plain rectangle. The page was read before and after, layer by layer: id, parent, order, position, size, fills, text, interactions, component and layout values.

- **U-3, links.** One Cmd+Z brought back 1, 3 (a board with an interaction, a text, a layer with two fills) and 100 linked layers, with nothing different. A script that wrote nothing added no undo step. Strokes were tried on 31 December 2026: 1, 3 and 100 links took 7, 17 and 226 ms, each undone by one Cmd+Z, with width, dash, alignment and colour unchanged (a colour of this file, one stroke per layer; a connected library's colour and several strokes were not tried).
- **U-3, replacements.** One Cmd+Z brought back 1, 2 and 20 replaced parts (10 in a flex list, 10 in a plain board) with their ids, texts and interactions. **Condition:** when the undo block closed at once, two Cmd+Z were needed, because Penpot adds its layout and text sizes as a second step. The block has to stay open until `waitForLayoutUpdate()` ends.
- **U-7, library colour.** `asFill()` with the old opacity links that one fill, is read back in the same step, and leaves the second fill as it was.
- **U-7, token.** `applyToken` works later: nothing could be read in the same step, and 100 layers took 0.7 s. It writes the **first** fill, whichever fill was meant. The other fill stays. It also sets the opacity to 100%, so a token link is lossy with one fill too, when that fill is not opaque. FR-5.1 says this now. Applied to a layer that already has the token, it takes the token **off**. If the undo block closes at once, each layer is its own undo step. With the block held open, 100 layers were one.
- **U-8.** Colour links: re-check, write and read-back ran with no wait. Replacements: placing, texts, image fills, interactions and removal can run with no wait, but in a flex or grid parent the position and size are right only after the layout, so the check of the new one needs the wait. The path "place, wait, read again, remove the new one" worked. Two points for the build: while both are in a flex parent, the old part changes size (350 to 220 px), so size and position cannot be in `expects`; and this path leaves an empty undo step, although FR-3.8 says that a click that changes nothing adds none.
- **U-5.** Longest time the Penpot tab was blocked: 309 and 262 ms for 100 links, 763 and 691 ms for 20 replacements of 3 layers. 100 tokens took about 700 ms. Larger components will take longer, so 20 leaves little room.
- **U-1.** 2,000 mains with 8,000 layers, 6,000 fills and 2,000 paths, none unreadable. Four runs of 2.7, 1.7, 1.6 and 2.6 s in all. The longest step was 32 to 50 ms in three runs and 60 ms in the first run after connecting the library, on a single main. A component added to the library while this file is open is listed, but has no main and cannot be placed until the file is opened again: it must count as not compared (FR-4.6). `library.connected` also lists the open file itself, so it must be left out.
- **U-2.** Position, order, sizing (fill, fixed), alignment and grid cell were the same in a plain board, a group, a flex row, and a grid with a free cell. In a full grid, `appendChild` pushed the other layers to other cells and Penpot added a column. Writing the cells back did not remove the column. Taking the old part out first kept everything, but FR-3.9 says to remove the original last.
- **U-6.** Interactions and image fills were kept, on a component of this file. A component of a connected library was placed too. Comments stay when they belong to the screen around the part. When the part is itself a top-level board, its comment stays at the same place but no longer belongs to a board, and undo does not repair that.

**What can be built.** `link-colour` with a library colour: yes, up to 100. `link-colour` with a token: only after FR-3.6 is applied with a wait and the losses above are in the preview. `replace-with-component`: yes, up to 20, except in a grid parent, with the wait inside the undo block. R-3 can compare connected libraries.

### 7.2 Trials TR-1 and TR-2, 1 January 2027

Penpot in Chrome, e2e build of `52ddb02` with its trial steps, undo by a real Cmd+Z, screens off.

- **TR-1, the layout wait is not enough.** `waitForLayoutUpdate()` ended 4 to 7 ms after the call, before any token was written. The real fix then answered "failed", the token was there later, and 3 layers took 3 undo steps (tried with corner radius).
- **TR-1, block held until readable.** All five types passed on 1, 3 and 100 layers: one Cmd+Z, and a second apply took the token off. With 100 layers the last token could be read after 542 to 856 ms; the longest block of the tab was 466 to 776 ms. All tokens of a call were seen together.
- **TR-1, other facts.** A font size token takes a typography token off. A radius changed by a script takes the radius token off. `strokeWidth` also shows on the four sides. `lineHeight` reads as a number or as text. A text without a layout or a rectangle gets no gap token and no error. A move by the user while the block is open is undone with the same Cmd+Z; a Cmd+Z pressed then did not take the tokens back.
- **TR-2.** Values can be read at once, one Cmd+Z brings the texts back, and nothing else changes. 100 texts: apply about 0.16 s, layout 0.45 to 0.83 s, longest block 0.29 s. `textTransform` accepts "none"; null, undefined and "" are refused.
- **Not tried:** grid gaps, layers inside components, a library style with uppercase, a text with tokens that gets a style, and the real `use-text-style` fix.

## 8. Decisions

All are **decided**. On 25 December 2026 the product owner accepted every recommendation, in writing, and D-9 on 29 December 2026. The last column is the option chosen. D-6 also decides the topics for SRS-25.

| ID | Question | Options and cost to the user | Decided |
|---|---|---|---|
| **D-1** | What is "diagnostics"? | (a) Findings list only: nothing new in Diagnosis, where the user may look first. (b) Diagnosis panel only: findings are hidden while chatting. (c) Both, same findings: a longer panel, and one that can now change the design, where today it only reads | **(c)** |
| **D-2** | When does a fix ask first? | (a) Never: fastest, but a replacement can drop styling unseen. (b) Only when something can be lost: one click to link, two to replace. (c) Always: safest, two clicks for every colour | **(b)** |
| **D-3** | May exact colour matches link by themselves? | (a) No, the user clicks: hundreds of old layers need some clicks. (b) Yes, for what the agent just drew: less work, but the file changes without a click, and a chance match gets linked | **(a)** now. Look again with AC-13 results |
| **D-4** | Can a finding create a component (R-4)? | (a) Yes, with name and preview: quick, but the main stays in the screen, which SRS-25 then reports as wrongly placed. (b) Ask the agent first, the button later: slower and costs an AI reply, but the main goes to the design system's home | **(b)** |
| **D-6** | Where do the new rules go in Settings? One decision for SRS-25 and SRS-26; it changes SRS-20 D-12 | (a) Two new topics, **Reuse** and **Design system**: easy to find and switch, but eight topics instead of six. (b) R rules under Consistency, and SRS-25's H rules outside the topics, as a group used only by the audit: six topics stay, but Consistency gets long and the H rules have no switches there | **(a)** |
| **D-7** | Which pages are checked? | (a) The open page only: fast, but the user must open each page to learn where the library is not used. (b) A count per page for the whole file, with findings and buttons only for the open page: shows where to look, but takes longer to read | **(a)** for the first version |
| **D-8** | A line under the agent's reply (FR-4.3)? | (a) Yes: the user learns at once what the agent left unlinked, but the chat gets one more kind of message. (b) No: findings show only in the list and the panel, and are easier to miss | **(a)** |
| **D-9** | Does ignoring a Reuse group hide later findings of it on that page? (29 December 2026) | (a) Yes, with the button "Ignore on this page": a colour used on purpose does not come back with each new layer, but a later mistake with the same colour on that page is hidden too. (b) No, as every other group (SRS-24 FR-11.4): one rule for all groups, but the user ignores the same colour again and again | **(a)** |

D-5 (remind the agent at the end of its turn) is no longer a decision. It is the default of an existing switch and is now in FR-7.1. Its number is not used again.

Settled in the text: token or library colour (FR-1.4), hints on by default but closed, no saved version before a fix (undo is the way back), and no fix across pages.

### 8.1 New in version 0.3

These follow from SRS-24 and were chosen while writing this version. The product owner accepted all of them on 29 December 2026.

1. Reuse findings come last in their level, so they give way first in the list and in the request to the agent (FR-4.1, FR-5.6).
2. "Ask the agent to fix these" also includes findings that have their own fix button (FR-5.6).
3. "Ignore on this page" does not cross levels (FR-4.5).
4. The texts of FR-2.5, the question of FR-4.5 and the button "Open Page check" (FR-4.3).

## 9. Acceptance criteria

- **AC-1 (formal).** `npm run test:formal:srs26` passes, and `npm run test:formal:srs26:mutants` reports 0 problems (§10). Covers the requirements in §10.1, in the models.
- **AC-2 (contract).** Each kind returns the FR-3.2 fields. Lossless findings run on one click, also when a token and a library colour both fit, and the result then offers the other. Lossy ones, and any with `choices`, change nothing before the preview button. The preview reads fresh values and lists losses. A test kind added outside this SRS, whose targets are assets with `pageId` null, works without changes to the contract code: its finding has a `subject` and no shapes, can be ignored and restored, shows library and folder, and has Show only for a component with a main in this file. Covers FR-3.1 to FR-3.4, FR-2.1, FR-2.4.
- **AC-3 (safe apply).** With a fake Penpot: a target edited after the preview is skipped and the others are fixed; an unrelated text edit does not stop a link; a link the user made in the meantime is kept; an asset that is deleted or has a new value, a running turn, a running move, a wrong page and an asset of another file each change nothing, with the right text; an asset fix runs whatever page is open; an edit during a wait is respected and the placed instance is removed; a failure at each step of a replacement leaves the original; layers not named never change. After a fix, the SRS-23 source is dirty before any save event. Covers FR-3.5 to FR-3.7, FR-3.9, FR-3.10, FR-3.14.
- **AC-4 (undo, by hand in Penpot).** For each kind, single and at the limit, one Ctrl+Z restores the design, and the finding returns. A click that changed nothing adds no step. Covers FR-3.8, FR-4.4, U-3, U-9.
- **AC-5 (several).** 240 equal colours give one row and "Link the first 100 of 240". The rest stay listed. An ignored layer is not linked. Two rules, levels or assets are never mixed. With more findings than the limit, the row shows "300+". Covers FR-3.11, FR-4.2, FR-1.6.
- **AC-6 (only the user).** No agent tool or script function runs a fix. After a user's fix, the turn record does not hold its layers. Covers FR-3.12.
- **AC-7 (rules).** Fixtures for each rule: one that must be found, one just outside the limit, and each case of FR-1.3. Two assets of one type with the same value are offered in the FR-1.4 order, and a token and a library colour give one pick without `choices`. Neither a main nor its sibling variants are reported. Two icon buttons with different icons are not a strong match. A text that equals a library style is never reported. Each rule has an effect of at most 90 characters and is never asked for its impact. Covers FR-1.1 to FR-1.5, FR-1.8, FR-2.2, FR-2.3, FR-2.5.
- **AC-8 (no double reports).** A fixture for each row of FR-1.7 gives exactly the finding the table names. Covers FR-1.7.
- **AC-9 (detach).** A detach by tool and one by script are each reported once and can be linked back. One by the user is not. After a reload R-5 is gone. Covers FR-1.9.
- **AC-10 (both places and states).** The list and the Diagnosis panel show the same findings, and a change in one shows in the other. Every row of FR-4.6 appears in its situation, Page check names the libraries that were not compared, and "No missed reuse found" never appears after a partial comparison. With SRS-23, a library that its index calls dirty is shown so here. Rows of other pages have no Reuse flags. With "Show me" off, a rule appears in neither place. An old finding keeps its tag and button. An ignored finding returns only when its value changes. **Ignore on this page** stores one entry and hides a later finding of the same group, but not one of another asset, level or page. Restoring it leaves findings ignored one by one ignored. What it hides is not counted, not fixed and not given to the agent by any route. A group of another rule, and one of R-4, still lists a later place again (SRS-24 AC-48). Covers FR-4.1, FR-4.5 to FR-4.7, FR-4.9, FR-1.10.
- **AC-11 (access).** Every action works with the keyboard alone, focus moves as in FR-4.8, results are announced, and labels follow FR-3.13. Checked with one screen reader. Covers FR-4.8, FR-3.13.
- **AC-12 (fixes in Penpot, by hand).** For each kind, the result matches the "kept" and "lost" lists of FR-5, in plain, group, flex and nested parents, with a variant, and with an asset from a connected library. Parts with a reason in FR-5.3 have no replace button but offer Ask the agent. A part with a component's main inside it has none, and after a click that finds one there the part and the component are still there (FR-3.4, FR-5.3). A colour token on a layer with two fills opens a preview. Items marked [Later] are tested when they are built. Covers FR-5.1 to FR-5.6, U-2, U-4, U-6 to U-8.
- **AC-13 (real file, report only).** On one real file with a library: findings per rule, how many a designer calls wrong, time of a check, and freeze of the largest fix. NFR-1 and NFR-2 pass or their numbers are changed here. No network request is made by a check, a preview or a fix. Covers NFR-1 to NFR-4.
- **AC-14 (agents).** Tests check the tools and instructions of FR-6.2, the detach rule, the FR-6.4 note and the finding text of FR-6.6. The request of FR-5.6 has the ids of layer, asset and library, and 30 Reuse Warnings leave a B-4 Warning in it. By hand, with a model and with and without SRS-23: asked for a screen that needs an existing button, the Drawer places it. Report how often. Covers FR-5.6, FR-6.1 to FR-6.6.
  - **By hand, 31 December 2026** (Penpot, e2e build, `gpt-6-luna`, level Low, a file with 13 components). The Drawer, asked for the bottom of a checkout screen with a primary button, placed a linked copy of the existing button in **3 of 3** runs with project search and in **3 of 3** without it. Without it, the prefix "Button" found nothing, because the path is "Actions / Button"; each run then listed the library.
  - One run each: a colour of the brief was linked; the Modifier placed the Secondary variant (once with and once without project search); the Component Builder reported an existing component and made nothing; a detach only when asked, and said in the reply; without scripts the Drawer placed the button too. One run was only partly right: asked for a disabled state, the Component Builder extended the variant set, but the new variant looks like Primary and two copies stayed on the page. Its `push-to-main` had reported success although Penpot took the change back (a fault in `manage-instance`, older than this part).
  - Not run: a component of a connected library placed by an agent, and a search that finds nothing.
- **AC-15 (chat line and settings).** The FR-4.3 line has the right count, opens the list, and is absent when nothing is left, or "Show me" or Lint is off. Saved settings are unchanged after the update. The docs list the topics chosen in D-6. A detach finding (R-5) is a Hint and is sent to the agent. The registry and its tests hold the new rules. Covers FR-4.3, FR-7.1 to FR-7.4.

### Results of part 3, 31 December 2026

Tests with a fake Penpot. Tried in Penpot on 31 December 2026 (build 1b74d0b, a file with 13 components and a page of 3,764 layers): one link, Link all (12, and the first 100 of 240, longest freeze 258 ms), changes since the check, choices, ignoring, keyboard, strokes and one undo per click passed; a second fill with a gradient or an image stays as it was; a check took about 1.7 s with Reuse and 1.5 s without. An agent run with an unlinked library colour got 3 suggestions with their ids and linked all 3 (one run). **Found, not repaired in this part:** the list of libraries is only read again after a reload (a library connected or disconnected meanwhile keeps its old state; a click on such a button is refused and changes nothing), Enter pressed twice links two findings, the result text stays after a later edit by hand, counts over 300 read differently in three places. Repairs are planned in parts 4 and 6. Open: AC-11 with a screen reader, the rest of AC-12, AC-13, and the trial of token names.

- **AC-2:** met for `link-colour` and a test asset kind. Not met: after a token and a library colour both fit, the result does not offer the other, because a token has no button. The finding offers the library colour instead.
- **AC-3:** met for `link-colour`. An edit during a wait and the failures of a replacement wait for part 6.
- **AC-5:** met.
- **AC-6:** met.
- **AC-7:** met for R-1. The other rules are not built.
- **AC-8:** met for the B-9 row. The other rows wait for their rules.
- **AC-10:** met in Page check. The Diagnosis panel is part 4.
- **AC-14:** the line of a Reuse finding and the order of the request are met. The run with a model was not made.
- **AC-15:** met for R-1 (registry, settings, docs). The chat line and R-5 are not built.

**Known limit of FR-1.10 without the SRS-23 index:** the colours of the connected libraries are read once and kept. A library connected later, or a colour changed in one, is compared only after a click on **Check again** (also after a fix that found its asset gone or changed, and when another file is opened).

### Results of part 4, 31 December 2026

Tests with a fake Penpot and a test browser (jsdom), then a trial in Penpot on 31 December 2026: the section and its flags, single and bulk fixes with one undo each, ignore and restore, the line under a reply, a selection, five tabs at 320 px, and Escape all work. With a model (3 runs) the line showed in 1 of 3; in the other two the agent had repaired or dismissed what it left. Not tried: a screen reader.

- **What it shows before part 6:** R-1 only. No row can say "Copy of a component" until R-3 is built.
- **AC-10:** met in both places for R-1: the same findings and buttons, a change in one shows in the other, the texts of FR-4.6 (the section says the "no library" text also without the SRS-23 index, when there is nothing at all to compare with), **Try again** for a library that may be out of date, flags on the rows of the open page only, "Show me". Not checked by hand: a dirty library of the SRS-23 index.
- **AC-11:** the section, its fix buttons, the preview with Escape, the focus after a fix and the status region are tested. Open: the check with a screen reader.
- **AC-15:** the line has the right count, opens Page check on the first of its findings, and is absent when nothing is left, or "Show me" or Lint is off, or the reply was stopped or failed. Not checked with a model.
- **Limit of the line:** without the SRS-23 index the check taken before a message does not read the connected libraries; it compares with their colours that the panel already keeps. Until the first read, or after they are forgotten (Check again, another file, a fix that found its asset changed), a finding about one of those colours is counted only on a layer the agent made (FR-6.6).
- **Open Page check** focuses the finding when the list draws it, also from a later check and past the 20 rows of its section. While a selection is checked the finding may not be listed: the focus then stays on the first control of the list.

### Results of part 6, 31 December 2026

Tests with a fake Penpot and a test browser (jsdom), then a trial in Penpot on 31 December 2026. Not tried: a screen reader, and a run with a model that uses these rules.

**In Penpot:**

- Replaced correctly: parts in a plain board, a group, a flex row and a flex column, with pictures, all 16 flex settings, variants, a component of a connected library, a top board with a comment. Several parts of one parent keep the layer order. One undo takes back 1, 2 or 20 replacements exactly, ids included. What was kept and lost was what the preview said.
- No button, with a reason: a part in a grid, locked, flipped, a main component, a part that a prototype link points at. A rotated part is not found at all.
- A library changed, connected or disconnected is seen after **Check again**, with and without project search.
- **Speed (NFR-2, AC-13).** On a page of 3,764 layers, 20 replacements held Penpot for 2.3 s and then 1.1 s: **the target of 1 s is missed**. After a repeated reading of the page was taken out: 1.7 s and 1.1 s (measured once). The preview of 20 takes 0.9 s. On a small page 0.6 s and 0.2 s. A check holds Penpot for at most 132 ms at a time (the target for reading components is 50 ms).
- Repaired after the trial: flex parts with several children were never replaced; the user's selection was lost; a group of component findings closed the panel; hundreds of colour findings pushed the copies of components off the list.
- Known: a change made less than 0.1 s before the click shares its undo step with the replacement. Penpot gives a placed instance the constraints of its new parent (left and top, in a group scale), so the preview names the part's own constraints only when they are others.


- **AC-3:** met for `replace-with-component`: a part edited, deleted or (in a plain parent) moved during the wait keeps its place and the placed instance is removed; a failure at placing, position, name, text, interaction or removal leaves the part and no instance; a component changed or gone since the preview changes nothing. Also tested: several parts of one parent keep every place in the layer order; a change after the preview of an effect, export setting, font or text style, picture, stroke or interaction leaves the part; a part goes only when its instance holds its texts, pictures, name, interactions, place or flex settings (margins and size limits included). Not seen: a style change inside a text that already has mixed styles.
- **AC-4:** met in Penpot (above). With the fake, 1, 2 and 20 replacements are one undo block each.
- **AC-7:** met for R-3 (strong), R-4 and R-5. **AC-8:** met for the rows of R-3, R-4 and R-5. **AC-9:** met by tool and by script with the fake; not after a real reload.
- **AC-12:** met in Penpot (above). Also tested with the fake: what is kept in a plain and a flex parent, no button for a part that is locked, flipped, rotated, in a grid, a main component itself, or pointed at from outside, and the lines of the preview.
- **AC-13:** not measured for the background reading.
- The preview also lists layers, texts and pictures with no match, hidden layers, and opacity, blend mode, text style and constraints that differ. When the page changes during the wait, the result says that an extra instance may be there.
- **Read-back.** The part goes only when the instance holds what the part sets. Pictures are compared by their id. A flex setting left at its default, such as no size limit, may stay as the component has it (the preview names a size limit of the component). An own interaction aimed at the part itself is not copied, and the preview says so. When the instance does not match, the result says so and the reply holds which comparison failed (for a trial; also in the console).
- **AC-10 (FR-4.6), after a trial of part 4:** with project search on, **Check again** reads the lists and the connected libraries again before it checks; a library that was not read counts as "may be out of date". The components are read again too, and the old reading counts as out of date until that ends. While a selection is checked, the other rows of the Diagnosis tree keep the flags of the last page check. Without a click on Check again a change made in a connected library since the last agent turn is not seen.
- **AC-15:** met for R-5 (Hint, sent to the agent by default).
- A part that is itself a main component has no button, with the reason "This part is a main component.": replacing it would take the component from its copies. The SRS does not name this case (FR-1.3 excludes only a main's own component and its siblings, and FR-5.3 does not list it); the finding is still shown.
- A push to a main that Penpot takes back is now reported as not applied (the fault noted under AC-14).

### Results of part 6.1 (later items), 1 January 2027

Tests with a fake Penpot and a test browser (jsdom), the trials TR-1 and TR-2 (§7.2), and the built plugin in Penpot, used with real clicks (no model). **Not tried:** a real theme, a screen reader, and a run with a model.

- **Built:** R-2 with `use-text-style`, weak R-3 matches (Hint), R-6 with `use-token`, and the R-1 button on a B-9 finding that advises a colour of this file's library. Both fixes are switched on for all types after the trials, with 100 targets a click. R-2 and R-6 are Hints, shown and not sent to the agent.
- **AC-7, AC-8:** met with the fake for R-2, R-6 and weak R-3.
- **R-6 with a selection (FR-1.2):** built after the first trials; a selection and the page give a layer the same finding for each of the five properties (`src/plugin/__tests__/r6Selection.test.js`). In Penpot radius and font size passed with the token used only in another board, and a type that no layer uses gave no finding. Worst case, a page of 3,700 layers that never uses a token type: a check of one selected board takes 1.45 to 1.50 s instead of 0.10 to 0.12 s (5 runs each), in steps, so the tab is not held longer. On the page of 3,764 layers it stays at 0.1 s.
- **In Penpot, R-6 and `use-token`:** radius, stroke width and font size with 1, 3 and 100 layers, gap with 1, 3 and 100, padding with 1, 3 and 60, grid gap with 1, 3 and 6: only the right token on, one undo takes all back. 100 layers take 1.2 to 1.8 s. A key pressed during the fix stays an undo step of its own.
- **In Penpot, R-2 and `use-text-style`:** 1, 20 and 100 texts, a style with capitals, line height only, and a style of a connected library: one undo each; content, colour, alignment and place stay.
- **In Penpot, the button on B-9:** fill, stroke and a half transparent fill; the opacity stays; one undo; a layer recoloured while the preview was open was left alone.
- **In Penpot, weak R-3:** a strong copy is a Warning, a weak one a Hint, a part 11% wider nothing. The preview names what differs; one undo. **How often a weak match is wrong is not known:** 21 test pages had none. Of four parts built to fool the rule (same kinds of layers, size within 10%, other names) all four were named, and three were plainly no copies.
- **AC-13, page of 3,764 layers, 3 runs:** the check reads in 1.17 to 1.20 s and the rules take 0.14 to 0.16 s, the same with and without R-2 and R-6. That page has no texts. On a page of 3,700 layers with 1,800 texts the read takes 2.0 s instead of 1.7 s, and one of three checks with the new rules was cut off at the 2 s limit of the trial.
- **Plugin closed during the wait:** with a real click on the close button 0.16 to 0.57 s after the click on the fix, the tokens were on and one undo took them back, 12 of 12. `replace-with-component` the same, 4 of 4. Closed by a program 12 ms after the request, Penpot's undo did nothing for up to 91 s; without input it came back after 35 to 76 s, or after a reload of the tab.
- **Large fixes hold the tab:** 1.2 s for 100 font sizes, 2.0 s for 100 radii on the page of 3,700 layers.
- **Repair after the merge (FR-5.2, 1 January 2027):** the link to a style of a connected library was broken. In Penpot `shape.applyTypography` saved the style's id under the open file, where there is no such style (4 of 4); `applyToText` of the style saves the library's id (1 of 1). The fix now uses `applyToText`. Values and undo with it are not measured again (TR-2 used `applyTypography`).
- The report shows at most 300 Reuse findings. On a page with 1,800 near texts the radius findings filled it and the text style finding did not show; with one board selected it did.
- **Known limits:** a layer that cannot take a property makes that fix wait the full 3 s before it is answered. A token that arrives after 3 s is an undo step of its own; it is answered as not known when no layer of the click showed one, and as failed when others did (the longest seen is 0.86 s). A change by the user during the wait shares the undo step of the fix. A panel closed or reloaded during the wait can leave the undo block open (above). With a selection, when the reading time cuts the search of the page for token types (FR-1.2), the token hint of such a type is missing and nothing says so.

### Results of part 6.41 (a part that holds a main component), 2 January 2027

In Penpot, test file, no model.

- **AC-12:** a part that holds a main component has no **Replace** button, in 5 of 5 files.
- A part made a main component while the preview was open: nothing was replaced, 2 of 2.
- A normal **Replace** and one Cmd+Z: 2 of 2.
- On an older build the component was really lost (seen once), and one Cmd+Z brought it back.

## 10. Formal verification

Two models. **The life of a finding and its fix:** [`specs/quint/srs26_reuse_guardrails.qnt`](../../../specs/quint/srs26_reuse_guardrails.qnt) (Quint 0.33.0). A state machine with three layers, two library items that are themselves targets (one in the open file's library, one in a connected library), two assets and two libraries. Users, collaborators and the agent can change the design between any two steps of check, ignore, preview, click, wait, undo and giving findings to the agent.

**The request to the agent:** [`specs/lean/srs26/Srs26/Request.lean`](../../../specs/lean/srs26/Srs26/Request.lean) (Lean 4.37.1). A pure function from the open Warnings to what "Ask the agent to fix these" holds. It covers the rules of SRS-25 too.

### 10.1 Requirements covered

| Requirement | Invariant | What it states |
|---|---|---|
| FR-3.6 | `applied_unchanged` | Every target a fix changed was, just before, what the fix relied on: all of it for a lossy fix, value and link for a lossless one. Also after a wait |
| FR-3.6 | `keeps_other_link` | A link made in the meantime is not overwritten |
| FR-3.3, FR-3.6 | `lossless_loses_nothing` | A one-click fix changes the link and nothing else |
| FR-3.6 | `no_dead_link`, `no_changed_asset` | No layer is linked to an asset that is gone or has a new value |
| FR-3.5 | `only_named_changed` | A fix changes only targets it named |
| FR-3.7 | `no_fix_in_turn`, `no_fix_in_move`, `no_fix_off_page` | No fix runs during an agent turn or a move, and none changes layers off the open page |
| FR-3.7 | `only_own_assets` | An asset of another file is never changed |
| FR-3.8, FR-5.5 | `one_undo` | A fix that changed something is one undo step, also when what it wrote shows only after the wait (the block is held), and undoing it gives back the design. One that changed nothing adds none |
| FR-3.9 | `failed_kept` | A target on which the fix failed still exists |
| FR-3.6, FR-3.9 | `no_leftover` | When a fix has ended, no instance it placed for a skipped or failed target is left |
| FR-3.10 | `report_exact` | Each named target is reported once, and "fixed" is true |
| FR-3.11 | `one_asset_per_fix`, `no_ignored_named` | One fix uses one asset, and a one-click fix includes no ignored finding |
| FR-4.5 | `ignored_hidden`, `group_hidden` | An ignored finding is hidden while its value is the same. An ignored group also hides later findings of it |
| FR-4.5, FR-6.6 | `hidden_not_sent` | What the user hid, one by one or as a group, is not given to the agent |
| FR-1.3, FR-4.4 | `linked_not_listed` | A target that was linked at the check is not listed, so a fixed one does not come back |
| FR-4.6 | `no_false_none` | "No missed reuse found" (`none` in the model) is said only after every library was connected and read |
| FR-1.6, FR-4.1, FR-5.6 | `page_first`, `never_pushed_out` (Lean) | However many Reuse findings there are, they push no finding of today's rules out of the request |
| FR-5.6 | `from_list`, `at_most_max`, `count_exact`, `no_button_iff` (Lean) | The request holds only listed findings, at most 20. The number on the button is its length. There is no button when it is empty |

Covered in part:
- FR-4.5: the model has one page, one rule and one level, so that an entry stays with its own page, level and asset is covered only for the asset. The rest is a matter of the entry's key: AC-10. That R-4 follows SRS-24 is in `specs/lean/srs24/Srs24/Groups.lean`.
- FR-5.6: the Lean model has the kinds and the limit, not the words or ids of a line (AC-14).
- The model treats the re-check and write as one step, before and after a wait. That Penpot allows this, and groups it into one undo, is what U-3, U-8 and AC-4 test. An instance placed before a wait is not in the model's undo history.
- FR-4.6 covers libraries, not a page that was read only in part, and it does not tell "may be out of date" from "still being indexed".
- That a preview leaves out ignored findings is built into the model but has no invariant, because the user can ignore one after the preview opened.
- Asset targets cover the contract only. SRS-25 owns their rules and fix kinds.

### 10.2 Not covered (not formalized)

- FR-3.1, FR-3.2, FR-3.4, FR-3.13, FR-2.1 to FR-2.5, FR-4.1 (but the order), FR-4.2, FR-4.3, FR-4.7 to FR-4.9: data shape, layout, wording and access. For FR-3.3, `choices` and the offer of the other asset. AC-2, AC-5, AC-7, AC-10, AC-11, AC-15.
- FR-5.3, when a part has no button, also the main inside it (part 6.41): the model's targets have no layers inside and no state that blocks them, so none of these reasons is in it. It is a property of the layer tree, tested in `replaceKind.test.js` and `r3CopyOfComponent.test.js`. AC-12.
- FR-3.11: limits. AC-5.
- FR-3.12: who can call a fix is a matter of wiring. AC-6.
- FR-3.14: one call to SRS-23, whose own model covers dirty sources. AC-3.
- FR-1.1, FR-1.2, FR-1.4 to FR-1.10, and the main and variant exclusion of FR-1.3: matching rules and their limits are functions on data, tested with fixtures. AC-7 to AC-10.
- FR-5.1 to FR-5.5: what Penpot keeps and loses (but that the undo block of `use-token` is held, above). The 3 s limit, the reading every few ms and the five token types are not modelled; they are tested with the fake file, which gives a token some ms after the layout wait. AC-12.
- FR-6.1 to FR-6.6 (but `hidden_not_sent`): instructions and model behaviour. AC-14.
- FR-7.1 to FR-7.4: settings, already modelled by SRS-20 for any rule, and the registry. AC-15.
- NFR-1 to NFR-4: speed, privacy and cost. AC-13.

### 10.3 Checks

**The model on the real code (part 3).** `src/stores/__tests__/reuseFix.model.test.js` follows the Quint model with seeded random walks on the real lint and R-1, fix store, fix handlers, ignore functions, agent filters and empty-state text, over a fake Penpot file of three layers and two library colours. Command: `npx vitest run src/stores/__tests__/reuseFix.model.test.js`. Result, 31 December 2026: passed with 300 walks of 30 steps (the default) and with `MODEL_RUNS=3000`; four sabotaged runs each broke their invariant. It covers FR-1.3, FR-3.3, FR-3.5 to FR-3.11, FR-4.4 to FR-4.6 and FR-6.6, as far as the invariants of §10.1 do. As built in part 3 it did not follow `place`, `finish` and the wait (added in part 6, below) nor `no_fix_in_move` (SRS-25; only the hook is tested). The lossy fix and the asset fix in it are kinds that the test registers. One difference for part 6: in the model the apply of a lossy fix compares with what the preview read, in the code with the `expects` of the finding, which is stricter for a change made before the preview. This is a bounded random check, not a proof.

**One difference for `use-token`.** In the model (`clickWait`), a layer that no longer matches at the click is left out of the report: only the written targets are named. The code counts it as skipped.

Run for part 3, 31 December 2026: `npm run test:formal:srs26` passed (typecheck, no violation in 20,000 traces of 30 steps, `lake build`), and `npm run test:formal:srs26:mutants` reported 21 mutants, 16 witnesses, 0 problems. The models did not change.

Run for part 4, 31 December 2026: `npm run test:formal:srs26` passed (typecheck, no violation in 20,000 traces of 30 steps, `lake build`), and `npx vitest run src/stores/__tests__/reuseFix.model.test.js` passed with its default 300 walks of 30 steps. The models did not change. Of FR-4, the order of FR-4.1 stays the only part that is modelled here; FR-4.3 and FR-4.7 to FR-4.9 stay not formalized (§10.2) and are tested. The mutants were not run again.

**Part 6: place, wait and finish on the real code.** A second walk in the same file runs the real R-3, fix store, fix handlers and `replaceKind` on drawn parts and a component of this file and of a connected library, with a wait that the walk ends. While it waits, parts are edited or deleted, the main changes or goes, a turn starts, the page changes and a Penpot call fails. It checks `applied_unchanged`, `only_named_changed`, `no_fix_in_turn`, `no_fix_off_page`, `no_dead_link`, `no_changed_asset`, `failed_kept`, `no_leftover` (an instance stays only for a target reported as not known), `report_exact` and `one_undo` (one block, none left open). Covers FR-3.5 to FR-3.9 and FR-5.3 as far as these invariants go. **One difference:** the model says a fix that changed nothing adds no undo step; the code leaves one empty step when it placed an instance and removed it (U-8). Three sabotaged kinds (the check after the wait always passes; the original goes first; the instance of a stopped target stays) each broke their invariant.

Run for part 6, 31 December 2026: `npx vitest run src/stores/__tests__/reuseFix.model.test.js` passed (9 tests; 300 walks of 30 steps each, the default). `npm run test:formal:srs26` passed (typecheck, no violation in 20,000 traces of 30 steps, `lake build`) and `npm run test:formal:srs26:mutants` reported 21 mutants, 16 witnesses, 0 problems. The models did not change. FR-1.7 and FR-5.3 (what is kept and lost) stay not formalized (§10.2) and are tested.

Run for part 6.1, 1 January 2027. The model got the guard `G_HOLD` (FR-5.5): with it off, a lossless fix that waits (a token) is not one undo step; `clickWait` and `finish` stand for the wait for the token, and a layer is judged alone, as the code does. `quint typecheck`: no errors. `quint run --invariant=all_inv --max-samples=4000 --max-steps=30`: no violation. With `G_HOLD = false` in a scratch copy `one_undo` was violated, and the states of a waited link that applied and one that stopped were both reached, at the same bounds. The mutant script and `lake build` were not run again (the Lean model did not change). `src/stores/__tests__/reuseFix.model.test.js`, which now also walks `use-token` with tokens that arrive late, passed (13 tests, default 300 walks; the sabotage that closes the block early breaks one undo). This covers FR-3.6, FR-3.8, FR-3.10 and FR-5.5 in part, as a bounded random check.

Run after R-6 with a selection, 1 January 2027: `npm run test:formal:srs26` passed (typecheck, no violation in 20,000 traces of 30 steps, `lake build`). The models did not change: which layers a check reads (FR-1.2) is not formalized (§10.2) and is tested.

Run for part 6.41, 2 January 2027: `npm run test:formal:srs26` passed (typecheck, no violation in 20,000 traces of 30 steps, seed `0x3de678f92f440dc3`, `lake build`). The models did not change (§10.2). A bounded check is evidence, not proof.

```
npm run test:formal:srs26            # typecheck, then all_inv with 20,000 samples of 30 steps, then lake build
npm run test:formal:srs26:mutants    # 22 mutants and 18 witnesses, same bounds
```

Quint and Lean (`lake`) must be on `PATH`. Result, 29 December 2026:

- `quint typecheck`: no errors. `lake build`: no errors.
- `quint run`: no violation found in 20,000 traces of 30 steps.
- Mutants: with one guard at a time set to `false`, the matching invariant was violated in all 21 cases: `G_RECHECK`, `G_RECHECK_WAIT`, `G_LINK_STATE`, `G_SCOPE`, `G_SAME_ASSET`, `G_SKIP_IGNORED`, `G_ONE_UNDO`, `G_TURN`, `G_MOVE`, `G_PAGE`, `G_OWN`, `G_ASSET_GONE`, `G_ASSET_VALUE`, `G_DELETE_LAST`, `G_CLEAN`, `G_REPORT`, `G_IGNORE`, `G_GROUP`, `G_SEND`, `G_LINKED`, `G_PARTIAL`. `lossless_loses_nothing` has no mutant of its own.
- Witnesses: all 16 states were reached, among them one-click and previewed fixes of all three layers, a partly skipped fix, a failed target, a link applied after a text edit, a fix that went on and one that stopped after a wait, an asset fixed while another page was open, an undone fix, a group that hides a later finding, a finding given to the agent while an ignored group is held back, and both empty states.

Run for part 1 (agents), 31 December 2026: `npm run test:formal:srs26` passed (`quint typecheck` with no errors, no violation in 20,000 traces of 30 steps, `lake build` completed). The models did not change. FR-6.1 to FR-6.5 stay not formalized (§10.2: instructions and model behaviour, checked by AC-14), and FR-6.6 is covered in part by `hidden_not_sent`. The mutants were not run again.

Bounds: 20,000 random traces of up to 30 steps, three layers, two library items, two assets, two libraries, an undo history of six. This is a bounded random check, not an exhaustive one. It is evidence, not proof. The theorems of the Lean model are proofs, for lists of any length, about the model and not about the code.

## 11. Build order

Parts 1 to 6 are built, and of the Later items all but the R-4 button (part 6.1). Each part follows the four-role pattern in `CLAUDE.md`.

**First version**

1. **Agents:** FR-6. It needs no spike and nothing from the other parts, so it can ship first. SRS-23, in progress on its own branch, will change the same agent files, and part 1 of SRS-25 changes the Component Builder. Do these one after the other, not at the same time.
   - **Built, 31 December 2026:** the reuse tools of the Drawer and the Modifier (FR-6.2), the order of search, read, place and draw with and without project search (FR-6.1, FR-6.5), the agent texts and the detach rule (FR-6.2, FR-6.3), and the note on an equal component name (FR-6.4; equal means the same folder and name; the note is not given for a component made by the raw Penpot API in a script, for a rename, or for a variant set). For FR-6.6 the route that exists applies: only this turn's findings, fixed or dismissed with a reason.
   - **Left of FR-6, for part 3:** the line of a Reuse finding with asset id, library id and tool (FR-6.6, FR-5.6), the test "30 Reuse Warnings leave a B-4 Warning" (AC-14), and the Send default of R-5 (FR-7.1).
2. **Spikes for links:** U-3, U-7, U-8 and U-5, for `link-colour`.
3. **Contract and R-1:** the FR-3 code, `link-colour`, groups by asset, **Ignore on this page**, the registry (FR-7.4), the settings, the button in Page check. It builds on the merged code of SRS-24. This alone covers the most common case.
   - **Built, 31 December 2026,** and tried in Penpot (see the results above). No button for a token (U-7); strokes have one since their trial (`STROKE_FIX` in `src/utils/fixActions.js`). Trial steps `link-stroke` and `tokens-of` are in the e2e build. Left for later parts: the six "no findings" texts of FR-4.6 are built but shown only with the Diagnosis panel (part 4), and the hook for a design system move always answers no (SRS-25). The Send default of R-5 comes with R-5. The trial steps `link-stroke`, `tokens-of`, `use-token`, `apply-token`, `read-mains`, `image-fill`, `comment` and `comments` were taken out of the test build on 2 January 2027 to keep it under its limit; they are in commit `3a351d36`.
4. **Diagnosis panel** and the chat line (FR-4).
   - **Built, 31 December 2026,** and tried in Penpot: the Reuse section of the Diagnosis panel, the flags on its rows, and the line under a reply (§9, "Results of part 4").
5. **Spikes for components:** U-1, U-2 and U-6, then U-3, U-8 and U-5 again, for `replace-with-component`.
6. **Components:** background reading, strong R-3, R-5, `replace-with-component`, and R-4 with **Ask the agent**. Then docs and rule pages.
   - **Built, 31 December 2026,** and tried in Penpot (§9, "Results of part 6"). `docs/guardrails.md` has the three rules; the rule pages of the website are not written.

**Later,** each when the owner asks for it: R-2, weak R-3 matches, R-6, the button on B-9 findings, and the R-4 button (spike U-4, and the home of SRS-25). The first four are built as part 6.1 (1 January 2027, §9); the R-4 button is not.

SRS-25 can build on the contract after part 3. Its asset kinds needed spike U-9, which passed (1 January 2027), and are built.
