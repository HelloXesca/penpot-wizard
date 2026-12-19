/-!
# SRS-15 rule B-2: nearly aligned edges (FR-3)

Two siblings whose left, centre or right edges (or top, middle, bottom) differ by a little,
but not by zero, look like a mistake. Model of `nearMiss` in the planned
`src/plugin/beautyLint.js`. Penpot positions are fractional, so "differ" means "differ by more
than `eps`" (FR-1.4: 0.05 px), not `a ≠ b`: 24 and 24.0004 px are the same edge.
Units: 1/10000 px, so `eps` = 500 and 2 px = 20000. Which pairs are compared (FR-3.1) is not
modelled.
-/
namespace Srs15.Align

/-- FR-3.2: warn when two edges differ by more than `eps` and at most `near`. -/
def nearMiss (eps near a b : Int) : Bool :=
  decide ((eps < a - b ∨ eps < b - a) ∧ a - b ≤ near ∧ b - a ≤ near)

/-- Exactly aligned edges are never reported. -/
theorem exact_quiet (eps near a : Int) (he : 0 ≤ eps) : nearMiss eps near a a = false :=
  decide_eq_false (by omega)

/-- FR-1.4: edges within `eps` (float noise) are never reported. -/
theorem below_eps_quiet (eps near a b : Int) (h1 : a - b ≤ eps) (h2 : b - a ≤ eps) :
    nearMiss eps near a b = false :=
  decide_eq_false (by omega)

/-- Edges further apart than `near` are taken as intended and not reported. -/
theorem far_quiet (eps near a b : Int) (h : near < a - b ∨ near < b - a) :
    nearMiss eps near a b = false :=
  decide_eq_false (by omega)

/-- The order of the pair does not matter (each pair is reported once, FR-3.3). -/
theorem symmetric (eps near a b : Int) : nearMiss eps near a b = nearMiss eps near b a :=
  decide_eq_decide.mpr (by omega)

/-- Moving both shapes together changes nothing. -/
theorem translate (eps near a b d : Int) :
    nearMiss eps near (a + d) (b + d) = nearMiss eps near a b :=
  decide_eq_decide.mpr (by omega)

/-- Mirroring the design (x ↦ -x) changes nothing. -/
theorem mirror (eps near a b : Int) : nearMiss eps near (-a) (-b) = nearMiss eps near a b :=
  decide_eq_decide.mpr (by omega)

/-- Witnesses (1/10000 px): 24 and 25 px left edges are a near-miss; 24 and 24.0004 px are
    the same edge; 24 and 40 px are intended. -/
example : nearMiss 500 20000 240000 250000 = true := by decide
example : nearMiss 500 20000 240000 240004 = false := by decide
example : nearMiss 500 20000 240000 400000 = false := by decide

end Srs15.Align
