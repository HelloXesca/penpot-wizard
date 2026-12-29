/-!
# SRS-24 FR-11.4, FR-11.7, AC-48: groups of Page check

Code: `groupFindings`, `groupedOrder` (src/utils/findingGroups.js) and `ignoreFindings`
(src/stores/beautyLintStore.js). A finding is its key and the three things a group shares: rule, shown level and
variant (the name and the effect people read). What a group says (texts, the range of measurements) is not modelled.
-/
namespace Srs24.Groups

structure Finding where
  key : Nat
  rule : Nat
  level : Nat
  variant : Nat
  deriving DecidableEq, Repr

abbrev Gid := Nat × Nat × Nat

def gid (f : Finding) : Gid := (f.rule, f.level, f.variant)

structure Group where
  id : Gid
  places : List Finding
  deriving DecidableEq, Repr

/-- `fuel`: at least the length of the list. The first finding opens a group and takes every later one like it. -/
def groupN : Nat → List Finding → List Group
  | 0, _ => []
  | _, [] => []
  | n + 1, f :: rest =>
    { id := gid f, places := f :: rest.filter (fun x => gid x == gid f) }
      :: groupN n (rest.filter (fun x => !(gid x == gid f)))

def group (fs : List Finding) : List Group := groupN fs.length fs

/-- The order of the list, and of the request (FR-11.7 takes its first 20). -/
def flat (gs : List Group) : List Finding := gs.flatMap (·.places)

def places (gs : List Group) : Nat := (gs.map (·.places.length)).sum

theorem split_length (p : Finding → Bool) (l : List Finding) :
    (l.filter p).length + (l.filter (fun x => !p x)).length = l.length := by
  induction l with
  | nil => rfl
  | cons a t ih => by_cases h : p a = true <;> simp [List.filter, h] <;> omega

theorem split_count (p : Finding → Bool) (a : Finding) (l : List Finding) :
    (l.filter p).count a + (l.filter (fun x => !p x)).count a = l.count a := by
  induction l with
  | nil => rfl
  | cons b t ih =>
    simp only [List.filter_cons]
    by_cases h : p b = true
    · simp [h, List.count_cons]; omega
    · simp [h, List.count_cons]; omega

/-- FR-11.4: the counts count places. The places of all groups are as many as the findings. -/
theorem places_sum : ∀ (n : Nat) (fs : List Finding), fs.length ≤ n → places (groupN n fs) = fs.length := by
  intro n
  induction n with
  | zero => intro fs h; cases fs with
    | nil => rfl
    | cons a t => simp at h
  | succ n ih =>
    intro fs h
    cases fs with
    | nil => rfl
    | cons f rest =>
      have hl := split_length (fun x => gid x == gid f) rest
      have h2 : (rest.filter (fun x => !(gid x == gid f))).length ≤ n := by simp at h; omega
      have := ih _ h2
      simp [places] at this
      simp [groupN, places, this]
      omega

/-- Grouping adds nothing and loses nothing: every finding is in the groups as often as in the list. -/
theorem nothing_lost : ∀ (n : Nat) (fs : List Finding), fs.length ≤ n → ∀ a, (flat (groupN n fs)).count a = fs.count a := by
  intro n
  induction n with
  | zero => intro fs h a; cases fs with
    | nil => rfl
    | cons b t => simp at h
  | succ n ih =>
    intro fs h a
    cases fs with
    | nil => rfl
    | cons f rest =>
      have hl := split_length (fun x => gid x == gid f) rest
      have hc := split_count (fun x => gid x == gid f) a rest
      have h2 : (rest.filter (fun x => !(gid x == gid f))).length ≤ n := by simp at h; omega
      have := ih _ h2 a
      simp [flat] at this
      simp [groupN, flat, List.count_cons, this]
      omega

/-- Inside a group every place has the group's rule, level and variant. -/
theorem same_inside : ∀ (n : Nat) (fs : List Finding), ∀ g ∈ groupN n fs, ∀ m ∈ g.places, gid m = g.id := by
  intro n
  induction n with
  | zero => intro fs g hg; simp [groupN] at hg
  | succ n ih =>
    intro fs g hg m hm
    cases fs with
    | nil => simp [groupN] at hg
    | cons f rest =>
      simp [groupN] at hg
      rcases hg with rfl | hg
      · simp at hm
        rcases hm with rfl | ⟨_, e⟩
        · rfl
        · exact e
      · exact ih _ g hg m hm

theorem ids_from_list : ∀ (n : Nat) (fs : List Finding), ∀ g ∈ groupN n fs, ∃ f ∈ fs, gid f = g.id := by
  intro n
  induction n with
  | zero => intro fs g hg; simp [groupN] at hg
  | succ n ih =>
    intro fs g hg
    cases fs with
    | nil => simp [groupN] at hg
    | cons f rest =>
      simp [groupN] at hg
      rcases hg with rfl | hg
      · exact ⟨f, by simp, rfl⟩
      · obtain ⟨x, hx, e⟩ := ih _ g hg
        simp at hx
        exact ⟨x, by simp [hx.1], e⟩

