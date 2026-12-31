/-!
# SRS-23 FR-4.1 and D-9: the limit of a component note

Mirrors `src/projectSearch/notes.js` (`splitNote`, the refusal). A note is a list of characters and
`n` is the limit (300 in the code). Not modelled: the count in UTF-16 units; that the cut is one unit
earlier when it would fall between the two halves of a surrogate pair (one emoji); invisible characters
removed before the cut, while the length stated is that of the stored note; line breaks of the rest
becoming spaces in the line `grep` searches; the wording; and that Penpot itself refuses 301.
That the JavaScript matches this model is checked by a random test
(`src/projectSearch/__tests__/notes.model.test.js`), not proved.
-/
namespace Srs23.Notes

/-- What `read` shows. -/
def shown (n : Nat) (s : List Char) : List Char := s.take n

/-- What `read` leaves out. `grep` searches it, joined to the shown part on the same line. -/
def rest (n : Nat) (s : List Char) : List Char := s.drop n

/-- Whether saving the note is refused. -/
def refuse (n : Nat) (s : List Char) : Bool := decide (s.length > n)

/-- D-9: `read` never shows more than the limit. -/
theorem shown_le (n : Nat) (s : List Char) : (shown n s).length ≤ n := by
  simp only [shown, List.length_take]; omega

/-- D-9: the shown part followed by the rest is the whole note, so the line `grep` searches holds it
all, a word across the cut included. -/
theorem nothing_lost (n : Nat) (s : List Char) : shown n s ++ rest n s = s :=
  List.take_append_drop n s

/-- D-9: there is a rest, and so a "longer" line, exactly when the note is over the limit. -/
theorem never_cut_silently (n : Nat) (s : List Char) : rest n s ≠ [] ↔ s.length > n := by
  simp only [rest, ne_eq, List.drop_eq_nil_iff]; omega

/-- D-9: a note within the limit is shown as it is. -/
theorem short_unchanged (n : Nat) (s : List Char) (h : s.length ≤ n) : shown n s = s :=
  List.take_of_length_le h

/-- FR-4.1: a note is refused exactly when it is over the limit. -/
theorem refuse_iff (n : Nat) (s : List Char) : refuse n s = true ↔ s.length > n := by
  simp [refuse]

-- Not vacuous: 300 is accepted and 301 is refused.
example : refuse 300 (List.replicate 300 'a') = false := by
  simp only [refuse, List.length_replicate]; decide
example : refuse 300 (List.replicate 301 'a') = true := by
  simp only [refuse, List.length_replicate]; decide

end Srs23.Notes
