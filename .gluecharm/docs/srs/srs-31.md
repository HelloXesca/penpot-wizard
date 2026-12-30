# SRS-31: Colour swatches in chat messages

**Document ID:** SRS-31
**Title:** Show the actual colour next to each hex code in an assistant message
**Version:** 0.2
**Status:** Implemented on branch `feature/srs-31-colour-swatches` (§11). The manual check in Penpot (AC-31.9) passed 2026-12-30. Decisions D-1 to D-5 approved by the product owner on 2026-12-29 (§8)
**Last updated:** 2026-12-29
**Repository:** plugin `penpot-wizard`
**Related:** SRS-18 (Mermaid diagrams), which changed the same component

## 1. Purpose

When an agent proposes palettes, the chat shows only hex codes:

> Warm Gel: #FFB3C7, #FFD59A, #FFF3D6, #BFE7FF, #6B6B6B
> Candy Volume: #FF7AD9, #8A7CFF, #6BE3FF, #FFE58F, #1F1F1F
> Soft Clay: #EAC7B2, #F5E8D8, #C7D3C2, #A7C4E0, #3B3B3B

Nobody can choose between these by reading them. With this SRS, a small square filled with the colour appears before each code, so the palettes can be compared in the chat.

## 2. State before this SRS

- Assistant messages render through `src/components/Chat/ChatMessages/SafeMarkdown.jsx` (`react-markdown` 10 with `remark-gfm`). It has no handling of colours: a hex code is plain text, or `<code>` when the agent puts it in backticks.
- A message being streamed renders in `StreamingMessageView.jsx`, which passes `streaming`. When it ends, it renders without that flag. SRS-18 already uses this to draw diagrams only in final messages.
- `SkillReview.jsx` uses the same component for the preview of a skill.
- User messages are shown as plain text, not Markdown.

## 3. Scope

**In scope:** hex codes in the text of assistant messages, including lists, tables, headings, bold text and inline code. The skill preview gets the same behaviour, because it shares the component.

**Out of scope:**

- Fenced code blocks and link texts (D-2).
- Other notations, such as `rgb()`, `hsl()`, colour names and gradients (D-4).
- User messages, and tool call details.
- Actions on a swatch: copying it, applying it to the selection or saving it as a library colour.
- Changes to agent prompts. The agents keep writing hex codes as they do now.

## 4. Definitions

- **Hex code.** `#` followed by 3, 4, 6 or 8 hex digits, in upper or lower case. With 4 or 8 digits, the last part is the opacity.
- **Swatch.** The small square filled with the colour of a hex code.
- **Final message.** A message that is not streaming.

## 5. Functional requirements

### FR-31.1: Which codes get a swatch

- **FR-31.1.1** In a final assistant message, every hex code gets a swatch. A `#` with any other number of digits does not.
- **FR-31.1.2** The code must stand on its own. There is no swatch when the character before `#` is an ASCII letter or digit, `_`, `#`, `&` or `/`, or when the character after the digits is an ASCII letter or digit, `_` or `-`. So `page#abc` and `#add-button` get none.
- **FR-31.1.3** In normal text, a code made only of the digits 0 to 9 gets a swatch only if it has 6 digits. `#123` is more likely an issue number than a colour. In inline code this limit does not apply, so `` `#333` `` gets a swatch.
- **FR-31.1.4** Fenced code blocks and link texts stay exactly as they are now.

### FR-31.2: What the swatch shows

- **FR-31.2.1** The swatch stands directly before its hex code and has that exact colour. The two never break onto separate lines.
- **FR-31.2.2** The hex code stays visible. The text of the message does not change, so selecting and copying it gives the same result as before.
- **FR-31.2.3** Each code gets its own swatch, also when the same colour appears more than once.

### FR-31.3: Appearance

- **FR-31.3.1** The swatch is a square of about 12 px with slightly rounded corners, aligned with the text. It does not change the line height.
- **FR-31.3.2** It has a thin border, so that a colour close to the bubble's background, such as `#FFF3D6` on light or `#1F1F1F` on dark, still shows as a square in both Penpot themes.
- **FR-31.3.3** A colour with opacity is drawn over a small checkerboard.

### FR-31.4: Streaming

- **FR-31.4.1** While a message streams, it renders as it does now. The swatches appear when it ends. Otherwise `#FFB3C7` would show a wrong colour for a moment, when only `#FFB` has arrived (D-3).

## 6. Non-functional requirements

