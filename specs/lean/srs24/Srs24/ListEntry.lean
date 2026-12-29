import Srs24.Impact
import Srs24.FirstLook
/-!
# SRS-24 FR-6.6, AC-34: the life and the order of an entry of the list

Code: `mergeRun` in src/utils/opinionList.js (`usable`, `replied`, the tag) and `buildView` in
src/stores/beautyLintStore.js (`oldLast`). One screen and one question; which question a request held is not modelled.
-/
namespace Srs24.ListEntry

/-- What a run says about one question. `untouched`: not asked, request failed, dead run, muted, not judged. -/
inductive Reply | untouched | noAnswer | fine | finding (level : Nat)
  deriving DecidableEq, Repr

structure Entry where
  level : Nat
  tagged : Bool
  stale : Bool
  deriving DecidableEq, Repr

/-- `dead`: the run is aborted or off. `logOk`: the request that held the question succeeded. `level`: of the outcome. -/
def reply (dead notJudged rowPresent muted logOk answered usable : Bool) (level : Option Nat) : Reply :=
  if dead || notJudged || !rowPresent then .untouched
  else if answered && usable then
    match level with
    | some l => .finding l
    | none => .fine
  else if !muted && logOk then .noAnswer
  else .untouched

/-- `s`: the new run is already out of date. -/
def step (e : Option Entry) (s : Bool) : Reply → Option Entry
  | .untouched => e
  | .noAnswer => e.map (fun x => { x with tagged := true })
  | .fine => none
  | .finding l => some { level := l, tagged := false, stale := s }

theorem untouched_same (e : Option Entry) (s : Bool) : step e s .untouched = e := rfl

/-- Without proof of a reply, a question without a usable answer changes nothing. -/
theorem no_proof_untouched (dead notJudged rowPresent muted answered usable : Bool) (level : Option Nat)
    (h : answered = false ∨ usable = false) :
    reply dead notJudged rowPresent muted false answered usable level = .untouched := by
  unfold reply
  rcases h with h | h <;> simp [h]

theorem dead_untouched (notJudged rowPresent muted logOk answered usable : Bool) (level : Option Nat) :
    reply true notJudged rowPresent muted logOk answered usable level = .untouched := rfl

theorem notJudged_untouched (dead rowPresent muted logOk answered usable : Bool) (level : Option Nat) :
    reply dead true rowPresent muted logOk answered usable level = .untouched := by
  simp [reply]

theorem muted_never_tags (dead notJudged rowPresent logOk answered usable : Bool) (level : Option Nat) :
    reply dead notJudged rowPresent true logOk answered usable level ≠ .noAnswer := by
  unfold reply
  split
  · simp
  · split
    · cases level <;> simp
    · simp

theorem noAnswer_creates_nothing (s : Bool) : step none s .noAnswer = none := rfl

theorem noAnswer_only_tags (x : Entry) (s : Bool) : step (some x) s .noAnswer = some { x with tagged := true } := rfl

theorem noAnswer_idem (e : Option Entry) (s t : Bool) : step (step e s .noAnswer) t .noAnswer = step e s .noAnswer := by
  cases e <;> rfl

theorem fine_clears (e : Option Entry) (s : Bool) : step e s .fine = none := rfl

theorem finding_untagged (e : Option Entry) (s : Bool) (l : Nat) (x : Entry) (h : step e s (.finding l) = some x) :
    x.tagged = false ∧ x.level = l := by
  have hx := Option.some.inj h
  subst hx
  exact ⟨rfl, rfl⟩

theorem tag_only_from_noAnswer (e : Option Entry) (s : Bool) (r : Reply) (x : Entry)
    (h : step e s r = some x) (hx : x.tagged = true) (hbefore : ∀ y, e = some y → y.tagged = false) :
    r = .noAnswer := by
  cases r with
  | untouched =>
    have := hbefore x h
    rw [this] at hx
    contradiction
  | noAnswer => rfl
  | fine => contradiction
  | finding l => rw [(finding_untagged e s l x h).1] at hx; contradiction

