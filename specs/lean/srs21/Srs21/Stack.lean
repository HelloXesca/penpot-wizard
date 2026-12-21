import Srs21.Surface

/-!
# SRS-21 FR-3.8 (D-8): stacked containers

Two container siblings are *stacked* when each encloses the other within the tolerance `t`
(their boxes match within `t` on every side). Stacked containers are one object. The siblings
are a list of boxes in processing order: index 0 is the top-most layer. Walking the list, each
container joins the FIRST existing stack (in creation order) whose top it is stacked with;
otherwise it starts a new stack and is its top. `topOf t bs i` is the index of the top of the
stack of sibling `i` (`none` for a non-container or an index out of range).

Proved here for every list of boxes and every tolerance:
* `topOf_total`        : every container sibling is in a stack (FR-3.8)
* `topOf_total_all`    : in a list of containers every index has a top
* `topOf_none_of_not_container` : a non-container is in no stack
* `topOf_top`          : a top is its own top, so every container is in exactly one stack
* `topOf_container`    : a top is a container sibling
* `topOf_stacked_or_self` / `topOf_stacked` : every member is stacked with its top (FR-3.8)
* `topOf_le`           : the top comes first, so it is the top-most member (FR-3.9 names the row after it)
* `topOf_lt_length`    : the top is a sibling
* `tops_not_stacked`   : two different tops are not stacked (a new stack starts only when needed)
* `topOf_first`        : the stack joined is the first one, in creation order, that fits
-/
namespace Srs21.Stack

open Srs21.Surface

/-- FR-3.8: the boxes match within `t` on every side. -/
def stacked (t : Int) (a b : Box) : Prop := encloses t a b ∧ encloses t b a

instance (t : Int) (a b : Box) : Decidable (stacked t a b) := by unfold stacked; infer_instance

theorem stacked_symm {t : Int} {a b : Box} (h : stacked t a b) : stacked t b a := ⟨h.2, h.1⟩

theorem stacked_refl {t : Int} (h : 0 ≤ t) (a : Box) : stacked t a a := by
  unfold stacked encloses; omega

/-- Box `b` is stacked with sibling `j`. -/
def hit (t : Int) (bs : List Box) (b : Box) (j : Nat) : Bool :=
  match bs[j]? with
  | some a => decide (stacked t a b)
  | none => false

/-- The tops of the stacks made by the first `n` siblings, in creation order. -/
def topsUpTo (t : Int) (bs : List Box) : Nat → List Nat
  | 0 => []
  | n + 1 =>
    match bs[n]? with
    | some b =>
      if b.container = true then
        match (topsUpTo t bs n).find? (hit t bs b) with
        | some _ => topsUpTo t bs n
        | none => topsUpTo t bs n ++ [n]
      else topsUpTo t bs n
    | none => topsUpTo t bs n

/-- FR-3.8: the index of the top of the stack of sibling `i`. -/
def topOf (t : Int) (bs : List Box) (i : Nat) : Option Nat :=
  match bs[i]? with
  | some b =>
    if b.container = true then
      match (topsUpTo t bs i).find? (hit t bs b) with
      | some j => some j
      | none => some i
    else none
  | none => none

/-- What it means to be in the list of tops. -/
theorem mem_topsUpTo (t : Int) (bs : List Box) :
    ∀ n j, j ∈ topsUpTo t bs n →
      j < n ∧ ∃ b, bs[j]? = some b ∧ b.container = true ∧
        (topsUpTo t bs j).find? (hit t bs b) = none := by
  intro n
  induction n with
  | zero => intro j h; simp [topsUpTo] at h
  | succ n ih =>
    intro j h
    have old : j ∈ topsUpTo t bs n → j < n + 1 ∧ ∃ b, bs[j]? = some b ∧ b.container = true ∧
        (topsUpTo t bs j).find? (hit t bs b) = none := by
      intro h'
      obtain ⟨h1, h2⟩ := ih j h'
      exact ⟨by omega, h2⟩
    unfold topsUpTo at h
    split at h
    · rename_i b hb
      split at h
      · rename_i hc
        split at h
        · exact old h
        · rename_i hnone
          rcases List.mem_append.mp h with h | h
          · exact old h
          · simp at h; subst h
            exact ⟨by omega, b, hb, hc, hnone⟩
      · exact old h
    · exact old h