- **NFR-31.1 (accessibility)** The swatch is decorative: screen readers skip it and read the hex code. It cannot take keyboard focus.
- **NFR-31.2 (security)** Only `#` plus the matched hex digits reaches the swatch's style. No other text from the message does. Raw HTML in messages is still not rendered.
- **NFR-31.3 (size)** No new package. The production bundle grows by less than 2 KB gzip.
- **NFR-31.4 (speed)** Finding the codes in a 20,000-character message with 200 hex codes takes less than 10 ms on a development machine.

## 7. Constraints and risks

- **R-1** Some words are valid hex codes, such as `#add` or `#facade`. Written as a hashtag, they get a swatch. This is rare in design conversations, and the text itself stays correct.
- **R-2** A three-digit colour made only of digits, such as `#333`, gets no swatch in normal text (FR-31.1.3).
- **R-3** `SafeMarkdown` also holds the link guard, the image rule and the Mermaid blocks. Their existing tests must pass unchanged.

## 8. Decisions (approved 2026-12-29)

| ID | Question | Decision |
|---|---|---|
| D-1 | Swatch before the code, or the code itself on a coloured background? | Swatch before the code. Text on a coloured background needs a contrast fix for every colour |
| D-2 | Swatches inside fenced code blocks? | No. Those blocks are for copying code. If agents often put palettes there, change this later |
| D-3 | Swatches while the message streams? | No, only when it ends. This is the same rule as for diagrams (SRS-18) |
| D-4 | Also `rgb()` and `hsl()`? | Not now. Penpot and the agents work with hex codes |
| D-5 | `#333` in normal text? | No swatch, because `#123` is usually an issue number. The cost is R-2 |

## 9. Acceptance criteria

- **AC-31.1** The message in §1 shows 15 swatches, each before its code and in the right colour.
- **AC-31.2** `#fff`, `#f0a8`, `#000000` and `#FFB3C780` get a swatch, also next to brackets, commas and full stops, and inside bold text, lists, table cells and inline code.
- **AC-31.3** These get none: `#123`, `#12345678`, `#4021`, `#FFB3C`, `#FFB3C7A`, `#ggg`, `#add-button`, `page#abc`, a code in a fenced block and a code in a link text.
- **AC-31.4** The text content of the rendered message is the same with and without swatches.
- **AC-31.5** A streaming message has no swatches. The same message has them once it ends.
- **AC-31.6** The swatch is hidden from screen readers and cannot take focus.
- **AC-31.7** For a message that tries to add CSS or HTML after a hex code, such as `#FFB3C7;background:url(https://evil.example)`, the swatch's style holds only the colour, and nothing is loaded.
- **AC-31.8** The existing tests for links, images, tables and Mermaid blocks pass unchanged.
- **AC-31.9** In Penpot, in both themes, the swatches of §1 are easy to see and `#FFF3D6` and `#1F1F1F` have a visible edge (manual check). **Pass** (2026-12-30, build 17:23:20Z of `c9e1867`, Luna): 15 swatches of 12 x 12 px in 3 answers; both themes looked at on one answer.
- **AC-31.10** `package.json` has no new dependency, and the build and the timing meet NFR-31.3 and NFR-31.4.
- **AC-31.11** `cd specs/lean/srs31 && lake build` passes.

## 10. Formal verification

Model: [`specs/lean/srs31/Srs31/Swatch.lean`](../../../specs/lean/srs31/Srs31/Swatch.lean) (Lean 4). Choosing the swatches is a pure function of the text, so Lean fits better than a state machine. The model turns a text into its original characters plus swatches.

### 10.1 Requirements covered

| Requirement | Theorem or example | What it states |
|---|---|---|
| FR-31.2.2, AC-31.4 | `text_preserved` | For every text, removing the swatches gives back the original text |
| FR-31.1.1, FR-31.2.1, NFR-31.2 | `swatch_sound` | Every swatch holds only hex digits, 3, 4, 6 or 8 of them, and stands directly before that same code |
| FR-31.1.4 | `block_untouched`, `link_untouched` | Fenced blocks and link texts never change |
| FR-31.4.1, AC-31.5 | `streaming_untouched` | A streaming text never changes |
| AC-31.1 | Example with the message of §1 | Exactly the 15 expected swatches, in order |
| FR-31.1.1 to FR-31.1.3, AC-31.2, AC-31.3 | Six more examples | The listed codes get a swatch, or get none |

### 10.2 Not covered (not formalized)

