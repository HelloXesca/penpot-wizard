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

`textBounds` are as tall as the letters (about 13/10 of the font size), which can be more or less than a line.
So a text is measured by its lines: `size` is the font size, `line` size x line height, `h` the height of the bounds. -/

def letters (size : Int) : Int := 13 * size / 10

/-- Lines of a text: one, and `(h - letters) / line` more, rounded half up. -/
def lines (h size line : Int) : Int :=
  1 + (if (2 * (h - letters size) + line) / (2 * line) < 0 then 0 else (2 * (h - letters size) + line) / (2 * line))

def linesHeight (h size line : Int) : Int := if h ≤ lines h size line * line then h else lines h size line * line

def tooTall (eps box h size line : Int) : Bool := decide (eps < linesHeight h size line - box)

theorem linesHeight_le_bounds (h size line : Int) : linesHeight h size line ≤ h := by
  unfold linesHeight; split <;> omega

/-- `n` further lines are counted as `n`, for letters less than half a line from the expected height. -/
theorem lines_counted (size line n d : Int) (hl : 0 < line) (h1 : 2 * d < line) (h2 : -line ≤ 2 * d) (hn : 0 ≤ n) :
    lines (letters size + d + n * line) size line = 1 + n := by
  have e : 2 * (letters size + d + n * line - letters size) + line = (2 * d + line) + n * (2 * line) := by
    have : n * (2 * line) = 2 * (n * line) := by rw [Int.mul_left_comm]
    omega
  have q : (2 * (letters size + d + n * line - letters size) + line) / (2 * line) = n := by
    rw [e, Int.add_mul_ediv_right _ _ (by omega), Int.ediv_eq_zero_of_lt (by omega) (by omega)]; omega
  unfold lines; rw [q]; split <;> omega

/-- One line (bounds less than half a line over the letters) in a box that holds the line is quiet. -/
theorem one_line_quiet (eps box h size line : Int) (hl : 0 < line) (h1 : 2 * (h - letters size) < line)
    (fits : line ≤ box + eps) : tooTall eps box h size line = false := by
  have hq : (2 * (h - letters size) + line) / (2 * line) < 1 := Int.ediv_lt_of_lt_mul (by omega) (by omega)
  have hn : lines h size line = 1 := by unfold lines; split <;> omega
  have : linesHeight h size line ≤ line := by unfold linesHeight; rw [hn]; split <;> omega
  simp [tooTall]; omega

/- Real numbers: 20 px and 28 px at line height 1.2, 20 px at 1 and 1.5, then at 3, 0.8 and with tall letters. -/
example : tooTall 5 2400 2600 2000 2400 = false := by decide
example : tooTall 5 3400 3600 2800 3360 = false := by decide
example : tooTall 5 3400 6960 2800 3360 = true := by decide
example : tooTall 5 2400 4600 2000 2400 = true := by decide
example : tooTall 5 2000 2600 2000 2000 = false := by decide
example : tooTall 5 3000 2600 2000 3000 = false := by decide
example : tooTall 5 2000 4400 2000 2000 = true := by decide
example : tooTall 5 6000 8600 2000 6000 = true := by decide
example : tooTall 5 1600 2600 2000 1600 = false := by decide
example : tooTall 5 2000 3000 2000 2000 = false := by decide

end Srs17.Overlap
