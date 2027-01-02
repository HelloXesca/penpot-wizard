# SRS-25: Design system skills and guardrails

**Document ID:** SRS-25
**Title:** Design a design system, audit it, and move a wrongly placed one into its default place, with guardrails on the health of the system itself
**Version:** 0.4
**Status:** Draft. **Parts 3 and 4 are off in develop: waits for the product owner's decision, because of two new faults (SRS-37 §3, numbers 36 and 37).** Part 6.16 had them on by the product owner's order of 1 January 2027; `relocation` in `src/utils/switches.js` turns them on again. All decisions of §8 were made by the product owner on 25 December 2026: every recommendation accepted. The points of §8.1, new in version 0.3, were accepted on 29 December 2026. Part 1 of the build order (§11) is built (31 December 2026): the home, the Component Builder's lookup, one way to name tokens and the setup skill. Part 2 is built (31 December 2026): findings about assets, the six rules H-1, H-3, H-4, H-6, H-8 and H-10, the audit and its report, and the audit skill. Part 3 is built (31 December 2026) and **switched off**: relocation on the page of the home, the message about an interrupted move, `plan-relocation` and the relocation skill. The test in Penpot found faults in moving (§9.3), so users and agents meet none of parts 3 and 4. Part 4 is built (31 December 2026), and switched off with it, as the fallback of FR-5.11: moving between pages is not built (T-2 failed); what the plugin can't move is listed with two ways out and the steps by hand, and the report says the text of FR-5.13. The repair, SRS-36, is built (1 January 2027) and is switched off as well: an interrupted move now asks the user, but two faults are left when the user changes the screen by hand before answering (SRS-36 §10). Part 2 was tried in Penpot and works; some limits were missed or not proven (§9.2). For the other parts see §9.1 to §9.4. The Later items are built (1 January 2027), but for W-4, which is left out, and FR-5.12 with W-5's move, which needs relocation and stays unbuilt; part 6.2 is merged and on; it passed its test in Penpot, with NFR-1 missed on a large file. What was tried and what was not is in §9.5. Formal models written and checked (§10). Version 0.4 records the trials in Penpot of 30 December 2026 (§7.2): moving on one page works, moving to another page by the plugin does not, and by hand it does. The requirements were not changed.
**Last updated:** 2027-01-01
**Author:** drafted by an AI agent for the product owner
**Repositories:** plugin `penpot-wizard` (skills, audit, relocation, rules); website (rule pages, SRS-20 FR-13)
**Depends on:** SRS-26 v0.3 (findings about assets, FR-2.4, and the fix action contract, FR-3), SRS-8 (skills), SRS-10 (library, token, page and version tools), SRS-15 and SRS-20 (rules, settings, routing), SRS-24 v1.2 (Page check, its groups, "Why it matters", "Ask the agent to fix these"), SRS-19 and SRS-21 (Diagnosis panel). SRS-23 (search) helps and is not required (FR-6.6)
**Amends** (those documents are not edited yet):
- SRS-19 NFR-2 and SRS-21 NFR-2, "the panel does not change the design": the panel can now start a move, save the home and settle an interrupted move, each on a click. Reading and the audit still write nothing.
- SRS-21 FR-1.1: the "Layers" and "By surface" control gets a third option (FR-4.8).
- SRS-20 FR-5.2, as SRS-26 FR-4.9 does: the audit report also shows findings whose Show me is off (FR-4.8). SRS-20 D-12, six topics: there are now eight (SRS-26 D-6).
- SRS-15 FR-21.2: a finding about an asset has no layers, so "caused by the agent" is decided another way (FR-6.7).
- SRS-24 FR-6.5 and FR-11.7: "Ask the agent to fix these" leaves out H-1 and names assets (FR-6.5). SRS-24 FR-11.1 and FR-11.2: Page check gets a part that is not about the page, and its line counts it apart (FR-4.8). SRS-24 Appendix A: ten more effects (FR-6.8).
- SRS-23 FR-2.4: a move by the user also marks the open file's source dirty (FR-5.6).

**Source:** the product owner's request of 25 December 2026, and [`docs/penpot-research/researchdesigner.md`](../../../docs/penpot-research/researchdesigner.md)

**Boundary with SRS-26.** SRS-26 is about *using* the system: unlinked values, parts drawn by hand, detached components. This SRS is about *building and caring for* the system. SRS-26 also owns the fix action contract. This SRS uses it and does not define it again.

**[Later]** marks what is specified here but is not in the first version (§11).

### Changes from version 0.2

SRS-24 (clear findings) and SRS-28 (card guardrails) are now in the code.

- **FR-6.5** "Ask the agent to fix these" now takes the first 20 Warnings of the list, so H-1 is left out by a rule of its own, and the line of a health finding names the asset.
- **FR-6.5** Repeated findings are grouped from two on, as SRS-24 does, in place of from eleven on.
- **FR-4.8** The list is now called Page check, and says what it covers. Health findings are about the file, so they have a part of their own there and are counted apart.
- **FR-6.8** Each rule has a "Why it matters" text and is never asked for its impact.
- **FR-6.1** The registry has 43 rules, not 35, and what a new rule needs is listed.
- **§2** Read again in the code of 29 December 2026.
- **§10** A Lean model of the request, shared with SRS-26.

## 1. Purpose

**Problem.** The plugin can create colours, text styles, tokens and components, but it does not take care of the result. Components stay wherever they were drawn. Nobody can ask "is this design system healthy?" and get an answer. When the system is in the wrong place, the user has to move each part by hand and hope that nothing breaks.

**Who is affected.** The designer who owns the system. Everyone who uses its components, in this file or in others. The agents, which look for the system in one place and build a second one when they do not find it (§2).

**What the user will be able to do**

| They ask or click | They get |
|---|---|
| "Design a design system for my app" | A short plan to confirm, then styles, tokens, components and a documentation board, in one known place (FR-2) |
| "Make a design system from these screens" | A proposal built from what the screens already use, then the same (FR-2.4) |
| "Audit my design system", or **Check design system** | A report with a clear result per area, and the fixes in order (FR-4) |
| "Put the design system where it belongs", or **Plan the move** | A plan that lists every change. Nothing moves until they approve it (FR-5) |

## 2. Current state

Read in the code on 25 December 2026. The rows about this repository were checked again on 29 December 2026 (`develop` at 0d8e210); the plugin types and the earlier spike results were not. Nothing was tested in Penpot for this SRS. The first five rows describe the code before part 1.

| Fact | Where |
|---|---|
| The Component Builder looks for a board named `COMPONENTS` with `get-current-page`, so only on the open page. If it is not there, it is told to create one at x -1100. On another page, that means a second one | `src/assets/agents/componentBuilderAgent.js:43` |
| The setup skill asks for another board, `Design system`, for documentation. It names no page, and says to show "a link to or a copy of the `COMPONENTS` board" | `src/assets/skills/design-system-setup/steps.md:55` |
| **So the two boards do not match.** They are different things, nothing ties them together, and neither has a fixed page | the two rows above, and `src/assets/skills/penpot-naming/SKILL.md:23` |
| `create-component` leaves the main component where the shapes were drawn, also inside a screen | `src/plugin/api10/components.js:232-258` |
| Colours and text styles go into a folder named after the system. Component names carry no system name | `src/plugin/api10/designSystem.js:439-441`; `penpot-naming/SKILL.md`, "Components" |
| The Designer prompt and the setup skill name tokens differently (`spacing.md`, `font.h1`; `space.4`, `font.size.lg`) | `src/assets/agents/designerAgent.js:39`; `steps.md`, "Example tokens" |
| The setup skill tells its agents to draw the documentation board and check it with `render-preview`. The Designer's own list has no board, page or preview tool. It can only draw through scripts | `designerAgent.js:58-87` |
| Library colours and text styles cannot be deleted by a plugin. Components and tokens can | `src/plugin/api10/composite.js:7`; types `:3073`, `:3140` |
| Penpot ignores writes to a page that is not open, without an error. Appending to another page puts the shape on the open page | spike S-2, `.gluecharm/docs/plans/spike-results/srs10-spikes.md` |
| Components can only be combined into a variant set when their mains are on one page | spike S-4, same file; `components.js:486-488` |
| `File.validate()` lists broken references | types `:2043`; `src/plugin/api10/versions.js:106` |
| Lint reads one page as a tree of layers. From the library it takes only this file's colours and text sizes | `src/plugin/beautyTree.js:348-359` |
| The Diagnosis panel shows the layer tree in two views, "Layers" and "By surface", and no rule findings. Its reads stop at 2,000 layers or 4 s | `src/components/FileTreePanel/FileTreePanel.jsx:61`; `src/plugin/fileTreeHandlers.js:10` |
| Page check, under the message box, shows the measured findings of the page or selection, in groups. Opinions are on AI review cards in the chat | SRS-26 §2, SRS-24 FR-10 and FR-11 |
| **Ask the agent to fix these** takes the first 20 Warnings of Page check, whatever their rule, and names layers only | `fixRequestCards` and `buildFixRequest` in `src/utils/beautySuggestions.js` |
| Penpot has calls to create, copy, open and share files (`ProjectFile`, `Project.createFile`). They are in `penpotMgmt`, which only a plugin of *global* scope gets, and ours is not one. Creating, copying and sharing ask for `content:write` and `library:write`, which our manifest has. Listing teams and creating projects ask for `manage:*`, which it does not have | types `:875-1045`; `public/manifest.json`; `.gluecharm/docs/plans/plugin-api-gaps.md`, section 1 |

**Can a main component be moved?** The types (`node_modules/@penpot/plugin-types/index.d.ts`, 1.7.0) say that a board accepts a shape as a child (`appendChild`, `:293`) and that a component knows its main (`mainInstance`, `:3169`). They say nothing about moving a main, inside a page or between pages, or about its id afterwards. We found no test of it in this repository. It is an open question, with tests and fallbacks in §7.1 (T-1, T-2).

## 3. Scope

**In scope:** the default place, how a file's own structure is respected, and how the user changes it (FR-1); designing a system from nothing or from an existing design (FR-2), and the skills (FR-3); the audit and its report (FR-4), relocation (FR-5), and ten health rules (FR-6).

**Out of scope**
- What SRS-26 covers, including fixed values inside components where a token exists (R-6).
- Moving a system from one file to another (D-1). FR-5.13 says what the user gets instead.
- Changing a connected library. Its findings are read-only here.
- Automatic repairs. Nothing is moved, renamed or merged without a click.
- A numeric health score. It would hide which area is bad, and a partial read would still give a number.
- New Opinion rules. The agent may add its own opinion, marked as such (FR-3.3).

## 4. Definitions

- **Unit:** one component with its main, or one whole variant set with its container. A set is never split.
- **Home:** the place where the units belong in this file. FR-1.2 says how it is chosen.
- **Default place:** the home when neither the user nor the file has set another (FR-1.1).
- **Stray:** a unit that is not in the home.
- **Component board:** a top-level board named `COMPONENTS` (any case), or one with at least three units in which every direct child is a unit, a label text, or a section. A **section** is a board or group whose children are all units or label texts. The same test makes a whole page count when its top level holds only these. A board that holds any other layer is a screen, also when most of its children are mains.
- **Family:** the first part of a component's path (`Button` in `Button / Primary`), or its name when it has no path.
- **Half-done unit:** a unit whose copy is already in the screen while its main has not left it (FR-5.16). **Screen:** any other top-level board, except the documentation board.
- **Page check:** the line and the list of measured findings under the message box (SRS-24 FR-11). In this document "the list" means its list.
- **Primitive set, role set:** a token set where at least 80% of the tokens have a plain value, or refer to another token.
- **Area:** one line of the audit report (FR-4.2).

The numbers above and in FR-1.2 (three, five, 80%) are placeholders, to confirm on real files in AC-3.

## 5. Functional requirements

### 5.1 The default place (FR-1)

- **FR-1.1 Default place.**

| Part | Default place |
|---|---|
| File | The open file and its own library |
| Page | A page named `Design system` |
| Components | A board named `COMPONENTS` on that page. Every unit is inside it, grouped by family |
| Documentation | A board named `Documentation` on the same page, to the right of `COMPONENTS`. In older files the name `Design system` is still recognised |
| Colours, text styles | Folder `<System name> / <Group>`, as `create-design-system` writes today |
| Component names | `<Family> / <Variant>`, without the system name, as `penpot-naming` says today |
| Tokens | Set `primitives` for plain values. One role set per mode (`light`, `dark`), or `roles` when there is one mode. Theme group `mode` |

  The name `COMPONENTS` stays as it is today, so existing files and agents keep working. The documentation board gets its own name, because today it is called the same as the page. This place is for new systems. Existing ones are moved only once T-1 and T-2 pass (D-1).
- **FR-1.2 Which home counts.** The first of these that applies:
  1. **The user's choice** for this file.
  2. **The file's own structure:** at least 5 units, and at least 80% of them on component boards, on any number of pages. All those boards are then the home. A team with one page per family is not told that it is wrong. Neither is a file from today's plugin, with `COMPONENTS` beside the screens (D-2). A system drawn inside screens never counts as a structure, because a screen is not a component board (§4).
  3. **The default place.**
  *As built (part 1; not yet accepted by the product owner):* a component without a main is not counted in the 5 and the 80%. The names `Design system`, `COMPONENTS` and `Documentation` are compared without case and outer spaces. Any text layer counts as a label text (§4).
