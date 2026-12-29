# SRS-23 spike: open technical facts

**Date:** 24 December 2026
**Purpose:** settle the open facts in SRS-23 §7 and the decisions that depend on them.
**Method:** the installed plugin types (`node_modules/@penpot/plugin-types/index.d.ts`), and one runtime test in the E2E harness on the test file E2E-S1-Library.

> **Update, 25 December 2026.** S-A and S-B have since been tested at runtime, and S-D has a stand-in result. SRS-23 §7.1 has the current results and replaces the "not tested" remarks below. One answer here was incomplete: `contentsave` does not fire for edits made in another tab, so SRS-23 also compares the file's revision number (FR-2.9).

## Results

| # | Question | Answer | How known |
|---|---|---|---|
| S-A | Can changes to the open file be detected? | **Yes, with a file-level signal.** `contentsave` fires "after the file content is saved in the backend". It covers user edits, agent writes and scripts, since they all save the file. The event carries no detail, so the plugin must mark the file dirty and re-read it. | Plugin types, event list (`contentsave`). Not yet tested at runtime |
| S-B | Can changes in a connected library be detected? | **No event exists.** The event list has no library-publish or library-change event. Detection must poll: re-read the library at turn start or on a timer. | Plugin types, full event list (`pagechange`, `filechange`, `selectionchange`, `themechange`, `finish`, `shapechange`, `contentsave`, `contentrollback`, `workspacechange`, `logout`). Not yet tested at runtime |
| S-C | Does Penpot enforce the 300-character annotation limit? | **Yes.** Writing a 301-character annotation to a library component fails with `Expected null or a string of at most 300 characters. Code: :annotation`. Nothing is stored. | Runtime test, 24 December 2026, in E2E-S1-Library. The spike component was removed afterwards (`removed=1 remaining=0`) |
| S-D | How long does the first index build take? | **Not measured.** Known: creating 2,000 components took about 11.6 minutes (creation, not indexing). Reading all 2,000 back took 21 ms in the script and 4.7 s round trip. A build can only be estimated from the read figures, and that is not a measurement. | Earlier E2E runs (`PERF-large-components-2000`, `S3-cross-page` research) |

## What is still untested

1. **S-A at runtime.** Whether `contentsave` fires for every kind of change the agent makes (drawing, script writes, property changes).
2. **S-B at runtime.** Whether a change made in a library file shows up in a consuming file without a reload, and how long it takes.
3. **S-D.** A timed index build on the 2,000-component file. This is the measurement AC-2 needs.

## Consequences for SRS-23

- The file itself can be watched cheaply, so an agent's own writes can be tracked and the "partial because of my own write" problem can be solved in the design.
- Library changes can only be found by polling. A library that cannot be read is never reported clean.
- The annotation limit is real. Existing notes over 300 characters cannot be written back as they are; this affects how they are handled (decision D-9).
