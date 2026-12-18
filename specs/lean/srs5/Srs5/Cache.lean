/-
SRS-5 FR-4.3: the render-preview image cache (src/assets/tools/previewTools.js, `remember`).

JS: `imageCache.set(id, entry)` on a Map (an existing key keeps its position and gets the new
value; a new key goes last), then `while (size > CACHE_SIZE) delete(first key)`.
Model: a list of (key, value) pairs in insertion order.
-/
namespace Srs5.Cache

def CAP : Nat := 8

variable {K V : Type} [DecidableEq K]

def lookup (c : List (K × V)) (k : K) : Option V :=
  (c.find? (fun p => p.1 == k)).map Prod.snd

/-- Map.set: update in place when present, else append. -/
def set (c : List (K × V)) (k : K) (v : V) : List (K × V) :=
  if c.any (fun p => p.1 == k) then c.map (fun p => if p.1 == k then (k, v) else p)
  else c ++ [(k, v)]

/-- Evict the oldest entries until the size is at most CAP. -/
def trim (c : List (K × V)) : List (K × V) := c.drop (c.length - CAP)

def remember (c : List (K × V)) (k : K) (v : V) : List (K × V) := trim (set c k v)

/-- FR-4.3: the cache never holds more than 8 images, from any state. -/
theorem remember_bounded (c : List (K × V)) (k : K) (v : V) :
    (remember c k v).length ≤ CAP := by
  simp [remember, trim, CAP]
  omega

theorem set_length_le (c : List (K × V)) (k : K) (v : V) :
    (set c k v).length ≤ c.length + 1 := by
  unfold set; split <;> simp

/-- Lookup in an appended list when the key is not in the prefix. -/
theorem lookup_append_new (c : List (K × V)) (k : K) (v : V)
    (h : c.any (fun p => p.1 == k) = false) : lookup (c ++ [(k, v)]) k = some v := by
  unfold lookup
  rw [List.find?_append]
  have : c.find? (fun p => p.1 == k) = none := by
    rw [List.find?_eq_none]
    intro p hp hpk
    have : c.any (fun p => p.1 == k) = true := List.any_eq_true.2 ⟨p, hp, hpk⟩
    simp_all
  simp [this]

/-- The last element of a list survives `drop` whenever at least one element is kept. -/
theorem lookup_drop_last (c : List (K × V)) (k : K) (v : V) (n : Nat)
    (hn : n < (c ++ [(k, v)]).length) (h : c.any (fun p => p.1 == k) = false) :
    lookup ((c ++ [(k, v)]).drop n) k = some v := by
  induction c generalizing n with
  | nil =>
    simp at hn
    subst hn
    simp [lookup]
  | cons p rest ih =>
    have hrest : rest.any (fun p => p.1 == k) = false := by
      rw [List.any_cons, Bool.or_eq_false_iff] at h
      exact h.2
    cases n with
    | zero =>
      simp only [List.drop_zero]
      exact lookup_append_new (p :: rest) k v h
    | succ m =>
      simp only [List.cons_append, List.drop_succ_cons]
      exact ih m (by simp at hn ⊢; omega) hrest

/-- FR-4.3: a newly remembered preview is available to the model right after its tool call. -/
theorem remember_new_available (c : List (K × V)) (k : K) (v : V)
    (h : c.any (fun p => p.1 == k) = false) : lookup (remember c k v) k = some v := by
  simp only [remember, trim, set, h]
  apply lookup_drop_last c k v _ _ h
  simp [CAP]
  omega

end Srs5.Cache
