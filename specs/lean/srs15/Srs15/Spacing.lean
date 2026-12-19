/-!
# SRS-15 rule B-3: almost even spacing (FR-4)

Three or more siblings in a row (or column) whose gaps are almost, but not exactly, equal.
Model of `unevenGaps` in the planned `src/plugin/beautyLint.js`. Shapes on the axis are
`(position, size)` pairs, sorted. Units: 1/100 px; two gaps "differ" when they differ by more
than `eps` (FR-1.4: 0.05 px = 5). Which siblings form a row (FR-4.1) is not modelled.
-/
namespace Srs15.Spacing

/-- Gaps between consecutive shapes of a sorted row. -/
def gaps : List (Int × Int) → List Int
  | a :: b :: rest => (b.1 - (a.1 + a.2)) :: gaps (b :: rest)
  | _ => []

/-- FR-4.2: warn when every pair of gaps is within `tol` and some pair differs by more
    than `eps`. -/
def uneven (eps tol : Int) (gs : List Int) : Bool :=
  gs.any (fun a => gs.any (fun b => decide (eps < a - b))) &&
    gs.all (fun a => gs.all (fun b => decide (a - b ≤ tol)))

/-- FR-1.4: gaps that differ only by float noise (at most `eps`) are never reported. -/
theorem below_eps_quiet' (eps tol : Int) (gs : List Int)
    (h : ∀ a ∈ gs, ∀ b ∈ gs, a - b ≤ eps) : uneven eps tol gs = false := by
  have : gs.any (fun a => gs.any (fun b => decide (eps < a - b))) = false := by
    rw [List.any_eq_false]; intro a ha
    simp only [Bool.not_eq_true]
    rw [List.any_eq_false]; intro b hb
    have := h a ha b hb
    simp; omega
  unfold uneven; rw [this]; rfl

/-- Equal gaps are never reported. -/
theorem equal_quiet (eps tol g : Int) (he : 0 ≤ eps) (gs : List Int) (h : ∀ a ∈ gs, a = g) :
    uneven eps tol gs = false :=
  below_eps_quiet' eps tol gs (fun a ha b hb => by rw [h a ha, h b hb]; omega)

/-- Gaps that differ by more than `tol` somewhere are taken as intended grouping. -/
theorem grouped_quiet (eps tol : Int) (gs : List Int) (a b : Int) (ha : a ∈ gs) (hb : b ∈ gs)
    (h : tol < a - b) : uneven eps tol gs = false := by
  have : gs.all (fun a => gs.all (fun b => decide (a - b ≤ tol))) = false := by
    cases hc : gs.all (fun a => gs.all (fun b => decide (a - b ≤ tol)))
    · rfl
    · simp only [List.all_eq_true, decide_eq_true_eq] at hc
      have := hc a ha b hb; omega
  unfold uneven; rw [this]; simp

/-- A warning means some two gaps really differ, by more than `eps`. -/
theorem flagged_sound (eps tol : Int) (gs : List Int) (h : uneven eps tol gs = true) :
    ∃ a ∈ gs, ∃ b ∈ gs, eps < a - b := by
  simp only [uneven, Bool.and_eq_true, List.any_eq_true, decide_eq_true_eq] at h
  exact h.1

/-- Reading the row from the other end gives the same verdict. -/
theorem reverse_same (eps tol : Int) (gs : List Int) :
    uneven eps tol gs.reverse = uneven eps tol gs := by
  simp [uneven, List.any_reverse, List.all_reverse]

def shift (d : Int) (p : Int × Int) : Int × Int := (p.1 + d, p.2)

/-- Moving the whole row changes no gap. -/
theorem gaps_translate (d : Int) : ∀ xs : List (Int × Int), gaps (xs.map (shift d)) = gaps xs
  | [] => rfl
  | [_] => rfl
  | a :: b :: rest => by
    have ih := gaps_translate d (b :: rest)
    simp only [List.map] at ih ⊢
    rw [gaps, gaps, ih]
    simp only [shift]
    congr 1; omega

/-- Witness (1/100 px): gaps 16, 16, 19 px with tolerance 4 are reported; 16, 16, 16 are not;
    16, 16.03, 16 (float noise) are not; 16, 16, 48 (two groups) are not. -/
example : uneven 5 400 [1600, 1600, 1900] = true := by decide
example : uneven 5 400 [1600, 1600, 1600] = false := by decide
example : uneven 5 400 [1600, 1603, 1600] = false := by decide
example : uneven 5 400 [1600, 1600, 4800] = false := by decide
example : gaps [(0, 10000), (11600, 10000), (23200, 10000), (35100, 10000)] = [1600, 1600, 1900] := by decide

end Srs15.Spacing
