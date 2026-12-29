/-!
# SRS-31: which hex codes get a swatch (FR-31.1 to FR-31.4)

A rendered text is a list of items: the original characters, plus swatches.
A swatch is put just before the `#` of a colour code and carries no text.
-/
namespace Srs31

inductive Item
  | char (c : Char)
  | swatch (hex : List Char)
  deriving DecidableEq, Repr

/-- Where the text sits in the message. -/
inductive Ctx
  | prose
  | inlineCode
  | codeBlock
  | link
  deriving DecidableEq, Repr

def isHex (c : Char) : Bool :=
  c.isDigit || ('a' ≤ c && c ≤ 'f') || ('A' ≤ c && c ≤ 'F')

/-- FR-31.1.1: 3, 4, 6 or 8 digits. -/
def lenOk (n : Nat) : Bool := n == 3 || n == 4 || n == 6 || n == 8

/-- FR-31.1.2: the character before `#`. -/
def prevOk : Option Char → Bool
  | none => true
  | some c => !(c.isAlphanum || c == '_' || c == '#' || c == '&' || c == '/')

/-- FR-31.1.2: the character after the digits. -/
def nextOk : Option Char → Bool
  | none => true
  | some c => !(c.isAlphanum || c == '_' || c == '-')

/-- FR-31.1.3: in prose, only digits counts as a colour at length 6 only (`#123` is an issue). -/
def digitsOk (code : Bool) (h : List Char) : Bool :=
  code || h.length == 6 || h.any (fun c => !c.isDigit)

/-- The colour that starts after a `#`, if there is one. -/
def colourAt (code : Bool) (prev : Option Char) (cs : List Char) : Option (List Char) :=
  let h := cs.takeWhile isHex
  if prevOk prev && nextOk (cs.dropWhile isHex).head? && lenOk h.length && digitsOk code h
  then some h else none

def mark (code : Bool) (prev : Option Char) (c : Char) (cs : List Char) : List Item :=
  if c = '#' then
    match colourAt code prev cs with
    | some h => [.swatch h]
    | none => []
  else []

def annotate (code : Bool) : Option Char → List Char → List Item
  | _, [] => []
  | prev, c :: cs => mark code prev c cs ++ .char c :: annotate code (some c) cs

def render (streaming : Bool) (ctx : Ctx) (s : List Char) : List Item :=
  if streaming then s.map .char else
  match ctx with
  | .prose => annotate false none s
  | .inlineCode => annotate true none s
  | .codeBlock => s.map .char
  | .link => s.map .char

/-- What the user reads, selects and copies. -/
def text : List Item → List Char
  | [] => []
  | .char c :: r => c :: text r
  | .swatch _ :: r => text r

def swatches : List Item → List String
  | [] => []
  | .char _ :: r => swatches r
  | .swatch h :: r => String.ofList h :: swatches r

theorem text_map (s : List Char) : text (s.map .char) = s := by
  induction s with
  | nil => rfl
  | cons c cs ih => simp [text, ih]

theorem text_annotate (code : Bool) (s : List Char) :
    ∀ prev, text (annotate code prev s) = s := by
  induction s with
  | nil => intro _; rfl
  | cons c cs ih =>
    intro prev
    unfold annotate mark
    split
    · split <;> simp [text, ih]
    · simp [text, ih]

/-- FR-31.2.2: swatches never change the text of the message. -/
theorem text_preserved (st : Bool) (ctx : Ctx) (s : List Char) : text (render st ctx s) = s := by
  unfold render
  split
  · exact text_map s
  · cases ctx <;> simp [text_map, text_annotate]

/-- FR-31.4.1: nothing changes while the message streams. -/
theorem streaming_untouched (ctx : Ctx) (s : List Char) : render true ctx s = s.map .char := rfl

/-- FR-31.1.4: code blocks and link texts are untouched. -/
theorem block_untouched (st : Bool) (s : List Char) : render st .codeBlock s = s.map .char := by
  cases st <;> rfl
theorem link_untouched (st : Bool) (s : List Char) : render st .link s = s.map .char := by
  cases st <;> rfl

/-- A colour is valid: only hex digits, and an allowed length. -/
def Valid (h : List Char) : Prop := (∀ c ∈ h, isHex c = true) ∧ lenOk h.length = true

