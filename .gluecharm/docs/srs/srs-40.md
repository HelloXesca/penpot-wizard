# SRS-40: A text that an agent changes still fits its box

**Document ID:** SRS-40
**Title:** What happens to the box of a text when an agent changes its size, font or words
**Version:** 0.1
**Status:** For review. Nothing of it is built. The formal model passes (§6)
**Last updated:** 2027-01-01
**Repository:** plugin `penpot-wizard`
**Depends on:** SRS-3 (scripts), SRS-5 (checks after drawing), SRS-10 (tools), SRS-15 and SRS-17 (page check, rule Q-6), SRS-34 (fast edits)

## 1. The case

**How to trigger it.** Select a text whose box grows with its words, and ask "Make this text bigger." The agent runs one script: `s.fontSize = "28"; s.resize(s.width, 34)`.

**What happens.** In Penpot `resize` turns the growing box into a fixed one. Here it gets the width of the smaller letters. The words wrap, and the second line hangs out of the box. The agent answers "Increased … from 20 px to 28 px and adjusted its text box height to 34 px".

**Harm.** The text is wrong and can lie over what is below it. The user is told that all is well. The box also stays fixed: it no longer follows when somebody changes the words later. One undo takes it back.

**Evidence, 1 January 2027, in real Penpot with a model:** 2 of 2 on the same text (size 20 to 28, box 119 x 34 px): the same script and the same answer twice; the wrapped text was seen in one picture. In both turns the script was the last thing the agent did: no check and no picture followed.

**Cause.** Proven by the log: the agent's own `resize`. Read in the code:

- The short guide for scripts (`src/codeMode/prompt.js`) names `resize` and the three kinds of box, but not that one changes the other.
- `modify-text` can do the same: with a height and no width it calls `resize` with the old width, after it has set everything else (`setParamsToShape`). Not tried.

**Why a new SRS.** All SRS files were searched. Seeing the fault is covered; preventing it and telling the agent or the user is not:

| Requirement | What it says | What it leaves open |
|---|---|---|
| SRS-17 FR-7.1 (rule Q-6) | The page check reports a fixed text whose lines do not fit. Our test has this very case, and the finding is shown to the user by default | Only reports |
| SRS-15 FR-21.1 | The agent gets such findings with the result of `check-layout` | Only if it calls it. It did not |
| SRS-15 FR-21.4, SRS-20 FR-5.3 | A second round after the turn | Off by default, because it costs one more answer (SRS-15 D-12) |
| SRS-5 FR-5.2 | The Modifier checks after changes of size | The Penpot Wizard made this change itself and has no such step. SRS-5 leaves a text that overflows its own box to the picture |
| SRS-10 | `modify-text` and its text styles | Says nothing about how the box grows |
| SRS-34 FR-10, FR-11 | Edits by code do not add a warning | Only the tool `adjust` and fast edits. With a text style the request goes to the agent |
| SRS-3 | What scripts may do and return | Says nothing about the design that results |

## 2. What the user must see

- "Make this text bigger" gives a bigger text in one piece, in a box that still grows as before.
- A box that was fixed by the user stays as it is, unless the user asks for a change.
- If a text does not fit at the end, the chat says which one. Never only "done".

## 3. Requirements

### FR-1: Tools

- **FR-1.1** When `modify-text` changes the font, size, weight, spacing or words of a text with a growing box, the box grows with it, and grows in the same way afterwards.
- **FR-1.2** A width or height in the same call does not make a growing box fixed. With a width, the box keeps that width and grows in height. A height is not used, and the result says so. Only `growType: "fixed"` in the call makes it fixed.
- **FR-1.3** The plugin never resizes a fixed box by itself. If the words no longer fit, FR-2 applies.

### FR-2: The result tells the agent

- **FR-2.1** After a script, `modify-text`, `modify-text-range` or `apply-typography`, the result names each text that the call changed and whose words do not fit its own box, by how much, and what to do. "Fits" is that of SRS-17 FR-7.1.
- **FR-2.2** The result of a script also names a text whose growing box it made fixed, also when the words still fit. If that was the intention, the agent leaves it.
- **FR-2.3** It is measured after Penpot has laid out the text again, in the wait that exists already. At most 50 texts per call; if there are more, the result says so. No model is called for it, and it does not depend on the switches of the page check.
- **FR-2.4** A text that could not be measured is not called right. The result says "not measured".

### FR-3: The agent and the user

