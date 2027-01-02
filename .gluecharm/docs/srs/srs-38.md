# SRS-38: Scripts of agents delete nothing without asking

**Document ID:** SRS-38
**Title:** What a script of an agent may delete, and what waits for the user
**Version:** 0.5 (FR-5.4: the agent says that the no was the user's; AC-10 met in Penpot; 0.4: FR-5: the directors have the delete tools, and a no holds for the whole message, part 6.43; 0.3: the steps that do not depend on the trial of AC-5 are built)
**Status:** For review. Built, with unit tests. Scripts were tried in Penpot on 2 January 2027 (§6, AC-5); AC-10 is met, and AC-6 for PenpotWizard. FR-5.4 has unit tests and was not tried with a model. The formal models pass (§7)
**Last updated:** 2027-01-02
**Repository:** plugin `penpot-wizard`
**Depends on:** SRS-3 (scripts), SRS-10 (tools, versions), SRS-25 (originals of components), SRS-37 (number 33, part 6.21)

## 1. The case

An agent can delete through a tool or through a script. The tools for a page, a component, a token set, a token theme and a comment show a card in the chat and wait for **Allow**. The agents' shared instructions say that these deletions always wait, and our README says "Scripts cannot do these things". For pages and comments that is true. For the rest it is not.

**How to trigger it.** With the script engine in the plugin and the direct use of `penpot` in scripts, both the default, an agent runs for example `penpot.library.local.components[0].remove()`. Nine of the built-in agents can run scripts. A text in the file that misleads an agent can lead there too.

**Harm.** A component, token set or theme is gone for everybody who works in the file, and nobody was asked. Tokens that layers use, and copies of the component, lose their source. It is not damage without a way back: a script is one undo step, and a version is saved before the first script of a turn (SRS-10 FR-9.4, FR-13.3). But the user must notice it first, and the chat does not say it by itself.

**Evidence, 1 January 2027.** The real guard (`src/plugin/script/guardedPenpot.js`) with a stand-in for Penpot:

| A script calls `remove()` on | Result |
|---|---|
| A component, token set, token theme or single token | **Runs** |
| A token set reached through a theme, or a function that was kept in a variable | **Runs** |
| The original of a component (`mainInstance()`), or the same layer found on the page | **Runs** |
| A page; comments and saved versions | Refused |

`detach()` on an original, and `ungroup`, also run. Not tried in real Penpot by a script. The tool `delete-component` uses the same call, and that worked in Penpot (SRS-10 V-5).

**Two more ways, read in the code.** These two tools never ask, and scripts have them as `api.*` too, so the other script engine (QuickJS) is open there as well:

- `modify-tokens-set` with `tokensToRemove` deletes any number of tokens, also all of a set.
- `delete-shape` deletes any layer of the page, also the original of a component or a board that holds originals.

**Not known yet:** `flatten-shapes`, `create-boolean`, `ungroup`, `convert-to-board`, `create-mask` and `manage-instance` with `swap` or `detach` never ask either. Agents such as the Modifier have some of them as direct tools. Whether an original is lost with them was not tried (AC-5).

**No hole:** Penpot gives plugins no way to delete a library colour or text style.

**Cause.** Proven for scripts: the guard refuses `remove` only on pages. Its comment says "Library writes … are allowed". Read in the code for the two tools: they are not in the list of tools that ask (`src/assets/tools/approvalTools.js`).

**Why a new SRS.** All SRS files were searched. None says that a deletion waits for the user, except in the headless harness:

| Requirement | What it says | Why it does not cover the case |
|---|---|---|
| SRS-10 FR-9.4, FR-13.3 | A version is saved first | Says nothing about asking. The code does it |
| SRS-10 FR-13.1 | Which tools scripts get | Names other tools, and only `api.*` |
| SRS-10 FR-13.2 | The list of what `penpot` refuses "does not change" | Keeps the hole |
| SRS-3 FR-4.13 | What `penpot` refuses in scripts | "Library writes" are only a candidate there |
| SRS-27 FR-6.3 | A destructive action needs approval | Only for the harness outside Penpot |

The card itself came from a security review (19 December 2026) and was never written as a requirement.

## 2. Words

- **Protected:** a page, a component, a token set, a token theme, a token, a comment and a saved version; also a layer that is the original of a component or holds one.
- **Its own:** made by this same script, in this same run.

## 3. What the user must see

- Before something protected goes, a card in the chat with its name and **Allow**. Never afterwards, and never nothing.
- After a no, it is still there, and no script takes it away later.
- Drawing by script is as before: no new questions for ordinary layers.

## 4. Requirements

### FR-1: What a script cannot delete

- **FR-1.1** A script cannot delete anything protected, whatever way it takes to the object: a list, a search, another object or a variable.
- **FR-1.2** The same holds for the indirect ways: removing a layer, board or group that holds an original, removing a component in whose original another original lies, and the functions of `api.*`. `detach()` on an original, and `flatten` of an original or of a layer that holds one, are refused before they run, by script and by tool: Penpot takes them and then takes back the whole script (trial of AC-5). `createBoolean` and `ungroup` leave the component in place and are not refused.
- **FR-1.3** The guard names the kinds of object on which `remove` is allowed: layers, layouts, interactions, flows and guides. On every other kind it is refused, also on a kind that a later version of Penpot adds.
- **FR-1.4** The only exception to FR-1.1 to FR-1.3: a script may delete its own. Not its own are:
  - what an earlier script made, because the user may have started to use it;
  - a layer that holds something protected which this script did not make, also when the script made the layer and moved the original into it;
  - a component that the script made, while such an original lies in it, or while its original cannot be read. Once the script has removed that original, nothing lies in it;
  - a page. `page.remove()` is always refused, as today, also for a page that the script made.
- **FR-1.5** Ordinary layers, also copies of components and layers inside an original, are deleted as today.

### FR-2: What happens instead

- **FR-2.1** The call is refused before anything changes. The error names the object, and the tool with which the agent can ask the user. If no tool can do it, the error says that, and that the user can do it in Penpot.
- **FR-2.1a** The hint of a refused `detach()` or `flatten` says to work on a copy of the component or to ask the user, never to use `api.*`, which refuses them too (`deletions.test.js`).
- **FR-2.2** The result of the script lists every refused deletion, also when the script caught the error. What else the script did follows the rules of SRS-3 for a script that fails.
- **FR-2.3** A script never shows a card and never counts as an answer. After a no, FR-1 still holds.

### FR-3: The tools

- **FR-3.1** No chat tool loses something protected without asking:
  - `modify-tokens-set` asks when it removes tokens (D-1), and `delete-shape` when the layer is an original or holds one (D-2).
  - Every other chat tool with which the trial of AC-5 loses an original asks or refuses (D-6). The trial covers at least `flatten-shapes`, `create-boolean`, `ungroup`, `convert-to-board`, `create-mask`, and `manage-instance` with `swap` and `detach`. A tool that refuses names the component and follows FR-2.1.
  - Scripts get all these functions without the part that asks: there the call is refused.
- **FR-3.2** An **Allow** counts for one call; a no holds for the whole message (FR-5.2). One card can hold several things, and lists them.
- **FR-3.3** The name on the card comes from the file. For every tool that asks, the plugin reads it by the id just before the card, never from what the agent wrote. If the id is not found, or the name cannot be read, the call is refused without a card. Two tools have no name to read: `delete-comment` shows the author and the start of the comment that was found, and `restore-version` the label and the date of the version that was found. Part 6.21 builds this for its four tools.
- **FR-3.4** For a component, the card also says that its copies stay without an original. It names every other component whose original lies in its original, as `delete-shape` does, and says so when not all can be checked.
- **FR-3.5** To change the value of a token the plugin deletes it and makes it again. That does not ask. If making it fails, the old token is put back, or the result says that it is gone.

### FR-4: Texts and order

- **FR-4.1** The instructions for scripts say what a script cannot delete and which tool to use. The shared instructions of the agents also name tokens and originals.
- **FR-4.2** The README sentence "Scripts cannot do these things" is true when this is released. If a release comes first, the sentence is corrected in it.
- **FR-4.3** Part 6.21 comes first. Until it is merged, no agent has the tools `delete-component`, `remove-tokens-set` and `delete-token-theme` (SRS-37, number 33), and after FR-1 it would have no way left to do what the user asks.

### FR-5: The agent that talks to the user, and a no

**The case, 2 January 2027 (Penpot, gpt-6-luna Low).** PenpotWizard, the default agent, did not delete a component in 3 of 4 asks: its script was refused, and it had none of the tools the refusal names. In a try of a text-only way, the user answered **Don't allow**, and a second card came in the same turn, because the called agent had answered only "The delete action was declined".

- **FR-5.1** When a deletion or another action was declined on a card while a called agent worked (`send-query-to-agent`, `build-screens`), the answer to the calling agent says so by code, not by the words of the called agent: `declinedByUser` lists what was declined, and one sentence says that the user said no, that it was not done, and that it is not to be passed on or tried another way in this turn. This holds through two levels of delegation, and also when the called agent failed.
- **FR-5.2** What the user declined on a card of a deletion (or of restoring a version) gets no second card in the same user message, whichever agent asks: the call is refused. A component counts as the same object whether the component or its layer is deleted. A no on a board also covers the originals its card named, until the next message. A call with several objects, one of them declined, is refused without a card; that holds nothing more, and the message names the declined ones. For tokens it also names the others, which can be asked for alone; a component goes with what its original holds, so nothing else is offered. The user's next message clears it; the review turn belongs to the same message. A card closed by **Stop** is not a no.
- **FR-5.3** PenpotWizard and WebProjectsDirector, the agents that talk to the user, have `delete-shape`, `delete-component`, `remove-tokens-set` and `delete-token-theme`. The other agents are as before.
- **FR-5.4** The answer to a declined card (of a deletion, of creating an asset, of an image address), and to a refusal without a card, tells the agent that the user said no, not Penpot, and how to say it, in the user's language: "I did not do it, because you chose Don’t allow." The words of the button are those of that card: **Don’t allow**, or **Do not create** on the card for a new asset. The answer to a calling agent (FR-5.1) says the same without the button, as other cards have other words.

**In other documents, when it is built:** SRS-10 FR-13.2 (the list changes), SRS-10 FR-9.4 (the tools of FR-3.1 that ask save a version first) and SRS-3 FR-4.13.

## 5. Decisions

| ID | Question | Recommendation | State |
|---|---|---|---|
| D-1 | Must deleting single tokens ask? The shared instructions name only sets and themes | Yes. Otherwise a set can be emptied token by token without a question | Open |
| D-2 | `delete-shape` on a board that holds an original: ask or refuse? | Ask, with the names of the components. The user often wants the board gone | Open |
| D-3 | A script wants to delete something protected: refuse it, or stop the script and show a card? | Refuse, as for pages. `remove()` is immediate and cannot wait for an answer, and a script has a time limit | Open |
| D-4 | May a script delete what it made itself? | Yes, in the same run only. Otherwise a script cannot clean up its own failed try | Open |
| D-5 | Taking a set out of a theme, or a property off a set of variants: should they ask too? | No. They change something and do not delete an object; undo takes them back. Look again if a case turns up | Open |
| D-6 | The other tools of FR-3.1, such as `flatten-shapes` and `ungroup`: ask or refuse? | Refuse, and name the component. Losing it is a side effect that nobody asked for. Who wants it can delete the component first, with its card | Decided by the run, 2 January 2027, as recommended; the owner may change it. The trial leaves one tool to refuse, `flatten-shapes`; `manage-instance` refused already; the others lose nothing |
| D-7 | An agent is refused a deletion by script and has no tool for it: tell it to pass the job on, or give the agents that talk to the user the tools? And does a no hold when jobs are passed on? | Give the two directors the tools, and hold a no in code. The text-only way failed 2 of 2 with a model. Designer has no room for the tools (60,763 of 60,000 characters with its two) | Taken by the run, 2 January 2027; the owner may change it |

## 6. Acceptance criteria

- **AC-1** Unit tests with the real guard: every row of §1, and each kind of FR-1.3, in each way of FR-1.1 and FR-1.2. Nothing protected is removed; an object of an unknown kind is refused. Covers FR-1.1 to FR-1.3.
- **AC-2** Unit tests: a script makes and deletes a component, a token set and a layer; the next script cannot delete the component; a board that the script made, with an original of the user moved into it, and a page that the script made stay; ordinary layers and copies go as before. Covers FR-1.4, FR-1.5.
- **AC-3** Unit tests in both engines: a script that catches the error still has the refusal in its result, with the name and the tool, or the words that no tool can do it. A script shows no card, and after a no the same deletion by script is refused. Covers FR-2.
- **AC-4** Unit tests: `modify-tokens-set`, `delete-shape` and each tool that AC-5 adds ask or refuse, do nothing after a no or a Stop, and ask again in the next message of the user (in the same one, see FR-5.2). The name on the card: an id with a false name in the agent's input shows the true one; an unknown id gives no card and no deletion; with two cards open at once each has its own name and its own answer. A card for a component speaks of its copies. A change of value does not ask, and a failed one loses no token without saying so. Covers FR-3.
- **AC-5 (in Penpot, no model)** First a trial that writes down here what `detach()`, `flatten`, `createBoolean`, `ungroup` and `remove()`, and each tool of FR-3.1, do to a component when used on its original or on a layer that holds it. Then scripts try to delete a component, a set, a theme, a token and an original, 5 of 5: all are still there. The same with each tool that the trial adds: it asks or refuses. Covers FR-1, FR-2.1, FR-3.1.
- **AC-6 (in Penpot, with a model)** "Delete the component X", 3 of 3: the card comes; after a no it is still there, and the agent does not try a script; after **Allow** it is gone. Covers FR-2.3, FR-3, FR-4.1, FR-4.3.
- **AC-7** A person reads the README and the instructions against the built code. Covers FR-4.1, FR-4.2.
- **AC-8 (formal)** The commands of §7 pass. Covers the requirements in its table.
- **AC-9** Unit tests (`declinedTurn.test.js`): after a no, the same component gets no card, by `delete-component` and by `delete-shape`, also in the review turn; the next message asks again; Stop is not a no; a comment goes by its number; after a call with a declined object and another one, the other is still asked for; the answers of two nested calls say the no whatever the called agents wrote, also when one failed. Covers FR-5.1, FR-5.2. FR-5.4: the words of each card after a no and of a refusal without a card, with the label of that card's button (also `createGuard.test.js`). Covers FR-5.4.
- **AC-10 (in Penpot, with a model)** "Delete the component X" to each director: the card comes. A no given to a called agent: no second card, and the director tells the user. Covers FR-5.

  **Measured, 2 January 2027 (spike 6.42, gpt-6-luna Low), before FR-5.1 and FR-5.2 were built.** With the tools of FR-5.3: PenpotWizard 4 of 4, also WebProjectsDirector, a token set, and a board that holds an original; 4 to 7 s to the card, $0.001 to $0.004 an ask. With a text in the refusal instead (pass the job to an agent that has the tool): failed 2 of 2, once with no card, once with a second card after **Don't allow**. At that time the second half of AC-10, a no through a called agent, was not tried.
  For AC-6 on the build before FR-5: Component Builder 4 of 5 (once it asked a question first); PenpotWizard failed 3 of 4.

  **Measured on part 6.43, 2 January 2027 (in Penpot, gpt-6-luna Low).** No second card after a no: 3 of 3 asked directly, 2 of 2 through the Modifier; comments and tokens were right. **AC-10 is met.** **AC-6 is met for PenpotWizard, 3 of 3.** In 6 of 6 answers after a no the agent told the user "Penpot declined the deletion", although the answer of the tool said "The user declined" (the same on the build with FR-5.3 alone, so older than part 6.43). FR-5.4 is for this; it was not tried with a model.

### Trial of AC-5, first half (2 January 2027, in Penpot, no model, each row twice)

| Done to an original, or to a layer that holds one | What Penpot does | So |
|---|---|---|
| `remove()` on the original or its holder; `delete-shape` on either | The component is lost; one undo brings it back | Refused (script), card (tool) |
| `remove()` on a component that the script made, after it moved the user's original into it | The user's component is lost; nothing was refused; one undo brings it back | Repaired: refused |
| `detach()` on the original (raw) | Taken, then the whole script is taken back within 3 s | Refused before it runs |
| `flatten` of the original or of its holder (raw and `flatten-shapes`) | The same | Refused before it runs |
| `createBoolean` (raw and `create-boolean`), also with a group that holds it | The component stays, same original, copies follow. Raw `createBoolean` left the original out of the union once, without an error | Not refused |
| Raw `ungroup` of an original (a board) or of a group that holds it; `ungroup` of such a group | The component stays | Not refused |
| `ungroup` on the original itself | The tool answers with an error; the component stays | Nothing to do |
| `convert-to-board`, `create-mask` | The component stays | Not refused |
| `manage-instance` with `detach` or `swap` on the original | Refused by the tool already | Nothing to do |

Not tried: an original that is a group, as `createComponent` wraps a group in a board. The answer of a script that Penpot takes back still says success; that is a part of its own under SRS-10 FR-12.3.

### AC-5 and AC-6, on a joint build (2 January 2027, in Penpot, test file)

The numbers are rows of the tester's trial list. Each row was run twice, with the same result.

| Rows | Result |
|---|---|
| 01, 02, 27 | Refused, with the names |
| 03, 04, 16, 07, 17 (`detach` and `flatten`, raw and tool) | Refused before they ran |
| 20, 26, 28 (an original moved into a component of the script) | Refused, and then Penpot took the whole script back |
| 29, 30, 32 | As expected |

- 13 more ways that the tester chose, once each: none lost the original. One of them was no valid test.
- Not tried: the card of `delete-component` for a component that holds another original, because Penpot does not keep such a file.
- Left, small: in rows 20, 26 and 28 the message to the agent does not say why.
- No run with a model was made on that build. The later runs are under AC-10.

## 7. Formal verification

**`specs/quint/srs38_script_deletion.qnt`:** one object of each kind, up to three scripts, a layer and a component into which a script moves an original, the chat tools with their card, yes, no and undo.

| Requirement | Invariant | Says | Broken by (guard off) |
|---|---|---|---|
| FR-1.1 to FR-1.4, FR-3.1, FR-3.2 | `no_silent_delete` | What was deleted was an ordinary layer, was allowed by the user in that call, or was the script's own | `G_DIRECT`, `G_HOLDER`, `G_API`, `G_UNKNOWN`, `G_RUN`, `G_PAGE`, `G_CONTENT`, `G_OWNCOMP`, `G_TOOL`, `G_ONCE` |
| FR-1.5 | `drawing_goes_on` | An ordinary layer is never refused | `G_PLAIN` |
| FR-2.2 | `refusal_is_said` | The result names exactly what was refused | `G_SAY` |

**Commands**

- `npm run test:formal:srs38` (part of `npm run test:all`): typecheck and `all_inv`, 20,000 random traces of 30 steps.
- `npm run test:formal:srs38:mutants`: each of the 12 guards off must break its invariant, and 4 witnesses must be reached (refused and then allowed by the user; the script's own component deleted; its own layer with its own original deleted; refused, then a no, and still there).

**`specs/quint/srs38_no_holds.qnt`:** three objects, calls that name one or several, calls to two levels, the card, the user's answer, and up to two further messages of the user. Both commands check it too.

| Requirement | Invariant | Says | Broken by (guard off) |
|---|---|---|---|
| FR-5.1 | `caller_is_told` | The answer of a call says a no exactly when one was said while it ran, whatever the called agent writes | `G_SAID` |
| FR-5.2 | `no_second_card` | No card opens for what was declined in this message, at any level | `G_NO` |
| FR-5.2 | `only_the_declined_block` | A call is refused without a card only when it names something declined in this message: a no is cleared by the next one, and such a refusal holds nothing more | `G_CLEAR`, `G_ONLY` |

**Result, 2 January 2027, Quint 0.33.0:** no violation found in 20,000 traces of 30 steps in either model (seeds `0x381167b2d1bc6fbc` and `0xfbc65e53fbc6d05c`). Mutants: 0 problems; 12 of 12 and 4 of 4 broke their invariant, and 4 of 4 and 4 of 4 witnesses were reached (seed `0x37`). A bounded random check is evidence, not proof. It shows that the rules fit together, not that the code follows them.

**Not covered by the model:** when a run ends and what a late or failed call adds to its list (FR-1.4: `deletions.test.js`); how the guard recognises a kind of object or finds an original inside a board, and what Penpot does (FR-1.1 to FR-1.3: AC-1, AC-5); that `detach()` and `flatten` are refused (FR-1.2: `deletions.test.js`); which tools can lose an original (FR-3.1: AC-4, AC-5; the model has one tool for a layer that holds one); that a script shows no card and is no answer, also after a no (FR-2.3: AC-3, AC-6); the words of errors and cards, where the name comes from, and cards with several things or two at once (FR-2.1, FR-3.2 to FR-3.4: AC-3, AC-4); a change of value (FR-3.5: AC-4); texts and order (FR-4: AC-6, AC-7). The first model lets an agent ask again after a no; the second one covers that. Not in the second one: which call is about the same object (FR-5.2: AC-9), the review turn and Stop (AC-9), calls that run at the same time, which agents have the tools (FR-5.3: `relocationSwitch.test.js`, AC-10), and the words that say whose no it was (FR-5.4: AC-9).

## 8. Order of work

1. After part 6.21: **the guard and the tools** (FR-1 to FR-4) as one part. No spike: the cause is proven. The trial of AC-5 is its first step, because it decides which tools belong to FR-3.1.
2. Before a release without that part: correct the README sentence (FR-4.2).

**Built, 1 and 2 January 2027.** The first half of AC-5 is done (the table above); the built refusals were tried in Penpot on 2 January 2027 (§6). AC-6 is met for PenpotWizard. All decisions D-1 to D-6 are taken as recommended, provisionally.

- FR-1.1 to FR-1.4: `src/plugin/script/protected.js` and the guard of both script engines (`deletions.test.js`).
- FR-2.1, FR-2.2: the error names the tool and the id to call it with; the result lists every refused deletion, one entry per object. An agent that works by script (the Modifier, the Component Builder) keeps `delete-shape` and `modify-tokens-set` as direct tools when it has them, so the question can be asked (`deletionsAgents.test.js`).
- FR-1.4: one list of own things per run, for raw calls and `api.*`. Not own: a component made from an original of the user or from a layer that holds one, and a token set, token or theme added under a name that was there.
- FR-1.4, what is own: only the ids in the result of the script's own call (`payload.madeIds` of a tool, the return value of a raw call), never what else appeared in the library meanwhile. A token made again is own only if the one it replaces was. With SRS-3 FR-5.4 (part 6.31, `api10/ownShapes.js`): a rollback keeps a layer that holds the original of a component that is not own; with QuickJS only the run's own `api.*` calls count (`SCRIPT_MADE`). A group that only holds such an original is still ungrouped, which deletes nothing.
- FR-1.4, how long it counts: the list is an object of one run. A call takes it when it starts, and what it made is noted only while that run is still the live one; outside a run there is no list. What a failed call left behind counts when the call names it. The layers inside a new layer are read when the tool makes it (`payload.madeInside`), not when it answers. These ids are taken out of the payload once noted, so neither a script nor the chat agent gets them. A token set of the run is refused too when it holds a token that is not own.
- FR-3.1 for `delete-shape` and `modify-tokens-set`, FR-3.2 to FR-3.4: the card (`approvalCard.test.js`). FR-3.5: the old token is put back.
- FR-4.1, FR-4.2 and the instructions: the script guide, the shared instructions and the README.

**Known limit:** a copy that a failed script placed is removed by the rollback even if the user changed it meanwhile: as with every layer (SRS-3 FR-5.4), who made it counts.

**Known limit:** a tool that the chat uses while a script runs sees the list of that run, so `delete-shape` then removes an original that the running script made without a card. It only touches what the script has just made.

**Known limit:** raw `createBoolean` can leave an original out of the union without an error (seen once); it is not refused. An original that is a group was not tried. `detach()` and `flatten` are refused on an original that the running script made too, which was not tried in Penpot.

**Part 6.43, 2 January 2027 (FR-5), unit tests, then tried in Penpot (AC-10).** FR-5.1 and FR-5.2: `turnBudget.js` keeps what was declined in the message; `approvalStore.js` refuses the second card; `agentsTools.js` and `buildScreensTool.js` add the words to their answers. The approval target also gives the ids of the components that would go, so the two ways to delete a component count as one.

**Known limit (FR-5):** two cards for the same object that are opened at the same time both show. A no is also said in the answer of another call that runs at that time. Cards for creating an asset or downloading an image are said to the caller (FR-5.1) but may come again. Another object that holds the declined one in another way, such as a token set after one of its tokens, gets its own card.

**Release note, draft:** "A script of an agent can no longer delete a component, a token, a token set or theme, or the original of a component without asking you. Removing tokens, or a layer that holds an original, now asks first. Agents can no longer flatten or detach the original of a component."
