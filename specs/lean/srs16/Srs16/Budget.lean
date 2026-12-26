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

/-- Requests of one cascade. `breaker`: a breaker that ends the run fired (hidden content, unreadable text, broken
    layout), or the picture is almost empty (SRS-24 FR-9.2, FR-9.4); a colour clash is `false`. `units` is the number of
    design units with a flagged measurement that has a question, `confirms` the number of confirm requests wanted. -/
def requests (breaker : Bool) (units confirms : Nat) : Nat :=
  if breaker then 1 else 1 + 1 + min units maxChecks + min confirms maxConfirm

theorem within_budget (b : Bool) (u c : Nat) : requests b u c ≤ maxRequests := by
  unfold requests maxRequests maxChecks maxConfirm
  cases b
  · simp only [Bool.false_eq_true, ite_false]; omega
  · simp

/-- FR-3.3: a breaker that ends the run (see `requests`) ends the cascade after its own request. -/
theorem breaker_stops (u c : Nat) : requests true u c = 1 := by simp [requests]

/-- SRS-24 FR-9.2: without one, a colour clash and every first-look finding go on to the main questions. -/
theorem goes_on (u c : Nat) : 2 ≤ requests false u c := by
  unfold requests; simp only [Bool.false_eq_true, ite_false]; omega

/-- With nothing flagged, nothing unclear and no lint Warning, a cascade is two requests
    (see `clean_design_two_without_warnings`). -/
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

/-! ## SRS-24 FR-4.3: the units of J-3 (changed by SRS-24 FR-4, 2026-12-26) -/

def maxImpactUnits : Nat := 2

/-- SRS-24 FR-4.3: the units pictured in J-3. `checks` units have a check; `warns` more have a lint Warning that can
    be asked and no check; `opinion`: the run asks a breaker or a main question. -/
def j3Units (checks warns : Nat) (opinion : Bool) : Nat :=
  min checks maxChecks + (if opinion then min (min warns maxImpactUnits) (maxChecks - min checks maxChecks) else 0)

theorem j3_cap (c w : Nat) (o : Bool) : j3Units c w o ≤ maxChecks := by
  unfold j3Units maxChecks maxImpactUnits
  cases o <;> simp <;> omega

/-- A unit with a check is never pushed out by a unit added for impact. -/
theorem checks_never_pushed_out (c w : Nat) (o : Bool) : min c maxChecks ≤ j3Units c w o := by
  unfold j3Units; omega

theorem at_most_two_added (c w : Nat) (o : Bool) : j3Units c w o ≤ min c maxChecks + maxImpactUnits := by
  unfold j3Units maxChecks maxImpactUnits
  cases o <;> simp <;> omega

theorem none_without_opinion (c w : Nat) : j3Units c w false = min c maxChecks := by
  simp [j3Units]

theorem none_when_full (c w : Nat) (o : Bool) (h : maxChecks ≤ c) : j3Units c w o = maxChecks := by
  unfold j3Units maxChecks maxImpactUnits at *
  cases o <;> simp <;> omega

/-- SRS-24 NFR-2: the added units stay inside the budget of a run. -/
theorem within_budget_with_impact (b o : Bool) (c w k : Nat) : requests b (j3Units c w o) k ≤ maxRequests :=
  within_budget b (j3Units c w o) k

/-- SRS-24 NFR-3. -/
theorem clean_design_two_without_warnings (o : Bool) : requests false (j3Units 0 0 o) 0 = 2 := by
  cases o <;> decide

example : requests false (j3Units 0 5 true) 0 = 4 := by decide
example : j3Units 3 5 true = 4 ∧ j3Units 4 5 true = 4 ∧ j3Units 1 1 true = 2 := by decide

example : requests false 9 5 = 8 := by decide
example : requests false 1 0 = 3 := by decide

end Srs16.Budget