- **FR-3.1** The guide for scripts says: change the size or the words of a text and leave its box alone; `resize` makes it fixed; to keep it growing, set `growType` again after it.
- **FR-3.2** If a text that the agent changed in this turn does not fit at the end, the chat adds one line with its name, whatever the agent wrote. Texts that the user changed meanwhile are not meant.

## 4. Decisions

| ID | Question | Recommendation | State |
|---|---|---|---|
| D-1 | Should the plugin repair the box after a script by itself? | No, only say it. A script may want a fixed box, for example for a centred title, and the plugin cannot know. The agent can repair it in the same turn | Open |
| D-2 | `modify-text` with a width and a growing box: keep the width, or refuse? | Keep the width and let the height grow (FR-1.2). The words then always fit | Open |
| D-3 | Switch on "End of turn" for rule Q-6 instead? | No. It costs one more answer and comes after "done". FR-2 tells the agent while it works | Open |
| D-4 | A line in the chat (FR-3.2), or nothing because Page check shows it? | The line. The user who reads "done" has no reason to open Page check | Open |

## 5. Acceptance criteria

- **AC-1** Unit tests of `modify-text` with each kind of box: size, font and words alone; with a width, with a height, with both, and with `growType: "fixed"`. Covers FR-1.
- **AC-2** Unit tests in both script engines: the script of §1 gives a result that names the text and the pixels; a script that sets `growType` again gives none; a fixed box that still fits gives none; 51 texts; a text without a measure. Covers FR-2.
- **AC-3** Unit tests on the real turn code: a text that does not fit at the end gives the line, one that was repaired in the turn does not, and one that the user changed does not. Covers FR-3.2.
- **AC-4** A test that the guide for scripts holds the sentence, and that the size limits of the agents' requests still hold. Covers FR-3.1.
- **AC-5 (in Penpot, no model)** First, written down here: what `growType` is after `resize`, whether setting it again brings back one line, and how long the measuring takes with 1 and 50 texts. Then AC-1 on a real text, 5 of 5. Covers FR-1, FR-2.3.
- **AC-6 (in Penpot, with a model)** "Make this text bigger." on a growing text with a text style, and "Change the words to …" with longer words, 3 of 3 each: one piece, still growing, one undo takes it back. The same on a fixed box that gets too small: the agent repairs it or the chat names it. Covers FR-1 to FR-3.
- **AC-7 (formal)** The commands of §6 pass. Covers the requirements in its table.

## 6. Formal verification

**`specs/quint/srs40_text_box.qnt`:** one text with a box that grows in width, grows in height or is fixed; three sizes; turns in which a tool or a script changes the size and may set the box; words that wrap.

| Requirement | Invariant | Says | Broken by (guard off) |
|---|---|---|---|
| FR-1.1, FR-1.2 | `tool_keeps_growing` | After `modify-text` a growing box still grows and the words fit | `G_TOOL` |
| FR-1.3 | `fixed_is_left` | The plugin did not resize a fixed box by itself | `G_FIXED` |
| FR-2.1, FR-2.2 | `is_named` | After each call, a text that does not fit, or stopped growing in this turn, is named | `G_NOTE`, `G_LOST` |
| FR-3.2 | `user_knows` | A text that the agent changed and that does not fit at the end of the turn is said to the user | `G_LINE` |

**Commands**

- `npm run test:formal:srs40` (part of `npm run test:all`): typecheck and `all_inv`, 20,000 random traces of 30 steps.
- `npm run test:formal:srs40:mutants`: each of the 5 guards off must break its invariant, and 3 witnesses must be reached (the case of §1; a text that was named and then repaired; one that is left at the end).

**Result, 1 January 2027, Quint 0.33.0:** no violation found (seed `0x5c2f2b067c60a964`). Mutants: 0 problems, 5 of 5 broke their invariant and 3 of 3 witnesses were reached (seed `0x37`). A bounded random check is evidence, not proof. It shows that the rules fit together, not that the code or Penpot follows them.

**Not covered by the model:** real widths of letters, and what Penpot does with `resize` (AC-5); `growType: "fixed"` asked for in a tool call (FR-1.2: AC-1); several texts, the limit, the wait and a text that cannot be measured (FR-2.3, FR-2.4: AC-2, AC-5); the guide (FR-3.1: AC-4); changes by the user during a turn (FR-3.2: AC-3); whether the agent repairs what it is told (AC-6).

## 7. Order of work

One part, no spike: the cause is proven. The trial of AC-5 comes first. FR-3.1 and FR-1 are a few lines and already prevent the case as it was seen; FR-2 and FR-3.2 catch the rest.