/-- A top stays in the list of tops. -/
theorem topsUpTo_mono (t : Int) (bs : List Box) (j : Nat) :
    ∀ n m, j ∈ topsUpTo t bs n → j ∈ topsUpTo t bs (n + m) := by
  intro n m h
  induction m with
  | zero => exact h
  | succ m ih =>
    show j ∈ topsUpTo t bs (n + m + 1)
    unfold topsUpTo
    split
    · split
      · split
        · exact ih
        · exact List.mem_append.mpr (Or.inl ih)
      · exact ih
    · exact ih

/-- The list of tops is in increasing order. -/
theorem topsUpTo_sorted (t : Int) (bs : List Box) :
    ∀ n, (topsUpTo t bs n).Pairwise (· < ·) := by
  intro n
  induction n with
  | zero => simp [topsUpTo]
  | succ n ih =>
    unfold topsUpTo
    split
    · split
      · split
        · exact ih
        · refine List.pairwise_append.mpr ⟨ih, by simp, ?_⟩
          intro a ha b hb
          have := (mem_topsUpTo t bs n a ha).1
          simp at hb; omega
      · exact ih
    · exact ih

/-- FR-3.8: every container sibling is in a stack. -/
theorem topOf_total (t : Int) (bs : List Box) (i : Nat) (b : Box) (hb : bs[i]? = some b)
    (hc : b.container = true) : ∃ j, topOf t bs i = some j := by
  unfold topOf
  simp only [hb, hc, ↓reduceIte]
  split
  · exact ⟨_, rfl⟩
  · exact ⟨_, rfl⟩

/-- In a list of containers every index has a top. -/
theorem topOf_total_all (t : Int) (bs : List Box) (hall : ∀ b ∈ bs, b.container = true)
    (i : Nat) (hi : i < bs.length) : ∃ j, topOf t bs i = some j := by
  have hb : bs[i]? = some bs[i] := List.getElem?_eq_getElem hi
  exact topOf_total t bs i bs[i] hb (hall _ (List.getElem_mem hi))

/-- A non-container is in no stack. -/
theorem topOf_none_of_not_container (t : Int) (bs : List Box) (i : Nat) (b : Box)
    (hb : bs[i]? = some b) (hc : b.container = false) : topOf t bs i = none := by
  unfold topOf
  simp [hb, hc]

/-- The shape of a result: `j` is `i` itself (a new stack) or an earlier top that `i` hits. -/
theorem topOf_cases (t : Int) (bs : List Box) (i j : Nat) (h : topOf t bs i = some j) :
    ∃ b, bs[i]? = some b ∧ b.container = true ∧
      ((j = i ∧ (topsUpTo t bs i).find? (hit t bs b) = none) ∨
       (topsUpTo t bs i).find? (hit t bs b) = some j) := by
  unfold topOf at h
  split at h
  · rename_i b hb
    split at h
    · rename_i hc
      split at h
      · rename_i k hk
        simp at h
        exact ⟨b, hb, hc, Or.inr (h ▸ hk)⟩
      · rename_i hnone
        simp at h
        exact ⟨b, hb, hc, Or.inl ⟨h.symm, hnone⟩⟩
    · simp at h
  · simp at h

/-- A sibling that is its own top is in the list of tops from then on. -/
theorem self_top_mem (t : Int) (bs : List Box) (j n : Nat) (h : topOf t bs j = some j)
    (hn : j < n) : j ∈ topsUpTo t bs n := by
  have hj : j ∈ topsUpTo t bs (j + 1) := by
    obtain ⟨b, hb, hc, hcase⟩ := topOf_cases t bs j j h
    rcases hcase with ⟨_, hnone⟩ | hfind
    · simp [topsUpTo, hb, hc, hnone]
    · have := (mem_topsUpTo t bs j j (List.mem_of_find?_eq_some hfind)).1
      omega
  have := topsUpTo_mono t bs j (j + 1) (n - (j + 1)) hj
  have e : j + 1 + (n - (j + 1)) = n := by omega
  rwa [e] at this

