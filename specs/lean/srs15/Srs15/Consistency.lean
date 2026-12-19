import Srs15.Align
/-!
# SRS-15 rule B-9: consistency (FR-16)

Near-duplicate values (two radii, paddings or colours that differ a little) and values off
the spacing grid. Numeric near-duplicates reuse `Align.nearMiss`. Colours are RGB triples
0 to 255, compared channel by channel.
-/
namespace Srs15.Consistency

/-- FR-16.2 for radii and paddings: the same rule as nearly aligned edges. -/
abbrev nearValue := Srs15.Align.nearMiss

def chan (x y : Nat) : Nat := if x ≤ y then y - x else x - y

/-- FR-16.3: two different colours with every channel within `near`. -/
def nearColour (near : Nat) (c d : Nat × Nat × Nat) : Bool :=
  decide (c ≠ d) && decide (chan c.1 d.1 ≤ near) && decide (chan c.2.1 d.2.1 ≤ near) &&
    decide (chan c.2.2 d.2.2 ≤ near)

theorem colour_exact_quiet (near : Nat) (c : Nat × Nat × Nat) : nearColour near c c = false := by
  simp [nearColour]

theorem colour_symmetric (near : Nat) (c d : Nat × Nat × Nat) :
    nearColour near c d = nearColour near d c := by
  have e : decide (c ≠ d) = decide (d ≠ c) := by
    by_cases h : c = d <;> simp [h, eq_comm]
  have cc : ∀ x y, chan x y = chan y x := by
    intro x y; unfold chan; split <;> split <;> omega
  simp only [nearColour, e, cc c.1, cc c.2.1, cc c.2.2]

/-- FR-16.4: a value is off the grid when it is not a multiple of `step`. -/
def offGrid (step v : Nat) : Bool := decide (v % step ≠ 0)

/-- Anything on the 8 px grid is on the 4 px grid. -/
theorem grid8_on_grid4 (v : Nat) (h : offGrid 8 v = false) : offGrid 4 v = false := by
  simp [offGrid] at *; omega

/-- Witnesses: blues #0b4f8a and #0d518c (2 apart per channel) are near duplicates at 6;
    radii 6 and 7 px at 1 px (FR-16.2, 1/10000 px, eps 0.05 px); 13 px padding is off the
    4 px grid. -/
example : nearColour 6 (11, 79, 138) (13, 81, 140) = true := by decide
example : nearColour 6 (11, 79, 138) (193, 18, 31) = false := by decide
example : nearValue 500 10000 60000 70000 = true := by decide
/-- Radii 6 and 8 px are a scale step, not a near duplicate, at 1 px. -/
example : nearValue 500 10000 60000 80000 = false := by decide
example : offGrid 4 13 = true ∧ offGrid 4 16 = false := by decide

end Srs15.Consistency
