/-!
# SRS-17 rule Q-1: mixed side margins (FR-2)

The side margins of a unit's parts (left and right insets from the unit's edges, in 1/100 px)
are merged, sorted and grouped: two neighbouring values join a group when they differ by at
most `near` (D-3: 2 px = 200). The number of groups decides the verdict. Which parts are
counted (FR-2.1) and the sorting are done by the code; the model takes the sorted list.
-/
namespace Srs17.Margins

/-- FR-2.2: number of groups of a sorted list (single linkage with `near`). -/
def clusters (near : Int) : List Int → Nat
  | [] => 0
  | [_] => 1
  | a :: b :: rest => (if b - a ≤ near then 0 else 1) + clusters near (b :: rest)

inductive Verdict
  | quiet
  | hint
  | warning
  deriving DecidableEq, Repr

/-- FR-2.3: one margin is quiet, two are a hint, three or more a warning. -/
def verdict (k : Nat) : Verdict :=
  if 3 ≤ k then .warning else if k = 2 then .hint else .quiet

/-- A list with at least one value has at least one group. -/
theorem clusters_pos (near a : Int) : ∀ rest : List Int, 1 ≤ clusters near (a :: rest)
  | [] => by simp [clusters]
  | b :: rest => by
    have ih := clusters_pos near b rest
    simp only [clusters]
    omega

/-- NFR-4: moving the whole unit (every margin is relative to it) changes nothing; here,
    adding the same `d` to every value keeps the groups. -/
theorem clusters_translate (near d : Int) : ∀ xs : List Int,
    clusters near (xs.map (· + d)) = clusters near xs
  | [] => rfl
  | [_] => rfl
  | a :: b :: rest => by
    have ih := clusters_translate near d (b :: rest)
    simp only [List.map] at ih ⊢
    rw [clusters, clusters, ih]
    have : b + d - (a + d) = b - a := by omega
    rw [this]

/-- D-3 tuning is safe: a larger `near` never adds a group. -/
theorem clusters_antitone (n1 n2 : Int) (h : n1 ≤ n2) : ∀ xs : List Int,
    clusters n2 xs ≤ clusters n1 xs
  | [] => Nat.le_refl _
  | [_] => Nat.le_refl _
  | a :: b :: rest => by
    have ih := clusters_antitone n1 n2 h (b :: rest)
    simp only [clusters]
    split <;> split <;> omega

/-- FR-2.4 fix: when every part uses the same margin `m`, there is one group. -/
theorem clusters_const (near m : Int) (h : 0 ≤ near) : ∀ n : Nat,
    clusters near (m :: List.replicate n m) = 1
  | 0 => rfl
  | n + 1 => by
    rw [List.replicate_succ, clusters, clusters_const near m h n]
    simp [h]

/-- FR-2.4: applying the fix leaves the unit quiet. -/
theorem fix_quiet (near m : Int) (h : 0 ≤ near) (n : Nat) :
    verdict (clusters near (m :: List.replicate n m)) = .quiet := by
  rw [clusters_const near m h n]; rfl

/-- Values that differ only by `near` steps are one group (a chain of near-misses is B-2's job). -/
theorem near_chain_one (near : Int) : ∀ (a : Int) (rest : List Int),
    (∀ p ∈ (a :: rest).zip rest, p.2 - p.1 ≤ near) → clusters near (a :: rest) = 1
  | _, [] => fun _ => rfl
  | a, b :: rest => by
    intro h
    have hab : b - a ≤ near := h (a, b) (by simp)
    have ih := near_chain_one near b rest (fun p hp => h p (by
      simp only [List.zip_cons_cons, List.mem_cons]; exact Or.inr hp))
    simp only [clusters, ih, hab, ite_true]

/-- More groups never lower the verdict. -/
def rank : Verdict → Nat
  | .quiet => 0
  | .hint => 1
  | .warning => 2

theorem verdict_monotone (k1 k2 : Nat) (h : k1 ≤ k2) : rank (verdict k1) ≤ rank (verdict k2) := by
  unfold verdict
  split <;> split <;> (try split) <;> (try split) <;> simp [rank] <;> omega

/-- Witness (1/100 px), the "Search Results" screen of §1: cards at 2 and 3 px, title, subtitle,
    count and chip at 22 px, search and map button at 35 px: three groups, a warning. -/
example : clusters 200 [200, 300, 2200, 2200, 2200, 2200, 3500, 3500, 3500, 3500] = 3 := by decide
example : verdict 3 = .warning := by decide
/-- A clean screen: every part at 16 px. -/
example : clusters 200 [1600, 1600, 1600, 1600] = 1 := by decide
/-- 16 and 17 px are one margin (a near-miss for B-2, not a second margin). -/
example : clusters 200 [1600, 1700] = 1 := by decide
/-- Content at 16 px and an inset button at 32 px: a hint. -/
example : verdict (clusters 200 [1600, 1600, 3200, 3200]) = .hint := by decide

end Srs17.Margins