/-- A tag stays until the next usable answer. -/
theorem tagged_until_answer (s : Bool) (rs : List Reply) (x : Entry) (hx : x.tagged = true)
    (h : ∀ r ∈ rs, r = .untouched ∨ r = .noAnswer) :
    List.foldl (fun e r => step e s r) (some x) rs = some x := by
  induction rs with
  | nil => rfl
  | cons r t ih =>
    have ht : ∀ r' ∈ t, r' = .untouched ∨ r' = .noAnswer := fun r' hr => h r' (List.mem_cons_of_mem _ hr)
    have h1 : step (some x) s r = some x := by
      rcases h r List.mem_cons_self with hr | hr <;> subst hr
      · rfl
      · simp [step, ← hx]
    rw [List.foldl_cons, h1]
    exact ih ht

/-! ## The order in one level: the current ones first, then the not-confirmed ones -/

def oldLast (old : α → Bool) (l : List α) : List α := Impact.highFirst (fun x => !old x) l

theorem oldLast_split (old : α → Bool) (l : List α) : oldLast old l = l.filter (fun x => !old x) ++ l.filter old := by
  unfold oldLast Impact.highFirst
  simp

theorem oldLast_length (old : α → Bool) (l : List α) : (oldLast old l).length = l.length :=
  Impact.length_eq _ l

theorem oldLast_mem (old : α → Bool) (x : α) (l : List α) : x ∈ oldLast old l ↔ x ∈ l :=
  Impact.mem_iff _ x l

/-- The order of buildView: by impact first, then the tag. No High impact lifts a not-confirmed card. -/
def order (old high : α → Bool) (l : List α) : List α := oldLast old (Impact.highFirst high l)

theorem old_after_high (old high : α → Bool) (l : List α) :
    ∃ cur olds, order old high l = cur ++ olds ∧ (∀ x ∈ cur, old x = false) ∧ (∀ x ∈ olds, old x = true) := by
  refine ⟨_, _, oldLast_split old (Impact.highFirst high l), ?_, ?_⟩
  · intro x hx
    simpa using (List.mem_filter.mp hx).2
  · intro x hx
    exact (List.mem_filter.mp hx).2

-- (old, high): the High card that is not confirmed goes last
example : order Prod.fst Prod.snd [(false, false), (true, true), (false, true)] = [(false, true), (false, false), (true, true)] := by
  decide

/-! ## FR-9.8 to FR-6.6 (D-15): two low readings are no usable answer, so an old entry is kept and tagged -/

open FirstLook in
/-- `answered` of the `main_action` row: a sure option, or a Hint. -/
def mainAnswered (flagged : Nat → Bool) (a b : Nat) (ca cb : Option Nat) (other : Nat) : Bool :=
  (agree a b (ca.getD 0) (cb.getD 0) other).isSome || mainAction flagged a b ca cb other == .hint

theorem low_tags (flagged : Nat → Bool) (a b o x y : Nat) (h : x < 50 ∨ y < 50) (hx : x < 80) (hy : y < 80)
    (e : Entry) (s u : Bool) (l : Option Nat) :
    mainAnswered flagged a b (some x) (some y) o = false ∧
    reply false false true false true (mainAnswered flagged a b (some x) (some y) o) u l = .noAnswer ∧
    step (some e) s (reply false false true false true (mainAnswered flagged a b (some x) (some y) o) u l)
      = some { e with tagged := true } := by
  have h0 : mainAnswered flagged a b (some x) (some y) o = false := by
    unfold mainAnswered
    rw [FirstLook.low_is_nothing flagged a b o x y h hx hy,
      show (some x).getD 0 = x from rfl, show (some y).getD 0 = y from rfl,
      FirstLook.needs_one_sure a b x y o hx hy]
    rfl
  rw [h0]
  exact ⟨rfl, rfl, rfl⟩

/-! ## A breaker or a pair that J-4 settles is answered (FR-6.6)

Code: `answeredQuestions` in src/utils/opinionList.js. `first`: the first answer is there (a pair: both halves).
`settled`: after J-4 the row is a problem or fine. -/

