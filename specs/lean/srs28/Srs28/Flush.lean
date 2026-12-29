/-!
# SRS-28 rule Q-12: text on the card's edge (FR-4.2, FR-5.4, FR-6)

`d` is the distance (1/100 px) from a known side of a text to the same side of the surface it
sits on; negative when the text sticks out. Three rules share this axis:

* Q-12 `flush`: within `eps` of the edge (SRS-15 FR-1.4: 0.05 px = 5);
* Q-2 `crowded` (SRS-17 FR-3): above `eps` and below `lo` (8 px = 800; 4 px = 400 in a control);
* Q-6 `out` (SRS-17 FR-7): more than `eps` outside.
-/
namespace Srs28.Flush

def flush (eps d : Int) : Bool := decide (-eps ≤ d) && decide (d ≤ eps)

/-- Srs17.Edge.crowded, restated. -/
def crowded (eps lo d : Int) : Bool := decide (eps < d) && decide (d < lo)

/-- Srs17.Overlap.overflows on one side: the content starts more than `eps` before the frame. -/
def out (eps d : Int) : Bool := decide (eps < -d)

/-- FR-4.2: the three rules never report the same distance. -/
theorem flush_not_crowded (eps lo d : Int) (h : flush eps d = true) : crowded eps lo d = false := by
  simp [flush] at h; simp [crowded]; omega

theorem flush_not_out (eps d : Int) (h : flush eps d = true) : out eps d = false := by
  simp [flush] at h; simp [out]; omega

theorem crowded_not_out (eps lo d : Int) (he : 0 ≤ eps) (h : crowded eps lo d = true) : out eps d = false := by
  simp [crowded] at h; simp [out]; omega

/-- FR-4.2: below `lo` one of the three reports (with the three theorems above: exactly one); nothing is left between them. -/
theorem one_below_lo (eps lo d : Int) (h : d < lo) :
    flush eps d = true ∨ crowded eps lo d = true ∨ out eps d = true := by
  simp [flush, crowded, out]; omega

/-- A text `lo` or more inside is reported by none of the three. -/
theorem clear_quiet (eps lo d : Int) (he : 0 ≤ eps) (hl : eps < lo) (h : lo ≤ d) :
    flush eps d = false ∧ crowded eps lo d = false ∧ out eps d = false := by
  simp [flush, crowded, out]; omega

/-- FR-5.4: the fix moves the text `m ≥ lo` inside: none of Q-12, Q-2 and Q-6 reports it. -/
theorem fix_quiet (eps lo m : Int) (he : 0 ≤ eps) (hl : eps < lo) (hm : lo ≤ m) :
    flush eps m = false ∧ crowded eps lo m = false ∧ out eps m = false :=
  clear_quiet eps lo m he hl hm

/-- FR-6: "make it touch the edge" turns a Q-2 finding on a text into a Q-12 finding. -/
theorem touch_is_flush (eps : Int) (he : 0 ≤ eps) : flush eps 0 = true := by
  simp [flush]; omega

/-- A finding means the text really is within `eps` of the edge. -/
theorem flush_sound (eps d : Int) (h : flush eps d = true) : -eps ≤ d ∧ d ≤ eps := by
  simp [flush] at h; omega

/-- Witnesses: a text at the edge, or 0.05 px either way, is flush; 0.06 px inside is Q-2's,
    0.06 px outside is Q-6's; 16 px inside is nobody's. -/
example : flush 5 0 = true := by decide
example : flush 5 5 = true := by decide
example : flush 5 (-5) = true := by decide
example : flush 5 6 = false := by decide
example : flush 5 (-6) = false := by decide
example : flush 5 1600 = false := by decide
example : crowded 5 800 6 = true := by decide
example : out 5 (-6) = true := by decide

end Srs28.Flush
