/-!
# SRS-15 rule B-7: visual balance (FR-14)

Each shape is a weight `w` (area × luminance difference from the background, computed by
the code) at the x of its centre, relative to the board's left edge. The board is `W` wide.
`moment` is Σ w · (2x − W): zero when the centre of mass is in the middle. The code
reports the board when the centre of mass is more than `tol` of the width from the middle,
that is when |moment| > limit with limit = 2 · tol · W · Σw (computed by the code).
-/
namespace Srs15.Balance

def moment (W : Int) : List (Int × Int) → Int
  | [] => 0
  | (x, w) :: ps => w * (2 * x - W) + moment W ps

/-- FR-14.2 -/
def offBalance (limit m : Int) : Bool := decide (limit < m) || decide (limit < -m)

/-- Mirror image of a shape in the board's vertical middle line. -/
def mirrorP (W : Int) (p : Int × Int) : Int × Int := (W - p.1, p.2)

theorem moment_append (W : Int) (ps qs : List (Int × Int)) :
    moment W (ps ++ qs) = moment W ps + moment W qs := by
  induction ps with
  | nil => simp [moment]
  | cons p ps ih => obtain ⟨x, w⟩ := p; simp only [List.cons_append, moment, ih]; omega

/-- The mirror image of a design has the opposite moment. -/
theorem moment_mirror (W : Int) (ps : List (Int × Int)) :
    moment W (ps.map (mirrorP W)) = - moment W ps := by
  induction ps with
  | nil => simp [moment]
  | cons p ps ih =>
    obtain ⟨x, w⟩ := p
    simp only [List.map, mirrorP, moment] at *
    rw [ih, show 2 * (W - x) - W = -(2 * x - W) by omega, Int.mul_neg]; omega

/-- So the mirror image of a design gets the same verdict (heavy left ↔ heavy right). -/
theorem mirror_same_verdict (W limit : Int) (ps : List (Int × Int)) :
    offBalance limit (moment W (ps.map (mirrorP W))) = offBalance limit (moment W ps) := by
  rw [moment_mirror]; simp only [offBalance, Int.neg_neg, Bool.or_comm]

/-- A mirror-symmetric design (every shape with its mirror twin) is balanced. -/
theorem symmetric_design_quiet (W limit : Int) (hl : 0 ≤ limit) (ps : List (Int × Int)) :
    offBalance limit (moment W (ps ++ ps.map (mirrorP W))) = false := by
  rw [moment_append, moment_mirror]; simp [offBalance]; omega

/-- A warning means the centre of mass really is off by more than the limit. -/
theorem flagged_sound (limit m : Int) (h : offBalance limit m = true) : limit < m ∨ limit < -m := by
  simp [offBalance] at h; exact h

/-- A unit's summary for balance: total weight and weight × x. A parent unit can be judged
    from its parts' summaries without walking their shapes again (FR-19.3). -/
def summary : List (Int × Int) → Int × Int
  | [] => (0, 0)
  | (x, w) :: ps => (w + (summary ps).1, w * x + (summary ps).2)

/-- The moment is determined by the summary. -/
theorem moment_eq_summary (W : Int) (ps : List (Int × Int)) :
    moment W ps = 2 * (summary ps).2 - W * (summary ps).1 := by
  induction ps with
  | nil => simp [moment, summary]
  | cons p ps ih =>
    obtain ⟨x, w⟩ := p
    simp only [moment, summary, ih, Int.mul_sub, Int.mul_add]
    rw [Int.mul_left_comm w 2 x, Int.mul_comm w W]; omega

/-- FR-19.3: the whole's summary is the sum of its parts' summaries. -/
theorem summary_append (ps qs : List (Int × Int)) :
    summary (ps ++ qs) = ((summary ps).1 + (summary qs).1, (summary ps).2 + (summary qs).2) := by
  induction ps with
  | nil => simp [summary]
  | cons p ps ih =>
    obtain ⟨x, w⟩ := p
    simp only [List.cons_append, summary, ih, Prod.mk.injEq]; omega

/-- So the whole's balance comes exactly from its parts' summaries (FR-19.3). -/
theorem whole_from_parts (W : Int) (ps qs : List (Int × Int)) :
    moment W (ps ++ qs) =
      2 * ((summary ps).2 + (summary qs).2) - W * ((summary ps).1 + (summary qs).1) := by
  rw [moment_eq_summary, summary_append]

/-- Witness: a 300 wide board, a heavy image on the left (x 94, weight 80) and a light badge
    far right (x 262, weight 50): moment = 80·(−112) + 50·224 = 2240, small next to a limit
    for 5% (2·0.05·300·130 = 3900). With the badge in the middle it is off balance. -/
example : offBalance 3900 (moment 300 [(94, 80), (262, 50)]) = false := by decide
example : offBalance 3900 (moment 300 [(94, 80), (150, 50)]) = true := by decide

end Srs15.Balance
