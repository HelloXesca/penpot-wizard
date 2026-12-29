/-!
# What "Ask the agent to fix these" holds, with the rules of SRS-26 and SRS-25

SRS-26 FR-1.6, FR-4.1, FR-5.6 and SRS-25 FR-6.5, on top of SRS-24 FR-6.5 and FR-11.7. Not implemented yet: this is
the rule that `fixRequest` (src/utils/beautySuggestions.js) has to follow.

`fs` are the open Warnings of Page check (Lint has no Issues). Of SRS-24's rules only the limit is modelled; groups are
in `specs/lean/srs24/Srs24/Groups.lean`. The words of a line, the asset ids in it included, are not modelled.
-/
namespace Srs26.Request

inductive Kind where
  | page      -- a rule of today: B and Q
  | reuse     -- SRS-26, R rules
  | health    -- SRS-25, H rules but H-1
  | misplaced -- SRS-25 H-1
  deriving DecidableEq, Repr

structure Finding where
  key : Nat
  kind : Kind
  deriving DecidableEq, Repr

def maxPlaces : Nat := 20

def isK (k : Kind) (f : Finding) : Bool := f.kind == k

/-- The order of the list: the rules of today, then Reuse, then the design system. -/
def ordered (fs : List Finding) : List Finding :=
  fs.filter (isK .page) ++ (fs.filter (isK .reuse) ++ (fs.filter (isK .health) ++ fs.filter (isK .misplaced)))

/-- What may be asked: everything but H-1. -/
def askable (fs : List Finding) : List Finding := (ordered fs).filter (fun f => !isK .misplaced f)

def request (fs : List Finding) : List Finding := (askable fs).take maxPlaces

/-- The list only sorts: it holds the same findings. -/
theorem ordered_same (fs : List Finding) (f : Finding) : f ∈ ordered fs ↔ f ∈ fs := by
  rcases f with ⟨n, k⟩
  cases k <;> simp [ordered, isK]

/-- SRS-25 FR-6.5: H-1 is never in the request. -/
theorem never_misplaced (fs : List Finding) : ∀ f ∈ request fs, f.kind ≠ .misplaced := by
  intro f h
  have h2 := List.mem_of_mem_take h
  simp [askable, isK] at h2
  exact h2.2

/-- The request holds only findings of the list. -/
theorem from_list (fs : List Finding) : ∀ f ∈ request fs, f ∈ fs := by
  intro f h
  have h2 := List.mem_of_mem_take h
  simp only [askable, List.mem_filter] at h2
  exact (ordered_same fs f).mp h2.1

theorem at_most_max (fs : List Finding) : (request fs).length ≤ maxPlaces := by
  simp [request, List.length_take]; omega

theorem page_all_askable (fs : List Finding) :
    (fs.filter (isK .page)).filter (fun f => !isK .misplaced f) = fs.filter (isK .page) := by
  rw [List.filter_eq_self]
  intro f h
  simp [isK] at h ⊢
  simp [h.2]

/-- The findings of today's rules come first, as many as fit. -/
theorem page_first (fs : List Finding) :
    ∃ rest, request fs = (fs.filter (isK .page)).take maxPlaces ++ rest := by
  simp only [request, askable, ordered, List.filter_append, page_all_askable, List.take_append]
  exact ⟨_, rfl⟩

/-- SRS-26 FR-1.6: however many Reuse and design system findings there are, they push out none of today's. -/
theorem never_pushed_out (fs : List Finding) (h : (fs.filter (isK .page)).length ≤ maxPlaces) :
    ∀ f ∈ fs, f.kind = .page → f ∈ request fs := by
  intro f hf hk
  obtain ⟨rest, e⟩ := page_first fs
  rw [e, List.take_of_length_le h]
  simp [isK, hf, hk]

/-- The number on the button (SRS-24 FR-11.7) leaves out H-1 as well: it is the length of the request. With more than
the limit there are more askable findings than the request holds, and the button says "the first 20". -/
theorem count_exact (fs : List Finding) : (request fs).length = min maxPlaces (askable fs).length := by
  simp [request, List.length_take]

/-- With only H-1 open there is nothing to ask, so there is no button. Otherwise there is one. -/
theorem no_button_iff (fs : List Finding) : request fs = [] ↔ ∀ f ∈ fs, f.kind = .misplaced := by
  constructor
  · intro h f hf
    have h0 : askable fs = [] := by
      have hl : min 20 (askable fs).length = 0 := by
        have hc := count_exact fs
        rw [h] at hc
        exact hc.symm
      apply List.eq_nil_of_length_eq_zero
      omega
    simp only [askable, List.filter_eq_nil_iff] at h0
    have := h0 f ((ordered_same fs f).mpr hf)
    simpa [isK] using this
  · intro h
    have h0 : askable fs = [] := by
      simp only [askable, List.filter_eq_nil_iff]
      intro f hf
      simp [isK, h f ((ordered_same fs f).mp hf)]
    simp [request, h0]

/-! Examples: the rules are not empty, and without them the results differ. -/

def reuseMany : List Finding := (List.range 30).map (fun n => ⟨n, .reuse⟩)
def low : Finding := ⟨100, .page⟩
def stray : Finding := ⟨200, .misplaced⟩

example : low ∈ request (reuseMany ++ [low]) := by decide
/-- Without the order, 30 Reuse findings would push the contrast finding out. -/
example : low ∉ (reuseMany ++ [low]).take maxPlaces := by decide
example : request [stray] = [] := by decide
/-- Without the filter, H-1 would be asked. -/
example : stray ∈ (ordered [stray]).take maxPlaces := by decide
example : (request (stray :: reuseMany)).length = 20 := by decide

end Srs26.Request
