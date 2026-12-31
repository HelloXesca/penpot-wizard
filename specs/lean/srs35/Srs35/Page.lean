-- Which posts the page shows, in which order, and what a release does (SRS-35 FR-2, FR-3, FR-5).
namespace Srs35

inductive Tag
  | new | faster | fixed | behind
  deriving DecidableEq, Repr

/-- The order of the groups inside one release (FR-2.3). -/
def Tag.rank : Tag → Nat
  | .new => 0 | .faster => 1 | .fixed => 2 | .behind => 3

/-- `released` is the date as a day number. `none` is a draft (FR-3.1). -/
structure Post where
  slug : Nat
  tag : Tag
  released : Option Nat
  deriving DecidableEq, Repr

/-- Drafts are shown only in a preview build (FR-3.2, FR-3.3). -/
def shown (preview : Bool) (p : Post) : Bool := preview || p.released.isSome

/-- Drafts first, then the newest release first. -/
def dateLe : Option Nat → Option Nat → Bool
  | none, _ => true
  | some _, none => false
  | some a, some b => decide (b ≤ a)

/-- Newest release first; inside a release by group (FR-2.3). -/
def postLe (a b : Post) : Bool :=
  if a.released = b.released then decide (a.tag.rank ≤ b.tag.rank) else dateLe a.released b.released

/-- The posts of the page, top to bottom. `mergeSort` is stable: equal posts keep the order of the file list. -/
def page (preview : Bool) (posts : List Post) : List Post :=
  (posts.filter (shown preview)).mergeSort postLe

/-- The build check: no post is dated after the plugin's last release (FR-3.4). -/
def datesOk (pluginRelease : Nat) (posts : List Post) : Bool :=
  posts.all fun p => match p.released with
    | none => true
    | some d => decide (d ≤ pluginRelease)

/-- A release gives every draft the date of the release (FR-5.1). -/
def releaseOne (d : Nat) (p : Post) : Post :=
  match p.released with
  | none => { p with released := some d }
  | some _ => p

def release (d : Nat) (posts : List Post) : List Post := posts.map (releaseOne d)

theorem mem_page {preview : Bool} {posts : List Post} {p : Post} :
    p ∈ page preview posts ↔ p ∈ posts ∧ shown preview p = true := by
  simp [page, List.mem_mergeSort, List.mem_filter]

/-- AC-3: the live page never shows a draft. -/
theorem live_no_draft {posts : List Post} {p : Post} (h : p ∈ page false posts) :
    p.released ≠ none := by
  have := (mem_page.mp h).2
  intro hn; simp [shown, hn] at this

/-- AC-3: every released post is on the live page. -/
theorem live_complete {posts : List Post} {p : Post} (h : p ∈ posts) (hr : p.released ≠ none) :
    p ∈ page false posts := by
  refine mem_page.mpr ⟨h, ?_⟩
  cases hp : p.released with
  | none => exact absurd hp hr
  | some d => simp [shown, hp]

/-- AC-4: a preview shows every post, each as often as it is in the list. -/
theorem preview_all (posts : List Post) : (page true posts).Perm posts := by
  have hf : posts.filter (shown true) = posts := by simp [shown]
  unfold page; rw [hf]; exact List.mergeSort_perm _ _

/-- No post is shown twice when the list has no duplicates. -/
theorem page_nodup {preview : Bool} {posts : List Post} (h : posts.Nodup) :
    (page preview posts).Nodup :=
  (List.mergeSort_perm _ _).nodup_iff.mpr (h.filter _)

/-- AC-5: when the check passes, the live page shows nothing that users do not have yet. -/
theorem live_not_ahead {r : Nat} {posts : List Post} (hc : datesOk r posts = true) {p : Post}
    (h : p ∈ page false posts) : ∃ d, p.released = some d ∧ d ≤ r := by
  have hm := (mem_page.mp h).1
  have hall := List.all_eq_true.mp hc p hm
  cases hp : p.released with
  | none => exact absurd hp (live_no_draft h)
  | some d => exact ⟨d, rfl, by simpa [hp] using hall⟩

theorem postLe_total (a b : Post) : (postLe a b || postLe b a) = true := by
  obtain ⟨sa, ta, ra⟩ := a; obtain ⟨sb, tb, rb⟩ := b
  cases ra <;> cases rb <;> simp only [postLe, dateLe, reduceCtorEq, ite_true, ite_false, Option.some.injEq] <;>
    (try split) <;> (try split) <;> simp_all <;> omega

theorem postLe_trans (a b c : Post) (h1 : postLe a b = true) (h2 : postLe b c = true) :
    postLe a c = true := by
  obtain ⟨sa, ta, ra⟩ := a; obtain ⟨sb, tb, rb⟩ := b; obtain ⟨sc, tc, rc⟩ := c
  cases ra <;> cases rb <;> cases rc <;>
    simp only [postLe, dateLe, reduceCtorEq, ite_true, ite_false, Option.some.injEq] at * <;>
    (repeat' split at *) <;> simp_all <;> omega

/-- AC-6: every post stands before the ones that are older, or of a later group in the same release. -/
theorem page_sorted (preview : Bool) (posts : List Post) :
    (page preview posts).Pairwise (fun a b => postLe a b = true) :=
  List.pairwise_mergeSort postLe_trans postLe_total _

/-- AC-10: after a release there are no drafts left. -/
theorem release_no_draft {d : Nat} {posts : List Post} {p : Post} (h : p ∈ release d posts) :
    p.released ≠ none := by
  obtain ⟨q, _, rfl⟩ := List.mem_map.mp h
  unfold releaseOne; split <;> simp_all

/-- AC-10: a post that was already released keeps its date and place in the list. -/
theorem release_keeps {d : Nat} {p : Post} (h : p.released ≠ none) : releaseOne d p = p := by
  unfold releaseOne; split <;> simp_all

/-- AC-10: releasing on the plugin's new release date keeps the check green. -/
theorem release_datesOk {old d : Nat} {posts : List Post} (hle : old ≤ d) (h : datesOk old posts = true) :
    datesOk d (release d posts) = true := by
  refine List.all_eq_true.mpr fun p hp => ?_
  obtain ⟨q, hq, rfl⟩ := List.mem_map.mp hp
  have hall := List.all_eq_true.mp h q hq
  cases hr : q.released with
  | none => simp [releaseOne, hr]
  | some x => simp [releaseOne, hr] at hall ⊢; omega

-- Not vacuous: two drafts and two releases.
def sample : List Post :=
  [⟨1, .behind, some 10⟩, ⟨2, .new, none⟩, ⟨3, .new, some 10⟩, ⟨4, .fixed, some 20⟩, ⟨5, .faster, none⟩]
#guard (page false sample).map (·.slug) = [4, 3, 1]
#guard (page true sample).map (·.slug) = [2, 5, 4, 3, 1]
#guard datesOk 20 sample
#guard !datesOk 19 sample
#guard (page false (release 30 sample)).map (·.slug) = [2, 5, 4, 3, 1]

-- The two texts search engines show (FR-1.3): 30 to 60 and 120 to 160 characters.
def metaTitle := "Changelog: what is new in AI Wizard for Penpot"
def metaDescription := "What changed in AI Wizard for Penpot: new features, faster answers and repairs, release by release, with what each change does and its known limits."
#guard 30 ≤ metaTitle.length && metaTitle.length ≤ 60
#guard 120 ≤ metaDescription.length && metaDescription.length ≤ 160

end Srs35