theorem takeWhile_all (p : Char → Bool) (l : List Char) : ∀ c ∈ l.takeWhile p, p c = true := by
  induction l with
  | nil => simp
  | cons a t ih =>
    intro c hc
    by_cases ha : p a = true
    · simp [ha] at hc
      rcases hc with rfl | hc
      · exact ha
      · exact ih c hc
    · simp [ha] at hc

theorem colourAt_sound {code prev cs h} (e : colourAt code prev cs = some h) :
    Valid h ∧ h <+: cs := by
  unfold colourAt at e
  simp only at e
  split at e
  · rename_i g
    simp only [Bool.and_eq_true] at g
    cases e
    exact ⟨⟨takeWhile_all _ _, g.1.2⟩, List.takeWhile_prefix _⟩
  · cases e

theorem annotate_sound (code : Bool) (s : List Char) : ∀ prev pre h post,
    annotate code prev s = pre ++ .swatch h :: post → Valid h ∧ '#' :: h <+: text post := by
  induction s with
  | nil => intro _ pre h post e; simp [annotate] at e
  | cons c cs ih =>
    intro prev pre h post e
    have tail : ∀ pre', .char c :: annotate code (some c) cs = pre' ++ .swatch h :: post →
        Valid h ∧ '#' :: h <+: text post := by
      intro pre' e'
      cases pre' with
      | nil => simp at e'
      | cons a t => simp at e'; exact ih _ t h post e'.2
    unfold annotate mark at e
    split at e
    · rename_i hc
      split at e
      · rename_i h' e2
        cases pre with
        | nil =>
          simp at e
          obtain ⟨rfl, rfl⟩ := e
          have k := colourAt_sound e2
          refine ⟨k.1, ?_⟩
          simp only [text, text_annotate, hc]
          exact (List.prefix_cons_inj _).2 k.2
        | cons a t => simp at e; exact tail t e.2
      · exact tail pre (by simpa using e)
    · exact tail pre (by simpa using e)

/-- FR-31.2.1, NFR-31.2: every swatch holds a valid colour, so nothing else from the message can
    reach the style, and it stands right before that same code in the text. -/
theorem swatch_sound (st : Bool) (ctx : Ctx) (s : List Char) (pre post : List Item) (h : List Char)
    (e : render st ctx s = pre ++ .swatch h :: post) : Valid h ∧ '#' :: h <+: text post := by
  have none_in : ∀ s : List Char, s.map Item.char = pre ++ .swatch h :: post → False := by
    intro s e
    have : Item.swatch h ∈ s.map Item.char := by rw [e]; simp
    simp at this
  unfold render at e
  split at e
  · exact (none_in s e).elim
  · cases ctx
    · exact annotate_sound _ _ _ _ _ _ e
    · exact annotate_sound _ _ _ _ _ _ e
    · exact (none_in s e).elim
    · exact (none_in s e).elim

/-! ## Examples (AC-31.1 to AC-31.3) -/

def show' (ctx : Ctx) (s : String) : List String := swatches (render false ctx s.toList)

/-- AC-31.1: the message that started this SRS gives 15 swatches, in order. -/
example : show' .prose "Warm Gel: #FFB3C7, #FFD59A, #FFF3D6, #BFE7FF, #6B6B6B
Candy Volume: #FF7AD9, #8A7CFF, #6BE3FF, #FFE58F, #1F1F1F
Soft Clay: #EAC7B2, #F5E8D8, #C7D3C2, #A7C4E0, #3B3B3B" =
  ["FFB3C7", "FFD59A", "FFF3D6", "BFE7FF", "6B6B6B",
   "FF7AD9", "8A7CFF", "6BE3FF", "FFE58F", "1F1F1F",
   "EAC7B2", "F5E8D8", "C7D3C2", "A7C4E0", "3B3B3B"] := by decide +kernel

example : show' .prose "(#fff) #000000. #FFB3C780 #f0a8" = ["fff", "000000", "FFB3C780", "f0a8"] := by decide +kernel
example : show' .prose "issue #123, order #12345678, PR #4021" = [] := by decide +kernel
example : show' .inlineCode "#333" = ["333"] := by decide +kernel
example : show' .prose "#FFB3C #FFB3C7A #add-button page#abc /#abc &#abc ##abc #abc_d #ggg #" = [] := by decide +kernel
example : show' .codeBlock "color: #FFB3C7" = [] := by decide +kernel
example : show' .link "#FFB3C7" = [] := by decide +kernel

end Srs31
