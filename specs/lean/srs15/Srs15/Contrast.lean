/-!
# SRS-15 rule B-4: text contrast (FR-11)

WCAG 2 contrast: `(L_lighter + 0.05) / (L_darker + 0.05)`. Relative luminance `L` is in
units of 1/10000 (0 = black, 10000 = white), so 0.05 is 500. Thresholds are in tenths
(45 = 4.5 : 1). The ratio test is done by cross-multiplying, so no division or rounding.
Abstracted: computing `L` from sRGB (a power law, done in the code with floats, tested
against WCAG's own examples in AC-13) and finding the colour behind the text (FR-11.2).
-/
namespace Srs15.Contrast

/-- FR-11.3: the pair passes threshold `t` (in tenths). -/
def passes (t a b : Nat) : Bool := decide (t * (min a b + 500) ≤ 10 * (max a b + 500))

/-- FR-11.4: WCAG large text is at least 24 px, or 18.66 px bold. Sizes in 1/100 px. -/
def isLarge (size : Nat) (bold : Bool) : Bool := decide (2400 ≤ size) || (bold && decide (1866 ≤ size))

/-- FR-11.4: 3 : 1 for large text, 4.5 : 1 otherwise. -/
def threshold (size : Nat) (bold : Bool) : Nat := if isLarge size bold then 30 else 45

/-- Text and background can be swapped: the verdict is the same. -/
theorem symmetric (t a b : Nat) : passes t a b = passes t b a := by
  simp [passes, Nat.min_comm, Nat.max_comm]

/-- The same colour for text and background always fails (any threshold above 1 : 1). -/
theorem same_colour_fails (t a : Nat) (ht : 10 < t) : passes t a a = false := by
  simp [passes]; omega

/-- A lower threshold never fails what a higher one passes. -/
theorem threshold_monotone (t t' a b : Nat) (h : t ≤ t') (hp : passes t' a b = true) :
    passes t a b = true := by
  simp [passes] at *
  exact Nat.le_trans (Nat.mul_le_mul_right _ h) hp

/-- Bigger text is never held to a stricter threshold. -/
theorem larger_not_stricter (s s' : Nat) (bold : Bool) (h : s ≤ s') :
    threshold s' bold ≤ threshold s bold := by
  unfold threshold isLarge
  cases bold <;> by_cases h1 : 2400 ≤ s <;> by_cases h2 : 2400 ≤ s' <;>
    by_cases h3 : 1866 ≤ s <;> by_cases h4 : 1866 ≤ s' <;> simp [h1, h2, h3, h4] <;> omega

/-- Making dark text darker on a light background never turns a pass into a fail. -/
theorem darker_text_still_passes (t a a' b : Nat) (ha : a ≤ a') (hb : a' ≤ b)
    (hp : passes t a' b = true) : passes t a b = true := by
  simp [passes] at *
  rw [Nat.min_eq_left (Nat.le_trans ha hb), Nat.max_eq_right (Nat.le_trans ha hb)]
  rw [Nat.min_eq_left hb, Nat.max_eq_right hb] at hp
  exact Nat.le_trans (Nat.mul_le_mul_left _ (by omega)) hp

/-- Witnesses: black on white is 21 : 1 and passes 7 : 1; #767676 on white (L ≈ 0.1813)
    passes 4.5 : 1; #777777 (L ≈ 0.1845) fails it, as in WCAG tools. -/
example : passes 70 0 10000 = true := by decide
example : passes 45 1813 10000 = true := by decide
example : passes 45 1845 10000 = false := by decide
/-- #777777 is fine for a 24 px heading (3 : 1). -/
example : passes (threshold 2400 false) 1845 10000 = true := by decide
/-- 18.66 px bold is large; 18.6 px bold is not. -/
example : isLarge 1866 true = true ∧ isLarge 1860 true = false := by decide

end Srs15.Contrast
