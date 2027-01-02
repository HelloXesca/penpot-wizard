# SRS-39: Texts that lost the link to their library style

**Document ID:** SRS-39
**Title:** Find and repair texts whose text style was linked to the open file instead of the library
**Version:** 0.3 (results of the spike, §4.1; decisions and criteria follow from them)
**Status:** For review. New texts get a right link: FR-1.2 is built and was tried in Penpot. The spike (FR-4) is done: a wrong link can be repaired, but the plugin cannot find such texts by itself. So FR-2, FR-3 and FR-5 are **not built**, and the product owner decides if they ever are (D-1, D-2). The formal model passes (§7)
**Last updated:** 2027-01-02
**Repository:** plugin `penpot-wizard`
**Depends on:** SRS-10 (FR-3.6, FR-8.2), SRS-25 (health rules), SRS-26 (R-2, `use-text-style`), SRS-37 (rules for evidence)

## 1. The case

**How to trigger it.** A file uses a connected library with text styles. An agent of the released plugin makes or changes a text with one of those styles (`create-text` or `modify-text` with a style). The text looks right. Penpot has saved the style as one of the open file, where there is no such style.

**Harm.** When the library changes the style and the user takes the update, these texts stay as they were. Penpot's notice about the update goes away, so the user believes that everything is up to date. Nothing is lost, but the design drifts from its library and nobody says so.

**Evidence, 1 January 2027, in real Penpot.** `shape.applyTypography` saved the wrong link 4 of 4 times. After an update of the library those texts did not follow, and the notice was gone. With `applyToText` of the style the link was right, 1 of 1.

**Which texts**

| Made by | Link |
|---|---|
| `create-text`, `modify-text` with a style of a connected library, in the released version (code since 19 December 2026) | Wrong |
| The fix **Use <style>** (SRS-26) in `develop`, before commit `a0f706c`. Not released | Wrong |
| `apply-typography` | Right, read in the code: it always used `applyToText` |
| A style of the open file itself | Right: the file is the right one |
| New texts after `a0f706c` (comes into `develop` with the branch `feat/develop-fix-now`) | Right |
| **A script that calls `applyTypography` itself, on a text or a part of one** | Right since FR-1.2: the guard of scripts sends the call through the style. Tried in Penpot, 3 of 3. Before that: wrong |

**Cause.** Proven for whole texts: what Penpot saves for `shape.applyTypography`. Also proven for a part of a text (2 of 2, §4.1).

**Why a new SRS.** SRS-10 FR-3.6 and SRS-26 FR-5.2 say how a style is put on a text. That fault was inside their scope and is repaired by `a0f706c`. No SRS says what happens to texts that already have a wrong link, and none speaks of scripts that call Penpot directly.

## 2. What is possible

| Way | What it can tell | State |
|---|---|---|
| The text, as a plugin sees it | Font, size and so on. Not which style it uses (SRS-26, facts about Penpot). A fill does show its library colour | Known: **no** |
| Penpot's own check, `validate()` | Its description names "dangling references", which a wrong link is. Not tried on such a file. Our rule H-10 would hide such an error, because it keeps only those about components and variants | **No** (spike): 0 errors |
| The health rules (SRS-25) | They check components, names, tokens and contrast. None looks at texts | Known: no |
| R-2 of SRS-26, "text close to a library style" | After an update of the library, a text that stayed behind can differ a little, and then R-2 offers **Use <style>**, which links it right. It misses larger changes and says nothing while the values are equal, on purpose: a right text looks the same | Known: a part, by luck |
| The whole file, exported by the plugin | Holds each layer as data (SRS-27). Whether the link of a text is in it was not looked at. The export failed on Penpot 2.20.1 (SRS-10 FR-8.2, S-7) | **No** (spike): it still fails on 2.20.2 |
| The file that the user downloads from Penpot and gives to the plugin | The same data, without the export that failed | **Yes** (spike): it shows the link of every text. It is the only way, and it needs the user |
| Penpot's **Design** panel, one text at a time | A right text shows the name of its style. A wrong one looks like a text without a style. A half-wrong one shows the box of the style with an empty name | For the user's eyes only; the plugin cannot read it (spike) |
| Penpot's server | Shows the link; that is how the fault was proven. The plugin has no access, and asking for the user's login is out of scope | **No** |
| Saved conversations in this browser | Which texts an agent gave a style. Only in the browser where it happened, and only while the conversation exists | Possible, incomplete. Not recommended |

