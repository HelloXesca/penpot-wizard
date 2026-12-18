# Project rules

## SRS and specs must include a formal test

Every SRS (`.gluecharm/docs/srs/srs-*.md`) and every spec (anything under `specs/`, including Quint, TLA+ and Lean 4 files) MUST include a formal test. Do not mark a document or spec "For review" or done without one.

- **SRS:** add a "Formal verification" section containing (or linking to) a machine-checkable model of the key requirements, and the exact command that checks it. Use the `quint`, `tla-plus` or `lean4` skill, and pick the one that fits (state machines and protocols: Quint or TLA+; pure functions and data invariants: Lean 4).
- **Spec:** ship with its checker input. Quint needs an invariant and a `run`/`quint verify` command, TLA+ needs a `.cfg` with `INVARIANT`/`PROPERTY`, and Lean needs theorems that build with `lake build`.
- Each formal test must say which requirement IDs it covers, and must be run before the document is submitted. Record the command, the bounds used and the result.
- If a requirement cannot be formalized (for example visual layout or vendor dashboard configuration), say so explicitly in the "Formal verification" section and list it as not covered. Do not omit it silently.
- A passing bounded check is evidence, not proof. State the bounds.
