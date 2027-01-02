/-! SRS-10 FR-4.4 and FR-4.5: which paints a colour change may write, and which scopes are taken.
Code: `sameOpacity`, `rewriteEntries`, `rewriteText` and `resolveScope` in `src/plugin/api10/designSystem.js`.
Opacities are in thousandths; a paint has one for each stop of its gradient, else one. -/

namespace Srs10

/-- The test before a write: every opacity of the old paint is every opacity of the new one. -/
def sameOpacity (old new : List Nat) : Bool := old.all fun a => new.all fun b => a == b

/-- The paint after the call: the new one when the test passes, else the old one. -/
def written (old new : List Nat) : List Nat := if sameOpacity old new then new else old

/-- FR-4.4: after the call no opacity is one that the paint did not have. -/
theorem opacity_never_new (old new : List Nat) (h : old ≠ []) : ∀ b ∈ written old new, b ∈ old := by
  intro b hb
  unfold written at hb
  split at hb
  · rename_i same
    cases old with
    | nil => exact absurd rfl h
    | cons a rest =>
      simp only [sameOpacity, List.all_cons, Bool.and_eq_true, List.all_eq_true, beq_iff_eq] at same
      have := same.1 b hb
      exact this ▸ List.mem_cons_self
  · exact hb

/-- A fill of a text. `link` is the library colour it follows. -/
structure Paint where
  colour : Nat
  opacity : Nat
  link : Option Nat
  deriving DecidableEq

/-- What is written for one fill when `colour`, not linked, is replaced by the library paint `new`. -/
def relink (colour : Nat) (new p : Paint) : Paint :=
  if p.colour = colour ∧ p.link = none ∧ p.opacity = new.opacity then new else p

/-- A text: the fills of each of its stretches. -/
def relinkText (colour : Nat) (new : Paint) (text : List (List Paint)) : List (List Paint) :=
  text.map (·.map (relink colour new))

/-- FR-4.4: no stretch and no fill of a text is added or removed. -/
theorem text_keeps_stretches (c : Nat) (new : Paint) (t : List (List Paint)) :
    (relinkText c new t).map List.length = t.map List.length := by
  simp [relinkText, Function.comp_def]

/-- FR-4.4: a fill of another colour, or linked already, stays as it is. -/
theorem other_paints_stay (c : Nat) (new p : Paint) (h : p.colour ≠ c ∨ p.link ≠ none) : relink c new p = p := by
  unfold relink
  split
  · rename_i same
    rcases h with h | h
    · exact absurd same.1 h
    · exact absurd same.2.1 h
  · rfl

/-- FR-4.4: no fill of a text changes its opacity. -/
theorem text_opacity_unchanged (c : Nat) (new p : Paint) : (relink c new p).opacity = p.opacity := by
  unfold relink
  split
  · rename_i same
    exact same.2.2.symm
  · rfl

structure Scope where
  unknownKey : Bool
  shapeIds : Nat
  page : Bool
  selection : Bool

inductive Target | openPage | named | refused
  deriving DecidableEq

/-- `none`: no scope was given. -/
def resolve : Option Scope → Target
  | none => .openPage
  | some s =>
    if s.unknownKey then .refused
    else if s.selection || s.page || decide (0 < s.shapeIds) then .named
    else .refused

/-- FR-4.5: only a call without a scope means the open page by default. -/
theorem open_page_only_without_scope (s : Option Scope) : resolve s = .openPage ↔ s = none := by
  cases s with
  | none => simp [resolve]
  | some s =>
    have never : resolve (some s) ≠ .openPage := by
      intro h
      simp only [resolve] at h
      split at h
      · cases h
      · split at h <;> cases h
    constructor
    · intro h
      exact absurd h never
    · intro h
      cases h

/-- FR-4.5: an empty or unknown scope is refused. -/
theorem names_nothing_refused : resolve (some ⟨false, 0, false, false⟩) = .refused := by decide
theorem unknown_refused (n p sel) : resolve (some ⟨true, n, p, sel⟩) = .refused := by simp [resolve]

end Srs10
