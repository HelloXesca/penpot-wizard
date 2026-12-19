/-!
# SRS-15 rule B-5: font sizes too close (FR-12)

Two different font sizes whose ratio is below 1.15 read as a mistake, not as two levels
(Weber's law: size is perceived as a ratio). Sizes in 1/10 px. Which texts are compared
(FR-12.1) is not modelled.
-/
namespace Srs15.TypeScale

/-- FR-12.2: different sizes, and the larger is less than 1.15 times the smaller. -/
def tooClose (a b : Nat) : Bool :=
  decide (a ≠ b) && decide (100 * a < 115 * b) && decide (100 * b < 115 * a)

theorem equal_quiet (a : Nat) : tooClose a a = false := by simp [tooClose]

theorem symmetric (a b : Nat) : tooClose a b = tooClose b a := by
  simp only [tooClose]
  cases h1 : decide (a ≠ b) <;> cases h2 : decide (b ≠ a) <;>
    cases decide (100 * a < 115 * b) <;> cases decide (100 * b < 115 * a) <;> simp_all <;> omega

/-- A clear step (ratio ≥ 1.15) is never reported. -/
theorem clear_step_quiet (a b : Nat) (h : 115 * a ≤ 100 * b) : tooClose a b = false := by
  simp [tooClose]; omega

/-- Zooming the whole type scale by any factor changes nothing: the rule sees ratios only. -/
theorem scale_invariant (k a b : Nat) (hk : 0 < k) : tooClose (k * a) (k * b) = tooClose a b := by
  simp only [tooClose]
  have e1 : (k * a ≠ k * b) ↔ (a ≠ b) := by
    constructor
    · intro h e; exact h (by rw [e])
    · intro h e; exact h (Nat.eq_of_mul_eq_mul_left hk e)
  have e2 : (100 * (k * a) < 115 * (k * b)) ↔ (100 * a < 115 * b) := by
    rw [Nat.mul_left_comm 100 k a, Nat.mul_left_comm 115 k b]; exact Nat.mul_lt_mul_left hk
  have e3 : (100 * (k * b) < 115 * (k * a)) ↔ (100 * b < 115 * a) := by
    rw [Nat.mul_left_comm 100 k b, Nat.mul_left_comm 115 k a]; exact Nat.mul_lt_mul_left hk
  simp only [decide_eq_decide.mpr e1, decide_eq_decide.mpr e2, decide_eq_decide.mpr e3]

/-- Witnesses: 22 and 24 px are too close (the explainer's "picked by eye" case);
    18 and 24 px (1.333) are not; 13 and 14 px are. -/
example : tooClose 220 240 = true := by decide
example : tooClose 180 240 = false := by decide
example : tooClose 130 140 = true := by decide

end Srs15.TypeScale
