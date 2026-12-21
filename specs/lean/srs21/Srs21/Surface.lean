/-!
# SRS-21 FR-3: the surface parent of a layer

Siblings under one real parent (a page, board or group) are a list of boxes in 1/100 px.
A layer's *surface parent* is the sibling that encloses it (within a tolerance `t`), may be a
container (FR-3.2), and is strictly *bigger* in the order `keyLt` (area, then stacking index).
Among those candidates the smallest one in `keyLt` is chosen (FR-3.3).

Proved here for every list of boxes and every tolerance:
* `parent_eligible`  : a chosen parent is a container that encloses the layer (FR-3.1, FR-3.2)
* `parent_minimal`   : no candidate is smaller than the chosen parent (FR-3.3)
* `parent_none`      : no parent only when there is no candidate (FR-3.4)
* `parent_ne_self`   : a layer is never its own parent
* `ancestor_ne_self` : following parents never comes back to the start: the surface view is a
                       forest, so every layer is shown exactly once (FR-3.5)
* `non_container_childless` : a text, group or board is never a surface parent (FR-3.2)
-/
namespace Srs21.Surface

structure Box where
  x : Int
  y : Int
  w : Int
  h : Int
  /-- stacking index among the siblings (distinct per sibling; higher = in front) -/
  z : Nat
  /-- FR-3.2: may be a surface parent (a visible, filled or stroked rectangle, ellipse or image) -/
  container : Bool
  deriving DecidableEq, Repr

def area (b : Box) : Int := b.w * b.h

/-- FR-3.3: the order on candidates: smaller area first, then lower stacking index. -/
def keyLt (a b : Box) : Prop := area a < area b ∨ (area a = area b ∧ a.z < b.z)

instance (a b : Box) : Decidable (keyLt a b) := by unfold keyLt; infer_instance

theorem keyLt_irrefl (a : Box) : ¬ keyLt a a := by
  unfold keyLt; intro h; rcases h with h | ⟨_, h⟩ <;> omega

theorem keyLt_trans {a b c : Box} (h1 : keyLt a b) (h2 : keyLt b c) : keyLt a c := by
  unfold keyLt at *
  generalize area a = A at *
  generalize area b = B at *
  generalize area c = C at *
  rcases h1 with h1 | ⟨h1, h1'⟩ <;> rcases h2 with h2 | ⟨h2, h2'⟩
  · left; omega
  · left; omega
  · left; omega
  · right; exact ⟨by omega, by omega⟩

/-- FR-3.1: `p` encloses `c` within the tolerance `t` on every side. -/
def encloses (t : Int) (p c : Box) : Prop :=
  p.x - t ≤ c.x ∧ c.x + c.w ≤ p.x + p.w + t ∧ p.y - t ≤ c.y ∧ c.y + c.h ≤ p.y + p.h + t

instance (t : Int) (p c : Box) : Decidable (encloses t p c) := by unfold encloses; infer_instance

/-- Sibling `j` is a candidate surface parent for sibling `i`. -/
def eligible (t : Int) (bs : List Box) (i j : Nat) : Bool :=
  match bs[i]?, bs[j]? with
  | some c, some p => p.container && decide (encloses t p c) && decide (keyLt c p)
  | _, _ => false

/-- `k` comes before `j` in the candidate order. -/
def lt (bs : List Box) (k j : Nat) : Bool :=
  match bs[k]?, bs[j]? with
  | some a, some b => decide (keyLt a b)
  | _, _ => false

def step (t : Int) (bs : List Box) (i : Nat) (best : Option Nat) (k : Nat) : Option Nat :=
  if eligible t bs i k then
    match best with
    | none => some k
    | some j => if lt bs k j then some k else some j
  else best

/-- FR-3.3: the surface parent of sibling `i` (the smallest candidate), if any. -/
def parent (t : Int) (bs : List Box) (i : Nat) : Option Nat :=
  (List.range bs.length).foldl (step t bs i) none

theorem lt_irrefl (bs : List Box) (j : Nat) : lt bs j j = false := by
  unfold lt
  cases h : bs[j]? with
  | none => rfl
  | some a => simp [keyLt_irrefl]

theorem lt_trans (bs : List Box) {a b c : Nat} (h1 : lt bs a b = true) (h2 : lt bs b c = true) :
    lt bs a c = true := by
  unfold lt at *
  cases ha : bs[a]? <;> cases hb : bs[b]? <;> cases hc : bs[c]? <;> simp_all
  exact keyLt_trans h1 h2

