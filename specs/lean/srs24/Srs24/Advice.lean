/-!
# SRS-24 FR-6.1, FR-7.1, FR-7.4, AC-37, AC-38: the general advice

Code: `opinionCard` (src/utils/opinionList.js), `detailLine` and the modes of `formatJudgementsBlock`
(src/utils/judgeBlock.js). Advices are `Nat`; the lengths of the blocks are taken as given.
-/
namespace Srs24.Advice

/-- The Try of a card or of an agent's line. `hint`: a Hint card, or an Unsure line. -/
def cardTry (hint : Bool) (cause own general : Option Nat) : Option Nat :=
  if hint then none else cause <|> own <|> general

theorem known_wins (c : Nat) (own general : Option Nat) : cardTry false (some c) own general = some c := rfl

theorem own_before_general (o : Nat) (general : Option Nat) : cardTry false none (some o) general = some o := rfl

theorem general_when_unclear (general : Option Nat) : cardTry false none none general = general := rfl

theorem hint_none (cause own general : Option Nat) : cardTry true cause own general = none := rfl

theorem same_without_general (hint : Bool) (cause own general : Option Nat)
    (h : cause.isSome = true ∨ own.isSome = true ∨ hint = true) :
    cardTry hint cause own general = cardTry hint cause own none := by
  cases hint <;> cases cause <;> cases own <;> simp_all [cardTry]

/-- The index of the first block length that fits: the modes in their order, general advice first. -/
def firstFit (limit : Nat) : List Nat → Option Nat
  | [] => none
  | b :: rest => if b ≤ limit then some 0 else (firstFit limit rest).map (· + 1)

theorem general_first (limit g : Nat) (rest : List Nat) (h : g ≤ limit) : firstFit limit (g :: rest) = some 0 := by
  simp [firstFit, h]

/-- A block with the general advice that does not fit leaves the choice to the modes of before. -/
theorem gives_way (limit g : Nat) (rest : List Nat) (h : limit < g) :
    firstFit limit (g :: rest) = (firstFit limit rest).map (· + 1) := by
  have : ¬ g ≤ limit := by omega
  simp [firstFit, this]

/-- When the general text is used, the text without it (not longer) would have been the first of the others. -/
theorem nothing_lost (limit full g : Nat) (rest : List Nat) (hf : full ≤ g) (hg : g ≤ limit) :
    firstFit limit (full :: rest) = some 0 := by
  have : full ≤ limit := by omega
  simp [firstFit, this]

end Srs24.Advice