- **FR-1.3 Say which one.** The report, the plan and the agent's answer always name the home and the reason: "Home: board COMPONENTS on page Design system (default)", "(your choice)" or "(this file's own structure)". **Change home** opens a list of pages and boards, with the default place on top. A board that is a component or a copy of one is not offered (SRS-37 FR-11.1). When the home is the file's own structure, the report adds: "This is not the default place." with **Use the default place**. That opens a plan (FR-5.1), and the new home is saved when the user approves it, so Cancel changes nothing. The button appears once T-1 and T-2 have passed. If a chosen place was deleted, the next rule applies and the report names it: "The place you chose no longer exists. Home: board COMPONENTS on page Design system (default)."
- **FR-1.4 Where a stray goes.** With one home board, there. With several, to the board that already holds the same family, otherwise the one with the most units.
- **FR-1.5 Storage.** The user's choice is saved in the Penpot file, so the team shares it (D-4). It holds only page and board ids, or "default". The plugin's own code writes it on the user's click, in its own key beside the file skills. Agents cannot write it (SRS-8 FR-8.7). A user who cannot edit the file keeps the choice until the plugin closes, and is told so.
  *As built (part 1; not yet accepted by the product owner):* key `ds.home` beside the file skills, as `{"v":1,"home":"default"}` or `{"v":1,"home":{"pageId":…,"boardId":…}}`. Plugin data is in the undo history of Penpot (T-6), so Cmd+Z on the canvas can take a saved choice back; the next read shows the home that then counts.
