/-!
# SRS-33: making room for a write (FR-1 to FR-4)

The limit of the browser's storage cannot be read. The model therefore takes `fits`, any function
that says whether the write fits once a given list of chats is gone. Nothing is assumed about it.
A chat is its id. Candidates are oldest first.
-/
namespace Srs33

abbrev Id := Nat

/-- FR-2.1: remove one more candidate, try again, stop at the first try that fits. -/
def go (fits : List Id → Bool) : List Id → List Id → Option (List Id)
  | _, [] => none
  | removed, c :: rest =>
    if fits (removed ++ [c]) then some (removed ++ [c]) else go fits (removed ++ [c]) rest

/-- The chats to remove, or `none` when the write is not made. -/
def cleanup (fits : List Id → Bool) (allowed : Bool) (cands : List Id) : Option (List Id) :=
  if fits [] then some [] else if allowed then go fits [] cands else none

structure State where
  list : List Id     -- the chat list, oldest first
  msgs : List Id     -- chats with stored messages
  ledgers : List Id  -- chats with a usage ledger
  deriving DecidableEq, Repr

/-- FR-2.2, FR-2.4: never a kept chat (the written one, the open one, the last two opened), never one with nothing stored. -/
def candidates (s : State) (keep : List Id) : List Id :=
  s.list.filter (fun c => !keep.contains c && (s.msgs.contains c || s.ledgers.contains c))

def without (removed : List Id) (s : State) : State :=
  { list := s.list.filter (fun c => !removed.contains c)
    msgs := s.msgs.filter (fun c => !removed.contains c)
    ledgers := s.ledgers.filter (fun c => !removed.contains c) }

/-- One write: the new state, the chats removed, and whether it was written. -/
def step (fits : List Id → Bool) (allowed : Bool) (keep : List Id) (s : State) : State × List Id × Bool :=
  match cleanup fits allowed (candidates s keep) with
  | some removed => (without removed s, removed, true)
  | none => (s, [], false)

theorem go_spec (fits : List Id → Bool) : ∀ (cands acc r : List Id), go fits acc cands = some r →
    ∃ taken rest, cands = taken ++ rest ∧ r = acc ++ taken ∧ fits r = true ∧
      ∀ p, p <+: taken → p ≠ taken → p ≠ [] → fits (acc ++ p) = false := by
  intro cands
  induction cands with
  | nil => intro acc r h; simp [go] at h
  | cons c rest ih =>
    intro acc r h
    unfold go at h
    by_cases hf : fits (acc ++ [c]) = true
    · simp only [hf, ↓reduceIte] at h
      cases h
      refine ⟨[c], rest, rfl, rfl, hf, ?_⟩
      intro p hp hne hnil
      cases p with
      | nil => exact absurd rfl hnil
      | cons x xs =>
        obtain ⟨t, ht⟩ := hp
        cases xs with
        | nil => simp at ht; exact absurd (by rw [ht.1]) hne
        | cons y ys => simp at ht
    · simp only [hf] at h
      obtain ⟨taken, rest', hc, hr, hfit, hmin⟩ := ih (acc ++ [c]) r h
      refine ⟨c :: taken, rest', by rw [hc]; rfl, by rw [hr]; simp, hfit, ?_⟩
      intro p hp hne hnil
      cases p with
      | nil => exact absurd rfl hnil
      | cons x xs =>
        obtain ⟨t, ht⟩ := hp
        have hx : x = c := by simp at ht; exact ht.1
        have hxs : xs <+: taken := ⟨t, by simp at ht; exact ht.2⟩
        subst hx
        by_cases hx0 : xs = []
        · subst hx0; simpa using hf
        · have hne' : xs ≠ taken := fun e => hne (by rw [e])
          have := hmin xs hxs hne' hx0
          simpa using this

theorem go_none (fits : List Id → Bool) : ∀ (cands acc : List Id), go fits acc cands = none →
    ∀ p, p <+: cands → p ≠ [] → fits (acc ++ p) = false := by
  intro cands
  induction cands with
  | nil =>
    intro acc _ p hp hnil
    exact absurd (List.prefix_nil.mp hp) hnil
  | cons c rest ih =>
    intro acc h p hp hnil
    unfold go at h
    by_cases hf : fits (acc ++ [c]) = true
    · simp only [hf, ↓reduceIte] at h; cases h
    · simp only [hf] at h
      cases p with
      | nil => exact absurd rfl hnil
      | cons x xs =>
        obtain ⟨t, ht⟩ := hp
        have hx : x = c := by simp at ht; exact ht.1
        have hxs : xs <+: rest := ⟨t, by simp at ht; exact ht.2⟩
        subst hx
        by_cases hx0 : xs = []
        · subst hx0; simpa using hf
        · have := ih (acc ++ [x]) h xs hxs hx0
          simpa using this

