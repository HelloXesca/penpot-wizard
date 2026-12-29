/-!
# SRS-28 rule Q-11: touching cards of one colour (FR-8)

Lengths are in 1/100 px, on one axis. Two cards: the first ends at `endA`, the second starts at `startB`.

1. `meets`: the two facing edges meet (FR-8.2).
2. `touches`: they meet, the cards overlap along the seam, and every sample on both sides of the seam
   is the card colour with no line or shadow of another shape there.
3. `shifts`: how far each card of a run moves so that every seam is the fix's gap (FR-8.6).
4. The other fix: shorten the card before the seam.
-/
namespace Srs28.Touching

def meets (near endA startB : Int) : Bool := decide (startB - endA ≤ near) && decide (endA - startB ≤ near)

/-- FR-8.2: `samples`: for each point of the seam, is the card colour seen with nothing that separates? -/
def touches (near endA startB overlap : Int) (samples : List Bool) : Bool :=
  meets near endA startB && decide (near < overlap) && samples.all id

/-- FR-8.2: one sample that is not the card colour (a separator line, unknown paint) stops the finding. -/
theorem separator_quiet (near endA startB overlap : Int) (samples : List Bool) (h : false ∈ samples) :
    touches near endA startB overlap samples = false := by
  have e : samples.all id = false := by
    simp only [List.all_eq_false, id]
    exact ⟨false, h, by simp⟩
  simp [touches, e]

def shiftsFrom (gap d : Int) : List Int → List Int
  | [] => [d]
  | g :: gs => d :: shiftsFrom gap (d + gap - g) gs

/-- `seams[i]`: the distance now between card `i` and card `i + 1`. The first card stays. -/
def shifts (seams : List Int) (gap : Int) : List Int := shiftsFrom gap 0 seams

/-- The distances after card `i` has moved by `ds[i]`. -/
def seamsAfter : List Int → List Int → List Int
  | g :: gs, a :: b :: ds => (g + b - a) :: seamsAfter gs (b :: ds)
  | _, _ => []

theorem shiftsFrom_cons (gap d : Int) (seams : List Int) : ∃ t, shiftsFrom gap d seams = d :: t := by
  cases seams with
  | nil => exact ⟨[], rfl⟩
  | cons g gs => exact ⟨_, rfl⟩

theorem seamsAfter_from (gap : Int) (seams : List Int) (d : Int) :
    seamsAfter seams (shiftsFrom gap d seams) = List.replicate seams.length gap := by
  induction seams generalizing d with
  | nil => rfl
  | cons g gs ih =>
    obtain ⟨t, e⟩ := shiftsFrom_cons gap (d + gap - g) gs
    have h := ih (d + gap - g)
    rw [e] at h
    simp only [shiftsFrom, e, seamsAfter, h, List.length_cons, List.replicate_succ, List.cons.injEq, and_true]
    omega

/-- FR-8.6: after the fix every seam of a run is exactly the gap. -/
theorem every_seam_gap (seams : List Int) (gap : Int) :
    seamsAfter seams (shifts seams gap) = List.replicate seams.length gap :=
  seamsAfter_from gap seams 0

/-- FR-8.6: the fix clears the finding: with a gap wider than `near`, no pair of the run meets. -/
theorem none_touches (near : Int) (seams : List Int) (gap endA : Int) (h : near < gap) :
    ∀ g ∈ seamsAfter seams (shifts seams gap), meets near endA (endA + g) = false := by
  intro g hg
  rw [every_seam_gap] at hg
  have e := List.eq_of_mem_replicate hg
  have f : ¬ (endA + g - endA ≤ near) := by omega
  simp only [meets, decide_eq_false f, Bool.false_and]

/-- Q-2 and Q-5 of SRS-17, restated: a distance above `eps` and below `lo`. -/
def crowded (eps lo d : Int) : Bool := decide (eps < d) && decide (d < lo)

/-- FR-8.6: the gap (`lo` or more) left between the cards is not one that Q-2 or Q-5 reports. -/
theorem seams_not_crowded (eps lo : Int) (seams : List Int) (gap : Int) (h : lo ≤ gap) :
    ∀ g ∈ seamsAfter seams (shifts seams gap), crowded eps lo g = false := by
  intro g hg
  rw [every_seam_gap] at hg
  have e := List.eq_of_mem_replicate hg
  have f : ¬ (g < lo) := by omega
  simp only [crowded, decide_eq_false f, Bool.and_false]

/-- FR-8.6: the other fix: shortening the first card by `gap - g` leaves exactly the gap. -/
theorem cut_gap (endA startB gap : Int) : startB - (endA - (gap - (startB - endA))) = gap := by
  omega

/-- Witnesses (near = 1 px): a flush seam and one 1 px apart or over meet, 2 px do not; a separator stops it;
    a stack of three with no gaps moves by 0, 16 and 32 px. -/
example : meets 100 50000 50000 = true := by decide
example : meets 100 50000 50100 = true := by decide
example : meets 100 50000 49900 = true := by decide
example : meets 100 50000 50200 = false := by decide
example : touches 100 50000 50000 20000 [true, true, true] = true := by decide
example : touches 100 50000 50000 20000 [true, false, true] = false := by decide
example : touches 100 50000 50000 100 [true, true, true] = false := by decide
example : shifts [0, 0] 1600 = [0, 1600, 3200] := by decide
example : shifts [50, 0] 1600 = [0, 1550, 3150] := by decide

end Srs28.Touching
