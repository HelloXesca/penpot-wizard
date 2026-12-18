/-
SRS-5 FR-2: image size choice. Mirrors `pickImageSize` in src/utils/imageUtils.js.

JS: ratio = width / height (1 when either side is not > 0);
    ratio >= 1.2 -> landscape, ratio <= 1/1.2 -> portrait, else square.
On naturals with w, h > 0:  w / h >= 1.2  <->  5w >= 6h,   w / h <= 1/1.2  <->  6w <= 5h.
-/
namespace Srs5.ImageSize

inductive Family where
  | gptImage  -- gpt-image-* and unknown ids (default)
  | dalle3
  | dalle2
  deriving DecidableEq, Repr

structure Size where
  w : Nat
  h : Nat
  deriving DecidableEq, Repr

def square : Family → Size
  | _ => ⟨1024, 1024⟩

def landscape : Family → Size
  | .gptImage => ⟨1536, 1024⟩
  | .dalle3 => ⟨1792, 1024⟩
  | .dalle2 => ⟨1024, 1024⟩

def portrait : Family → Size
  | .gptImage => ⟨1024, 1536⟩
  | .dalle3 => ⟨1024, 1792⟩
  | .dalle2 => ⟨1024, 1024⟩

/-- The sizes each model family accepts (fixed lists). -/
def supported : Family → List Size
  | .gptImage => [⟨1024, 1024⟩, ⟨1536, 1024⟩, ⟨1024, 1536⟩]
  | .dalle3 => [⟨1024, 1024⟩, ⟨1792, 1024⟩, ⟨1024, 1792⟩]
  | .dalle2 => [⟨256, 256⟩, ⟨512, 512⟩, ⟨1024, 1024⟩]

def pick (f : Family) (w h : Nat) : Size :=
  if w = 0 ∨ h = 0 then square f
  else if 5 * w ≥ 6 * h then landscape f
  else if 6 * w ≤ 5 * h then portrait f
  else square f

/-- OpenAI's custom-size rules for gpt-image-2 and later (developers.openai.com, images.generate):
    edges multiples of 16, at most 3840, ratio within 3:1, 655,360 to 8,294,400 pixels. -/
def budgetOk (s : Size) : Bool :=
  s.w % 16 == 0 && s.h % 16 == 0 && s.w ≤ 3840 && s.h ≤ 3840 &&
  s.w ≤ 3 * s.h && s.h ≤ 3 * s.w &&
  655360 ≤ s.w * s.h && s.w * s.h ≤ 8294400

/-- FR-2.1: the result is always a size the model family accepts. -/
theorem pick_supported (f : Family) (w h : Nat) : pick f w h ∈ supported f := by
  unfold pick
  cases f <;> split <;> (try split) <;> (try split) <;> simp [square, landscape, portrait, supported]

/-- FR-2.2: for gpt-image models every request meets the minimum pixel budget and the other
    custom-size rules, whatever the shape size (the 512x512 failure cannot happen again). -/
theorem pick_gpt_budget (w h : Nat) : budgetOk (pick .gptImage w h) = true := by
  unfold pick
  split <;> (try split) <;> (try split) <;> decide

/-- Non-vacuity: the old behaviour (sending the shape size) breaks the budget for 512x512. -/
theorem old_512_rejected : budgetOk ⟨512, 512⟩ = false := by decide

/-- FR-2.3: orientation is kept. A landscape shape never gets a portrait image and vice versa. -/
theorem pick_landscape (f : Family) (w h : Nat) (hw : w > 0) (hh : h > 0) (hl : 5 * w ≥ 6 * h) :
    (pick f w h).w ≥ (pick f w h).h := by
  have : ¬(w = 0 ∨ h = 0) := by omega
  simp only [pick, this, ite_false, hl, ite_true]
  cases f <;> decide

theorem pick_portrait (f : Family) (w h : Nat) (hw : w > 0) (hh : h > 0) (hp : 6 * w ≤ 5 * h) :
    (pick f w h).w ≤ (pick f w h).h := by
  have h0 : ¬(w = 0 ∨ h = 0) := by omega
  have hl : ¬(5 * w ≥ 6 * h) := by omega
  simp only [pick, h0, ite_false, hl, hp, ite_true]
  cases f <;> decide

end Srs5.ImageSize
