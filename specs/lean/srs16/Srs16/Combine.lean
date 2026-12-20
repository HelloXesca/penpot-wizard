import Srs16.Twins
/-!
# SRS-16 FR-7, FR-9, FR-10: the measurement and the judgement together

`Maths` is what the SRS-15 lint says about one thing (a rule on a design unit). `Judge` is what
the decision model says about the same thing. The outcome decides what the agent is told.
-/
namespace Srs16.Combine
open Srs16.Twins

inductive Level where
  | warning | hint
  deriving DecidableEq, Repr

inductive Maths where
  | flagged (l : Level)
  | fine
  deriving DecidableEq, Repr

/-- `notAsked`: no question was put to the model about this (FR-7.3, or the cascade stopped). -/
inductive Asked where
  | answer (j : Judge)
  | notAsked
  deriving DecidableEq, Repr

inductive Outcome where
  | confirmed          -- maths and judge both flag
  | probablyIntended   -- maths flags, the judge sees no problem
  | mathsOnly          -- maths flags, no usable judgement
  | perceptual         -- maths is fine, the judge flags
  | unsureItem         -- maths is fine, the judge could not decide
  | nothing
  deriving DecidableEq, Repr

def combine : Maths → Asked → Outcome
  | .flagged _, .answer .flags => .confirmed
  | .flagged _, .answer .fine => .probablyIntended
  | .flagged _, .answer .unsure => .mathsOnly
  | .flagged _, .notAsked => .mathsOnly
  | .fine, .answer .flags => .perceptual
  | .fine, .answer .unsure => .unsureItem
  | .fine, .answer .fine => .nothing
  | .fine, .notAsked => .nothing

/-- The eleven SRS-15 rules. -/
inductive Rule where
  | b1 | b2 | b3 | b4 | b5 | b6 | b7 | b8 | b9 | b10 | b11
  deriving DecidableEq, Repr

/-- FR-7.2, FR-7.3: which rules have a question in the maths-triggered stage. Contrast (B-4) and
    the near-miss rules (B-1, B-2, B-3, B-11) have none: the first is not a matter of taste, the
    others are differences of 1 or 2 px that a model cannot see. -/
def hasQuestion : Rule → Bool
  | .b5 | .b6 | .b7 | .b8 | .b9 | .b10 => true
  | _ => false

def asked (r : Rule) (j : Judge) : Asked := if hasQuestion r then .answer j else .notAsked

/-- FR-9.2: does the thing go to the agent? `hints` is SRS-15's "Include hints" switch and
    `unsureOn` is "Include unsure judgements". -/
def toAgent (hints unsureOn : Bool) : Maths → Outcome → Bool
  | .flagged .warning, _ => true
  | .flagged .hint, .confirmed => true
  | .flagged .hint, _ => hints
  | .fine, .perceptual => true
  | .fine, .unsureItem => unsureOn
  | .fine, _ => false

/-- FR-9.1: no answer of the model can take a warning away from the agent. -/
theorem warning_never_suppressed (hints unsureOn : Bool) (a : Asked) :
    toAgent hints unsureOn (.flagged .warning) (combine (.flagged .warning) a) = true := by
  cases a <;> rfl

/-- Whatever the model says, a flagged measurement stays one of the three "maths flags" outcomes:
    the model can add a note to it, never turn it into nothing. -/
theorem flagged_stays (l : Level) (a : Asked) :
    combine (.flagged l) a = .confirmed ∨ combine (.flagged l) a = .probablyIntended
      ∨ combine (.flagged l) a = .mathsOnly := by
  cases a with
  | notAsked => simp [combine]
  | answer j => cases j <;> simp [combine]

/-- FR-7.3: the contrast rule is never changed by the model, whatever it would answer. -/
theorem contrast_maths_only (l : Level) (j : Judge) :
    combine (.flagged l) (asked .b4 j) = .mathsOnly := by
  simp [asked, hasQuestion, combine]

/-- The same for the 1–2 px near-miss rules. -/
theorem near_miss_maths_only (l : Level) (j : Judge) (r : Rule)
    (h : r = .b1 ∨ r = .b2 ∨ r = .b3 ∨ r = .b11) : combine (.flagged l) (asked r j) = .mathsOnly := by
  rcases h with h | h | h | h <;> subst h <;> simp [asked, hasQuestion, combine]

/-- An unsure answer never confirms, never excuses and never reports a problem. -/
theorem unsure_never_decides (m : Maths) :
    combine m (.answer .unsure) ≠ .confirmed ∧ combine m (.answer .unsure) ≠ .probablyIntended
      ∧ combine m (.answer .unsure) ≠ .perceptual := by
  cases m <;> simp [combine]

/-- FR-9.2: with "Include hints" off, a hint reaches the agent exactly when the model confirms it. -/
theorem hint_promoted_iff (unsureOn : Bool) (a : Asked) :
    toAgent false unsureOn (.flagged .hint) (combine (.flagged .hint) a) = true
      ↔ a = .answer .flags := by
  cases a with
  | notAsked => simp [combine, toAgent]
  | answer j => cases j <;> simp [combine, toAgent]

/-- When maths and model both see nothing, the agent is told nothing. -/
theorem quiet (hints unsureOn : Bool) :
    toAgent hints unsureOn .fine (combine .fine (.answer .fine)) = false
      ∧ toAgent hints unsureOn .fine (combine .fine .notAsked) = false := by
  simp [combine, toAgent]

/-- "Include unsure judgements" off: an undecided judgement alone is never sent. -/
theorem unsure_off_quiet (hints : Bool) :
    toAgent hints false .fine (combine .fine (.answer .unsure)) = false := by
  simp [combine, toAgent]

/-- Turning "Include hints" on never removes anything from what the agent gets. -/
theorem hints_monotone (unsureOn : Bool) (m : Maths) (o : Outcome)
    (h : toAgent false unsureOn m o = true) : toAgent true unsureOn m o = true := by
  cases m with
  | fine => cases o <;> simp_all [toAgent]
  | flagged l => cases l <;> cases o <;> simp_all [toAgent]

-- The cases of the artifact's table (both flag, maths only, model only).
example : combine (.flagged .hint) (asked .b7 .flags) = .confirmed := by decide
example : combine (.flagged .hint) (asked .b7 .fine) = .probablyIntended := by decide
example : combine .fine (.answer .flags) = .perceptual := by decide
example : combine (.flagged .warning) (asked .b4 .fine) = .mathsOnly := by decide
example : toAgent false false (.flagged .hint) (combine (.flagged .hint) (asked .b8 .fine)) = false := by decide

end Srs16.Combine
