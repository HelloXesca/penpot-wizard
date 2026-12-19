/-!
# SRS-15 `look-at` tool: zoom, crop, overlay and side-by-side sheet (FR-24)

Pure geometry of the planned `src/utils/lookAt.js`. Abstracted: Penpot's export itself
(what pixels it draws, S-6) and image decoding.
-/
namespace Srs15.View

/-! ## Zoom (FR-24.3). Zoom is in quarter steps: `k` means k/4 ×. -/

/-- The largest zoom that keeps the longest side within `maxPx`, at least 1/4 ×, at most
    `4 * maxZoom` quarters. `longest` is the object's longest side in px (> 0). -/
def zoom (maxPx maxZoom longest : Nat) : Nat := min (4 * maxZoom) (max 1 ((4 * maxPx) / longest))

theorem zoom_pos (maxPx maxZoom longest : Nat) (hz : 0 < maxZoom) : 1 ≤ zoom maxPx maxZoom longest := by
  unfold zoom; omega

theorem zoom_le_max (maxPx maxZoom longest : Nat) : zoom maxPx maxZoom longest ≤ 4 * maxZoom := by
  unfold zoom; omega

/-- The picture never exceeds `maxPx` (when the object fits at the smallest zoom). -/
theorem zoom_fits (maxPx maxZoom longest : Nat) (hl : 0 < longest) (hsmall : longest ≤ 4 * maxPx) :
    zoom maxPx maxZoom longest * longest ≤ 4 * maxPx := by
  unfold zoom
  have h1 : (4 * maxPx) / longest * longest ≤ 4 * maxPx := Nat.div_mul_le_self _ _
  have h2 : 1 ≤ (4 * maxPx) / longest := (Nat.le_div_iff_mul_le hl).mpr (by omega)
  calc min (4 * maxZoom) (max 1 ((4 * maxPx) / longest)) * longest
      ≤ max 1 ((4 * maxPx) / longest) * longest := Nat.mul_le_mul_right _ (Nat.min_le_right _ _)
    _ = (4 * maxPx) / longest * longest := by rw [Nat.max_eq_right h2]
    _ ≤ 4 * maxPx := h1

/-- A smaller object is never shown smaller: zoom does not decrease as objects shrink. -/
theorem zoom_antitone (maxPx maxZoom a b : Nat) (ha : 0 < a) (hab : a ≤ b) :
    zoom maxPx maxZoom b ≤ zoom maxPx maxZoom a := by
  unfold zoom
  have : (4 * maxPx) / b ≤ (4 * maxPx) / a := Nat.div_le_div_left hab ha
  omega

/-! ## Crop and overlay (FR-24.4, FR-24.6). Boxes in design px; the picture's origin is the
crop's top left, and a point maps to `(x - ox) * k` (in quarter px). -/

structure Box where
  x : Int
  y : Int
  w : Int
  h : Int

def contains (b a : Box) : Prop := b.x ≤ a.x ∧ a.x + a.w ≤ b.x + b.w ∧ b.y ≤ a.y ∧ a.y + a.h ≤ b.y + b.h

/-- The crop around an object: its box grown by a margin on every side. -/
def grow (m : Int) (b : Box) : Box := ⟨b.x - m, b.y - m, b.w + 2 * m, b.h + 2 * m⟩

/-- The object is always inside its crop. -/
theorem object_in_crop (m : Int) (hm : 0 ≤ m) (b : Box) : contains (grow m b) b := by
  simp only [contains, grow]; omega

/-- The margin is the same on all four sides: the object sits centred in its crop (B-1 holds
    for the crop itself, so the picture does not make a centred object look off centre). -/
theorem crop_margin_equal (m : Int) (b : Box) :
    b.x - (grow m b).x = m ∧ ((grow m b).x + (grow m b).w) - (b.x + b.w) = m ∧
    b.y - (grow m b).y = m ∧ ((grow m b).y + (grow m b).h) - (b.y + b.h) = m := by
  simp only [grow]; omega

/-- Mapping a box into the picture. -/
def toPicture (ox oy k : Int) (b : Box) : Box := ⟨(b.x - ox) * k, (b.y - oy) * k, b.w * k, b.h * k⟩

/-- Overlays are faithful: a box drawn on the picture contains another exactly when it does in
    the design (zoom > 0), so a drawn gap or centre line never lies about inside or outside. -/
theorem overlay_faithful (ox oy k : Int) (hk : 0 < k) (a b : Box) :
    contains (toPicture ox oy k b) (toPicture ox oy k a) ↔ contains b a := by
  simp only [contains, toPicture]
  have m : ∀ u v : Int, u * k ≤ v * k ↔ u ≤ v := fun u v => Int.mul_le_mul_right hk
  have e1 : (b.x - ox) * k ≤ (a.x - ox) * k ↔ b.x ≤ a.x := by rw [m]; omega
  have e2 : (a.x - ox) * k + a.w * k ≤ (b.x - ox) * k + b.w * k ↔ a.x + a.w ≤ b.x + b.w := by
    rw [← Int.add_mul, ← Int.add_mul, m]; omega
  have e3 : (b.y - oy) * k ≤ (a.y - oy) * k ↔ b.y ≤ a.y := by rw [m]; omega
  have e4 : (a.y - oy) * k + a.h * k ≤ (b.y - oy) * k + b.h * k ↔ a.y + a.h ≤ b.y + b.h := by
    rw [← Int.add_mul, ← Int.add_mul, m]; omega
  rw [e1, e2, e3, e4]

/-- Gaps are scaled, not distorted: two gaps are equal on the picture exactly when they are
    equal in the design, so B-1 and B-3 overlays show what the rules measured. -/
theorem gap_scaled (k l r : Int) (hk : k ≠ 0) : l * k = r * k ↔ l = r :=
  ⟨Int.eq_of_mul_eq_mul_right hk, fun h => by rw [h]⟩

/-! ## Side-by-side sheet (FR-24.5): up to 6 objects, 3 per row, 512 px cells, 16 px apart. -/

def cellX (i : Nat) : Nat := (i % 3) * 528
def cellY (i : Nat) : Nat := (i / 3) * 528

/-- Two different cells never overlap: objects compared side by side never cover each other. -/
theorem cells_disjoint (i j : Nat) (h : i ≠ j) :
    cellX i + 512 ≤ cellX j ∨ cellX j + 512 ≤ cellX i ∨
    cellY i + 512 ≤ cellY j ∨ cellY j + 512 ≤ cellY i := by
  simp only [cellX, cellY]; omega

/-- Six cells fit in a 1,568 × 1,040 sheet. -/
theorem sheet_fits (i : Nat) (h : i < 6) : cellX i + 512 ≤ 1568 ∧ cellY i + 512 ≤ 1040 := by
  simp only [cellX, cellY]; omega

/-- Witnesses: a 24 px icon at most 1024 px and 16 × gets 16 × (64 quarters); a 1440 px board
    gets 1/2 × (2 quarters); a 3000 px board gets the floor of 1/4 ×. -/
example : zoom 1024 16 24 = 64 := by decide
example : zoom 1024 16 1440 = 2 := by decide
example : zoom 1024 16 3000 = 1 := by decide

end Srs15.View
