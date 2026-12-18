---
name: tla-plus
description: Write and model-check TLA+ / PlusCal specifications with TLC. Use when the user wants to specify concurrent or stateful behavior in TLA+, check safety/liveness properties, or debug a TLC counterexample.
---

# TLA+

Checker: `tlc` (wrapper on PATH around `tla2tools.jar`, needs Java). Verify with `tlc -h`. Put specs in `specs/tla/`.

## Workflow
1. Write `Name.tla` (module name must equal the filename) and `Name.cfg`.
2. If using PlusCal, translate first: `java -cp ~/.local/lib/tla2tools.jar pcal.trans Name.tla`
3. Check: `tlc -config Name.cfg Name.tla` (add `-workers auto`, `-deadlock` only to *disable* deadlock checking when termination is intended — by default TLC reports deadlock).
4. Read the error trace state by state; decide if it's a spec bug, a wrong property, or a real design flaw.
5. Syntax-only check: `java -cp ~/.local/lib/tla2tools.jar tla2sany.SANY Name.tla`

## Skeleton
`Counter.tla`
```tla
---- MODULE Counter ----
EXTENDS Naturals
VARIABLE n
Init == n = 0
Inc == n < 5 /\ n' = n + 1
Reset == n' = 0
Next == Inc \/ Reset
Spec == Init /\ [][Next]_n /\ WF_n(Next)
TypeOK == n \in 0..5
====
```
`Counter.cfg`
```
SPECIFICATION Spec
INVARIANT TypeOK
```

## Rules of thumb
- Every action must specify the primed value of every variable (use `UNCHANGED <<a, b>>`).
- Bound everything TLC enumerates: use `CONSTANTS` with small model values in the cfg; no infinite sets like `Nat` in quantifiers.
- Safety = `INVARIANT`; liveness = `PROPERTY` and needs fairness (`WF_`/`SF_`) in `Spec`.
- Use `ASSUME` for constant constraints; `TypeOK` first, then real invariants.
- Add `CONSTRAINT` / symmetry sets to tame state explosion; report states explored and depth.
- Finding no error under small bounds is evidence, not proof; state the bounds used.
