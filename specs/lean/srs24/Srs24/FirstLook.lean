/-!
# SRS-24 FR-2.4 (as FR-9.1 uses it), FR-9.8, AC-27, AC-33: two readings of a choice, and the order of J-4

Code: `agreeChoice` in src/utils/judgeCombine.js and the J-4 items of src/utils/judgeCascade.js.
-/
namespace Srs24.FirstLook

/-- FR-2.4. Options are numbers, `other` is one of them, confidences are in percent. SRS-24 J-5 reads cause and place
    with it too (FR-2.4, FR-3.4). -/
def agree (a b ca cb other : Nat) : Option Nat :=
  if a = b ∧ a ≠ other ∧ (80 ≤ ca ∨ 80 ≤ cb) then some a else none

theorem agree_symm (a b ca cb o : Nat) : agree a b ca cb o = agree b a cb ca o := by
  unfold agree
  by_cases h : a = b
  · subst h
    simp only [true_and]
    by_cases hs : 80 ≤ ca ∨ 80 ≤ cb
    · have hs' : 80 ≤ cb ∨ 80 ≤ ca := hs.symm
      simp [hs, hs']
    · have hs' : ¬(80 ≤ cb ∨ 80 ≤ ca) := fun x => hs x.symm
      simp [hs, hs']
  · have h' : ¬b = a := fun x => h x.symm
    simp [h, h']

theorem agree_same (a b ca cb o x : Nat) (h : agree a b ca cb o = some x) : x = a ∧ x = b := by
  unfold agree at h
  split at h
  · rename_i hc
    have hx : a = x := Option.some.inj h
    exact ⟨hx.symm, hx.symm.trans hc.1⟩
  · contradiction

theorem never_other (a b ca cb o : Nat) : agree a b ca cb o ≠ some o := by
  intro h
  unfold agree at h
  split at h
  · rename_i hc
    exact hc.2.1 (Option.some.inj h)
  · contradiction

theorem needs_one_sure (a b ca cb o : Nat) (h1 : ca < 80) (h2 : cb < 80) : agree a b ca cb o = none := by
  unfold agree
  split
  · rename_i hc
    cases hc.2.2 <;> omega
  · rfl

theorem one_sure_is_enough (a ca cb o : Nat) (h : a ≠ o) (hs : 80 ≤ ca) : agree a a ca cb o = some a := by
  unfold agree
  simp [h, hs]

/-- FR-9.8: the J-4 list is today's items, then the finding questions; the first `n` are taken. So a finding question
    never pushes out one of today's. -/
theorem old_never_pushed_out {α : Type} (old new : List α) (n : Nat) :
    (old ++ new).take (min n old.length) = old.take n := by
  rw [List.take_append_of_le_length (Nat.min_le_right n old.length)]
  rw [Nat.min_comm, ← List.take_take]
  exact List.take_of_length_le (by rw [List.length_take]; omega)

theorem new_only_in_free_slots {α : Type} (old new : List α) (n : Nat) :
    (old ++ new).take n = old.take n ++ new.take (n - old.length) := by
  exact List.take_append

example : agree 1 1 80 30 5 = some 1 ∧ agree 1 1 79 79 5 = none ∧ agree 5 5 90 90 5 = none ∧ agree 1 2 90 90 5 = none := by
  decide

/-! ## FR-9.8 (v1.1), D-15, AC-27, AC-33: `main_action` when neither reading is sure

Code: `weakAgreeChoice` in src/utils/judgeCombine.js, the choice branch of `readFirstLook` and `findingOutcome`
of src/utils/judgeCascade.js (not muted, not stopped, judged). A missing or malformed confidence is `none`.
Confidences are whole percents, so 0.799 and 0.499 are float cases of the unit tests. -/

inductive Outcome | warning | hint | nothing
  deriving DecidableEq, Repr

def weak (a b : Nat) (ca cb : Option Nat) (other : Nat) : Option Nat :=
  match ca, cb with
  | some x, some y => if a = b ∧ a ≠ other ∧ 50 ≤ x ∧ 50 ≤ y ∧ x < 80 ∧ y < 80 then some a else none
  | _, _ => none

def mainAction (flagged : Nat → Bool) (a b : Nat) (ca cb : Option Nat) (other : Nat) : Outcome :=
  match agree a b (ca.getD 0) (cb.getD 0) other with
  | some x => if flagged x then .warning else .nothing
  | none =>
    match weak a b ca cb other with
    | some x => if flagged x then .hint else .nothing
    | none => .nothing

theorem weak_iff (a b o x : Nat) (ca cb : Option Nat) :
    weak a b ca cb o = some x ↔
      x = a ∧ a = b ∧ a ≠ o ∧ ∃ p q, ca = some p ∧ cb = some q ∧ 50 ≤ p ∧ 50 ≤ q ∧ p < 80 ∧ q < 80 := by
  unfold weak
  cases ca with
  | none => simp
  | some p =>
    cases cb with
    | none => simp
    | some q =>
      by_cases h : a = b ∧ a ≠ o ∧ 50 ≤ p ∧ 50 ≤ q ∧ p < 80 ∧ q < 80
      · rw [show (match some p, some q with
          | some x, some y => if a = b ∧ a ≠ o ∧ 50 ≤ x ∧ 50 ≤ y ∧ x < 80 ∧ y < 80 then some a else none
          | _, _ => none) = some a from ite_eq_left h]
        constructor
        · intro hx
          exact ⟨(Option.some.inj hx).symm, h.1, h.2.1, p, q, rfl, rfl, h.2.2⟩
        · intro hx
          rw [hx.1]
      · rw [show (match some p, some q with
          | some x, some y => if a = b ∧ a ≠ o ∧ 50 ≤ x ∧ 50 ≤ y ∧ x < 80 ∧ y < 80 then some a else none
          | _, _ => none) = none from ite_eq_right h]
        constructor
        · intro hx
          contradiction
        · intro ⟨_, h1, h2, p', q', hp, hq, h3⟩
          cases hp
          cases hq
          exact absurd ⟨h1, h2, h3⟩ h

/-- AC-27: a Warning exactly when the sure reading is a fault. -/
theorem warning_as_before (flagged : Nat → Bool) (a b o : Nat) (ca cb : Option Nat) :
    mainAction flagged a b ca cb o = .warning ↔
      ∃ x, agree a b (ca.getD 0) (cb.getD 0) o = some x ∧ flagged x = true := by
  unfold mainAction
  cases h : agree a b (ca.getD 0) (cb.getD 0) o with
  | some x => cases hf : flagged x <;> simp [hf]
  | none =>
    cases hw : weak a b ca cb o with
    | none => simp
    | some x => cases hf : flagged x <;> simp [hf]

/-- AC-33, D-15: a Hint exactly when both readings chose the same fault and both confidences are from 50, below 80. -/
theorem hint_iff (flagged : Nat → Bool) (a b o : Nat) (ca cb : Option Nat) :
    mainAction flagged a b ca cb o = .hint ↔
      a = b ∧ a ≠ o ∧ flagged a = true ∧ ∃ x y, ca = some x ∧ cb = some y ∧ 50 ≤ x ∧ 50 ≤ y ∧ x < 80 ∧ y < 80 := by
  unfold mainAction
  cases h : agree a b (ca.getD 0) (cb.getD 0) o with
  | some x =>
    have hn : ¬ ∃ p q, ca = some p ∧ cb = some q ∧ 50 ≤ p ∧ 50 ≤ q ∧ p < 80 ∧ q < 80 := by
      intro ⟨p, q, hp, hq, _, _, h1, h2⟩
      subst hp hq
      rw [show (some p).getD 0 = p from rfl, show (some q).getD 0 = q from rfl,
        needs_one_sure a b p q o h1 h2] at h
      contradiction
    constructor
    · intro hc
      cases hf : flagged x <;> simp [hf] at hc
    · intro hc
      exact absurd hc.2.2.2 hn
  | none =>
    cases hw : weak a b ca cb o with
    | none =>
      constructor
      · intro hc; simp at hc
      · intro ⟨h1, h2, _, h4⟩
        rw [(weak_iff a b o a ca cb).mpr ⟨rfl, h1, h2, h4⟩] at hw
        contradiction
    | some x =>
      obtain ⟨hx, h1, h2, h4⟩ := (weak_iff a b o x ca cb).mp hw
      subst hx
      cases hf : flagged x with
      | false => simp [hf]
      | true =>
        obtain ⟨p, q, hp, hq, h5⟩ := h4
        simp [hf, h2, ← h1]
        exact ⟨p, hp, q, hq, h5⟩

theorem hint_needs_both (flagged : Nat → Bool) (a b o : Nat) (ca cb : Option Nat) (h : ca = none ∨ cb = none) :
    mainAction flagged a b ca cb o ≠ .hint := by
  intro hc
  obtain ⟨_, _, _, x, y, hx, hy, _⟩ := (hint_iff flagged a b o ca cb).mp hc
  cases h with
  | inl h => rw [h] at hx; contradiction
  | inr h => rw [h] at hy; contradiction

theorem differ_nothing (flagged : Nat → Bool) (a b o : Nat) (ca cb : Option Nat) (h : a ≠ b) :
    mainAction flagged a b ca cb o = .nothing := by
  have h1 : agree a b (ca.getD 0) (cb.getD 0) o = none := by simp [agree, h]
  have h2 : weak a b ca cb o = none := by
    unfold weak
    cases ca <;> cases cb <;> simp [h]
  simp [mainAction, h1, h2]

theorem fine_never_finding (flagged : Nat → Bool) (a o : Nat) (ca cb : Option Nat) (h : flagged a = false) :
    mainAction flagged a a ca cb o = .nothing := by
  unfold mainAction
  cases hs : agree a a (ca.getD 0) (cb.getD 0) o with
  | some x =>
    have hx := (agree_same a a (ca.getD 0) (cb.getD 0) o x hs).1
    simp [hx, h]
  | none =>
    cases hw : weak a a ca cb o with
    | none => rfl
    | some x =>
      have hx := ((weak_iff a a o x ca cb).mp hw).1
      simp [hx, h]

theorem weak_symm (a b o : Nat) (ca cb : Option Nat) : weak a b ca cb o = weak b a cb ca o := by
  apply Option.ext
  intro x
  rw [weak_iff, weak_iff]
  constructor <;> intro ⟨hx, h1, h2, p, q, hp, hq, h3, h4, h5, h6⟩
  · exact ⟨hx.trans h1, h1.symm, h1 ▸ h2, q, p, hq, hp, h4, h3, h6, h5⟩
  · exact ⟨hx.trans h1, h1.symm, h1 ▸ h2, q, p, hq, hp, h4, h3, h6, h5⟩

theorem mainAction_symm (flagged : Nat → Bool) (a b o : Nat) (ca cb : Option Nat) :
    mainAction flagged a b ca cb o = mainAction flagged b a cb ca o := by
  unfold mainAction
  rw [agree_symm a b, weak_symm a b]

/-- D-15: a reading below 50, on either side, never gives a Hint. -/
theorem hint_needs_floor (flagged : Nat → Bool) (a b o x : Nat) (ca cb : Option Nat)
    (h : ca = some x ∨ cb = some x) (hx : x < 50) : mainAction flagged a b ca cb o ≠ .hint := by
  intro hc
  obtain ⟨_, _, _, p, q, hp, hq, h1, h2, _⟩ := (hint_iff flagged a b o ca cb).mp hc
  cases h with
  | inl h => rw [h] at hp; cases hp; omega
  | inr h => rw [h] at hq; cases hq; omega

/-- D-15: one below 50 and none from 80 gives nothing. -/
theorem low_is_nothing (flagged : Nat → Bool) (a b o x y : Nat) (h : x < 50 ∨ y < 50) (hx : x < 80) (hy : y < 80) :
    mainAction flagged a b (some x) (some y) o = .nothing := by
  have h1 : agree a b ((some x).getD 0) ((some y).getD 0) o = none := needs_one_sure a b x y o hx hy
  have h2 : weak a b (some x) (some y) o = none := by
    cases hw : weak a b (some x) (some y) o with
    | none => rfl
    | some z =>
      obtain ⟨_, _, _, p, q, hp, hq, h3, h4, _⟩ := (weak_iff a b o z _ _).mp hw
      cases hp
      cases hq
      omega
  unfold mainAction
  rw [h1, h2]

/-- One reading from 80 is a Warning whatever the other one holds, a missing or a low one included. -/
theorem one_sure_warning (flagged : Nat → Bool) (a o x : Nat) (other : Option Nat) (hf : flagged a = true)
    (ha : a ≠ o) (hx : 80 ≤ x) :
    mainAction flagged a a (some x) other o = .warning ∧ mainAction flagged a a other (some x) o = .warning := by
  have h : mainAction flagged a a (some x) other o = .warning := by
    unfold mainAction
    rw [show (some x).getD 0 = x from rfl, one_sure_is_enough a x (other.getD 0) o ha hx]
    simp [hf]
  exact ⟨h, (mainAction_symm flagged a a o other (some x)).trans h⟩

example : mainAction (· == 1) 1 1 (some 50) (some 50) 5 = .hint
    ∧ mainAction (· == 1) 1 1 (some 50) (some 79) 5 = .hint
    ∧ mainAction (· == 1) 1 1 (some 49) (some 79) 5 = .nothing
    ∧ mainAction (· == 1) 1 1 (some 79) (some 49) 5 = .nothing
    ∧ mainAction (· == 1) 1 1 (some 49) (some 80) 5 = .warning
    ∧ mainAction (· == 1) 1 1 (some 30) (some 90) 5 = .warning
    ∧ mainAction (· == 1) 1 1 (some 49) (some 49) 5 = .nothing
    ∧ mainAction (· == 1) 1 1 (some 60) none 5 = .nothing := by
  decide

-- option 1 is a fault, 3 is not, 5 is `other`
example : mainAction (· == 1) 1 1 (some 76) (some 70) 5 = .hint
    ∧ mainAction (· == 1) 1 1 (some 80) none 5 = .warning
    ∧ mainAction (· == 1) 1 1 (some 76) none 5 = .nothing
    ∧ mainAction (· == 1) 1 2 (some 76) (some 70) 5 = .nothing
    ∧ mainAction (· == 1) 3 3 (some 76) (some 70) 5 = .nothing
    ∧ mainAction (· == 5) 5 5 (some 76) (some 70) 5 = .nothing := by
  decide

end Srs24.FirstLook
