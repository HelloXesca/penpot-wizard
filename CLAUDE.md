# Project rules

## SRS and specs must include a formal test

Every SRS (`.gluecharm/docs/srs/srs-*.md`) and every spec (anything under `specs/`, including Quint, TLA+ and Lean 4 files) MUST include a formal test. Do not mark a document or spec "For review" or done without one.

- **SRS:** add a "Formal verification" section containing (or linking to) a machine-checkable model of the key requirements, and the exact command that checks it. Use the `quint`, `tla-plus` or `lean4` skill, and pick the one that fits (state machines and protocols: Quint or TLA+; pure functions and data invariants: Lean 4).
- **Spec:** ship with its checker input. Quint needs an invariant and a `run`/`quint verify` command, TLA+ needs a `.cfg` with `INVARIANT`/`PROPERTY`, and Lean needs theorems that build with `lake build`.
- Each formal test must say which requirement IDs it covers, and must be run before the document is submitted. Record the command, the bounds used and the result.
- If a requirement cannot be formalized (for example visual layout or vendor dashboard configuration), say so explicitly in the "Formal verification" section and list it as not covered. Do not omit it silently.
- A passing bounded check is evidence, not proof. State the bounds.

### A case that no SRS covers gets a new SRS

First tell two things apart:

| What it is | What happens |
|---|---|
| **Outside the defined scope:** no SRS says what must happen | A new SRS is written, then a part for it goes into the plan (this section) |
| **A fault inside the current scope:** an SRS says what must happen, and the code does not do it | No new SRS. It is repaired under its own SRS and part (see "Repair limit"). If the part ends switched off or left out, a spike finds out why, then one repair part follows |

If a spike shows that the cause is a missing requirement, that missing piece goes the first way.

When an agent (planner, coder, reviewer, tester or orchestrator) finds a case that no SRS covers, a new SRS is written for it, without asking first. Do not solve such a case silently in code, and do not leave it only in a note or a report.

- **What counts:** a situation a user can reach for which no requirement or acceptance criterion in any SRS says what must happen. Search all SRS files first. If a requirement covers the case and the code breaks it, that is a fault inside the scope: a repair, not a new SRS. A fault alone never leads to a new SRS.
- **Who does it:** the agent that finds it reports it to the orchestrator with the steps to trigger it, the harm and the evidence. The orchestrator has the SRS written and reviewed.
- **What it holds:** the case and how to trigger it, what the user must see, requirements, acceptance criteria, the cause (marked as proven or assumed), links to the SRS it touches, open decisions with a recommendation, and its formal test, as for every SRS.
- **One per problem:** cases with the same cause go into one SRS. If a new SRS for that problem exists already, add the case there.
- **Then it is solved:** the orchestrator adds a part for it to the plan and the factory page. If the cause is not known, a spike comes first.
- **The running part goes on** with what its own SRS asks. It waits only if the case can lose or silently damage a user's design.
- **Decisions stay with the user:** the new SRS does not change a decision the user has made; it lists the conflict as an open decision.

## Implementations use the four-role agent pattern

Every implementation (code for an SRS, a feature or a fix bigger than a few lines) is done with these four roles:

| Role | Model | Job |
|---|---|---|
| Orchestrator | Opus 5.6 (a subagent started by the main session) | Splits the work into parts, briefs the other agents, runs the tests, decides when a part is done |
| Planner | Fable 5.2 | Writes a step-by-step plan for one part: files, functions, tests, and the requirement / AC IDs each step covers |
| Coder | Sonnet 5.6 | Implements the plan with tests; `npm run test:all` must pass |
| Reviewer | Opus 5.6 | Reviews the diff against the plan and the SRS, independently of the coder's reasoning; findings go back to the coder, each marked small or big (see "Repair limit") |

- Use the latest version of each model family. The versions in the table are the latest as of 2026-12-31 (`claude-opus-5-6`, `claude-fable-5-2`, `claude-sonnet-5-6`); update them when a newer one is released. Agents are started by family name (`opus`, `fable`, `sonnet`), so each agent states the exact model ID it runs on in its report, and the orchestrator flags any that is older than the table.
- The main session starts one Opus orchestrator subagent; it starts the planner, coder and reviewer itself (subagents can start subagents) and reports back. The main session relays the result to the user.
- Work on a feature branch, never on `main`. Stop after each part for the user to check. Commit only when the user asks.
- A part is done only when the reviewer passes it and `npm run test:all` (plus the matching `test:formal:*` script, if any) passes.
- Trivial changes (typos, one-line fixes, docs-only edits) may skip the pattern.

### Repair limit

Small repairs are unlimited. Big repairs are limited to 3 per part, counting review, automated checks and tests in Penpot together.

- **A repair is small only if all of these are true:** it fixes one clear problem in a few lines; it does not change how the feature works or what the user sees, beyond fixing that problem; and it is the first time that problem is repaired.
- **Everything else is big.** If a problem comes back after a small repair, the next repair of it is big.
- **Who decides:** the reviewer or tester who found the problem, never the coder who repairs it. If in doubt, it is big.
- **Count per part,** never per half of a part or per agent. The orchestrator records both numbers, and the reviewer compares them with the commits.
- **After the third big repair,** a part that still fails is switched off or left out, with the reason recorded. No further repair is tried on a guess.
- **Every part that is switched off or left out gets a spike at once, without asking,** whatever the reason, not only after the third big repair. `update.py` adds the spike to the plan and the factory page when the part goes off, and the orchestrator starts it next. The spike finds the cause and tries out possible solutions in Penpot.
- **Then one repair part** builds the solution the spike proved. It has its own count and its own limit.
- **If the reason is only a decision the user has to make,** the part says so (`update.py PART --owner TEXT`), and the spike prepares what the user needs to decide.
- **Once per problem.** Parts with the same cause share one spike (`update.py PART --spike SPIKE_PART`). If the spike finds no solution, or the repair part reaches its limit too, the part stays off and the user decides. There is no second spike: a repair part that ends off shares the spike its problem already had, and a spike that ends off gets none.
- Every repair, small ones too, is reviewed and tested again before the part is done.
