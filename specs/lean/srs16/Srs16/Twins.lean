import Srs16.Classify
/-!
# SRS-16 FR-6.3, FR-8: a question and its reverse twin, and asking again

Each facet and Gestalt question has a twin that asks the opposite ("How clear is the
structure?" and "Does the layout look too dense?"). A model that says yes to both is agreeing
with everything, so the pair is not a signal.
-/
namespace Srs16.Twins
open Srs16.Classify

inductive Pair where
  | pass | fail | contradictory | unsure
  deriving DecidableEq, Repr

/-- `q` is the verdict on the positive question, `t` on its reverse twin. -/
def pair : Verdict → Verdict → Pair
  | .yes, .no => .pass
  | .no, .yes => .fail
  | .yes, .yes => .contradictory
  | .no, .no => .contradictory
  | _, _ => .unsure

/-- Yes to everything (or no to everything) is never a pass and never a fail. -/
theorem acquiescence_no_signal (v : Verdict) : pair v v ≠ .pass ∧ pair v v ≠ .fail := by
  cases v <;> simp [pair]

/-- A pass needs both: the question confidently yes and the twin confidently no. -/
theorem pass_iff (q t : Verdict) : pair q t = .pass ↔ (q = .yes ∧ t = .no) := by
  cases q <;> cases t <;> simp [pair]

theorem fail_iff (q t : Verdict) : pair q t = .fail ↔ (q = .no ∧ t = .yes) := by
  cases q <;> cases t <;> simp [pair]

/-- One unsure answer makes the pair unsure. -/
theorem unsure_absorbs (v : Verdict) : pair .unsure v = .unsure ∧ pair v .unsure = .unsure := by
  cases v <;> simp [pair]

/-- Swapping the roles of question and twin swaps pass and fail and nothing else. -/
def mirror : Pair → Pair
  | .pass => .fail
  | .fail => .pass
  | p => p

theorem swap_mirror (q t : Verdict) : pair t q = mirror (pair q t) := by
  cases q <;> cases t <;> rfl

/-- What a pair says about the design: `flags` (a problem), `fine`, or `unsure`. -/
inductive Judge where
  | flags | fine | unsure
  deriving DecidableEq, Repr

/-- FR-8.1: is the pair asked again in the confirm stage? -/
def needsConfirm : Pair → Bool
  | .contradictory => true
  | .unsure => true
  | _ => false

/-- FR-8.3: the confirm stage asks twice (reworded, and with the options in the other order).
    The first reading `p` stands if it was a signal; otherwise the two new readings `a` and `b`
    count only when they agree and are a signal. -/
def settle (p a b : Pair) : Judge :=
  match p with
  | .pass => .fine
  | .fail => .flags
  | _ => if a = b then (match a with | .pass => .fine | .fail => .flags | _ => .unsure) else .unsure

/-- A clear first reading is never asked again and never changed. -/
theorem clear_stands (a b : Pair) : settle .pass a b = .fine ∧ settle .fail a b = .flags := by
  simp [settle]

theorem clear_not_reasked (p : Pair) (h : needsConfirm p = false) : p = .pass ∨ p = .fail := by
  cases p <;> simp [needsConfirm] at h <;> simp

/-- If the two new readings disagree, the answer stays unsure. -/
theorem disagree_unsure (p a b : Pair) (hp : needsConfirm p = true) (h : a ≠ b) :
    settle p a b = .unsure := by
  cases p <;> simp [needsConfirm] at hp <;> simp [settle, h]

/-- The order of the two new readings does not matter (the option order cancels out). -/
theorem settle_comm (p a b : Pair) : settle p a b = settle p b a := by
  cases p <;> cases a <;> cases b <;> rfl

/-- After an unclear first reading, a problem is reported only when both new readings fail. -/
theorem flags_needs_both (p a b : Pair) (hp : needsConfirm p = true) (h : settle p a b = .flags) :
    a = .fail ∧ b = .fail := by
  cases p <;> simp [needsConfirm] at hp <;> cases a <;> cases b <;> simp [settle] at h <;> simp

example : pair (classify 91) (classify 8) = .pass := by decide
example : pair (classify 91) (classify 88) = .contradictory := by decide
example : pair (classify 91) (classify 45) = .unsure := by decide
example : settle .contradictory .fail .fail = .flags ∧ settle .contradictory .fail .pass = .unsure
    ∧ settle .unsure .pass .pass = .fine ∧ settle .unsure .contradictory .contradictory = .unsure := by decide

end Srs16.Twins