/-- FR-1.1, AC-1: a write that fits removes nothing, whatever else is true. -/
theorem fits_removes_nothing (fits : List Id → Bool) (allowed : Bool) (cands : List Id)
    (h : fits [] = true) : cleanup fits allowed cands = some [] := by
  simp [cleanup, h]

/-- FR-2.1, AC-2: what is removed is a prefix of the candidates (oldest first), and the write fits after it. -/
theorem removed_is_prefix (fits : List Id → Bool) (allowed : Bool) (cands r : List Id)
    (h : cleanup fits allowed cands = some r) : r <+: cands ∧ fits r = true := by
  unfold cleanup at h
  by_cases h0 : fits [] = true
  · simp only [h0, ↓reduceIte] at h; cases h; exact ⟨List.nil_prefix, h0⟩
  · simp only [h0] at h
    cases allowed with
    | false => simp at h
    | true =>
      simp only [↓reduceIte] at h
      obtain ⟨taken, rest, hc, hr, hfit, _⟩ := go_spec fits cands [] r h
      simp at hr; subst hr
      exact ⟨⟨rest, hc.symm⟩, hfit⟩

/-- FR-2.1, AC-2: it is the shortest such prefix: the write fits after no shorter one. -/
theorem removed_is_shortest (fits : List Id → Bool) (allowed : Bool) (cands r : List Id)
    (h : cleanup fits allowed cands = some r) : ∀ p, p <+: r → p ≠ r → fits p = false := by
  intro p hp hne
  unfold cleanup at h
  by_cases h0 : fits [] = true
  · simp only [h0, ↓reduceIte] at h; cases h
    exact absurd (List.prefix_nil.mp hp) hne
  · simp only [h0] at h
    cases allowed with
    | false => simp at h
    | true =>
      simp only [↓reduceIte] at h
      obtain ⟨taken, rest, _, hr, _, hmin⟩ := go_spec fits cands [] r h
      simp at hr; subst hr
      by_cases hp0 : p = []
      · subst hp0; simpa using h0
      · simpa using hmin p hp hne hp0

/-- FR-2.3, AC-4: the write is given up exactly when it fits after no prefix of the candidates. -/
theorem none_iff_never_fits (fits : List Id → Bool) (cands : List Id) :
    cleanup fits true cands = none ↔ ∀ p, p <+: cands → fits p = false := by
  constructor
  · intro h p hp
    unfold cleanup at h
    by_cases h0 : fits [] = true
    · simp only [h0, ↓reduceIte] at h; cases h
    · simp only [h0, ↓reduceIte] at h
      by_cases hp0 : p = []
      · subst hp0; simpa using h0
      · simpa using go_none fits cands [] h p hp hp0
  · intro h
    cases hc : cleanup fits true cands with
    | none => rfl
    | some r =>
      have := removed_is_prefix fits true cands r hc
      rw [h r this.1] at this
      exact absurd this.2 (by simp)

/-- FR-2.3, AC-4: when the write is not made, nothing changes and nothing is reported as removed. -/
theorem not_written_unchanged (fits : List Id → Bool) (allowed : Bool) (keep : List Id) (s : State)
    (h : (step fits allowed keep s).2.2 = false) : step fits allowed keep s = (s, [], false) := by
  unfold step at *
  cases hc : cleanup fits allowed (candidates s keep) with
  | none => rfl
  | some r => rw [hc] at h; simp at h

/-- FR-4.1, AC-6: without leave to clean up, no chat is removed, written or not. -/
theorem no_cleanup_no_removal (fits : List Id → Bool) (keep : List Id) (s : State) :
    (step fits false keep s).2.1 = [] := by
  unfold step cleanup
  by_cases h0 : fits [] = true <;> simp [h0]

theorem without_nil (s : State) : without [] s = s := by
  cases s; simp [without]

/-- FR-1.1, AC-1 on the state: a write that fits leaves every chat, entry and ledger. -/
theorem fits_state_unchanged (fits : List Id → Bool) (allowed : Bool) (keep : List Id) (s : State)
    (h : fits [] = true) : step fits allowed keep s = (s, [], true) := by
  unfold step
  rw [fits_removes_nothing fits allowed _ h]
  simp [without_nil]

