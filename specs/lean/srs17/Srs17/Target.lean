/-!
# SRS-17 rule Q-9: small targets and small text (FR-10)

A size (1/100 px) gets a warning below `w`, a hint below `h` (`w ≤ h`), else nothing.
Targets: w = 24 px (WCAG 2.2 SC 2.5.8), h = 44 px (D-3). Text: w = 10 px, h = 12 px.
-/
namespace Srs17.Target

inductive Level
  | quiet
  | hint
  | warning
  deriving DecidableEq, Repr

def rank : Level → Nat
  | .quiet => 0
  | .hint => 1
  | .warning => 2

def level (w h size : Int) : Level :=
  if size < w then .warning else if size < h then .hint else .quiet

/-- Larger is never worse. -/
theorem monotone (w h s1 s2 : Int) (hs : s1 ≤ s2) : rank (level w h s2) ≤ rank (level w h s1) := by
  unfold level
  split <;> split <;> (try split) <;> (try split) <;> simp [rank] <;> omega

/-- At or above `h` is quiet; a warning means below `w`. -/
theorem large_quiet (w h s : Int) (hwh : w ≤ h) (hs : h ≤ s) : level w h s = .quiet := by
  unfold level; split
  · omega
  · split
    · omega
    · rfl

theorem warning_sound (w h s : Int) (hl : level w h s = .warning) : s < w := by
  unfold level at hl; split at hl
  · assumption
  · split at hl <;> cases hl

/-- Witness: the 32 px "Sort" chip is a hint, a 20 px icon button a warning, a 44 px button
    nothing; 11 px text a hint, 9 px text a warning. -/
example : level 2400 4400 3200 = .hint := by decide
example : level 2400 4400 2000 = .warning := by decide
example : level 2400 4400 4400 = .quiet := by decide
example : level 1000 1200 1100 = .hint := by decide
example : level 1000 1200 900 = .warning := by decide

end Srs17.Target
