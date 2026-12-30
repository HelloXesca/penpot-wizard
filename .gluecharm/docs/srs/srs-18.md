# SRS-18: Mermaid diagrams in chat bubbles

**Document ID:** SRS-18
**Title:** Draw a ```` ```mermaid ```` code block in an assistant message as a diagram, loaded only when needed, safely, and with the source kept available
**Version:** 0.2 (implemented 2026-12-20)
**Status:** Implemented, reviewed (four-role pattern), merged to `main` (`5f59eac`). D-1 to D-6 implemented as proposed (to confirm, product owner). Formal model checked (§10). V-1 to V-3 passed in Penpot 2026-12-30 (§8.1)
**Last updated:** 2026-12-20

### Changes from version 0.1 (implementation)
- Installed `mermaid` 13.0.0 (a rewrite: core draws SVG text labels, never touches the document, throws `MermaidError` on bad input, refuses `securityLevel` in diagram directives) and `dompurify` 3.5.1. FR-18.4.3, FR-18.4.5, R-3 and R-5 updated to these facts.
- FR-18.3.2 and AC-18.4: `initialize` runs again when the theme changes (D-5).
- FR-18.4.5 (D-6): no links or remote loads in the SVG; the review found CSS escapes and `image-set` passed the first version of the filter, so such attribute values are now dropped and `<style>` is forbidden.
- FR-18.8.2: Mermaid 13 sets `width="100%"` and an inline `max-width`, which shrank wide diagrams; the root SVG now gets its `viewBox` size so wide diagrams scroll.

---

## 1. Purpose

Agents often explain a plan, a flow or a component tree with a Mermaid diagram. The chat shows a ```` ```mermaid ```` block as plain code, which is hard to read in a 320 px panel. With this SRS, a complete Mermaid block in an assistant message is drawn as a diagram in the bubble. Everything else in the message renders exactly as before.

## 2. Current state (before this SRS)

- Assistant messages render through `SafeMarkdown` (`src/components/Chat/ChatMessages/SafeMarkdown.jsx`): `react-markdown` 10 with `remark-gfm` (tables, added in `ec2e215`), custom `img` (SRS-8 FR-8.6), `a` (PYA VULN-013 link guard) and `table` components. Raw HTML is not rendered.
- A fenced block becomes `<pre><code class="language-mermaid">…</code></pre>`, styled by `.messageContent pre` in `ChatMessages.module.css`.
- The message being streamed renders in `StreamingMessageView.jsx` (`message.isStreaming` is true while chunks arrive). When the stream ends, the message moves into `MessageHistory.jsx` (memoized) and the streaming view goes away. Both call `<SafeMarkdown>{message.content}</SafeMarkdown>`.
- The UI runs in Penpot's plugin iframe (a normal browser document with a DOM). Its production CSP limits `connect-src` (vite.config.js, PYA VULN-012); scripts and styles are not restricted. A failed dynamic `import()` is cached for the life of the iframe (penpot-plugin-api skill, rule 5).
- Theme: `$penpotTheme` (`src/stores/penpotStore.js`) is `'light'` or `'dark'`; colours come from the Penpot plugin-styles tokens (`--background-*`, `--foreground-*`, `--accent-*`).

## 3. Scope

### 3.1 In scope
- Fenced code blocks whose info string's first word is `mermaid` (case-insensitive), in assistant messages.
- Lazy loading of the `mermaid` package, its security settings, sanitising of its output.
- Streaming gate, failure fallback, cleanup, theme, sizing and accessibility of the diagram.

### 3.2 Out of scope
- GFM and other Markdown changes (done separately in `ec2e215`).
- User messages (shown as plain text today; not Markdown).
- Exporting a diagram to the Penpot canvas, zoom and pan, copying the SVG.
- Other diagram languages (PlantUML, Graphviz).

## 4. Definitions

