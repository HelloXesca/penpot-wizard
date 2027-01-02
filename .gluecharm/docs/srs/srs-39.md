# SRS-39: Texts that lost the link to their library style

**Document ID:** SRS-39
**Title:** Find and repair texts whose text style was linked to the open file instead of the library
**Version:** 0.2 (after review: two invariants and a witness of the model)
**Status:** For review. Only FR-1.2 is built, with unit tests; it is not yet tried in Penpot. A spike comes first for the rest (FR-4). The formal model passes (§7)
**Last updated:** 2027-01-01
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
| **A script that calls `applyTypography` itself, on a text or a part of one** | **Still wrong after `a0f706c`.** Read in the code: the guard of scripts passes the call on. Not tried |

**Cause.** Proven for whole texts: what Penpot saves for `shape.applyTypography`. Assumed: the same for a part of a text.

**Why a new SRS.** SRS-10 FR-3.6 and SRS-26 FR-5.2 say how a style is put on a text. That fault was inside their scope and is repaired by `a0f706c`. No SRS says what happens to texts that already have a wrong link, and none speaks of scripts that call Penpot directly.

## 2. What is possible

| Way | What it can tell | State |
|---|---|---|
| The text, as a plugin sees it | Font, size and so on. Not which style it uses (SRS-26, facts about Penpot). A fill does show its library colour | Known: **no** |
| Penpot's own check, `validate()` | Its description names "dangling references", which a wrong link is. Not tried on such a file. Our rule H-10 would hide such an error, because it keeps only those about components and variants | **Spike** |
| The health rules (SRS-25) | They check components, names, tokens and contrast. None looks at texts | Known: no |
| R-2 of SRS-26, "text close to a library style" | After an update of the library, a text that stayed behind can differ a little, and then R-2 offers **Use <style>**, which links it right. It misses larger changes and says nothing while the values are equal, on purpose: a right text looks the same | Known: a part, by luck |
| The whole file, exported by the plugin | Holds each layer as data (SRS-27). Whether the link of a text is in it was not looked at. The export failed on Penpot 2.20.1 (SRS-10 FR-8.2, S-7) | **Spike** |
| The file that the user downloads from Penpot and gives to the plugin | The same data, without the export that failed | **Spike** |
| Penpot's server | Shows the link; that is how the fault was proven. The plugin has no access, and asking for the user's login is out of scope | **No** |
| Saved conversations in this browser | Which texts an agent gave a style. Only in the browser where it happened, and only while the conversation exists | Possible, incomplete. Not recommended |

**Repair is possible in every case:** the style's `applyToText` saves the right link. The open question is only how to know which texts.

## 3. What the user must see

- That texts of an earlier version can have this fault, in plain words, and what to do.
- If the spike finds a way to read the links: which texts are concerned, with their style and library, and one button to link them again.
- If not: an honest sentence that the plugin cannot see it, and an easy way to put a style on chosen texts again.
- Never "all texts are fine" when not everything was read.

## 4. Requirements

### FR-1: No new wrong links

- **FR-1.1** Every way of the plugin that puts a style on a text saves the library of that style.
- **FR-1.2** A script that calls `applyTypography` on a text or a part of one, with a style of a connected library, gets the right link. If that cannot be done, the call is refused and the error names `api.applyTypography`.

### FR-2: Find them (if the spike of FR-4 finds a way)

- **FR-2.1** A text is reported only when its data show the fault: its style is said to be in the open file, is not there, and is in a connected library. A text that only looks like a style is never reported.
- **FR-2.2** The report says how much of the file was read. "None found" appears only when everything was read.
- **FR-2.3** If the style is in no connected library, or in more than one, the text is listed without a button, with the reason.
- **FR-2.4** The file's data stay in the browser. They go to no model and to no server of ours.

### FR-3: Repair them

- **FR-3.1** Only after a click of the user. Nothing is repaired when the plugin opens or by an agent on its own.
- **FR-3.2** A text that changed after it was read is left alone and named.
- **FR-3.3** A text whose values equal the style of today is linked again without a change of its look. If its look would change, because the library was updated or somebody changed the text by hand, the user sees old and new values and chooses. These are not chosen from the start.
- **FR-3.4** "Repaired" is said only for texts whose link was read again and is right. If it cannot be read again at once, the message says "linked again, not checked yet".
- **FR-3.5** One click is one undo step. The limits are those of `use-text-style` (100 texts).

### FR-4: The spike

