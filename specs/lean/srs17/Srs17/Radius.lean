/-!
# SRS-17 rule Q-10: nested corner radii (FR-11)

A framed box with radius `rin` sits in a corner of a framed box with radius `rout`, `p` from
it (1/100 px). Concentric corners need `rin = max(0, rout − p)`. A hint when the inner
radius is larger than that by more than `slack` (D-3: max(2 px, rout ÷ 4)).
-/
namespace Srs17.Radius

def ideal (rout p : Int) : Int := if rout ≤ p then 0 else rout - p

def pinched (slack rin rout p : Int) : Bool := decide (ideal rout p + slack < rin)

theorem ideal_nonneg (rout p : Int) : 0 ≤ ideal rout p := by
  unfold ideal; split <;> omega

/-- The ideal inner radius is never larger than the outer one (padding is never negative). -/
theorem ideal_le_outer (rout p : Int) (hr : 0 ≤ rout) (hp : 0 ≤ p) : ideal rout p ≤ rout := by
  unfold ideal; split <;> omega

/-- FR-11.4 fix: the concentric radius is quiet. -/
theorem concentric_quiet (s rout p : Int) (hs : 0 ≤ s) : pinched s (ideal rout p) rout p = false := by
  simp [pinched]; omega

/-- A square inner corner is never reported. -/
theorem square_quiet (s rout p : Int) (hs : 0 ≤ s) : pinched s 0 rout p = false := by
  have := ideal_nonneg rout p
  simp [pinched]; omega

/-- A smaller inner radius never adds a finding. -/
theorem smaller_monotone (s r1 r2 rout p : Int) (h : r1 ≤ r2) (hp : pinched s r1 rout p = true) :
    pinched s r2 rout p = true := by
  simp [pinched] at hp ⊢; omega

/-- Witness: a 24 px card with an 8 px button 16 px in is quiet; a 24 px inner box 8 px in
    (ideal 16 px, slack 6 px) is a hint. -/
example : pinched 600 800 2400 1600 = false := by decide
example : pinched 600 2400 2400 800 = true := by decide

end Srs17.Radius
