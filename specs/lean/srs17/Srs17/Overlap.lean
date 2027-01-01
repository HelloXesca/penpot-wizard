/-!
# SRS-17 rule Q-6: text that does not fit (FR-7)

Boxes in 1/100 px. Two texts collide when their content boxes overlap by more than `eps` on
both axes; a text overflows its frame when its content box sticks out of it by more than `eps`.
-/
namespace Srs17.Overlap

structure Box where
  x0 : Int
  y0 : Int
  x1 : Int
  y1 : Int
  deriving DecidableEq, Repr

/-- Overlap of two intervals: min of the ends − max of the starts (negative when apart). -/
def ov (a0 a1 b0 b1 : Int) : Int := (if a1 ≤ b1 then a1 else b1) - (if a0 ≤ b0 then b0 else a0)

theorem ov_symm (a0 a1 b0 b1 : Int) : ov a0 a1 b0 b1 = ov b0 b1 a0 a1 := by
  unfold ov; split <;> split <;> split <;> split <;> omega

theorem ov_translate (a0 a1 b0 b1 d : Int) : ov (a0 + d) (a1 + d) (b0 + d) (b1 + d) = ov a0 a1 b0 b1 := by
  unfold ov; split <;> split <;> split <;> split <;> omega

theorem ov_apart (a0 a1 b0 b1 : Int) (h : a1 ≤ b0) (_ha : a0 ≤ a1) (hb : b0 ≤ b1) : ov a0 a1 b0 b1 ≤ 0 := by
  unfold ov; split <;> split <;> omega

def collide (eps : Int) (a b : Box) : Bool :=
  decide (eps < ov a.x0 a.x1 b.x0 b.x1) && decide (eps < ov a.y0 a.y1 b.y0 b.y1)

/-- FR-7.2: the order of the two texts does not matter. -/
theorem collide_symm (eps : Int) (a b : Box) : collide eps a b = collide eps b a := by
  simp only [collide, ov_symm a.x0, ov_symm a.y0]

/-- Texts side by side (one ends before the other starts) never collide. -/
theorem side_by_side_quiet (eps : Int) (he : 0 ≤ eps) (a b : Box) (h : a.x1 ≤ b.x0)
    (ha : a.x0 ≤ a.x1) (hb : b.x0 ≤ b.x1) : collide eps a b = false := by
  have := ov_apart a.x0 a.x1 b.x0 b.x1 h ha hb
  simp [collide]; intro; omega

def overflows (eps : Int) (frame c : Box) : Bool :=
  decide (eps < frame.x0 - c.x0) || decide (eps < c.x1 - frame.x1) ||
  decide (eps < frame.y0 - c.y0) || decide (eps < c.y1 - frame.y1)

/-- Content inside its frame is never reported. -/
theorem inside_quiet (eps : Int) (he : 0 ≤ eps) (f c : Box) (h1 : f.x0 ≤ c.x0) (h2 : c.x1 ≤ f.x1)
    (h3 : f.y0 ≤ c.y0) (h4 : c.y1 ≤ f.y1) : overflows eps f c = false := by
  simp [overflows]; omega

/-- Witness: "Today," and "2:30 PM" drawn over each other in the time pill collide; a label
    1 px wider than its 120 px pill overflows only past the 0.05 px tolerance. -/
example : collide 5 ⟨27400, 35400, 33000, 37000⟩ ⟨28000, 35400, 34600, 37000⟩ = true := by decide
example : collide 5 ⟨0, 0, 1000, 1000⟩ ⟨1000, 0, 2000, 1000⟩ = false := by decide
example : overflows 5 ⟨0, 0, 12000, 3200⟩ ⟨800, 800, 12100, 2400⟩ = true := by decide
example : overflows 5 ⟨0, 0, 12000, 3200⟩ ⟨800, 800, 11200, 2400⟩ = false := by decide

/-! ## Height of a text against its own box (FR-7.1)

`textBounds` are as tall as the letters, which is taller than a line when the line height is small.
So a text is measured by its lines: `line` is font size x line height, `h` the height of the bounds. -/

/-- Lines of a text: `h / line`, rounded half up, at least one. -/
def lines (h line : Int) : Int := if (2 * h + line) / (2 * line) < 1 then 1 else (2 * h + line) / (2 * line)

def linesHeight (h line : Int) : Int := if h ≤ lines h line * line then h else lines h line * line

def tooTall (eps box h line : Int) : Bool := decide (eps < linesHeight h line - box)

theorem linesHeight_le_bounds (h line : Int) : linesHeight h line ≤ h := by
  unfold linesHeight; split <;> omega

/-- One line (bounds under 1.5 lines) in a box that holds the line is quiet, however tall its letters. -/
theorem one_line_quiet (eps box h line : Int) (hl : 0 < line) (h1 : 2 * h < 3 * line)
    (fits : line ≤ box + eps) : tooTall eps box h line = false := by
  have hq : (2 * h + line) / (2 * line) < 2 := Int.ediv_lt_of_lt_mul (by omega) (by omega)
  have hn : lines h line = 1 := by unfold lines; split <;> omega
  have : linesHeight h line ≤ line := by unfold linesHeight; rw [hn]; split <;> omega
  simp [tooTall]; omega

/- Real numbers: 20 px and 28 px at line height 1.2, and 20 px at 1 and 1.5. -/
example : tooTall 5 2400 2600 2400 = false := by decide
example : tooTall 5 3400 3600 3360 = false := by decide
example : tooTall 5 3400 6960 3360 = true := by decide
example : tooTall 5 2400 4600 2400 = true := by decide
example : tooTall 5 2000 2600 2000 = false := by decide
example : tooTall 5 3000 2600 3000 = false := by decide
example : tooTall 5 2000 4400 2000 = true := by decide

end Srs17.Overlap
