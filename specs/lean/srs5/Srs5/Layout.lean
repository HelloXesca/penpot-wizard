/-
SRS-5 FR-3: layer-order and clipping checks. Abstract model of `analyzeLayout` in
src/plugin/layoutCheck.js.

What is modelled exactly:
  * shapes in paint order (index = paint position; a shape painted later is on top),
  * a content shape `c` and the shapes painted after it (`later`),
  * the candidate covering set used by the code (`above`): later shapes that are opaque, not
    inside `c` (c's own children belong on top) and that overlap `c`,
  * integer, axis-aligned rectangles.
What is abstracted: the code reports `covered` only when the sampled coverage of `c` by the
candidate set is >= 25%. The model's `flagged` means "the candidate set is non-empty", which is
a necessary condition for the report. So a theorem "not flagged" implies "not reported" (no false
positive), and full containment is proven to put the shape in the candidate set; the code then
samples every grid point inside it (coverage = 1), which the unit tests check.
-/
namespace Srs5.Layout

structure Rect where
  x : Int
  y : Int
  w : Int
  h : Int
  deriving DecidableEq, Repr

/-- Open overlap (shapes that only touch do not overlap). -/
def overlaps (a b : Rect) : Prop :=
  a.x < b.x + b.w ∧ b.x < a.x + a.w ∧ a.y < b.y + b.h ∧ b.y < a.y + a.h

instance (a b : Rect) : Decidable (overlaps a b) := by unfold overlaps; infer_instance

/-- `b` fully contains `a`. -/
def contains (b a : Rect) : Prop :=
  b.x ≤ a.x ∧ a.x + a.w ≤ b.x + b.w ∧ b.y ≤ a.y ∧ a.y + a.h ≤ b.y + b.h

structure Shape where
  id : Nat
  solid : Bool    -- JS `opaque` (renamed: `opaque` is a Lean keyword)
  anc : List Nat   -- ids of the shape's ancestors
  r : Rect
  deriving Repr

/-- A shape painted after `c` that can hide it. -/
def candidate (c o : Shape) : Prop :=
  o.solid = true ∧ c.id ∉ o.anc ∧ overlaps c.r o.r

instance (c o : Shape) : Decidable (candidate c o) := by unfold candidate; infer_instance

/-- The code's `above` list for `c`. -/
def above (c : Shape) (later : List Shape) : List Shape :=
  later.filter (fun o => decide (candidate c o))

def flagged (c : Shape) (later : List Shape) : Bool := !(above c later).isEmpty

theorem flagged_iff (c : Shape) (later : List Shape) :
    flagged c later = true ↔ ∃ o ∈ later, candidate c o := by
  unfold flagged above
  constructor
  · intro h
    cases hl : later.filter (fun o => decide (candidate c o)) with
    | nil => simp [hl] at h
    | cons o rest =>
      have : o ∈ later.filter (fun o => decide (candidate c o)) := by simp [hl]
      simp only [List.mem_filter, decide_eq_true_eq] at this
      exact ⟨o, this.1, this.2⟩
  · rintro ⟨o, ho, hc⟩
    cases hl : later.filter (fun o => decide (candidate c o)) with
    | nil =>
      have : o ∈ later.filter (fun o => decide (candidate c o)) := by
        simp only [List.mem_filter, decide_eq_true_eq]; exact ⟨ho, hc⟩
      simp [hl] at this
    | cons _ _ => simp

/-- FR-3.1 (no false positive for the right order): if every opaque shape painted after `c`
    that overlaps it is inside `c`, `c` is not reported as covered. -/
theorem right_order_quiet (c : Shape) (later : List Shape)
    (h : ∀ o ∈ later, o.solid = true → overlaps c.r o.r → c.id ∈ o.anc) :
    flagged c later = false := by
  cases hf : flagged c later
  · rfl
  · obtain ⟨o, ho, hop, hnot, hov⟩ := (flagged_iff c later).1 hf
    exact absurd (h o ho hop hov) hnot

/-- FR-3.2: c's own children never count, whatever they look like. -/
theorem own_children_ignored (c : Shape) (later : List Shape)
    (h : ∀ o ∈ later, c.id ∈ o.anc) : flagged c later = false :=
  right_order_quiet c later (fun o ho _ _ => h o ho)

/-- Containment of a non-empty rectangle implies overlap. -/
theorem contains_overlaps (a b : Rect) (hw : a.w > 0) (hh : a.h > 0) (hc : contains b a) :
    overlaps a b := by
  unfold contains at hc; unfold overlaps; omega

/-- FR-3.1 (wrong order is caught): an opaque shape painted after `c`, not inside it, that fully
    contains `c` puts `c` in the report candidates (the code then measures coverage 1 = error). -/
theorem full_cover_flagged (c o : Shape) (later : List Shape) (ho : o ∈ later)
    (hop : o.solid = true) (hn : c.id ∉ o.anc) (hw : c.r.w > 0) (hh : c.r.h > 0)
    (hc : contains o.r c.r) : flagged c later = true :=
  (flagged_iff c later).2 ⟨o, ho, hop, hn, contains_overlaps _ _ hw hh hc⟩

/-- FR-3.4 (the suggested fix works): bringing `c` above everything leaves nothing painted after
    it, so it is not reported. Within nested boards the fix must raise `c`, or its board, above
    the covering shape's subtree; the model states the top-level case. -/
theorem bring_to_front_fixes (c : Shape) : flagged c [] = false := by
  rfl

/-- Removing the covering shapes (or sending them behind `c`) also clears the report. -/
theorem send_back_fixes (c : Shape) (later : List Shape) :
    flagged c (later.filter (fun o => !decide (candidate c o))) = false := by
  apply right_order_quiet
  intro o ho hop hov
  simp only [List.mem_filter, Bool.not_eq_true', decide_eq_false_iff_not] at ho
  exact Decidable.byContradiction fun hn => ho.2 ⟨hop, hn, hov⟩

/-! FR-3.3: clipping. A content shape is reported as clipped when its rectangle is not inside
    the clip rectangle of its clipping board ancestors. -/

def clipped (clip c : Rect) : Prop := ¬ contains clip c

/-- Content fully inside its clip rect is never reported as clipped. -/
theorem inside_not_clipped (clip c : Rect) (h : contains clip c) : ¬ clipped clip c := by
  unfold clipped; exact fun hn => hn h

/-- Non-vacuity: a concrete wrong order is flagged, and the right order is not. -/
def label : Shape := ⟨1, false, [10], ⟨20, 20, 100, 24⟩⟩
def cardBg : Shape := ⟨2, true, [10], ⟨0, 0, 200, 100⟩⟩

example : flagged label [cardBg] = true := by decide
example : flagged label [] = false := by decide

end Srs5.Layout
