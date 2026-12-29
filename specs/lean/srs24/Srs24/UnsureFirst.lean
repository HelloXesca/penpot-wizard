/-!
# SRS-24 D-22, FR-7.4, NFR-1, AC-53: the Hint of `main_action` first among the Unsure lines

Code: `formatJudgementsBlock` (src/utils/judgeBlock.js). A line is its key (`Nat`). `sure`: the lines above the
Unsure ones, in their order; `uns`: the Unsure lines of the layout without the rule. `ok k`: taken as given, "with
the last `k` Unsure lines left out and the Hint put in, the text fits and every other line is as before".
-/
namespace Srs24.UnsureFirst

/-- The smallest `k` from `from` with `ok k`, trying `fuel` values. -/
def least (ok : Nat → Bool) : Nat → Nat → Option Nat
  | _, 0 => none
  | k, fuel + 1 => if ok k then some k else least ok (k + 1) fuel

/-- How many of the last Unsure lines give way: 0 to all of them; `none`: no number makes room. -/
def giveWay (ok : Nat → Bool) (n : Nat) : Option Nat := least ok 0 (n + 1)

/-- The lines of the block. `hint`: the key of the Hint of `main_action` when it is given and has no line yet. -/
def layout (ok : Nat → Bool) (sure uns : List Nat) : Option Nat → List Nat
  | none => sure ++ uns
  | some m => match giveWay ok uns.length with
    | none => sure ++ uns
    | some k => sure ++ m :: uns.take (uns.length - k)

/-- "and N more": the Hint leaves the count, each line that gave way joins it. -/
def moreAfter (more k : Nat) : Nat := more - 1 + k

/-- The Hint already has a line: it only moves up. -/
def moveFirst (sure uns : List Nat) (m : Nat) : List Nat := sure ++ m :: uns.erase m

theorem least_ok (ok : Nat → Bool) : ∀ (fuel k r : Nat), least ok k fuel = some r → ok r = true := by
  intro fuel
  induction fuel with
  | zero => intro k r h; simp [least] at h
  | succ f ih =>
    intro k r h
    by_cases hk : ok k = true
    · simp [least, hk] at h; exact h ▸ hk
    · simp [least, hk] at h; exact ih _ _ h

theorem least_range (ok : Nat → Bool) : ∀ (fuel k r : Nat), least ok k fuel = some r → k ≤ r ∧ r < k + fuel := by
  intro fuel
  induction fuel with
  | zero => intro k r h; simp [least] at h
  | succ f ih =>
    intro k r h
    by_cases hk : ok k = true
    · simp [least, hk] at h; omega
    · simp [least, hk] at h; have := ih _ _ h; omega

theorem least_min (ok : Nat → Bool) : ∀ (fuel k r : Nat), least ok k fuel = some r → ∀ j, k ≤ j → j < r → ok j = false := by
  intro fuel
  induction fuel with
  | zero => intro k r h; simp [least] at h
  | succ f ih =>
    intro k r h j hj hr
    by_cases hk : ok k = true
    · simp [least, hk] at h; omega
    · simp [least, hk] at h
      by_cases e : j = k
      · subst e; simpa using hk
      · exact ih _ _ h j (by omega) hr

theorem least_none (ok : Nat → Bool) : ∀ (fuel k : Nat), least ok k fuel = none → ∀ j, k ≤ j → j < k + fuel → ok j = false := by
  intro fuel
  induction fuel with
  | zero => intro k _ j h1 h2; omega
  | succ f ih =>
    intro k h j hj hr
    by_cases hk : ok k = true
    · simp [least, hk] at h
    · simp [least, hk] at h
      by_cases e : j = k
      · subst e; simpa using hk
      · exact ih _ h j (by omega) (by omega)

/-- Without the Hint (not given, dismissed, ignored, switched off) the lines are the lines of before. -/
theorem no_hint_same (ok : Nat → Bool) (sure uns : List Nat) : layout ok sure uns none = sure ++ uns := rfl

/-- When no number of Unsure lines makes room, the lines are the lines of before: the Hint stays out. -/
theorem no_room_same (ok : Nat → Bool) (sure uns : List Nat) (m : Nat) (h : giveWay ok uns.length = none) :
    layout ok sure uns (some m) = sure ++ uns := by
  simp [layout, h]

/-- With no Unsure line and no room for one more line, nothing changes. -/
theorem none_to_give_way (ok : Nat → Bool) (sure : List Nat) (m : Nat) (h : ok 0 = false) :
    layout ok sure [] (some m) = sure := by
  simp [layout, giveWay, least, h]

/-- No Breaker, Confirmed or Looks wrong line is lost or moved: they open the block, in their order. -/
theorem sure_kept (ok : Nat → Bool) (sure uns : List Nat) (hint : Option Nat) :
    ∃ rest, layout ok sure uns hint = sure ++ rest := by
  cases hint with
  | none => exact ⟨uns, rfl⟩
  | some m =>
    cases h : giveWay ok uns.length with
    | none => exact ⟨uns, by simp [layout, h]⟩
    | some k => exact ⟨m :: uns.take (uns.length - k), by simp [layout, h]⟩