**Repair works** (spike): the style's `applyToText` saves the right link. How to know which texts is the part that stays unsolved without a file from the user.

## 3. What the user must see

- That texts of an earlier version can have this fault, in plain words, and what to do.
- If the spike finds a way to read the links: which texts are concerned, with their style and library, and one button to link them again.
- If not: an honest sentence that the plugin cannot see it, and an easy way to put a style on chosen texts again.
- Never "all texts are fine" when not everything was read.

## 4. Requirements

### FR-1: No new wrong links

- **FR-1.1** Every way of the plugin that puts a style on a text saves the library of that style.
- **FR-1.2** A script that calls `applyTypography` on a text or a part of one, with a style of a connected library, gets the right link. If that cannot be done, the call is refused and the error names `api.applyTypography`.

### FR-2: Find them

Not built. The only way is a file that the user downloads (§4.1). Waits for D-1.

- **FR-2.1** A text is reported only when its data show the fault: its style is said to be in the open file, is not there, and is in a connected library. A text that only looks like a style is never reported.
- **FR-2.2** The report says how much of the file was read. "None found" appears only when everything was read.
- **FR-2.3** If the style is in no connected library, or in more than one, the text is listed without a button, with the reason.
- **FR-2.4** The file's data stay in the browser. They go to no model and to no server of ours.

### FR-3: Repair them

Not built, as it needs FR-2. Waits for D-1.

- **FR-3.1** Only after a click of the user. Nothing is repaired when the plugin opens or by an agent on its own.
- **FR-3.2** A text that changed after it was read is left alone and named.
- **FR-3.3** A text whose values equal the style of today is linked again without a change of its look. If its look would change, because the library was updated or somebody changed the text by hand, the user sees old and new values and chooses. These are not chosen from the start.
- **FR-3.4** "Repaired" is said only for texts whose link was read again and is right. If it cannot be read again at once, the message says "linked again, not checked yet".
- **FR-3.5** One click is one undo step. The limits are those of `use-text-style` (100 texts).

### FR-4: The spike

- **FR-4.1** In a test file with right, wrong and mixed links it answers: (a) does `validate()` report a wrong link, and with which code; (b) does the export of the plugin work in today's Penpot; (c) does the file of (b), or the one the user downloads, hold the link of each text and of parts of a text, with the same ids as the open file; (d) does `applyToText` repair a text, and a part of one, so that it follows the next update of the library; (e) is `applyTypography` on a part of a text also wrong.
- **FR-4.2** It says which way needs the least from the user. The order to try: (a), then the plugin's export, then the user's download. The result is written here.

### FR-5: If the links cannot be read

Not built. Waits for D-2.

- **FR-5.1** The user selects texts or boards, chooses a style of a library, and links them again under the rules of FR-3.1 to FR-3.3 and FR-3.5. The message of FR-3.4 is then always "linked again, not checked".
- **FR-5.2** The plugin does not guess which texts are concerned. It can show the texts that have exactly the values of a style, and says that right ones are among them.

### FR-6: Tell the users

- **FR-6.1** The notes of the release with `a0f706c` say: texts that an agent gave a style of a connected library before may not follow changes of that library, and how to put the style on again. Until FR-3 or FR-5 is built that is: ask an agent to apply the style to the selected texts.

## 4.1 Results of the spike

Part 6.27, 2 January 2027, real Penpot 2.20.2, no model, $0. The test file had right texts, 3 wrong ones and 2 half-wrong ones (only a part of the text has the wrong link).

