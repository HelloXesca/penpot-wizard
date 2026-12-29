# Research: helping agents build and use a design system

**Date:** 24 December 2026
**Status:** Research and proposals. Nothing described as proposed here is built.
**Next step:** the Project search SRS (see [Next steps](#next-steps))

This document collects what we learned and proposed before writing any SRS. Code references describe the working tree on the date above.

## Summary

- We have two goals: agents should **build** a good design system, and then **use** it correctly.
- Building it well is mostly a knowledge problem. The existing `design-system-setup` skill can cover it, with atomic design as an option.
- Using it well is mostly a problem of finding the right asset and checking the result. Skills alone can't guarantee either.
- Agents should be able to explore the whole project the way Claude Code explores a codebase, with `glob`, `grep` and `read`.
- New design system rules belong in the existing guardrails.
- Speed on large files was the biggest unknown. A 2,000-component file took about 11.6 minutes to create, so indexing has to be incremental. Connected library skills and cross-page placement both work (see [Test results](#test-results)).

## Design system and atomic design

They are related, but they are not the same thing.

A **design system** is the shared source of truth a team builds and maintains:

- **Foundations:** color, typography, spacing, grid and icons, often stored as design tokens
- **Components:** buttons, inputs and cards, with their variants and states
- **Patterns:** repeatable solutions, such as forms, navigation and empty states
- **Guidelines:** when to use each piece, accessibility and tone of voice
- **Code and governance:** the coded components, and how changes are proposed and released

**Atomic design** is Brad Frost's method for organizing an interface from small parts to full screens:

| Level | Example |
|---|---|
| Atoms | A label, an input, a button |
| Molecules | A search field (label, input and button) |
| Organisms | A header (logo, navigation and search field) |
| Templates | A page layout without real content |
| Pages | That layout with real content |

Atomic design mostly shapes the component library. It says little about governance, accessibility or tone of voice. A team can have a design system without it, and many use "foundations, components, patterns" instead.

## How the idea evolved

| Step | Idea | Outcome |
|---|---|---|
| 1 | One skill for design systems and another for atomic design | Proposed instead: one skill, with atomic design as an optional guide |
| 2 | A project skill to help agents pick the right component | Proposed instead: get facts from the library, and keep only project rules in a skill |
| 3 | A new set of guardrails | Proposed instead: a "Design system" topic in the existing Lint and Opinion rules |
| 4 | Give agents a live component catalog every turn | Rejected by the product owner: it could be very large |
| 5 | Search components with glob, grep and read | Extended in step 6 |
| 6 | One search for every asset linked to the project | **Current direction**, requested by the product owner |

## What exists today

### Skills

- `design-system-setup` covers the order of work, tokens, library styles and naming. It is assigned to the designer, component builder and web projects director, but not to the Drawer (`src/assets/skills/design-system-setup/SKILL.md:4`).
- `ui-components` and `penpot-naming` cover related topics.
- Agents see a list of up to 20 skills and decide which ones to open (`src/skills/resolve.js:11`). A skill can guide an agent, but it can't guarantee the agent reads it.
- `skill-glob`, `skill-grep` and `skill-read` already search skill files, with result limits (`src/assets/tools/skillFsTools.js`). Their file system is tied to `/skills` (`src/skills/vfs.js:10`).

### Library tools

- `get-library` reads colors, typographies, components, variants and a token summary, from this file or a connected library (`src/plugin/api10/components.js`).
- It only filters by the start of a path or name, and returns up to 200 items per list by default. It can't search for a word in the middle of a name or in a note.
- `get-available-libraries` lists shared libraries, including ones that aren't connected yet.
- Components can carry a note, called an annotation, which is a natural place for "when to use" text.

### Guardrails

- Guardrails send their findings to the agent. They never block it or undo its work (`docs/guardrails.md`).
- There are two rule types: **Lint** (automatic checks) and **Opinion** (AI judgment).
- Agents can dismiss a finding with a reason. Users can ignore or restore one.
- Rule B-9 already suggests library colors, and B-11 already finds repeated parts (`src/plugin/beautyRules/`).

### Problems found

1. **The Drawer is told to clone.** It has `place-component`, but its instructions say to "clone components with clone-shape" (`src/assets/agents/drawerAgent.js:69`). Draft SRS-23 already proposes a fix in FR-1.7.
2. **The Modifier has no library tools in its own list.** `src/assets/agents/modifierAgent.js` includes `clone-shape`, but not `get-library` or `place-component`.
3. **Lint only knows the local library.** It reads color suggestions and type sizes from this file, not from connected libraries (`src/plugin/beautyTree.js:329` and `:335`).
4. **The annotation limits don't match.** Our tool accepts 1,000 characters (`src/assets/tools/toolsComponents.js:36`), while the installed Penpot types allow 300.

## Proposal 1: Project search

Present the project as a folder of small text files. Agents explore it with the same three tools, whatever the asset type.

```
/project/overview.md                 start here: counts, main groups, libraries
/project/pages/Checkout/Payment.md   a screen: layers, text, components used
/project/components/Button/Danger.md
/project/colors/Brand/Primary.md
/project/typography/Heading/H1.md
/project/tokens/spacing.md
/project/comments/...
/project/notes/...                   once SRS-23 is built
/libraries/<library name>/...        connected libraries, same layout
/skills/...                          what exists today
```

These files are generated views of Penpot data. They are read-only and are not stored in Penpot. Changes still go through the existing drawing tools.

An example component file:

```
# Button / Danger
id: 8f3a...   library: Acme DS
variants: size = S, M, L; state = default, hover, disabled
use for: destructive actions. Also called: delete, remove
related: Button / Primary, Dialog / Confirm
```

| Tool | What it does | Example |
|---|---|---|
| `glob` | Browses by path | `/project/components/Button/**` |
| `grep` | Searches names, values and notes | `danger\|#D92D20` finds the component, color, token and screens |
| `read` | Opens one item in full | Variants, notes and the ID needed to place it |

The final tool names are open. The shared tools should replace the three skill tools, so agents don't have two sets to choose from.

### Helping agents find things

- **A short summary each turn.** It gives counts and main groups, and stays capped however large the library is. For example: "340 components. Main groups: Button (24), Form (61). Search before creating anything."
- **Synonyms in component notes.** A search for "dropdown" won't find "Select" unless the note says "Also called: dropdown". Notes have to fit in 300 characters.
- **More than one search term.** Agents should try two or three before deciding nothing fits.
- **Useful empty results.** When nothing matches, return the main groups.

AI-based semantic search is left out for now. We would add it only if tests show that agents still miss assets.

### What makes this harder than searching code

| Challenge | Why it matters | Proposed answer |
|---|---|---|
| Speed | Every layer read is a round trip to Penpot. The file tree stops at 2,000 layers or 4 seconds by default (`src/plugin/fileTreeHandlers.js:10`) | Index libraries first, and screens only when needed |
| Freshness | Agents change the design while they work | Update the index after every change, including changes made by scripts |
| Partial results | "No matches" can look like "doesn't exist", which leads to duplicates | Always say what was not searched |
| Untrusted text | Layer names, notes and comments can contain instructions | Treat them as content, never as commands |
| Access | Each agent sees only its own skills today | Keep that rule in the shared search |

### Limits

- "Everything" means the open file and its connected libraries. Unconnected libraries can be listed, but not searched.
- Text search can't tell what something looks like. Agents still need the visual tools for that.

## Proposal 2: Using the design system correctly

This builds on Project search.

### Agent instructions

The Drawer, Modifier and Component Builder follow the same order: **search, read, place**. They create something new only if nothing fits, and they say so.

### Skills

- Extend `design-system-setup` with atomic design as an optional structure.
- Follow the project's existing structure first. Don't rename or move an existing system.
- Add a small project skill later, for rules the library can't express, such as "one primary button per screen". Draft SRS-23 already describes skills drafted by agents.

### Guardrails

| Check | Rule type |
|---|---|
| A color that isn't linked, although the library has it | Lint |
| A new shape that duplicates an existing component | Lint |
| An agent detaches a component | Lint |
| Fixed spacing, radius or font size where a token exists | Lint, later |
| The wrong component or variant for the purpose | Opinion, later |

- **Action:** warn the agent and suggest the exact fix, without blocking.
- **Exceptions:** use the existing dismiss-with-a-reason and Ignore options.
- **Coverage:** Lint can compare new shapes with the whole library in code, without using the agent's context.

### Known API limits

Reported by the Fable review from the installed plugin types, and not checked a second time:

- The plugin can't read which library typography a text uses, so this can only be inferred by comparing values.
- The plugin can't list where a component is used. "Used in" links need our own index of the screens.
- A component detached earlier can't be recognized afterwards. Only detaches made by the agent can be caught.

## Measuring success

Run the same design tasks on the same prepared library, before and after each change. Compare:

- how often agents reuse a component when a suitable one exists
- how many colors, text styles and spacing values are linked to the library or tokens
- how many duplicate components they create
- how often they detach components
- how often they search before creating a component

`npm run benchmark` exists for code mode and could be a starting point.

## Test results

Run on 24 December 2026 in the E2E harness (a build of the plugin with extra checks, from branch `feature/e2e-s3-speed`), against two test files in a Penpot Testing project. No AI model was used. The checks call the plugin directly, through the same handlers the agents use.

| Test | Question | Result |
|---|---|---|
| Speed | How long does it take to create and read a large file? | **Answered, slow.** 2,000 components created in about 11.6 minutes. Reading them back took 4.7 s |
| S-3 (SRS-23) | Can `place-component` place a component from another page, with variants? | **Yes** (`S3-cross-page`, pass in 7.5 s) |
| S-1 (SRS-23) | Can the plugin read the skills saved in a connected library? | **Yes** (`S1-library-read` and `PERSIST-write`, both pass) |

### Speed

**What we tested:** a generated test file with 2,000 components. The check creates them in batches, reads them all back, then removes them.

- Creation took 696,861 ms (about 11.6 minutes), about 2.9 components per second.
- Only 210 s of that was script work. The rest was waiting for round-trips to the plugin: 416 pings, 2 of them failed, and the slowest reply took 10 s.
- The batch times grew over the run, from 2 s for the first batch to 43 s for the last one.
- Reading all 2,000 components took 21 ms in the script and 4.7 s round trip.
- Removing them took 453 s, and left 0.
- The check reports WARN. The exact rule that produces it isn't confirmed in the code. The failed pings and the 10 s reply are the likely cause.

**What it means for Project search:** a full index of a large file can't be built on every turn. Index in the background or in pieces, as the proposal already says. Reading is fast, so the slow part is writing and the plugin's round-trips, not reading.

**What we did not test:** a real design file, rather than generated ones, and connected libraries. The read test above covered a small library only.

### S-3: placing a component from another page

**What we tested:** a component with variants was made on Page 2. The check placed an instance of it on Page 1 at 200, 200, then removed everything it created.

- The variant set (container `E2E-s3-set`) placed correctly.
- The instance is on the page the agent asked for, not the page the component lives on.

**What it means:** `place-component` can use components from any page in the same file, variants included. Drawer can use it instead of `clone-shape` once the instructions are fixed (draft SRS-23, FR-1.7).

**What we did not test:** an agent calling `place-component` itself. The check calls the same plugin code the tool uses, but not through a model.

### S-1: reading skills saved in a connected library

**What we tested:** two steps, one in each file.
1. In the library file (E2E-S1-Library), the check saved a skill: `skill.f-e2e-persist`, with a 34-character value. It used the same save handler the agents use.
2. In the consuming file (New File 2, connected to the library), the check listed the skills of its connected libraries, after a reload.

**Result:** the consuming file saw `skill.f-e2e-persist` with its 34 characters. Reading is read-only, so nothing was changed in the library.

**What it means:** a skill saved in a shared library file can be read from a file that connects to it. Project search can use connected libraries for skills.

**What we did not test:**
- an agent reading or saving skills itself, with a model running. The check runs the same plugin code, so the access should match, but that is an inference, not a test.
- saving skills through the Skills screen in the UI. That screen needs a model key set up, which this build doesn't have.

**Note on what the tests show:** the S-1 result is about the plugin's permissions. It doesn't depend on the model.

### Test files left behind

- New File 2 has an extra page, "Page 2".
- E2E-S1-Library has the `skill.f-e2e-persist` marker, plus a few empty probe keys from earlier runs.

### How to run the checks again

The checks are in the E2E harness, behind the `e2e` build mode (`npm run build:e2e`, then `npm run preview:e2e`). The buttons are:
- **Run research (S-3, 2000 components)** for speed and S-3
- **Run library read (S-1)** and **Write persist probe (S-1, this file)** for S-1

The S-1 read needs a library connected to the file being checked (Assets, Libraries).

## Risks

- **False warnings** on intentional one-offs could lead people to turn rules off.
- **Missed matches** are possible when names and notes are poor.
- **Slow searches** on large files could make agents, and users, wait.
- **Overlap with SRS-23**, which is still a draft and covers the design system page, notes and project skills.

## Open decisions

| Decision | Recommendation |
|---|---|
| Should atomic design be the default? | No. Make it optional and follow the project's existing structure |
| Start with one file or shared libraries? | One file first, then connected libraries |
| One SRS or two? | Two: Project search, then Using the design system correctly |
| Where does "when to use" text live? | In the component's note, with project rules in a skill |
| Can Lint link exact color matches by itself? | Start with warnings only, then review |

## Next steps

1. Confirm the open decisions.
2. ~~Run the speed test.~~ Done (see [Test results](#test-results)). Speed on a real file and on connected libraries is still untested.
3. Write the **Project search** SRS with its formal test. Drafted as SRS-23 (`.gluecharm/docs/srs/srs-23.md`), with `specs/quint/srs23_project_search.qnt`. The model should check that:
   - agents never get outdated results
   - partial searches always say they are partial
   - no agent sees another agent's skills
4. Build Project search in this order: shared tools for skills, components, colors, typography and tokens; connected libraries; screens and layers; comments and notes.
5. Write the **Using the design system correctly** SRS. S-3 is done, so this no longer waits on it.

## Sources

- The design conversation of 23 and 24 December 2026
- A review of the idea by the Fable model, with its main code claims checked afterwards
- The code and documents referenced above, including draft SRS-23 (`.gluecharm/docs/srs/srs-23.md`)
- The definitions of design systems and atomic design are general knowledge. No web research was done