def answered (first settled : Bool) : Bool := first || settled

theorem settled_is_answered (muted logOk first : Bool) (l : Nat) :
    reply false false true muted logOk (answered first true) true (some l) = .finding l ∧
    reply false false true muted logOk (answered first true) true none = .fine := by
  cases first <;> exact ⟨rfl, rfl⟩

theorem neither_is_not_answered (u : Bool) (level : Option Nat) :
    reply false false true false true (answered false false) u level = .noAnswer := rfl

/-! ## FR-6.5 (D-16), AC-15: what the fix request holds

Code: `fixRequestCards` in src/utils/beautySuggestions.js and the button of BeautyList.jsx. `askable`: an Issue or a
Warning. The list comes in the order of FR-6.1 item 14 (Issues first). -/

def request (max : Nat) (askable tagged : α → Bool) (l : List α) : List α :=
  (l.filter (fun x => askable x && !tagged x)).take max

def shown (max : Nat) (askable tagged : α → Bool) (l : List α) : Bool := !(request max askable tagged l).isEmpty

theorem request_none_tagged (max : Nat) (a t : α → Bool) (l : List α) (x : α) (h : x ∈ request max a t l) :
    a x = true ∧ t x = false := by
  have h' := (List.mem_filter.mp (List.mem_of_mem_take h)).2
  simpa using h'

theorem request_length_le (max : Nat) (a t : α → Bool) (l : List α) : (request max a t l).length ≤ max := by
  unfold request
  exact List.length_take_le _ _

theorem tagged_takes_no_place (max : Nat) (a t : α → Bool) (l : List α) :
    request max a t l = request max a t (l.filter (fun x => !t x)) := by
  unfold request
  rw [List.filter_filter]
  congr 2
  funext x
  cases a x <;> cases t x <;> rfl

theorem shown_iff (max : Nat) (a t : α → Bool) (l : List α) :
    shown max a t l = true ↔ 0 < max ∧ ∃ x ∈ l, a x = true ∧ t x = false := by
  unfold shown request
  cases max with
  | zero => simp
  | succ n =>
    cases h : l.filter (fun x => a x && !t x) with
    | nil =>
      rw [List.filter_eq_nil_iff] at h
      simpa using h
    | cons y ys =>
      have hy : y ∈ l.filter (fun x => a x && !t x) := by rw [h]; exact List.mem_cons_self
      obtain ⟨h1, h2⟩ := List.mem_filter.mp hy
      simp
      exact ⟨y, h1, by simpa using h2⟩

theorem only_tagged_nothing (max : Nat) (a t : α → Bool) (l : List α) (h : ∀ x ∈ l, t x = true) :
    request max a t l = [] := by
  unfold request
  have : l.filter (fun x => a x && !t x) = [] := by
    rw [List.filter_eq_nil_iff]
    intro x hx
    simp [h x hx]
  rw [this, List.take_nil]

/-- The request keeps the order of the list and cuts only its end. -/
theorem request_prefix (max : Nat) (a t : α → Bool) (l : List α) :
    request max a t l <+: l.filter (fun x => a x && !t x) := List.take_prefix _ _

/-- The request over the entries of the list. -/
def entryRequest (max : Nat) (askable : Entry → Bool) (l : List Entry) : List Entry := request max askable (·.tagged) l

/-- "May be out of date" does not leave an entry out. -/
theorem stale_included (max : Nat) (askable : Entry → Bool) (l : List Entry) (e : Entry) (h : e ∈ l)
    (ha : askable e = true) (ht : e.tagged = false) (hroom : l.length ≤ max) :
    e ∈ entryRequest max askable l := by
  unfold entryRequest request
  rw [List.take_of_length_le (Nat.le_trans (List.length_filter_le _ _) hroom)]
  exact List.mem_filter.mpr ⟨h, by simp [ha, ht]⟩

-- (tagged, id): two places; the tagged card takes none of them
example : request 2 (fun _ => true) Prod.fst [(true, 1), (false, 2), (false, 3)] = [(false, 2), (false, 3)] := by
  decide

end Srs24.ListEntry
