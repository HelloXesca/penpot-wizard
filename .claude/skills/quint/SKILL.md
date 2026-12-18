---
name: quint
description: Write, typecheck, simulate and model-check Quint specifications (a TLA+-style modern spec language). Use when the user wants to model a state machine, protocol or app workflow in Quint, check invariants, or find counterexample traces.
---

# Quint

Quint specs describe state machines with TypeScript-like syntax and are checked with the `quint` CLI (installed; verify with `quint --version`).

## Workflow
1. Write the spec in `specs/<name>.qnt` (create the dir if needed): one `module`, `var`s for state, `action init`, `action step`, and named `val` invariants.
2. Typecheck: `quint typecheck specs/<name>.qnt`
3. Simulate (fast random exploration): `quint run specs/<name>.qnt --invariant=<inv> --max-samples=1000 --max-steps=20`
4. Model-check exhaustively (needs Apalache, downloaded on first use; requires Java): `quint verify specs/<name>.qnt --invariant=<inv> --max-steps=10`
5. Test with `run` definitions: `quint test specs/<name>.qnt`
6. On a violation, read the printed trace, decide whether the spec or the invariant is wrong, and say which.

## Skeleton
```quint
module counter {
  var n: int
  action init = n' = 0
  action inc = all { n < 5, n' = n + 1 }
  action reset = n' = 0
  action step = any { inc, reset }
  val bounded = n >= 0 and n <= 5
}
```

## Rules of thumb
- Every action must assign **every** `var` (use `x' = x` for unchanged ones) or use `all { ... }` carefully; typecheck/verify flag missing updates.
- Guards go first inside `all { guard, assignments }`; non-determinism via `any { ... }` and `nondet x = S.oneOf()`.
- Prefer small state spaces: bounded sets/ints; use `pure val` constants.
- Invariants are `val`s of type `bool`. Temporal properties use `temporal`.
- Keep specs about the logic (state transitions, ordering, permissions), not UI rendering.
- Report honestly: simulation finding nothing is not a proof; say which command and bounds were used.

## Applying to this repo
Good targets: agent/conversation state flow, tool-call sequencing, plugin↔UI message protocol. Read the relevant code under `src/` first and model what it actually does, noting any simplifications.
