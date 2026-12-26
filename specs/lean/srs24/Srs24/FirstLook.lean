/-!
# SRS-24 FR-2.4 (as FR-9.1 uses it), FR-9.8, AC-27: two readings of a choice, and the order of J-4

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

end Srs24.FirstLook
