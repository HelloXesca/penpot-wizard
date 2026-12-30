/-!
# SRS-23 FR-1.8: escaping a name, and the " ~id" suffix

Mirrors `src/projectSearch/paths.js` (`escapeName`, `uniquePaths`). Names, ids and paths are lists of
characters. Not modelled: the folder rule, ".", "..", "Untitled", the invisible characters that the
code also escapes, and adding ".md". That the JavaScript matches this model is checked by a random
test (`src/projectSearch/__tests__/paths.model.test.js`), not proved.
-/
namespace Srs23

abbrev Text := List Char

def hexDigit (n : Nat) : Char :=
  ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'A', 'B', 'C', 'D', 'E', 'F'].getD n '0'

def unhex (c : Char) : Nat :=
  ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'A', 'B', 'C', 'D', 'E', 'F'].idxOf c

/-- "/", "%", "~", "<" and the control characters U+0000 to U+001F become %XX. -/
def escChar (c : Char) : Text :=
  if c = '/' then ['%', '2', 'F']
  else if c = '%' then ['%', '2', '5']
  else if c = '~' then ['%', '7', 'E']
  else if c = '<' then ['%', '3', 'C']
  else if c.toNat < 32 then ['%', hexDigit (c.toNat / 16), hexDigit (c.toNat % 16)]
  else [c]

def esc (s : Text) : Text := s.flatMap escChar

/-- Reads an escaped name back. It only serves to show that `esc` loses nothing. -/
def dec : Text → Text
  | '%' :: a :: b :: rest => Char.ofNat (16 * unhex a + unhex b) :: dec rest
  | c :: rest => c :: dec rest
  | [] => []

theorem hex_facts : ∀ n, n < 16 →
    unhex (hexDigit n) = n ∧ hexDigit n ≠ '/' ∧ hexDigit n ≠ '~' ∧ hexDigit n ≠ '<' := by
  decide

theorem escChar_reserved (c x : Char) (h : x ∈ escChar c) : x ≠ '/' ∧ x ≠ '~' ∧ x ≠ '<' := by
  unfold escChar at h
  split at h
  · simp only [List.mem_cons, List.not_mem_nil, or_false] at h
    rcases h with rfl | rfl | rfl <;> decide
  split at h
  · simp only [List.mem_cons, List.not_mem_nil, or_false] at h
    rcases h with rfl | rfl | rfl <;> decide
  split at h
  · simp only [List.mem_cons, List.not_mem_nil, or_false] at h
    rcases h with rfl | rfl | rfl <;> decide
  split at h
  · simp only [List.mem_cons, List.not_mem_nil, or_false] at h
    rcases h with rfl | rfl | rfl <;> decide
  split at h
  · rename_i hc
    simp only [List.mem_cons, List.not_mem_nil, or_false] at h
    rcases h with rfl | rfl | rfl
    · decide
    · exact (hex_facts (c.toNat / 16) (by omega)).2
    · exact (hex_facts (c.toNat % 16) (by omega)).2
  · rename_i h1 _ h3 h4 _
    simp only [List.mem_cons, List.not_mem_nil, or_false] at h
    subst h
    exact ⟨h1, h3, h4⟩

/-- An escaped name holds no "/" (it is one path segment) and no "~" (only a suffix has one). -/
theorem esc_no_slash_tilde (s : Text) : '/' ∉ esc s ∧ '~' ∉ esc s := by
  constructor <;> intro h <;> obtain ⟨c, _, hx⟩ := List.mem_flatMap.mp h
  · exact (escChar_reserved c _ hx).1 rfl
  · exact (escChar_reserved c _ hx).2.1 rfl

/-- No "<", so no name can spell a block delimiter, alone or joined with other names by "/". -/
theorem esc_no_lt (s : Text) : '<' ∉ esc s := by
  intro h
  obtain ⟨c, _, hx⟩ := List.mem_flatMap.mp h
  exact (escChar_reserved c _ hx).2.2 rfl

theorem dec_plain (c : Char) (rest : Text) (h : c ≠ '%') : dec (c :: rest) = c :: dec rest := by
  rw [dec.eq_def]
  split
  · rename_i heq
    exact absurd (List.cons.inj heq).1 h
  · rename_i heq
    obtain ⟨rfl, rfl⟩ := List.cons.inj heq
    rfl
  · rename_i heq
    cases heq

theorem dec_escChar (c : Char) (rest : Text) : dec (escChar c ++ rest) = c :: dec rest := by
  unfold escChar
  split
  · subst c; rfl
  split
  · subst c; rfl
  split
  · subst c; rfl
  split
  · subst c; rfl
  split
  · rename_i hc
    have hi := (hex_facts (c.toNat / 16) (by omega)).1
    have lo := (hex_facts (c.toNat % 16) (by omega)).1
    show Char.ofNat (16 * unhex (hexDigit (c.toNat / 16)) + unhex (hexDigit (c.toNat % 16))) :: dec rest = c :: dec rest
    rw [hi, lo, Nat.div_add_mod, Char.ofNat_toNat]
  · rename_i h _ _ _
    exact dec_plain c rest h

