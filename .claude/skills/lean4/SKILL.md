---
name: lean4
description: Write, build and debug Lean 4 code and proofs using lake. Use when the user wants to formalize something in Lean 4, prove a theorem, fix Lean errors, or set up a Lean project.
---

# Lean 4

Toolchain via `elan` (`lean`, `lake` on PATH). Check with `lean --version`. Put Lean code in `lean/` so it stays apart from the JS app.

## Workflow
- New project: `lake new <name> math` (with Mathlib) or `lake new <name>` (core only); run `lake build` inside it. Mathlib's first build/cache fetch is slow: use `lake exe cache get`.
- Single file check: `lean File.lean`
- Project build: `lake build`; run an exe: `lake exe <name>`
- Iterate: write the statement with `sorry`, get it compiling, then fill proofs one at a time. Never leave `sorry` or `axiom` in finished work without saying so.

## Skeleton
```lean
def double (n : Nat) : Nat := 2 * n

theorem double_add (a b : Nat) : double (a + b) = double a + double b := by
  unfold double; omega

#eval double 21
```

## Tactics to reach for
`simp`, `omega` (linear Nat/Int arithmetic), `decide`, `rfl`, `induction x with`, `cases`, `rcases`, `constructor`, `exact`, `apply`, `rw [h]`, `simp_all`, `grind`, `exact?` / `apply?` / `rw?` (library search), `#check`, `#print`, `#print axioms thm`.

## Rules of thumb
- Read the goal state in the error message; it is the most useful signal. Work with `have` steps to expose it.
- Prefer structural recursion; for non-structural, provide `termination_by` / `decreasing_by`.
- Names are namespaced (`Nat.add_comm`); use `exact?` before guessing lemma names.
- Pin the toolchain in `lean-toolchain`; Mathlib versions must match it.
- Verify finished proofs with `lake build` and `#print axioms`, and report the actual output.
