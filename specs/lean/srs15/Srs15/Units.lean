import Srs15.Align
/-!
# SRS-15 design units: the whole and the parts (FR-19, FR-20)

A Penpot design is a tree of design units (page, boards, groups, components, controls,
icons). Each shape has a *path*: the ids of the units from the page root down to its own
unit. A finding about several shapes is reported once, at their *owner*: the deepest unit
that contains all of them, which is the longest common prefix of their paths (FR-19.4).
Which shapes are units (FR-19.1) and the tree itself are built by the code, not modelled.
-/
namespace Srs15.Units

abbrev Path := List Nat

/-- `a` is a prefix of `b`: the unit `a` contains everything under `b`. -/
def Prefix (a b : Path) : Prop := ∃ t, a ++ t = b

/-- Longest common prefix of two paths. -/
def lcp : Path → Path → Path
  | a :: as, b :: bs => if a = b then a :: lcp as bs else []
  | _, _ => []

theorem lcp_prefix_left : ∀ p q : Path, Prefix (lcp p q) p
  | [], _ => ⟨[], rfl⟩
  | _ :: _, [] => ⟨_, rfl⟩
  | a :: as, b :: bs => by
    simp only [lcp]; split
    · obtain ⟨t, ht⟩ := lcp_prefix_left as bs; exact ⟨t, by simp [ht]⟩
    · exact ⟨a :: as, rfl⟩

theorem lcp_comm : ∀ p q : Path, lcp p q = lcp q p
  | [], [] => rfl
  | [], _ :: _ => rfl
  | _ :: _, [] => rfl
  | a :: as, b :: bs => by
    simp only [lcp]
    by_cases h : a = b
    · subst h; simp [lcp_comm as bs]
    · simp [h, Ne.symm h]

theorem lcp_prefix_right (p q : Path) : Prefix (lcp p q) q := by
  rw [lcp_comm]; exact lcp_prefix_left q p

/-- Any unit containing both shapes contains their owner: the owner is the deepest. -/
theorem lcp_greatest : ∀ r p q : Path, Prefix r p → Prefix r q → Prefix r (lcp p q)
  | [], _, _, _, _ => ⟨_, rfl⟩
  | c :: rs, p, q, ⟨t, ht⟩, ⟨u, hu⟩ => by
    subst ht; subst hu
    simp only [List.cons_append, lcp]
    obtain ⟨v, hv⟩ := lcp_greatest rs (rs ++ t) (rs ++ u) ⟨t, rfl⟩ ⟨u, rfl⟩
    exact ⟨v, by simp [hv]⟩

theorem prefix_antisymm (a b : Path) (h1 : Prefix a b) (h2 : Prefix b a) : a = b := by
  obtain ⟨t, ht⟩ := h1; obtain ⟨u, hu⟩ := h2
  have : t.length = 0 := by
    have l1 := congrArg List.length ht; have l2 := congrArg List.length hu
    simp at l1 l2; omega
  rw [List.length_eq_zero_iff.mp this] at ht; simpa using ht

/-- Owner of a finding about the shapes with paths `p :: ps`. -/
def owner (p : Path) (ps : List Path) : Path := ps.foldl lcp p

/-- FR-19.4: the owner contains every shape of the finding. -/
theorem owner_contains : ∀ (p : Path) (ps : List Path), ∀ q ∈ p :: ps, Prefix (owner p ps) q
  | p, [], q, hq => by simp at hq; subst hq; exact ⟨[], by simp [owner]⟩
  | p, r :: rs, q, hq => by
    simp only [owner, List.foldl] at *
    have ih := owner_contains (lcp p r) rs
    simp only [List.mem_cons] at hq
    rcases hq with h | h | h
    · subst h
      obtain ⟨t, ht⟩ := ih (lcp q r) (by simp)
      obtain ⟨u, hu⟩ := lcp_prefix_left q r
      simp only [owner] at ht
      exact ⟨t ++ u, by rw [← List.append_assoc, ht, hu]⟩
    · subst h
      obtain ⟨t, ht⟩ := ih (lcp p q) (by simp)
      obtain ⟨u, hu⟩ := lcp_prefix_right p q
      simp only [owner] at ht
      exact ⟨t ++ u, by rw [← List.append_assoc, ht, hu]⟩
    · exact ih q (by simp [h])

/-- FR-19.4: no deeper unit contains them all: any unit that does contains the owner. -/
theorem owner_deepest : ∀ (p : Path) (ps : List Path) (r : Path),
    (∀ q ∈ p :: ps, Prefix r q) → Prefix r (owner p ps)
  | p, [], r, h => by simpa [owner] using h p (by simp)
  | p, s :: ss, r, h => by
    simp only [owner, List.foldl]
    apply owner_deepest (lcp p s) ss r
    intro q hq
    simp only [List.mem_cons] at hq
    rcases hq with hq | hq
    · subst hq; exact lcp_greatest r p s (h p (by simp)) (h s (by simp))
    · exact h q (by simp [hq])

/-- FR-19.4 (once, deterministic): any two candidates with both properties are the same
    unit, so the owner does not depend on the order in which shapes are listed. -/
theorem owner_unique (shapes : List Path) (o o' : Path)
    (h1 : ∀ q ∈ shapes, Prefix o q) (h2 : ∀ r, (∀ q ∈ shapes, Prefix r q) → Prefix r o)
    (h1' : ∀ q ∈ shapes, Prefix o' q) (h2' : ∀ r, (∀ q ∈ shapes, Prefix r q) → Prefix r o') :
    o = o' := prefix_antisymm o o' (h2' o h1) (h2 o' h1')

/-- FR-20.2: repeated parts are compared in coordinates relative to their own unit, so
    moving one whole sibling unit (the unit and its part together) changes nothing. -/
theorem repeated_part_move_unit (eps near a u b v d : Int) :
    Srs15.Align.nearMiss eps near ((a + d) - (u + d)) (b - v) =
      Srs15.Align.nearMiss eps near (a - u) (b - v) := by
  congr 1; omega

/-- Witnesses. Page 1 › Pricing 2 › Card 5 › Button 9: a near-duplicate colour used in
    Card 5 and in Card 6 is reported at Pricing; two shapes inside Button 9 at Button 9. -/
example : owner [1, 2, 5, 9] [[1, 2, 6]] = [1, 2] := by decide
example : owner [1, 2, 5, 9] [[1, 2, 5, 9]] = [1, 2, 5, 9] := by decide
example : owner [1, 2, 5] [[1, 3], [1, 2, 6]] = [1] := by decide
/-- Title 16 px below the top in cards at y = 100 and y = 400, but 17 px in a third:
    1 px near-miss between repeated parts, wherever the cards are (1/10000 px). -/
example : Srs15.Align.nearMiss 500 20000 (1160000 - 1000000) (4170000 - 4000000) = true := by decide

end Srs15.Units
