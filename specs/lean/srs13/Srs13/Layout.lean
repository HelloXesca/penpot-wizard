/-!
# SRS-13: README layout (FR-3)

The order of the top-level sections of the new `README.md`, and who each one is for.
A finite model of SRS-13 §5 FR-3.1. Every theorem is decided over the whole list.
-/
namespace Srs13

/-- Who a section is written for (FR-3.2). -/
inductive Audience where
  | user         -- a designer who wants to install and use the plugin
  | contributor  -- someone who builds, changes or extends the plugin
  | everyone     -- credits and license: for everyone, at the end
  deriving DecidableEq, Repr

/-- Top-level sections of the new README (FR-3.1). -/
inductive Section where
  | hero             -- FR-4: logo, tagline, badges, link row
  | demo             -- FR-5: demo GIF, or the fallback image (D-4)
  | install          -- FR-6: hosted install in three steps
  | features         -- FR-7: the nine website cards
  | gallery          -- FR-8: four designs made with the plugin
  | howItWorks       -- FR-9: Mermaid diagram
  | privacy          -- FR-10: GitHub NOTE callout
  | engineering      -- FR-11: how it is tested
  | faq              -- FR-12
  | troubleshooting  -- FR-14.1: user rows only
  | runLocally       -- FR-13.1: clone, build, load from localhost
  | contributing     -- FR-13.2: pointer to CONTRIBUTING.md
  | credits          -- FR-15
  | license          -- FR-15
  deriving DecidableEq, Repr

def Section.audience : Section → Audience
  | .runLocally | .contributing => .contributor
  | .credits | .license => .everyone
  | _ => .user

/-- FR-3.1: the README, top to bottom. -/
def readmeOrder : List Section :=
  [.hero, .demo, .install, .features, .gallery, .howItWorks, .privacy,
   .engineering, .faq, .troubleshooting, .runLocally, .contributing,
   .credits, .license]

/-- The sections FR-3.1 requires (every constructor of `Section`). -/
def required : List Section :=
  [.hero, .demo, .install, .features, .gallery, .howItWorks, .privacy,
   .engineering, .faq, .troubleshooting, .runLocally, .contributing,
   .credits, .license]

/-- FR-3.1: every required section is there, once. -/
theorem all_sections_present : ∀ s ∈ required, s ∈ readmeOrder := by decide
theorem no_duplicate_sections : readmeOrder.Nodup := by decide

/-- `required` really is every section: nothing can be added to `Section`
    without being placed. -/
theorem required_complete (s : Section) : s ∈ required := by cases s <;> decide

/-- FR-4.1: the hero comes first. -/
theorem hero_first : readmeOrder.head? = some .hero := by decide

/-- FR-6.1: install is within the first three sections, before the features. -/
theorem install_early : Section.install ∈ readmeOrder.take 3 := by decide
theorem install_before_features :
    ∃ pre post, readmeOrder = pre ++ [.install] ++ post ∧ Section.features ∈ post :=
  ⟨[.hero, .demo],
   [.features, .gallery, .howItWorks, .privacy, .engineering, .faq,
    .troubleshooting, .runLocally, .contributing, .credits, .license],
   rfl, by decide⟩

/-- FR-3.2: user sections first, then contributor sections, then credits and license. -/
theorem audience_blocks :
    readmeOrder =
      readmeOrder.filter (·.audience = .user) ++
      readmeOrder.filter (·.audience = .contributor) ++
      readmeOrder.filter (·.audience = .everyone) := by decide

/-- FR-15: the license is last. -/
theorem license_last : readmeOrder.getLast? = some .license := by decide

/-- FR-3.3: at most 14 top-level sections, so the table of contents stays short. -/
theorem short_toc : readmeOrder.length ≤ 14 := by decide

end Srs13