theorem dec_esc (s : Text) : dec (esc s) = s := by
  induction s with
  | nil => rfl
  | cons c rest ih =>
    have : esc (c :: rest) = escChar c ++ esc rest := by simp [esc]
    rw [this, dec_escChar, ih]

/-- Different names stay different. -/
theorem esc_injective (s t : Text) (h : esc s = esc t) : s = t := by
  have := congrArg dec h
  rwa [dec_esc, dec_esc] at this

/-! ## The suffix -/

structure Item where
  id : Text
  base : Text
  deriving DecidableEq

def last6 (s : Text) : Text := s.drop (s.length - 6)

/-- Another item has the same base. -/
def sharesBase (items : List Item) (it : Item) : Bool :=
  items.any (fun o => o.id != it.id && o.base == it.base)

/-- Another item has the same base and the same end of id. -/
def sharesTail (items : List Item) (it : Item) : Bool :=
  items.any (fun o => o.id != it.id && o.base == it.base && last6 o.id == last6 it.id)

/-- What follows " ~": nothing, the end of the id, or the whole id. -/
def suffix (items : List Item) (it : Item) : Option Text :=
  if !sharesBase items it then none
  else if !sharesTail items it then some (last6 it.id)
  else some it.id

theorem last6_last6 (s : Text) : last6 (last6 s) = last6 s := by
  unfold last6
  have h : (s.drop (s.length - 6)).length - 6 = 0 := by
    rw [List.length_drop]; omega
  rw [h, List.drop_zero]

theorem sharesBase_of (items : List Item) (a b : Item) (hb : b ∈ items) (hid : b.id ≠ a.id)
    (hbase : b.base = a.base) : sharesBase items a = true := by
  unfold sharesBase
  exact List.any_eq_true.mpr ⟨b, hb, by simp [hid, hbase]⟩

theorem sharesTail_of (items : List Item) (a b : Item) (hb : b ∈ items) (hid : b.id ≠ a.id)
    (hbase : b.base = a.base) (htail : last6 b.id = last6 a.id) : sharesTail items a = true := by
  unfold sharesTail
  exact List.any_eq_true.mpr ⟨b, hb, by simp [hid, hbase, htail]⟩

/-- Among items with different ids, the same base and the same suffix mean the same item. -/
theorem final_unique (items : List Item) (a b : Item) (ha : a ∈ items) (hb : b ∈ items)
    (ids : ∀ x ∈ items, ∀ y ∈ items, x.id = y.id → x = y)
    (hbase : a.base = b.base) (hsuf : suffix items a = suffix items b) : a = b := by
  refine ids a ha b hb (Decidable.byContradiction fun hne => ?_)
  have sa := sharesBase_of items a b hb (Ne.symm hne) hbase.symm
  have sb := sharesBase_of items b a ha hne hbase
  cases ta : sharesTail items a <;> cases tb : sharesTail items b <;>
    simp [suffix, sa, sb, ta, tb] at hsuf
  · -- both ends of id, and they are equal
    have := sharesTail_of items a b hb (Ne.symm hne) hbase.symm hsuf.symm
    simp [ta] at this
  · -- a has the end of its id, b its whole id
    have : last6 b.id = last6 a.id := by rw [← hsuf, last6_last6]
    have := sharesTail_of items a b hb (Ne.symm hne) hbase.symm this
    simp [ta] at this
  · have : last6 a.id = last6 b.id := by rw [hsuf, last6_last6]
    have := sharesTail_of items b a ha hne hbase this
    simp [tb] at this
  · exact hne hsuf

/-! ## Why "~" is escaped -/

/-- The text of a path: the base, then the suffix. -/
def final (items : List Item) (it : Item) : Text :=
  match suffix items it with
  | none => it.base
  | some s => it.base ++ ' ' :: '~' :: s

/-- Non-vacuity: a name kept as it is can look like another item's suffixed path. -/
def clash (name : Text → Text) : List Item :=
  [⟨['a', '1'], name ['B']⟩, ⟨['b', '2'], name ['B']⟩, ⟨['c', '3'], name ['B', ' ', '~', 'a', '1']⟩]

/-- Without the "~" escape (names taken as they are), two different items get the same path. -/
example : final (clash id) ⟨['a', '1'], ['B']⟩ = final (clash id) ⟨['c', '3'], ['B', ' ', '~', 'a', '1']⟩ := by
  decide

/-- With it, they do not. -/
example : final (clash esc) ⟨['a', '1'], esc ['B']⟩ ≠ final (clash esc) ⟨['c', '3'], esc ['B', ' ', '~', 'a', '1']⟩ := by
  decide

end Srs23
