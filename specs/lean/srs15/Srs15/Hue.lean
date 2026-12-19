/-!
# SRS-15 rule B-8: colour harmony (FR-15)

Hues in whole degrees, 0 to 359. Two hues harmonise when the angle between them is close
to a template of the colour wheel: analogous (≤ 30°), triadic (120°), split-complementary
(150°) or complementary (180°). Which fills count as chromatic (FR-15.1) is not modelled.
-/
namespace Srs15.Hue

/-- Angle between two hues on the wheel, 0 to 180. -/
def angle (a b : Nat) : Nat :=
  let d := (a + 360 - b) % 360
  min d (360 - d)

def absDiff (x y : Nat) : Nat := if x ≤ y then y - x else x - y

/-- Distance from the nearest template. -/
def deviation (d : Nat) : Nat :=
  if d ≤ 30 then 0 else min (d - 30) (min (absDiff d 120) (min (absDiff d 150) (absDiff d 180)))

/-- FR-15.2: a pair is reported when it is more than `tol` degrees from every template. -/
def clash (tol a b : Nat) : Bool := decide (tol < deviation (angle a b))

theorem angle_symmetric (a b : Nat) (ha : a < 360) (hb : b < 360) : angle a b = angle b a := by
  simp only [angle]; omega

theorem angle_le_180 (a b : Nat) : angle a b ≤ 180 := by simp only [angle]; omega

/-- Turning every hue by the same amount (recolouring a palette) changes nothing. -/
theorem rotate_invariant (a b r : Nat) (ha : a < 360) (hb : b < 360) :
    angle ((a + r) % 360) ((b + r) % 360) = angle a b := by
  simp only [angle]; omega

theorem clash_symmetric (tol a b : Nat) (ha : a < 360) (hb : b < 360) :
    clash tol a b = clash tol b a := by
  simp only [clash, angle_symmetric a b ha hb]

/-- Shades of one hue, and analogous hues, never clash. -/
theorem analogous_quiet (tol a b : Nat) (h : angle a b ≤ 30) : clash tol a b = false := by
  simp [clash, deviation, h]

/-- Witnesses from the explainer: dominant 215° and accent 28° (187° apart, 7° from
    complementary) pass at 10°; 215° and 300° (85°) clash. -/
example : angle 215 28 = 173 := by decide
example : clash 10 215 28 = false := by decide
example : clash 10 215 300 = true := by decide

end Srs15.Hue
