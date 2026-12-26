/-!
# SRS-24 FR-1.4, FR-5.2: which problems are asked about, and how many questions the screen request has

Code: `followed` and `followQuestions` in src/utils/judgeFollowUp.js. Cause and place are read with `agree` of
Srs24/FirstLook.lean (FR-2.4, FR-3.4).
-/
namespace Srs24.FollowUp

def maxProblems : Nat := 3

/-- FR-1.4: the problems asked about are the first three of the ordered list. -/
def followed (l : List α) : List α := l.take maxProblems

theorem followed_le (l : List α) : (followed l).length ≤ maxProblems := by
  unfold followed; simp [List.length_take]; omega

/-- FR-1.2: nothing that is not in the list is asked. -/
theorem followed_mem (l : List α) (x : α) (h : x ∈ followed l) : x ∈ l :=
  List.mem_of_mem_take h

theorem followed_all (l : List α) (h : l.length ≤ maxProblems) : followed l = l := by
  unfold followed; exact List.take_of_length_le h

/-- The others are still given: nothing is lost. -/
theorem followed_prefix (l : List α) : followed l ++ l.drop maxProblems = l :=
  List.take_append_drop maxProblems l

/-- FR-5.2: `n` problems, `c` of them with a cause list, with or without marks. No impact question (§8.7). -/
def screenQuestions (n c : Nat) (marks : Bool) : Nat := 2 * c + (if marks then 2 * n else 0)

theorem screen_questions_le (n c : Nat) (m : Bool) (hc : c ≤ n) (hn : n ≤ maxProblems) : screenQuestions n c m ≤ 12 := by
  unfold screenQuestions maxProblems at *
  cases m <;> simp <;> omega

example : screenQuestions 3 3 true = 12 ∧ screenQuestions 3 3 false = 6 ∧ screenQuestions 1 0 true = 2 := by decide

end Srs24.FollowUp
