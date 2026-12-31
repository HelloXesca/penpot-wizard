/-!
# The two ways out for a component on another page than the home (SRS-25)

SRS-25 FR-5.11, FR-1.2 rule 1 and FR-1.7 (W-1, W-2). Followed on the code by `src/utils/__tests__/waysOut.model.test.js`
(`waysOut` and `buildPlan` in `src/utils/dsMove.js`, `placeKind` in `src/utils/dsHome.js`).

A unit is on a page and may be inside a top-level component board. A home of the user's choice is a whole page or one
board. That a plugin cannot take a unit to another page (T-2 failed) is the definition of `canMove`. Several home
boards at once, a second `COMPONENTS` board, the reasons for which a unit is left alone and the words are not
modelled. So `board_home_all_movable_there` is wider than the code, which leaves a stray of a second `COMPONENTS` board.
-/
namespace Srs26.WaysOut

structure Item where
  page : Nat
  board : Option Nat
  deriving DecidableEq, Repr

inductive Home where
  | page (p : Nat)
  | board (p b : Nat)
  deriving DecidableEq, Repr

def homePage : Home → Nat
  | .page p => p
  | .board p _ => p

def inHome : Home → Item → Bool
  | .page p, u => u.page == p
  | .board p b, u => u.page == p && u.board == some b

def stray (h : Home) (u : Item) : Bool := !inHome h u

def canMove (h : Home) (u : Item) : Bool := stray h u && u.page == homePage h

def cantMove (h : Home) (u : Item) : Bool := stray h u && u.page != homePage h

/-- The units on page `p`. -/
def here (p : Nat) (us : List Item) : Nat := (us.filter (fun u => u.page == p)).length

/-- The units on another page than the home. -/
def left (h : Home) (us : List Item) : Nat := (us.filter (fun u => u.page != homePage h)).length

/-- A way out changes the home and nothing else. -/
def takeWay (way : Home) (file : Home × List Item) : Home × List Item := (way, file.2)

/-- FR-1.7: every stray is in exactly one of the two lists, and no unit in place is in one. -/
theorem split (h : Home) (u : Item) :
    stray h u = (canMove h u || cantMove h u) ∧ (canMove h u && cantMove h u) = false := by
  unfold canMove cantMove
  cases hs : stray h u <;> cases hp : (u.page == homePage h) <;> simp [bne, hp]

/-- FR-5.11, way 1: with a whole page as the home, no unit of that page is a stray. -/
theorem page_home_none_left_there (p : Nat) (u : Item) (hp : u.page = p) : stray (.page p) u = false := by
  simp [stray, inHome, hp]

/-- FR-5.11, way 2: with a board on page `p` as the home, every stray of that page can be moved. -/
theorem board_home_all_movable_there (p b : Nat) (u : Item) (hp : u.page = p) (hs : stray (.board p b) u = true) :
    canMove (.board p b) u = true := by
  simp [canMove, hs, homePage, hp]

/-- D-5.4-4: what a way says it leaves and what is on its page are all the units. -/
theorem left_counts (h : Home) (us : List Item) : left h us + here (homePage h) us = us.length := by
  induction us with
  | nil => rfl
  | cons u rest ih =>
    unfold left here at ih ⊢
    cases hp : (u.page == homePage h) <;> simp [bne, hp] at ih ⊢ <;> omega

/-- FR-5.11: the page "where most units already are" leaves no more of them outside than any other page. -/
theorem most_units_least_left (p q : Nat) (us : List Item) (most : ∀ r, here r us ≤ here p us) :
    left (.page p) us ≤ left (.page q) us := by
  have hp := left_counts (.page p) us
  have hq := left_counts (.page q) us
  have := most q
  simp only [homePage] at hp hq
  omega

/-- FR-5.11, FR-1.2 rule 1: taking a way moves nothing. -/
theorem choice_moves_nothing (way : Home) (file : Home × List Item) : (takeWay way file).2 = file.2 := rfl

/-- Why each way says what it leaves (D-5.4-4): the second way can put more units on other pages than before. -/
example :
    let us : List Item := [⟨1, some 1⟩, ⟨1, some 1⟩, ⟨1, some 1⟩, ⟨2, none⟩, ⟨2, none⟩]
    left (.board 1 1) us < left (.board 2 7) us := by decide

end Srs26.WaysOut