- **FR-4.1** In a test file with right, wrong and mixed links it answers: (a) does `validate()` report a wrong link, and with which code; (b) does the export of the plugin work in today's Penpot; (c) does the file of (b), or the one the user downloads, hold the link of each text and of parts of a text, with the same ids as the open file; (d) does `applyToText` repair a text, and a part of one, so that it follows the next update of the library; (e) is `applyTypography` on a part of a text also wrong.
- **FR-4.2** It says which way needs the least from the user. The order to try: (a), then the plugin's export, then the user's download. The result is written here.

### FR-5: If the links cannot be read

- **FR-5.1** The user selects texts or boards, chooses a style of a library, and links them again under the rules of FR-3.1 to FR-3.3 and FR-3.5. The message of FR-3.4 is then always "linked again, not checked".
- **FR-5.2** The plugin does not guess which texts are concerned. It can show the texts that have exactly the values of a style, and says that right ones are among them.

### FR-6: Tell the users

- **FR-6.1** The notes of the release with `a0f706c` say: texts that an agent gave a style of a connected library before may not follow changes of that library, and how to put the style on again. Until FR-3 or FR-5 is built that is: ask an agent to apply the style to the selected texts.

## 5. Decisions

| ID | Question | Recommendation | State |
|---|---|---|---|
| D-1 | Is a file that the user downloads and gives to the plugin acceptable, if nothing else works? | Yes, as a one-time check for those who ask, not as a step for everybody | Open |
| D-2 | If the links cannot be read: build FR-5, or only tell the users (FR-6)? | Only FR-6 at first. FR-5 if users meet the fault: an agent can do the same today | Open |
| D-3 | If `validate()` reports it: where does it show? | As a health finding of its own, not under H-10, whose text is about components | Open |
| D-4 | May a text whose look changes be chosen from the start? | No. The plugin cannot know if somebody changed it on purpose | Open |
| D-5 | How many users have this? It needs a connected library with text styles | Not known. Our usage data must not hold names of files or libraries, so it is not counted | Open |

## 6. Acceptance criteria

- **AC-1** Unit tests: every way of the plugin that puts a style on a text, and a script with `applyTypography` on a text and on a part, with a style of a connected library: the library's id is saved, or the script is refused. In Penpot without a model, 5 of 5, read in the file's data. Covers FR-1.
- **AC-2** The answers (a) to (e) of the spike are written here, with the version of Penpot and the number of tries. Covers FR-4.
- **AC-3** Unit tests on data with right, wrong and mixed links, equal texts without a style, a style that is gone and one that is in two libraries; and a read that is cut off. Covers FR-2.
- **AC-4** Unit tests: no write without a click; a text edited after the read; a text whose look would change, chosen and not chosen; a write that Penpot ignores. Covers FR-3.1 to FR-3.4.
- **AC-5 (in Penpot, no model)** A file with 20 wrong texts made by the released code: all are found and repaired, one undo brings them back, and after a new change in the library the repaired ones follow, 5 of 5. Covers FR-2, FR-3.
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

**Result, 1 January 2027, Quint 0.33.0:** no violation found (seed `0xe40b13e41f1b784`). Mutants: 0 problems, 7 of 7 broke their invariant and 4 of 4 witnesses were reached (seed `0x37`). A bounded random check is evidence, not proof. It shows that the rules fit together, not that the links can be read: that is the question of the spike.

**Not covered by the model:** what Penpot saves and shows (FR-1, FR-4: AC-1, AC-2); styles that are gone or in two libraries, and parts of a text (FR-2.3: AC-3); where the data go (FR-2.4: review); undo and limits (FR-3.5: AC-5); "not checked yet" (FR-3.4: AC-4); the way without links (FR-5: AC-6); the notes (FR-6: AC-7).

## 8. Order of work

1. **Stop new ones** (FR-1.2) and the release note (FR-6.1): a small part, with or right after `a0f706c`. Before the next release. *(1 January 2027: FR-1.2 is built: the guard of scripts sends `applyTypography` on a text or a part of one to `applyToText` or `applyToTextRange` of the style, `deletions.test.js`. Whether the link of a part is then right in Penpot is (d) and (e) of FR-4.1.)*

**Release note, draft (FR-6.1), for the release with `a0f706c`:** "Texts that an agent gave a style of a connected library before this version may not follow changes of that library. Select them and ask an agent to apply the style again."
2. **Spike** (FR-4).
3. **Find and repair** (FR-2, FR-3) if the spike finds a way. If not, D-2 decides.
