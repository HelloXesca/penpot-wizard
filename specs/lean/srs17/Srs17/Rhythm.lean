import Srs17.Margins
/-!
# SRS-17 rule Q-4: spacing rhythm (FR-5)

The gaps of a unit's column, sorted, grouped with `near` (D-3: 1 px = 100) like Q-1, and
compared with the role's limit. Off-grid gaps reuse SRS-15's grid test.
-/
namespace Srs17.Rhythm
open Srs17.Margins

def tooMany (near limit : Int) (gaps : List Int) : Bool := decide (limit < (clusters near gaps : Int))

/-- A larger limit never adds a finding. -/
theorem limit_monotone (near l1 l2 : Int) (gs : List Int) (h : l1 ≤ l2) (hm : tooMany near l2 gs = true) :
    tooMany near l1 gs = true := by
  simp [tooMany] at hm ⊢; omega

/-- One gap used everywhere is quiet for any limit of 1 or more. -/
theorem even_quiet (near g limit : Int) (h : 0 ≤ near) (hl : 1 ≤ limit) (n : Nat) :
    tooMany near limit (g :: List.replicate n g) = false := by
  simp only [tooMany, clusters_const near g h n]; simp; omega

/-- Off the grid (FR-5.3): a gap that is not a multiple of `grid`. -/
def offGrid (grid g : Int) : Bool := decide (g % grid ≠ 0)

theorem grid8_on_grid4 (k : Int) : offGrid 400 (800 * k) = false := by
  simp [offGrid]; omega

/-- Witness: the "Search Results" column uses 6 gaps (4, 12, 16, 20, 27, 42 px): above the
    screen limit of 4. A column on an 8 px scale (8, 16, 16, 24) is not. 27 px is off the grid. -/
example : tooMany 100 4 [400, 1200, 1600, 2000, 2700, 4200] = true := by decide
example : tooMany 100 4 [800, 1600, 1600, 2400] = false := by decide
example : offGrid 400 2700 = true := by decide

end Srs17.Rhythm
