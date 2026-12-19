/-!
# SRS-15 rule B-6: proximity (FR-13)

The gap between groups must be clearly larger than the gaps inside a group (Gestalt law of
proximity). `inside` is the usual (most common) gap inside the groups (SRS-15 v0.6 FR-13.1), `between` the smallest gap
between them, in px. How groups are found (FR-13.1) is not modelled.
-/
namespace Srs15.Proximity

/-- FR-13.2 warning: a group sits closer to its neighbour than its own parts are to
    each other, so a caption looks attached to the next card. -/
def attached (inside between : Nat) : Bool := decide (between < inside)

/-- FR-13.3 hint: groups are separated, but by less than twice the inside gap. -/
def weak (inside between : Nat) : Bool := decide (inside ≤ between) && decide (between < 2 * inside)

theorem not_both (i b : Nat) : attached i b = false ∨ weak i b = false := by
  simp [attached, weak]; omega

/-- A grouping ratio of 2 or more is quiet. -/
theorem clear_quiet (i b : Nat) (h : 2 * i ≤ b) : attached i b = false ∧ weak i b = false := by
  simp [attached, weak]; omega

/-- Widening the gap between groups never adds a warning. -/
theorem wider_between_monotone (i b b' : Nat) (h : b ≤ b') (ha : attached i b' = true) :
    attached i b = true := by
  simp [attached] at *; omega

/-- Scaling all spacing by any factor changes nothing. -/
theorem scale_invariant (k i b : Nat) (hk : 0 < k) :
    attached (k * i) (k * b) = attached i b ∧ weak (k * i) (k * b) = weak i b := by
  simp only [attached, weak]
  have e1 : (k * b < k * i) ↔ (b < i) := Nat.mul_lt_mul_left hk
  have e2 : (k * i ≤ k * b) ↔ (i ≤ b) := Nat.mul_le_mul_left_iff hk
  have e3 : (k * b < 2 * (k * i)) ↔ (b < 2 * i) := by
    rw [Nat.mul_left_comm 2 k i]; exact Nat.mul_lt_mul_left hk
  simp only [decide_eq_decide.mpr e1, decide_eq_decide.mpr e2, decide_eq_decide.mpr e3, and_self]

/-- Witnesses from the explainer: 30 between, 6 inside is clear; 8 between, 12 inside is
    attached; 12 between, 8 inside is weak. -/
example : attached 6 30 = false ∧ weak 6 30 = false := by decide
example : attached 12 8 = true := by decide
example : weak 8 12 = true := by decide

end Srs15.Proximity
