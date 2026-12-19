/-!
# SRS-16 FR-3, NFR-2: how many requests one cascade makes

One request for the breakers; if no breaker fires, one for the main questions, one per flagged
design unit (at most 4) and at most 2 to confirm.
-/
namespace Srs16.Budget

def maxChecks : Nat := 4
def maxConfirm : Nat := 2
def maxRequests : Nat := 8
def maxRuns : Nat := 2

/-- Requests of one cascade. `units` is the number of design units with a flagged measurement
    that has a question, `confirms` the number of confirm requests wanted. -/
def requests (breaker : Bool) (units confirms : Nat) : Nat :=
  if breaker then 1 else 1 + 1 + min units maxChecks + min confirms maxConfirm

theorem within_budget (b : Bool) (u c : Nat) : requests b u c ≤ maxRequests := by
  unfold requests maxRequests maxChecks maxConfirm
  cases b
  · simp only [Bool.false_eq_true, ite_false]; omega
  · simp

/-- FR-3.3: a breaker ends the cascade after its own request. -/
theorem breaker_stops (u c : Nat) : requests true u c = 1 := by simp [requests]

/-- With nothing flagged and nothing unclear, a cascade is two requests. -/
theorem clean_design_two : requests false 0 0 = 2 := by decide

/-- More flagged units never cost fewer requests, and never more than the cap. -/
theorem units_monotone (u u' c : Nat) (h : u ≤ u') : requests false u c ≤ requests false u' c := by
  unfold requests maxChecks
  simp only [Bool.false_eq_true, ite_false]; omega

/-- NFR-2: requests per user message. -/
theorem per_message (b1 b2 : Bool) (u1 u2 c1 c2 : Nat) :
    requests b1 u1 c1 + requests b2 u2 c2 ≤ maxRuns * maxRequests := by
  have h1 := within_budget b1 u1 c1
  have h2 := within_budget b2 u2 c2
  unfold maxRuns maxRequests at *; omega

example : requests false 9 5 = 8 := by decide
example : requests false 1 0 = 3 := by decide

end Srs16.Budget