/-- FR-3.9: the top comes first in the list, so it is the top-most member of its stack. -/
theorem topOf_le (t : Int) (bs : List Box) (i j : Nat) (h : topOf t bs i = some j) : j ≤ i := by
  obtain ⟨b, _, _, hcase⟩ := topOf_cases t bs i j h
  rcases hcase with ⟨rfl, _⟩ | hfind
  · exact Nat.le_refl _
  · exact Nat.le_of_lt (mem_topsUpTo t bs i j (List.mem_of_find?_eq_some hfind)).1

/-- FR-3.8: a top is its own top, so every container is in exactly one stack. -/
theorem topOf_top (t : Int) (bs : List Box) (i j : Nat) (h : topOf t bs i = some j) :
    topOf t bs j = some j := by
  obtain ⟨b, _, _, hcase⟩ := topOf_cases t bs i j h
  rcases hcase with ⟨rfl, _⟩ | hfind
  · exact h
  · obtain ⟨_, a, ha, hac, hnone⟩ := mem_topsUpTo t bs i j (List.mem_of_find?_eq_some hfind)
    unfold topOf
    simp [ha, hac, hnone]

/-- A top is a container sibling. -/
theorem topOf_container (t : Int) (bs : List Box) (i j : Nat) (h : topOf t bs i = some j) :
    ∃ a, bs[j]? = some a ∧ a.container = true := by
  obtain ⟨a, ha, hac, _⟩ := topOf_cases t bs j j (topOf_top t bs i j h)
  exact ⟨a, ha, hac⟩

/-- The top is a sibling. -/
theorem topOf_lt_length (t : Int) (bs : List Box) (i j : Nat) (h : topOf t bs i = some j) :
    j < bs.length := by
  obtain ⟨a, ha, _⟩ := topOf_container t bs i j h
  exact (List.getElem?_eq_some_iff.mp ha).1

/-- FR-3.8: a member that is not the top is stacked with the top (any tolerance). -/
theorem topOf_stacked_or_self (t : Int) (bs : List Box) (i j : Nat) (h : topOf t bs i = some j) :
    ∃ a b, bs[j]? = some a ∧ bs[i]? = some b ∧ (j = i ∨ stacked t a b) := by
  obtain ⟨b, hb, _, hcase⟩ := topOf_cases t bs i j h
  rcases hcase with ⟨rfl, _⟩ | hfind
  · exact ⟨b, b, hb, hb, Or.inl rfl⟩
  · have hhit := List.find?_some hfind
    unfold hit at hhit
    cases ha : bs[j]? with
    | none => simp [ha] at hhit
    | some a =>
      simp [ha] at hhit
      exact ⟨a, b, rfl, hb, Or.inr hhit⟩

/-- FR-3.8: every member is stacked with its stack's top (a box matches itself when `0 ≤ t`). -/
theorem topOf_stacked (t : Int) (ht : 0 ≤ t) (bs : List Box) (i j : Nat)
    (h : topOf t bs i = some j) :
    ∃ a b, bs[j]? = some a ∧ bs[i]? = some b ∧ stacked t a b := by
  obtain ⟨a, b, ha, hb, hor⟩ := topOf_stacked_or_self t bs i j h
  rcases hor with rfl | hs
  · have : a = b := by simp_all
    subst this
    exact ⟨a, a, ha, hb, stacked_refl ht a⟩
  · exact ⟨a, b, ha, hb, hs⟩

/-- A sibling that starts a new stack is not stacked with any earlier top. -/
theorem new_top_not_stacked (t : Int) (bs : List Box) (i k : Nat) (a b : Box)
    (hi : topOf t bs i = some i) (hk : topOf t bs k = some k) (hlt : k < i)
    (ha : bs[k]? = some a) (hb : bs[i]? = some b) : ¬ stacked t a b := by
  obtain ⟨b', hb', _, hcase⟩ := topOf_cases t bs i i hi
  have hbb : b' = b := by simp_all
  subst hbb
  have hmem := self_top_mem t bs k i hk hlt
  rcases hcase with ⟨_, hnone⟩ | hfind
  · have := List.find?_eq_none.mp hnone k hmem
    intro hs
    simp [hit, ha, hs] at this
  · have := (mem_topsUpTo t bs i i (List.mem_of_find?_eq_some hfind)).1
    omega