- FR-31.3, AC-31.9 and the line-break part of FR-31.2.1: visual, checked in Penpot.
- NFR-31.1, NFR-31.3, NFR-31.4, AC-31.6 and AC-31.10: checked by tests, the build and a timing.
- Markdown parsing, and how the browser draws the colour. The model starts from a text and its place (normal text, inline code, fenced block or link).
- FR-31.1.2 and FR-31.1.3 are checked by examples only, not for every text.
- FR-31.2.3 has no theorem. It follows from how the model is built, because each `#` is judged separately.
- The JavaScript itself. The model checks the rules, and the tests for AC-31.1 to AC-31.8 check the code.

### 10.3 Checks (2026-12-29, from the repo root)

```
cd specs/lean/srs31 && lake build
```

Result: build completed successfully, with no `sorry` and no added axioms (Lean 4.37.1). The theorems are proofs for texts of any length, so they have no bounds. The examples check only the texts they list.

To show that the model can fail, nine rules were broken one at a time in a scratch copy: code length, character before, character after, digits only, hex digits only, fenced block, link, streaming, and text unchanged. All nine copies failed to build.

## 11. Implementation (2026-12-29)

### 11.1 Files

| File | Change |
|---|---|
| `src/utils/hexColours.js` | New. `findHexColours` finds the codes, with the same rules as the Lean model |
| `src/utils/rehypeColourSwatches.js` | New. `rehype` plugin that adds the swatches and skips `pre` and `a` |
| `src/components/Chat/ChatMessages/SafeMarkdown.jsx` | Uses the plugin when `streaming` is false. The component overrides did not change |
| `src/components/Chat/ChatMessages/SafeMarkdown.module.css` | Styles for the swatch and for keeping it on the same line as its code |
| `package.json` | `test:formal:srs31`, also added to `test:formal`. No new dependency |
| `src/utils/__tests__/hexColours.test.js` | New. The examples of the Lean model, and the timing |
| `src/components/Chat/ChatMessages/__tests__/SafeMarkdown.swatches.test.jsx` | New. AC-31.1 to AC-31.7 through the real component |

### 11.2 Choices the requirements left open

- **Bold, italics and strikethrough.** The characters before and after a code are read across the edges of these styles, because that is the text the reader sees. So `**#FFB**3C7` gets no swatch. Inline code is judged on its own, as in the model.
- **Every `pre` is skipped**, so an indented code block gets no swatches either.
- **A link directly after a code** counts as a boundary, so `#abc[def](https://example.com)` gets a swatch for `#abc`.
- The swatch is 12 px everywhere, also in headings.

### 11.3 Results

Run from the repo root with Node 26 (the version in `.nvmrc`) and Quint 0.33.0.

| Check | Command | Result |
|---|---|---|
| Everything | `npm run test:all` | Exit 0. 238 test files; 4269 tests passed, 73 expected failures, 10 skipped. Lint, build, traceability, README and all formal checks passed |
| Formal model (AC-31.11) | `npm run test:formal:srs31` | Build completed successfully |
| Bundle size (NFR-31.3) | `npm run build` here and on the base commit `d2e522c`, then the gzip size of all JS and CSS files | +693 bytes (limit 2 KB) |
| Speed (NFR-31.4) | `findHexColours` 200 times on 20,000 characters with 200 codes | Median 0.02 ms, slowest 0.38 ms (limit 10 ms). This is the search only, not the rendering |
| Rules against the model | 1,000,000 random texts, compared with a separate JavaScript copy of the Lean rules, written by the reviewer | No differences. This is evidence, not proof |

**In Chrome, outside Penpot.** The real message component, with the app's styles and a 340 px wide panel, in both themes: 23 of 23 expected swatches, 12 px each, none separated from its code. List items and table cells kept their height, and selecting the text gave the same result as without swatches. `#FFF3D6` and `#1F1F1F` had a visible edge, and the checkerboard showed for `#FFB3C780` and `#f0a8`. Swatches take some width, so a long line can wrap earlier.

**Inside Penpot (AC-31.9):** passed 2026-12-30.

**Test runs.** Some tests that this change does not touch are sensitive to the environment:

- With Node 23.7, four sandbox and plugin tests fail, on the base commit too. They pass with Node 26.
- When the machine is busy, `thumbnailQueue.test.js` can pass its 5 s limit (it takes about 2.3 s alone, on the base commit too). `Skills.test.jsx` failed once, and `MermaidDiagram.test.jsx` failed now and then, also on the base commit. Four full runs failed, in this way or because of the test setup, before the run above passed.
