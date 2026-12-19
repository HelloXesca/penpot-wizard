/-!
# SRS-16 FR-6: reading one answer

A decision model answers with probabilities. Here they are whole percents, 0 to 100.
Scores on the 0–3 scale are in hundredths of a level, 0 to 300.
-/
namespace Srs16.Classify

inductive Verdict where
  | yes | no | unsure
  deriving DecidableEq, Repr

/-- FR-6.1: a yes/no answer is a signal at 80% or more, or 20% or less. -/
def classify (p : Nat) : Verdict :=
  if 80 ≤ p then .yes else if p ≤ 20 then .no else .unsure

def flip : Verdict → Verdict
  | .yes => .no
  | .no => .yes
  | .unsure => .unsure

/-- Around 50% is never a signal. -/
theorem middle_unsure (p : Nat) (h1 : 20 < p) (h2 : p < 80) : classify p = .unsure := by
  unfold classify; split <;> (try split) <;> first | rfl | omega

/-- A higher probability never turns a yes into something else. -/
theorem yes_monotone (p q : Nat) (h : p ≤ q) (hy : classify p = .yes) : classify q = .yes := by
  unfold classify at *
  split at hy
  · split <;> first | rfl | omega
  · split at hy <;> cases hy

/-- Asking the opposite question gives the opposite verdict: P(no) = 100 − P(yes). -/
theorem complement (p : Nat) (h : p ≤ 100) : classify (100 - p) = flip (classify p) := by
  unfold classify
  split <;> split <;> (try split) <;> (try split) <;> first | rfl | omega

/-- FR-6.2: a score (hundredths of a level, 0–300) with its confidence (percent).
    Good from level 2, poor up to level 1, and nothing without 80% confidence. -/
def scoreVerdict (score conf : Nat) : Verdict :=
  if conf < 80 then .unsure else if 200 ≤ score then .yes else if score ≤ 100 then .no else .unsure

theorem low_confidence_unsure (s c : Nat) (h : c < 80) : scoreVerdict s c = .unsure := by
  unfold scoreVerdict; split <;> first | rfl | omega

/-- A score between two levels (1 to 2) is not a signal, however confident. -/
theorem between_levels_unsure (s c : Nat) (h1 : 100 < s) (h2 : s < 200) :
    scoreVerdict s c = .unsure := by
  unfold scoreVerdict; split <;> (try split) <;> (try split) <;> first | rfl | omega

example : classify 80 = .yes ∧ classify 79 = .unsure ∧ classify 20 = .no ∧ classify 21 = .unsure := by decide
example : classify 50 = .unsure := by decide
example : scoreVerdict 240 88 = .yes ∧ scoreVerdict 240 79 = .unsure ∧ scoreVerdict 100 90 = .no
    ∧ scoreVerdict 150 95 = .unsure := by decide

end Srs16.Classify