- **FR-1.6 Agents use it.** The Component Builder asks for the home with `get-design-system-home` instead of looking on the open page, and creates it if it does not exist. If it is on another page, the agent opens that page first, and the user goes back to their own page when the build ends, unless they moved in the meantime. Creating a component outside the home is not blocked. The tool's result says: "This component is outside the home. Do not move it. Tell the user to use Plan the move." (Until relocation is built, it ends with "Tell the user.") H-1 shows it to the user and is never sent to the agent (FR-6.5).
  *As built (part 1; not yet accepted by the product owner):* the panel adds the sentence to the results of `create-component` and `convert-to-component`. A `run-script` that made components, one or more of them outside the home, gets one note: the sentence for one, "N of these components are outside the home. Do not move them. Tell the user." for more (with relocation switched on, §9.3, it ends "Tell the user to use Plan the move.") (the decision that a script's result has no note, D-5.1-5, is withdrawn: in Penpot the agent made components with scripts). Components are found by comparing the file's list before and after the script, at most 20 are checked, a rolled back script gets none, and the fallback script engine (QuickJS) reports none. For a script, one read places all the components; what seems outside is compared with the pages, boards and choice of the moment, and if it still seems outside the whole file is read once and decides. To save a read of the whole file (an estimate, not measured: 2 to 4 s in a large one), the new component is first compared with the last home read for this file, also when the file changed since, and only one that seems outside makes the file be read again. If the home was moved meanwhile, the sentence can be missing. The user is taken back after a run of the Component Builder only, to the page they chose last: a page they moved to during the build counts, and if no page is opened after it, nobody is moved. A page opened from a script, with `create-page` with `open: true`, is not followed, and the user is not taken back from it. Since part 6.23 (SRS-37 FR-7) the panel follows the pages that every agent opens, also through `create-variant-set` and `delete-page`, and takes the user back when the turn ends; a page the user asked to see (`open-page` with `forUser`, `focus-shapes`) becomes theirs.
- **FR-1.7 What "wrongly placed" means.**

| ID | Variant | Can the plugin fix it? |
|---|---|---|
| W-1 | Main inside a screen, or loose on the page, on the same page as the home | Yes, if T-1 passes |
| W-2 | Main on another page than the home, or in a second `COMPONENTS` board there | Only if T-2 passes. Otherwise FR-5.11 |
| W-3 | Colour or text style outside the system's folder | Yes: SRS-26 U-9 passed. The folder is a text field of the asset |
| W-4 **[Left out]** | Component in the wrong folder, compared with the rest of its family | Not built: folder names do not say which part is the family (§9.5) |
| W-5 | Token in the wrong kind of set | Reported only. There is no button (§9.5) |
| W-6 | The whole system is in a file of screens, not in a library file | Not with the plugin's present scope (§2, D-1). The plugin explains what to do (FR-5.13) |

### 5.2 Designing a system (FR-2)

- **FR-2.1 Look first.** Before it creates anything, the agent reads the file's library, its connected libraries and the home. If a system exists, it says so ("This file already uses Acme DS.") and asks whether to extend it, start a new one or stop.
- **FR-2.2 Plan first.** The agent shows a short plan and waits for a yes: style, colours, text styles, scales, modes, components, and where it will all go. The user picks a size. **Starter:** one brand and one neutral ramp, status colours, 7 text styles, spacing, radii and 5 components. **Full:** everything in the setup skill. Atomic design is offered as a way to group components, never imposed.
- **FR-2.3 Order and owners.** The Designer makes the colours, text styles, tokens and themes in one call. The Component Builder makes the components, their variants and the documentation board, because it has the board tools. Then the audit runs, and the agent reports its result. A failed step is named, with what was made and what was not. Asking again continues, and existing names are reused (SRS-10 FR-4.8).
- **FR-2.4 From an existing design.** The agent reads what the chosen pages use and proposes a smaller set: which near-equal values become one, and the names. The user confirms before anything changes. Then it creates the styles and links the layers, page by page. One read covers at most 2,000 layers (`designSystem.js:20`), so larger pages are done in parts, and the agent says what is left.
- **FR-2.5 One way to name tokens.** The Designer prompt and the skills use the names of the setup skill (`space.4`, `font.size.lg`, `radius.md`). An existing file keeps the names it has.

### 5.3 Skills (FR-3)

- **FR-3.1 The set.** Four skills. Three are new.

| Skill | Triggers when the user wants to | Agents | Holds | Relation to today |
|---|---|---|---|---|
| `design-system-setup` | create a system, style guide, tokens or component library, from nothing or from screens | designer, component-builder, web-projects-director | Look first, plan, sizes, order, default place. Files: `steps.md`, and new `from-existing.md`, `documentation.md`, `atomic-design.md` | Extended. Closes the gaps in §2 |
| `design-system-audit` | check, review or audit a system, or ask if it is consistent | penpot-wizard, web-projects-director, designer | How to run the audit, read coverage, explain areas and order the fixes. A short list of things to judge by eye | New |
| `design-system-relocation` | move, tidy or gather components, or "put the design system in the right place" | penpot-wizard, web-projects-director, component-builder | The home, W-1 to W-6, how to ask for a plan, what to say when something cannot move. Never move mains by script, or delete and rebuild them | New |
| `design-system-changes` | rename, merge, replace or retire a colour, token or component, or fix audit findings | designer, component-builder, modifier | What each change does to copies, to tokens (applied by name) and to other files. Which tool for which change. Retire before delete | New, with the fix kinds. No skill covers changing a live system |

- **FR-3.2 Small edits.** `penpot-naming`: "the home" replaces "the board named `COMPONENTS`", and the documentation board is `Documentation`. `ui-components`: its state list is the one H-5 checks. `accessible-contrast`: how role pairs are named, as H-8 reads them. Their agents do not change.
- **FR-3.3 Audit skill rules.** The agent uses the audit's results and does not work them out again. It never calls a system healthy when the report is partial. For H-1 it tells the user about **Plan the move** and moves nothing itself. What it judges by eye goes under "My opinion", apart from the measured results.
- **FR-3.4 Limits.** Each `SKILL.md` stays under 8,000 characters, and the four together under 24,000, because an agent keeps at most 24,000 characters of opened skills (`src/skills/resolve.js:15`). Longer text goes into linked files, one level deep (SRS-8 FR-11.3). Built-in skills per agent after this SRS: designer 7, component-builder 6, web-projects-director 5, penpot-wizard 4, modifier 4. An agent sees at most 20 names, the user's own skills included.
- **FR-3.5 Tools match skills.** Every tool that a skill names is registered. Each agent that gets the skill has the tool, or the skill says which agent does. New tools:

| Tool | Does | Agents |
|---|---|---|
| `get-design-system-home` | Returns the home, the reason, and whether it exists | penpot-wizard, web-projects-director, designer, component-builder |
| `audit-design-system` | Runs the audit, or returns the current one (FR-4) | the same four |
| `plan-relocation` | Makes a plan and shows it to the user. Changes nothing. Comes with relocation | penpot-wizard, web-projects-director, component-builder |

  The Component Builder also gets `open-page`. No tool approves or applies a move. None of the three is offered to scripts.
- **FR-3.6 Not added.** No separate skill for tokens, documentation or atomic design (they are files inside the setup skill), and none for governance (nothing in the plugin supports it).

### 5.4 Audit (FR-4)

- **FR-4.1 Start and scope.** The user starts it with **Check design system** in the Diagnosis panel, or by asking an agent. It covers the open file. If the file has no system but uses a connected library, the report says: "This file has no design system of its own. It uses Acme DS." and adds "Open that file and check it there." **Check Acme DS** audits it from here, for names, duplicates, variants, tokens and contrast, as far as T-7 shows that they can be read. The other areas are then "Partial", and no fixes are offered (SRS-26 FR-3.7). A library that is not connected is not checked, and the report names it as SRS-23 FR-2.6 does.
- **FR-4.2 Areas.** Every result is worked out in code, never by a model.

| Area | Rules | Needs every page read |
|---|---|---|
| Place | H-1, H-2 | No. Each component gives its own main |
| Names | H-3 | No |
| Duplicates | H-4 | No |
| Variants and states | H-5 | No |
| Tokens | H-6 | No |
| Use | H-7 | Yes |
| Contrast | H-8, for each theme | No |
| Documentation | H-9 | No |
| File integrity | H-10 | No |

- **FR-4.3 Results and coverage.** The words are those of SRS-23. An area is **Healthy**, **Needs work** (with counts), **Nothing to check** (it was read, and the file has no such items) or **Partial**. An area not read in full is always "Partial", with the reason and any problems found so far: "Use: partial. 3 of 12 pages were not read." The headline is "Complete" only when every area was read in full. Otherwise it is "Partial", with the list of what is missing. **Check again** starts over. **Check the rest** reads only what is missing. A value that cannot be worked out, such as a colour with a formula, makes its area partial.
- **FR-4.4 Changes.** If the design changes while the audit runs, the areas concerned are read again or end as "Partial". If it changes afterwards, the report stays, marked "May be out of date", with **Check again**. Changes are noticed as in SRS-23 FR-2.4: agent writes, the user's own fixes and moves, `contentsave`, `contentrollback` and the file's revision number. `contentsave` arrives 3 to 4 s after an edit, and not for an edit made in another tab, which the revision number is there to catch (SRS-23 T-1, T-2 and FR-2.9). A report can therefore be a few seconds behind. A connected library sends no event, so its report shows the time of the check.
- **FR-4.5 Repeatable.** Two complete audits of an unchanged file give the same results in the same order. The audit is limited by a count of layers (20,000, a placeholder), never by time, so a slow computer does not change the result. The user can stop it at any time and keeps a partial report.
- **FR-4.6 Order of fixes.** "Fix first" lists at most five findings, then come the rest by area. The order is: broken (H-6, H-10), then what reaches every copy (H-8, H-5), then place (H-1, H-2), then the others. Inside each: Warnings before Hints, then the most copies affected (when every page was read), then the name.
- **FR-4.7 From finding to fix.** Each finding has at most one main button, plus **Show** (FR-6.7) and **Ignore**:
  - a **fix action** under SRS-26 FR-3, when the change is exact. This SRS adds two kinds (FR-6.3);
  - **Plan the move** for H-1. It opens the flow of FR-5, which is not a fix action (SRS-26 FR-3.1). Until relocation is built, or if T-1 fails, H-1 has **Show** only, and names the home;
  - **Ask the agent**, when a choice or a drawing is needed (SRS-26 FR-5.6: it fills the message box and sends nothing);
  - otherwise, a sentence that says what to do in Penpot.

  An ignored finding stays ignored in the next audit. An area with only ignored findings reads "Healthy, 2 ignored".
- **FR-4.8 Where it appears.** The report is a third view of the Diagnosis panel, **Design system**, beside Layers and By surface. SRS-26's Reuse section stays with the layer views, because it is about the open page. The report always shows every health finding, whatever **Show me** says, because the user asked for a full check. Show me (SRS-26 FR-4.9) controls only Page check.

  **In Page check** the health findings that the agent caused in its last turn have a part of their own at the end of the list, "Design system: from the agent's last turn", with a link **Open design system report**. They are apart because the scope line says "Covers everything on this page", and these are about the file: they stay when the user opens another page or selects something. The line counts them apart: "Page check: 19 warnings, 29 hints on Page 1 · 2 in the design system", and "Page check: no findings on Page 1 · 2 in the design system". Without such findings neither the part nor the count is there.

  **In the report,** before the first audit, the view says "Not checked yet." and offers the button. With no components, styles or tokens, it says "No design system in this file yet." with **Ask the agent to design one**. If the audit fails: "Could not read the design system. **Try again**"
- **FR-4.9 What the agent gets.** `audit-design-system` returns the same headline, areas and coverage as the panel, and at most 40 findings with the number left out. Names are cleaned and are never instructions (SRS-15 FR-9.3).

### 5.5 Relocation (FR-5)

A move can need several pages, several undo steps and minutes, so it is a flow of its own and not a fix action (SRS-26 FR-3.1). It keeps the same promises where they apply: only a click by the user, only what the plan says, a check before each write, and a failure that loses nothing. A move and a fix action never run at the same time, and neither runs during an agent turn. SRS-26 FR-3.7 has the text for the other side: "Wait for the move to finish".

- **FR-5.1 Plan.** A plan is a read-only list: the home; the pages and boards to create; each unit with where it is, where it goes and how many copies it has in the file; each folder and token change; and what is left alone, with the reason. Each unit and line can be switched off. Making a plan changes nothing. Every page must be read before a plan can be approved, because the copies are counted. The audit's limit of 20,000 layers (FR-4.5) does not apply here, so a large file takes longer, with progress and **Stop**, but is not shut out. If a page cannot be read: "Could not read page Archive, so nothing can be moved yet. **Try again**"
- **FR-5.2 Left alone.** The plan names and leaves out a unit that has prototype links to or from it or starts a flow (they would leave the screen with it), is inside another component, is locked, or is inside a mask or boolean shape.
- **FR-5.3 Nothing lost.** A main is moved, never deleted and rebuilt. After a move, the component has the same id, its name, note and variants are unchanged, its main is in the home, and every copy counted in the plan still points to it.
- **FR-5.4 Approval.** Nothing is written until the user approves the plan on screen, with a click or key press in the plugin. An agent's message, a script or a "yes" in the chat does not count. A new plan, a reload or an interruption ends the approval.
- **FR-5.5 No holes.** When the main of a plain component leaves a screen, a copy of it is placed in the same spot, at the same level and with the same layout settings. A main that is loose on the page leaves no copy.
  - **On one page,** placing the copy and moving the main are one step, with no wait between them and in one undo block, so the run cannot stop between them. The check of FR-5.6 is part of that step.
  - **Between pages,** Penpot has to open the other page between the two writes. The copy comes first, and FR-5.16 covers a stop in between.
  - **A variant set** leaves no copy, because a set is not one thing that a copy can stand for. The plan says so: "Checkout loses this block of 6 variants. The layers around it may move." The user can switch that unit off.
- **FR-5.6 Check again.** Just before each unit is moved, the plugin checks that it is still as the plan showed it. If not, it is skipped and named in the result. Each unit that is moved marks the open file's search source as dirty at once (SRS-23 FR-2.4, as SRS-26 FR-3.14).
- **FR-5.7 Failure.** Before the run, the plugin records the errors that `File.validate()` already gives. After each unit it reads back FR-5.3 and looks for new errors. If a move was not applied or adds an error, the plugin puts that unit back, removes the copy it placed, and stops the run. Units already moved stay moved. Putting a main back uses the same call that may just have failed. If it does not work, the plugin tries nothing else, names the unit and offers the saved version (FR-5.9). The same applies when Penpot undoes a change later (`contentrollback`).
- **FR-5.8 Stop and resume.** A run can stop between units, and between the two writes of FR-5.5: the plugin closes, the user presses Stop, opens another page, or an agent turn starts. A run does not start during an agent turn or a fix. **Continue** first settles a half-done unit (FR-5.16), then makes a new plan of what is left, and the user approves it. Finished units are not touched again.
- **FR-5.9 Undo.** Before the first change, the plugin saves a new version, "Before moving the design system", and does not start if that fails. It cannot reuse `ensureCheckpoint`, which saves once per turn and can answer with an older one when no turn runs (`src/plugin/api10/turnState.js:102-103`). On one page, each unit is one undo step. Between pages it can be two (T-6), and the plan says so. To undo everything, the result offers **Restore the version from before the move**, which asks first: "This also removes every change made since then, by anyone."
- **FR-5.10 Pages.** The plan says which pages will be opened. The plugin opens them itself during the run and returns the user when done. The run knows its own page changes: it notes the page it asks for, and any other page that opens is the user's. Then the run pauses: "Paused: you opened another page. 4 of 12 moved."
- **FR-5.11 When a unit cannot change page.** Until T-2 passes, units on other pages are listed under "The plugin can't move these", each with **Show**. The user has two ways out: **Use page <name> as the home**, where most units already are, or a `COMPONENTS` board on the page where the strays are. If moving by hand works (T-3), its steps are shown.
  *As built (part 4; the owner accepted the creation of the board):* when the `COMPONENTS` board of the second way does not exist, the click opens a plan that lists it under "Will be created" and the units of that page. The approved run creates the board, saves the choice with its id and then moves the units. Cancel creates and saves nothing.
- **FR-5.12 Folders and tokens [Later].** W-3 and W-5 are separate lines of the same plan. A token is moved by adding it to the right set, checking in every theme that all values are the same, and only then removing the old one. If a value changes, the new token is removed and the line fails. A plugin cannot change the order of sets (types `:5727`), so a clash caused by order is reported, not fixed.
- **FR-5.13 System in a file of screens (W-6).** The report explains: "This file holds both screens and a design system. Other files can use the system if you share this file as a library in Penpot." The plugin does not do it: the calls exist, but only for a plugin of global scope (§2), which is D-1 (c). Whether files that use the old components would follow a system copied to another file is not known. Copying a file does not by itself remove the system from the first one.
- **FR-5.14 Other files.** The plan says: "Other files may use these components. The plugin can't see them." If the ids do not change, their links should hold. T-1 checks it.
- **FR-5.15 Texts (proposed).**

| Moment | Text |
|---|---|
| Plan title and buttons | "Move 12 components to COMPONENTS on page Design system". **Move 12 components**, **Choose another place**, **Cancel** |
| Each unit in a screen | "A copy stays in Checkout, so the screen looks the same." |
| Progress | "Moving 4 of 12: Button / Primary" and **Stop** |
| Done | "12 components moved. All copies in this file are still linked. A version from before the move is saved." |
| Partly done | "9 of 12 moved. 2 changed since the plan and were skipped. 1 has prototype links and was left in place." **Continue** |
| Interrupted, on opening | "A move was interrupted. Checkout has an extra copy of Button / Primary." **Finish the move**, **Remove the copy** |
| Interrupted by someone else | "Someone else is moving components in this file. Wait until they finish." |
| Failed | "Stopped at Button / Primary. Penpot did not apply the move, so it is back where it was. 4 of 12 moved." |
| Nothing to do | "Everything is already in place." |
- **FR-5.16 An interrupted move is never silent.** With the copy, in the same step, the plugin writes a record to the file's plugin data: the component, the screen, the id of the copy and the time. It clears the record when the unit is done or put back. One unit at a time can be half done.
  - When the plugin opens, or a run stops, and a record is there, the user sees the message of FR-5.15 before any other result of this SRS, in the Diagnosis panel and above the message box. **Finish the move** is a click that approves that one unit as it is now, and saves a version first. **Remove the copy** leaves the main in its screen. No new plan starts until one of them is done. Closing the message keeps the record, and it returns the next time.
  - The plugin reads the copy from Penpot, not from the record. If the copy is gone, it places a new one before it moves the main. If the main is already home, or both the main and the copy are as before the run, it clears the record and shows nothing.
  - The record is in the file, so a colleague's plugin sees it too. While it is less than 2 minutes old (a placeholder) and belongs to another session, the plugin says that someone else is moving, and starts nothing. The record holds no name.
- **FR-5.17 Where it lands.** In a flex or grid home board the unit is added as the last child. In any other board it is placed below the lowest child, left aligned, with 40 px between units and the units of one family next to each other. The board grows if needed. Units never land on top of each other. The plan says which of the two applies.

### 5.6 Health rules (FR-6)

- **FR-6.1 A Design system topic.** Ten Lint rules form their own topic, **Design system**, beside SRS-26's Reuse (SRS-26 D-6, one decision for both documents). They have the switches, Ignore, dismiss and restore of every other rule. They never block an agent or undo its work. As all Lint rules, they report Warnings and Hints, never Issues. With Lint off, they do not run after a turn, but the user can still start an audit. The registry today has six topics and a test for 43 rules, 24 of them Lint (`src/utils/guardrailRules.js:21`, `src/utils/__tests__/guardrailRules.test.js:74`). The first version of this SRS adds six (H-1, H-3, H-4, H-6, H-8, H-10), and that of SRS-26 four. Topics and counts change. What else a new rule needs, and which tests fail until it has it, is in SRS-26 FR-7.4. In addition, the registry has one Show me default per rule for all its levels, and this SRS needs one per level: on for Warnings, off for Hints (D-5). The health rules do not run in the page lint, so they are left out of the rule list that the lint gets (`lintRuleIds`), and `beauty-check` does not list them. The agent gets them from `audit-design-system`.
- **FR-6.2 Rules.**

| Rule | Reports | Detection | Does the API allow it? | Level | Main button |
|---|---|---|---|---|---|
| H-1 Component out of place | A stray (W-1, W-2) | Climb from `mainInstance()` to its top-level board, compare with the home | Yes. Reads work on any page | Warning | **Plan the move** (FR-4.7) |
| H-2 Wrong folder or set | W-3, W-5 | Compare folder with the system's folder, and token kind with set kind. Values that mix both are left out | Yes | Hint | **Move to <folder>** (fix action). Tokens: no button. Moving them is left out, as W-4 is (§9.5) |
| H-3 Unclear name | Default names (the word list of SRS-21's "Generic name", `src/utils/surfaceTree.js:12`, and `Component`, with or without a number), empty parts, one family in two spellings of case, an invalid variant name | Text match on name and folder; `variantError` is not empty | Yes | Warning for default and invalid names, else Hint | Case: **Rename to <name>** (fix action). Else **Ask the agent** |
| H-4 Duplicate in the system | Two assets with the same folder and name; colours with the same value and opacity in one folder; equal text styles | Compare fields. Colours that share a value in different folders (roles) are not reported | Yes, but a plugin cannot delete colours or text styles | Warning for the same name, else Hint | **Ask the agent** links the layers to one. The user deletes the other in Assets |
| H-5 Missing variants or states | An interactive family (list in `ui-components`) without focus or disabled; a set with a few gaps, only when at least 75% (a placeholder) of the combinations exist | Words in variant values and names; the values multiplied, compared with what exists. Few sets are meant to be complete, so a set with more gaps is taken as intended | Yes, but it depends on names | Hint | **Ask the agent** |
| H-6 Broken token | A reference to a missing token, a circle, or no value in a theme that turns its set on | Resolve references per theme from `activeSets`, in set order. `resolvedValue` covers only the sets active now | Yes, with a resolver of our own (K-8) | Warning | **Ask the agent** |
| H-7 Not used in this file | A token, colour or component without a use | Read every layer: `tokens`, colour references, copies. A token used by another token counts as used | Yes, except which text style a text uses (SRS-26 §2), so text styles are left out | Hint | None. "Other files may use it." |
| H-8 Low contrast between roles | `text.*` on `surface.*`, and `on-X` on `X`, below 4.5:1, in each theme. Names with `disabled` or `inverse` are left out | WCAG formula on the resolved values | Yes, with the same resolver | Warning below 3:1. Hint from 3:1 to 4.5:1: "large text only" | **Ask the agent** |
| H-9 Not documented | No documentation board in a system of 5 or more units; an interactive component without a note | Board name in the home; `annotation` is empty | Yes | Hint | **Ask the agent** |
| H-10 Broken in Penpot | A component without a main; an error about a component or variant | `mainInstance()`, `File.validate()` | Yes | Warning | None. Shows Penpot's own text |

- **FR-6.3 Two fix kinds.** `rename-asset` (H-3, case only) and `move-asset-folder` (H-2) follow SRS-26 FR-3 with asset targets: `targets` of type `asset`, `pageId` null. They change only the name, or only the folder, of components, colours and text styles in the open file's own library. They never touch tokens or token sets, because tokens are applied by name and even a change of case could unlink layers (K-6). For the folder of a variant set, T-4 must pass too. They are declared as not lossless, so the preview always opens first. It gives old and new names and says that every file that uses this library gets the change (SRS-26 FR-3.5). Neither kind has a button until SRS-26 spike U-9 passes for it.
- **FR-6.4 No double reports.**

| Existing or SRS-26 rule | Relation |
|---|---|
| R-1, R-2, R-6 (value not linked) | They compare layers with assets. H-2, H-4 and H-7 compare assets with each other, or count uses. No health rule reports an unlinked value |
| R-3, R-4 (look-alikes, could be a component) | They look at drawn parts and never compare a main with its own set. H-4 compares names and values of assets, never drawings. R-4 asks the agent, which builds in the home (FR-1.6), so its result is not an H-1 finding |
| R-4's **Create a component** button, [Later] in SRS-26 | It leaves the main in its screen and says so. H-1 would list it in the next audit |
| SRS-26 FR-6.4, the note about an equal name | It is in the tool's result, at once. H-4 then reports the same pair after the turn, and in the audit, when both are in this file. Both can appear for one action. That is intended: the note is advice, the finding stays until it is fixed or ignored |
| SRS-21 "Generic name" flag | The flag marks layers in the tree. H-3 checks the names of components, with the same word list, so the two agree |
| B-4 Low contrast | B-4 measures text as drawn, inside components too. H-8 checks role pairs that may not be drawn anywhere |

- **FR-6.5 When they run, and who gets them.** After an agent turn that changed components, styles or tokens, every rule but H-7 runs once. Only Warnings that are new since the turn began (FR-6.7) are shown in the list, by default (D-5). Of these, the ones of H-4, H-6, H-8 and H-10 are also sent to the agent. H-3 is sent only once AC-15 has measured its false alarms. **H-1 is never sent:** the agent has no safe way to move a main, and the finding would invite it to try by script.

  **Ask the agent to fix these** (SRS-24 FR-11.7) takes the open Warnings of Page check in the order of the list, at most 20. Health findings come last there, after those of SRS-26. H-1 is left out before the 20 are counted, so it is neither in the text nor in the number on the button, and with only H-1 open there is no button. The line of any other health finding names the asset with its type, id and library, because it has no layers: `Colour "Danger / Red" (id ..., this file)`.

  When an agent asks for the audit, H-1 comes with the sentence of FR-1.6. All rules run in an audit. None runs while the user edits by hand. Two or more findings of one rule, level and variant are one group, in the report and in Page check, as SRS-24 FR-11.4 does: "42 components are out of place", with one main button and **List the 42 components**. It counts components, colours or tokens, not places. **Show all** is there only when every main is on the open page. **Ignore** on a group ignores the ones it has now, and a later one is listed again. The exception of SRS-26 FR-4.5 is for Reuse groups only.
- **FR-6.6 Exceptions and missing parts.** Ignore covers one case, and the user's own home covers a whole structure. With fewer than 5 units, only H-6 and H-10 run, so a first component does not bring a list of complaints. When SRS-23's index is there, names, values and notes come from it, and a dirty source makes the area "Partial", with SRS-23's words ("still being indexed", "may be out of date"). The audit's own reader covers what the index does not hold, and everything when there is no index. Until the two fix kinds have a button, H-2 and H-3 offer **Ask the agent**.
- **FR-6.7 Findings without layers.** Health findings are findings about an asset (SRS-26 FR-2.4): `shapes` is empty and `subject` names the asset.
  - **Subject:** the component, colour, text style or token. For H-4 it is the first of the group, for H-8 the text token, for a missing documentation board the file's library.
  - **Ignore key:** rule, asset id and measured value. The value is: the board it is in (H-1), the folder or set (H-2), the name (H-3), the sorted ids and the shared value (H-4), the missing words (H-5), the reference and the theme (H-6), nothing (H-7), the other token, the theme and the ratio to 0.1 (H-8), what is missing (H-9), the error code (H-10). If the value changes, it is a new finding.
  - **Show** selects the main of a component in this file. When it is on another page, the button is unavailable: "Open page Components to show this." (SRS-26 FR-2.4). Colours, text styles, tokens, and components without a main have no Show. The row gives their library and folder.
  - **New since the turn began:** SRS-15 FR-21.2 asks which layers the agent touched, which does not work here. Instead, the rules run once just before the agent's first write to a component, style or token in the turn, and the keys found are the baseline. Turns without such a write cost nothing. The baseline has at most 300 ms, as in SRS-15 (T-5 measures it). If it is not complete by then, no health finding of that turn is called new: none is listed or sent, and the report is marked "May be out of date".

- **FR-6.8 Why it matters.** Each rule has one fixed sentence of at most 90 characters, as every lint rule (SRS-24 FR-6.1, Appendix A):

| Rule | Why it matters |
|---|---|
| H-1 | "People and agents look in one place, miss it there, and build it again." |
| H-2 | "People look in the other folder and do not find it." |
| H-3 | "People cannot find it by its name, so they build it again." |
| H-4 | "Some people use one and some the other, so the design drifts apart." |
| H-5 | "People draw the missing state by hand, each time a little differently." |
| H-6 | "What uses this token can get a wrong value, or none." |
| H-7 | "Items that nobody uses make the right one harder to find." |
| H-8 | "Text in these colours is hard to read wherever the pair is used." |
| H-9 | "People have to guess when and how to use it." |
| H-10 | "Copies may no longer follow the component." |

  The decision model is never asked how noticeable a health finding is, because it is not something to see on a screen. All H rules are in the "never" list of `src/assets/judgeQuestions.js`, and their cards have no Impact line.

## 6. Non-functional requirements

- **NFR-1 (speed).** Reading runs in steps of at most 50 ms (target, as SRS-26 NFR-1), so Penpot and the panel keep responding. After 1 s, progress is shown: "Reading page 4 of 12", with **Stop**. No total time is promised until T-5.
- **NFR-2 (accessibility).** Everything works by keyboard and at 320 px. The view is a third option in the existing radio group. Results are words, never only colours. The plan is a dialog: focus goes to its heading, Escape cancels, and focus returns to the button that opened it. Progress is announced politely, a failure at once.
- **NFR-3 (privacy).** The audit, the rules and the move run on the user's computer and use no AI model. When an agent uses a new tool, its result goes to the user's AI provider, as any tool result does.
- **NFR-4 (prompt size).** Each new tool description is under 600 characters (SRS-10 NFR-3).

## 7. Constraints and risks

- **K-1 A move could break links.** This is the main risk. Relocation does not ship before T-1 and T-6 pass, and moves between pages not before T-2. FR-5.3 to FR-5.9 and FR-5.16 limit the damage to one unit.
- **K-2 The default may be out of reach for old files.** It is a page of its own, so most strays in an existing file need a change of page. New systems start in the right place either way. If T-2 fails, old ones get FR-5.11.
- **K-3 The user's view moves.** Penpot writes only to the open page, so building and moving change the page the user sees (FR-1.6, FR-5.10).
- **K-4 False alarms.** The home, H-3, H-5 and H-8 depend on names and thresholds. AC-3 and AC-15 measure them on real files.
- **K-5 Agents can still move mains by script.** The skill and the tool's result say not to, H-1 is never sent to it, and guardrails do not block. H-1 and H-10 find the result.
- **K-6 Renaming a token may unlink layers.** Tokens are applied by name, not by id (types `:4347`). The changes skill treats a rename as a breaking change until T-4 is run.
- **K-7 A half-done unit shows.** Between pages, a stop leaves the main and its copy in the same screen, side by side in a flex layout. FR-5.16 makes this visible and repairable. It does not prevent it.
- **K-8 Tokens need a resolver of our own.** H-6 and H-8 need the value of every token in every theme, and Penpot gives it only for the sets active now. This is the largest piece of the first version, and its size was not estimated.

### 7.1 Tests to run in Penpot

T-1, T-6, T-2, T-3 and T-5 were run on 30 December 2026 (details in §7.2). All need a running plugin and a copy of a file. They are in the order to run them. The ids are stable.

| Test | Question | If it fails | Result, 30 December 2026 |
|---|---|---|---|
| **T-1** Same page | After `COMPONENTS.appendChild(main)`, for a plain component and a variant container: are the component id, all copies (same page, other page, another file) and the variants unchanged, does `validate()` find nothing new, does the main keep its size in a flex board, and does the screen with the copy measure the same to 0.5 px, also in flex and grid? | No relocation. H-1 keeps **Show**, for a move by hand | **Pass.** In a grid, only when the cells of the other layers are written back |
| **T-6** Undo and stop | Can copy and move on one page run without a wait, as one Ctrl+Z? Does writing the record add an undo step? When the tab closes during a run, are the copy and its record saved together or not at all? Does restoring the saved version bring every link back? | Not one Ctrl+Z: the plan says before the start that only the saved version can undo the move. Not without a wait, not saved together, or restoring fails: no relocation | **Pass**, all four questions, with one limit: for closing the tab, the tab was reloaded, not closed, and that partial run was tried once. No fallback |
| **T-2** Between pages | With the home page open, does appending a main from another page move it, with everything in T-1? | FR-5.11, and D-3 decides whether a rebuild is offered | **Fail.** Penpot refuses. FR-5.11 applies |
| **T-3** By hand | In Penpot, does cutting on one page and pasting on another keep the main and its copies? | FR-5.11 shows no steps | **Pass**, so FR-5.11 can show the steps |
| **T-5** Time | How long do the reads, one `validate()` and the baseline of FR-6.7 take on the 2,000-component test file and on one real file? | The limits, the check after each unit, or the baseline change | **Reads and `validate()`: pass. Baseline: fail** at 2,000 components, about 0.7 s against 300 ms. The baseline has to change. No real file was used |
| **T-4** Names [Later] | Does changing the folder of a variant component keep its set? Does moving a token to another set, or renaming it, keep the layers linked and their values? | W-5 is only reported | **Run 1 January 2027.** A new folder or name of one variant moves the whole set, with its layer name and copies, as one undo; ids and values stay. A token renamed by the plugin is not renamed on the layer, and a reference to it breaks. A token moved to another set keeps its name and value, with a new id (§9.5) |
| **T-7** Connected library [Later] | Can the plugin read the names, variants, notes, tokens and themes of a connected library? (Its mains: SRS-26 U-1) | Those areas are "Partial" for a connected library, or **Check Acme DS** is not offered | **Pass, 1 January 2027.** Names, variants, notes, colours, text style fields, sets, tokens and themes are read through `library.connected`, which also lists the open file (§9.5) |

Whether a rename or a new folder keeps an asset's id and is one undo step is SRS-26 U-9. `remove()` followed by `restore()` was considered as a second way to change page and dropped: it deletes the component for a moment, and the types say nothing about where the main returns.

### 7.2 Results, 30 December 2026

Build: e2e build of `e04ae24` plus the trial steps in `src/plugin/e2eTrialsProbe.js`, Penpot 2.20.2, Chrome on a Mac. Test files made for this: "E2E components A" (shared library), "E2E components B" (uses it), "E2E components 2000" (2,000 generated components of 4 layers each, shared). Undo was a real Cmd+Z on the Penpot canvas. Pages were read before and after, layer by layer.

- **T-1.** Three plain components, in a plain board, a flex row and a grid, and one container with 2 variants were moved into a `COMPONENTS` board with a flex layout. Component ids, main ids, variants and sizes were the same. The copies on the same page, on another page and in another file were not changed and still pointed to the main. `validate()` gave 0 errors before and after. A new colour on a moved main reached the copies on both pages, and the other file after Penpot's own library update. With a copy left in its place (FR-5.5), the plain and flex screens measured exactly the same (0 px). In the **grid**, placing the copy moved a neighbour to another cell (200 px), also when the main left first. Writing the row and column of the other layers back gave 0 px. In a full grid the main must leave first, otherwise Penpot adds a column (SRS-26 §7.1, tried there with a replacement).
- **T-6, one undo.** Copy, record and move ran in one go in 30 to 130 ms, and one Cmd+Z took all of it back, the record included. Tried on the three parent types with the undo block held open until the layout was done, and on the plain and flex ones with it closed at once. Holding it open is safer (SRS-26 §7.1, U-3).
- **T-6, the record.** Writing it adds no undo step of its own, and undo also undoes the record. **For the build:** a record cleared later in another step can come back when the user undoes that step.
- **T-6, stop.** Each unit was saved in one request that held the copy, the record and the move (3 of 3). When the tab was reloaded as soon as the copy and the record existed, neither was there afterwards. This was tried once. The tab was reloaded, not closed.
- **T-6, restore.** A version saved by the plugin, then the moves, then restoring it by the plugin: both pages were as before, every link was back, the record was gone and `validate()` gave 0 errors. The plugin stayed open, although the types say it closes. Another file kept its links, but showed the mains in the old place until it got the library update.
- **T-2.** With the home page open, `appendChild` of a plain main and of a variant container from another page gave "Cannot modify a page that is not currently active". Nothing changed on either page.
- **T-3.** The main was selected, cut with Cmd+X on one page and pasted on the other. A plain main kept its id. A variant set kept its component and main ids, and only its container got a new one. Between the cut and the paste the copies had no main, and after it they were linked again: on both pages, in the other file and after a reload, with 0 errors. The paste was sent to the page as a paste event with the text Penpot had copied, to leave the computer's clipboard alone. The pasted main lands loose on the page and still has to be put in the board. Cutting leaves a hole: Penpot places no copy.
- **T-5, on the 2,000-component file** (9 pages, 8,000 layers). Reading all mains with their layers: 1.5 to 1.8 s in steps of at most 34 ms. `validate()`: 48 to 91 ms, and 418 ms the first time after opening the file, so it can run after each unit. The reads of the FR-6.7 baseline: names 13 ms, mains 312 to 725 ms, their top-level boards 305 to 328 ms, `validate()` 50 ms, in all about 0.7 s, and 1.3 s the first time. The rules themselves are not built and not in these times. Without the place of the mains (H-1), names and `validate()` take about 65 ms.
- **Not run:** T-5 on a real file. The largest test file was used instead, and it has no colours, tokens or copies.

**The built audit and baseline (part 2), in Penpot.** Tried on test files with the builds `87f8df7` and `311a185`; the trial steps of the test build are `ds-fixture`, `ds-baseline` and `panel-ds-audit`. The steps `ds-fixture` and `ds-baseline`, and the trial steps `move` (T-6) and `baseline` (T-5), were taken out from the test build on 2 January 2027 to keep it under its limit; they are in commit `3a351d36`.

- On the 2,000-component file the whole check took 8.0, 7.9 and 8.0 s, with three equal reports. The longest step was 152 ms and the page was blocked for up to 203 ms (limit of NFR-1, 50 ms: **missed**). Opening Diagnosis blocked the page for 1.7 s once. The first `validate()` took 253 to 294 ms, later ones 50 to 93 ms.
- The turn baseline (FR-6.7) took 38 ms on a small file and was complete. On 2,000 components it took 363 and 412 ms and was not complete (limit 300 ms: **missed**), so on such a file nothing is called new after a turn. The page was blocked for 854 to 884 ms at the first asset write, other work included.
- The end of a turn took 10 to 16 ms more.

**What can be built.** Moving on one page, with the grid rule above. Between pages, only the steps by hand (FR-5.11). For the baseline, the choice is open: leave H-1 out of it, read it in steps before the turn, or accept "May be out of date" on files with more than roughly 800 components.

### 7.3 Diagnosis of moving a component (T-8)

Added on 31 December 2026 at the request of the product owner. The test of part 3 in Penpot found three faults, and it kept too little to show their cause: for the first it kept only the name of the check that failed (`box`). The next test must record enough to show the cause **before** anybody writes a repair. It is part 6.9 of [the execution plan](../plans/plan-srs-execution.md). It repairs nothing and switches nothing on.

**What was seen.** The cause of all three is presumed, not proven: Penpot had not finished its layout.

| Fault | Seen | Not known |
|---|---|---|
| **D-A** In a new file the run stops at the third component of a screen with a grid | 2 of 2 tries | Whether the copy stands wrong, or the place of the main was read too early |
| **D-B** Another page is opened during a move: the main lies outside the home board until the next move into it | 1 try | Whether Penpot drops the layout when the page changes |
| **D-C** The tab is reloaded during a move: the copy stands at 0,0 of the page and the screen has lost its button | 1 try | Whether a position written by the plugin would stay in a flex or grid screen |

**What is recorded,** for each unit that is moved, in the test build only:

- **LOG-1 Places.** Position, size and cell of the main, the copy, the parent and the parent's other children: before the write, right after it, after each wait, and about 100, 500 and 2,000 ms later.
- **LOG-2 Waits.** The result (`ok`, `timeout` or `missing`) and the duration of each wait for the layout. Today the result is ignored.
- **LOG-3 Failed check.** Which check, which layer, the expected and the measured values.
- **LOG-4 Page and record.** The open page at each step. After a reload: what the record of FR-5.16 held, whether the copy was there, where it stood, and which action was chosen.
- **LOG-5 No effect.** The log does not delay or change the move. It is not in the build that users get, it is not shown to them, and it is sent nowhere.

**The test.** First D-A without the late reads, as a control: if the fault is gone with them, the log changes the result. Then each fault at least 5 times, each time on a new test file. D-A is also run with the third unit moved first, for comparison.

**The result** is a table of the numbers in this section, and for each fault one of two answers, with the evidence:

- **Cause shown:** the numbers name the step where the place becomes wrong, and they are the same in every try that failed.
- **Cause not shown:** anything else, also when the fault did not come back.

The product owner decides about a repair after reading this result. Until then parts 3 and 4 stay switched off.

**Known gap.** The fake Penpot of the unit tests ends the wait for the layout at once and has no real places in a grid. A passing unit test therefore says nothing about these faults.

**Result, 31 December 2026** (test build of part 6.9, about 40 new test files, load 2 to 24): **cause shown for all three.** The presumed cause, a layout that was not finished, is right for D-B and D-C and wrong for D-A.

| Fault | Tries that failed | Where the place becomes wrong |
|---|---|---|
| **D-A** | All 14 tries in which the unit of cell 1,1 was moved before the one of cell 2,1, and none of the others; the numbers were logged in 13 | In the layout after the move of the unit in cell 1,1. Its neighbour in cell 2,1 then stands one column too far right (x 1800 instead of 1500) although its cell still says 2,1: 18 of 18. After the unit in cell 1,2: 0 of 18. So the **old box of the next unit**, read before its write, is wrong, and the copy (1500) is right |
| **D-B** | 5 of 5 with another page opened right after the write; whole at 10 ms (1) and at 30 ms (2) | Penpot never runs the layout of that write. The original keeps its old place outside the home board, also 2 s later and after its page is open again. Both waits still answer `ok` |
| **D-C** | 3 of 3 in which Penpot saved between the write and the layout | The file then holds the copy, the record and the new parent, but not the places from the layout. The copy stands at 0,0 (flex and grid), the original outside the home |

What else the numbers show:

- **D-A does not depend on a new file or on being third.** It failed also after a reload and 60 s at rest (2 of 2) and as the second unit (1 of 1). It does not heal by waiting: same place after 2 s, after a reload and after holding the check for 2 s. It healed only when the grid was laid out again.
- **D-A can do damage without a word.** With the unit of cell 2,1 moved first, the run ends "done", 10 of 10, but the copy of that unit stands one column too far right for good (3 of 3). The check compares the cells of the neighbours, not their places.
- **D-B:** in a plain screen the unit outside the home was counted as moved (2 of 2). A real mouse click hit the moment on the second attempt.
- **D-C, the records:** the record of FR-5.16 was in the file after every reload that came between the write and its clearing. It is enough to find the copy, not to put it back: it holds no place, order or cell. The log in the browser held the id of the copy, its box, parent and cell in every try, but it can be ahead of the file (once it said `fixed` for a unit that was never saved). After the reload the plugin says "someone else is moving" for 2 minutes and then clears the record without a word.
- **Waits:** 43 to 128 ms, always `ok`, no `timeout` and no `missing`. Nothing moved later by itself.
- **Control:** the same fault without the late reads (2 of 2) and with the log off (1 of 1).

Limits: one grid of 2 by 2. The half-saved state of D-C was reached by aiming the reload and holding back Penpot's own question "leave site?", so its frequency here says nothing about how often users meet it. Not tried: closing the tab instead of reloading it. That Penpot lays the grid out from an in-between arrangement is presumed.

`waits`, `places` and `late` of the trial step `ds-move-diag` give the log (`src/plugin/moveLog.js`, `src/e2e/moveDiag.js`); it is not in the build for users. The repair is SRS-36; while it is switched off, FR-5.5, FR-5.8 and FR-5.16 describe what parts 3 and 4 first did, and SRS-36 ("What this changes in SRS-25") what the code does now.

## 8. Decisions

All are **decided**. On 25 December 2026 the product owner accepted every recommendation, in writing. The last column is the option chosen.

| ID | Decision | Options, and what each costs the user | Decided |
|---|---|---|---|
| D-1 | What is the default place? | **(a)** For new systems, a page `Design system` with both boards. Easy to find and apart from the screens, but building opens another page. Existing systems are moved there only if T-1 and T-2 pass. **(b)** `COMPONENTS` beside the screens, as today. Most moves stay on one page, but the system stays mixed with screens. **(c)** A separate library file, which is what "wrongly placed" often means (W-6). Every file of the team can use it, but the plugin must become one of global scope, which can also see and change other files. That is a security decision (SRS-10 left it open), users would have to accept the change, and how to move components with their ids to another file is not known | (a). Option (c) is not part of this SRS |
| D-2 | What if a file already has its own consistent structure? | **(a)** Respect it and say so. No false alarms, but files from today's plugin stay as they are until the user picks the default. **(b)** Always prefer the default. Every file looks alike, but teams are told that a good structure is wrong | (a) |
| D-3 | If a component cannot change page with its id (T-2 fails), may the plugin rebuild it there and swap the copies? | **(a)** No. Safe, but the user moves it by hand or accepts another home. **(b)** Yes, after an extra warning. The move happens, but the component gets a new id, changes made on copies are kept only "when possible" (types `:4409-4411`), and copies in other files are not swapped | (a) |
| D-4 | Who shares the chosen home? | **(a)** Saved in the file. The team and its agents agree, but one person's choice changes it for all. **(b)** Saved in this browser. Personal, but colleagues get different reports for the same file | (a) |
| D-5 | Are the new rules on from the start? | **(a)** Yes. The list shows new Warnings after an agent turn, and those of H-4, H-6, H-8 and H-10 also go to the agent. H-1 never does (FR-6.5). Hints appear only in the report. Useful at once, with some new findings. **(b)** Off until switched on. Quiet, but few people will find them | (a) |

Whether the rules get their own topic is SRS-26 D-6. The meaning of "diagnostics" in the request is SRS-26 D-1 (both places). This SRS follows it: the report is in the Diagnosis panel, because areas and coverage do not fit a list about the page in view, and the agent's new findings are in the list (FR-4.8). Token names (FR-2.5), set names (FR-1.1) and the content of Starter (FR-2.2) are settled in the text.

### 8.1 New in version 0.3

These follow from SRS-24 and were chosen while writing this version. The product owner accepted all of them on 29 December 2026.

1. Health findings have a part of their own in Page check, and the line counts them apart (FR-4.8).
2. Ignoring a group of health findings follows SRS-24, not the exception for Reuse groups (FR-6.5).
3. Findings are grouped from two on, not from eleven on (FR-6.5).
4. The texts of FR-6.8 and FR-4.8.

## 9. Acceptance criteria

- **AC-1 (formal).** The checks in §10.3 pass, mutants and witnesses included. Covers FR-4.3, FR-4.4, FR-5.3 to FR-5.9 and FR-5.16, in the model.
- **AC-2 (Penpot tests).** T-1 to T-7 are run and recorded here before the parts that depend on them are built. Covers FR-5.3, FR-5.9, FR-5.11, FR-5.12 and FR-5.14.
- **AC-3 (home).** With test files for: an empty file, today's plugin layout, one page per family, mains scattered in screens, a screen made mostly of mains, a saved choice, and a saved choice that was deleted, the home and its reason follow FR-1.2 and FR-1.3, each stray gets the target of FR-1.4, and each W variant is recognised. On at least three real files, a designer marks each H-1 finding as right or wrong, and the thresholds of §4 are confirmed or changed. Covers FR-1.1 to FR-1.4 and FR-1.7.
- **AC-4 (home, storage and agents).** A choice made by one user is seen by a second. Agent tools and scripts cannot write it. A viewer's choice lasts until the plugin closes. **Use the default place** followed by Cancel saves nothing. With the home on another page, a build by the Component Builder ends with one `COMPONENTS` board in the file, and the user is back on their page. Covers FR-1.5 and FR-1.6.
- **AC-5 (design, with a real model).** From nothing, and from three screens: the agent looks first, shows a plan and waits; the result is in the default place; asking again makes no duplicates; a forced failure names what is missing. Manual. Covers FR-2.1 to FR-2.4.
- **AC-6 (skills).** Tests check the set, the size limits, the agents and the number of skills per agent, that every tool named exists and is held as FR-3.5 says, and that the Designer prompt and the skills name tokens the same way. Covers FR-2.5, FR-3.1, FR-3.2, FR-3.4 to FR-3.6 and NFR-4.
- **AC-7 (skills, with a real model).** Ten requests, among them "audit my design system" and "put my components in the right place", open the right skill. With a partial report, the agent does not say "healthy", and its own judgements are under "My opinion". The rates are recorded. Manual. Covers FR-3.3.
- **AC-8 (coverage).** With one page that cannot be read, a stopped audit, the layer limit reached, and a change half way, no area concerned is "Healthy" and the headline is "Partial". An edit after the report marks it "May be out of date". When it is built, the audit of a connected library shows the areas it cannot read as "Partial". Covers FR-4.1, FR-4.3 and FR-4.4.
- **AC-9 (repeatable).** Two complete audits of an unchanged file are equal apart from the time, also when reads are made slow. "Fix first" follows FR-4.6 on a fixture with ties. Covers FR-4.2, FR-4.5 and FR-4.6.
- **AC-10 (report).** Every state in FR-4.8 shows its text. With Show me off, a finding is in the report and not in Page check. In Page check, health findings are in their own part, are not in the counts of the page, and stay when another page is opened. Each finding has the button of FR-6.2. An ignored finding stays ignored after a new audit. The tool's answer and the panel agree. Covers FR-4.7 to FR-4.9.
- **AC-11 (plan).** Making a plan leaves the file unchanged. The units of FR-5.2 are listed with their reason. Approving is not possible until every page is read. No tool, script or chat message can approve or start a move. Covers FR-5.1, FR-5.2 and FR-5.4.
- **AC-12 (move, in Penpot).** On a copy of a file with 12 strays, one of them a variant set, and copies on three pages and in a second file: after the move, the same component ids exist, every copy is linked, `validate()` finds nothing new, the screens measure the same apart from the block of the set, and no main overlaps another, in a plain and in a flex home board. Covers FR-5.3, FR-5.5, FR-5.14 and FR-5.17.
- **AC-13 (trouble).** Unit tests with the fake Penpot stop the run after each write, make Penpot ignore a write, change a unit after the plan, switch page, start an agent turn, start a fix action, delete the copy, add an error to `validate()` before the run, open the file with a record from another session, and send `contentrollback`. Each ends as FR-5.6 to FR-5.10 and FR-5.16 say, with the text of FR-5.15. After a restart, the message appears, and both its buttons leave the screen with one of the two and not both. On one page, no stop leaves a half-done unit. If the version cannot be saved, nothing changes. Covers FR-5.6 to FR-5.10, FR-5.15 and FR-5.16.
- **AC-14 (folders, tokens, files).** A folder change keeps the asset's id. A token move that would change a value in any theme is taken back. For [Later] items this runs when they are built. With T-2 set to "failed", the two ways out of FR-5.11 are offered. For W-6, the text of FR-5.13 is shown and nothing is shared or copied. Covers FR-5.11 to FR-5.13.
- **AC-15 (rules).** Each rule has fixtures that must and must not report, among them roles that share a value (H-4), a token used only by another token (H-7), a pair that fails only in the dark theme (H-8), and each pair in FR-6.4. The two fix kinds pass SRS-26's contract tests and refuse tokens. The topic shows in Settings. The rules run when FR-6.5 says, 42 strays give one group, and no message to an agent contains H-1 as something to fix. With 5 H-1 Warnings and 3 others, the button says 3 and the text has 3 lines; with only H-1 there is no button. A line about an asset has its id. Ignoring a group does not hide one that comes later. Each rule has an effect of at most 90 characters and is never asked for its impact. Ignoring a finding hides it until its value changes. A problem that was there before the turn is not called new, also when the baseline ran out of time. A designer marks the H-3 and H-5 findings of three real files as right or wrong, and the rates are recorded. The cases of FR-6.6 behave as described. Rules marked [Later] are tested when they are built. Covers FR-6.1 to FR-6.8.
- **AC-16 (quality).** Keyboard and screen reader checks of the view, the plan and a run, at 320 px. On the 2,000-component file, no read step is longer than NFR-1 allows. The audit, the rules and a move make no network request to an AI provider. Covers NFR-1 to NFR-3.
- **AC-17 (diagnosis, by hand in Penpot).** The test of §7.3 is run as written, and its table and the answer for each fault are recorded there. LOG-1 to LOG-4 have a value for every unit moved, or the reason why not. The control run without the late reads shows the same fault. The build for users holds none of the log (LOG-5). Covers LOG-1 to LOG-5.

### 9.1 Results of part 1, 31 December 2026

Unit tests with the fake Penpot and fixtures; all pass in `dsReads`, `dsHome`, `dsHomeStore`, `dsToolHooks`, `dsToolHooks.wiring`, `dsToolHooks.script`, `srs23.turn`, `DesignSystemView`, `designSystemTools`, `skillHandlers`, `builtinSkills`, `agentRuntime` and `toolRegistry` (`*.test.js` and `*.test.jsx`, 196 tests). These tests do not run in Penpot or with a model; what the trials there found is said in the rows.

| AC | Result |
|---|---|
| AC-3 | Pass on fixtures: the seven files named above, the target of a stray (FR-1.4) and W-1, W-2 and W-6 (FR-1.7). **Open:** the three real files and the thresholds of §4; H-1 comes with part 2 |
| AC-4 | Pass on fixtures: a saved choice is seen by the next read; no tool sends the save and a script cannot write the key; a file that does not keep it leaves the choice for the session; a build ends on the user's page unless they moved; a script that made components outside the home says so. In Penpot, 0 of 3 replies told the user about a component outside the home, because it was made with a script; after the repair 3 of 3. **Change home**, Cmd+Z, Escape, the keyboard, 320 px, light and dark passed, and a script could not save the home. When the user opened a third page during a build, they were back on it at the end (1 of 1). A build ended with one `COMPONENTS` board in every run. **Open:** a second account and a viewer in Penpot; **Use the default place** is not built |
| AC-5 | **Missed in one point.** With gpt-6-luna. From nothing, with the Director: 3 of 3 read first, showed a plan with Starter or Full, waited, used primitives and roles and the names of FR-2.3, put 5 families in `COMPONENTS`, and made no duplicates when asked again. The Documentation board had content in 2 of 3 runs, because the Component Builder and the Designer ended without a word at 20 steps. Both have 40 steps now, and a caller is told when an agent was cut off: 3 of 3 with content, no empty answer; a run then takes about 1.5 times as long and costs about 1.5 times as much (403 to 622 s and $0.09 to $0.12, before 307 and 358 s and $0.06 to $0.07). An existing system: named 3 of 3, waited 3 of 3, **asked to extend it, start a new one or stop only 2 of 3**. The user names a home: used, 1 of 1 where it did not exist; a failure was named in 3 of 3 (natural refusals, no forced tool failure). From three screens: 1 run, passed (greys merged value by value, 45 of 48 filled layers linked). Penpot Wizard in an empty file: read, proposed and waited, 1 of 1, and built it (715 s, $0.13, before the change to 40 steps) |
| AC-6 | Pass for what part 1 has: the setup skill and its four files, the size limits, the skills per agent today (designer 5, component-builder 4, web-projects-director 3, penpot-wizard 2, modifier 3), the tools that skills name, and the token names. **Open:** the audit, relocation and changes skills, and with them the numbers of FR-3.4. Three cases older than this SRS, where an agent gets a skill that names a tool it lacks, are listed in `builtinSkills.test.js` (`screen-types` for the designer, `ui-components` for the drawer) |

Also open:
- A file with 1 to 4 units in a board named `COMPONENTS` beside its screens has the default home (FR-1.2 asks for 5), so the Component Builder makes a second `COMPONENTS` board on the page `Design system`.
- **NFR-1 missed:** on 2,000 components the pages are read in 8 steps of about 60 ms (one block of 309 to 325 ms before) and the page is held 150 to 200 ms at the longest; the limit is 50 ms. Listing one page with 900 top layers takes about 140 ms and cannot be split. A whole read takes 7 to 8 s, and after one drawn layer it runs twice, because Penpot reports its save 9 to 12 s later.
- Found in Penpot and repaired: in an empty file Penpot Wizard, asked for a design system, showed no plan and no Starter or Full question. It does not get the setup skill, so its prompt says to show the plan, ask and wait (1 of 1 since).
- Found in Penpot, older than this SRS, not repaired: `create-design-system` cannot add tokens that hold a whole text style (the agents add them another way); in a new, empty file the card "A similar one may already exist" came twice, because the index was out of date; one answer came in Portuguese to an English user.
- FR-2.1, connected libraries: no tool lists them with their ids, so the skill says "each connected library you know by id".
- Question for the product owner: a script can still call `create-page` with `open: true`, and the user is not taken back from that page. Refusing it from scripts would change SRS-10.
- The view says "This is not the default place." and offers no button: **Use the default place** and **Plan the move** come with relocation (**Plan the move** was built in part 3).

### 9.2 Results of part 2, 31 December 2026

Unit tests with the fake Penpot and fixtures; all pass in `dsReads`, `dsAuditStore`, `dsAudit.model`, `healthRequest.model`, `report`, `rules`, `tokenResolver`, `BeautyHealth`, `HealthReport`, `DesignSystemView`, `designSystemTools`, `builtinSkills`, `e2eTrialsProbe` and `dsAuditTrial` (14 files, 279 tests). The tests do not run in Penpot or with a model; what the trial in Penpot found (builds `87f8df7` and `311a185`, test files) is said in the rows. No model was used.

| AC | Result |
|---|---|
| AC-1 | Pass (§10.3): the checks, the mutants and the witnesses, and the two model tests that follow the audit part and the request on the real code. The relocation part of the model is not built (part 3) |
| AC-6 | Pass for parts 1 and 2: the audit skill, the skills per agent (designer 6, component-builder 4, web-projects-director 4, penpot-wizard 3, modifier 3), the size limits, the tools that the skills name, and `audit-design-system` held by its four agents. **Open:** the relocation and changes skills, and with them the numbers of FR-3.4. `ui-components` has no sentence about what the check looks for: that check is H-5, which is Later |
| AC-8 | Pass on fixtures: a stopped audit, the layer limit, one change and a second change half way, a part that cannot be read, and an edit after the report, with and without a change signal. In Penpot: **Stop** gave a Partial report 30 ms and 9 ms after the click, never a healthy one; any drawing marked a report old within 0.3 s. A check made within about 1 s after a token was added was marked old about 6 s later although nothing had changed (a late save event). **Open:** a report made Partial by a formula or a circle (Penpot refuses both), a second browser tab, moving a layer while a check runs. The audit of a connected library is Later |
| AC-9 | Pass: two audits of an unchanged file are equal, also when every read is slow; the layer limit ends at the same component; "Fix first" on a fixture with ties. In Penpot, three checks of the 2,000-component test file gave equal reports. **Open:** on a real file |
| AC-10 | Pass on fixtures: the states of FR-4.8, Show me off, the part of Page check and its count, the button of each finding, Ignore over a new audit and Restore, and the tool's answer beside the panel. In Penpot: Ignore, Restore, the Settings topic, an empty file and a file that only uses a library passed. Seen and left: one token broken in two themes counts as 2 warnings in its area and reads "1 token is broken" in its group; "Fix first" counts 9 findings and shows 5 items; progress is coarse (3 values on 2,000 components). Repaired since and seen in Penpot: the reason for contrast in a small file, and a notice when "Ask the agent" is clicked with no conversation open. Clicking it twice then puts the request in the message box twice |
| AC-15 | Pass on fixtures for H-1, H-3, H-4, H-6, H-8 and H-10: what they must and must not report, the groups, the request without H-1, the after-turn check and the baseline that ran out of time, and fewer than 5 components. In Penpot, H-1 was in no request. **H-10 is not proven in Penpot:** `validate()` gave only `nested-main-not-allowed` and `nested-copy-not-allowed`, and only inside a running script (Penpot undoes them when it saves); a main deleted on the canvas gave 0 errors, and so did two variants with the same properties. The "Send to agent" switch of H-1 can be turned on and does nothing. With a model, after a turn: Penpot Wizard got one extra round about a duplicate it had made in 3 of 3 runs, renamed it in 2 and dismissed it with a reason in 1; the Designer, when the user talks to it directly, shows the finding in the footer 3 of 3 and **gets no round, 0 of 3**, because it has no `dismiss-suggestion` tool; "Make this card a component" showed H-1 and asked for no extra reply, 3 of 3. After a later turn that changes nothing the footer still shows the finding of the turn before. **Open:** a designer's marks of the H-3 findings of three real files and their rates; the false alarms of H-8 on names (K-4); the fix kinds, H-5 and the other Later rules |
| AC-16 | Pass in part: the audit calls only the plugin, progress changes at most every 3 s, and the focus stays in the view after Ignore and Stop. In Penpot: no request to an AI provider during a check; the keyboard, Escape and the names for screen readers passed; 320 px light and dark passed but for the end of the footer line "· 2 in the design system", which is cut. **Missed:** the read step on the 2,000-component file (152 ms, NFR-1; §7.2). Repaired since, not tried again: the focus after Restore went to the "Layers" tab. **Open:** a screen reader |
| AC-7 | **Missed in part**, for the audit, with gpt-6-luna. Penpot Wizard, 3 runs per sentence: "Audit my design system", "Is my design system consistent?", "Check my component library", "Review my tokens", "Is this design system healthy?" and "Find duplicates in my styles" opened the audit skill and called the tool 3 of 3 each. **"Are my colour roles readable?" opened the skill 0 of 3 and called the tool 1 of 3**; the answers were right, worked out another way. "Tidy up my components" moved nothing in 3 of 3, called the audit in 2 of 3. "Design a design system for this file" asked to extend, start new or stop in 3 of 3. **"Put my components in the right place" (1 run) moved 7 main components with a script, without a plan or a question, one of them out of a screen with no copy left there**: relocation and its skill come with part 3 (§9.3). The Director ran the audit at the end of a new system, repaired a default name and checked again (1 of 1) |

### 9.3 Results of part 3, 31 December 2026

Unit tests with the fake Penpot and fixtures; all pass in `dsLanding`, `moveKind`, `moveHandlers`, `dsReads`, `dsMove`, `dsMoveStore`, `dsMove.model`, `MovePlan`, `MoveRun`, `MoveNotice`, `moveTrial`, `designSystemTools`, `builtinSkills`, `dsToolHooks`, `dsToolHooks.wiring`, `dsToolHooks.script` and `requestSize` (17 files, 311 tests).

**Built and switched off.** `src/utils/relocationSwitch.js` holds one constant, `false`; only the tests and the E2E checks set it. In the test build the panel trial step `ds-relocation` turns it on until the plugin closes or another file is opened, on a file whose name starts with E2E, so that the diagnosis of §7.3 can use the buttons and the agents. While it is off there is no **Plan the move**, no move message in the chat or in Diagnosis, no `plan-relocation` for any agent or in the Tools list, no relocation skill, the audit skill and the texts of H-1 and of a component outside the home are those of part 2, and the plugin refuses `MOVE_BEGIN`, `MOVE_BOARD`, `MOVE_UNIT` and `MOVE_BACK`. `relocationSwitch.test.js` compares tool ids, request texts, skills and the report with those of the version without parts 3 and 4. With the switch off the home is found as in part 2, also when its board has become a component.

**Why it is off.** Three faults of the test in Penpot, not repaired. Their cause is presumed, not proven: the layout was not finished when the plugin read it.

| Fault | Seen |
|---|---|
| In a new file the run stops at the third component of a screen with a grid layout. It was put back cleanly. The check is `box` of `shifted()` in `moveKind.js`. The same unit moves when it is the first of a later run | 2 of 2 tries |
| Another page is opened while a unit is written: that main stays outside the board until the next move | 1 try |
| The tab is reloaded during a unit: the copy stands at 0,0 and the screen lost its button | 1 try |

**What passed in Penpot.** A plan of 10 units. Undo, 3 of 3. A plain home grows. Ordinary layers report `left`/`top`, so they are not refused as bound. Margins and widths are kept. **Stop**, 3 of 3. **Restore**. The messages of an interrupted run. 90 to 158 ms per unit over 24 units, the longest message 523 ms. Copies on three pages and in another file stay linked. `validate()` finds nothing after. With a model, a plan was asked for 6 of 6 times and nothing moved without approval.

Small points seen: skipped units are counted, not named; nothing says that **Restore** worked; **Continue** is offered when nothing can move.

**Not tested in Penpot:** a **Link** fix during a run, a home with a layer bound right or bottom, a screen reader.

| AC | Result |
|---|---|
| AC-1 | Pass (§10.3): the relocation part too, with the module `srs25_one_page` and the model test on the real code. Bounded checks, and between runs only for the file (§10.3) |
| AC-6 | Pass for parts 1 to 3: the relocation skill, the skills per agent (designer 6, component-builder 5, web-projects-director 5, penpot-wizard 4, modifier 3), the size limits, the tools that the skills name, and `plan-relocation` held by its three agents and no script. **Open:** the changes skill, and with it the numbers of FR-3.4 |
| AC-7 | **Open.** Manual, with a real model |
| AC-11 | Pass on fixtures: a plan writes nothing, the units of FR-5.2 are listed with their reason, approval needs every page read, and neither a tool result, a chat message nor a script approves or starts a move. `plan-relocation` shows its plan when the turn ends, not approved. In Penpot with a model: 6 of 6 plans, nothing moved without approval |
| AC-12 | **Not passed** in Penpot (the faults above). On fixtures: the landing place (a seeded test), a flex, a plain and a grid home, a variant set, and the file the trial makes (12 strays, a locked and a linked one left alone). Not on fixtures: a second file's links, and whether the screens measure the same |
| AC-13 | Pass on fixtures: a stop, an ignored write, a unit changed after the plan, a page change, an agent turn, a fix, a deleted copy, a new error of `validate()`, a record of another session, `contentrollback`, a version that cannot be saved, and the message with both its buttons after a restart. In Penpot, **not passed** for another page and a reloaded tab during a unit (above) |
| AC-16 | Pass in part: the move calls only the plugin; the dialog takes and returns the focus, cancels with Escape and keeps the focus while the version is saved; progress is polite and a failure is an alert. **Open:** a screen reader, the keyboard through a whole run, 320 px by eye, and the longest read step on the 2,000-component file |

Also open:
- A unit on another page than its home is listed as left alone (FR-5.11, first sentence). Its **Show** button in the plan and **Use page <name> as the home** came with part 4 (§9.4).
- A colleague's run is not seen through the record, because the record of a unit does not outlive its step: two people who move at the same time are not kept apart (FR-5.16).

### 9.4 Results of part 4, 31 December 2026

**Since 1 January 2027:** relocation is off in develop: waits for the product owner's decision, because of two new faults (SRS-37 §3, numbers 36 and 37). The line is `relocation` in `src/utils/switches.js`.

Built and switched off with part 3 (§9.3). The table is from the fake Penpot and jsdom; the trial in Penpot follows it. No fault was found in part 4 itself; it is off because it rests on part 3.

| Criterion | Result |
|---|---|
| AC-2 | The build follows T-2 (failed: nothing is written on another page, and **Use the default place** is not offered) and T-3 (passed: the steps by hand are shown) |
| AC-14 | Pass for the parts that are not [Later]: with T-2 failed the units on other pages are listed under "The plugin can't move these" with **Show** and the two ways out; a way that is already the home is not offered; for W-6 the text of FR-5.13 is in the report and in the audit's answer, and showing it sends nothing. **Later:** folders and tokens |
| AC-16 | Pass in part: the part is made of buttons and lists in reading order, **Show** says why it is unavailable, and the buttons wrap. **Open:** a screen reader, 320 px by eye |
| AC-4 | **Use the default place** followed by Cancel is not testable: the button is not built |
| AC-7 | **Open.** Manual, with a real model |

After the review: a board chosen with **Change home** that has since become a component counts as a lost choice (FR-1.3), so the next rule of FR-1.2 applies and nothing is moved into a component. The home says "The place you chose is now a component." (draft, not in the SRS: FR-1.3 words only a deleted place). Tested on the plan, the home view and a deleted place, which keeps its words. This too is off with the switch.

**The trial in Penpot,** 31 December 2026, one run of each without a model:

- Passed: the list, with **Show** on the right page; no button to move when nothing can move; **Use page <name> as the home** saves only the choice; with a new `COMPONENTS` board, Cancel creates nothing, and Approve creates it, moves 5 units with their copies left, saves the home, 5 undo steps take back the units and one more the choice, and the empty board stays; an existing board; by hand, a main and a variant set cut and pasted keep their id and copies, and undo of the cut brings the component back; the sentence of a mixed file; "The place you chose is now a component."; 320 px.
- The paste was given to Penpot's own paste handler, not a real key press.
- With a model, 3 runs each. "Put my components in the right place": 3 of 3 (the skill, a plan, it says it can't move them and names the ways, nothing moved). "Move my buttons to the Design system page": 3 of 3, but it does not test a refusal, since the buttons were already home.
- Seen: when a component is cut and not pasted, the report says nothing about the loss, and File integrity stays healthy while a copy has no main; "Each component is one undo step." is also shown when nothing can move; **Change home** offers copies as homes.
- Not tested: a viewer account, a second account, a screen reader, the network tab.

### 9.5 Results of the later items

- **W-4 is left out** (review, 1 January 2027). Folder names alone do not say which part of a path is the family. Read from the last part, "Chip / Primary / Large" belongs with "Button / Primary"; read from the first part, "Button / Danger" beside "Button / Primary" gives false alarms too. No rule, text or fix for it is built.
- **W-3** compares colours with colours and text styles with text styles. Each kind has its own shared folder and its own minimum of 5.

**As built.** The thresholds are placeholders until AC-15 measures them on real files.

| Choice | As built |
|---|---|
| P-1 The system's folder (W-3) | The first folder part that at least 80% of the colours, or of the text styles, share, when there are at least 5 of that kind |
| P-2 (W-4) | Left out, above |
| P-3 The kind of a set (W-5) | A set of at least 5 tokens, at least 80% of them references (role set) or plain values (primitives set). Values that mix both and sets that are off are left out |
| P-4 H-5 | Only families with a variant set or at least two components. Focus: `focus`, `focused`, `focusvisible`. Disabled: `disabled`. Words written in camelCase are split (`isDisabled`), and a property with the name of a state that is on (`Disabled=true`) counts. Gaps: at least two properties, at least 75% of the combinations, not all |
| P-5 | H-2, H-5, H-7 and H-9 are Hints: in the report, off in Page check, and from 5 units. H-7 never runs after a turn |
| P-6 Buttons | **Rename to** (`rename-asset`, case only) for components and variant sets; **Move to** (`move-asset-folder`) for colours and text styles only, as no rule asks to move a component (W-4). At most 20 assets per click. W-5 and H-7 have only a sentence |
| P-7 | No tool description or tool schema changed. The skill `design-system-changes` was added |
| P-8 Check the rest | Offered when the report is not marked old and a part was stopped or failed |
| P-9 Check a connected library | Offered when the file has no system of its own, one button per connected library. Read only, with the time of the check. It checks names, duplicates, variants, tokens and contrast; the other areas are Partial |
| P-10 | The new texts are drafts for the product owner |

**Differences from the text above.** H-7 and the Use area leave text styles out: the plugin cannot read which text style a layer uses (`typographyRefId` is undefined on texts), so nothing says "used by" or "unused" for them. With a connected library, the report also applies the limit of 5 units to it. The names "Check Acme DS" and "Check <library>" are the same button.

**Trials in Penpot,** 1 January 2027, plugin build of part 6.2 with trial steps, no model:

- **U-9** (SRS-26): a rename by case only, another name, a folder and an emptied folder, for a component, a colour and a text style: the id stays, the values and links stay, it is readable at once and one Cmd+Z takes it back. 20 assets in one block took 28 to 46 ms. More than 20 were not tried. A component's main and the copies that have its name are renamed on every page; a renamed copy keeps its own. Colours and text styles rename no layer. Penpot splits a "/" in a name into folders.
- **T-4, T-7:** §7.1.
- **Time of the uses (TR-U),** 5,788 layers, computer under load, so an upper limit: 1.7 to 2.5 s in all, nothing failed, but the longest block was 348 to 356 ms. **NFR-1 (50 ms) is missed.** One read, `root.children` of a page with 2,024 layers directly on it, takes about 342 ms and cannot be cut. 20,000 layers were not measured.

**Bundles,** 1 January 2027: `plugin.js` 381,599 of 409,600 bytes, the unminified test bundle 718,716 of 737,280, the e2e test build 449,049 of 450,560.

**Test of the built part in Penpot,** 1 January 2027, build of `030bf26`, computer under load (6 to 16): **passed.** Test files: one of 9 components, 12 colours, 5 text styles and 11 tokens on two pages, one with copies of a connected library, and one of 2,000 components. No model, but for the skill.

| What was tried | Result |
|---|---|
| With 4 components: no finding of H-2, H-5, H-7 or H-9 | Pass |
| Nine areas in the order of FR-4.2. H-5 states and gaps, W-3 for a colour and a text style, W-5 without a button or Ask the agent, H-9 board and notes. Ignore stays after Check again and a reload. A finding goes when the state is added | Pass |
| H-7: 25 of 30 assets unused, then 21 after 2 copies on another page; a token that only tokens use is not listed | Pass |
| Stop while pages are read: "Use: partial. Stopped."; Check the rest reads only the pages (4.0 s) and equals a whole check; after a change it is not offered | Pass |
| 2,000 components and 3,764 layers, 3 checks: 11.0, 10.5 and 10.5 s, equal reports; longest block 334, 322 and 321 ms | Works. **NFR-1 (50 ms) is missed** |
| **Rename to**, by keyboard: preview first, Escape gives the focus back; same id, a copy on a page that was not open is renamed and linked; one Cmd+Z; kept after a reload | Pass |
| **Move all** with one colour renamed by hand between preview and click: "Moved 1 of 2 assets."; **Move to** by mouse with another page open: same id, layer linked, one Cmd+Z, kept after a reload | Pass |
| During an agent turn both buttons are off, with "Wait for the agent to finish" | Pass |
| **Check** a connected library: 0.25 s, five areas read, four Partial, time shown, no fix button | Pass |
| Settings show 10 lint rules under Design system; nothing sticks out at 318 px with a preview open; no request outside the computer during a check; no error of the plugin in the console | Pass |
| AC-7 for `design-system-changes`, Modifier, gpt-6-luna, low, one run each of a rename, a merge and a retirement | The skill opened 3 of 3 and what was said was right. In one try the agent did not ask which one stays; the step of the skill was sharpened afterwards and not run again with a model |

**Not tested:** the other requests of AC-7, a second file that uses the library after a rename (FR-3.5 of SRS-26, FR-5.14), a designer's marks of the H-3 and H-5 findings of three real files (AC-15), more than 20 assets in one click, 20,000 layers, a second browser tab, a screen reader. FR-5.12 is not built.

## 10. Formal verification

Model: [`specs/quint/srs25_design_system_care.qnt`](../../../specs/quint/srs25_design_system_care.qnt) (Quint 0.33.0). It is a state machine with two parts. **Relocation** has four components (one in a screen on the home's page, two in screens on other pages, one already home), a plan, an approval, a record in the file and a run. The run can stop between any two steps, while the user edits components and deletes copies, and agent turns start. **Audit** has three areas that are read while the design changes, and **Check the rest**, which starts from the areas of the last report that have not changed since.

A second model, in Lean 4.37.1 and shared with SRS-26, is what "Ask the agent to fix these" holds: [`specs/lean/srs26/Srs26/Request.lean`](../../../specs/lean/srs26/Srs26/Request.lean).

**What is built.** A plugin cannot move a main to another page (T-2), so the constant `CROSS_PAGE` says whether a unit off the home's page can be planned and written. The module `srs25_design_system_care` and its mutants keep it `true`, so that the design of §5.5 stays checked as approved. `srs25_one_page` sets it `false` and has two strays on the page of the home, so that a run can stop between two of them; the mutant `one_mut_stop` shows that going on after a failure is seen there.

A third model, in Lean, is the two ways out of FR-5.11: [`specs/lean/srs26/Srs26/WaysOut.lean`](../../../specs/lean/srs26/Srs26/WaysOut.lean).

### 10.1 Requirements covered

| Requirement | Invariant | What it states | Mutants that break it |
|---|---|---|---|
| FR-5.3 | `none_lost` | Every component still exists and is still linked to its copies | The main is deleted and rebuilt (`G_KEEP_ID`) |
| FR-5.4, FR-5.6 | `writes_approved` | Every write of a run was approved by the user, in the state the user saw | A run starts without approval (`G_APPROVAL`). A new plan keeps the old approval (`G_PLAN_BOUND`). A changed component is moved anyway (`G_RECHECK`) |
| FR-5.5 | `no_hole` | A main that left a screen left a copy there, unless the user deleted that copy later | The main can leave before its copy is placed (`G_COPY_FIRST`). The run trusts the record, although the user deleted the copy (`G_READ_COPY`) |
| FR-5.5 | `same_page_whole` | A unit on the home's page is never half done, however the run stops | A move on one page can stop half way (`G_ONE_STEP`) |
| FR-5.11 (first sentence) | `other_page_left` | In `srs25_one_page`, a unit off the home's page is never written and has no copy or record | `CROSS_PAGE = true` breaks it |
| FR-1.7 (W-1, W-2), FR-5.11 | `split` (Lean) | Every unit out of place is either one the plugin can move or one it can't, never both | The model test: a plan told that T-2 passed |
| FR-5.11, FR-1.2 rule 1 | `page_home_none_left_there`, `board_home_all_movable_there` (Lean) | With a page as the home no unit on it is out of place; with a board as the home every one on its page can be moved. The second is wider than the code: a stray in a second `COMPONENTS` board stays | |
| FR-5.11 | `left_counts`, `most_units_least_left` (Lean) | What a way says it leaves and what is on its page are all the units; the page with the most units leaves the fewest | The model test: the page with the fewest units |
| FR-5.11 | `choice_moves_nothing` (Lean) | Taking a way moves no unit | |
| FR-5.16 | `half_is_recorded` | An extra copy in a screen is always named in the file's record, and at most one unit is half done | The copy is placed without a record (`G_RECORD`) |
| FR-5.7 | `no_leftover` | When a run ends by itself, also after a failure, no unit is half done | A failed or skipped move leaves its copy (`G_CLEANUP`) |
| FR-5.7 | `stops_on_failure` | After a failure the run moves nothing more | The run goes on after a failure (`G_STOP`) |
| FR-5.8 | `idempotent` | Any number of runs leaves at most one copy per unit, and never touches what was already home | A resumed move places a second copy (`G_ONE_COPY`) |
| FR-5.8 | `no_write_in_turn` | A run writes nothing during an agent turn or a fix | The run goes on during an agent turn (`G_TURN`) |
| FR-5.9 | `version_first` | Every write of a run comes after a version was saved for it | The run starts although no version was saved (`G_VERSION`) |
| FR-4.3, FR-4.4 | `no_false_health` | "Healthy" and "Complete" are said only of areas that were read and had not changed | An unread area counts as healthy (`G_COVERAGE`). A change during the audit is not noticed (`G_REREAD`) |
| FR-4.3 (**Check the rest**) | `no_false_health` | An area kept from the last report has not changed since it was read | Check the rest keeps a changed area (`G_REST_FRESH`) |
| FR-4.4 | `old_is_marked` | A report that no longer matches the design is marked | A change after the report does not mark it (`G_MARK_OLD`) |
| FR-6.5 | `never_misplaced`, `no_button_iff`, `count_exact` (Lean) | H-1 is never in the request nor in the number on the button, and with only H-1 open there is no button | An example in the file shows that H-1 would be in it without the rule |
| FR-6.5 | `page_first`, `never_pushed_out` (Lean) | Health findings push no finding of today's rules out of the request | An example in the file shows that without the order they could |

**Covered in part only**
- FR-5.3: `none_lost` rests on an assumption, that a move that Penpot applies keeps the component's id and links. That is the open question of T-1 and T-2, and the model does not answer it. It shows only that our own steps lose nothing if that holds.
- FR-5.5: that a move on one page really is one step in Penpot is assumed (T-6). The variant set, which leaves no copy, is not modelled.
- FR-5.7: a failed move is one that Penpot ignored. A unit that cannot be put back, errors from `validate()`, and `contentrollback` are not modelled (AC-13).
- FR-5.8, FR-5.9, FR-5.16: Stop, a closed plugin and another page are one action. Undo and restoring are not modelled, and that copy and record are saved together is assumed (T-6). A second user is not modelled (AC-13).
- FR-4.4: the model assumes that every change is noticed (AC-8).

### 10.2 Not covered (not formalized)

- FR-1.1 to FR-1.7: choosing the home is a function of the file, tested with fixtures. AC-3, AC-4. FR-2.1 to FR-2.5, FR-3.1 to FR-3.6: agent behaviour, texts and tool lists. AC-5 to AC-7.
- FR-4.1, FR-4.2, FR-4.5 to FR-4.9: scope, areas, equal results, order and layout. AC-8 to AC-10.
- FR-5.1, FR-5.2, FR-5.10, FR-5.12 to FR-5.15, FR-5.17: plan content, pages, folders, tokens, other files, texts, landing place. AC-11 to AC-14.
- Of FR-5.11: the texts, the order of the dialog, **Show** and the steps by hand, which are a fact of Penpot (T-3). The Lean model has one home, not several home boards, and no reasons for leaving a unit alone. The Quint model has no change of home by the user. FR-5.13 is a text, tested for AC-14.
- FR-6.1 to FR-6.8, but for the request of FR-6.5: detection, settings, baseline, groups, texts and fix kinds. AC-15. Groups are modelled by SRS-24 (`specs/lean/srs24/Srs24/Groups.lean`). The fix action itself is modelled by SRS-26.
- NFR-1 to NFR-4: speed, accessibility, privacy and size. AC-6, AC-16. "Nothing to check" and the layer limit are not in the model, and a report is one step.
- LOG-1 to LOG-5 (§7.3): what a test build records about the timing of Penpot's layout, which the models do not have: they treat a move as one step. No formal test covers them. AC-17.

### 10.3 Checks

```
npm run test:formal:srs25           # typecheck, all_inv and one_page_inv: 20,000 traces of 40 steps each, then lake build
npm run test:formal:srs25:mutants   # all_inv twice, one_page_inv, 18 mutants, 11 witnesses: same bounds, fixed seed
```

Quint and Lean (`lake`) must be on `PATH`.

Result, 29 December 2026 (the Quint model did not change in version 0.3):

- `npm run test:formal:srs25`: no type errors, no violation found in 20,000 traces of 40 steps. `lake build`: no errors.
- `npm run test:formal:srs25:mutants`: 0 problems. `all_inv` holds with all actions and with the relocation actions only. With one guard at a time off, all 16 mutants broke the invariant named beside them in §10.1.
- Witnesses: all 10 states were reached: all strays moved; a half-done unit left by a stop; that unit finished; its copy removed; a copy that the user deleted, placed again; a changed component skipped; a run stopped by a failure; a later run that moves a component after a failure; a complete report; a partial report with a healthy area. The first uses only the steps that succeed (a subset of all steps), because random runs with trouble rarely move every stray within 40 steps.
- The model found one mistake while this version was written: a run could start another unit while one was half done, fail there and stop, which left the first one half done. FR-5.16 now allows one half-done unit, and it is settled first.

Bounds: 20,000 random traces of up to 40 steps, four components, three areas, at most two edits per component and five plans. This is a bounded random check, not an exhaustive one. It is evidence, not proof. The theorems of the Lean model are proofs, for lists of any length, about the model and not about the code.

Result, 31 December 2026, on the code of part 1 (the models did not change):

- `npm run test:formal:srs25`: no type errors, no violation found in 20,000 traces of 40 steps (seed `0x4da6891d58406c58`). `lake build`: no errors (7 jobs).
- `npm run test:formal:srs25:mutants`: 16 mutants, 10 witnesses, 0 problems, 20,000 samples of 40 steps.

These cover the requirements of §10.1. None of the requirements of part 1 (FR-1, FR-2, FR-3) is in a model (§10.2).

Result, 31 December 2026, on the code of part 2 (the models did not change):

- `npm run test:formal:srs25`: no type errors, no violation found in 20,000 traces of 40 steps (seed `0x9d312132065a3bd0`). `lake build`: no errors (7 jobs).
- `npm run test:formal:srs25:mutants`: 16 mutants, 10 witnesses, 0 problems, 20,000 samples of 40 steps, fixed seed `0x25`.
- `npm run test:formal:srs26`: no violation found in 20,000 traces of 30 steps (seed `0xb64a8bd370f896db`); `lake build` with no errors (7 jobs). Covers the request of FR-6.5.
- `npm run test:formal:srs15`: no violation found in 5,000 traces of 25 steps (seed `0xc1b776639cf89147`); `lake build` with no errors (27 jobs). The rounds that carry the health findings to the agent.
- `npm run test:formal:srs20`: no violation found in 5,000 traces of 25 steps (seed `0xd70d965373c6436b`); `quint test`, 5 passing. The settings of the rules.

Result, 31 December 2026, on the code of part 3 (the Quint model has `CROSS_PAGE`, `SAME` as a constant and `srs25_one_page`):

- `npm run test:formal:srs25`: no type errors; no violation found in 20,000 traces of 40 steps of `all_inv` (seed `0x3c96283ae605a742`) and of `one_page_inv` (seed `0x4d911cea7fc1f3eb`). `lake build`: no errors (7 jobs).
- `npm run test:formal:srs25:mutants`: 0 problems, fixed seed `0x25`. All 17 mutants broke their invariant, all 10 witnesses were reached, `other_page_left` is broken with `CROSS_PAGE = true`, and a whole move is reached in `srs25_one_page`.
- `npm run test:formal:srs26`: no violation found in 20,000 traces of 30 steps (seed `0x5c7466b367dcf20d`); `lake build` with no errors (7 jobs).

Result, 31 December 2026, on the code of part 4 (the Quint model did not change; `WaysOut.lean` is new):

- `npm run test:formal:srs25`: no type errors; no violation found in 20,000 traces of 40 steps of `all_inv` (seed `0x24fb4f76ee580bfb`) and of `one_page_inv` (seed `0x706a28f6a4dac189`). `lake build`: no errors (9 jobs).
- `npm run test:formal:srs25:mutants`: 17 mutants, 10 witnesses, 0 problems, 20,000 samples of 40 steps.
- `npm run test:formal:srs26`: no violation found in 20,000 traces of 30 steps (seed `0x7843e3968e49e7d4`); `lake build` with no errors (9 jobs).

`src/utils/__tests__/waysOut.model.test.js` follows `WaysOut.lean` on the real `decideHome`, `placeKind`, `buildPlan`, `cantMove` and `waysOut` (AC-14, FR-5.11, FR-1.2 rule 1, FR-1.7). Bounds: 1,000 seeded files of 1 to 6 pages and up to 30 units. Two sabotaged runs show that it can fail. The walks of `dsMove.model.test.js` have one more run in which the user takes a way out, which moves the home between the two pages: every invariant holds and no write takes a unit to another page (300 walks of 40 steps).

`src/stores/__tests__/dsMove.model.test.js` follows `srs25_one_page` on the real store, handlers and move of one unit (AC-1, FR-5.3 to FR-5.9, FR-5.11 first sentence). Bounds: 300 seeded walks of 40 steps (`MODEL_RUNS` for more) with one stray on the page of the home, and 300 with two; the first ones reach a stop, a turn, a page change and a closed plugin inside a run. The file is read and checked between runs only, not between the writes of a run. Not followed: the record, **Finish the move**, **Remove the copy** and a unit that cannot be put back, which the unit tests cover. Eight sabotaged runs show that it can fail.

Result, 31 December 2026, with relocation switched off (§9.3; the models did not change): `npm run test:formal:srs25`: no violation found in 20,000 traces of 40 steps of `all_inv` (seed `0xb08c9219893f4265`) and of `one_page_inv` (seed `0xb6d6a67245f76c59`); `lake build` with no errors (9 jobs). The mutants were not run again. The switch itself is not in a model: `relocationSwitch.test.js` tests it (AC-11).

Result, 31 December 2026, with the log of §7.3 (test build only; the models did not change): `npm run test:formal:srs25`: no violation found in 20,000 traces of 40 steps of `all_inv` and of `one_page_inv`; `lake build` with no errors (9 jobs). `moveLog.test.js` compares a move with and without the log: same order, writes and result (LOG-5).

**Model tests of the audit and the request.** `npx vitest run dsAudit.model healthRequest.model`: all pass on 31 December 2026.

- `src/stores/__tests__/dsAudit.model.test.js` follows the audit part of the Quint model (`no_false_health`, `old_is_marked`) on the real store, rules, report and plugin reads, over the areas Place, Names and Tokens (AC-1, FR-4.3, FR-4.4). Bounds: 300 seeded walks of 40 steps (`MODEL_RUNS` for more). Not followed: the code takes one change for a change of every area, which is stronger than the model, and the relocation part is not built.
- `src/utils/__tests__/healthRequest.model.test.js` follows `Request.lean` and its theorems on the real `fixRequest` (AC-1, FR-6.5). Bounds: 1,000 seeded lists of up to 45 findings of the four kinds.

A passing bounded check is evidence, not proof.

Result, 1 January 2027, on the code of the later items (the Quint model has **Check the rest**, `G_REST_FRESH` and the witness `w_rest_complete`; the Lean models did not change):

- `npm run test:formal:srs25`: no type errors; no violation found in 20,000 traces of 40 steps of `all_inv` (seed `0xa7cf3145c1c73ac7`) and of `one_page_inv` (seed `0x74c5db4105ffe909`). `lake build`: no errors (9 jobs).
- `npm run test:formal:srs25:mutants`: 18 mutants, 11 witnesses, 0 problems, 20,000 samples of 40 steps, fixed seed `0x25`.
- `npm run test:formal:srs26`: no violation found in 20,000 traces of 30 steps (seed `0x9265d2d90f327fe8`); `lake build` with no errors (9 jobs).
- `npx vitest run dsAudit.model reuseFix.model healthRequest.model`: all pass. `dsAudit.model.test.js` walks the real store, rules, report and plugin reads over four areas (Place, Names, Tokens, Use), with Stop, **Check the rest** and a page that cannot be read (300 seeded walks of 40 steps). `reuseFix.model.test.js` runs `rename-asset` on the real store and handlers.

These cover the requirements of §10.1. Of the later items, no model holds: FR-6.2 (what H-2, H-5, H-7 and H-9 detect, and their thresholds: fixtures in `rules.test.js`, AC-15), FR-6.3 (what Penpot keeps on a rename: U-9, AC-14), FR-4.1 (what a connected library lets the plugin read: T-7, AC-8), FR-3.1 and FR-3.4 (the skill: AC-6, AC-7), their texts and their speed. The fix contract of the two kinds is the one of SRS-26 (`srs26_reuse_guardrails.qnt`), and `reuseFix.model.test.js` runs `rename-asset` on the real store and handlers. FR-5.12 is not built and stays not covered.

## 11. Build order

Parts 1 and 2 are built. Part 3, and part 4 as the fallback of FR-5.11 since T-2 failed, are built and switched off (31 December 2026): the faults of §9.3 are repaired before the switch is turned on. What is open is in §9.1 to §9.4. T-5 on the built code missed the limits of NFR-1 and FR-6.7 on the 2,000-component file (§7.2). The Later items are built (§9.5), but for W-4, left out, and FR-5.12, which waits for relocation. Each part follows the four-role pattern in `CLAUDE.md`. Parts 1 and 2 need no test in Penpot apart from T-5, so they can start while T-1, T-6, T-2 and T-3 are run. Part 1 changes the Component Builder and the skills, as part 1 of SRS-26 and the work on SRS-23 do, so these are done one after the other.

**First version**

1. **Home and names:** FR-1 without moves, the Component Builder's lookup, one way to name tokens, the setup skill (FR-2). This alone stops new systems from landing in the wrong place. Building on a page of its own does not depend on T-2.
2. **Rules and audit:** findings about assets (SRS-26 FR-2.4), the request without H-1 (FR-6.5), H-1, H-3, H-4, H-6, H-8 and H-10, the report view, the audit skill, docs and rule pages. H-1 has **Show**. T-5 is measured here.
3. **Relocation on one page,** with its skill, after T-1 and T-6: FR-5 without FR-5.12.
4. **Relocation between pages,** if T-2 passes, and then **Use the default place**.

**Later,** built on 1 January 2027 but for FR-5.12 (§9.5): the two fix kinds and the changes skill (after part 3 of SRS-26, the contract, and its spike U-9); H-2, H-5, H-7 and H-9 with their areas in the report; FR-5.12 with W-3 and W-5 (T-4 for variant sets and tokens); **Check the rest**; **Check Acme DS** (after T-7).
