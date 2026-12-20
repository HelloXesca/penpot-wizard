/-!
# SRS-17 rule Q-3: empty space in a framed box (FR-4)

The top and bottom paddings of a framed box: from the box's top to its content's top, and from
the content's bottom to the box's bottom (1/100 px). Empty space when one is more than twice
the other plus `slack` (D-3: 8 px = 800).
-/
namespace Srs17.Padding

/-- Paddings (top, bottom) of content `c0..c1` in a box `y0..y1`. -/
def pads (y0 y1 c0 c1 : Int) : Int × Int := (c0 - y0, y1 - c1)

def dead (slack t b : Int) : Bool := decide (2 * t + slack < b) || decide (2 * b + slack < t)

/-- Which side is called top does not matter (a flipped box gets the same verdict). -/
theorem symmetric (s t b : Int) : dead s t b = dead s b t := by
  simp [dead, Bool.or_comm]

/-- Equal paddings are never reported. -/
theorem equal_quiet (s t : Int) (hs : 0 ≤ s) (ht : 0 ≤ t) : dead s t t = false := by
  simp [dead] <;> omega

/-- A finding means one padding is more than twice the other plus `slack`. -/
theorem flagged_sound (s t b : Int) (h : dead s t b = true) : 2 * t + s < b ∨ 2 * b + s < t := by
  simp [dead] at h; exact h

/-- D-3 tuning: a larger `slack` never adds a finding. -/
theorem slack_monotone (s1 s2 t b : Int) (h : s1 ≤ s2) (hd : dead s2 t b = true) : dead s1 t b = true := by
  have := flagged_sound s2 t b hd
  unfold dead
  rcases this with h1 | h1
  · have : 2 * t + s1 < b := by omega
    simp [this]
  · have : 2 * b + s1 < t := by omega
    simp [this]

/-- NFR-4: moving the box and its content together keeps the paddings. -/
theorem pads_translate (y0 y1 c0 c1 d : Int) : pads (y0 + d) (y1 + d) (c0 + d) (c1 + d) = pads y0 y1 c0 c1 := by
  simp only [pads, Prod.mk.injEq]; constructor <;> omega

/-- FR-4.4 fix: setting the height so that the bottom padding equals the top one. -/
theorem fix_height (y0 c0 c1 : Int) : pads y0 (c1 + (c0 - y0)) c0 c1 = (c0 - y0, c0 - y0) := by
  show (c0 - y0, c1 + (c0 - y0) - c1) = (c0 - y0, c0 - y0)
  congr 1; omega

theorem fix_quiet (s y0 c0 c1 : Int) (hs : 0 ≤ s) (ht : 0 ≤ c0 - y0) :
    dead s (pads y0 (c1 + (c0 - y0)) c0 c1).1 (pads y0 (c1 + (c0 - y0)) c0 c1).2 = false := by
  rw [fix_height]; exact equal_quiet s _ hs ht

/-- Witness: Card 2 (15 px above, 60 px below) is reported; Card 1 (16 and 15 px) is not;
    24 and 40 px (a footer-heavy card) is not. -/
example : dead 800 1500 6000 = true := by decide
example : dead 800 1600 1500 = false := by decide
example : dead 800 2400 4000 = false := by decide

end Srs17.Padding