| Question (FR-4.1) | Answer | Tries |
|---|---|---|
| (a) Does `validate()` report a wrong link? | **No.** 0 errors with all five in the file | 3 of 3 |
| (b) Does the export of the plugin work? | **No.** `currentFile.export` fails with "No matching clause", for `penpot` and for `zip` | 13 tries, none worked |
| (c) Does the file that the user downloads hold the links? | **Yes.** The `.penpot` file shows all 12 texts with `typographyRefId` and `typographyRefFile`. Whether the ids of the texts are those of the open file is not recorded | 1 of 1 |
| (d) Does `applyToText` repair a text? | **Yes.** The link is right, box and size stay the same, one undo takes it back. The link of a part is repaired too | 3 of 3 |
| (d) Does the text then follow the library? | **Yes.** Right and repaired texts follow a change of the library, wrong ones do not | 3 of 3 |
| (e) Is the raw `applyTypography` on a part also wrong? | **Yes** | 2 of 2 |

**Also seen**

- **The repair takes away changes made by hand.** A text with the size 40 went back to the 28 of its style (3 of 3). This is the case of FR-3.3.
- **New links are right.** `applyTypography` in a script of an agent, which now goes through the style, 3 of 3. `applyToTextRange` on a part, 3 of 3.
- **Later changes keep a right link,** each with one exact undo, 3 of 3 each: new words by a tool and by a script, the size of a whole text and of a part, `replace-color`, a clone, and a component with its copy. `flatten` makes a path of the text, so the link ends there; one undo brings back the text and its link.

**Conclusion.** A wrong link can be repaired exactly, but the plugin cannot find such texts by itself. Only a file that the user downloads shows them. New texts get right links since the repairs in `develop`. So no repair part follows by itself: whether to build a check of a downloaded file is a decision for the product owner (D-1).

**FR-4.2, the way that needs the least from the user:** the first two of the order do not work, so only the download is left.

## 5. Decisions

| ID | Question | Recommendation | State |
|---|---|---|---|
| D-1 | Build a check of a file that the user downloads and gives to the plugin (FR-2, FR-3)? It is the only way to find these texts | **Leave it for now.** It costs the user a download and us a part of its own, for texts of older versions only: no new ones are made. Build it only if users ask | **Open, for the product owner** |
| D-2 | Until then: build FR-5, or only tell the users (FR-6)? | Only FR-6. An agent can already repair a text that the user points at, by applying the style again. It must say that changes made by hand go back to the style | **Open, for the product owner** |
| D-3 | If `validate()` reports it: where does it show? | Falls away: it does not report it | Closed by the spike |
| D-4 | May a text whose look changes be chosen from the start? | No. The plugin cannot know if somebody changed it on purpose, and the repair does take such a change away (§4.1) | Open, only if D-1 is yes |
| D-5 | How many users have this? It needs a connected library with text styles | Not known. Our usage data must not hold names of files or libraries, so it is not counted | Open |

## 6. Acceptance criteria

- **AC-1** Unit tests: every way of the plugin that puts a style on a text, and a script with `applyTypography` on a text and on a part, with a style of a connected library: the library's id is saved, or the script is refused. In Penpot without a model, 5 of 5, read in the file's data. Covers FR-1. **Unit tests pass** (`deletions.test.js` for scripts). **In Penpot partly:** scripts and parts of a text were right, 3 of 3 each (§4.1); 5 of 5 was not run.
- **AC-2** The answers (a) to (e) of the spike are written here, with the version of Penpot and the number of tries. Covers FR-4. **Met,** 2 January 2027 (§4.1), except whether the ids in the downloaded file are those of the open one.
- **AC-3** *(only if D-1 is yes, as AC-4 and AC-5)* Unit tests on data with right, wrong and mixed links, equal texts without a style, a style that is gone and one that is in two libraries; and a read that is cut off. Covers FR-2.
- **AC-4** Unit tests: no write without a click; a text edited after the read; a text whose look would change, chosen and not chosen; a write that Penpot ignores. Covers FR-3.1 to FR-3.4.
- **AC-5 (in Penpot, no model)** First: the ids of the texts in a downloaded file are those of the open file. Then a file with 20 wrong texts made by the released code: all are found and repaired, one undo brings them back, and after a new change in the library the repaired ones follow, 5 of 5. Covers FR-2, FR-3.
- **AC-6** If FR-5 is built: in Penpot, chosen texts are linked again and follow the next change, 5 of 5, and no text says "checked". Covers FR-5.
- **AC-7** The release notes hold the sentence of FR-6.1, and a person followed its steps once in Penpot. Covers FR-6.
- **AC-8 (formal)** The commands of §7 pass. Covers the requirements in its table.

