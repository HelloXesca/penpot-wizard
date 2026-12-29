/-!
# SRS-24 FR-9.15, AC-36: a category that is the screen's name is ignored

Code: `nameKey`, `categoryIsName` and the use of the context in `runCascade` (src/utils/judgeCascade.js), and
`lastContext` in src/stores/judgeStore.js. Characters are `Nat`; `keep` (letter, digit or mark) and `fold` (NFKC and
lower case) are parameters, so the Unicode tables are not modelled.
-/
namespace Srs24.Category

variable (keep : Nat → Bool) (fold : Nat → Nat)

def norm (s : List Nat) : List Nat := (s.filter keep).map fold

/-- Whole equality; an empty normalised value matches nothing. -/
def isName (cat : List Nat) (names : List (List Nat)) : Bool :=
  norm keep fold cat != [] && names.any (fun n => norm keep fold n == norm keep fold cat)

def effective (cat : List Nat) (names : List (List Nat)) : Option (List Nat) :=
  if cat = [] ∨ isName keep fold cat names = true then none else some cat

/-- Where a category goes: the context text, the cache key, the context kept for channel B, and `typicality`. -/
structure Used where
  context : Option (List Nat)
  key : Option (List Nat)
  stored : Option (List Nat)
  typicality : Bool
  deriving DecidableEq, Repr

def used (cat : List Nat) (names : List (List Nat)) : Used :=
  let e := effective keep fold cat names
  { context := e, key := e, stored := e, typicality := e.isSome }

theorem empty_matches_nothing (cat : List Nat) (names : List (List Nat)) (h : norm keep fold cat = []) :
    isName keep fold cat names = false := by
  simp [isName, h]

/-- An ignored category is as if none was given, everywhere. -/
theorem ignored_as_none (cat : List Nat) (names : List (List Nat)) (h : isName keep fold cat names = true) :
    used keep fold cat names = used keep fold [] names := by
  simp [used, effective, h]

theorem kept_otherwise (cat : List Nat) (names : List (List Nat)) (h : cat ≠ []) (hn : isName keep fold cat names = false) :
    used keep fold cat names = { context := some cat, key := some cat, stored := some cat, typicality := true } := by
  simp [used, effective, h, hn]

theorem any_name_counts (cat n : List Nat) (names : List (List Nat)) (hm : n ∈ names)
    (he : norm keep fold n = norm keep fold cat) (hne : norm keep fold cat ≠ []) :
    isName keep fold cat names = true := by
  simp only [isName, Bool.and_eq_true, List.any_eq_true]
  exact ⟨by simpa using hne, n, hm, by simpa using he⟩

/-- 0 is a space. Containment and a prefix of the name do not count; spaces do not matter. -/
theorem whole_only :
    isName (· != 0) id [1, 2] [[1, 2, 0, 3]] = false
      ∧ isName (· != 0) id [3, 1, 2] [[1, 2]] = false
      ∧ isName (· != 0) id [1, 0, 2] [[1, 2]] = true := by
  decide

end Srs24.Category
