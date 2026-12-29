/-!
# SRS-24 FR-4.4 to FR-4.6, AC-10, AC-12: reading an impact and ordering by it

The code is `src/utils/judgeImpact.js`. Deliberate difference: here the score is any `Nat` in hundredths of a level;
the code reads a score outside 0..3 as not judged. An answer that is missing is `none` of the outer `Option`.
-/
namespace Srs24.Impact

inductive Level where
  | high | medium | low
  deriving DecidableEq, Repr

/-- FR-4.4: the level nearest to the score, in hundredths of a level (0 to 300). The confidence is not used.
    `none` is "not judged": there is no valid answer. -/
def readImpact : Option Nat → Option Level
  | none => none
  | some score => some (if 250 ≤ score then .high else if 150 ≤ score then .medium else .low)

theorem no_answer_not_judged : readImpact none = none := rfl

theorem answer_is_judged (s : Nat) : (readImpact (some s)).isSome = true := rfl

theorem high_iff (s : Nat) : readImpact (some s) = some .high ↔ 250 ≤ s := by
  unfold readImpact
  constructor
  · intro h
    by_cases h1 : 250 ≤ s
    · exact h1
    · by_cases h2 : 150 ≤ s <;> simp [h1, h2] at h
  · intro h; simp [h]

theorem high_monotone (s t : Nat) (h : s ≤ t) (hh : readImpact (some s) = some .high) :
    readImpact (some t) = some .high := by
  rw [high_iff] at *; omega

example : readImpact (some 149) = some .low ∧ readImpact (some 150) = some .medium
    ∧ readImpact (some 249) = some .medium ∧ readImpact (some 250) = some .high := by decide

/-! ## FR-4.6 for the findings of one level: High first, the others in the order of today -/

def highFirst (high : α → Bool) (l : List α) : List α := l.filter high ++ l.filter (fun x => !high x)

/-- FR-4.5, NFR-1: none added, none removed. -/
theorem length_eq (high : α → Bool) (l : List α) : (highFirst high l).length = l.length := by
  induction l with
  | nil => rfl
  | cons a t ih =>
    unfold highFirst at *
    cases h : high a <;> simp [h] at * <;> omega

/-- The same findings; a finding's level is part of it, so no level changes. -/
theorem mem_iff (high : α → Bool) (x : α) (l : List α) : x ∈ highFirst high l ↔ x ∈ l := by
  unfold highFirst
  simp only [List.mem_append, List.mem_filter]
  cases h : high x <;> simp

/-- D-6: without a High impact (Medium, Low or none) nothing moves. -/
theorem no_high_same (high : α → Bool) (l : List α) (h : ∀ x ∈ l, high x = false) : highFirst high l = l := by
  have h1 : l.filter high = [] := List.filter_eq_nil_iff.mpr (fun x hx => by simp [h x hx])
  have h2 : l.filter (fun x => !high x) = l := List.filter_eq_self.mpr (fun x hx => by simp [h x hx])
  unfold highFirst
  rw [h1, h2, List.nil_append]

theorem others_keep_order (high : α → Bool) (l : List α) :
    (highFirst high l).filter (fun x => !high x) = l.filter (fun x => !high x) := by
  have h1 : (l.filter high).filter (fun x => !high x) = [] :=
    List.filter_eq_nil_iff.mpr (fun x hx => by simp [(List.mem_filter.mp hx).2])
  unfold highFirst
  rw [List.filter_append, h1, List.nil_append, List.filter_filter]
  simp

theorem highs_keep_order (high : α → Bool) (l : List α) : (highFirst high l).filter high = l.filter high := by
  have h1 : (l.filter (fun x => !high x)).filter high = [] :=
    List.filter_eq_nil_iff.mpr (fun x hx => by simpa using (List.mem_filter.mp hx).2)
  unfold highFirst
  rw [List.filter_append, h1, List.append_nil, List.filter_filter]
  simp

/-- FR-4.6: a High finding goes before every finding without one. -/
theorem highs_first (high : α → Bool) (l : List α) :
    highFirst high l = l.filter high ++ l.filter (fun x => !high x) := rfl

end Srs24.Impact