/-- FR-2.2, AC-3: a chat in the keep list is never removed. -/
theorem kept_never_removed (fits : List Id → Bool) (allowed : Bool) (keep : List Id) (s : State)
    (k : Id) (hk : k ∈ keep) : k ∉ (step fits allowed keep s).2.1 := by
  unfold step
  cases hc : cleanup fits allowed (candidates s keep) with
  | none => simp
  | some r =>
    intro hin
    obtain ⟨⟨rest, hpre⟩, _⟩ := removed_is_prefix fits allowed _ r hc
    have : k ∈ candidates s keep := by rw [← hpre]; exact List.mem_append_left _ hin
    simp [candidates, hk] at this

/-- FR-2.4: only chats with something stored are removed. -/
theorem removed_had_data (fits : List Id → Bool) (allowed : Bool) (keep : List Id) (s : State)
    (c : Id) (hc' : c ∈ (step fits allowed keep s).2.1) : c ∈ s.list ∧ (c ∈ s.msgs ∨ c ∈ s.ledgers) := by
  unfold step at hc'
  cases hc : cleanup fits allowed (candidates s keep) with
  | none => rw [hc] at hc'; simp at hc'
  | some r =>
    rw [hc] at hc'
    obtain ⟨⟨rest, hpre⟩, _⟩ := removed_is_prefix fits allowed _ r hc
    have : c ∈ candidates s keep := by rw [← hpre]; exact List.mem_append_left _ hc'
    simp [candidates] at this
    exact ⟨this.1, this.2.2⟩

/-- FR-3.1, AC-5: a removed chat loses its messages, its ledger and its list entry together;
every other chat keeps all three. -/
theorem in_step (fits : List Id → Bool) (allowed : Bool) (keep : List Id) (s : State) (c : Id) :
    let out := step fits allowed keep s
    (c ∈ out.2.1 → c ∉ out.1.list ∧ c ∉ out.1.msgs ∧ c ∉ out.1.ledgers) ∧
    (c ∉ out.2.1 → (c ∈ out.1.list ↔ c ∈ s.list) ∧ (c ∈ out.1.msgs ↔ c ∈ s.msgs) ∧ (c ∈ out.1.ledgers ↔ c ∈ s.ledgers)) := by
  unfold step
  cases hc : cleanup fits allowed (candidates s keep) with
  | none => simp
  | some r =>
    simp only [without, List.mem_filter, List.contains_eq_mem, Bool.not_eq_eq_eq_not, Bool.not_true, decide_eq_false_iff_not]
    constructor
    · intro h; exact ⟨fun x => x.2 h, fun x => x.2 h, fun x => x.2 h⟩
    · intro h; exact ⟨⟨fun x => x.1, fun x => ⟨x, h⟩⟩, ⟨fun x => x.1, fun x => ⟨x, h⟩⟩, ⟨fun x => x.1, fun x => ⟨x, h⟩⟩⟩

/-- FR-3.1: no ledger is left without its chat in the list, if that held before. -/
theorem no_orphan_ledger (fits : List Id → Bool) (allowed : Bool) (keep : List Id) (s : State)
    (h : ∀ c, c ∈ s.ledgers → c ∈ s.list) :
    ∀ c, c ∈ (step fits allowed keep s).1.ledgers → c ∈ (step fits allowed keep s).1.list := by
  unfold step
  cases hc : cleanup fits allowed (candidates s keep) with
  | none => simpa using h
  | some r => simp [without]; intro c h1 h2; exact ⟨h c h1, h2⟩

/-! ## Examples -/

/-- Chats 1 to 4, oldest first. 2 is written, 3 is open. The write fits once chat 1 is gone. -/
def ex : State := { list := [1, 2, 3, 4], msgs := [1, 2, 3, 4], ledgers := [1, 4] }

example : step (fun r => r.contains 1) true [2, 3] ex
    = ({ list := [2, 3, 4], msgs := [2, 3, 4], ledgers := [4] }, [1], true) := by decide

/-- It never fits: nothing is removed, although chats 1 and 4 were tried. -/
example : step (fun _ => false) true [2, 3] ex = (ex, [], false) := by decide

/-- It fits only with 1 and 4 gone: both go, 2 and 3 stay. -/
example : (step (fun r => r.contains 1 && r.contains 4) true [2, 3] ex).2 = ([1, 4], true) := by decide

/-- A chat with nothing stored is passed over. -/
example : (step (fun r => r.length ≥ 1) true [] { list := [7, 8], msgs := [8], ledgers := [] }).2
    = ([8], true) := by decide

end Srs33
