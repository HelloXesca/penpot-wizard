/-!
# SRS-24 FR-3.6, FR-3.7, AC-20: what a zoom asks and what it may change

Code: `zoomQuestions` and `mergeZoom` in src/utils/judgeFollowUp.js (Quint `merged` in srs24_follow_up.qnt).
-/
namespace Srs24.Zoom

/-- `n` problems that pointed at the part, `c` of them with an unclear cause that has a list. -/
def zoomQuestions (n c : Nat) : Nat := 2 * n + 2 * c

theorem zoom_questions_le (n c : Nat) (hc : c ≤ n) (hn : n ≤ 3) : zoomQuestions n c ≤ 12 := by
  unfold zoomQuestions; omega

/-- A detail: the cause, the place as the path from the screen (empty: unknown), the impact. -/
structure Detail where
  cause : Option Nat
  place : List Nat
  impact : Option Nat
deriving DecidableEq

/-- FR-3.7. `cause` and `inner` are what the zoom read; `inner` is a path below the part. -/
def merge (old : Detail) (cause : Option Nat) (inner : List Nat) : Detail :=
  { cause := old.cause.or cause
    place := if old.place = [] then [] else old.place ++ inner
    impact := old.impact }

theorem keeps_cause (d : Detail) (c : Option Nat) (i : List Nat) (x : Nat) (h : d.cause = some x) :
    (merge d c i).cause = some x := by
  simp [merge, h]

theorem keeps_impact (d : Detail) (c : Option Nat) (i : List Nat) : (merge d c i).impact = d.impact := rfl

/-- The new place is the old one or a part of it, never another one, and never unknown if it was known. -/
theorem place_inside (d : Detail) (c : Option Nat) (i : List Nat) : d.place <+: (merge d c i).place := by
  unfold merge
  by_cases h : d.place = []
  · simp [h]
  · simp [h]

/-- A failed or unclear zoom changes nothing. -/
theorem nothing_read (d : Detail) : merge d none [] = d := by
  cases d with
  | mk c p i =>
    cases p <;> simp [merge, Option.or_none]

end Srs24.Zoom
