/-!
# SRS-28 rule Q-11: merged surfaces (FR-1.5, FR-2, FR-3)

Lengths are in 1/100 px, colour channels 0..255.

1. `same`: two colours are the same when every channel is within `tol` (FR-1.5, D-4: 2).
2. `merged`: one edge of a card, from samples taken a hair before and after the seam. The same
   definition serves the four edges (the code transposes the axes).
3. `report`: the verdict for the card from the class of its four edges (FR-2.7).
4. `lost`: the verdict in one dimension for the plain case (a card narrower than its band, the
   card's colour past the band): the card ends less than a hair before the band's end.
5. The fix: make the card `over + gap` smaller on that edge, or the band as much larger.
-/
namespace Srs28.Seam

structure Rgb where
  r : Int
  g : Int
  b : Int
deriving DecidableEq, Repr

def near (tol a b : Int) : Bool := decide (a - b ≤ tol) && decide (b - a ≤ tol)

def same (tol : Int) (a b : Rgb) : Bool := near tol a.r b.r && near tol a.g b.g && near tol a.b b.b

theorem same_refl (tol : Int) (a : Rgb) (h : 0 ≤ tol) : same tol a a = true := by
  simp [same, near]; omega

theorem near_symm (tol a b : Int) : near tol a b = near tol b a := by
  simp [near, Bool.and_comm]

theorem same_symm (tol : Int) (a b : Rgb) : same tol a b = same tol b a := by
  simp [same, near_symm tol a.r, near_symm tol a.g, near_symm tol a.b]

/-- D-4 tuning: a tighter tolerance never calls more colours the same. -/
theorem same_monotone (t1 t2 : Int) (a b : Rgb) (h : t1 ≤ t2) (hs : same t1 a b = true) :
    same t2 a b = true := by
  simp [same, near] at hs ⊢; omega

/-- The samples around one edge of a card. The Bool samples say: the colour seen is the card's own.
    `band`: a band is seen beside the card, just before the seam. `under`: the card covers a band
    of another colour that ends at the seam. -/
structure Samples where
  innerBefore : Bool
  innerAfter : Bool
  band : Bool
  lowAfter : Bool
  highAfter : Bool
  under : Bool
deriving DecidableEq, Repr

/-- FR-2.2, FR-2.3: one edge is merged. -/
def merged (s : Samples) : Bool :=
  s.innerBefore && s.innerAfter && (if s.band then s.lowAfter || s.highAfter else s.under)

/-- FR-2.2: a merged edge means: the card's colour through the seam, and a band to lose
    (beside the card, with the colour going on past its width; or covered by it). -/
theorem merged_sound (s : Samples) (h : merged s = true) :
    s.innerBefore = true ∧ s.innerAfter = true ∧
      ((s.band = true ∧ (s.lowAfter = true ∨ s.highAfter = true)) ∨ (s.band = false ∧ s.under = true)) := by
  cases s with
  | mk ib ia bd la ha un => cases ib <;> cases ia <;> cases bd <;> cases la <;> cases ha <;> cases un <;> simp_all [merged]

/-- FR-2.4: rows or a header and a body of the same width (a band beside them, nothing of the card's colour beside the seam)
    are not merged into what is beside them. When both are cards they are a touching pair (Touching.lean, FR-8). -/
theorem stacked_quiet (s : Samples) (hb : s.band = true) (hl : s.lowAfter = false) (hr : s.highAfter = false) :
    merged s = false := by
  simp [merged, hb, hl, hr]

/-- FR-2.3: no band beside the card and none under it that ends at the seam (a plain section, a page body): quiet. -/
theorem no_band_quiet (s : Samples) (hb : s.band = false) (hu : s.under = false) : merged s = false := by
  simp [merged, hb, hu]

/-- FR-2.3: a full-width card whose band ends where it ends is merged, with nothing seen beside it. -/
theorem covered_band_merged (s : Samples) (hi : s.innerBefore = true) (ha : s.innerAfter = true)
    (hb : s.band = false) (hu : s.under = true) : merged s = true := by
  simp [merged, hi, ha, hb, hu]

/-- FR-2.5: a line at the seam, drawn past the card or in its last pixel, is quiet. -/
theorem line_quiet (s : Samples) (h : s.innerAfter = false ∨ s.innerBefore = false) :
    merged s = false := by
  cases h with
  | inl h => simp [merged, h]
  | inr h => simp [merged, h]

/-- FR-2.7: the class of an edge. `screen`: the edge is at the screen's edge (nothing is painted past it).
    `other`: none of the three (an unknown colour, or the card's colour beside an edge that is not merged). -/
inductive Edge where
  | visible
  | merged
  | screen
  | other
deriving DecidableEq, Repr

structure Card where
  top : Edge
  right : Edge
  bottom : Edge
  left : Edge
deriving DecidableEq, Repr

def isMerged (e : Edge) : Nat := if e = Edge.merged then 1 else 0

def mergedCount (c : Card) : Nat := isMerged c.top + isMerged c.right + isMerged c.bottom + isMerged c.left

/-- A merged edge next to an edge of class `other`. -/
def bad (a b : Edge) : Bool :=
  (decide (a = Edge.merged) && decide (b = Edge.other)) || (decide (b = Edge.merged) && decide (a = Edge.other))

/-- FR-2.7: the verdict for a card: one or two merged edges, and no merged edge next to an `other` one. -/
def report (c : Card) : Bool :=
  decide (1 ≤ mergedCount c) && decide (mergedCount c ≤ 2) &&
    !bad c.top c.right && !bad c.right c.bottom && !bad c.bottom c.left && !bad c.left c.top

/-- FR-2.7: a finding has one or two merged edges, so at least two edges of the card are not lost. -/
theorem report_sound (c : Card) (h : report c = true) : 1 ≤ mergedCount c ∧ mergedCount c ≤ 2 := by
  simp [report] at h; omega

/-- FR-2.7: a split layout (three or four edges merged, at most one seen) is quiet. -/
theorem split_quiet (c : Card) (h : 3 ≤ mergedCount c) : report c = false := by
  simp [report]; omega

/-- FR-2.7: no merged edge, no finding. -/
theorem none_quiet (c : Card) (h : mergedCount c = 0) : report c = false := by
  simp [report, h]

/-- FR-2.7: an edge that is neither seen nor merged, next to a merged one, stops the finding. -/
theorem other_quiet (t r l : Edge) (h : r = Edge.other ∨ l = Edge.other) :
    report ⟨t, r, Edge.merged, l⟩ = false := by
  cases h with
  | inl h => subst h; cases t <;> cases l <;> decide
  | inr h => subst h; cases t <;> cases r <;> decide

/-- FR-2.7: the corner: a card in the corner of its band, two edges next to each other merged, is reported. -/
theorem corner_reported : report ⟨Edge.visible, Edge.merged, Edge.merged, Edge.visible⟩ = true := by decide

/-- FR-2.7: one merged edge with the two edges next to it seen is reported, whatever the opposite edge is. -/
theorem single_reported (t : Edge) : report ⟨t, Edge.visible, Edge.merged, Edge.visible⟩ = true := by
  cases t <;> decide

/-- FR-2.7: a full-width card (its sides at the screen's edge) is reported with one merged edge and with both. -/
theorem full_width_reported (t : Edge) (h : t = Edge.visible ∨ t = Edge.merged) :
    report ⟨t, Edge.screen, Edge.merged, Edge.screen⟩ = true := by
  cases h with
  | inl h => subst h; decide
  | inr h => subst h; decide

/-- FR-2.7: the verdict does not change when the card is turned a quarter: one implementation for the four edges. -/
theorem report_turn (c : Card) : report ⟨c.left, c.top, c.right, c.bottom⟩ = report c := by
  cases c with
  | mk t r b l => cases t <;> cases r <;> cases b <;> cases l <;> decide

/-- How far the card goes past the band's end (negative: it ends inside the band). -/
def over (cardEnd bandEnd : Int) : Int := cardEnd - bandEnd

/-- The plain case: the edge is lost when less than `hair` of the band shows past the card. -/
def lost (hair cardEnd bandEnd : Int) : Bool := decide (bandEnd - cardEnd < hair)

/-- FR-3.2: the change of height (top, bottom) or width (left, right) of the fix for one edge. -/
def shrinkBy (over gap : Int) : Int := over + gap

/-- FR-3.2: after the fix exactly `gap` of the band shows past the card, whichever of the two is changed. -/
theorem shorten_gap (cardEnd bandEnd gap : Int) :
    bandEnd - (cardEnd - shrinkBy (over cardEnd bandEnd) gap) = gap := by
  simp [shrinkBy, over]; omega

theorem grow_gap (cardEnd bandEnd gap : Int) :
    (bandEnd + shrinkBy (over cardEnd bandEnd) gap) - cardEnd = gap := by
  simp [shrinkBy, over]; omega

/-- FR-3.4: the fix clears the finding (the gap is at least a hair). -/
theorem shorten_clears (hair cardEnd bandEnd gap : Int) (h : hair ≤ gap) :
    lost hair (cardEnd - shrinkBy (over cardEnd bandEnd) gap) bandEnd = false := by
  have e := shorten_gap cardEnd bandEnd gap
  simp only [lost, decide_eq_false_iff_not]; omega

theorem grow_clears (hair cardEnd bandEnd gap : Int) (h : hair ≤ gap) :
    lost hair cardEnd (bandEnd + shrinkBy (over cardEnd bandEnd) gap) = false := by
  have e := grow_gap cardEnd bandEnd gap
  simp only [lost, decide_eq_false_iff_not]; omega

/-- A card that ends `hair` or more inside its band is never reported. -/
theorem inside_quiet (hair cardEnd bandEnd : Int) (h : hair ≤ bandEnd - cardEnd) :
    lost hair cardEnd bandEnd = false := by
  simp [lost]; omega

/-- A finding of the plain case needs a change of at least `gap - hair + 1`: the fix is never empty. -/
theorem fix_positive (hair cardEnd bandEnd gap : Int) (h : lost hair cardEnd bandEnd = true)
    (hg : hair ≤ gap) : 0 < shrinkBy (over cardEnd bandEnd) gap := by
  simp [lost] at h; simp [shrinkBy, over]; omega

/-- Q-2 of SRS-17 (Srs17.Edge.crowded), restated: a distance above `eps` and below `lo`. -/
def crowded (eps lo d : Int) : Bool := decide (eps < d) && decide (d < lo)

/-- FR-3.4: the gap left by the fix is not in Q-2's range (D-5: gap ≥ lo). -/
theorem fix_not_crowded (eps lo gap : Int) (h : lo ≤ gap) : crowded eps lo gap = false := by
  simp [crowded]; omega

/-- FR-3.3: the card is shortened only when its content keeps `lo` to the new edge, so no Q-2 appears inside it. -/
theorem shorten_keeps_content (eps lo pad k : Int) (h : lo ≤ pad - k) : crowded eps lo (pad - k) = false := by
  simp [crowded]; omega

/-- Witnesses. #f7f7f7 on #ffffff is a band (different); #fefefe is the same colour as #ffffff.
    A card that ends where its band ends (600 px), or 20 px past it, has lost its edge; one that
    ends 16 px before it has not; 0.5 px before it is the limit. -/
example : same 2 ⟨247, 247, 247⟩ ⟨255, 255, 255⟩ = false := by decide
example : same 2 ⟨254, 254, 254⟩ ⟨255, 255, 255⟩ = true := by decide
example : same 2 ⟨255, 255, 252⟩ ⟨255, 255, 255⟩ = false := by decide
example : merged ⟨true, true, true, true, false, false⟩ = true := by decide
example : merged ⟨true, true, true, false, false, false⟩ = false := by decide
example : merged ⟨true, true, false, true, true, false⟩ = false := by decide
example : merged ⟨true, true, false, false, false, true⟩ = true := by decide
example : merged ⟨true, false, true, true, true, true⟩ = false := by decide
example : report ⟨Edge.visible, Edge.visible, Edge.merged, Edge.visible⟩ = true := by decide
example : report ⟨Edge.visible, Edge.merged, Edge.merged, Edge.visible⟩ = true := by decide
example : report ⟨Edge.merged, Edge.visible, Edge.merged, Edge.visible⟩ = true := by decide
example : report ⟨Edge.visible, Edge.merged, Edge.merged, Edge.merged⟩ = false := by decide
example : report ⟨Edge.visible, Edge.other, Edge.merged, Edge.visible⟩ = false := by decide
example : report ⟨Edge.visible, Edge.screen, Edge.merged, Edge.screen⟩ = true := by decide
example : report ⟨Edge.merged, Edge.screen, Edge.merged, Edge.screen⟩ = true := by decide
example : report ⟨Edge.visible, Edge.visible, Edge.visible, Edge.visible⟩ = false := by decide
example : lost 50 60000 60000 = true := by decide
example : lost 50 62000 60000 = true := by decide
example : lost 50 58400 60000 = false := by decide
example : lost 50 59950 60000 = false := by decide
example : lost 50 59975 60000 = true := by decide
example : shrinkBy (over 62000 60000) 1600 = 3600 := by decide
example : shrinkBy (over 60000 60000) 1600 = 1600 := by decide

end Srs28.Seam
