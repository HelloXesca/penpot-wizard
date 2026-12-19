/-!
# SRS-15 rule B-1: content off centre in its container (FR-2.1 to FR-2.4)

Abstract model of `offCentre` in the planned `src/plugin/beautyLint.js`.

Exact: the gaps between the content box and the container box on one axis, the tolerance,
the "near centre" band (each gap at most 3 times the other) and the suggested fix.
Abstracted: coordinates are integers (the code uses floats in px; read the model's unit as
1/100 px). Which shapes count as a container and as content, and the text's visual box
(FR-2.1, FR-2.2), are not modelled: the theorems hold for whatever boxes the code picks.
-/
namespace Srs15.Centre

structure Box where
  x : Int
  y : Int
  w : Int
  h : Int
  deriving DecidableEq, Repr

/-- Gap between the container's left edge and the content's left edge. -/
def gapL (c k : Box) : Int := k.x - c.x
/-- Gap between the content's right edge and the container's right edge. -/
def gapR (c k : Box) : Int := (c.x + c.w) - (k.x + k.w)

/-- FR-2.3: warn when the content is inside, the two gaps differ by more than `tol`, and
    neither gap is more than 3 times the other (so it looks meant to be centred). -/
def offCentre (tol l r : Int) : Bool :=
  decide (0 ≤ l) && decide (0 ≤ r) && (decide (tol < l - r) || decide (tol < r - l)) &&
    decide (l ≤ 3 * r) && decide (r ≤ 3 * l)

/-- FR-2.3: content centred within the tolerance is never reported (no false positive for
    centred content). -/
theorem centred_quiet (tol l r : Int) (h1 : l - r ≤ tol) (h2 : r - l ≤ tol) :
    offCentre tol l r = false := by
  simp [offCentre]; omega

/-- A warning always reports a real difference above the tolerance. -/
theorem flagged_sound (tol l r : Int) (h : offCentre tol l r = true) :
    tol < l - r ∨ tol < r - l := by
  simp [offCentre] at h; omega

/-- FR-2.3 (symmetry): swapping the two sides gives the same verdict. -/
theorem side_symmetric (tol l r : Int) : offCentre tol l r = offCentre tol r l := by
  simp only [offCentre]
  cases h1 : decide (0 ≤ l) <;> cases h2 : decide (0 ≤ r) <;>
    cases h3 : decide (tol < l - r) <;> cases h4 : decide (tol < r - l) <;>
    cases h5 : decide (l ≤ 3 * r) <;> cases h6 : decide (r ≤ 3 * l) <;> simp_all

/-- FR-2.4: content pushed to one side on purpose (one gap more than 3 times the other,
    for example a left-aligned label in a wide card) is not reported. -/
theorem edge_aligned_quiet (tol l r : Int) (h : 3 * r < l ∨ 3 * l < r) :
    offCentre tol l r = false := by
  simp [offCentre]; omega

/-- Content that sticks out of the container is left to the layout check (SRS-5). -/
theorem outside_quiet (tol l r : Int) (h : l < 0 ∨ r < 0) : offCentre tol l r = false := by
  simp [offCentre]; omega

/-- The near-centre band alone already keeps both gaps non-negative, so the explicit
    `0 ≤ l`, `0 ≤ r` tests are redundant (kept in the code for readability). Found by
    mutant M3 (§10.3), which removes them and still passes. -/
theorem band_implies_inside (l r : Int) (h1 : l ≤ 3 * r) (h2 : r ≤ 3 * l) : 0 ≤ l ∧ 0 ≤ r := by
  omega

/-- A larger tolerance never adds a warning (D-3 can only remove warnings by raising it). -/
theorem tol_monotone (tol tol' l r : Int) (ht : tol ≤ tol') (h : offCentre tol' l r = true) :
    offCentre tol l r = true := by
  simp [offCentre] at *; omega

def shiftX (d : Int) (b : Box) : Box := { b with x := b.x + d }

/-- Moving the container and its content together changes nothing (NFR-4 determinism:
    the verdict does not depend on where the button is on the page). -/
theorem gaps_translate (d : Int) (c k : Box) :
    gapL (shiftX d c) (shiftX d k) = gapL c k ∧ gapR (shiftX d c) (shiftX d k) = gapR c k := by
  simp [gapL, gapR, shiftX]; omega

/-- Mirror image of a box in the y axis (x ↦ -x). -/
def mirror (b : Box) : Box := { b with x := -(b.x + b.w) }

/-- In the mirror image of a design the left and right gaps swap. -/
theorem gaps_mirror (c k : Box) :
    gapL (mirror c) (mirror k) = gapR c k ∧ gapR (mirror c) (mirror k) = gapL c k := by
  simp [gapL, gapR, mirror]; omega

/-- So the mirror image of a design gets the same verdict. -/
theorem mirror_same_verdict (tol : Int) (c k : Box) :
    offCentre tol (gapL (mirror c) (mirror k)) (gapR (mirror c) (mirror k)) =
      offCentre tol (gapL c k) (gapR c k) := by
  rw [(gaps_mirror c k).1, (gaps_mirror c k).2, side_symmetric]

/-- FR-2.5: the suggested fix moves the content by `d` with `2 * d = gapR - gapL`
    ("move it d px"). After the move the gaps are equal, so the warning goes away. -/
theorem fix_centres (c k : Box) (d : Int) (hd : 2 * d = gapR c k - gapL c k) :
    gapL c (shiftX d k) = gapR c (shiftX d k) := by
  simp [gapL, gapR, shiftX] at *; omega

theorem fix_quiet (tol : Int) (htol : 0 ≤ tol) (c k : Box) (d : Int)
    (hd : 2 * d = gapR c k - gapL c k) :
    offCentre tol (gapL c (shiftX d k)) (gapR c (shiftX d k)) = false := by
  apply centred_quiet <;> rw [fix_centres c k d hd] <;> omega

/-- Witness: the case that started this SRS. A 120 x 40 button with an auto-width label
    48 wide placed 4 px too far right (gaps 40 and 32, tolerance 2.4 px = 240/100)
    is reported; centred (36 and 36) it is not. Units: 1/100 px. -/
example : offCentre 240 4000 3200 = true := by decide
example : offCentre 240 3600 3600 = false := by decide
/-- A left label in a 320 wide card (gap 16 left, 200 right) is not reported. -/
example : offCentre 640 1600 20000 = false := by decide

end Srs15.Centre
