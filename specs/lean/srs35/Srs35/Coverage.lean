-- Every finished part has its own post (SRS-35 FR-6).
namespace Srs35

inductive Status
  | open | finished | off
  deriving DecidableEq, Repr

/-- A part of the plan. `post` is the slug recorded for it. -/
structure Part where
  id : Nat
  status : Status
  post : Option Nat
  deriving DecidableEq, Repr

def hasPost (slugs : List Nat) (p : Part) : Bool :=
  match p.post with
  | none => false
  | some s => slugs.contains s

/-- What the progress scripts report: finished parts without a post that exists (FR-6.2). -/
def missing (slugs : List Nat) (parts : List Part) : List Part :=
  parts.filter fun p => decide (p.status = .finished) && !hasPost slugs p

/-- Recording a post is refused when the part is not finished, the post does not exist, or another part has it (FR-6.1). -/
def canRecord (slugs : List Nat) (parts : List Part) (id s : Nat) : Bool :=
  slugs.contains s && parts.any (fun p => decide (p.id = id ∧ p.status = .finished)) &&
    parts.all (fun p => decide (p.id = id) || decide (p.post ≠ some s))

def record (slugs : List Nat) (parts : List Part) (id s : Nat) : List Part :=
  if canRecord slugs parts id s then parts.map fun p => if p.id = id then { p with post := some s } else p
  else parts

/-- AC-8: an empty report means that every finished part has a post that exists. -/
theorem missing_nil {slugs : List Nat} {parts : List Part} (h : missing slugs parts = []) {p : Part}
    (hp : p ∈ parts) (hf : p.status = .finished) : ∃ s, p.post = some s ∧ s ∈ slugs := by
  have hn := List.filter_eq_nil_iff.mp h p hp
  cases hs : p.post with
  | none => simp [hf, hasPost, hs] at hn
  | some s => exact ⟨s, rfl, by simpa [hf, hasPost, hs] using hn⟩

/-- AC-8: the report names only finished parts, so a part that is open or off is never asked for a post. -/
theorem missing_finished {slugs : List Nat} {parts : List Part} {p : Part} (h : p ∈ missing slugs parts) :
    p.status = .finished := by
  have := (List.mem_filter.mp h).2
  simp at this; exact this.1

/-- No two different parts have the same post. -/
def Unshared (parts : List Part) : Prop :=
  ∀ p ∈ parts, ∀ q ∈ parts, ∀ s, p.post = some s → q.post = some s → p.id = q.id

/-- AC-9: recording a post never makes two parts share one. -/
theorem record_unshared {slugs : List Nat} {parts : List Part} {id s : Nat} (h : Unshared parts) :
    Unshared (record slugs parts id s) := by
  unfold record
  split
  case isFalse => exact h
  case isTrue hc =>
    have hall : ∀ p ∈ parts, p.id = id ∨ p.post ≠ some s := by
      simp only [canRecord, Bool.and_eq_true, List.all_eq_true, Bool.or_eq_true, decide_eq_true_eq] at hc
      exact hc.2
    intro p hp q hq t hpt hqt
    obtain ⟨p', hp', rfl⟩ := List.mem_map.mp hp
    obtain ⟨q', hq', rfl⟩ := List.mem_map.mp hq
    by_cases h1 : p'.id = id <;> by_cases h2 : q'.id = id <;> simp only [h1, h2, ite_true, ite_false] at hpt hqt ⊢
    · have ht : s = t := by simpa using hpt
      subst ht; exact absurd hqt ((hall q' hq').resolve_left h2)
    · have ht : s = t := by simpa using hqt
      subst ht; exact absurd hpt ((hall p' hp').resolve_left h1)
    · exact h p' hp' q' hq' t hpt hqt

-- Not vacuous.
def parts : List Part := [⟨1, .finished, some 7⟩, ⟨2, .finished, none⟩, ⟨3, .off, none⟩, ⟨4, .open, none⟩]
#guard (missing [7, 8] parts).map (·.id) = [2]
#guard (missing [8] parts).map (·.id) = [1, 2]
#guard missing [7, 8] (record [7, 8] parts 2 8) = []
#guard record [7, 8] parts 2 7 = parts
#guard record [7, 8] parts 3 8 = parts
#guard record [7, 8] parts 2 9 = parts

end Srs35