/-- Two different tops are not stacked: a new stack starts only when no existing one fits. -/
theorem tops_not_stacked (t : Int) (bs : List Box) (i k : Nat) (a b : Box)
    (hi : topOf t bs i = some i) (hk : topOf t bs k = some k) (hne : k ≠ i)
    (ha : bs[k]? = some a) (hb : bs[i]? = some b) : ¬ stacked t a b := by
  rcases Nat.lt_or_gt_of_ne hne with hlt | hgt
  · exact new_top_not_stacked t bs i k a b hi hk hlt ha hb
  · intro hs
    exact new_top_not_stacked t bs k i b a hk hi hgt hb ha (stacked_symm hs)

/-- FR-3.8 step 2: the stack joined is the FIRST one, in creation order, that fits. -/
theorem topOf_first (t : Int) (bs : List Box) (i j k : Nat) (a b : Box)
    (h : topOf t bs i = some j) (hk : topOf t bs k = some k) (hlt : k < j)
    (ha : bs[k]? = some a) (hb : bs[i]? = some b) : ¬ stacked t a b := by
  obtain ⟨b', hb', _, hcase⟩ := topOf_cases t bs i j h
  have hbb : b' = b := by simp_all
  subst hbb
  rcases hcase with ⟨rfl, _⟩ | hfind
  · exact new_top_not_stacked t bs j k a b' h hk hlt ha hb
  · have hji := (mem_topsUpTo t bs i j (List.mem_of_find?_eq_some hfind)).1
    have hmem := self_top_mem t bs k i hk (by omega)
    obtain ⟨_, as, cs, heq, hbefore⟩ := List.find?_eq_some_iff_append.mp hfind
    have hsorted := topsUpTo_sorted t bs i
    rw [heq] at hsorted hmem
    have hk_as : k ∈ as := by
      rcases List.mem_append.mp hmem with h1 | h1
      · exact h1
      · rcases List.mem_cons.mp h1 with h2 | h2
        · omega
        · have := (List.pairwise_cons.mp (List.pairwise_append.mp hsorted).2.1).1 k h2
          omega
    have := hbefore k hk_as
    intro hs
    simp [hit, ha, hs] at this

/-! ## Examples (AC-11): `decide` checks them when the file builds. `t` = 200 is 2 px. -/

/-- A card and its same-size copy on top of it: one stack, the top-most is the top. -/
def copy : List Box :=
  [ { x := 1000, y := 1000, w := 20000, h := 10000, z := 1, container := true },
    { x := 1000, y := 1000, w := 20000, h := 10000, z := 0, container := true } ]

example : topOf 200 copy 0 = some 0 := by decide
example : topOf 200 copy 1 = some 0 := by decide

/-- A copy moved by 1 px is still the same object with a 2 px tolerance. -/
def offset1 : List Box :=
  [ { x := 1100, y := 1100, w := 20000, h := 10000, z := 1, container := true },
    { x := 1000, y := 1000, w := 20000, h := 10000, z := 0, container := true } ]

example : topOf 200 offset1 1 = some 0 := by decide

/-- A copy moved by 5 px is another object: two stacks. -/
def offset5 : List Box :=
  [ { x := 1500, y := 1500, w := 20000, h := 10000, z := 1, container := true },
    { x := 1000, y := 1000, w := 20000, h := 10000, z := 0, container := true } ]

example : topOf 200 offset5 0 = some 0 := by decide
example : topOf 200 offset5 1 = some 1 := by decide

/-- A chain in 1.5 px steps: A~B and B~C but A≁C (3 px apart). B joins A's stack; C is stacked
only with B, which is not a top, so C starts its own stack: {A, B} and {C}. The text between
them is in no stack, and neither is an index outside the list. -/
def chain : List Box :=
  [ { x := 1000, y := 1000, w := 20000, h := 10000, z := 3, container := true },
    { x := 1150, y := 1000, w := 20000, h := 10000, z := 2, container := true },
    { x := 1100, y := 1100, w := 5000, h := 2000, z := 1, container := false },
    { x := 1300, y := 1000, w := 20000, h := 10000, z := 0, container := true } ]

example : topOf 200 chain 1 = some 0 := by decide
example : topOf 200 chain 2 = none := by decide
example : topOf 200 chain 3 = some 3 := by decide
example : topOf 200 chain 4 = none := by decide

end Srs21.Stack