/-- No two groups share rule, level and variant. With `same_inside`: a finding is in exactly one group. -/
theorem ids_differ : ∀ (n : Nat) (fs : List Finding), ((groupN n fs).map (·.id)).Nodup := by
  intro n
  induction n with
  | zero => intro fs; simp [groupN]
  | succ n ih =>
    intro fs
    cases fs with
    | nil => simp [groupN]
    | cons f rest =>
      simp only [groupN, List.map_cons, List.nodup_cons]
      refine ⟨?_, ih _⟩
      intro hmem
      simp at hmem
      obtain ⟨g, hg, e⟩ := hmem
      obtain ⟨x, hx, ex⟩ := ids_from_list _ _ g hg
      simp at hx
      exact hx.2 (ex.trans e)

/-- A group stands where its first place stood, and its places keep the order of the list. -/
theorem first_leads (n : Nat) (f : Finding) (rest : List Finding) :
    ∃ more tail, groupN (n + 1) (f :: rest) = { id := gid f, places := f :: more } :: tail := ⟨_, _, rfl⟩

theorem order_kept : ∀ (n : Nat) (fs : List Finding), ∀ g ∈ groupN n fs, g.places.Sublist fs := by
  intro n
  induction n with
  | zero => intro fs g hg; simp [groupN] at hg
  | succ n ih =>
    intro fs g hg
    cases fs with
    | nil => simp [groupN] at hg
    | cons f rest =>
      simp [groupN] at hg
      rcases hg with rfl | hg
      · exact List.Sublist.cons_cons _ List.filter_sublist
      · exact ((ih _ g hg).trans List.filter_sublist).cons _

/-- The first places of the groups, in the order of the groups, are in the order of the list. -/
theorem firsts_in_order : ∀ (n : Nat) (fs : List Finding), ((groupN n fs).filterMap (·.places.head?)).Sublist fs := by
  intro n
  induction n with
  | zero => intro fs; simp [groupN]
  | succ n ih =>
    intro fs
    cases fs with
    | nil => simp [groupN]
    | cons f rest =>
      simp only [groupN, List.filterMap_cons, List.head?_cons]
      exact List.Sublist.cons_cons _ ((ih _).trans List.filter_sublist)

theorem group_places_sum (fs : List Finding) : places (group fs) = fs.length := places_sum _ _ (Nat.le_refl _)

theorem group_nothing_lost (fs : List Finding) (a : Finding) : (flat (group fs)).count a = fs.count a :=
  nothing_lost _ _ (Nat.le_refl _) a

/-- FR-11.7: the request takes the first places in the order the list shows, so the first finding of the list is in it. -/
def request (max : Nat) (fs : List Finding) : List Finding := (flat (group fs)).take max

theorem request_starts_with_first (max : Nat) (f : Finding) (rest : List Finding) :
    (request (max + 1) (f :: rest)).head? = some f := by
  simp [request, group, groupN, flat]

/-! ## Ignore on a group (AC-48) -/

/-- Ignore on a group remembers the keys of the places it has now. -/
def ignoreGroup (ignored : List Nat) (g : Group) : List Nat := ignored ++ g.places.map (·.key)

def visible (ignored : List Nat) (fs : List Finding) : List Finding := fs.filter (fun f => !ignored.contains f.key)

/-- Every place the group has now is gone from the list. -/
theorem present_hidden (ignored : List Nat) (g : Group) (fs : List Finding) :
    ∀ m ∈ g.places, m ∉ visible (ignoreGroup ignored g) fs := by
  intro m hm h
  simp [visible, ignoreGroup] at h
  exact h.2.2 m hm rfl

/-- A place that comes later, with a key the group did not have, is listed. -/
theorem later_listed (ignored : List Nat) (g : Group) (fs : List Finding) (f : Finding)
    (hf : f ∈ fs) (hi : f.key ∉ ignored) (hk : ∀ m ∈ g.places, m.key ≠ f.key) :
    f ∈ visible (ignoreGroup ignored g) fs := by
  simp [visible, ignoreGroup]
  exact ⟨hf, hi, fun m hm e => hk m hm e⟩

/-- Ignore changes nothing else: what was ignored stays ignored, and only keys of the group are added. -/
theorem only_its_keys (ignored : List Nat) (g : Group) (k : Nat) :
    k ∈ ignoreGroup ignored g ↔ k ∈ ignored ∨ ∃ m ∈ g.places, m.key = k := by
  simp [ignoreGroup]

/-! ## AC-48 on fixed values: 12 places of one rule, then a thirteenth -/

def twelve : List Finding := (List.range 12).map (fun k => { key := k, rule := 1, level := 1, variant := 0 })
def thirteenth : Finding := { key := 12, rule := 1, level := 1, variant := 0 }

theorem twelve_one_group : (group twelve).length = 1 ∧ places (group twelve) = 12 := by decide

theorem thirteenth_listed :
    (group twelve).map (fun g => visible (ignoreGroup [] g) (twelve ++ [thirteenth])) = [[thirteenth]] := by decide

/-- Two rules mixed: two groups, the first rule seen first, order kept inside. -/
theorem mixed :
    (group [⟨0, 1, 1, 0⟩, ⟨1, 2, 1, 0⟩, ⟨2, 1, 1, 0⟩, ⟨3, 1, 2, 0⟩]).map (fun g => g.places.map (·.key))
      = [[0, 2], [1], [3]] := by decide

end Srs24.Groups
