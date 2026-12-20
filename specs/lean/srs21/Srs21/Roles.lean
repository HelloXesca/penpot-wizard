/-!
# SRS-21 FR-5 and FR-4: probable roles and the per-screen summary

A container's probable role is decided from its own size and the kinds of its *surface*
children (FR-3), in this order: button, card, area. Sizes in 1/100 px.

Proved here:
* `role_container`   : only a container gets a role (FR-5.1)
* `button_one_text`  : a probable button holds exactly one text and is at most 64 × 400 px (FR-5.2)
* `card_two_kids`    : a probable card holds at least two layers, one of them a text (FR-5.3)
* `area_has_kids`    : a probable area holds at least one layer (FR-5.4)
* `role_empty`       : a container with no surface children gets no role (FR-5.5)
* `summary_total`    : the per-kind counts of the summary add up to the number of layers (FR-4.1)
-/
namespace Srs21.Roles

inductive Kind where
  | text | container | group | board | image | other
  deriving DecidableEq, Repr

inductive Role where
  | button | card | area
  deriving DecidableEq, Repr

structure Shape where
  w : Int
  h : Int
  container : Bool
  deriving DecidableEq, Repr

/-- FR-5.2 limits, in 1/100 px. -/
def BUTTON_MAX_H : Int := 6400
def BUTTON_MAX_W : Int := 40000

def role (s : Shape) (kids : List Kind) : Option Role :=
  if s.container = false then none
  else if kids = [Kind.text] ∧ s.h ≤ BUTTON_MAX_H ∧ s.w ≤ BUTTON_MAX_W then some Role.button
  else if 2 ≤ kids.length ∧ Kind.text ∈ kids then some Role.card
  else if kids ≠ [] then some Role.area
  else none

theorem role_container (s : Shape) (kids : List Kind) (r : Role) (h : role s kids = some r) :
    s.container = true := by
  unfold role at h
  cases hc : s.container <;> simp_all

theorem button_one_text (s : Shape) (kids : List Kind) (h : role s kids = some Role.button) :
    kids = [Kind.text] ∧ s.h ≤ BUTTON_MAX_H ∧ s.w ≤ BUTTON_MAX_W := by
  unfold role at h
  split at h
  · simp at h
  · split at h
    · assumption
    · split at h
      · simp at h
      · split at h <;> simp at h

theorem card_two_kids (s : Shape) (kids : List Kind) (h : role s kids = some Role.card) :
    2 ≤ kids.length ∧ Kind.text ∈ kids := by
  unfold role at h
  split at h
  · simp at h
  · split at h
    · simp at h
    · split at h
      · assumption
      · split at h <;> simp at h

theorem area_has_kids (s : Shape) (kids : List Kind) (h : role s kids = some Role.area) :
    kids ≠ [] := by
  unfold role at h
  split at h
  · simp at h
  · split at h
    · simp at h
    · split at h
      · simp at h
      · split at h
        · assumption
        · simp at h

theorem role_empty (s : Shape) : role s [] = none := by
  unfold role; split <;> simp_all

/-- FR-4.1: the summary's counts. -/
def countKind (k : Kind) (l : List Kind) : Nat := (l.filter (· == k)).length

theorem summary_total (l : List Kind) :
    countKind .text l + countKind .container l + countKind .group l + countKind .board l
      + countKind .image l + countKind .other l = l.length := by
  induction l with
  | nil => rfl
  | cons k l ih =>
    unfold countKind at *
    cases k <;> simp <;> omega

/-! ## Examples -/
example : role { w := 12000, h := 4000, container := true } [.text] = some .button := by decide
example : role { w := 30000, h := 20000, container := true } [.text, .text, .container] = some .card := by decide
example : role { w := 30000, h := 20000, container := true } [.image] = some .area := by decide
example : role { w := 12000, h := 4000, container := false } [.text] = none := by decide
-- a tall box with one text is not a button
example : role { w := 12000, h := 9000, container := true } [.text] = some .area := by decide

end Srs21.Roles