## 7. Formal verification

**`specs/quint/srs39_style_links.qnt`:** three texts without a style, with a wrong or a right link; a read that can be cut off; a user who edits, clicks and chooses; an agent that puts on styles; updates of the library; and writes that Penpot ignores.

| Requirement | Invariant | Says | Broken by (guard off) |
|---|---|---|---|
| FR-1.1, FR-1.2 | `no_new_wrong` | The plugin makes no new wrong link | `G_NEW` |
| FR-2.1 | `only_wrong_links` | Only texts with a wrong link are reported | `G_ONLY` |
| FR-2.2 | `no_empty_promise` | "None found" was said only after everything was read | `G_COMPLETE` |
| FR-3.1 | `user_asked` | No repair without a click | `G_CLICK` |
| FR-3.2 | `edits_kept` | A text that changed after the read is not written | `G_FRESH` |
| FR-3.3 | `look_kept` | A look changes only when the user chose it | `G_LOOK` |
| FR-3.4 | `repaired_is_right` | What is called repaired has the right link | `G_READBACK` |

**Commands**

- `npm run test:formal:srs39` (part of `npm run test:all`): typecheck and `all_inv`, 20,000 random traces of 30 steps.
- `npm run test:formal:srs39:mutants`: each of the 7 guards off must break its invariant, and 4 witnesses must be reached (two texts repaired at once; a text whose look changes, repaired because it was ticked; "not complete"; "none found").

**Result, 1 January 2027, Quint 0.33.0:** no violation found (seed `0xe40b13e41f1b784`). Mutants: 0 problems, 7 of 7 broke their invariant and 4 of 4 witnesses were reached (seed `0x37`). A bounded random check is evidence, not proof. It shows that the rules fit together, not that the links can be read: the spike answered that.

**Run again after the spike, 2 January 2027, Quint 0.33.0, same commands and bounds** (20,000 random traces of 30 steps): no violation found (seed `0xfdee8535016dd51`). Mutants: 0 problems, 7 of 7 and 4 of 4 witnesses (seed `0x37`).

**What it covers after the spike:** `no_new_wrong` is about what is built (FR-1). The other six invariants are about finding and repairing (FR-2, FR-3), which is not built; they hold for it if D-1 is yes. The model did not change: a read there can be any file, also a downloaded one.

**Not covered by the model:** what Penpot saves and shows, and so every answer of §4.1 (FR-1, FR-4: AC-1, AC-2); styles that are gone or in two libraries, and parts of a text (FR-2.3: AC-3); where the data go (FR-2.4: review); undo and limits (FR-3.5: AC-5); "not checked yet" (FR-3.4: AC-4); the way without links (FR-5: AC-6); the notes (FR-6: AC-7).

## 8. Order of work

1. **Stop new ones** (FR-1.2): **built,** 1 January 2027. The guard of scripts sends `applyTypography` on a text or a part of one to `applyToText` or `applyToTextRange` of the style (`deletions.test.js`). Right in Penpot, 3 of 3 (§4.1).
2. **Spike** (FR-4, part 6.27): **done,** 2 January 2027.
3. **Release note** (FR-6.1): with the next release. Draft below.
4. **Find and repair** (FR-2, FR-3): only if the product owner says yes to D-1. It would then be a part of its own.

**Release note, draft (FR-6.1), for the release with `a0f706c`:** "Texts that an agent gave a style of a connected library before this version may not follow changes of that library. Select them and ask an agent to apply the style again. Changes you made to them by hand, such as another size, go back to the style."
