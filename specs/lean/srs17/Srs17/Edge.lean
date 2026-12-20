/-!
# SRS-17 rules Q-2 and Q-5: too close to an edge, crowded neighbours (FR-3, FR-6)

A distance `d` (1/100 px) between a part and its unit's edge (Q-2), or between two neighbouring
boxes (Q-5), is crowded when it is more than `eps` (touching on purpose, FR-1.4 of SRS-15:
0.05 px = 5) and less than `lo` (D-3: 8 px = 800; 4 px = 400 inside a control).
-/
namespace Srs17.Edge

def crowded (eps lo d : Int) : Bool := decide (eps < d) && decide (d < lo)

/-- Touching (full bleed, or two boxes joined) is never reported. -/
theorem touching_quiet (eps lo d : Int) (h : d ≤ eps) : crowded eps lo d = false := by
  simp [crowded] <;> omega

/-- A clear margin of `lo` or more is never reported. -/
theorem clear_quiet (eps lo d : Int) (h : lo ≤ d) : crowded eps lo d = false := by
  simp [crowded] <;> omega

/-- A finding means the distance really is between the two limits. -/
theorem flagged_sound (eps lo d : Int) (h : crowded eps lo d = true) : eps < d ∧ d < lo := by
  simp [crowded] at h; omega

/-- D-3 tuning: a smaller `lo` never adds a finding. -/
theorem lo_monotone (eps lo1 lo2 d : Int) (h : lo1 ≤ lo2) (hc : crowded eps lo1 d = true) :
    crowded eps lo2 d = true := by
  simp [crowded] at hc ⊢; omega

/-- FR-3.4, FR-6.4 fixes: moving to the unit's margin `m ≥ lo`, or to 0 (full bleed), is quiet. -/
theorem fix_margin_quiet (eps lo m : Int) (hm : lo ≤ m) : crowded eps lo m = false :=
  clear_quiet eps lo m hm

theorem fix_bleed_quiet (eps lo : Int) (h : 0 ≤ eps) : crowded eps lo 0 = false :=
  touching_quiet eps lo 0 h

/-- Witness: the cards 2 px from the screen edge and the chip 4 px above Card 1 are crowded;
    16 px and 0 px are not; 3 px inside a button (lo 4 px) is. -/
example : crowded 5 800 200 = true := by decide
example : crowded 5 800 400 = true := by decide
example : crowded 5 800 1600 = false := by decide
example : crowded 5 800 0 = false := by decide
example : crowded 5 800 3 = false := by decide
example : crowded 5 400 300 = true := by decide

end Srs17.Edge