| Term | Meaning |
|---|---|
| Mermaid block | A fenced code block whose language (first word of the info string) is `mermaid` |
| Final message | A message not streaming: any message in `MessageHistory`, or a streaming-view message with `isStreaming` false |
| Render | One call of `mermaid.render(id, source)` for one block |
| Fallback | The block's source shown as the normal code block, plus a one-line error |

## 5. Functional requirements

### FR-18.1: Which blocks become diagrams
- **FR-18.1.1** A Mermaid block in a final assistant message renders as a diagram (`MermaidDiagram` component).
- **FR-18.1.2** Every other code block (other language, no language, inline code) renders exactly as before: same elements, classes and text.
- **FR-18.1.3** The change to `SafeMarkdown.jsx` is limited to a `code`/`pre` handler that hands Mermaid blocks to `MermaidDiagram` and leaves the rest to react-markdown's default; the diagram logic lives in `MermaidDiagram.jsx` with its own `MermaidDiagram.module.css` and tests.

### FR-18.2: Source and the "Show source" disclosure
- **FR-18.2.1** Under a drawn diagram, a `<details>` element with the summary "Show source" holds the source as a normal code block (keyboard and screen-reader accessible without extra code).
- **FR-18.2.2** The source passed to Mermaid is the block's text with the trailing newline removed; nothing else is changed.