/-- The Hint is the first Unsure line; after it come the first Unsure lines of before, in their order: only the
last ones gave way, as few as possible, and with them the text fits. -/
theorem hint_first (ok : Nat → Bool) (sure uns : List Nat) (m k : Nat) (h : giveWay ok uns.length = some k) :
    layout ok sure uns (some m) = sure ++ m :: uns.take (uns.length - k)
      ∧ k ≤ uns.length ∧ ok k = true ∧ ∀ j, j < k → ok j = false := by
  have r := least_range ok _ _ _ h
  exact ⟨by simp [layout, h], by omega, least_ok ok _ _ _ h, fun j hj => least_min ok _ _ _ h j (Nat.zero_le _) hj⟩

/-- The Hint is given whenever some number of Unsure lines makes room. -/
theorem given_when_room (ok : Nat → Bool) (sure uns : List Nat) (m j : Nat) (hj : j ≤ uns.length) (h : ok j = true) :
    m ∈ layout ok sure uns (some m) := by
  cases e : giveWay ok uns.length with
  | none => have := least_none ok _ _ e j (Nat.zero_le _) (by omega); simp [this] at h
  | some k => simp [layout, e]

/-- Only Unsure lines give way: every line of the new block is the Hint or a line of before. -/
theorem nothing_new (ok : Nat → Bool) (sure uns : List Nat) (m x : Nat) (h : x ∈ layout ok sure uns (some m)) :
    x = m ∨ x ∈ sure ++ uns := by
  cases e : giveWay ok uns.length with
  | none => simp [layout, e] at h; right; simpa using h
  | some k =>
    simp [layout, e] at h
    rcases h with h | h | h
    · right; simp [h]
    · left; exact h
    · right; simp [List.mem_of_mem_take h]

/-- "and N more" stays right: the lines listed and the ones not listed are together one more than the lines of
before with theirs, less the Hint that was counted there. -/
theorem more_right (ok : Nat → Bool) (sure uns : List Nat) (m k more : Nat) (h : giveWay ok uns.length = some k)
    (hm : 1 ≤ more) :
    (layout ok sure uns (some m)).length + moreAfter more k = (sure ++ uns).length + more := by
  have r := least_range ok _ _ _ h
  simp [layout, h, moreAfter, List.length_take]
  omega

/-- A Hint that already has a line only moves: the same lines, and the sure ones still open the block. -/
theorem move_perm (sure uns : List Nat) (m : Nat) (h : m ∈ uns) : (moveFirst sure uns m).Perm (sure ++ uns) :=
  (List.perm_cons_erase h).symm.append_left sure

/-- The model's `ok` when only the room and the 3 Unsure lines count; lengths as `len`. -/
def okRoom (len : Nat → Nat) (room cap : Nat) (sure uns : List Nat) (m k : Nat) : Bool :=
  decide (((sure ++ m :: uns.take (uns.length - k)).map len).sum ≤ room) && decide (uns.length - k + 1 ≤ cap)

/-- With that `ok`, the new block is within the room and has at most `cap` Unsure lines. -/
theorem limits_kept (len : Nat → Nat) (room cap : Nat) (sure uns : List Nat) (m k : Nat)
    (h : giveWay (okRoom len room cap sure uns m) uns.length = some k) :
    ((layout (okRoom len room cap sure uns m) sure uns (some m)).map len).sum ≤ room
      ∧ (uns.take (uns.length - k)).length + 1 ≤ cap := by
  have o := least_ok _ _ _ _ h
  have r := least_range _ _ _ _ h
  simp [okRoom] at o
  refine ⟨by simpa [layout, h] using o.1, ?_⟩
  simp [List.length_take]; omega

-- Fixed values (not vacuous). Screen B: 3 Unsure lines listed (the cap), the Hint 9 out: the last one gives way.
example : giveWay (okRoom (fun _ => 100) 4000 3 [1, 2] [3, 4, 5] 9) 3 = some 1 := by decide
example : layout (okRoom (fun _ => 100) 4000 3 [1, 2] [3, 4, 5] 9) [1, 2] [3, 4, 5] (some 9) = [1, 2, 9, 3, 4] := by decide
example : moreAfter 5 1 = 5 := rfl
-- a long Hint (250) in a full text: two short lines (100 each) give way
example : layout (okRoom (fun x => if x = 9 then 250 else 100) 500 3 [1, 2] [3, 4, 5] 9) [1, 2] [3, 4, 5] (some 9) = [1, 2, 9] := by decide
-- room and a free place: nothing gives way
example : layout (okRoom (fun _ => 100) 4000 3 [1] [3] 9) [1] [3] (some 9) = [1, 9, 3] := by decide
-- the sure lines fill the room: the Hint stays out, the lines are those of before
example : layout (okRoom (fun _ => 100) 250 3 [1, 2] [3] 9) [1, 2] [3] (some 9) = [1, 2, 3] := by decide
-- no Unsure line and no room
example : layout (okRoom (fun _ => 100) 200 3 [1, 2] [] 9) [1, 2] [] (some 9) = [1, 2] := by decide
example : moveFirst [1, 2] [3, 4, 9] 9 = [1, 2, 9, 3, 4] := by decide

end Srs24.UnsureFirst