/-- Loop invariant: `best` is the smallest candidate among the indices `pre` seen so far. -/
def Inv (t : Int) (bs : List Box) (i : Nat) (pre : List Nat) : Option Nat → Prop
  | none => ∀ k ∈ pre, eligible t bs i k = false
  | some j => eligible t bs i j = true ∧ ∀ k ∈ pre, eligible t bs i k = true → lt bs k j = false

theorem step_inv (t : Int) (bs : List Box) (i : Nat) (pre : List Nat) (best : Option Nat) (k : Nat)
    (h : Inv t bs i pre best) : Inv t bs i (pre ++ [k]) (step t bs i best k) := by
  unfold step
  by_cases he : eligible t bs i k = true
  · simp only [he, ↓reduceIte]
    cases best with
    | none =>
      refine ⟨he, ?_⟩
      intro k' hk' he'
      rcases List.mem_append.mp hk' with hk' | hk'
      · have := h k' hk'; simp_all
      · simp at hk'; subst hk'; exact lt_irrefl bs k'
    | some j =>
      obtain ⟨hj, hmin⟩ := h
      by_cases hl : lt bs k j = true
      · simp only [hl, ↓reduceIte]
        refine ⟨he, ?_⟩
        intro k' hk' he'
        rcases List.mem_append.mp hk' with hk' | hk'
        · cases hx : lt bs k' k with
          | false => rfl
          | true =>
            have := hmin k' hk' he'
            have := lt_trans bs hx hl
            simp_all
        · simp at hk'; subst hk'; exact lt_irrefl bs k'
      · have hl' : lt bs k j = false := by simpa using hl
        simp only [hl', Bool.false_eq_true, ↓reduceIte]
        refine ⟨hj, ?_⟩
        intro k' hk' he'
        rcases List.mem_append.mp hk' with hk' | hk'
        · exact hmin k' hk' he'
        · simp at hk'; subst hk'; exact hl'
  · have he' : eligible t bs i k = false := by simpa using he
    simp only [he', Bool.false_eq_true, ↓reduceIte]
    cases best with
    | none =>
      intro k' hk'
      rcases List.mem_append.mp hk' with hk' | hk'
      · exact h k' hk'
      · simp at hk'; subst hk'; exact he'
    | some j =>
      obtain ⟨hj, hmin⟩ := h
      refine ⟨hj, ?_⟩
      intro k' hk' he''
      rcases List.mem_append.mp hk' with hk' | hk'
      · exact hmin k' hk' he''
      · simp at hk'; subst hk'; simp_all

theorem fold_inv (t : Int) (bs : List Box) (i : Nat) :
    ∀ (l pre : List Nat) (best : Option Nat), Inv t bs i pre best →
      Inv t bs i (pre ++ l) (l.foldl (step t bs i) best) := by
  intro l
  induction l with
  | nil => intro pre best h; simpa using h
  | cons k l ih =>
    intro pre best h
    have := ih (pre ++ [k]) (step t bs i best k) (step_inv t bs i pre best k h)
    simpa using this

theorem parent_inv (t : Int) (bs : List Box) (i : Nat) :
    Inv t bs i (List.range bs.length) (parent t bs i) := by
  have := fold_inv t bs i (List.range bs.length) [] none (by intro k hk; simp at hk)
  simpa [parent] using this

/-- Every candidate is a sibling (an index of the list). -/
theorem eligible_lt_length {t : Int} {bs : List Box} {i k : Nat} (h : eligible t bs i k = true) :
    k < bs.length := by
  unfold eligible at h
  cases hi : bs[i]? <;> cases hk : bs[k]? <;> simp_all
  exact (List.getElem?_eq_some_iff.mp hk).1

/-- FR-3.1, FR-3.2: the parent is a container sibling that encloses the layer and is bigger. -/
theorem parent_eligible (t : Int) (bs : List Box) (i j : Nat) (h : parent t bs i = some j) :
    ∃ c p, bs[i]? = some c ∧ bs[j]? = some p ∧ p.container = true ∧ encloses t p c ∧ keyLt c p := by
  have hinv := parent_inv t bs i
  rw [h] at hinv
  have he := hinv.1
  unfold eligible at he
  cases hi : bs[i]? <;> cases hj : bs[j]? <;> simp_all

/-- FR-3.3: no candidate comes before the chosen parent. -/
theorem parent_minimal (t : Int) (bs : List Box) (i j k : Nat) (h : parent t bs i = some j)
    (hk : eligible t bs i k = true) : lt bs k j = false := by
  have hinv := parent_inv t bs i
  rw [h] at hinv
  exact hinv.2 k (List.mem_range.mpr (eligible_lt_length hk)) hk

/-- FR-3.4: a layer has no surface parent only when it has no candidate. -/
theorem parent_none (t : Int) (bs : List Box) (i k : Nat) (h : parent t bs i = none) :
    eligible t bs i k = false := by
  have hinv := parent_inv t bs i
  rw [h] at hinv
  cases he : eligible t bs i k with
  | false => rfl
  | true => have := hinv k (List.mem_range.mpr (eligible_lt_length he)); simp_all

/-- FR-3.2: a sibling that may not be a container (text, group, board, …) is never a parent. -/
theorem non_container_childless (t : Int) (bs : List Box) (i j : Nat) (p : Box)
    (hp : bs[j]? = some p) (hc : p.container = false) : parent t bs i ≠ some j := by
  intro h
  obtain ⟨_, p', _, hj, hcont, _⟩ := parent_eligible t bs i j h
  simp_all

/-- The parent is strictly later in the candidate order. -/
theorem parent_lt (t : Int) (bs : List Box) (i j : Nat) (h : parent t bs i = some j) :
    lt bs i j = true := by
  obtain ⟨c, p, hi, hj, _, _, hk⟩ := parent_eligible t bs i j h
  unfold lt; simp [hi, hj, hk]

theorem parent_ne_self (t : Int) (bs : List Box) (i : Nat) : parent t bs i ≠ some i := by
  intro h
  have := parent_lt t bs i i h
  simp [lt_irrefl] at this

/-- The `n`-th surface ancestor (`n = 0` is the layer itself). -/
def ancestor (t : Int) (bs : List Box) : Nat → Nat → Option Nat
  | 0, i => some i
  | n + 1, i => (ancestor t bs n i).bind (parent t bs)

theorem ancestor_lt (t : Int) (bs : List Box) (i : Nat) :
    ∀ n j, ancestor t bs (n + 1) i = some j → lt bs i j = true := by
  intro n
  induction n with
  | zero =>
    intro j h
    simp [ancestor] at h
    exact parent_lt t bs i j h
  | succ n ih =>
    intro j h
    simp only [ancestor] at h ih
    cases ha : ancestor t bs n i with
    | none => simp [ha] at h
    | some m =>
      simp [ha] at h ih
      cases hp : parent t bs m with
      | none => simp [hp] at h
      | some m' =>
        simp [hp] at h
        exact lt_trans bs (ih m' hp) (parent_lt t bs m' j h)

/-- FR-3.5: no layer is its own surface ancestor, so the surface view is a forest and each
layer appears in it exactly once. -/
theorem ancestor_ne_self (t : Int) (bs : List Box) (i n : Nat) :
    ancestor t bs (n + 1) i ≠ some i := by
  intro h
  have := ancestor_lt t bs i n i h
  simp [lt_irrefl] at this

/-! ## Examples (FR-3.6): `decide` checks them when the file builds. -/

/-- A filled rectangle around a text: the text's surface parent is the rectangle. -/
def card : List Box :=
  [ { x := 0, y := 0, w := 20000, h := 10000, z := 0, container := true },   -- card background
    { x := 1000, y := 1000, w := 8000, h := 2000, z := 1, container := false }, -- title text
    { x := 1000, y := 6000, w := 6000, h := 3000, z := 2, container := true },  -- button rectangle
    { x := 1500, y := 6500, w := 5000, h := 2000, z := 3, container := false } ] -- button label

example : parent 200 card 1 = some 0 := by decide
example : parent 200 card 2 = some 0 := by decide
example : parent 200 card 3 = some 2 := by decide   -- the smallest enclosing box wins
example : parent 200 card 0 = none := by decide

/-- A text that pokes out of the rectangle by 1 px is inside with a 2 px tolerance, not with 0. -/
def nudged : List Box :=
  [ { x := 0, y := 0, w := 10000, h := 4000, z := 0, container := true },
    { x := -100, y := 500, w := 5000, h := 2000, z := 1, container := false } ]

example : parent 200 nudged 1 = some 0 := by decide
example : parent 0 nudged 1 = none := by decide

/-- A text is never a parent, even when it is bigger. -/
def bigText : List Box :=
  [ { x := 0, y := 0, w := 10000, h := 10000, z := 0, container := false },
    { x := 100, y := 100, w := 100, h := 100, z := 1, container := true } ]

example : parent 200 bigText 1 = none := by decide

end Srs21.Surface
