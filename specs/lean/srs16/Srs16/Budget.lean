/-!
# SRS-16 FR-3, NFR-2: how many requests one cascade makes

One request for the breakers; if no breaker fires, one for the main questions, one per flagged
design unit (at most 4) and at most 2 to confirm. SRS-24 FR-1: at most 2 follow-up requests (J-5) come last,
also after a breaker.
-/
namespace Srs16.Budget

def maxChecks : Nat := 4
def maxConfirm : Nat := 2
/-- The requests of the stages before J-5. -/
def maxStageRequests : Nat := 8
/-- SRS-24 FR-1.4: the screen request and one zoom. -/
def maxFollow : Nat := 2
def maxRequests : Nat := 10
def maxRuns : Nat := 2

/-- Requests of one cascade. `breaker`: a breaker that ends the run fired (hidden content, unreadable text, broken
    layout), or the picture is almost empty (SRS-24 FR-9.2, FR-9.4); a colour clash is `false`. `units` is the number of
    design units with a flagged measurement that has a question, `confirms` the number of confirm requests wanted. -/
def requests (breaker : Bool) (units confirms : Nat) : Nat :=
  if breaker then 1 else 1 + 1 + min units maxChecks + min confirms maxConfirm

theorem within_budget (b : Bool) (u c : Nat) : requests b u c ≤ maxStageRequests := by
  unfold requests maxStageRequests maxChecks maxConfirm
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

/-- SRS-24 FR-1.4: the requests of a whole run, `f` follow-ups wanted. -/
def runRequests (b : Bool) (u c f : Nat) : Nat := requests b u c + min f maxFollow

/-- SRS-24 FR-1.5, NFR-2: at most 10 requests in a run. -/
theorem run_within_budget (b : Bool) (u c f : Nat) : runRequests b u c f ≤ maxRequests := by
  have h := within_budget b u c
  unfold runRequests maxRequests maxFollow maxStageRequests at *; omega

/-- SRS-24 FR-1.3: after a breaker only the follow-up is left. -/
theorem breaker_at_most_three (u c f : Nat) : runRequests true u c f ≤ 1 + maxFollow := by
  have h := breaker_stops u c
  unfold runRequests maxFollow; omega

/-- SRS-24 FR-1: the follow-up only adds requests. -/
theorem follow_only_adds (b : Bool) (u c f : Nat) : requests b u c ≤ runRequests b u c f := by
  unfold runRequests; omega

/-- SRS-24 FR-1.2: without a problem there is no follow-up. -/
theorem no_problem_no_follow (b : Bool) (u c : Nat) : runRequests b u c 0 = requests b u c := by
  simp [runRequests]

/-- NFR-2: requests per user message. -/
theorem per_message (b1 b2 : Bool) (u1 u2 c1 c2 f1 f2 : Nat) :
    runRequests b1 u1 c1 f1 + runRequests b2 u2 c2 f2 ≤ maxRuns * maxRequests := by
  have h1 := run_within_budget b1 u1 c1 f1
  have h2 := run_within_budget b2 u2 c2 f2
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
theorem within_budget_with_impact (b o : Bool) (c w k : Nat) : requests b (j3Units c w o) k ≤ maxStageRequests :=
  within_budget b (j3Units c w o) k

/-- SRS-24 NFR-3. -/
theorem clean_design_two_without_warnings (o : Bool) : requests false (j3Units 0 0 o) 0 = 2 := by
  cases o <;> decide

example : requests false (j3Units 0 5 true) 0 = 4 := by decide
example : j3Units 3 5 true = 4 ∧ j3Units 4 5 true = 4 ∧ j3Units 1 1 true = 2 := by decide

example : requests false 9 5 = 8 := by decide
example : requests false 1 0 = 3 := by decide
example : runRequests false 9 5 9 = 10 ∧ runRequests true 0 0 1 = 2 ∧ maxRuns * maxRequests = 20 := by decide

end Srs16.Budget
