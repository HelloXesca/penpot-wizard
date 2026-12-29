/-!
# SRS-24 FR-8.4, AC-39: the diagnostic lines

Code: src/utils/judgeDiagnostic.js (the cap) and `judgeToModelOutput` in src/assets/tools/judgeTools.js. The `Output`
theorems are true by construction: they state the rule; that every path to a model uses it is shown by tests.
-/
namespace Srs24.Diagnostic

/-- (lines listed, lines told by "and N more") for `n` lines with room for `max`. -/
def shown (max n : Nat) : Nat × Nat := if n ≤ max then (n, 0) else (max - 1, n - (max - 1))

theorem all_counted (max n : Nat) (h : 0 < max) : (shown max n).1 + (shown max n).2 = n := by
  unfold shown; split <;> simp <;> omega

theorem lines_le (max n : Nat) (h : 0 < max) : (shown max n).1 + (if (shown max n).2 = 0 then 0 else 1) ≤ max := by
  unfold shown; split
  · simpa
  · have : n - (max - 1) ≠ 0 := by omega
    simp [this]; omega

theorem more_iff (max n : Nat) (h : 0 < max) : (shown max n).2 ≠ 0 ↔ max < n := by
  unfold shown; split <;> simp <;> omega

theorem sum_le (m : Nat) : ∀ ls : List Nat, (∀ x ∈ ls, x ≤ m) → ls.sum ≤ ls.length * m
  | [], _ => by simp
  | x :: xs, h => by
    have h1 := h x (by simp)
    have h2 := sum_le m xs (fun y hy => h y (by simp [hy]))
    simp only [List.sum_cons, List.length_cons, Nat.succ_mul]
    omega

/-- At most `max` lines of at most `m` characters hold at most `max * m`. -/
theorem chars_le (max m : Nat) (ls : List Nat) (hk : ls.length ≤ max) (h : ∀ x ∈ ls, x ≤ m) : ls.sum ≤ max * m :=
  Nat.le_trans (sum_le m ls h) (Nat.mul_le_mul_right m hk)

structure Output where
  rest : Nat
  diagnostic : Option Nat
  deriving DecidableEq, Repr

def forModel (o : Output) : Output := { o with diagnostic := none }

theorem model_sees_none (o : Output) : (forModel o).diagnostic = none := rfl

theorem rest_kept (o : Output) : (forModel o).rest = o.rest := rfl

theorem forModel_idem (o : Output) : forModel (forModel o) = forModel o := rfl

/-! ## A number stays on its own side of a limit

Code: `onItsSide` of judgeDiagnostic.js. `x` in thousandths, the limit `l` and the result in hundredths. Simplified:
one limit at a time, reached with `>=`, decimals and not floats. -/

def printed (l x : Nat) : Nat :=
  let r := (x + 5) / 10
  if x < 10 * l ∧ l ≤ r then l - 1 else r

theorem below_stays_below (l x : Nat) (h : x < 10 * l) : printed l x < l := by
  unfold printed
  simp only
  split <;> omega

theorem reached_stays (l x : Nat) (h : 10 * l ≤ x) : l ≤ printed l x := by
  unfold printed
  simp only
  split <;> omega

theorem moves_at_most_one (l x : Nat) : printed l x = (x + 5) / 10 ∨ printed l x + 1 = (x + 5) / 10 := by
  unfold printed
  simp only
  split <;> omega

example : printed 80 799 = 79 ∧ printed 80 800 = 80 ∧ printed 50 499 = 49 ∧ printed 50 450 = 45 := by
  decide

end Srs24.Diagnostic