### FR-18.3: Lazy loading
- **FR-18.3.1** The `mermaid` package is loaded with a dynamic `import('mermaid')` the first time a block needs a render. It is not in the main/initial chunk; the build puts it in separate chunks (checked in the `vite build` output, AC-18.6).
- **FR-18.3.2** The import runs once per page; later renders reuse the same promise. `mermaid.initialize` runs before the first render and again only when the theme changes (Mermaid's theme is global config, D-5); every call carries the full secure configuration of FR-18.4.1. If the import fails, every block falls back (FR-18.6) and no retry loop runs (the browser caches the failed import).
- **FR-18.3.3** While Mermaid loads and renders, the block shows its source as the normal code block (no layout jump to an empty box).

### FR-18.4: Security
- **FR-18.4.1** `mermaid.initialize` is called with `startOnLoad: false` and `securityLevel: 'strict'` (labels are sanitised by Mermaid, click handlers are disabled, `javascript:` links are dropped).
- **FR-18.4.2** The SVG shown comes only from the string returned by `mermaid.render`. It is sanitised again with DOMPurify (SVG profile; no `<script>`, no `on*` attributes, no `javascript:` URLs, no `<foreignObject>` scripts) before it is inserted. `bindFunctions` from the render result is never called.
- **FR-18.4.5** The sanitised SVG loads nothing from the network and holds no links (D-6, in line with SRS-8 FR-8.6): `<style>`, `<image>`, `<a>`, `<foreignObject>`, `<use>` and `href`/`xlink:href` are removed, and any attribute whose value has a CSS escape (`\`), `@import`, `image-set` or a `url(...)` other than `url(#fragment)` is dropped. (Mermaid 13 draws labels as SVG text and emits no `<style>`, so nothing it draws is lost.)
- **FR-18.4.3** If `mermaid.render` throws, nothing is shown from it. (Mermaid 13 throws a `MermaidError` and draws no error SVG; `suppressErrorRendering: true` is set as well.)
- **FR-18.4.4** No raw HTML from the message reaches the DOM by any other path: `SafeMarkdown` still does not render raw HTML.

### FR-18.5: Streaming
- **FR-18.5.1** While the message is streaming (`StreamingMessageView` with `isStreaming` true), a Mermaid block renders as the normal code block, even if its fence is closed. `SafeMarkdown` takes a `streaming` prop (default `false`) that `StreamingMessageView` sets from `message.isStreaming`.
- **FR-18.5.2** When the message is final, its Mermaid blocks render (FR-18.1.1).

### FR-18.6: Failure
- **FR-18.6.1** If Mermaid fails to load, the block shows its source as the normal code block and the line: "Couldn't load the diagram tool, so the code is shown instead. Reopen the plugin to try again."
- **FR-18.6.2** If the source does not parse or the render throws, the block shows its source and the line: "Couldn't draw this diagram because its Mermaid code has an error. The code is shown above. Ask the agent to fix it."
- **FR-18.6.3** The error line has `role="note"`, muted style, and the technical error goes to `console.warn` only. A failure never throws out of the component (the bubble and the rest of the chat keep rendering).

### FR-18.7: Render ids and cleanup
- **FR-18.7.1** Each render uses a new id unique in the document (for example `mermaid-<counter>`), never reused, so two diagrams in one message, or the same diagram rendered twice, do not clash.
- **FR-18.7.2** After a render ends (success or failure) and when the component unmounts mid-render, any temporary element Mermaid left in `document.body` for that id (`#<id>`, `#d<id>`, `#i<id>`) is removed. A result that arrives after unmount is ignored.
- **FR-18.7.3** The same block re-renders only when its source or the theme changes.

### FR-18.8: Theme and size
- **FR-18.8.1** The diagram uses Mermaid's `default` theme in Penpot's light theme and `dark` in the dark theme (`$penpotTheme`). A theme change re-renders the diagrams.
- **FR-18.8.2** The diagram is shown at its natural size (the root SVG gets the width and height of its `viewBox`, and Mermaid's inline `max-width` is removed); a container with `overflow-x: auto` lets a diagram wider than the bubble scroll sideways instead of shrinking its text. The container uses the existing tokens (`--background-quaternary` background, 6 px radius, as `.messageContent pre`).

### FR-18.9: Accessibility
- **FR-18.9.1** The diagram container has `role="img"` and `aria-label="Diagram: <type>"`, where `<type>` is the first word of the source (for example `flowchart`, `sequenceDiagram`), or "Diagram" alone when there is none.
- **FR-18.9.2** The source stays available as text (FR-18.2.1).

## 6. Non-functional requirements
- **NFR-18.1** The initial UI chunk does not grow by more than 5 KB (gzip) because of this SRS.
- **NFR-18.2** No new network origin: Mermaid's chunks load from the plugin's own origin; the CSP needs no change.
- **NFR-18.3** Messages without a Mermaid block never trigger the import.
- **NFR-18.4** Unit tests do not need a real layout engine: `mermaid` is mocked in unit tests (jsdom cannot measure SVG text).

## 7. Constraints and risks
- **R-1** Mermaid is large (several hundred KB, more chunks per diagram type). Mitigation: lazy import (FR-18.3), only loaded when a diagram appears.
- **R-2** Mermaid needs real layout (`getBBox`); in jsdom it fails. Unit tests mock it; drawing is checked by hand (V-1).
- **R-3** Mermaid 10 to 12 could leave temporary nodes in `document.body`, especially after a parse error. Mermaid 13 core does not touch the document; FR-18.7.2 stays as a cheap safety net.
- **R-4** `securityLevel: 'strict'` relies on Mermaid's own DOMPurify; a Mermaid bug could let markup through. Mitigation: the second DOMPurify pass (FR-18.4.2).
- **R-5** Older Mermaid put HTML labels in `<foreignObject>`. Mermaid 13 core draws labels as SVG text (HTML labels need `@mermaid-js/plugin-html-labels`, not installed; the `htmlLabels` key is removed), so the sanitiser can forbid `<foreignObject>` without losing labels.

## 8. Decisions and checks

| ID | Question | Proposal |
|---|---|---|
| D-1 | Render while streaming once the fence is closed? | No: wait for the final message (FR-18.5). Simpler, no flicker while later text arrives |
| D-2 | Show the source by default? | No: diagram first, source in "Show source" (FR-18.2) |
| D-3 | Retry after a failed import? | No: the iframe caches it; the error says to reopen the plugin |
| D-4 | Sanitise Mermaid's output again? | Yes, with DOMPurify (FR-18.4.2) |
| D-5 | How does a theme change reach Mermaid? | Call `initialize` again with the full secure config, only when the theme changes; the source is not changed (FR-18.2.2) |
| D-6 | Allow links and remote images inside a diagram? | No: an `<a>` in the SVG would bypass the link guard (PYA VULN-013) and a remote image would leak data (SRS-8 FR-8.6) |

### 8.1 Checks in Penpot (by hand)
- **V-1** In the Penpot plugin (light and dark), ask the agent for a flowchart and a sequence diagram: both draw, fit 320 px (wide ones scroll), labels are legible, "Show source" opens the code. **Pass** (2026-12-30, build 17:23:20Z of `c9e1867`, Luna). At 320 px a flowchart 406 px wide and a sequence diagram 966 px wide scroll inside the bubble, the page does not overflow, labels are 14 px, light and dark are legible, "Show source" works. Of 7 requests 6 drew; in one the model wrote quotes inside an unquoted label (`B[Open "Forgot password"]`) and the error line showed.
- **V-2** Ask for invalid Mermaid: the code and the error line show, the rest of the chat works. **Pass, 3 of 3** (2026-12-30, build 17:23:20Z of `c9e1867`, Luna).
- **V-3** Network tab: the Mermaid chunks load only after the first diagram. **Pass** (2026-12-30, build 17:23:20Z of `c9e1867`, Luna): 38 files and no Mermaid or DOMPurify after 15 other answers; 34 more files with the first diagram.

## 9. Acceptance criteria

| ID | Criterion | How it is checked |
|---|---|---|
| AC-18.1 | A final Mermaid block renders an SVG from (mocked) `mermaid.render` inside `role="img"` with `aria-label="Diagram: flowchart"`, and a "Show source" `<details>` holding the source (FR-18.1.1, FR-18.2, FR-18.9) | Component test, mocked `mermaid` |
| AC-18.2 | Non-Mermaid code blocks (`js`, no language, inline) render the same markup as before and never import Mermaid (FR-18.1.2, NFR-18.3) | Component test |
| AC-18.3 | With `streaming` true, a Mermaid block shows as a code block and no render or import happens; switching to `false` renders it (FR-18.5) | Component test |
| AC-18.4 | `initialize` is called once per theme, each time with `startOnLoad: false`, `securityLevel: 'strict'`; an SVG with `<script>`, `onclick`/`onload` attributes and `javascript:` hrefs from a mocked render is inserted with all of them removed; `bindFunctions` is not called; a source with `click A "javascript:alert(1)"` and `<script>` in a label never produces script in the DOM; remote `<image>`, `@import` and `url(https:…)` are removed while `url(#marker)` stays (FR-18.4, FR-18.4.5) | Component tests, adversarial |
| AC-18.5 | A failed import and a failed render each show the code block plus their error line (FR-18.6), log with `console.warn`, do not throw, and leave no element with the render id in `document.body`; unmount mid-render ignores the late result and removes temporary nodes (FR-18.7.2) | Component tests |
| AC-18.6 | `npm run build` puts `mermaid` in separate chunks, not in the entry chunk (FR-18.3.1, NFR-18.1) | Build output (recorded in §11) |
| AC-18.7 | Two diagrams in one message get different ids; a re-render after a theme change uses a new id (FR-18.7.1, FR-18.8.1) | Component test |
| AC-18.8 | The invariants of §10 hold | `npm run test:formal:srs18` |
| AC-18.9 | The root SVG gets the width and height of its `viewBox` and loses Mermaid's inline `max-width`, also when a label has a non-breaking space (FR-18.8.2) | Unit tests on `fitToNaturalSize` and `renderMermaidSvg`; V-1 by hand |

## 10. Formal verification

Model: [`specs/quint/srs18_mermaid_render.qnt`](../../../specs/quint/srs18_mermaid_render.qnt) (Quint 0.33.1).

State: one assistant message with three code blocks (each `mermaid` or not, its source valid or not), whether the message is streaming, per block a render phase (source, loading, rendered, failed), what the bubble shows (code, diagram, code with error, nothing) and its render id; shared: whether Mermaid was imported, whether the import fails, the next id and the temporary nodes in `document.body`; ghosts: render calls and ids used. Actions: the stream ends; a block starts a render (importing Mermaid); a render ends (success, parse error or failed import); a block unmounts and mounts again (mid-render included).

### 10.1 Requirements covered

| Requirement | Invariant (all in `all_inv`) | Guard |
|---|---|---|
| FR-18.1.2 | `inv_otherUntouched`: a non-Mermaid block always shows its code and is never rendered | `G_KIND` |
| FR-18.5.1 | `inv_noRenderWhileStreaming`: while streaming, no block renders | `G_GATE` |
| FR-18.7.1 | `inv_uniqueIds`: one render per id, blocks in flight have distinct ids | `G_FRESH` |
| FR-18.7.2 | `inv_noLeak`: no temporary node remains once no render is in flight (after success, failure or unmount) | `G_CLEAN` |
| FR-18.4.2, FR-18.4.3 | `inv_svgOnlyFromRender`: a diagram is shown only after a successful render | `G_SVG_ONLY` |
| FR-18.6 | `inv_fallback`: a failed block shows code plus error; a block never shows nothing | `G_FALLBACK` |
| FR-18.3.1, NFR-18.3 | `inv_lazy`: Mermaid is imported only after some block needed a render | `G_LAZY` |

### 10.2 Not covered (not formalized)
- FR-18.4.1, FR-18.4.2 contents (which tags and attributes are removed): adversarial unit tests (AC-18.4). The model treats the SVG as trusted-or-not.
- FR-18.2, FR-18.8, FR-18.9 (disclosure, theme, sizing, layout, ARIA): visual and markup requirements; component and unit tests (AC-18.1, AC-18.7, AC-18.9) and V-1.
- FR-18.3.1 chunking, NFR-18.1, NFR-18.2: build output (AC-18.6) and V-3.
- FR-18.6 wording: unit tests.
- Real drawing by Mermaid: not checked in tests (jsdom has no layout); V-1 by hand.

### 10.3 Checks (run from the repo root, 2026-12-20)

| Check | Command | Bounds | Result |
|---|---|---|---|
| Typecheck | `quint typecheck specs/quint/srs18_mermaid_render.qnt` | none | Pass |
| Simulation | `quint run specs/quint/srs18_mermaid_render.qnt --invariant=all_inv --max-samples=5000 --max-steps=25` (also `npm run test:formal:srs18`) | 5000 traces, 25 steps, 3 blocks | No violation (about 0.3 s) |
| Apalache | `quint verify specs/quint/srs18_mermaid_render.qnt --invariant=all_inv --max-steps=10` | 10 steps, 3 blocks, all initial mixes of kind, validity, streaming and import failure | No violation (141 s) |
| Witnesses | `quint run ... --invariant=<w> --max-samples=20000 --max-steps=25` for `w_rendered`, `w_failed`, `w_rerendered`, `w_renderAfterStream` | as shown | Each is violated, so each state is reachable: a drawn diagram; a fallback with error; a block drawn after a second render; a diagram drawn in a message that was streaming at the start |
| Non-vacuity (mutants) | `sed -E "s/val G_x( *)= true/val G_x\1= false/"` into a scratch copy, then `quint run <copy> --invariant=<inv> --max-samples=5000 --max-steps=25` | as above | Each mutant violates its invariant (table below) |

| Guard removed | Invariant | Simulation |
|---|---|---|
| `G_KIND` (any code block is rendered) | `inv_otherUntouched` | violation |
| `G_GATE` (render while streaming) | `inv_noRenderWhileStreaming` | violation |
| `G_FRESH` (a fixed id) | `inv_uniqueIds` | violation |
| `G_CLEAN` (temporary nodes not removed) | `inv_noLeak` | violation |
| `G_FALLBACK` (failure shows nothing) | `inv_fallback` | violation |
| `G_SVG_ONLY` (Mermaid's error SVG shown) | `inv_svgOnlyFromRender` | violation |
| `G_LAZY` (Mermaid imported up front) | `inv_lazy` | violation |

A passing bounded check is evidence, not proof. The bounds are those in the table: 5000 random traces of 25 steps, and Apalache to 10 steps, with 3 blocks.

## 11. Implementation notes (version 0.2, 2026-12-20)

| Requirement | Where |
|---|---|
| FR-18.1, FR-18.5 | `src/components/Chat/ChatMessages/SafeMarkdown.jsx`: a `pre` override in `finalComponents` hands Mermaid blocks to `MermaidDiagram`; with `streaming` the original `components` are used unchanged. `StreamingMessageView.jsx` passes `streaming={message.isStreaming}` |
| FR-18.2, FR-18.6, FR-18.7, FR-18.8, FR-18.9 | `src/components/Chat/ChatMessages/MermaidDiagram.jsx` and `MermaidDiagram.module.css` |
| FR-18.3, FR-18.4, FR-18.7.1, FR-18.7.2, FR-18.8.2 | `src/utils/mermaidLoader.js` (`loadMermaid`, `mermaidConfig`, `renderMermaidSvg`, `sanitizeMermaidSvg`, `fitToNaturalSize`, `nextMermaidId`, `removeMermaidTempNodes`, `mermaidSourceOf`, `diagramType`) |
| Tests | `src/utils/__tests__/mermaidLoader.test.js` (AC-18.1, AC-18.2, AC-18.4, AC-18.5, AC-18.9); `src/components/Chat/ChatMessages/__tests__/MermaidDiagram.test.jsx` (AC-18.1 to AC-18.5, AC-18.7), `MermaidDiagram.lazy.test.jsx` (NFR-18.3), `MermaidDiagram.loadFailure.test.jsx` (AC-18.5), `StreamingMessageView.mermaid.test.jsx` (AC-18.3) |

Dependencies: `mermaid` 13.0.0, `dompurify` 3.5.1 (also used by Mermaid; one copy).

Second sanitise pass (FR-18.4.2, FR-18.4.5): a private DOMPurify instance with the SVG profiles; forbidden tags `script`, `foreignObject`, `image`, `iframe`, `object`, `embed`, `audio`, `video`, `a`, `style`; forbidden attributes `href`, `xlink:href`, `src`, `srcset`, `formaction`, `ping`; a hook drops any attribute whose value has `\`, `@import`, `image-set`, `src(`, `image(`, `cross-fade(`, `element(` or a `url(` other than `url(#…)`. The root SVG is resized from its `viewBox` before sanitising, so the sanitiser has the last word.

Build (AC-18.6, `rm -rf dist && npm run build`, 2026-12-20): the entry chunk `index-*.js` (the one `index.html` loads) has no Mermaid code; its gzip size went from 677,598 to 679,011 bytes (+1.4 KB, NFR-18.1). Mermaid core is a lazy chunk (`index-Drwy-ulA.js`, 295 KB, 110 KB gzip) plus one chunk per diagram type; DOMPurify is `purify.es-*.js` (12.2 KB gzip). `index.html` preloads none of them.

Review (four-role pattern): round 1 found a MAJOR (CSS escapes and `image-set` passed the first remote-CSS filter), wide diagrams shrinking, and `htmlLabels` being a removed key in Mermaid 13; all fixed. Round 2 passed; its minors (more CSS URL functions, resizing failing on `&nbsp;`, test titles) were fixed by the orchestrator. The reviewers ran real Mermaid 13 in jsdom (flowchart, sequence, class, state, ER, gantt, pie, mindmap): no `<style>`, no links, labels and markers kept after the second pass, about 55 hostile SVG probes removed or inert.

`npm run test:all` (2026-12-20): pass, exit 0 (166 test files, 3005 passed, 73 expected fail, 10 skipped; eslint, build, `check:plugin`, traceability, README and every formal check including `test:formal:srs18`).

Drawing in Penpot's iframe, light and dark legibility and "Show source" were checked on 2026-12-30 (V-1 to V-3, §8.1).
